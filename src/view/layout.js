// One map for everything on the stage. `a` runs along the quay, `c` across it: negative on the
// water, positive on land. The hours of the plan run on from the quay, so a ship at 200 m lies at the
// same height as her block. On a narrow screen the whole picture is turned a quarter to the right.
import { QUAYS } from '../sim/config.js';

export function layout(width, height, port, hours) {
  const tall = width < 760;
  const axis = tall ? width : height;
  const head = tall ? 10 : 62; // room for the hours and the tide at the start of the axis (wide)
  const foot = tall ? 46 : 10; // ... or at its end (tall)
  const label = tall ? 8 : 25; // before each quay
  const metres = QUAYS.reduce((n, q) => n + port.quays[q].length, 0);
  const m = (axis - head - foot - label * QUAYS.length) / metres;
  const base = {};
  let at = head;
  for (const q of QUAYS) { at += label; base[q] = at; at += port.quays[q].length * m; }
  const water = Math.round(tall ? Math.min(height * 0.42, 330) : Math.min(width * 0.42, 780));
  const apron = tall ? 58 : 52;
  const plan = (tall ? height : width) - water - apron;
  const basin = Math.max(water * 0.3, 350 * m * 1.12 + 22);
  const lane = Math.round((base.bulk - label / 2 + axis / 2) / 2);
  const G = {
    width, height, tall, axis, head, foot, label, m, base, water, apron, plan, basin, hours,
    pxh: plan / hours, lane, laneHalf: Math.max(13, 58 * m), outer: water - basin,
    end: at,
    a: (quay, s) => base[quay] + s * m,
    project: (c, a) => (tall ? [width - a, water + c] : [water + c, a]),
    unproject: (x, y) => (tall ? { c: y - water, a: width - x } : { c: x - water, a: y }),
    /** Box on the page of a stretch of quay for a span of time. */
    box(quay, s, e, from, to, now) {
      const a0 = base[quay] + s * m;
      const a1 = base[quay] + e * m;
      const c0 = water + apron + ((from - now) / 60) * G.pxh;
      const c1 = water + apron + ((to - now) / 60) * G.pxh;
      return tall ? { x: width - a1, y: c0, w: a1 - a0, h: c1 - c0 } : { x: c0, y: a0, w: c1 - c0, h: a1 - a0 };
    },
    timeAt: (c, now) => now + ((c - apron) / G.pxh) * 60,
  };
  return G;
}

/** Places at anchor on both sides of the fairway, nearest the entrance first. */
export function anchorage(G, count) {
  const near = -G.basin - 26;
  const far = -G.water + 22;
  const zones = [[G.tall ? 8 : 12, G.lane - G.laneHalf - 22], [G.lane + G.laneHalf + 22, G.axis - 10]];
  const area = zones.reduce((n, [p, q]) => n + Math.max(0, q - p) * (near - far), 0);
  const big = 318 * G.m;
  for (let k = 1; ; k *= 0.93) {
    const along = big * k;
    const across = Math.max(30, big * 0.66) * k;
    const spots = [];
    zones.forEach(([p, q], z) => {
      const rows = Math.max(1, Math.floor((q - p) / along));
      const cols = Math.max(1, Math.floor((near - far) / across));
      for (let i = 0; i < rows; i++) {
        for (let j = 0; j < cols; j++) {
          const a = p + ((i + 0.5) * (q - p)) / rows + ((j % 2) - 0.5) * along * 0.2;
          spots.push({ c: near - ((j + 0.5) * (near - far)) / cols, a, z });
        }
      }
    });
    if (spots.length >= count || k < 0.3 || area < 100) {
      spots.sort((x, y) => Math.hypot(x.c - near, (x.a - G.lane) * 1.1) - Math.hypot(y.c - near, (y.a - G.lane) * 1.1));
      return { spots, scale: k };
    }
  }
}
