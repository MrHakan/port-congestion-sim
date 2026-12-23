// Fair comparisons. Every port and every rule meets the same ships, on the same days, in the same
// weather; only the thing being tested differs. The first week fills the port and is not counted.
import { createWorld, advance } from './engine.js';
import { DAY, HOUR, QUAYS, clone, setPath } from './config.js';

export const WARM = 7;
export const DAYS = 28;

export function trial(port, rule, seed) {
  const w = advance(createWorld({ seed, port, rule }), (WARM + DAYS) * DAY);
  let ships = 0; let waited = 0; let cost = 0; let worst = 0; let away = 0;
  for (const s of [...w.gone, ...w.ships]) {
    if (s.eta < WARM * DAY || s.eta >= w.now) continue;
    ships++;
    waited += s.waited / HOUR;
    cost += (s.waited / HOUR) * s.cost;
    worst = Math.max(worst, s.waited / HOUR);
  }
  away = w.sum.away;
  const occupancy = Math.max(...QUAYS.map((q) => w.sum.metres[q] / (port.quays[q].length * w.now)));
  return { wait: waited / Math.max(1, ships), cost: cost / DAYS, worst, away, occupancy };
}

const T95 = [0, 12.71, 4.3, 3.18, 2.78, 2.57, 2.45, 2.36, 2.31, 2.26, 2.23, 2.2, 2.18, 2.16, 2.14, 2.13];
/** Mean and half-width of the 95% interval. */
export function spread(xs) {
  const n = xs.length;
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  if (n < 2) return { mean, half: Infinity };
  const sd = Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1));
  return { mean, half: ((T95[n - 1] ?? 2) * sd) / Math.sqrt(n) };
}

/** One change at a time: what a harbour master could ask for. */
export function remedies(port, rule) {
  const more = (path, by) => setPath(port, path, path.split('.').reduce((o, k) => o[k], port) + by);
  const list = [
    { key: 'boxCrane', port: more('quays.box.cranes', 1) },
    { key: 'bulkCrane', port: more('quays.bulk.cranes', 1) },
    { key: 'boxQuay', port: more('quays.box.length', 100) },
    { key: 'bulkQuay', port: more('quays.bulk.length', 100) },
    { key: 'jetty', port: more('quays.oil.length', 290) },
    { key: 'pilot', port: more('pilots', 1) },
    { key: 'tug', port: more('tugs', 1) },
    { key: 'dredge', port: more('channelDepth', 1) },
    { key: 'slots', port: setPath(port, 'cv', Math.max(0, port.cv - 0.6)) },
  ];
  list.find((r) => r.key === 'jetty').port.quays.oil.cranes += 2;
  if (!port.twoWay) list.push({ key: 'twoWay', port: setPath(port, 'twoWay', true) });
  if (rule !== 'look') list.push({ key: 'look', port: clone(port), rule: 'look' });
  return list;
}

export const RATES = [8, 12, 16, 20, 24, 28, 32, 36, 40, 44];
