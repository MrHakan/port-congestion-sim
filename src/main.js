// Puts the port on the page: the clock, the headline, the controls and what is remembered.
import { createWorld, step, advance, setRule, pin, unpin, goFirst, goNext } from './sim/engine.js';
import { PORT, RULES, KNOBS, HOUR, DAY, cleanPort, getPath, setPath, clone } from './sim/config.js';
import { situation, pressure } from './sim/report.js';
import { windAt } from './sim/nature.js';
import { SHIFTS, startShift, shiftOver, shiftBill } from './sim/shifts.js';
import { L, pickLanguage, firstLanguage, languages, money, clock, dayOf, when } from './i18n/index.js';
import { Stage } from './view/stage.js';
import { Plan, forgetWidths } from './view/plan.js';
import { drawEvidence } from './ui/evidence.js';
import { drawCard } from './ui/card.js';
import { portSheet, helpSheet, shiftsSheet, methodSheet, debrief } from './ui/sheets.js';
import { h, $, setText } from './view/dom.js';

const START = 9 * DAY + 7.5 * HOUR; // the port has been busy for a while when the page opens
const SPEEDS = [10, 60, 240]; // minutes a second
const SPANS = [24, 48, 96];
const SEED = 'aegean-14';
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(`roadstead.${k}`)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(`roadstead.${k}`, JSON.stringify(v)); } catch { /* storage is full or off: the page works without it */ } },
};

const app = {
  w: null, T: 0, playing: false, speed: 0, selected: null, hold: false, view: { selected: null, hover: null, drag: null },
  shift: null, aside: null, best: store.get('best') ?? {}, span: 48, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, nextPort: null,

  // --- The world ---------------------------------------------------------------------------------------
  fresh(port, rule, seed, until = START) {
    const base = rule === 'hand' ? 'fcfs' : rule;
    const w = advance(createWorld({ seed, port, rule: base }), until);
    if (rule === 'hand') setRule(w, 'hand');
    return w;
  },
  show(w, T = w.now) {
    const rebuilt = !this.w || JSON.stringify(this.w.port.quays) !== JSON.stringify(w.port.quays);
    this.w = w;
    this.T = T;
    if (this.selected != null && !w.ships.some((s) => s.id === this.selected)) this.selected = null;
    this.stage.reset();
    this.plan.reset();
    if (rebuilt) this.resize();
    this.tick = null;
    this.words();
  },
  /** Move on without waiting for the clock. */
  skip(minutes) { advance(this.w, minutes); this.T = this.w.now; this.words(); },
  waitSince(port) {
    if (JSON.stringify(port) === JSON.stringify(this.w.port)) return this.w.sum.arrived ? this.w.sum.queue / HOUR / this.w.sum.arrived : 0;
    const w = this.fresh(port, this.w.rule, this.w.seed, this.w.now);
    return w.sum.queue / HOUR / Math.max(1, w.sum.arrived);
  },
  changePort(port, after, now = false) {
    this.nextPort = port;
    clearTimeout(this.later);
    const go = () => { this.nextPort = null; this.show(this.fresh(port, this.w.rule, this.w.seed, this.w.now)); after?.(); };
    if (now) go(); else this.later = setTimeout(go, 90);
  },
  otherShips() {
    const words = ['aegean', 'bora', 'imbat', 'lodos', 'marmara', 'poyraz', 'halcyon', 'levanter'];
    const r = crypto.getRandomValues(new Uint32Array(2));
    this.show(this.fresh(this.w.port, this.w.rule, `${words[r[0] % words.length]}-${(r[1] % 900) + 100}`));
  },
  again() { this.show(this.fresh(PORT, 'fcfs', SEED)); },
  setRule(rule) { setRule(this.w, rule); this.tick = null; this.words(); },
  place(id, s, from) { pin(this.w, id, s, from); this.tick = null; this.words(); },
  select(id) { this.selected = id; this.view.selected = id; this.words(); },

  link() {
    const q = new URLSearchParams({ ships: this.w.seed, rule: this.w.rule });
    for (const [path] of KNOBS) { const v = getPath(this.w.port, path); if (v !== getPath(PORT, path)) q.set(path, String(Number(v))); }
    return `${location.origin}${location.pathname}#${q}`;
  },

  // --- Shifts --------------------------------------------------------------------------------------------
  startShift(shift) {
    if (!this.shift) this.aside = { w: this.w, T: this.T };
    this.shift = shift;
    this.playing = false;
    this.speed = 1;
    this.selected = this.view.selected = null;
    this.closeSheet();
    this.show(startShift(shift), 0);
    document.body.classList.add('on-shift');
    $('#stage').scrollIntoView({ block: 'nearest' });
  },
  leaveShift() {
    if (!this.shift) return;
    this.shift = null;
    this.speed = 0;
    this.selected = this.view.selected = null;
    document.body.classList.remove('on-shift');
    const back = this.aside;
    this.aside = null;
    this.show(back.w, back.T);
  },
  endShift() {
    this.playing = false;
    const bill = shiftBill(this.w);
    const id = this.shift.id;
    if (this.best[id] == null || bill.cost < this.best[id]) { this.best[id] = bill.cost; store.set('best', this.best); }
    this.fill(debrief(this, this.shift, bill), 'debrief');
  },

  // --- Sheets --------------------------------------------------------------------------------------------
  openSheet(name) {
    if (this.shift && (name === 'port' || name === 'help')) this.leaveShift();
    this.fill({ port: portSheet, help: helpSheet, shifts: shiftsSheet, method: methodSheet }[name](this), name);
  },
  fill(kids, name) {
    const d = $('#sheet');
    d.className = name;
    d.replaceChildren(...kids.flat(2).filter(Boolean));
    d.setAttribute('aria-label', d.querySelector('h2').textContent);
    this.sheet = name;
    if (!d.open) d.showModal();
    d.scrollTop = 0;
  },
  closeSheet() { const d = $('#sheet'); if (d.open) d.close(); },
  study(what, order, onNews) {
    const worker = new Worker(new URL('./sim/worker.js', import.meta.url), { type: 'module' });
    (this.workers ??= []).push(worker);
    worker.onmessage = ({ data }) => { onNews(data); if (data.done >= 1) worker.terminate(); };
    worker.postMessage({ what, ...order });
  },
  toast(text) {
    const t = $('#toast');
    t.textContent = text;
    t.classList.add('up');
    clearTimeout(this.toasting);
    this.toasting = setTimeout(() => t.classList.remove('up'), 2600);
  },

  // --- Words ----------------------------------------------------------------------------------------------
  words() {
    const { w, T } = this;
    const S = L.shifts;
    const x = situation(w);
    if (this.shift) {
      const [title, text] = S.s[this.shift.id];
      setText($('#headline'), title);
      setText($('#detail'), `${text} ${S.goal} ${w.now ? S.bill(money(w.sum.cost)) + '.' : ''}`);
    } else {
      setText($('#headline'), x.anchor ? L.head.some(x.anchor) : L.head.none);
      const say = [];
      if (x.closed) say.push(L.head[x.closed](when(x.opens, T)));
      else if (x.cause === 'berth') say.push(L.head.berth(x.held, x.anchor, L.atQuay[x.quay]));
      else if (x.cause) say.push(L.head[x.cause](x.held, x.anchor));
      const load = pressure(w.port);
      const worst = Object.keys(load).reduce((a, q) => (load[q].most > load[a].most ? q : a));
      if (load[worst].most > 0.97) say.push(L.head.endless(L.atQuay[worst]));
      else if (x.anchor > 1 && x.longest?.waited >= HOUR) say.push(L.head.longest(x.longest.name, Math.floor(x.longest.waited / HOUR)));
      if (!say.length) say.push(L.head.calm(x.alongside));
      setText($('#detail'), say.join(' '));
    }
    setText($('#clock b'), clock(T));
    setText($('#clock span'), L.day(dayOf(T)));
    const play = $('#play');
    play.dataset.on = this.playing;
    play.setAttribute('aria-label', this.playing ? L.pause : L.play);
    document.querySelectorAll('#speeds button').forEach((b, i) => b.setAttribute('aria-pressed', i === this.speed));
    document.querySelectorAll('#span button').forEach((b, i) => b.setAttribute('aria-pressed', SPANS[i] === this.span));
    const rule = $('#rule select');
    if (rule.value !== w.rule) rule.value = w.rule;
    $('#rule').hidden = Boolean(this.shift);
    $('#leave').hidden = !this.shift;
    setText($('#rule small'), L.rules[w.rule][1]);
    setText($('#vane span'), L.stage.wind(Math.round(windAt(w, T))));
    const from = this.stage.smoothWind(w, T) + (this.stage.G.tall ? 90 : 0);
    $('#vane svg').style.transform = `rotate(${from + 180}deg)`;
    drawCard($('#card'), this);
    this.plan.updateTray(T);
    const hour = `${Math.floor(w.now / HOUR)}|${L.code}|${w.rule}|${w.seed}`;
    if (this.tick !== hour) { this.tick = hour; drawEvidence($('#evidence'), w); }
  },

  furniture() {
    document.documentElement.lang = L.code;
    document.title = L.title;
    $('#nav').replaceChildren(...['port', 'help', 'shifts', 'method'].map((k) => h('button', { type: 'button', 'data-sheet': k }, L.nav[k])));
    $('#langs').setAttribute('aria-label', L.lang);
    $('#langs').replaceChildren(...languages.map((c) => h('button', { type: 'button', 'aria-pressed': String(c === L.code), 'data-lang': c, lang: c }, c.toUpperCase())));
    $('#helm').replaceChildren(
      h('p', { id: 'clock' }, h('span'), h('b')),
      h('button', { type: 'button', id: 'play' }),
      h('div', { id: 'speeds', role: 'group', 'aria-label': L.speed }, L.speeds.map((s) => h('button', { type: 'button' }, s))),
      h('label', { id: 'rule' }, h('span', L.rule), h('select', RULES.map((r) => h('option', { value: r }, L.rules[r][0]))), h('small')),
      h('button', { type: 'button', id: 'leave', hidden: true }, L.shifts.leave),
    );
    $('#span').setAttribute('aria-label', L.stage.span);
    $('#span').replaceChildren(...SPANS.map((s) => h('button', { type: 'button' }, L.stage.hours(s))));
    $('#port').setAttribute('aria-label', L.stage.label);
    if (!store.get('hint')) {
      $('#hint').hidden = false;
      $('#hint').replaceChildren(this.stage.G?.tall ? L.stage.hintTall : L.stage.hint, ' ', L.stage.drag, h('button', { type: 'button', onclick: () => { $('#hint').hidden = true; store.set('hint', 1); } }, L.stage.gotIt));
    }
    $('#card').dataset.key = '';
  },

  resize() {
    const box = $('#stage').getBoundingClientRect();
    if (!box.width || !this.w) return;
    this.stage.resize(Math.round(box.width), Math.round(box.height), this.w.port, this.span);
    document.body.classList.toggle('tall', this.stage.G.tall);
    this.plan.reset();
  },

  speak(code) {
    pickLanguage(code);
    store.set('lang', code);
    this.furniture();
    this.resize();
    this.tick = null;
    this.words();
  },

  save() {
    const at = this.aside ?? { w: this.w, T: this.T };
    const w = clone(at.w);
    w.log = w.log.slice(-60);
    w.gone = w.gone.slice(-200);
    store.set('port', { w, T: at.T, span: this.span });
  },
};
app.shifts = SHIFTS;
window.roadstead = app; // for the browser tests and the curious

// --- Start ---------------------------------------------------------------------------------------------------
function opening() {
  const q = new URLSearchParams(location.hash.slice(1));
  if (q.has('ships') || q.has('rule')) {
    let port = clone(PORT);
    for (const [path] of KNOBS) if (q.has(path)) port = setPath(port, path, Number(q.get(path)));
    port = cleanPort(port);
    if (port.quays.oil.length > 300) port.quays.oil.cranes = 4;
    history.replaceState(null, '', location.pathname + location.search);
    return { w: app.fresh(port, RULES.includes(q.get('rule')) ? q.get('rule') : 'fcfs', (q.get('ships') || SEED).slice(0, 40)) };
  }
  const kept = store.get('port');
  if (kept?.w?.v === 1 && Array.isArray(kept.w.ships) && kept.w.now > 0) return { ...kept, again: true };
  return { w: app.fresh(PORT, 'fcfs', SEED) };
}

function wire() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.sheet) app.openSheet(b.dataset.sheet);
    else if (b.dataset.lang) app.speak(b.dataset.lang);
    else if ('close' in b.dataset) app.closeSheet();
    else if (b.id === 'play') { app.playing = !app.playing; app.words(); } else if (b.id === 'leave') app.leaveShift();
    else if (b.parentElement?.id === 'speeds') { app.speed = [...b.parentElement.children].indexOf(b); app.playing = true; app.words(); } else if (b.parentElement?.id === 'span') { app.span = SPANS[[...b.parentElement.children].indexOf(b)]; app.resize(); app.words(); } else if (b.dataset.act) act(b.dataset.act);
    else if (b.dataset.id && e.detail === 0) app.select(app.selected === +b.dataset.id ? null : +b.dataset.id);
  });
  const act = (what) => {
    const id = app.selected;
    if (what === 'close') app.select(null);
    else if (what === 'first') goFirst(app.w, id);
    else if (what === 'next') goNext(app.w, id);
    else if (what === 'free') unpin(app.w, id);
    app.words();
  };
  document.addEventListener('change', (e) => { if (e.target.matches('#rule select')) app.setRule(e.target.value); });
  const down = (e) => {
    const b = e.target.closest('[data-id]');
    if (b) app.plan.grab(e, +b.dataset.id);
  };
  $('#blocks').addEventListener('pointerdown', down);
  $('#tray').addEventListener('pointerdown', down);
  const canvas = $('#port');
  const at = (e) => { const r = canvas.getBoundingClientRect(); return app.stage.pick(e.clientX - r.left, e.clientY - r.top); };
  canvas.addEventListener('pointerdown', (e) => { const id = at(e); if (id != null) { if (e.pointerType !== 'touch') e.preventDefault(); app.plan.grab(e, id); } else if (app.selected != null) app.select(null); });
  canvas.addEventListener('pointermove', (e) => { app.view.hover = e.pointerType === 'mouse' ? at(e) : null; canvas.style.cursor = app.view.hover != null ? 'pointer' : ''; });
  canvas.addEventListener('pointerleave', () => { app.view.hover = null; });
  // A finger that starts on a waiting ship is dragging her, not the page.
  canvas.addEventListener('touchstart', (e) => { const t = e.touches[0]; const id = at(t); if (id != null && app.w.ships.find((s) => s.id === id)?.s == null) e.preventDefault(); }, { passive: false });
  $('#blocks').addEventListener('pointerover', (e) => { app.view.hover = +(e.target.closest('[data-id]')?.dataset.id ?? NaN) || null; });
  $('#blocks').addEventListener('pointerout', () => { app.view.hover = null; });
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, select, dialog, button') || e.ctrlKey || e.metaKey || e.altKey) { if (e.key === 'Escape' && !$('#sheet').open) app.select(null); return; }
    if (e.key === ' ') { e.preventDefault(); app.playing = !app.playing; app.words(); } else if (['1', '2', '3'].includes(e.key)) { app.speed = +e.key - 1; app.playing = true; app.words(); } else if (e.key === 'Escape') app.select(null);
  });
  const sheet = $('#sheet');
  sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
  sheet.addEventListener('close', () => { for (const w of app.workers ?? []) w.terminate(); app.workers = []; if (app.sheet === 'debrief' && app.shift && shiftOver(app.w)) app.leaveShift(); app.sheet = null; });
  new ResizeObserver(() => { app.resize(); app.words(); }).observe($('#stage'));
  addEventListener('pagehide', () => app.save());
  document.addEventListener('visibilitychange', () => { if (document.hidden) app.save(); });
}

let before = 0;
let said = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - before) / 1000 || 0);
  before = now;
  if (app.playing && !app.hold && !$('#sheet').open) {
    app.T += SPEEDS[app.speed] * dt;
    const until = performance.now() + 24;
    while (app.w.now < app.T) {
      step(app.w);
      if (app.shift && shiftOver(app.w)) { app.T = app.w.now; app.endShift(); break; }
      if (performance.now() > until) { app.T = Math.min(app.T, app.w.now); break; }
    }
  }
  if (app.stage.G) { app.stage.draw(app.w, app.T, now / 1000, app.view); app.plan.update(app.T, dt); }
  if (now - said > 220) { said = now; app.words(); }
  requestAnimationFrame(frame);
}

async function start() {
  pickLanguage(firstLanguage(store.get('lang'), navigator.languages));
  app.stage = new Stage($('#port'));
  app.plan = new Plan(app, $('#blocks'), $('#tray'));
  const o = opening();
  app.span = SPANS.includes(o.span) ? o.span : 48;
  app.furniture();
  app.w = o.w;
  app.T = o.T ?? o.w.now;
  app.resize();
  app.furniture();
  app.words();
  wire();
  if (o.again) app.toast(L.saved);
  app.playing = !app.calm;
  requestAnimationFrame(frame);
  await document.fonts.ready;
  forgetWidths();
  app.resize();
  document.documentElement.dataset.ready = '1';
  if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js');
}
start();
