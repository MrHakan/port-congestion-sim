// Reads the state and says what is going on, in numbers. The words are in src/i18n.
import { TYPES, LIMITS, HOUR, DAY, IN, QUAYS } from './config.js';
import { makeShip, streamsFor, shuffledNames, closedAt, fogAt, pinnedAt } from './nature.js';
import { likelyCranes, stayOf } from './planner.js';

/** Averages over the last `hours` (a week unless told otherwise). */
export function figures(w, hours = 168) {
  const h = w.hist;
  if (!h.length) return null;
  const from = h[Math.max(0, h.length - 1 - hours)];
  const minutes = Math.max(HOUR, w.now - from.t);
  const waits = {};
  let total = 0;
  for (const [k, v] of Object.entries(w.sum.waits)) {
    const d = v - (from.waits[k] ?? 0);
    if (d > 0) { waits[k] = d / HOUR; total += d / HOUR; }
  }
  const arrived = w.sum.arrived - from.arrived;
  const use = (now, then, size) => Object.fromEntries(QUAYS.map((q) => [q, (now[q] - then[q]) / (size(w.port.quays[q]) * minutes)]));
  return {
    days: minutes / DAY, arrived, waits, total,
    perShip: arrived ? total / arrived : 0,
    queue: (w.sum.queue - from.queue) / minutes, // average number waiting
    costPerDay: ((w.sum.cost - from.cost) / minutes) * DAY,
    quay: use(w.sum.metres, from.metres, (q) => q.length),
    cranes: use(w.sum.cranes, from.cranes, (q) => q.cranes),
  };
}

/** Work brought to each quay as a share of what it can do. Near 1 the queue has no end. */
const known = new Map();
export function pressure(port) {
  const key = JSON.stringify([port.mix, port.quays, port.perWeek]);
  if (known.has(key)) return known.get(key);
  const streams = streamsFor('pressure');
  const w = { port, streams, names: shuffledNames(streams), lastId: 0 };
  const N = 600;
  const load = Object.fromEntries(QUAYS.map((q) => [q, { metres: 0, cranes: 0 }]));
  for (let i = 0; i < N; i++) {
    const s = makeShip(w, 0);
    const n = likelyCranes(w, s);
    // Her berth is also taken while she comes in, and for a while until the next can follow her.
    load[s.quay].metres += s.len * (stayOf(w, s) + IN.alongside - 20);
    load[s.quay].cranes += (s.work / (TYPES[s.type].rate * Math.pow(n, LIMITS.share))) * HOUR * n;
  }
  const out = {};
  for (const q of QUAYS) {
    const k = port.perWeek / N / (7 * DAY);
    out[q] = { metres: (load[q].metres * k) / port.quays[q].length, cranes: (load[q].cranes * k) / port.quays[q].cranes };
    out[q].most = Math.max(out[q].metres, out[q].cranes);
  }
  if (known.size > 200) known.clear();
  known.set(key, out);
  return out;
}

/** The facts behind the headline. */
export function situation(w) {
  const anchor = w.ships.filter((s) => s.state === 'anchor');
  const ready = w.ships.filter((s) => s.state === 'ready');
  const why = {};
  for (const s of anchor) if (s.cause) why[s.cause] = (why[s.cause] ?? 0) + 1;
  const top = Object.entries(why).sort((a, b) => b[1] - a[1])[0] ?? null;
  const onBerth = {};
  for (const s of anchor) if (s.cause === 'berth') onBerth[s.quay] = (onBerth[s.quay] ?? 0) + 1;
  const quay = Object.entries(onBerth).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const longest = anchor.reduce((a, s) => (!a || s.waited > a.waited ? s : a), null);
  const now = Math.max(0, w.now - 5);
  let opens = null;
  if (closedAt(w, now)) for (opens = Math.floor(now / HOUR) * HOUR; closedAt(w, opens) && opens < now + 72 * HOUR;) opens += HOUR;
  return {
    anchor: anchor.length, ready: ready.length, cause: top?.[0] ?? null, held: top?.[1] ?? 0, quay, longest,
    closed: closedAt(w, now) ? (fogAt(w, now) ? 'fog' : 'wind') : null, opens, pinned: pinnedAt(w, now),
    moving: w.ships.filter((s) => s.state === 'in' || s.state === 'out').length,
    alongside: w.ships.filter((s) => s.state === 'quay' || s.state === 'ready').length,
  };
}
