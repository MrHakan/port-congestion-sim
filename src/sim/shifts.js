// Shifts to plan by hand. Each is a short list of ships with one thing to learn, and the same ships
// are then given to the rules, so your plan can be compared with theirs.
import { createWorld, step } from './engine.js';
import { PORT, clone, HOUR } from './config.js';

const h = (x) => Math.round((x * HOUR) / 5) * 5;
const ship = (name, type, loa, eta, work, more = {}) => ({ name, type, loa, eta: h(eta), work, handling: 1, ...more });
const light = { draughtIn: 10.6, draughtOut: 10.4 }; // deep enough at any tide
const calm = (hours, fog = [], base = 9) => ({
  wind: Array.from({ length: hours }, (_, i) => base + Math.round(3 * Math.sin(i / 5))),
  fog: Array.from({ length: hours }, (_, i) => (fog.some(([a, b]) => i >= a && i < b) ? 1 : 0)),
  dir: Array.from({ length: hours }, (_, i) => 220 + Math.round(10 * Math.sin(i / 9))),
});
const port = (change = {}) => { const p = clone(PORT); p.weather = 0; return Object.assign(p, change); };

export const SHIFTS = [
  {
    id: 'order',
    best: { cost: 148568, order: ["Martı", "Ithaca", "Lark", "Tern Island", "Queen Ada", "Gannet", "Nereid"] }, // tests/find-best.mjs
    port: port({ pilots: 3, tugs: 6 }), weather: calm(200),
    fleet: [
      ship('Queen Ada', 'container', 330, 0.5, 2600, light), ship('Ithaca', 'container', 320, 1, 2400, light),
      ship('Lark', 'container', 150, 1.5, 380), ship('Martı', 'container', 165, 2, 420),
      ship('Gannet', 'container', 145, 2.5, 340), ship('Nereid', 'container', 300, 3, 2000, light), ship('Tern Island', 'container', 170, 3.5, 450),
    ],
  },
  {
    id: 'tide',
    best: { cost: 82268, order: ["Sable Point", "Iron Gull", "Datça", "Hopewell", "Boreas", "Forseti", "Juniper"] }, // tests/find-best.mjs
    port: port({ pilots: 3, tugs: 6 }), weather: calm(200),
    fleet: [
      ship('Iron Gull', 'bulk', 280, 0.5, 52000, { loads: false, draughtIn: 12.3, draughtOut: 7.4 }),
      ship('Hopewell', 'general', 150, 1, 6500, { draughtIn: 7.8, draughtOut: 6.2 }),
      ship('Sable Point', 'bulk', 230, 2, 34000, { loads: false, draughtIn: 11.9, draughtOut: 7.1 }),
      ship('Datça', 'general', 120, 3, 4200, { draughtIn: 6.6, draughtOut: 6.1 }),
      ship('Forseti', 'general', 180, 4, 9800, { draughtIn: 9, draughtOut: 7 }),
      ship('Boreas', 'bulk', 215, 6, 30000, { loads: true, draughtIn: 7, draughtOut: 11.8 }),
      ship('Juniper', 'general', 110, 8, 3600, { draughtIn: 6.2, draughtOut: 6.4 }),
    ],
  },
  {
    id: 'fog',
    best: { cost: 225437, order: ["Selene", "Yalı", "Halcyon", "Aegean Star", "Cassia", "Fulmar", "Karaburun", "Bora", "Vega Trader", "Levanter"] }, // tests/find-best.mjs
    port: port(), weather: calm(200, [[2, 15]], 5),
    fleet: [
      ship('Yalı', 'general', 115, 1, 3900), ship('Fulmar', 'general', 140, 2, 5600), ship('Bora', 'container', 160, 3, 480), ship('Cassia', 'tanker', 135, 4, 26000, { loads: false }),
      ship('Karaburun', 'container', 240, 5, 2100), ship('Levanter', 'container', 235, 6, 1900), ship('Vega Trader', 'bulk', 240, 7, 40000, { loads: false, draughtIn: 10.4, draughtOut: 7 }),
      ship('Aegean Star', 'container', 290, 9, 1500), ship('Selene', 'tanker', 240, 10, 34000, { loads: false, draughtIn: 10.8, draughtOut: 7 }), ship('Halcyon', 'container', 320, 12, 1700),
    ],
  },
  {
    id: 'metres',
    best: { cost: 108398, order: ["Delfin", "Cape Verity", "Umbria", "Petrel", "Zephyr", "Rossa", "Osprey", "Willow Sea"] }, // tests/find-best.mjs
    port: port({ pilots: 3, tugs: 6 }), weather: calm(300),
    fleet: [
      ship('Cape Verity', 'bulk', 270, 0.5, 47000, { loads: false, draughtIn: 10.8, draughtOut: 7.2 }), ship('Rossa', 'general', 185, 1, 9000), ship('Delfin', 'bulk', 225, 1.5, 32000, { loads: false, draughtIn: 10.6, draughtOut: 7 }),
      ship('Osprey', 'general', 175, 2, 8600), ship('Umbria', 'bulk', 260, 3, 42000, { loads: true, draughtIn: 7, draughtOut: 10.8 }), ship('Willow Sea', 'general', 95, 4, 3000),
      ship('Petrel', 'general', 160, 5, 7200), ship('Zephyr', 'general', 100, 6, 3300),
    ],
  },
  {
    id: 'all',
    best: { cost: 230482, order: ["Coral Reach", "Thasos", "Ember Isle", "Ocean Crest", "Altair", "Imroz", "Valiant", "Poyraz", "Quintet", "Yakamoz", "Samos Pride", "Zinnia", "Pelagia", "Kestrel Bay"] }, // tests/find-best.mjs
    port: port({ weather: 1 }), weather: calm(300, [[20, 26]], 12),
    fleet: [
      ship('Ocean Crest', 'container', 335, 0.5, 2700), ship('Imroz', 'container', 175, 1, 520), ship('Altair', 'tanker', 245, 1.5, 46000, { loads: false, draughtIn: 12.2, draughtOut: 7.6 }),
      ship('Coral Reach', 'bulk', 275, 2, 50000, { loads: false, draughtIn: 12.2, draughtOut: 7.4 }), ship('Poyraz', 'general', 130, 3, 5000), ship('Kestrel Bay', 'container', 295, 4, 1950),
      ship('Ember Isle', 'general', 185, 5, 9900), ship('Thasos', 'container', 155, 7, 400), ship('Pelagia', 'tanker', 140, 8, 12000, { loads: false }), ship('Valiant', 'bulk', 210, 9, 29000, { loads: true, draughtIn: 7, draughtOut: 11.2 }),
      ship('Zinnia', 'container', 225, 11, 1100), ship('Quintet', 'general', 105, 13, 3400), ship('Samos Pride', 'container', 310, 15, 2300), ship('Yakamoz', 'container', 150, 17, 390),
    ],
  },
];

export const startShift = (shift, rule = 'hand') => createWorld({ seed: `shift-${shift.id}`, port: shift.port, rule, fleet: shift.fleet, weather: shift.weather });

/** Over once every ship has been alongside. */
export const shiftOver = (w) => w.fleet.length === 0 && w.ships.every((s) => ['quay', 'ready', 'out', 'gone'].includes(s.state));

/** What the shift has cost: each hour a ship lay waiting, at that ship's price. */
export const shiftBill = (w) => ({ cost: w.sum.cost, hours: w.sum.queue / HOUR });

export function shiftUnder(shift, rule, given = null) {
  const w = startShift(shift, rule);
  w.given = given;
  for (let i = 0; i < 12 * 24 * 20 && !shiftOver(w); i++) step(w);
  return shiftBill(w);
}
