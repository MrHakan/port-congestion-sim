// Where a ship is and which way she points at any moment, from the times the engine gives her.
import { IN, OUT } from '../sim/config.js';

const ease = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
const lerp = (a, b, k) => a + (b - a) * k;
export const BEAM = 1.45; // ships are drawn a little wide, or they would be slivers; their length is true
export const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

/** Smooth curve through timed points (Catmull-Rom with uneven steps). */
function along(points, t) {
  if (t <= points[0].t) return points[0];
  const n = points.length;
  if (t >= points[n - 1].t) return points[n - 1];
  let i = 0;
  while (points[i + 1].t < t) i++;
  const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(n - 1, i + 2)]];
  const h = p2.t - p1.t;
  const u = (t - p1.t) / h;
  const curve = (k) => {
    const m1 = i === 0 ? 0 : ((p2[k] - p0[k]) / (p2.t - p0.t)) * h;
    const m2 = i + 2 >= n ? 0 : ((p3[k] - p1[k]) / (p3.t - p1.t)) * h;
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p1[k] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[k] + (u3 - u2) * m2;
  };
  return { c: curve('c'), a: curve('a') };
}
const course = (points, t) => {
  const p = along(points, t - 0.6);
  const q = along(points, t + 0.6);
  return Math.hypot(q.c - p.c, q.a - p.a) < 1e-4 ? null : Math.atan2(q.a - p.a, q.c - p.c);
};

/** A ship at anchor lies with her head to the wind. Degrees are where the wind comes from, north up. */
export const headToWind = (deg) => Math.atan2(-Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180));

/**
 * @returns {{c:number,a:number,h:number,size:number,way:number}|null} place, heading, drawn size and speed through the water
 */
export function pose(ship, T, G, { spot, small, wind, origin }) {
  const beam = Math.max(5, ship.beam * G.m * BEAM);
  const berth = ship.s == null ? null : { c: -beam / 2 - 1.5, a: G.a(ship.quay, ship.s + ship.len / 2) };
  const up = berth && berth.a < G.lane ? -Math.PI / 2 : Math.PI / 2;
  const side = up < 0 ? -1 : 1; // the side away from the quay: port when she heads up, starboard when down
  const mouth = -G.basin;
  const sea = -G.water;
  const lay = headToWind(wind);
  const pilot = { c: lerp(mouth, sea, 0.72), a: G.lane };

  if (ship.state === 'sea' || (ship.state === 'anchor' && T < ship.eta)) {
    if (ship.eta - T > 60 || !spot) return null;
    const pts = [{ t: ship.eta - 55, c: sea - 60, a: lerp(spot.a, G.lane, 0.3) }, { t: ship.eta - 22, c: lerp(sea, spot.c, 0.55), a: lerp(spot.a, G.lane, 0.12) }, { t: ship.eta, c: spot.c, a: spot.a }];
    const p = along(pts, T);
    const h = course(pts, T) ?? lay;
    return { ...p, h: turn(h, lay, ease((T - ship.eta + 16) / 16)), size: small, way: ship.eta - T > 6 ? 1 : 0 };
  }
  if (ship.state === 'anchor') return spot && { c: spot.c, a: spot.a, h: lay, size: small, way: 0 };

  if (ship.state === 'in') {
    const t = T - ship.moveIn;
    const from = origin ?? spot ?? pilot;
    const off = { c: berth.c - Math.max(16, beam * 1.1), a: berth.a };
    const pts = [
      { t: 0, ...from }, { t: IN.channelFrom, ...pilot }, { t: IN.channelTo - 8, c: mouth - 4, a: G.lane },
      { t: IN.channelTo + 5, c: mouth + G.basin * 0.34, a: lerp(G.lane, berth.a, 0.12) }, { t: IN.alongside + 6, ...off }, { t: IN.allFast - 9, ...berth }, { t: IN.allFast, ...berth },
    ].map(({ t: at, c, a }) => ({ t: at, c, a }));
    const p = along(pts, t);
    const v = course(pts, t) ?? 0;
    const h = t < 12 ? turn(origin?.h ?? lay, v, ease(t / 12)) : turn(v, up, ease((t - IN.channelTo) / 26));
    return { ...p, h: t > IN.alongside + 6 ? up : h, size: lerp(origin?.size ?? small, 1, ease(t / IN.channelTo)), side, way: t < IN.alongside ? Math.min(1, t / 14) * (1 - ease((t - 70) / 34)) : 0 };
  }
  if (ship.state === 'out') {
    const t = T - ship.moveOut;
    const off = { c: berth.c - Math.max(16, beam * 1.1), a: berth.a };
    const pts = [
      { t: 0, ...berth }, { t: 22, ...berth }, { t: OUT.clear, ...off }, { t: 54, c: mouth + G.basin * 0.3, a: lerp(G.lane, berth.a, 0.16) },
      { t: 64, c: mouth - 4, a: G.lane }, { t: OUT.channelTo + 5, ...pilot }, { t: OUT.done, c: sea - 80, a: G.lane },
    ];
    const p = along(pts, t);
    const seaward = up < 0 ? -Math.PI : Math.PI;
    const h = t < 62 ? lerp(up, seaward, ease((t - 28) / 32)) : course(pts, t) ?? Math.PI;
    return { ...p, h, size: lerp(1, small, ease((t - 64) / 50)), side, way: ease((t - 46) / 18) };
  }
  return berth && { ...berth, h: up, size: 1, side, way: 0 };
}
