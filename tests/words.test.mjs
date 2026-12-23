import test from 'node:test';
import assert from 'node:assert/strict';
import en from '../src/i18n/en.js';
import tr from '../src/i18n/tr.js';
import { CAUSES, RULES, QUAYS, TYPES, KNOBS, PORT } from '../src/sim/config.js';
import { remedies } from '../src/sim/experiment.js';

const shape = (o, path = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? (Array.isArray(v) ? [`${path}${k}[${v.length}]`, ...shape(v, `${path}${k}.`)] : shape(v, `${path}${k}.`)) : [`${path}${k}:${typeof v}`]));
test('both languages say the same things', () => assert.deepEqual(shape(tr).sort(), shape(en).sort()));
test('everything the engine can report has a name', () => {
  for (const L of [en, tr]) {
    for (const c of CAUSES) { assert.ok(L.cause[c]); if (!['weather'].includes(c)) assert.equal(typeof L.head[c](2, 3, L.atQuay.box), 'string'); }
    for (const r of RULES) assert.equal(L.rules[r].length, 2);
    for (const q of QUAYS) assert.ok(L.quay[q] && L.atQuay[q]);
    for (const t of Object.keys(TYPES)) assert.ok(L.type[t]);
    for (const [path, min, max, step] of KNOBS) { const words = L.port[path]?.[1]; assert.ok(L.port[path]); if (words) assert.equal(words.length, Math.round((max - min) / step) + 1, path); }
    for (const r of remedies(PORT, 'fcfs')) assert.ok(L.help.r[r.key], r.key);
  }
});
