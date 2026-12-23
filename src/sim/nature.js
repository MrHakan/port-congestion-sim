// What the port cannot choose: tide, wind, fog and which ships turn up. Everything here depends on
// the seed and the port only, never on how the port is run.
import { draw, between, normal, gammaUnit, hash } from './rng.js';
import { TYPES, LIMITS, HOUR, IN, OUT } from './config.js';

// --- Tide: two constituents, so springs and neaps come and go -----------------------------------
const M2 = 745.2;
const S2 = 720;
export function tide(w, t) {
  const r = w.port.tideRange;
  return r * (0.5 + 0.36 * Math.cos((2 * Math.PI * (t + w.tidePhase)) / M2) + 0.14 * Math.cos((2 * Math.PI * t) / S2));
}
/** Height of tide a draught needs in the channel. */
export const tideNeeded = (port, draught) => draught * (1 + LIMITS.ukc) - port.channelDepth;

export function deepEnough(w, draught, from, to) {
  const need = tideNeeded(w.port, draught);
  if (need <= 0) return true;
  for (let t = from; t <= to; t += 15) if (tide(w, t) < need) return false;
  return true;
}

// --- Weather: hourly wind and fog, written as far ahead as anyone looks -------------------------
export function growWeather(w, until) {
  const { wind, fog, dir } = w.weather;
  const m = w.weather;
  const level = w.port.weather;
  while (wind.length * HOUR <= until) {
    const hour = wind.length;
    // A slow wander plus the odd gale and the odd bank of fog.
    m.x = 0.94 * m.x + 0.34 * normal(w.streams, 'wind');
    const gale = draw(w.streams, 'wind');
    const bank = draw(w.streams, 'fog');
    const size = draw(w.streams, 'fog');
    if (m.gale <= 0 && gale < 0.0035 * level) m.gale = 10 + Math.round(size * 14);
    if (m.fogLeft <= 0 && m.gale <= 0 && bank < 0.0075 * level && hour % 24 < 9) m.fogLeft = 3 + Math.round(size * 9);
    m.lift += ((m.gale > 0 ? 24 : 0) - m.lift) * 0.3;
    m.d += 5 * normal(w.streams, 'wind');
    wind.push(Math.max(1, Math.round((10 + 4 * m.x + m.lift) * 10) / 10));
    fog.push(m.fogLeft > 0 && m.lift < 6 ? 1 : 0);
    dir.push(Math.round(m.d));
    m.gale--;
    m.fogLeft--;
  }
}
const hourOf = (list, t) => list[Math.min(list.length - 1, Math.max(0, Math.floor(t / HOUR)))];
export const windAt = (w, t) => hourOf(w.weather.wind, t);
export const fogAt = (w, t) => hourOf(w.weather.fog, t) === 1;
export const closedAt = (w, t) => fogAt(w, t) || windAt(w, t) > LIMITS.moveWind;
export const pinnedAt = (w, t) => windAt(w, t) > LIMITS.craneWind;
export function openThrough(w, from, to) {
  for (let t = from; t < to; t += HOUR) if (closedAt(w, t)) return false;
  return !closedAt(w, to);
}

/** First time at or after t when water and weather let the ship move. */
export function firstWindow(w, ship, way, t) {
  const m = way === 'in' ? IN : OUT;
  const draught = way === 'in' ? ship.draughtIn : ship.draughtOut;
  const last = way === 'in' ? IN.alongside : OUT.channelTo;
  // On a fixed five-minute grid, so asking from a little later never gives an earlier or an odd answer.
  t = Math.ceil(t / 5) * 5;
  for (let i = 0; i < 3000; i++, t += 5) {
    if (openThrough(w, t, t + last) && deepEnough(w, draught, t + m.channelFrom, t + m.channelTo)) return t;
  }
  return t;
}

// --- Ships --------------------------------------------------------------------------------------
const NAMES = ('Aegean Star,Bora,Martı,Kuzey Ege,Lodos,Blue Kestrel,Cobalt Trader,Nordic Vale,Amber Coast,Sable Point,Imroz,Calypso Dawn,' +
  'Orion Bay,Baltic Swan,Cape Verity,Silver Wake,Poyraz,Yakamoz,Meridian Joy,Iron Gull,Laguna Verde,Port Royal,Hera,Tern Island,' +
  'Golden Maris,Saffron Sea,Boreas,Cassia,Delfin,Eastern Crown,Fulmar,Gemlik,Halcyon,Isola Bella,Juniper,Karaburun,Levanter,Marmara Pearl,' +
  'Nereid,Ocean Crest,Petrel,Queen Ada,Rhodes Venture,Selene,Thasos,Ulysses K,Vega Trader,White Heron,Xanthe,Yeşilırmak,Zephyr,Altair,' +
  'Bosporus Lily,Coral Reach,Datça,Ember Isle,Forseti,Gannet,Hopewell,Ithaca,Jasmine Sea,Kestrel Bay,Lark,Mistral,Nova Trader,Osprey,' +
  'Pelagia,Quintet,Rossa,Samos Pride,Tramontane,Umbria,Valiant,Willow Sea,Yalı,Zinnia').split(',');

export const lengthOnQuay = (loa) => Math.ceil((loa * (1 + LIMITS.gap)) / 5) * 5;

export function makeShip(w, eta, given = {}) {
  const d = (lo, hi) => between(w.streams, 'ships', lo, hi);
  const id = ++w.lastId;
  let type = given.type;
  let pick = draw(w.streams, 'ships');
  if (!type) for (type of Object.keys(TYPES)) if ((pick -= w.port.mix[type]) < 0) break;
  const T = TYPES[type];
  // Smaller ships are commoner than big ones.
  const u = Math.pow(draw(w.streams, 'ships'), 1.35);
  const loa = given.loa ?? Math.round(T.loa[0] + (T.loa[1] - T.loa[0]) * u);
  const k = (loa - T.loa[0]) / (T.loa[1] - T.loa[0]);
  const spread = d(0.92, 1);
  const full = { container: 8.2 + 4.2 * k, bulk: 9.8 + 2.6 * k, general: 6 + 4 * k, tanker: 7.2 + 5.2 * k }[type] * spread;
  const ballast = full * 0.6;
  const loads = given.loads ?? draw(w.streams, 'ships') < { container: 0.5, bulk: 0.4, general: 0.5, tanker: 0.35 }[type];
  const lift = d(0.75, 1.25);
  const work = { container: (380 + 2000 * k) * lift, bulk: (24000 + 48000 * k) * lift, general: (3000 + 9500 * k) * lift, tanker: (9000 + 46000 * k) * lift }[type];
  const round = { container: 10, bulk: 500, general: 100, tanker: 500 }[type];
  const handling = Math.exp(0.16 * normal(w.streams, 'ships'));
  const n = w.names[(id - 1) % w.names.length];
  const again = Math.floor((id - 1) / w.names.length);
  const tenth = (x) => Math.round(x * 10) / 10;
  const box = type === 'container';
  return {
    id, type, quay: T.quay, loa, loads, eta,
    name: given.name ?? n + (again ? ` ${['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'][again - 1] ?? again + 1}` : ''),
    beam: Math.min(48, Math.round(loa / T.slim)),
    len: lengthOnQuay(loa),
    draughtIn: tenth(given.draughtIn ?? (box ? full : loads ? ballast : full)),
    draughtOut: tenth(given.draughtOut ?? (box ? full * d(0.93, 1) : loads ? full : ballast)),
    work: given.work ?? Math.round(work / round) * round,
    left: 0,
    handling: given.handling ?? handling,
    most: Math.max(1, Math.min(T.most, Math.floor(loa / T.perCrane))),
    cost: Math.round(({ container: 400 + 1800 * k, bulk: 450 + 500 * k, general: 180 + 270 * k, tanker: 500 + 900 * k }[type]) / 10) * 10,
    state: 'sea', s: null, cranes: 0, cause: null, waits: {}, waited: 0,
    moveIn: null, allFast: null, done: null, ready: null, moveOut: null,
  };
}

/** Announce every call inside the horizon. A shift brings its own list of ships instead. */
export function growArrivals(w, until) {
  if (w.fleet) {
    while (w.fleet.length && w.fleet[0].eta <= until) {
      const f = w.fleet.shift();
      w.ships.push(makeShip(w, f.eta, f));
    }
    return;
  }
  while (w.nextEta <= until) {
    w.ships.push(makeShip(w, Math.round(w.nextEta / 5) * 5));
    w.nextEta += gammaUnit(w.streams, 'arrivals', w.port.cv) * (10080 / w.port.perWeek);
  }
}

export function streamsFor(seed) {
  const s = {};
  for (const k of ['arrivals', 'ships', 'wind', 'fog', 'names']) s[k] = hash(`${seed}/${k}`) | 0;
  return s;
}
export function shuffledNames(streams) {
  const a = [...NAMES];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(draw(streams, 'names') * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
