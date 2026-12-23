// The port at work. The state is plain data, so it can be saved, copied and compared; step() moves
// it on by five minutes. Nothing here touches the page.
import { TICK, HOUR, QUAYS, TYPES, LIMITS, IN, OUT, FOLLOW, HORIZON, PORT, clone } from './config.js';
import { streamsFor, shuffledNames, growArrivals, growWeather, openThrough, pinnedAt, windAt, deepEnough, tideNeeded } from './nature.js';
import { replan, nextFree } from './planner.js';

export function createWorld({ seed = 'roadstead', port = PORT, rule = 'fcfs', fleet = null, weather = null } = {}) {
  const streams = streamsFor(seed);
  const w = {
    v: 1, seed: String(seed), port: clone(port), rule, now: 0, streams,
    names: shuffledNames(streams), lastId: 0, nextEta: 60, fleet: fleet && clone(fleet).sort((a, b) => a.eta - b.eta),
    tidePhase: (streams.names >>> 0) % 745,
    weather: { wind: [], fog: [], dir: [], x: 0, gale: 0, fogLeft: 0, lift: 0, d: 220, ...(weather ? clone(weather) : {}) },
    ships: [], gone: [], pins: {}, plan: {}, order: {}, dirty: true, dirtyCranes: true,
    use: { channel: [], pilots: [], tugs: [] },
    sum: { waits: {}, queue: 0, metres: { box: 0, bulk: 0, oil: 0 }, cranes: { box: 0, bulk: 0, oil: 0 }, cost: 0, arrived: 0, sailed: 0, away: 0 },
    hist: [], log: [],
  };
  growWeather(w, HORIZON);
  growArrivals(w, HORIZON);
  return w;
}

// --- Can she move? --------------------------------------------------------------------------------
export const tugsFor = (ship) => (ship.loa < 130 ? 1 : ship.loa < 260 ? 2 : 3);

function busiest(list, from, to) {
  const at = (t) => list.reduce((n, b) => n + (b.from <= t && b.to > t ? b.n : 0), 0);
  let most = at(from);
  for (const b of list) if (b.from > from && b.from < to) most = Math.max(most, at(b.from));
  return most;
}

/** What stops this ship from starting a move now: a cause, or null when nothing does. */
export function stops(w, ship, way, t = w.now) {
  const m = way === 'in' ? IN : OUT;
  if (!openThrough(w, t, t + (way === 'in' ? IN.alongside : OUT.channelTo))) return 'weather';
  if (!deepEnough(w, way === 'in' ? ship.draughtIn : ship.draughtOut, t + m.channelFrom, t + m.channelTo)) return 'tide';
  const from = t + m.channelFrom;
  const to = t + m.channelTo;
  for (const c of w.use.channel) {
    if (c.way === way ? Math.abs(c.from - from) < FOLLOW : !w.port.twoWay && c.from < to && c.to > from) return 'channel';
  }
  if (busiest(w.use.pilots, t, t + m.pilotTo) + 1 > w.port.pilots) return 'pilots';
  const tugs = way === 'in' ? [t + IN.tugsFrom, t + IN.tugsTo] : [t, t + OUT.tugsTo];
  if (busiest(w.use.tugs, ...tugs) + Math.min(w.port.tugs, tugsFor(ship)) > w.port.tugs) return 'tugs';
  return null;
}

function start(w, ship, way) {
  const m = way === 'in' ? IN : OUT;
  const t = w.now;
  w.use.channel.push({ way, from: t + m.channelFrom, to: t + m.channelTo });
  w.use.pilots.push({ from: t, to: t + m.pilotTo, n: 1 });
  w.use.tugs.push({ from: way === 'in' ? t + IN.tugsFrom : t, to: t + m.tugsTo, n: Math.min(w.port.tugs, tugsFor(ship)), id: ship.id });
  ship.cause = null;
  if (way === 'in') { ship.state = 'in'; ship.moveIn = t; delete w.pins[ship.id]; } else { ship.state = 'out'; ship.moveOut = t; }
  note(w, way, ship);
  w.dirty = true;
}

function note(w, what, ship, more) {
  w.log.push({ t: w.now, what, id: ship.id, name: ship.name, quay: ship.quay, ...more });
  if (w.log.length > 400) w.log.splice(0, 100);
}

/** Quay a ship could use at the time given: every ship that will not have left by then is in the way. */
export function freeQuay(w, quay, by) {
  const taken = w.ships
    .filter((s) => s.quay === quay && s.s != null && !(s.state === 'out' && s.moveOut + OUT.clear <= by))
    .map((s) => [s.s, s.s + s.len]).sort((a, b) => a[0] - b[0]);
  const free = [];
  let edge = 0;
  for (const [s, e] of taken) { if (s > edge) free.push([edge, s]); edge = Math.max(edge, e); }
  if (edge < w.port.quays[quay].length) free.push([edge, w.port.quays[quay].length]);
  return free;
}

/** A ship this port can never take: too long, or too deep for the best tide. */
export function tooBig(w, ship) {
  const q = w.port.quays[ship.quay];
  const deepest = Math.max(ship.draughtIn, ship.draughtOut);
  return ship.len > q.length || deepest + LIMITS.berthUkc > q.depth || tideNeeded(w.port, deepest) > w.port.tideRange * 0.7;
}

// --- Cranes ---------------------------------------------------------------------------------------
const speed = (ship, n) => TYPES[ship.type].rate * ship.handling * Math.pow(n, LIMITS.share);

function shareCranes(w) {
  for (const quay of QUAYS) {
    const busy = w.ships.filter((s) => s.quay === quay && s.state === 'quay' && s.left > 0 && w.now >= s.allFast + TYPES[s.type].prep)
      .sort((a, b) => a.allFast - b.allFast);
    let free = w.port.quays[quay].cranes;
    for (const s of busy) { s.cranes = free > 0 ? 1 : 0; free -= s.cranes; }
    // The next crane always goes to the ship with the most work still ahead of her.
    while (free > 0) {
      let next = null;
      for (const s of busy) if (s.cranes < s.most && s.cranes > 0 && (!next || s.left / speed(s, s.cranes) > next.left / speed(next, next.cranes))) next = s;
      if (!next) break;
      next.cranes++;
      free--;
    }
  }
  w.dirtyCranes = false;
}

// --- One tick -------------------------------------------------------------------------------------
export function step(w) {
  const t = w.now;
  growWeather(w, t + HORIZON + 24 * HOUR);
  growArrivals(w, t + HORIZON);
  for (const k of Object.keys(w.use)) if (w.use[k].length) w.use[k] = w.use[k].filter((b) => b.to > t);

  for (const ship of w.ships) {
    if (ship.state === 'sea' && t >= ship.eta) {
      w.sum.arrived++;
      w.dirty = true;
      if (tooBig(w, ship)) { ship.state = 'gone'; w.sum.away++; note(w, 'away', ship); } else { ship.state = 'anchor'; note(w, 'arrive', ship); }
    } else if (ship.state === 'in' && t >= ship.moveIn + IN.allFast) {
      ship.state = 'quay'; ship.allFast = t; ship.left = ship.work;
      note(w, 'fast', ship); w.dirty = true;
    } else if (ship.state === 'quay') {
      const T = TYPES[ship.type];
      if (t === ship.allFast + T.prep) w.dirtyCranes = true;
      if (ship.done != null && t >= ship.done + T.post) { ship.state = 'ready'; ship.ready = t; note(w, 'ready', ship); w.dirty = true; }
    } else if (ship.state === 'out' && t >= ship.moveOut + OUT.done) {
      ship.state = 'gone'; ship.s = null; w.sum.sailed++;
      w.gone.push({ id: ship.id, name: ship.name, type: ship.type, eta: ship.eta, waited: ship.waited, waits: ship.waits, cost: ship.cost, moveIn: ship.moveIn, moveOut: ship.moveOut, moved: ship.work - ship.left, work: ship.work });
      note(w, 'gone', ship);
    }
  }
  if (w.ships.some((s) => s.state === 'gone')) w.ships = w.ships.filter((s) => s.state !== 'gone');

  if (w.dirtyCranes) shareCranes(w);
  if (w.dirty || t % HOUR === 0) replan(w, w.dirty);

  // Ships that want to sail go first: they free the quay.
  for (const ship of w.ships.filter((s) => s.state === 'ready').sort((a, b) => a.ready - b.ready)) {
    ship.cause = stops(w, ship, 'out');
    if (!ship.cause) start(w, ship, 'out');
  }
  const queue = w.ships.filter((s) => s.state === 'anchor');
  if (queue.length) {
    const free = {};
    const room = (q) => (free[q] ??= freeQuay(w, q, t + IN.alongside));
    queue.sort((a, b) => (w.plan[a.id]?.from ?? 1e12) - (w.plan[b.id]?.from ?? 1e12) || a.eta - b.eta);
    for (const ship of queue) {
      const p = w.plan[ship.id];
      const gaps = room(ship.quay);
      const cause = stops(w, ship, 'in');
      const due = p && p.from - IN.alongside <= t && gaps.some(([a, b]) => a <= p.s && b >= p.s + ship.len);
      if (due && !cause) {
        ship.s = p.s;
        start(w, ship, 'in');
        delete free[ship.quay];
      } else if (!gaps.some(([a, b]) => b - a >= ship.len)) ship.cause = 'berth';
      else ship.cause = cause ?? (w.rule === 'hand' && !p ? 'unplaced' : 'held');
    }
  }

  account(w);
  w.now = t + TICK;
}

function account(w) {
  const { sum, now: t } = w;
  const pinned = pinnedAt(w, t);
  const slow = windAt(w, t) > LIMITS.slowWind ? 0.8 : 1;
  for (const ship of w.ships) {
    if ((ship.state === 'anchor' || ship.state === 'ready') && ship.cause) {
      ship.waited += TICK;
      ship.waits[ship.cause] = (ship.waits[ship.cause] ?? 0) + TICK;
      sum.waits[ship.cause] = (sum.waits[ship.cause] ?? 0) + TICK;
      sum.queue += TICK;
      sum.cost += (ship.cost * TICK) / HOUR;
    }
    if (ship.s != null) sum.metres[ship.quay] += ship.len * TICK;
    if (ship.state === 'quay' && ship.cranes > 0 && !pinned) {
      ship.left = Math.max(0, ship.left - (speed(ship, ship.cranes) * slow * TICK) / HOUR);
      sum.cranes[ship.quay] += ship.cranes * TICK;
      if (ship.left === 0) { ship.done = t + TICK; ship.cranes = 0; w.dirtyCranes = true; w.dirty = true; note(w, 'done', ship); }
    }
  }
  if (t % HOUR === 0) {
    let anchor = 0;
    for (const s of w.ships) if (s.state === 'anchor') anchor++;
    w.hist.push({ t, anchor, waits: { ...sum.waits }, metres: { ...sum.metres }, cranes: { ...sum.cranes }, cost: sum.cost, arrived: sum.arrived, sailed: sum.sailed, queue: sum.queue });
    if (w.hist.length > 24 * 70) w.hist.splice(0, 24);
  }
}

export function advance(w, minutes) {
  for (let end = w.now + minutes; w.now < end;) step(w);
  return w;
}

// --- Orders ---------------------------------------------------------------------------------------
export function setRule(w, rule) { w.rule = rule; w.dirty = true; replan(w); }

/** Give a ship a place by hand: metres along her quay and the earliest time to be alongside. Pins are laid in `order`. */
export function pin(w, id, s, from, order = from) {
  const ship = w.ships.find((x) => x.id === id);
  if (!ship || ship.s != null) return false;
  w.pins[id] = { s: Math.round(s / 5) * 5, from: Math.round(from / 5) * 5, order };
  replan(w);
  return true;
}
export function unpin(w, id) { delete w.pins[id]; replan(w); }

/** Put her after the ships that already have a place, as soon as there is room. */
export function goNext(w, id) {
  const ship = w.ships.find((x) => x.id === id);
  if (!ship || ship.s != null) return false;
  delete w.pins[id];
  replan(w);
  const b = nextFree(w, ship);
  return Boolean(b) && pin(w, id, b.s, 0, b.from);
}

/** Send her in ahead of everyone who is still waiting. */
export function goFirst(w, id) {
  const others = w.pins;
  w.pins = {};
  const ship = w.ships.find((x) => x.id === id);
  if (!ship || ship.s != null) { w.pins = others; return false; }
  // Find the first stretch that comes free among the ships already on the quay.
  const quay = w.port.quays[ship.quay];
  const rule = w.rule;
  w.rule = 'hand';
  let best = null;
  const spots = new Set([0, quay.length - ship.len]);
  for (const o of w.ships) if (o.quay === ship.quay && o.s != null) { spots.add(o.s); spots.add(o.s + o.len); spots.add(o.s - ship.len); spots.add(o.s + o.len - ship.len); }
  for (const s of spots) {
    if (s < 0 || s + ship.len > quay.length) continue;
    w.pins = { [id]: { s, from: 0, order: 0 } };
    replan(w);
    const p = w.plan[id];
    if (!best || p.from < best.from) best = { s, from: p.from };
  }
  w.rule = rule;
  w.pins = others;
  return pin(w, id, best.s, 0);
}
