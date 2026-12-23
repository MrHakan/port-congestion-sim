import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, step, advance, setRule, pin, unpin, goFirst, tugsFor, stops } from '../src/sim/engine.js';
import { PORT, DAY, HOUR, IN, OUT, FOLLOW, TYPES, LIMITS, clone, setPath, cleanPort } from '../src/sim/config.js';
import { closedAt, pinnedAt, tide, tideNeeded } from '../src/sim/nature.js';

const RULES = ['fcfs', 'short', 'cost', 'look'];
const port = (change) => Object.entries(change).reduce((p, [k, v]) => setPath(p, k, v), clone(PORT));
const calls = (w) => [...w.gone, ...w.ships].map((s) => `${s.id} ${s.name} ${s.type} ${s.eta} ${s.work}`).sort().join('\n');

test('every rule and every port meets the same ships in the same weather', () => {
  const worlds = [...RULES.map((rule) => createWorld({ seed: 'same', rule })), createWorld({ seed: 'same', port: port({ pilots: 5, 'quays.box.cranes': 9 }) })];
  for (const w of worlds) advance(w, 14 * DAY);
  for (const w of worlds.slice(1)) {
    assert.equal(calls(w), calls(worlds[0]));
    assert.deepEqual(w.weather, worlds[0].weather);
  }
});

test('the same seed gives the same history; another seed does not', () => {
  const run = (seed) => JSON.stringify(advance(createWorld({ seed }), 6 * DAY));
  assert.equal(run('a'), run('a'));
  assert.notEqual(run('a'), run('b'));
});

test('a saved port carries on exactly as if it had never been put away', () => {
  const a = advance(createWorld({ seed: 'save', rule: 'look' }), 5 * DAY);
  const b = JSON.parse(JSON.stringify(a));
  assert.equal(JSON.stringify(advance(b, 3 * DAY)), JSON.stringify(advance(a, 3 * DAY)));
});

test('no ship sails with work left, and every hour of waiting is counted once', () => {
  for (const rule of RULES) {
    const w = advance(createWorld({ seed: `work-${rule}`, rule, port: port({ weather: 2 }) }), 28 * DAY);
    assert.ok(w.gone.length > 40, `${rule}: only ${w.gone.length} sailed`);
    for (const g of w.gone) assert.equal(g.moved, g.work, `${g.name} left cargo behind`);
    const all = [...w.gone, ...w.ships];
    const byShip = all.reduce((n, s) => n + s.waited, 0);
    const byCause = Object.values(w.sum.waits).reduce((a, b) => a + b, 0);
    // The area under the queue is the sum of the waits: Little's law, exactly.
    assert.equal(byShip, w.sum.queue);
    assert.equal(byCause, w.sum.queue);
    for (const s of all) assert.equal(Object.values(s.waits).reduce((a, b) => a + b, 0), s.waited);
  }
});

test('ships never overlap on the quay and cranes, pilots and tugs are never overbooked', () => {
  for (const change of [{}, { 'quays.box.cranes': 2, 'quays.bulk.cranes': 2, pilots: 1, tugs: 3 }, { perWeek: 45, twoWay: true, pilots: 5, tugs: 9 }]) {
    const w = createWorld({ seed: 'tight', rule: 'look', port: port(change) });
    for (let i = 0; i < (14 * DAY) / 5; i++) {
      step(w);
      const t = w.now - 5;
      for (const [name, quay] of Object.entries(w.port.quays)) {
        const on = w.ships.filter((s) => s.quay === name && s.s != null && !(s.state === 'in' && t < s.moveIn + IN.alongside) && !(s.state === 'out' && t >= s.moveOut + OUT.clear)).sort((a, b) => a.s - b.s);
        on.forEach((s, k) => {
          assert.ok(s.s >= 0 && s.s + s.len <= quay.length);
          if (k) assert.ok(on[k - 1].s + on[k - 1].len <= s.s, `${on[k - 1].name} and ${s.name} overlap`);
        });
        const cranes = w.ships.filter((s) => s.quay === name).reduce((n, s) => n + s.cranes, 0);
        assert.ok(cranes <= quay.cranes, `${cranes} of ${quay.cranes} cranes at ${name}`);
      }
      const busy = (list) => list.filter((b) => b.from <= t && b.to > t).reduce((n, b) => n + b.n, 0);
      assert.ok(busy(w.use.pilots) <= w.port.pilots);
      assert.ok(busy(w.use.tugs) <= w.port.tugs);
    }
  }
});

test('the channel: never two ways at once unless it is wide enough, never too close', () => {
  const check = (twoWay) => {
    const w = createWorld({ seed: 'lane', port: port({ perWeek: 40, twoWay, pilots: 6, tugs: 10 }) });
    const seen = new Map();
    for (let i = 0; i < (21 * DAY) / 5; i++) { step(w); for (const c of w.use.channel) seen.set(`${c.way}${c.from}`, c); }
    const all = [...seen.values()];
    let meet = 0;
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
      if (a.way === b.way) assert.ok(Math.abs(a.from - b.from) >= FOLLOW);
      else if (a.from < b.to && b.from < a.to) meet++;
    }));
    return meet;
  };
  assert.equal(check(false), 0);
  assert.ok(check(true) > 0);
});

test('moves keep to the weather and the water, cranes stop in a gale', () => {
  const w = createWorld({ seed: 'gale', port: port({ weather: 2 }) });
  let closedHours = 0; let pinnedHours = 0; let deep = 0;
  for (let i = 0; i < (28 * DAY) / 5; i++) {
    const before = new Map(w.ships.map((s) => [s.id, s.left]));
    step(w);
    const t = w.now - 5;
    closedHours += closedAt(w, t) ? 1 : 0;
    for (const s of w.ships) {
      if (s.moveIn === t || s.moveOut === t) {
        const [way, draught, m] = s.moveOut === t ? ['out', s.draughtOut, OUT] : ['in', s.draughtIn, IN];
        assert.ok(!closedAt(w, t), `${s.name} moved ${way} in closed weather`);
        for (let x = t + m.channelFrom; x <= t + m.channelTo; x += 15) {
          assert.ok(w.port.channelDepth + tide(w, x) >= draught * (1 + LIMITS.ukc) - 1e-9, `${s.name} short of water`);
        }
        if (tideNeeded(w.port, draught) > 0) deep++;
      }
      if (pinnedAt(w, t) && before.has(s.id) && s.state === 'quay' && before.get(s.id) > 0) { pinnedHours++; assert.equal(s.left, before.get(s.id)); }
    }
  }
  assert.ok(closedHours > 20 && pinnedHours > 0 && deep > 5, `${closedHours} closed, ${pinnedHours} pinned, ${deep} on the tide`);
});

test('the standing port takes every ship that comes, and none waits for ever', () => {
  for (const rule of RULES) {
    for (const seed of ['p', 'q', 'r']) {
      const w = advance(createWorld({ seed, rule }), 42 * DAY);
      assert.equal(w.sum.away, 0);
      const limit = rule === 'fcfs' || rule === 'look' ? 12 * 24 : 40 * 24;
      for (const s of w.ships) assert.ok(s.waited / HOUR < limit, `${rule}/${seed}: ${s.name} has waited ${s.waited / HOUR} h`);
    }
  }
});

test('a ship the port can never take is sent on, not left at anchor', () => {
  const small = port({ 'quays.box.length': 300 });
  const w = createWorld({ seed: 'long', port: small, fleet: [{ name: 'Too Long', type: 'container', loa: 330, eta: 30 }, { name: 'Fits', type: 'container', loa: 180, eta: 30 }] });
  advance(w, DAY);
  assert.equal(w.sum.away, 1);
  assert.ok([...w.ships, ...w.gone].some((s) => s.name === 'Fits') && ![...w.ships, ...w.gone].some((s) => s.name === 'Too Long'));
  assert.ok(w.log.some((l) => l.what === 'away' && l.name === 'Too Long'));
});

test('first come first served keeps its word on each quay when all ships are alike', () => {
  const fleet = Array.from({ length: 8 }, (_, i) => ({ name: `S${i}`, type: 'container', loa: 330, eta: 60 + i * 60, work: 1500, draughtIn: 10, draughtOut: 10, handling: 1 }));
  const w = advance(createWorld({ seed: 'queue', port: port({ weather: 0 }), fleet }), 12 * DAY);
  const order = w.gone.sort((a, b) => a.moveIn - b.moveIn).map((g) => g.name);
  assert.deepEqual(order, fleet.map((f) => f.name));
});

test('a place given by hand is kept, and the rule plans round it', () => {
  const w = advance(createWorld({ seed: 'pins', port: port({ perWeek: 34 }) }), 9 * DAY);
  const ship = w.ships.filter((s) => s.state === 'anchor' && s.quay === 'bulk').at(-1);
  assert.ok(ship, 'a ship is waiting');
  const others = Object.keys(w.plan).length;
  assert.ok(pin(w, ship.id, 0, w.now + 30 * HOUR));
  const p = w.plan[ship.id];
  assert.ok(p.pinned && p.s === 0 && p.from >= w.now + 30 * HOUR);
  assert.ok(Object.keys(w.plan).length >= others - 1);
  for (const [id, b] of Object.entries(w.plan)) if (+id !== ship.id && b.quay === p.quay && b.from < p.to && b.to > p.from) assert.ok(b.e <= p.s || b.s >= p.e);
  unpin(w, ship.id);
  assert.ok(!w.plan[ship.id]?.pinned);
  const was = w.plan[ship.id]?.from ?? Infinity;
  assert.ok(goFirst(w, ship.id));
  assert.ok(w.plan[ship.id].from <= was);
  for (let i = 0; i < 12 * 24 * 6 && ship.state === 'anchor'; i++) step(w);
  assert.notEqual(ship.state, 'anchor');
});

test('by hand means by hand: a ship without a place stays at anchor', () => {
  const w = createWorld({ seed: 'hand', rule: 'hand', port: port({ weather: 0 }), fleet: [{ name: 'A', type: 'container', loa: 200, eta: 10, work: 500 }, { name: 'B', type: 'container', loa: 200, eta: 10, work: 500 }] });
  advance(w, 60);
  const [a, b] = w.ships;
  pin(w, a.id, 100, 0);
  advance(w, DAY / 2);
  assert.equal(a.state, 'quay');
  assert.equal(a.s, 100);
  assert.equal(b.state, 'anchor');
  assert.equal(b.cause, 'unplaced');
  setRule(w, 'fcfs');
  advance(w, 6 * HOUR);
  assert.notEqual(b.state, 'anchor');
});

test('settings from a link are kept within the sheet\'s limits', () => {
  const p = cleanPort({ perWeek: 9999, pilots: -3, quays: { box: { cranes: 7.4, length: 'x' } }, twoWay: 1 });
  assert.equal(p.perWeek, 50);
  assert.equal(p.pilots, 1);
  assert.equal(p.quays.box.cranes, 7);
  assert.equal(p.quays.box.length, PORT.quays.box.length);
  assert.equal(p.twoWay, true);
  assert.deepEqual(cleanPort({}), PORT);
});

test('every kind of ship has what the port needs to know', () => {
  const w = advance(createWorld({ seed: 'kinds' }), 21 * DAY);
  for (const s of w.ships) {
    assert.ok(s.most >= 1 && s.most <= TYPES[s.type].most && s.cost > 0 && s.work > 0 && s.len >= s.loa);
    assert.ok([1, 2, 3].includes(tugsFor(s)));
    if (s.state === 'anchor') assert.ok(stops(w, s, 'in') === null || typeof stops(w, s, 'in') === 'string');
  }
});
