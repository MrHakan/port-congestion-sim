// The berth plan: a rectangle for every ship, so many metres of quay for so many hours.
import { TYPES, LIMITS, HOUR, IN, OUT } from './config.js';
import { firstWindow } from './nature.js';

const AHEAD = 48 * HOUR; // ships due within this time get a place in the plan
// In a one-way channel the next ship starts in only when the last one is out of it.
const turn = (w) => (w.port.twoWay ? 0 : OUT.channelTo - IN.channelFrom + IN.alongside - OUT.clear);
const DEPTH = 14; // ships of one quay planned at a time; the rest wait their turn on paper

/** Cranes a ship can expect once alongside. */
export function likelyCranes(w, ship) {
  const q = w.port.quays[ship.quay];
  return Math.max(1, Math.min(ship.most, Math.round((q.cranes * ship.len) / (0.72 * q.length))));
}
const hoursOfWork = (ship, left, cranes) =>
  (left / (TYPES[ship.type].rate * Math.pow(Math.max(1, cranes), LIMITS.share))) * HOUR;

/** Minutes from coming alongside to a clear berth, as far as anyone can tell beforehand. */
export function stayOf(w, ship) {
  const T = TYPES[ship.type];
  return IN.allFast - IN.alongside + T.prep + hoursOfWork(ship, ship.work, likelyCranes(w, ship)) + T.post + OUT.clear;
}

/** When the berth of a ship already in port should be clear again. */
export function clearTime(w, ship) {
  const T = TYPES[ship.type];
  if (ship.state === 'out') return ship.moveOut + OUT.clear;
  let sail;
  if (ship.state === 'ready') sail = w.now;
  else if (ship.state === 'in') sail = ship.moveIn + IN.allFast + T.prep + hoursOfWork(ship, ship.work, likelyCranes(w, ship)) + T.post;
  else if (ship.done != null) sail = ship.done + T.post;
  else sail = Math.max(w.now, ship.allFast + T.prep) + hoursOfWork(ship, ship.left, ship.cranes || likelyCranes(w, ship)) + T.post;
  return firstWindow(w, ship, 'out', Math.max(w.now, sail)) + OUT.clear;
}

/** Best place for a length of quay between the blocks that overlap [from, to), or -1. Blocks are kept in order along the quay. */
function place(blocks, quayLength, len, from, to) {
  let room = Infinity;
  let best = -1;
  let edge = 0;
  for (let i = 0; i <= blocks.length; i++) {
    const b = blocks[i];
    if (b && (b.from >= to || b.hold <= from)) continue;
    const gap = (b ? b.s : quayLength) - edge;
    if (gap >= len && gap < room) { room = gap; best = !b && edge > 0 ? quayLength - len : edge; }
    if (b && b.e > edge) edge = b.e;
  }
  return best;
}

/** Put one ship in the first place that is long enough, free long enough, and has water and weather. */
function fit(item, blocks, quayLength) {
  let t = item.earliest;
  for (;;) {
    const from = item.window(t);
    const hold = from + item.stay + item.turn;
    const s = place(blocks, quayLength, item.len, from, hold);
    if (s >= 0) return { id: item.id, s, e: s + item.len, from, to: from + item.stay, hold };
    // Nothing changes until the next ship on this quay has gone.
    let next = Infinity;
    for (const b of blocks) if (b.hold > from && b.hold < next) next = b.hold;
    if (next === Infinity) return null;
    t = next;
  }
}

function itemFor(w, ship) {
  const cache = new Map();
  return {
    id: ship.id, len: ship.len, cost: ship.cost, eta: ship.eta,
    stay: stayOf(w, ship), turn: turn(w),
    earliest: Math.max(w.now, ship.eta) + IN.alongside,
    here: ship.state === 'anchor',
    window(t) {
      if (!cache.has(t)) cache.set(t, firstWindow(w, ship, 'in', t - IN.alongside) + IN.alongside);
      return cache.get(t);
    },
  };
}

const insert = (blocks, b) => {
  let i = blocks.length;
  while (i > 0 && blocks[i - 1].s > b.s) i--;
  blocks.splice(i, 0, b);
};

function lay(order, fixed, quayLength) {
  const blocks = fixed.slice();
  const laid = [];
  for (const item of order) {
    const b = fit(item, blocks, quayLength);
    if (b) { insert(blocks, b); laid.push(b); }
  }
  return laid;
}

const byEta = (a, b) => a.eta - b.eta || a.id - b.id;
const ORDER = {
  fcfs: byEta,
  short: (a, b) => a.stay - b.stay || a.id - b.id,
  cost: (a, b) => b.cost / b.stay - a.cost / a.stay || a.id - b.id,
};
const ordered = (items, rule) => [...items.filter((i) => i.here).sort(ORDER[rule]), ...items.filter((i) => !i.here).sort(byEta)];

/** An hour at anchor costs what the ship costs, and more the longer she has lain there. */
const pain = (item, from) => {
  const h = (from - item.eta - IN.alongside) / HOUR;
  return (item.cost + 60) * h * (1 + h / 60);
};

/** Try many orders and keep the cheapest: the whole plan is weighed, not one ship at a time. */
function lookAhead(w, quay, items, fixed, quayLength, search) {
  const byId = new Map(items.map((i) => [i.id, i]));
  let best = null;
  const consider = (order) => {
    const laid = lay(order, fixed, quayLength);
    let cost = (order.length - laid.length) * 1e9;
    for (const b of laid) cost += pain(byId.get(b.id), b.from);
    if (!best || cost < best.cost - 1) best = { order, laid, cost };
  };
  // Start from the order settled on last time, so the plan does not jump about for nothing.
  const last = (w.order[quay] ?? []).filter((id) => byId.has(id)).map((id) => byId.get(id));
  consider([...last, ...ordered(items.filter((i) => !last.includes(i)), 'fcfs')]);
  if (search && items.length > 1) {
    for (const rule of ['fcfs', 'cost', 'short']) consider(ordered(items, rule));
    let r = (w.now * 7919 + items.length * 104729) >>> 0;
    const rnd = (n) => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return Math.floor((r / 4294967296) * n); };
    for (let i = Math.min(36, items.length * items.length); i > 0; i--) {
      const order = best.order.slice();
      const [x] = order.splice(rnd(order.length), 1);
      order.splice(rnd(order.length + 1), 0, x);
      consider(order);
    }
  }
  w.order[quay] = best.order.map((i) => i.id);
  return best.laid;
}

/** The first stretch that comes free for this ship, with everyone else's place left alone. */
export function nextFree(w, ship) {
  const blocks = w.ships.filter((o) => o.id !== ship.id && o.quay === ship.quay && w.plan[o.id]).map((o) => w.plan[o.id]).sort((a, b) => a.s - b.s);
  return fit(itemFor(w, ship), blocks, w.port.quays[ship.quay].length);
}

/** Draw the plan again from where things stand. */
export function replan(w, search = true) {
  const plan = {};
  const byShip = w.rule === 'given' && new Map(w.ships.map((x) => [x.id, x.name]));
  for (const [name, quay] of Object.entries(w.port.quays)) {
    const fixed = [];
    const items = [];
    for (const ship of w.ships) {
      if (ship.quay !== name) continue;
      if (ship.s != null && ship.state !== 'gone') {
        const b = { id: ship.id, s: ship.s, e: ship.s + ship.len, from: ship.moveIn + IN.alongside, to: Math.max(clearTime(w, ship), w.now) };
        b.hold = b.to + turn(w);
        if (b.to > w.now || ship.state !== 'out') { fixed.push(b); plan[ship.id] = { ...b, quay: name, firm: true }; }
      } else if (ship.state === 'anchor' || (ship.state === 'sea' && ship.eta < w.now + AHEAD)) items.push(itemFor(w, ship));
    }
    fixed.sort((a, b) => a.s - b.s);
    // Places given by hand come first; the rule works around them.
    const pinned = items.filter((i) => w.pins[i.id]).sort((a, b) => w.pins[a.id].order - w.pins[b.id].order || a.id - b.id);
    for (const item of pinned) {
      const pin = w.pins[item.id];
      const s = Math.max(0, Math.min(quay.length - item.len, pin.s));
      const clash = fixed.filter((b) => b.s < s + item.len && b.e > s);
      let from = item.window(Math.max(item.earliest, pin.from));
      for (let again = true; again;) {
        again = false;
        for (const b of clash) if (b.from < from + item.stay && b.hold > from) { from = item.window(b.hold); again = true; }
      }
      const b = { id: item.id, s, e: s + item.len, from, to: from + item.stay, hold: from + item.stay + item.turn };
      insert(fixed, b);
      plan[item.id] = { ...b, quay: name, pinned: true };
    }
    if (w.rule === 'hand') continue;
    const free = items.filter((i) => !w.pins[i.id]);
    if (w.rule === 'given') {
      const rank = (i) => w.given.indexOf(byShip.get(i.id));
      for (const b of lay(free.sort((a, b) => rank(a) - rank(b)), fixed, quay.length)) plan[b.id] = { ...b, quay: name };
      continue;
    }
    const first = ordered(free, w.rule === 'look' ? 'fcfs' : w.rule).slice(0, DEPTH);
    const laid = w.rule === 'look' ? (first.length ? lookAhead(w, name, first, fixed, quay.length, search) : []) : lay(first, fixed, quay.length);
    for (const b of laid) plan[b.id] = { ...b, quay: name };
  }
  w.plan = plan;
  w.dirty = false;
}
