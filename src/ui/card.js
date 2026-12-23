// What there is to know about one ship, and what can be done for her.
import { HOUR, IN } from '../sim/config.js';
import { tideNeeded, pinnedAt } from '../sim/nature.js';
import { L, num, when } from '../i18n/index.js';
import { h } from '../view/dom.js';
import { PAINT } from '../view/ships.js';

export function drawCard(host, app) {
  const { w, T } = app;
  const s = app.selected != null && w.ships.find((x) => x.id === app.selected);
  if (!s) { host.hidden = true; host.dataset.key = ''; return; }
  const p = w.plan[s.id];
  const C = L.card;
  const hrs = Math.floor(s.waited / HOUR);
  const status = {
    sea: () => C.sea(when(s.eta, T)),
    anchor: () => C.anchor(hrs),
    in: () => C.in(when(s.moveIn + IN.allFast, T)),
    quay: () => (s.cranes && pinnedAt(w, T) ? C.pinned : C.quay(s.cranes, when(p ? p.to - 40 : T, T))),
    ready: () => C.ready, out: () => C.out,
  }[s.state]();
  const reason = s.cause && (s.state === 'anchor' || s.state === 'ready') ? (s.cause === 'unplaced' ? null : L.cause[s.cause]) : null;
  const need = tideNeeded(w.port, s.s == null ? s.draughtIn : s.draughtOut);
  const waits = Object.entries(s.waits).filter(([, v]) => v >= 30).sort((a, b) => b[1] - a[1]);
  const plan = s.s == null ? (p ? C.planned(when(p.from, T)) : C.noPlan) : null;
  const key = JSON.stringify([s.id, status, reason, plan, waits.map(([k, v]) => k + Math.floor(v / HOUR)), p?.pinned, w.rule, L.code]);
  if (host.dataset.key === key) return;
  host.dataset.key = key;
  const kept = host.contains(document.activeElement) ? document.activeElement.dataset.act : null;
  const button = (act, text, main) => h(`button${main ? '.main' : ''}`, { type: 'button', 'data-act': act }, text);
  const hand = w.rule === 'hand';
  host.style.setProperty('--paint', PAINT[s.type]);
  host.replaceChildren(...[
    h('button.x', { type: 'button', 'data-act': 'close', 'aria-label': C.close }, '×'),
    h('h2', s.name),
    h('p.kind', L.type[s.type]),
    h('p.now', status, reason && ` ${reason}.`, plan ? ` ${plan}` : null, p?.pinned ? ` ${C.byHand}` : null),
    h('ul.facts',
      h('li', C.facts(s)), h('li', C.draught(num(s.draughtIn, 1), num(s.draughtOut, 1))),
      need > 0 && s.state !== 'out' && h('li', C.needsTide(num(need, 1))),
      h('li', (C.work[s.type] ?? C.work.other)(num(s.work))), h('li', C.cost(num(s.cost)))),
    waits.length ? h('div.waits', h('h3', C.waited), h('ul', waits.map(([k, v]) => h('li', h('span', L.cause[k]), h('b', L.ev.hours(v < 600 ? num(v / HOUR, 1) : num(Math.floor(v / HOUR)))))))) : null,
    s.s == null ? h('p.acts', !(hand && p) && button(hand ? 'next' : 'first', hand ? C.next : C.first, true), p?.pinned && button('free', hand ? C.off : C.free)) : null,
  ].filter(Boolean));
  host.hidden = false;
  if (kept) host.querySelector(`[data-act="${kept}"]`)?.focus();
}
