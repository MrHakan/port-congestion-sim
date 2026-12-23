import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const list = (d) => readdirSync(new URL(d, root), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? list(`${d}${e.name}/`) : [`${d}${e.name}`]));

test('everything the page needs is kept for offline use, and exists', () => {
  const kept = [...read('sw.js').match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  for (const f of kept) if (f !== './') assert.ok(existsSync(new URL(f, root)), `${f} is missing`);
  for (const f of [...list('src/'), ...list('styles/'), ...list('assets/').filter((x) => !x.endsWith('.txt'))]) assert.ok(kept.includes(f), `${f} is not in sw.js`);
});
test('the version is the same everywhere', () => assert.match(read('sw.js'), new RegExp(`roadstead-${JSON.parse(read('package.json')).version.replaceAll('.', '\\.')}'`)));
test('nothing is loaded from another site', () => {
  for (const f of ['index.html', ...list('src/'), ...list('styles/')]) {
    for (const [, url] of read(f).matchAll(/(?:src=|href=|url\(|import\(|from |fetch\()\s*["']?(https?:\/\/[^"')\s]+)/g)) assert.ok(url.startsWith('https://github.com/MrHakan/'), `${f}: ${url}`);
  }
});
