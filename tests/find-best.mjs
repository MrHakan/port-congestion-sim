// Looks for the cheapest order of ships for each shift by trying many. Prints what goes in shifts.js.
//   node tests/find-best.mjs [shift] [tries]
import { SHIFTS, shiftUnder } from '../src/sim/shifts.js';
const [only, tries = 1500] = process.argv.slice(2);
let r = 12345;
const rnd = (n) => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return Math.floor((r / 4294967296) * n); };
for (const shift of SHIFTS.filter((s) => !only || s.id === only)) {
  let best = null;
  for (let restart = 0; restart < 4; restart++) {
    let order = restart === 1 && shift.best ? [...shift.best.order] : shift.fleet.map((f) => f.name);
    for (let i = 0; restart > 1 && i < 20; i++) order.push(...order.splice(rnd(order.length), 1));
    let cost = shiftUnder(shift, 'given', order).cost;
    for (let i = 0; i < tries / 4; i++) {
      const next = order.slice();
      const [x] = next.splice(rnd(next.length), 1);
      next.splice(rnd(next.length + 1), 0, x);
      const c = shiftUnder(shift, 'given', next).cost;
      if (c <= cost) { cost = c; order = next; }
    }
    if (!best || cost < best.cost) best = { cost, order };
  }
  console.log(shift.id, Math.round(best.cost), JSON.stringify(best.order));
}
