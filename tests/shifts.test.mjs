import test from 'node:test';
import assert from 'node:assert/strict';
import { SHIFTS, shiftUnder, startShift, shiftOver, shiftBill } from '../src/sim/shifts.js';
import { step, goNext, pin } from '../src/sim/engine.js';
import en from '../src/i18n/en.js';
import tr from '../src/i18n/tr.js';

for (const shift of SHIFTS) {
  test(`shift "${shift.id}": the best plan found is real, and worth looking for`, () => {
    assert.equal(Math.round(shiftUnder(shift, 'given', shift.best.order).cost), shift.best.cost);
    const rules = ['fcfs', 'short', 'cost', 'look'].map((r) => shiftUnder(shift, r).cost);
    for (const c of rules) assert.ok(shift.best.cost <= c + 1);
    assert.ok(shift.best.cost < rules[0] * 0.9, 'planning beats first come, first served by a tenth');
    assert.ok(en.shifts.s[shift.id] && tr.shifts.s[shift.id] && en.shifts.lesson[shift.id] && tr.shifts.lesson[shift.id]);
  });
}

test('placing ships one after another by hand is as good as first come, first served', () => {
  for (const shift of SHIFTS) {
    const w = startShift(shift);
    for (const s of [...w.ships].sort((a, b) => a.eta - b.eta)) {
      const before = Object.fromEntries(Object.entries(w.plan).map(([id, p]) => [id, p.from]));
      assert.ok(goNext(w, s.id));
      for (const [id, from] of Object.entries(before)) assert.equal(w.plan[id].from, from, `${s.name} pushed another ship back`);
    }
    assert.equal(Object.keys(w.plan).length, shift.fleet.length);
    for (let i = 0; i < 12 * 24 * 20 && !shiftOver(w); i++) step(w);
    assert.ok(shiftOver(w));
    const mine = shiftBill(w).cost;
    const fcfs = shiftUnder(shift, 'fcfs').cost;
    assert.ok(mine < fcfs * 1.12, `${shift.id}: ${Math.round(mine)} against ${Math.round(fcfs)}`);
  }
});

test('a ship dropped where another lies goes in when that berth is clear', () => {
  const w = startShift(SHIFTS[0]);
  const [a, b] = w.ships;
  pin(w, a.id, 0, 200);
  pin(w, b.id, 0, 300);
  assert.ok(w.plan[b.id].from >= w.plan[a.id].to);
});
