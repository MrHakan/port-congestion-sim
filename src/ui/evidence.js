// The strip under the picture: where the waiting went, how long the queue has been, what it costs.
import { figures } from '../sim/report.js';
import { QUAYS } from '../sim/config.js';
import { L, num, money, clock, dayOf } from '../i18n/index.js';
import { h, svg } from '../view/dom.js';

export function drawEvidence(host, w) {
  const f = figures(w);
  const rows = Object.entries(f?.waits ?? {}).sort((a, b) => b[1] - a[1]);
  const shown = rows.slice(0, rows.length > 5 ? 4 : 5);
  const rest = rows.slice(shown.length).reduce((n, r) => n + r[1], 0);
  if (rest > 0) shown.push([null, rest]);
  const most = Math.max(1, ...shown.map((r) => r[1]));
  host.replaceChildren(
    h('article.why', h('h2', L.ev.why, h('small', L.ev.week)),
      f && f.total >= 1 ? h('ul', shown.map(([k, v]) => h('li', h('span', k ? L.cause[k] : L.ev.other), h('i', { style: { '--v': v / most } }), h('b', `${num((100 * v) / f.total)}%`))))
        : h('p.quiet', L.ev.nothing)),
    h('article.queue', h('h2', L.ev.queue, h('small', L.ev.fort)), queueChart(w)),
    h('article.sums',
      h('dl', h('div', h('dt', L.ev.perShip), h('dd', L.ev.hours(num(f?.perShip ?? 0, (f?.perShip ?? 0) < 10 ? 1 : 0)))),
        h('div', h('dt', L.ev.cost), h('dd', L.ev.perDay(money(f?.costPerDay ?? 0))))),
      h('h2', L.ev.use, h('small', L.ev.week)),
      h('ul', QUAYS.map((q) => h('li', h('span', L.quay[q]), h('i', { style: { '--v': Math.min(1, f?.quay[q] ?? 0) } }), h('b', `${num(100 * (f?.quay[q] ?? 0))}%`))))),
  );
}

function queueChart(w) {
  const data = w.hist.slice(-24 * 14);
  const box = h('div.plot');
  if (data.length < 2) return box;
  const W = 420;
  const H = 96;
  const top = Math.max(4, Math.ceil(Math.max(...data.map((d) => d.anchor)) / 2) * 2);
  const x = (i) => (i / (data.length - 1)) * W;
  const y = (n) => H - 2 - (n / top) * (H - 12);
  const line = data.map((d, i) => `${i ? 'H' + x(i).toFixed(1) + 'V' : 'M0 '}${y(d.anchor).toFixed(1)}`).join('');
  const mark = svg('line', { y1: 0, y2: H, class: 'cross', visibility: 'hidden' });
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img', 'aria-label': `${L.ev.queue}, ${L.ev.fort}: 0–${Math.max(...data.map((d) => d.anchor))}` },
    [top, top / 2].map((n) => svg('line', { x1: 0, x2: W, y1: y(n), y2: y(n), class: 'grid' })),
    svg('path', { d: `${line}V${H}H0Z`, class: 'area' }), svg('path', { d: line, class: 'line' }), svg('line', { x1: 0, x2: W, y1: H - 1, y2: H - 1, class: 'base' }), mark);
  const tip = h('p.tip', { hidden: true });
  const show = (ev) => {
    const r = s.getBoundingClientRect();
    const i = Math.max(0, Math.min(data.length - 1, Math.round(((ev.clientX - r.left) / r.width) * (data.length - 1))));
    const d = data[i];
    mark.setAttribute('x1', x(i)); mark.setAttribute('x2', x(i)); mark.setAttribute('visibility', 'visible');
    tip.hidden = false;
    tip.textContent = L.ev.at(L.day(dayOf(d.t)), clock(d.t), d.anchor);
    tip.style.left = `${(100 * i) / (data.length - 1)}%`;
    tip.style.transform = `translateX(-${(100 * i) / (data.length - 1)}%)`;
  };
  const hide = () => { tip.hidden = true; mark.setAttribute('visibility', 'hidden'); };
  box.addEventListener('pointermove', show);
  box.addEventListener('pointerdown', show);
  box.addEventListener('pointerleave', hide);
  box.append(s, h('span.y', { style: { top: `${(100 * y(top)) / H}%` } }, String(top)), h('span.y', { style: { top: `${(100 * y(top / 2)) / H}%` } }, String(top / 2)), tip);
  return box;
}
