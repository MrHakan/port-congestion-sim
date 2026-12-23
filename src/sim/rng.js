// Seeded random numbers. Each subject (arrivals, ships, weather) draws from its own stream, so a
// decision about one never changes what the others bring. That is what makes comparisons fair.

export function hash(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Advance the named stream and return a number in [0, 1). */
export function draw(streams, key) {
  const a = (streams[key] = (streams[key] + 0x6d2b79f5) | 0);
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const between = (streams, key, lo, hi) => lo + (hi - lo) * draw(streams, key);

export function normal(streams, key) {
  const u = 1 - draw(streams, key);
  const v = draw(streams, key);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Gamma variate with mean 1 and the given coefficient of variation (Marsaglia and Tsang). */
export function gammaUnit(streams, key, cv) {
  if (cv < 0.05) return 1;
  const k = 1 / (cv * cv);
  const boost = k < 1 ? Math.pow(1 - draw(streams, key), 1 / k) : 1;
  const d = (k < 1 ? k + 1 : k) - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = normal(streams, key);
    const v = Math.pow(1 + c * x, 3);
    if (v <= 0) continue;
    const u = 1 - draw(streams, key);
    if (Math.log(u) < 0.5 * x * x + d - d * v + d * Math.log(v)) return (d * v * boost) / k;
  }
}
