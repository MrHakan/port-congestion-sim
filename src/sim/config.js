// The port, the ships that call and the limits they work to. Times are minutes, lengths metres,
// winds knots, money US dollars an hour. The figures are typical values for teaching, not one port's.

export const TICK = 5;
export const HOUR = 60;
export const DAY = 1440;

export const QUAYS = ['box', 'bulk', 'oil'];
export const RULES = ['fcfs', 'short', 'cost', 'look', 'hand'];
export const CAUSES = ['berth', 'held', 'unplaced', 'tide', 'weather', 'channel', 'pilots', 'tugs'];

export const PORT = {
  perWeek: 24, // ships calling
  cv: 1, // how unevenly they come: 0 on the clock, 1 at random, above 1 in bunches
  mix: { container: 0.44, bulk: 0.19, general: 0.23, tanker: 0.14 },
  quays: {
    box: { length: 800, depth: 14, cranes: 6 },
    bulk: { length: 560, depth: 14, cranes: 5 },
    oil: { length: 290, depth: 14, cranes: 2 },
  },
  pilots: 2,
  tugs: 4,
  channelDepth: 12,
  twoWay: false,
  tideRange: 2.4,
  weather: 1, // 0 calm, 1 an ordinary season, 2 winter
};

/** What the port sheet lets you change: [path, min, max, step]. */
export const KNOBS = [
  ['perWeek', 10, 50, 1],
  ['cv', 0, 1.6, 0.2],
  ['quays.box.cranes', 2, 12, 1],
  ['quays.box.length', 400, 1200, 50],
  ['quays.bulk.cranes', 2, 10, 1],
  ['quays.bulk.length', 350, 900, 50],
  ['quays.oil.length', 290, 580, 290],
  ['pilots', 1, 6, 1],
  ['tugs', 3, 10, 1],
  ['channelDepth', 12, 16, 0.5],
  ['twoWay', 0, 1, 1],
  ['weather', 0, 2, 1],
];

export const TYPES = {
  container: { quay: 'box', loa: [140, 340], slim: 7.4, rate: 27, perCrane: 62, most: 5, prep: 60, post: 60 },
  bulk: { quay: 'bulk', loa: [170, 285], slim: 6.7, rate: 700, perCrane: 75, most: 3, prep: 75, post: 60 },
  general: { quay: 'bulk', loa: [90, 190], slim: 6.3, rate: 190, perCrane: 48, most: 3, prep: 45, post: 45 },
  tanker: { quay: 'oil', loa: [120, 250], slim: 6.1, rate: 1700, perCrane: 90, most: 2, prep: 120, post: 90 },
};

export const LIMITS = {
  moveWind: 30, // pilots and tugs stop
  craneWind: 36, // cranes are pinned
  slowWind: 25, // cranes slow down
  ukc: 0.1, // water under the keel in the channel, as a share of the draught
  berthUkc: 0.5,
  gap: 0.1, // clear quay between ships, as a share of the ship's length
  share: 0.9, // cranes on one ship get in each other's way: n cranes work like n^0.9
};

// Moving a ship, in minutes from the start of the move.
export const IN = { channelFrom: 20, channelTo: 80, tugsFrom: 65, alongside: 100, allFast: 135, tugsTo: 140, pilotTo: 155 };
export const OUT = { clear: 40, channelFrom: 35, channelTo: 95, tugsTo: 60, done: 140, pilotTo: 115 };
export const FOLLOW = 20; // minutes between two ships going the same way

export const HORIZON = 72 * HOUR; // how far ahead a call is announced
export const clone = (o) => JSON.parse(JSON.stringify(o));

export function setPath(port, path, value) {
  const next = clone(port);
  const keys = path.split('.');
  const last = keys.pop();
  const host = keys.reduce((o, k) => o[k], next);
  host[last] = typeof host[last] === 'boolean' ? Boolean(value) : value;
  return next;
}
export const getPath = (port, path) => path.split('.').reduce((o, k) => o[k], port);

/** Keep a port read from a link or from storage within what the sheet allows. */
export function cleanPort(raw) {
  let port = clone(PORT);
  for (const [path, min, max, step] of KNOBS) {
    let v;
    try { v = Number(getPath(raw, path)); } catch { continue; }
    if (!Number.isFinite(v)) continue;
    v = Math.min(max, Math.max(min, min + Math.round((v - min) / step) * step));
    port = setPath(port, path, Math.round(v * 100) / 100);
  }
  return port;
}
