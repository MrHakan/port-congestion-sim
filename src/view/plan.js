// The blocks of the berth plan and everything that is dragged onto it.
import { HOUR, IN } from '../sim/config.js';
import { stayOf } from '../sim/planner.js';
import { L, when, clock } from '../i18n/index.js';
import { PAINT } from './ships.js';
import { h, setText } from './dom.js';

const lerp = (a, b, k) => a + (b - a) * k;

/** Set a name as wide as its ship: the letters stretch with the room there is. */
const widths = new Map();
function measure(host, name) {
  if (!widths.has(name)) {
    const probe = h('span.name', { style: { position: 'absolute', visibility: 'hidden', 'font-size': '20px', 'white-space': 'nowrap' } }, name);
    host.append(probe);
    widths.set(name, [50, 100, 150].map((x) => { probe.style.fontStretch = `${x}%`; return probe.offsetWidth / 20; }));
    probe.remove();
  }
  return widths.get(name);
}
export const forgetWidths = () => widths.clear();
function fitName(host, el, name, room, most, across = 0) {
  let [narrow, normal, wide] = measure(host, name);
  let size = Math.max(10, Math.min(26, most));
  let text = name;
  if (narrow * 12 > room && name.includes(' ') && across > 32) {
    // Too long for one line: break it, as it would be painted on a short stern.
    text = name.replace(' ', '\n');
    const parts = text.split('\n').map((x) => measure(host, x));
    [narrow, normal, wide] = [0, 1, 2].map((i) => Math.max(...parts.map((x) => x[i])));
    size = Math.min(size, across * 0.36);
  }
  setText(el, text);
  if (narrow * size > room) size = room / narrow;
  if (size < 9) { setText(el, ''); return 0; }
  const want = room / size;
  const stretch = want >= wide ? 150 : want >= normal ? 100 + (50 * (want - normal)) / (wide - normal) : 50 + (50 * Math.max(0, want - narrow)) / (normal - narrow);
  el.style.fontSize = `${size.toFixed(1)}px`;
  const used = Math.min(135, stretch);
  el.style.fontStretch = `${used.toFixed(0)}%`;
  return size * (used > 100 ? lerp(normal, wide, (used - 100) / 50) : lerp(narrow, normal, (used - 50) / 50));
}

export class Plan {
  constructor(app, layer, tray) {
    this.app = app;
    this.layer = layer;
    this.tray = tray;
    this.blocks = new Map();
    this.trayKey = '';
  }
  reset() { for (const b of this.blocks.values()) b.el.remove(); this.blocks.clear(); this.trayKey = ''; }

  update(T, dt) {
    const { app, layer } = this;
    const { w, stage: { G } } = app;
    const seen = new Set();
    const k = app.calm ? 1 : 1 - Math.exp(-dt * 9);
    for (const ship of w.ships) {
      const p = w.plan[ship.id];
      if (!p || (ship.state === 'out' && p.to <= T)) continue;
      const from = Math.max(T, p.from);
      const to = Math.max(from + 30, p.to);
      if (from > T + G.hours * HOUR + 60) continue;
      seen.add(ship.id);
      let b = this.blocks.get(ship.id);
      if (!b) {
        const name = h('span.name', ship.name);
        const sub = h('span.sub');
        const cranes = h('span.cranes', { 'aria-hidden': 'true' });
        const el = h('button.block', { type: 'button', 'data-id': String(ship.id), 'data-type': ship.type }, cranes, h('span.words', name, sub));
        el.style.setProperty('--paint', PAINT[ship.type]);
        layer.append(el);
        b = { el, name, sub, cranes, s: p.s, from, to, key: '' };
        this.blocks.set(ship.id, b);
      }
      b.s = lerp(b.s, p.s, k);
      b.from = Math.max(T, ship.s != null ? from : lerp(b.from, from, k));
      b.to = lerp(b.to, to, k);
      const box = G.box(p.quay, b.s, b.s + ship.len, b.from, b.to, T);
      const { el } = b;
      const { w: w0, h: h0 } = box;
      el.style.transform = `translate(${box.x.toFixed(1)}px,${(box.y + 1).toFixed(1)}px)`;
      el.style.width = `${Math.max(3, w0 - (G.tall ? 2 : 1)).toFixed(1)}px`;
      el.style.height = `${Math.max(3, h0 - 2).toFixed(1)}px`;
      const firm = ship.s != null;
      const upright = !(G.tall && w0 < 92);
      const [read, across] = upright ? [w0, h0] : [h0, w0];
      const status = ship.state === 'ready' && ship.cause ? L.cause[ship.cause] : firm ? L.block.until(when(p.to, T)) : L.block.at(when(p.from, T));
      const key = [firm, p.pinned, ship.cranes, status, Math.round(read / 4), Math.round(across / 3), upright, app.selected === ship.id, ship.state, L.code].join('|');
      if (key === b.key) continue;
      b.key = key;
      el.className = `block ${firm ? 'firm' : 'planned'}${p.pinned ? ' pinned' : ''}${app.selected === ship.id ? ' on' : ''}${upright ? '' : ' down'}${ship.state === 'ready' ? ' ready' : ''}`;
      const words = read > 34 && across > 15;
      el.classList.toggle('bare', !words);
      // Two lines when the ship is long enough, one line when she is short but stays long.
      const tight = read < 125;
      const room = read - (tight ? 14 : 20) - (ship.cranes && !tight ? 19 : 0);
      const two = across > 47 && read > 84;
      const one = !two && room > 230;
      const wide = words ? fitName(layer, b.name, ship.name, one ? room - 110 : room, across * (two ? 0.31 : 0.52), two ? 0 : across) : 0;
      // Say when, and her length too if there is room for it.
      const left = (one ? room - wide - 14 : room) / 6.9;
      const line = [`${status}, ${ship.loa} m`, status].find((x) => x.length <= left);
      b.sub.hidden = !(two || one) || !line;
      if (line) setText(b.sub, line);
      el.classList.toggle('row', one);
      el.classList.toggle('tight', tight);
      b.cranes.replaceChildren(...Array.from({ length: ship.cranes }, () => h('i')));
      el.title = ship.name;
      el.setAttribute('aria-label', L.block.label(ship.name, L.type[ship.type], Math.round(p.s), status));
    }
    for (const [id, b] of this.blocks) if (!seen.has(id)) { b.el.remove(); this.blocks.delete(id); }

  }

  updateTray(T) {
    const { app, tray } = this;
    const { w } = app;
    const show = w.rule === 'hand';
    tray.hidden = !show;
    if (!show) return;
    const list = w.ships.filter((s) => s.s == null && !w.plan[s.id] && (s.state === 'anchor' || s.eta < T + 48 * HOUR)).sort((a, b) => a.eta - b.eta);
    const key = `${L.code}|${app.selected}|${list.map((s) => s.id + s.state).join()}|${Math.floor(T / 1440)}`;
    if (key === this.trayKey) return;
    this.trayKey = key;
    tray.replaceChildren(
      h('h2', L.tray.title),
      list.length ? h('div.chips', list.map((s) => {
        const chip = h(`button.chip${app.selected === s.id ? '.on' : ''}`, { type: 'button', 'data-id': String(s.id) },
          h('b', s.name), h('span', `${s.loa} m, ${L.tray.stay(Math.round(stayOf(w, s) / HOUR))}, ${s.state === 'anchor' ? L.tray.here : L.tray.due(when(s.eta, T))}`));
        chip.style.setProperty('--paint', PAINT[s.type]);
        return chip;
      })) : h('p', L.tray.empty),
    );
  }

  // --- Dragging ---------------------------------------------------------------------------------------
  /** Start following a pointer. A short press without movement selects the ship instead. */
  grab(ev, id) {
    if (ev.button > 0) return;
    const { app, layer } = this;
    const ship = app.w.ships.find((s) => s.id === id);
    if (!ship) return;
    const movable = ship.s == null;
    const block = this.blocks.get(id);
    const start = { x: ev.clientX, y: ev.clientY };
    const { G } = app.stage;
    let ghost = null;
    let drop = null;
    let offset = null;
    const stay = stayOf(app.w, ship);
    const move = (e) => {
      if (e.pointerId !== ev.pointerId) return;
      if (!ghost) {
        if (!movable || Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) return;
        app.hold = true;
        app.select(id);
        ghost = h('div.block.ghost', { 'aria-hidden': 'true' }, h('span.words', h('span.name', ship.name), h('span.sub')));
        ghost.style.setProperty('--paint', PAINT[ship.type]);
        layer.append(ghost);
        block?.el.classList.add('lifted');
        document.documentElement.classList.add('dragging');
        const r0 = layer.getBoundingClientRect();
        const g0 = G.unproject(start.x - r0.left, start.y - r0.top);
        const p = app.w.plan[id];
        offset = p && ev.target.closest?.('.block') ? { t: G.timeAt(g0.c, app.T) - p.from, s: (g0.a - G.base[ship.quay]) / G.m - p.s } : { t: (10 / G.pxh) * HOUR, s: ship.len / 2 };
        app.view.drag = ship;
      }
      e.preventDefault();
      const r = layer.getBoundingClientRect();
      const { c, a } = G.unproject(e.clientX - r.left, e.clientY - r.top);
      const quay = app.w.port.quays[ship.quay];
      if (c < G.apron - 30) { ghost.hidden = true; drop = null; return; }
      ghost.hidden = false;
      let s = Math.max(0, Math.min(quay.length - ship.len, (a - G.base[ship.quay]) / G.m - offset.s));
      const from = Math.max(app.T, ship.eta + IN.alongside, G.timeAt(c, app.T) - offset.t);
      // Settle against the end of the quay or a neighbour when close.
      const reach = 9 / G.m;
      let near = null;
      const edges = [0, quay.length - ship.len];
      for (const [oid, b] of Object.entries(app.w.plan)) if (+oid !== id && b.quay === ship.quay && b.from < from + stay && b.to > from) edges.push(b.e, b.s - ship.len);
      for (const x of edges) if (x >= 0 && x + ship.len <= quay.length && Math.abs(x - s) < reach && (near == null || Math.abs(x - s) < Math.abs(near - s))) near = x;
      s = near ?? s;
      drop = { s, from };
      const box = G.box(ship.quay, s, s + ship.len, from, from + stay, app.T);
      ghost.style.transform = `translate(${box.x}px,${box.y + 1}px)`;
      ghost.style.width = `${box.w - 2}px`;
      ghost.style.height = `${box.h - 2}px`;
      const upright = !(G.tall && box.w < 92);
      ghost.classList.toggle('down', !upright);
      fitName(layer, ghost.querySelector('.name'), ship.name, (upright ? box.w : box.h) - 20, (upright ? box.h : box.w) * 0.32);
      setText(ghost.querySelector('.sub'), clock(from));
    };
    const end = (e) => {
      if (e.pointerId !== ev.pointerId) return;
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      block?.el.classList.remove('lifted');
      document.documentElement.classList.remove('dragging');
      // The click that follows is spent: on a phone it would land on the card that has just opened.
      const eat = (x) => { x.stopPropagation(); x.preventDefault(); };
      addEventListener('click', eat, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', eat, true), e.pointerType === 'touch' ? 350 : 60);
      if (!ghost) { if (e.type === 'pointerup') app.select(app.selected === id ? null : id); return; }
      ghost.remove();
      app.view.drag = null;
      app.hold = false;
      if (e.type === 'pointerup' && drop) app.place(id, drop.s, drop.from);
    };
    addEventListener('pointermove', move, { passive: false });
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  }
}
