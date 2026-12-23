// Drives the real page: npm run test:browser
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

// require() also finds a Playwright installed for the whole machine.
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const base = '/port-congestion-sim/'; // the path it has on GitHub Pages
const server = createServer(async (q, a) => {
  const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  try {
    assert.ok(path.startsWith(base));
    const file = join(root, normalize(path.slice(base.length) || 'index.html'));
    const body = await readFile(file);
    a.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    a.end(body);
  } catch { a.writeHead(404); a.end(); }
}).listen(0);
await new Promise((r) => server.once('listening', r));
const url = `http://localhost:${server.address().port}${base}`;
const browser = await chromium.launch(process.env.BROWSER_EXECUTABLE_PATH ? { executablePath: process.env.BROWSER_EXECUTABLE_PATH } : {});
await mkdir(join(root, 'test-results'), { recursive: true });

async function open(options = {}, hash = '') {
  const context = await browser.newContext({ viewport: { width: 1366, height: 820 }, locale: 'en-GB', ...options });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost') && !r.url().startsWith('blob:')) errors.push(`asked ${r.url()}`); });
  await page.goto(url + hash);
  await page.waitForFunction(() => document.documentElement.dataset.ready);
  return { page, context, errors, app: (f, x) => page.evaluate(f, x) };
}
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'tr-TR' };

const checks = {
  async 'opens with a working port, runs, stops and changes rule'() {
    const { page, errors, app, context } = await open();
    assert.match(await page.textContent('h1'), /ships? (are|is) waiting/);
    assert.ok(await page.locator('.block.firm').count() >= 3 && await page.locator('.block.planned').count() >= 3);
    const t = await app(() => roadstead.T);
    await page.waitForTimeout(700);
    assert.ok(await app(() => roadstead.T) > t);
    await page.click('#play');
    const stopped = await app(() => roadstead.T);
    await page.waitForTimeout(300);
    assert.equal(await app(() => roadstead.T), stopped);
    await page.selectOption('#rule select', 'look');
    assert.equal(await app(() => roadstead.w.rule), 'look');
    await page.screenshot({ path: join(root, 'test-results/wide.png') });
    assert.deepEqual(errors, []);
    await context.close();
  },
  async 'a planned ship can be dragged, sent in first and handed back'() {
    const { page, errors, app, context } = await open();
    await page.click('#play');
    await page.click('#hint button');
    const id = await app(() => +document.querySelector('.block.planned').dataset.id);
    const box = await page.locator(`.block[data-id="${id}"]`).boundingBox();
    await page.mouse.move(box.x + 30, box.y + 12);
    await page.mouse.down();
    await page.mouse.move(box.x + 130, box.y + 30, { steps: 6 });
    assert.equal(await page.locator('.ghost').count(), 1);
    await page.mouse.up();
    assert.equal(await page.locator('.ghost').count(), 0);
    assert.ok(await app((i) => roadstead.w.pins[i] && roadstead.w.plan[i].pinned, id));
    assert.ok(await page.isVisible('#card'));
    await page.click('[data-act=free]');
    assert.ok(!(await app((i) => roadstead.w.pins[i], id)));
    await page.click('[data-act=first]');
    assert.ok(await app((i) => roadstead.w.plan[i].pinned, id));
    assert.ok(!(await page.textContent('#card')).match(/null|undefined|NaN/));
    // The same with the keyboard.
    await page.click('[data-act=close]');
    await page.locator('.block.planned').last().focus();
    await page.keyboard.press('Enter');
    assert.ok(await page.isVisible('#card'));
    assert.deepEqual(errors, []);
    await context.close();
  },
  async 'changing the port replays the same ships, and a link brings them back'() {
    const { page, errors, app, context } = await open();
    await page.click('#play');
    const names = await app(() => roadstead.w.ships.map((s) => s.id + s.name).slice(0, 3));
    await page.click('[data-sheet=port]');
    await page.locator('#sheet input[type=range]').nth(2).fill('9');
    await page.waitForFunction(() => roadstead.w.port.quays.box.cranes === 9);
    assert.equal(await page.locator('.compare li').count(), 2);
    const link = await app(() => roadstead.link());
    assert.match(link, /cranes=9/);
    assert.ok(names.length === 3);
    const two = await open({}, link.slice(link.indexOf('#')));
    assert.equal(await two.app(() => roadstead.w.port.quays.box.cranes), 9);
    assert.equal(await two.app(() => roadstead.w.seed), await app(() => roadstead.w.seed));
    assert.deepEqual([...errors, ...two.errors], []);
    await two.context.close();
    await context.close();
  },
  async 'the trials finish and can be tried out'() {
    const { page, errors, app, context } = await open();
    await page.click('[data-sheet=help]');
    await page.waitForFunction(() => !document.querySelector('#sheet progress'), null, { timeout: 90000 });
    assert.equal(await page.locator('.forest li').count(), 11);
    assert.equal(await page.locator('.rules tbody tr').count(), 4);
    assert.ok(await page.locator('.curve .dot').count() >= 8);
    await page.screenshot({ path: join(root, 'test-results/help.png') });
    const before = await app(() => JSON.stringify([roadstead.w.port, roadstead.w.rule]));
    await page.locator('.forest li button').first().click();
    assert.notEqual(await app(() => JSON.stringify([roadstead.w.port, roadstead.w.rule])), before);
    assert.deepEqual(errors, []);
    await context.close();
  },
  async 'a shift can be planned and finished on a phone, in Turkish'() {
    const { page, errors, app, context } = await open(phone);
    assert.match(await page.textContent('h1'), /gemi bekliyor/);
    assert.ok(await app(() => document.documentElement.scrollWidth <= innerWidth), 'the page is no wider than the phone');
    await page.tap('[data-sheet=shifts]');
    await page.locator('.shifts .main').first().tap();
    const n = await page.locator('.chip').count();
    assert.equal(n, 7);
    for (let i = 0; i < n; i++) {
      await page.locator('.chip').first().tap();
      await page.tap('[data-act=next]');
      await page.tap('[data-act=close]');
    }
    assert.equal(await page.locator('.chip').count(), 0);
    await page.screenshot({ path: join(root, 'test-results/phone.png') });
    await app(() => { roadstead.speed = 2; roadstead.playing = true; });
    await page.waitForSelector('#sheet.debrief[open]', { timeout: 60000 });
    assert.equal(await page.locator('.bars li').count(), 6);
    await page.locator('#sheet .acts button').last().tap();
    assert.equal(await app(() => roadstead.shift), null);
    assert.deepEqual(errors, []);
    await context.close();
  },
  async 'remembers the port, and works offline'() {
    const { page, errors, app, context } = await open();
    await app(() => { roadstead.playing = false; roadstead.skip(600); roadstead.save(); return navigator.serviceWorker.ready.then(() => null); });
    const now = await app(() => roadstead.w.now);
    await page.waitForFunction(async () => (await caches.keys()).length && (await (await caches.open((await caches.keys())[0])).keys()).length > 25);
    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready);
    assert.ok(await app(() => roadstead.w.now) >= now);
    assert.ok(await page.locator('.block').count() > 3);
    assert.deepEqual(errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch/.test(e)), []);
    await context.close();
  },
};

const only = process.argv[2]; // part of a name, to run one check
let failed = 0;
await Promise.all(Object.entries(checks).filter(([name]) => !only || name.includes(only)).map(async ([name, run]) => {
  const t = Date.now();
  try { await run(); console.log(`ok    ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${String(e.stack ?? e).split('\n').slice(0, 6).join('\n      ')}`); }
}));
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
