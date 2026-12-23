// The picture: harbour on one side of the quay, the painted hours of the plan on the other.
import { QUAYS, IN, OUT, HOUR, DAY } from '../sim/config.js';
import { tide, tideNeeded, deepEnough, closedAt, fogAt, pinnedAt, windAt } from '../sim/nature.js';
import { L, clock, dayOf } from '../i18n/index.js';
import { layout, anchorage } from './layout.js';
import { pose, BEAM } from './poses.js';
import { sprite, hull, forgetSprites } from './ships.js';

const INK = '#13252B';
const YELLOW = '#F5B700';
const lerp = (a, b, k) => a + (b - a) * k;
const TEXT = '"Atkinson Hyperlegible Next", sans-serif';

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.spots = new Map(); // ship id -> place at anchor
    this.origin = new Map(); // where a ship lay when she got her orders
    this.poses = new Map();
    this.cranes = { box: [], bulk: [], oil: [] };
    this.tugs = [];
    this.last = null;
    this.still = matchMedia('(prefers-reduced-motion: reduce)');
    this.blobs = Array.from({ length: 9 }, (_, i) => ({ x: (i * 0.37) % 1, y: (i * 0.61) % 1, r: 0.3 + ((i * 7) % 5) * 0.06, v: 0.004 + (i % 3) * 0.002 }));
  }

  resize(width, height, port, hours) {
    this.dpr = Math.min(2.5, devicePixelRatio || 1);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.G = layout(width, height, port, hours);
    this.spots.clear();
    this.origin.clear();
    for (const q of QUAYS) this.cranes[q] = [];
    this.tugs = [];
    this.last = null;
    forgetSprites();
    this.paintGround(port);
  }

  reset() { this.spots.clear(); this.origin.clear(); this.tugs = []; for (const q of QUAYS) this.cranes[q] = []; this.last = null; }

  /** Draw in quay coordinates: x across the quay, y along it. */
  world(g = this.g) {
    const { G, dpr } = this;
    if (G.tall) g.setTransform(0, dpr, -dpr, 0, G.width * dpr, G.water * dpr);
    else g.setTransform(dpr, 0, 0, dpr, G.water * dpr, 0);
  }
  screen(g = this.g) { g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); }

  words(g, text, c, a, { size = 11, weight = 500, colour = INK, align = 'center', dx = 0, dy = 0, halo = null } = {}) {
    const [x, y] = this.G.project(c, a);
    this.screen(g);
    g.font = `${weight} ${size}px ${TEXT}`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    if (halo) { g.strokeStyle = halo; g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeText(text, x + dx, y + dy); }
    g.fillStyle = colour;
    g.fillText(text, x + dx, y + dy);
  }

  // --- What does not move: sea bed, breakwaters, quay ------------------------------------------------
  paintGround(port) {
    const { G, dpr } = this;
    const c = (this.ground = document.createElement('canvas'));
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    const g = c.getContext('2d');
    this.world(g);
    const A = G.axis;
    const sea = g.createLinearGradient(-G.water, 0, 0, 0);
    sea.addColorStop(0, '#174A55');
    sea.addColorStop(0.62, '#1F5E69');
    sea.addColorStop(1, '#2B6E77');
    g.fillStyle = sea;
    g.fillRect(-G.water, 0, G.water, A);
    // The dredged fairway and turning basin are deeper, so darker.
    g.fillStyle = 'rgba(9,42,51,.34)';
    const w = G.laneHalf;
    g.beginPath();
    g.moveTo(-G.water, G.lane - w);
    g.lineTo(-G.basin, G.lane - w);
    g.bezierCurveTo(-G.basin * 0.7, G.lane - w, -G.basin * 0.62, G.head + 6, -4, G.head + 6);
    g.lineTo(-4, A - G.foot);
    g.bezierCurveTo(-G.basin * 0.62, A - G.foot, -G.basin * 0.7, G.lane + w, -G.basin, G.lane + w);
    g.lineTo(-G.water, G.lane + w);
    g.fill();

    // Breakwaters: rubble with a concrete crown.
    let seed = 7;
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const arm = (from, tip) => {
      const pts = [];
      const r = 26;
      const s = Math.sign(tip - from);
      for (let x = 4; x > -G.basin + r; x -= 3) pts.push([x, from]);
      for (let t = 0; t <= 1; t += 0.1) pts.push([-G.basin + r - r * Math.sin((t * Math.PI) / 2), from + s * r * (1 - Math.cos((t * Math.PI) / 2))]);
      for (let y = from + s * r; s * (tip - y) > 0; y += 3 * s) pts.push([-G.basin, y]);
      for (const [x, y] of pts) for (let k = 0; k < 4; k++) {
        const v = 120 + Math.floor(rnd() * 46);
        g.fillStyle = `rgb(${v},${v + 4},${v - 3})`;
        g.beginPath();
        g.arc(x + (rnd() - 0.5) * 11, y + (rnd() - 0.5) * 11, 1.2 + rnd() * 1.9, 0, 7);
        g.fill();
      }
      g.strokeStyle = '#D5D8D1';
      g.lineWidth = 2.6;
      g.lineJoin = 'round';
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
      return pts.at(-1);
    };
    const open = Math.max(w + 9, 24);
    this.heads = [arm(5, G.lane - open), arm(A - 5, G.lane + open)];

    // Quay: apron, coping, fenders, metre marks.
    g.fillStyle = '#CDD1CA';
    g.fillRect(0, 0, G.apron, A);
    g.fillStyle = 'rgba(19,37,43,.07)';
    g.fillRect(6, 0, 1.4, A);
    g.fillRect(G.tall ? 22 : 27, 0, 1.4, A);
    g.fillStyle = '#F0F1EC';
    g.fillRect(-1, 0, 3.5, A);
    g.fillStyle = INK;
    g.fillRect(-2, 0, 1.2, A);
    for (const q of QUAYS) {
      const n = port.quays[q].length;
      for (let s = 0; s <= n; s += 25) {
        const a = G.a(q, s);
        g.fillStyle = INK;
        g.fillRect(-3.2, a - 0.8, 2, 1.6);
        if (s % 100 === 0) g.fillRect(2.5, a - 0.5, 3.5, 1);
      }
      if (G.tall) this.words(g, L.quay[q], 47, G.a(q, n / 2), { size: q === 'oil' ? 9.5 : 11, weight: 650 });
      for (let s = 0; s <= n; s += G.tall ? 200 : 100) {
        if (s && n - s < 45) continue;
        this.words(g, String(s), G.tall ? 31 : G.apron - 5, G.a(q, s), { size: 9, colour: 'rgba(19,37,43,.62)', align: G.tall ? 'center' : 'right', dy: G.tall ? 0 : s ? 0 : 3 });
      }
      this.world(g);
    }
    // Buoys: red to port and green to starboard, coming in.
    for (let i = 0; i < 4; i++) {
      const x = lerp(-G.basin - 14, -G.basin - G.outer * 0.72, i / 3);
      for (const [y, tone] of [[G.lane - w, '#D8402B'], [G.lane + w, '#2FA35B']]) {
        g.fillStyle = 'rgba(5,25,30,.4)'; g.beginPath(); g.arc(x + 0.8, y + 1, 2.6, 0, 7); g.fill();
        g.fillStyle = tone; g.beginPath(); g.arc(x, y, 2.4, 0, 7); g.fill();
      }
    }
    const pale = 'rgba(226,238,238,.62)';
    const side = G.lane - G.laneHalf > G.axis - G.lane - G.laneHalf ? 16 : G.axis - 14;
    this.words(g, L.stage.anchorage, -G.basin - 34, side, { colour: pale, align: G.tall ? 'left' : 'right', size: 12, dx: G.tall && side > 100 ? 6 : G.tall ? -84 : 0 });
    this.screen(g);
  }

  // --- One frame --------------------------------------------------------------------------------------
  draw(w, T, real, view) {
    const { G, g, dpr } = this;
    const jump = this.last == null ? 1e6 : Math.abs(T - this.last);
    this.last = T;
    this.w = w;
    this.T = T;
    this.wind = this.smoothWind(w, T);
    this.place(w, T);
    this.screen();
    g.drawImage(this.ground, 0, 0, G.width, G.height);
    this.water(w, T, real);
    const night = this.night(T);
    this.plan(w, T, view);
    this.world();
    g.save();
    g.beginPath();
    g.rect(-G.water, 0, G.water, G.axis);
    g.clip();

    const list = w.ships.map((s) => ({ s, p: this.poses.get(s.id) })).filter((x) => x.p);
    for (const { s, p } of list) if (p.way > 0.05) this.wake(s, p);
    for (const { s, p } of list) this.ship(s, p, T, view.selected === s.id || view.hover === s.id);
    this.pilots(w, T, list);
    g.restore();
    this.harbour(w, T, jump);
    this.cranage(w, T, jump);
    if (night > 0.02) {
      this.world();
      g.fillStyle = `rgba(6,20,36,${0.5 * night})`;
      g.fillRect(-G.water, 0, G.water, G.axis);
      g.fillStyle = `rgba(6,20,36,${0.16 * night})`;
      g.fillRect(0, 0, G.apron, G.axis);
      this.lights(list, night);
    }
    if (fogAt(w, T) || this.haze > 0.01) this.fog(w, T, real);
    // In a crowd only the longest waits are written out.
    const waiting = list.filter((x) => x.s.state === 'anchor');
    const least = waiting.length > 26 ? waiting.map((x) => x.s.waited).sort((a, b) => b - a)[13] : 0;
    const lit = (s) => view.selected === s.id || view.hover === s.id;
    for (const { s, p } of list) if (!lit(s) && (s.state === 'ready' || (s.state === 'anchor' && s.waited >= least))) this.tag(s, p, false);
    const chosen = list.filter((x) => lit(x.s));
    this.link(w, T, view);
    for (const { s, p } of chosen) this.tag(s, p, true);
    // Now.
    this.world();
    g.fillStyle = YELLOW;
    g.fillRect(G.apron - 1.5, 0, 3, G.axis);
    this.screen();
  }

  night(T) {
    const h = ((T % DAY) + DAY) % DAY / HOUR;
    const k = h < 12 ? 1 - (h - 5) / 2 : (h - 18.5) / 2;
    return Math.max(0, Math.min(1, k));
  }
  smoothWind(w, T) {
    const i = Math.floor(T / HOUR);
    const d = w.weather.dir;
    return lerp(d[i] ?? 220, d[i + 1] ?? d[i] ?? 220, (T % HOUR) / HOUR);
  }

  place(w, T) {
    const need = w.ships.filter((s) => s.state === 'anchor' || (s.state === 'sea' && s.eta - T < 60));
    if (!this.field || this.field.G !== this.G || this.field.n < need.length || this.field.n > need.length + 16) {
      const n = Math.max(12, need.length + 4);
      this.field = { ...anchorage(this.G, n), n, G: this.G };
    }
    const { spots, scale } = this.field;
    const ids = new Set(need.map((s) => s.id));
    for (const id of this.spots.keys()) if (!ids.has(id)) {
      const p = this.poses.get(id);
      if (p) this.origin.set(id, p);
      this.spots.delete(id);
    }
    const taken = new Set(this.spots.values());
    for (const s of need) {
      let i = this.spots.get(s.id);
      if (i == null || i >= spots.length) { for (i = 0; taken.has(i) && i < spots.length - 1;) i++; taken.add(i); this.spots.set(s.id, i); }
    }
    const small = Math.max(0.42, Math.min(1, scale));
    this.small = small;
    const now = new Map();
    for (const s of w.ships) {
      const p = pose(s, T, this.G, { spot: spots[this.spots.get(s.id)], small, wind: this.wind, origin: this.origin.get(s.id) });
      if (p) now.set(s.id, p);
    }
    for (const id of this.origin.keys()) if (!now.has(id)) this.origin.delete(id);
    this.poses = now;
  }

  size(s, p) {
    const { m } = this.G;
    return [Math.max(12, s.loa * m) * p.size, Math.max(5, s.beam * m * BEAM) * p.size];
  }

  water(w, T, real) {
    // Streaks on the water run with the wind, longer when it blows harder.
    const { G, g } = this;
    this.world();
    g.save();
    g.beginPath(); g.rect(-G.water, 0, G.water - 2, G.axis); g.clip();
    const kn = windAt(w, T);
    const dir = ((this.wind + 180) * Math.PI) / 180;
    const [vx, vy] = [Math.sin(dir), -Math.cos(dir)];
    const drift = this.still.matches ? 0 : real * (1.5 + kn * 0.35);
    g.strokeStyle = `rgba(214,236,236,${0.05 + Math.min(0.17, kn * 0.005)})`;
    g.lineWidth = 1;
    g.beginPath();
    const n = Math.round((G.water * G.axis) / 5200);
    for (let i = 0; i < n; i++) {
      const hx = (i * 0.754877) % 1;
      const hy = (i * 0.569840) % 1;
      const len = 5 + ((i * 13) % 9) + kn * 0.45;
      const x = -((((hx * G.water - vx * drift) % G.water) + G.water) % G.water);
      const y = (((hy * G.axis + vy * drift) % G.axis) + G.axis) % G.axis;
      g.moveTo(x, y);
      g.lineTo(x + vx * len, y + vy * len);
    }
    g.stroke();
    g.restore();
  }

  wake(s, p) {
    const { g } = this;
    const [len, beam] = this.size(s, p);
    g.save();
    g.translate(p.c, p.a);
    g.rotate(p.h);
    const trail = len * (0.5 + 0.9 * p.way);
    const f = g.createLinearGradient(-len / 2, 0, -len / 2 - trail, 0);
    f.addColorStop(0, `rgba(226,242,240,${0.34 * p.way})`);
    f.addColorStop(1, 'rgba(226,242,240,0)');
    g.fillStyle = f;
    g.beginPath();
    g.moveTo(-len / 2 + 2, -beam * 0.36);
    g.lineTo(-len / 2 - trail, -beam * 0.8);
    g.lineTo(-len / 2 - trail, beam * 0.8);
    g.lineTo(-len / 2 + 2, beam * 0.36);
    g.fill();
    g.strokeStyle = `rgba(226,242,240,${0.3 * p.way})`;
    g.lineWidth = 1;
    g.beginPath();
    for (const k of [-1, 1]) { g.moveTo(len * 0.42, 0); g.quadraticCurveTo(len * 0.2, k * beam * 0.7, -len * 0.55, k * beam * 1.5); }
    g.stroke();
    g.restore();
  }

  ship(s, p, T, lit) {
    const { g, dpr } = this;
    const [len, beam] = this.size(s, p);
    const done = s.state === 'in' || s.state === 'sea' || s.state === 'anchor' ? 0 : s.state === 'quay' ? 1 - s.left / s.work : 1;
    g.save();
    g.translate(p.c, p.a);
    g.save();
    g.translate(1.5, 2.2);
    g.rotate(p.h);
    hull(g, len, beam);
    g.fillStyle = 'rgba(4,24,30,.34)';
    g.fill();
    g.restore();
    g.rotate(p.h);
    if (lit) {
      hull(g, len + 6, beam + 6);
      g.fillStyle = '#FFFFFF';
      g.fill();
    }
    const pic = sprite(s, len / p.size, beam / p.size, done, dpr);
    g.drawImage(pic, (-pic.width / 2 / dpr) * p.size, (-pic.height / 2 / dpr) * p.size, (pic.width / dpr) * p.size, (pic.height / dpr) * p.size);
    g.restore();
  }

  boat(c, a, h, len, colour) {
    const { g } = this;
    g.save();
    g.translate(c, a);
    g.rotate(h);
    hull(g, len, len * 0.46);
    g.fillStyle = INK;
    g.fill();
    hull(g, len - 1.8, len * 0.46 - 1.8);
    g.fillStyle = colour;
    g.fill();
    g.fillStyle = '#fff';
    g.fillRect(-len * 0.08, -len * 0.1, len * 0.24, len * 0.2);
    g.restore();
  }

  /** The pilot cutter goes out to each ship and comes back from her. */
  pilots(w, T, list) {
    const { G, g } = this;
    const home = { c: -G.basin - G.outer * 0.72, a: G.lane + G.laneHalf + 12 };
    let idle = true;
    for (const { s, p } of list) {
      const t = s.state === 'in' ? T - s.moveIn : s.state === 'out' ? T - s.moveOut - OUT.channelTo + 6 : -1;
      if (t < 0 || t > 24) continue;
      const [, beam] = this.size(s, p);
      const near = Math.sin(Math.min(1, t / 9) * (Math.PI / 2)) * (t > 15 ? Math.max(0, 1 - (t - 15) / 9) : 1);
      const lee = { c: p.c - Math.sin(p.h) * (beam / 2 + 4), a: p.a + Math.cos(p.h) * (beam / 2 + 4) };
      this.boat(lerp(home.c, lee.c, near), lerp(home.a, lee.a, near), near > 0.9 ? p.h : Math.atan2(lee.a - home.a, lee.c - home.c), 9, '#F08A24');
      idle = false;
    }
    if (idle) this.boat(home.c, home.a, 0, 9, '#F08A24');
    if (!G.tall) { this.words(g, L.stage.pilots, home.c, home.a, { colour: 'rgba(226,238,238,.62)', dy: 13, size: 11 }); this.world(); }
  }

  /** Tugs lie by the head of the quay until a ship needs them. */
  harbour(w, T, jump) {
    const { G, g } = this;
    const n = w.port.tugs;
    const size = G.tall ? 9 : 11;
    const home = (i) => (G.tall ? { c: -9 - (i % 5) * 7.5, a: 14 + Math.floor(i / 5) * 12, h: 0 } : { c: -10 - (i % 6) * 9, a: 34 + Math.floor(i / 6) * 16, h: Math.PI / 2 });
    while (this.tugs.length < n) this.tugs.push({ ...home(this.tugs.length), job: null });
    this.tugs.length = n;
    const jobs = w.use.tugs.filter((b) => T >= b.from - 12 && T < b.to && this.poses.has(b.id));
    const keys = new Set(jobs.map((b) => `${b.id}/${b.from}`));
    for (const t of this.tugs) if (!keys.has(t.job)) t.job = null;
    const k = jump > 45 ? 1 : 1 - Math.exp(-jump / 2.2);
    this.world();
    for (const b of jobs) {
      const key = `${b.id}/${b.from}`;
      const p = this.poses.get(b.id);
      const s = w.ships.find((x) => x.id === b.id);
      const mine = this.tugs.filter((t) => t.job === key);
      while (mine.length < b.n) {
        const free = this.tugs.filter((t) => !t.job).sort((x, y) => Math.hypot(x.c - p.c, x.a - p.a) - Math.hypot(y.c - p.c, y.a - p.a))[0];
        if (!free) break;
        free.job = key;
        mine.push(free);
      }
      const [len, beam] = this.size(s, p);
      const age = s.state === 'in' ? T - s.moveIn : T - s.moveOut;
      const pull = s.state === 'out' && age < 46;
      const close = s.state === 'in' ? age > IN.channelTo + 12 : pull;
      const normal = p.h + (p.side * Math.PI) / 2;
      mine.forEach((t, i) => {
        const f = mine.length === 1 ? 0.05 : lerp(-0.33, 0.33, i / (mine.length - 1));
        const out = beam / 2 + size * (close ? (pull ? 1.5 : 0.52) : 1.1);
        t.to = { c: p.c + Math.cos(p.h) * f * len + Math.cos(normal) * out, a: p.a + Math.sin(p.h) * f * len + Math.sin(normal) * out, h: close ? (pull ? normal : normal + Math.PI) : p.h };
        t.line = pull && age > 8 ? { c: p.c + Math.cos(p.h) * f * len + Math.cos(normal) * (beam / 2), a: p.a + Math.sin(p.h) * f * len + Math.sin(normal) * (beam / 2) } : null;
      });
    }
    this.tugs.forEach((t, i) => {
      const to = t.job ? t.to : home(i);
      if (!t.job) t.line = null;
      const far = Math.hypot(to.c - t.c, to.a - t.a);
      const kk = t.job ? Math.max(k, jump > 0 && far < 14 ? 0.35 : 0) : k * 0.55;
      const head = far > 10 && k < 1 ? Math.atan2(to.a - t.a, to.c - t.c) : to.h;
      t.c = lerp(t.c, to.c, kk);
      t.a = lerp(t.a, to.a, kk);
      t.h += Math.atan2(Math.sin(head - t.h), Math.cos(head - t.h)) * (jump > 0 ? Math.max(0.12, k) : 0);
      if (t.line) { g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(t.c, t.a); g.lineTo(t.line.c, t.line.a); g.stroke(); }
      this.boat(t.c, t.a, t.h, size, YELLOW);
    });
  }

  cranage(w, T, jump) {
    const { G, g } = this;
    this.world();
    const pinned = pinnedAt(w, T);
    const k = jump > 60 ? 1 : 1 - Math.exp(-jump / 9);
    for (const q of QUAYS) {
      const quay = w.port.quays[q];
      const rail = this.cranes[q];
      while (rail.length < quay.cranes) rail.push({ s: ((rail.length + 0.5) * quay.length) / quay.cranes, ship: null });
      rail.length = quay.cranes;
      rail.sort((x, y) => x.s - y.s);
      const spots = [];
      for (const s of w.ships.filter((x) => x.quay === q && x.cranes > 0).sort((a, b) => a.s - b.s)) {
        for (let i = 0; i < s.cranes; i++) spots.push({ s: s.s + s.len * (0.5 + (i - (s.cranes - 1) / 2) * Math.min(0.2, 0.66 / s.cranes)), ship: s });
      }
      // Cranes share one pair of rails: keep their order and move them as little as possible.
      const N = rail.length;
      const M = spots.length;
      const best = Array.from({ length: M + 1 }, () => new Float64Array(N + 1).fill(Infinity));
      best[0].fill(0);
      for (let j = 1; j <= M; j++) for (let i = j; i <= N; i++) best[j][i] = Math.min(best[j][i - 1], best[j - 1][i - 1] + Math.abs(rail[i - 1].s - spots[j - 1].s));
      for (const c of rail) c.ship = null;
      for (let j = M, i = N; j > 0 && i > 0; i--) {
        if (best[j][i] === best[j][i - 1]) continue;
        rail[i - 1].to = spots[j - 1].s;
        rail[i - 1].ship = spots[j - 1].ship;
        j--;
      }
      const room = 30;
      for (const c of rail) if (!c.ship) c.to = c.s;
      for (let i = 1; i < N; i++) if (rail[i].to < rail[i - 1].to + room && !rail[i].ship) rail[i].to = rail[i - 1].to + room;
      for (let i = N - 2; i >= 0; i--) if (rail[i].to > rail[i + 1].to - room && !rail[i].ship) rail[i].to = rail[i + 1].to - room;
      rail.forEach((c, i) => {
        c.s = lerp(c.s, Math.max(8, Math.min(quay.length - 8, c.to)), k);
        const near = c.ship && Math.abs(c.s - c.to) < 30;
        const beam = c.ship ? Math.max(5, c.ship.beam * G.m * BEAM) : 0;
        this.crane(q, G.a(q, c.s), near && !pinned ? beam : 0, this.still.matches ? 0.4 : (T / 3.1 + i * 0.37) % 1, c.ship);
      });
    }
  }

  crane(q, a, reach, beat, ship) {
    const { G, g } = this;
    const back = G.tall ? 21 : 26;
    const swing = 0.5 - 0.5 * Math.cos(beat * 2 * Math.PI);
    if (q === 'oil') {
      g.strokeStyle = 'rgba(19,37,43,.75)';
      g.lineWidth = 3.2;
      const tip = reach ? -reach * 0.42 : 2;
      g.beginPath(); g.moveTo(12, a); g.lineTo(tip, a); g.stroke();
      g.strokeStyle = YELLOW;
      g.lineWidth = 1.7;
      g.beginPath(); g.moveTo(12, a); g.lineTo(tip, a); g.stroke();
      g.fillStyle = INK; g.fillRect(9, a - 3.5, 7, 7);
      g.fillStyle = YELLOW; g.fillRect(10, a - 2.5, 5, 5);
      return;
    }
    const tip = reach ? -reach - 3 : 1;
    const w = Math.max(5, 27 * G.m);
    const beam = Math.max(0.9, w * 0.17);
    g.fillStyle = 'rgba(10,25,30,.22)';
    g.fillRect(tip + 2, a - w * 0.16, back - tip, w * 0.6);
    g.fillStyle = INK;
    g.fillRect(5, a - w / 2 - 0.8, back - 4, w + 1.6);
    g.fillStyle = YELLOW;
    g.fillRect(6, a - w / 2, back - 6, w);
    g.fillStyle = 'rgba(19,37,43,.6)';
    g.fillRect(9, a - w * 0.27, back - 12, w * 0.54);
    g.fillStyle = INK;
    g.fillRect(tip - 0.6, a - w * 0.3, back - tip, w * 0.6);
    g.fillStyle = YELLOW;
    g.fillRect(tip, a - w * 0.24, back - tip - 1, beam);
    g.fillRect(tip, a + w * 0.24 - beam, back - tip - 1, beam);
    if (reach) {
      const x = lerp(-reach * 0.8, back - 6, swing);
      g.fillStyle = ship.type === 'container' ? ['#C8482E', '#2F6FB2', '#D9D6CC', '#3C8C5A'][Math.floor((this.T / 3.1 + a) % 4)] : '#F4F5F1';
      g.fillRect(x - 1.6, a - w * 0.3, 3.4, w * 0.6);
    }
  }

  lights(list, night) {
    const { g, heads, G } = this;
    const glow = (c, a, r, tone, k = 1) => {
      const f = g.createRadialGradient(c, a, 0, c, a, r);
      f.addColorStop(0, tone.replace('A', String(0.95 * night * k)));
      f.addColorStop(0.25, tone.replace('A', String(0.4 * night * k)));
      f.addColorStop(1, tone.replace('A', '0'));
      g.fillStyle = f;
      g.fillRect(c - r, a - r, r * 2, r * 2);
    };
    const white = 'rgba(255,244,214,A)';
    const red = 'rgba(255,86,64,A)';
    const green = 'rgba(84,240,150,A)';
    for (const { s, p } of list) {
      const [len, beam] = this.size(s, p);
      const at = (x, y) => [p.c + Math.cos(p.h) * x - Math.sin(p.h) * y, p.a + Math.sin(p.h) * x + Math.cos(p.h) * y];
      if (s.state === 'in' || s.state === 'out' || p.way > 0) {
        glow(...at(len * 0.36, 0), 7, white);
        if (s.loa >= 50) glow(...at(-len * 0.26, 0), 7, white);
        glow(...at(-len * 0.2, -beam / 2), 7, red);
        glow(...at(-len * 0.2, beam / 2), 7, green);
        glow(...at(-len / 2, 0), 5, white, 0.8);
      } else if (s.state === 'quay' || s.state === 'ready') {
        for (const x of [-0.36, -0.12, 0.12, 0.34]) glow(...at(len * x, 0), 15, 'rgba(255,214,140,A)', 0.55);
      } else {
        glow(...at(len * 0.4, 0), 8, white);
        glow(...at(-len * 0.42, 0), 7, white, 0.8);
      }
    }
    glow(...heads[0], 13, red);
    glow(...heads[1], 13, green);
    for (let y = 20; y < G.axis; y += 58) glow(G.apron * 0.7, y, 30, 'rgba(255,206,120,A)', 0.4);
  }

  fog(w, T, real) {
    const { G, g } = this;
    const i = Math.floor(T / HOUR);
    const here = w.weather.fog[i] ?? 0;
    const next = w.weather.fog[i + 1] ?? here;
    const was = w.weather.fog[i - 1] ?? 0;
    const f = (T % HOUR) / HOUR;
    this.haze = here ? Math.min(1, was ? 1 : f * 2) * (next ? 1 : Math.min(1, (1 - f) * 2)) : 0;
    if (this.haze <= 0.01) return;
    this.world();
    g.save();
    g.beginPath(); g.rect(-G.water, 0, G.water + G.apron, G.axis); g.clip();
    g.fillStyle = `rgba(214,221,219,${0.42 * this.haze})`;
    g.fillRect(-G.water, 0, G.water + G.apron, G.axis);
    for (const b of this.blobs) {
      const x = -G.water + ((b.x + (this.still.matches ? 0 : real * b.v)) % 1.3) * G.water * 1.15 - G.water * 0.1;
      const r = b.r * Math.max(G.water, 300);
      const y = b.y * G.axis;
      const f2 = g.createRadialGradient(x, y, 0, x, y, r);
      f2.addColorStop(0, `rgba(232,236,234,${0.5 * this.haze})`);
      f2.addColorStop(1, 'rgba(232,236,234,0)');
      g.fillStyle = f2;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.restore();
  }

  /** Hours waited, beside each ship that waits. */
  tag(s, p, lit) {
    const h = Math.floor((s.state === 'ready' ? this.T - s.ready : s.state === 'anchor' ? s.waited : 0) / HOUR);
    if (h < 1 && !lit) return;
    const [len, beam] = this.size(s, p);
    const [x, y] = this.G.project(p.c, p.a);
    // Beside the ship, on the page's own right.
    const [ux, uy] = this.G.tall ? [-Math.sin(p.h), Math.cos(p.h)] : [Math.cos(p.h), Math.sin(p.h)];
    const dx = Math.abs(ux) * len * 0.5 + Math.abs(uy) * beam * 0.5 + 5;
    const g = this.g;
    this.screen();
    const text = lit ? `${s.name}${h ? `, ${L.stage.waited(h)}` : ''}` : L.stage.waited(h);
    g.font = `${h >= 48 || lit ? 700 : 500} ${this.G.tall ? 10.5 : 12}px ${TEXT}`;
    const width = g.measureText(text).width;
    const left = s.state === 'ready' || x + dx + width > this.G.width - 4;
    g.textAlign = left ? 'right' : 'left';
    g.textBaseline = 'middle';
    g.lineWidth = 3;
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(12,45,54,.85)';
    const tx = left ? x - dx : x + dx;
    if (lit) {
      g.fillStyle = INK;
      g.beginPath();
      g.roundRect(left ? tx - width - 6 : tx - 6, y - 10, width + 12, 20, 4);
      g.fill();
    } else g.strokeText(text, tx, y);
    g.fillStyle = '#FFFFFF';
    g.fillText(text, tx, y);
  }

  /** From a waiting ship to her place in the plan. */
  link(w, T, view) {
    const id = view.selected ?? view.hover;
    const s = id != null && w.ships.find((x) => x.id === id);
    const p = s && this.poses.get(id);
    const b = s && w.plan[id];
    if (!p || !b || s.s != null) return;
    const { G, g } = this;
    this.world();
    const c1 = Math.min(G.apron + G.plan - 6, G.apron + ((b.from - T) / HOUR) * G.pxh);
    const a1 = G.a(b.quay, (b.s + b.e) / 2);
    g.setLineDash([5, 5]);
    for (const [tone, width] of [['rgba(19,37,43,.55)', 3.4], [YELLOW, 1.8]]) {
      g.strokeStyle = tone;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(p.c, p.a);
      g.bezierCurveTo(lerp(p.c, c1, 0.5), p.a, lerp(p.c, c1, 0.5), a1, c1, a1);
      g.stroke();
    }
    g.setLineDash([]);
  }

  // --- The painted side ------------------------------------------------------------------------------
  plan(w, T, view) {
    const { G, g } = this;
    this.world();
    const c0 = G.apron;
    const c1 = G.apron + G.plan;
    const at = (t) => c0 + ((t - T) / HOUR) * G.pxh;
    g.save();
    g.beginPath(); g.rect(c0, 0, G.plan, G.axis); g.clip();
    g.fillStyle = '#D9DCD7';
    g.fillRect(c0, 0, G.plan, G.axis);
    const first = Math.floor(T / HOUR);
    const last = first + G.hours + 1;
    // Night.
    g.fillStyle = 'rgba(19,37,43,.075)';
    for (let d = Math.floor(T / DAY) - 1; d <= Math.floor((T + G.hours * HOUR) / DAY); d++) {
      const a = Math.max(c0, at(d * DAY + 20 * HOUR));
      const b = Math.min(c1, at(d * DAY + 30 * HOUR));
      if (b > a) g.fillRect(a, 0, b - a, G.axis);
    }
    // Slab joints every two hours, painted lines every six.
    for (let h = first; h <= last; h++) {
      const x = at(h * HOUR);
      if (x < c0) continue;
      if (h % 24 === 0) { g.fillStyle = 'rgba(19,37,43,.6)'; g.fillRect(x - 0.8, 0, 1.6, G.axis); } else if (h % 6 === 0) { g.fillStyle = 'rgba(255,255,255,.95)'; g.fillRect(x - 1, 0, 2, G.axis); } else if (h % 2 === 0 && G.pxh > 4) { g.fillStyle = 'rgba(19,37,43,.09)'; g.fillRect(x - 0.5, 0, 1, G.axis); }
    }
    // Between the quays.
    for (const q of QUAYS) {
      g.fillStyle = 'rgba(19,37,43,.28)';
      g.fillRect(c0, G.base[q] - 1, G.plan, 1);
      g.fillRect(c0, G.a(q, w.port.quays[q].length), G.plan, 1);
    }
    // While a deep ship is being placed: the hours she could not be alongside for want of water.
    if (view.drag) {
      const s = view.drag;
      const q = w.port.quays[s.quay];
      for (let t = Math.floor(T / 30) * 30; t < T + G.hours * HOUR; t += 30) {
        const x = Math.max(c0, at(t));
        const late = t < Math.max(T, s.eta) + IN.alongside;
        if (late || !deepEnough(w, s.draughtIn, t - IN.alongside + IN.channelFrom, t - IN.alongside + IN.channelTo)) {
          g.fillStyle = 'rgba(149,51,7,.2)';
          g.fillRect(x, G.base[s.quay], at(t + 30) - x, q.length * G.m);
        }
      }
      g.strokeStyle = INK; g.lineWidth = 2;
      g.strokeRect(c0 + 1, G.base[s.quay], G.plan - 3, q.length * G.m);
    }
    this.strip(w, T, view, at, first, last);
    // Hours when nothing moves, and when the cranes stop too.
    const top = G.head;
    const height = G.axis - G.head - G.foot;
    this.shut = [];
    for (let h = first; h <= last; h++) {
      const t = h * HOUR;
      if (!closedAt(w, t)) continue;
      const x = Math.max(c0, at(t));
      const wide = at(t + HOUR) - x;
      this.hatch(x, top, wide, height, pinnedAt(w, t));
      const run = this.shut.at(-1);
      const kind = pinnedAt(w, t) ? 'pinned' : fogAt(w, t) ? 'fog' : 'gale';
      if (run && run.to === h && (run.kind === 'fog') === (kind === 'fog')) { run.to = h + 1; if (kind === 'pinned') run.kind = kind; } else this.shut.push({ from: h, to: h + 1, kind });
    }
    g.restore();
    for (const r of this.shut) {
      const x0 = Math.max(c0, at(r.from * HOUR));
      const x1 = Math.min(c1, at(r.to * HOUR));
      const text = r.kind === 'fog' ? L.stage.fog : r.kind === 'pinned' ? `${L.stage.gale}, ${L.stage.noCranes}` : L.stage.gale;
      if (x1 - x0 > 24) this.words(g, text, G.tall ? (x0 + x1) / 2 : x0, G.tall ? G.axis - G.foot : G.head, { size: 11, weight: 700, align: 'left', dx: G.tall ? 4 : 4, dy: G.tall ? 0 : 12 });
    }
  }

  hatch(x, y, w, h, strong) {
    const { g } = this;
    if (w <= 0) return;
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.strokeStyle = strong ? 'rgba(19,37,43,.38)' : 'rgba(19,37,43,.2)';
    g.lineWidth = strong ? 2 : 1.4;
    g.beginPath();
    const step = 9;
    for (let k = Math.floor((x - h) / step) * step; k < x + w; k += step) { g.moveTo(k, y); g.lineTo(k + h, y + h); }
    g.stroke();
    g.restore();
  }

  /** Hours, days and the tide. */
  strip(w, T, view, at, first, last) {
    const { G, g } = this;
    const R = w.port.tideRange;
    const s = view.selected != null && w.ships.find((x) => x.id === view.selected);
    const need = s && s.s == null ? tideNeeded(w.port, s.draughtIn) : s && s.state !== 'out' ? tideNeeded(w.port, s.draughtOut) : 0;
    const lo = G.tall ? G.axis - 1 : 56;
    const tall = G.tall ? 24 : 26;
    const y = (h) => lo - (h / R) * tall;
    const c0 = G.apron;
    const c1 = c0 + G.plan;
    this.world();
    g.fillStyle = '#ECEEEA';
    if (G.tall) g.fillRect(c0, G.axis - G.foot + 6, G.plan, G.foot); else g.fillRect(c0, 0, G.plan, G.head - 4);
    const curve = () => { g.beginPath(); for (let x = c0; x <= c1 + 4; x += 4) { const h = tide(w, T + ((x - c0) / G.pxh) * HOUR); if (x === c0) g.moveTo(x, y(h)); else g.lineTo(x, y(h)); } };
    curve();
    g.lineTo(c1 + 4, lo); g.lineTo(c0, lo); g.closePath();
    g.fillStyle = 'rgba(31,94,105,.3)';
    g.fill();
    if (need > 0) {
      g.save();
      g.beginPath(); g.rect(c0, lo - tall - 3, G.plan, y(need) - lo + tall + 3); g.clip();
      curve(); g.lineTo(c1 + 4, lo); g.lineTo(c0, lo); g.closePath();
      g.fillStyle = '#1F5E69'; g.fill();
      g.restore();
      g.strokeStyle = INK; g.lineWidth = 1; g.setLineDash([4, 3]);
      g.beginPath(); g.moveTo(c0, y(need)); g.lineTo(c1, y(need)); g.stroke(); g.setLineDash([]);
    }
    curve();
    g.strokeStyle = '#1F5E69'; g.lineWidth = 1.4; g.stroke();
    const every = G.pxh * 6 > 44 || G.tall ? 6 : 12;
    for (let h = first; h <= last; h++) {
      if (h % every) continue;
      const c = at(h * HOUR);
      const midnight = h % 24 === 0;
      const text = midnight ? L.day(dayOf(h * HOUR)) : clock(h * HOUR);
      if (G.tall) { if (c > c0 + 8 && c < c1 - 6) this.words(g, text, c, G.axis, { size: 11, weight: midnight ? 750 : 560, align: 'left', dx: 4, halo: 'rgba(236,238,234,.9)' }); } else if (c > c0 + 4 && c < c1 - 30) this.words(g, text, c, 14, { size: 12, weight: midnight ? 750 : 500, align: 'left', dx: 5 });
      this.world();
    }
  }

  pick(x, y) {
    const { c, a } = this.G.unproject(x, y);
    let best = null;
    for (const [id, p] of this.poses) {
      const s = this.w.ships.find((k) => k.id === id);
      if (!s) continue;
      const [len, beam] = this.size(s, p);
      const dx = c - p.c;
      const dy = a - p.a;
      const u = Math.abs(dx * Math.cos(p.h) + dy * Math.sin(p.h));
      const v = Math.abs(-dx * Math.sin(p.h) + dy * Math.cos(p.h));
      const d = Math.max(u - len / 2, v - beam / 2);
      if (d < 9 && (!best || d < best.d)) best = { id, d };
    }
    return best?.id ?? null;
  }
}
