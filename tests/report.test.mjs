import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, advance } from '../src/sim/engine.js';
import { figures, pressure, situation } from '../src/sim/report.js';
import { trial, spread, remedies, RATES } from '../src/sim/experiment.js';
import { PORT, DAY, HOUR, setPath } from '../src/sim/config.js';

test('the figures add up', () => {
  const w = advance(createWorld({ seed: 'sum' }), 20 * DAY);
  const f = figures(w);
  assert.ok(Math.abs(Object.values(f.waits).reduce((a, b) => a + b, 0) - f.total) < 1e-6);
  assert.ok(Math.abs(f.queue * f.days * 24 - f.total) < 1e-6, 'average queue times hours is the waiting');
  for (const v of [...Object.values(f.quay), ...Object.values(f.cranes)]) assert.ok(v >= 0 && v <= 1, String(v));
  assert.ok(figures(createWorld()) === null);
});
test('the headline counts the ships that wait', () => {
  const w = advance(createWorld({ seed: 'head', port: setPath(PORT, 'perWeek', 36) }), 14 * DAY);
  const x = situation(w);
  assert.equal(x.anchor, w.ships.filter((s) => s.state === 'anchor').length);
  assert.ok(x.anchor > 3 && x.cause && x.held <= x.anchor && x.longest.waited >= HOUR);
});
test('waiting climbs with traffic, and steeply near the limit', () => {
  const wait = (rate) => spread([1, 2, 3, 4].map((i) => trial(setPath(PORT, 'perWeek', rate), 'fcfs', `r${i}`).wait)).mean;
  const [low, mid, high] = [12, 24, 36].map(wait);
  assert.ok(low < mid && mid < high);
  assert.ok(high - mid > 2 * (mid - low), `${low} ${mid} ${high}`);
  assert.ok(RATES.length > 5);
});
test('pressure tells a port that copes from one that cannot', () => {
  const most = (p) => Math.max(...Object.values(pressure(p)).map((x) => x.most));
  assert.ok(most(PORT) < 0.85);
  assert.ok(most(setPath(PORT, 'perWeek', 46)) > 1);
  // Past the limit the queue grows from week to week.
  const w = createWorld({ seed: 'end', port: setPath(PORT, 'perWeek', 46) });
  advance(w, 21 * DAY); const a = situation(w).anchor;
  advance(w, 21 * DAY); assert.ok(situation(w).anchor > a * 1.5);
});
test('each remedy changes one thing and never makes a big port worse', () => {
  const list = remedies(PORT, 'fcfs');
  assert.equal(new Set(list.map((r) => r.key)).size, list.length);
  for (const r of list) assert.ok(r.rule || JSON.stringify(r.port) !== JSON.stringify(PORT), r.key);
  const twoWay = list.find((r) => r.key === 'twoWay');
  const d = spread([1, 2, 3, 4, 5].map((i) => trial(twoWay.port, 'fcfs', `m${i}`).wait - trial(PORT, 'fcfs', `m${i}`).wait));
  assert.ok(d.mean < 0.5);
});
