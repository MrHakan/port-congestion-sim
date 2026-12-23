// The four sheets and the debrief after a shift.
import { KNOBS, PORT, QUAYS, clone, getPath, setPath } from '../sim/config.js';
import { pressure } from '../sim/report.js';
import { SHIFTS, shiftUnder } from '../sim/shifts.js';
import { L, num, money } from '../i18n/index.js';
import { h, svg, setText } from '../view/dom.js';

const frame = (title, lead, ...body) => [
  h('header', h('h2', title), h('button.x', { type: 'button', 'data-close': '', 'aria-label': L.close }, '×')),
  h('div.body', lead && h('p.lead', lead), ...body),
];

// --- The port -----------------------------------------------------------------------------------------
export function portSheet(app) {
  const P = L.port;
  const before = app.waitSince(app.w.port);
  const outs = new Map();
  const row = ([path, min, max, step]) => {
    const [label, words] = P[path];
    const show = (v) => (words ? words[Math.round((v - min) / step)] : path.endsWith('length') ? `${v} m` : path === 'channelDepth' ? `${num(v, 1)} m` : String(v));
    const v = Number(getPath(app.w.port, path));
    const out = h('output', show(v));
    const input = h('input', {
      type: 'range', min: String(min), max: String(max), step: String(step), value: String(v), 'aria-label': label, 'aria-valuetext': show(v),
      oninput: () => {
        const x = Number(input.value);
        setText(out, show(x));
        input.setAttribute('aria-valuetext', show(x));
        let port = setPath(app.nextPort ?? app.w.port, path, x);
        if (path === 'quays.oil.length') port = setPath(port, 'quays.oil.cranes', x > 300 ? 4 : 2);
        app.changePort(port, refresh);
      },
    });
    outs.set(path, { input, out, show });
    return h('label.knob', h('span', label), out, input);
  };
  const pick = (paths) => KNOBS.filter(([p]) => paths.includes(p)).map(row);
  const compare = h('div.compare');
  const warn = h('p.warn', { hidden: true });
  const refresh = () => {
    const now = app.waitSince(app.w.port);
    const most = Math.max(1, before, now);
    const bar = (t, v, on) => h('li', h('span', t), h(`i${on ? '.on' : ''}`, { style: { '--v': v / most } }), h('b', L.ev.hours(num(v, 1))));
    compare.replaceChildren(h('h3', P.perShip), h('ul', bar(P.before, before), bar(P.after, now, true)));
    const load = pressure(app.w.port);
    const worst = QUAYS.reduce((a, q) => (load[q].most > load[a].most ? q : a));
    warn.hidden = load[worst].most < 0.88;
    setText(warn, P.endless(L.atQuay[worst], num(100 * load[worst].most)));
  };
  refresh();
  const sync = () => { for (const [path, o] of outs) { const v = Number(getPath(app.w.port, path)); o.input.value = String(v); setText(o.out, o.show(v)); } refresh(); };
  const link = h('p.link', { hidden: true });
  return frame(P.title, P.lead, compare, warn,
    h('div.cols',
      h('fieldset', h('legend', P.calls), pick(['perWeek', 'cv'])),
      h('fieldset', h('legend', P.kit), pick(['quays.box.cranes', 'quays.box.length', 'quays.bulk.cranes', 'quays.bulk.length', 'quays.oil.length'])),
      h('fieldset', h('legend', P.approach), pick(['pilots', 'tugs', 'channelDepth', 'twoWay', 'weather']))),
    h('p.acts',
      h('button', { type: 'button', onclick: () => { app.changePort(clone(PORT), null, true); sync(); } }, P.reset),
      h('button', { type: 'button', onclick: () => { app.otherShips(); sync(); } }, P.seed),
      h('button', { type: 'button', onclick: () => { app.again(); sync(); } }, L.restart),
      h('button', { type: 'button', onclick: async () => {
        const url = app.link();
        try { await navigator.clipboard.writeText(url); app.toast(P.copied); } catch { link.hidden = false; link.replaceChildren(P.copyFail, ' ', h('a', { href: url }, url)); }
      } }, P.copy)),
    link);
}

// --- What would help ----------------------------------------------------------------------------------
export function helpSheet(app) {
  const H = L.help;
  const port = app.w.port;
  const rule = app.w.rule === 'hand' ? 'fcfs' : app.w.rule;
  const lead = h('p.big', H.run);
  const prog = h('progress', { max: '1', value: '0', 'aria-label': H.run });
  const list = h('div.forest');
  const table = h('div.rules');
  const curve = h('div.curve');
  let left = 3;
  const finish = (d) => { if (d >= 1 && --left === 0) prog.remove(); };
  app.study('remedies', { port, rule, seeds: 10 }, (m) => {
    setText(lead, H.now(num(m.base.mean, 1)));
    prog.value = m.done;
    list.replaceChildren(forest(app, m.rows, m.done >= 1));
    finish(m.done);
  });
  app.study('curve', { port, rule, seeds: 6 }, (m) => { curve.replaceChildren(curveChart(m.rows, port.perWeek)); finish(m.done); });
  app.study('rules', { port, rule, seeds: 8 }, (m) => {
    const low = (k) => Math.min(...m.rows.map((r) => r[k].mean));
    const cell = (r, k, f) => h(`td${r[k].mean === low(k) ? '.low' : ''}`, f(r[k].mean));
    table.replaceChildren(h('table', h('thead', h('tr', H.ruleCols.map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', m.rows.map((r) => h('tr', h('th', { scope: 'row' }, L.rules[r.key][0]), cell(r, 'wait', (x) => L.ev.hours(num(x, 1))), cell(r, 'worst', (x) => L.ev.hours(num(x))), cell(r, 'cost', (x) => money(x)))))));
    finish(m.done);
  });
  return frame(H.title, H.lead, lead, prog, app.w.rule === 'hand' && h('p.note', H.handNote),
    h('section', h('h3', H.remedies), h('p.sub', H.saved), list, h('p.note', H.sure)),
    h('section', h('h3', H.curve), h('p', H.curveLead), curve),
    h('section', h('h3', H.rules), table));
}

function forest(app, rows, done) {
  const H = L.help;
  const sorted = [...rows].sort((a, b) => a.mean - b.mean);
  const lo = Math.min(-1, ...sorted.map((r) => Math.max(r.mean * 1.15, r.mean - r.half)));
  const hi = Math.max(1, ...sorted.map((r) => Math.min(r.mean + r.half, -lo * 0.4)));
  const at = (v) => (100 * (Math.min(hi, Math.max(lo, v)) - lo)) / (hi - lo);
  return h('ul', sorted.map((r) => {
    const sure = r.mean + r.half < 0 || r.mean - r.half > 0;
    return h('li', h('span', H.r[r.key]),
      h('div.track', { title: `${H.hours(r.mean)} (${H.hours(r.mean - r.half)} … ${H.hours(r.mean + r.half)})` },
        h('u', { style: { left: `${at(0)}%` } }), h('s', { style: { left: `${at(r.mean - r.half)}%`, width: `${at(r.mean + r.half) - at(r.mean - r.half)}%` } }), h(`i${sure ? '.sure' : ''}`, { style: { left: `${at(r.mean)}%` } })),
      h('b', H.hours(r.mean)),
      h('button', { type: 'button', disabled: !done, onclick: () => { if (r.rule) app.setRule(r.rule); else app.changePort(r.port, null, true); app.closeSheet(); app.toast(H.tried); } }, H.tryIt));
  }));
}

function curveChart(rows, mine) {
  const H = L.help;
  const W = 640; const Hh = 250; const l = 44; const b = 34;
  const top = Math.max(20, Math.min(120, Math.ceil(Math.max(...rows.map((r) => r.wait.mean)) / 20) * 20));
  const x0 = rows[0].rate; const x1 = rows.at(-1).rate;
  const x = (r) => l + ((r - x0) / (x1 - x0)) * (W - l - 14);
  const y = (v) => Hh - b - (Math.min(v, top) / top) * (Hh - b - 14);
  const pts = rows.map((r) => [x(r.rate), y(r.wait.mean)]);
  const path = pts.map(([a, c], i) => `${i ? 'L' : 'M'}${a.toFixed(1)} ${c.toFixed(1)}`).join('');
  const band = `${rows.map((r, i) => `${i ? 'L' : 'M'}${x(r.rate).toFixed(1)} ${y(r.wait.mean + r.wait.half).toFixed(1)}`).join('')}${[...rows].reverse().map((r) => `L${x(r.rate).toFixed(1)} ${y(Math.max(0, r.wait.mean - r.wait.half)).toFixed(1)}`).join('')}Z`;
  const k = Math.max(0, Math.min(rows.length - 2, rows.findIndex((r, i) => i < rows.length - 1 && mine <= rows[i + 1].rate)));
  const f = (mine - rows[k].rate) / (rows[k + 1].rate - rows[k].rate);
  const my = rows[k].wait.mean + (rows[k + 1].wait.mean - rows[k].wait.mean) * f;
  const inside = mine >= x0 && mine <= x1;
  const tip = h('p.tip', { hidden: true });
  const chart = svg('svg', { viewBox: `0 0 ${W} ${Hh}`, role: 'img', 'aria-label': `${H.curve}. ${rows.map((r) => H.point(r.rate, num(r.wait.mean), num(100 * r.occupancy))).join('. ')}` },
    [0, 0.25, 0.5, 0.75, 1].map((q) => [svg('line', { x1: l, x2: W - 14, y1: y(top * q), y2: y(top * q), class: q ? 'grid' : 'base' }), svg('text', { x: l - 8, y: y(top * q) + 4, 'text-anchor': 'end' }, num(top * q))]),
    rows.map((r) => svg('text', { x: x(r.rate), y: Hh - b + 17, 'text-anchor': 'middle' }, String(r.rate))),
    svg('text', { x: W - 14, y: Hh - 3, 'text-anchor': 'end', class: 'axis' }, H.x), svg('text', { x: l, y: 9, class: 'axis' }, H.y),
    svg('path', { d: band, class: 'band' }), svg('path', { d: path, class: 'line' }),
    pts.map(([a, c]) => svg('circle', { cx: a, cy: c, r: 3.5, class: 'dot' })),
    inside && [svg('line', { x1: x(mine), x2: x(mine), y1: y(my), y2: Hh - b, class: 'mine' }), svg('circle', { cx: x(mine), cy: y(my), r: 6.5, class: 'me' }), svg('text', { x: x(mine) - 11, y: y(my) - 11, 'text-anchor': 'end', class: 'you' }, H.you)],
    rows.map((r) => svg('rect', { x: x(r.rate) - 26, y: 0, width: 52, height: Hh, fill: 'transparent', onpointerenter: () => { tip.hidden = false; tip.textContent = H.point(r.rate, num(r.wait.mean), num(100 * r.occupancy)); const p = (100 * x(r.rate)) / W; tip.style.left = `${p}%`; tip.style.transform = `translateX(-${p}%)`; }, onpointerleave: () => { tip.hidden = true; } })));
  return h('div.plot', chart, tip);
}

// --- Shifts ---------------------------------------------------------------------------------------------
export function shiftsSheet(app) {
  const S = L.shifts;
  return frame(S.title, S.lead, h('ul.shifts', SHIFTS.map((s) => {
    const [title, text] = S.s[s.id];
    const best = app.best[s.id];
    return h('li', h('div', h('h3', title), h('p', text), best != null && h('p.sub', S.best(money(best)))), h('button.main', { type: 'button', onclick: () => app.startShift(s) }, S.start));
  })));
}

export function debrief(app, shift, bill) {
  const S = L.shifts;
  const rules = ['fcfs', 'short', 'cost', 'look'].map((r) => ({ name: L.rules[r][0], cost: shiftUnder(shift, r).cost }));
  const rows = [{ name: S.you, cost: bill.cost, me: true }, ...rules, { name: S.bestFound, cost: shift.best.cost }].sort((a, b) => a.cost - b.cost || (a.me ? -1 : 1));
  const most = Math.max(...rows.map((r) => r.cost));
  const beaten = rules.filter((r) => bill.cost < r.cost).length;
  return frame(S.over, bill.cost <= shift.best.cost * 1.005 ? S.won : beaten ? S.beat(beaten) : S.lost,
    h('h3', S.billFor),
    h('ul.bars', rows.map((r) => h(`li${r.me ? '.me' : ''}`, h('span', r.name), h('i', { style: { '--v': r.cost / most } }), h('b', money(r.cost))))),
    h('p', S.lesson[shift.id]),
    h('p.acts', h('button.main', { type: 'button', onclick: () => app.startShift(shift) }, S.again), h('button', { type: 'button', onclick: () => app.openSheet('shifts') }, S.title), h('button', { type: 'button', onclick: () => { app.closeSheet(); app.leaveShift(); } }, S.back)));
}

// --- How it works -----------------------------------------------------------------------------------------
export function methodSheet() {
  const M = L.method;
  return frame(M.title, null, M.parts.map(([t, p]) => h('section', h('h3', t), h('p', p))),
    h('p.sub', `${M.licence} `, h('a', { href: 'https://github.com/MrHakan/port-congestion-sim' }, M.source)));
}
