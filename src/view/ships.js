// Ships seen from above, drawn once and kept. Bow to the right, port side up.
export const PAINT = { container: '#1659B5', bulk: '#953307', general: '#18805C', tanker: '#7D2A78' };
const BOXES = ['#C8482E', '#2F6FB2', '#E3A21A', '#3C8C5A', '#D9D6CC', '#7C4A33', '#5B7F95', '#B53A5C'];
const cache = new Map();

const random = (seed) => { let s = (seed * 2654435761) >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

export function hull(g, L, B, inset = 0) {
  const x0 = -L / 2 + inset;
  const x1 = L / 2 - inset * 1.6;
  const b = B / 2 - inset;
  const shoulder = L * 0.27;
  g.beginPath();
  g.moveTo(x0 + B * 0.12, -b * 0.86);
  g.quadraticCurveTo(x0 + B * 0.5, -b, x0 + B * 1.1, -b);
  g.lineTo(shoulder, -b);
  g.quadraticCurveTo(L * 0.42, -b * 0.92, x1, 0);
  g.quadraticCurveTo(L * 0.42, b * 0.92, shoulder, b);
  g.lineTo(x0 + B * 1.1, b);
  g.quadraticCurveTo(x0 + B * 0.5, b, x0 + B * 0.12, b * 0.86);
  g.quadraticCurveTo(x0, 0, x0 + B * 0.12, -b * 0.86);
  g.closePath();
}

/** How full her deck looks: boxes come off, then others go on; bulk and oil only go one way. */
const deckLoad = (ship, done) => (ship.type === 'container' ? 1 - 0.72 * Math.sin(Math.PI * done) : ship.loads ? done : 1 - done);

function paint(g, ship, L, B, done) {
  const rnd = random(ship.id + 11);
  const colour = PAINT[ship.type];
  hull(g, L, B);
  g.fillStyle = colour;
  g.fill();
  hull(g, L, B, Math.max(0.8, B * 0.09));
  g.fillStyle = { container: '#5C6B70', bulk: '#B98568', general: '#7FA58F', tanker: '#A98BA6' }[ship.type];
  g.fill();
  const b = B * 0.8;
  const load = deckLoad(ship, done);
  const house = ship.type === 'container' && L > 60 ? -L * 0.2 : -L * 0.375;
  const houseLength = Math.max(3.2, L * 0.055);

  if (ship.type === 'container') {
    const bay = Math.max(3, L * 0.05);
    const rows = Math.max(3, Math.round(b / 2.3));
    const cell = b / rows;
    for (let x = -L * 0.44; x < L * 0.37; x += bay) {
      if (x + bay > house - 0.5 && x < house + houseLength + 1) continue;
      const k = x > L * 0.24 ? 1 - (x - L * 0.24) / (L * 0.28) : 1;
      for (let r = 0; r < rows; r++) {
        const y = -b / 2 + r * cell;
        const pick = rnd();
        const tone = BOXES[Math.floor(rnd() * BOXES.length)];
        if (Math.abs(y + cell / 2) > (b / 2) * k || pick > load) continue;
        g.fillStyle = tone;
        g.fillRect(x, y, bay - 0.7, cell - 0.35);
      }
    }
  } else if (ship.type === 'tanker') {
    g.strokeStyle = '#E9E3E7';
    g.lineWidth = Math.max(0.6, B * 0.05);
    for (const y of [-B * 0.07, 0, B * 0.07]) { g.beginPath(); g.moveTo(-L * 0.3, y); g.lineTo(L * 0.34, y); g.stroke(); }
    for (const x of [-L * 0.02, L * 0.02]) { g.beginPath(); g.moveTo(x, -b * 0.46); g.lineTo(x, b * 0.46); g.stroke(); }
    g.fillStyle = 'rgba(60,20,58,.45)';
    for (let x = -L * 0.27; x < L * 0.33; x += L * 0.1) for (const y of [-b * 0.3, b * 0.3]) { g.beginPath(); g.arc(x, y, Math.max(0.6, B * 0.05), 0, 7); g.fill(); }
  } else {
    const n = ship.type === 'bulk' ? Math.max(4, Math.round(L / 11)) : L > 34 ? 3 : 2;
    const from = -L * 0.3;
    const span = L * 0.66;
    for (let i = 0; i < n; i++) {
      const x = from + (i * span) / n;
      const w = (span / n) * 0.74;
      const k = i === n - 1 ? 0.5 : 0.62;
      const open = done > 0 && done < 1;
      g.fillStyle = open ? '#2E2A26' : ship.type === 'bulk' ? '#7B2C0A' : '#CFD8CF';
      g.fillRect(x, (-b * k) / 2, w, b * k);
      if (open && load > 0.04) {
        g.fillStyle = ship.type === 'bulk' ? ['#C9A45C', '#6E6A66', '#A6522F'][ship.id % 3] : '#B9A582';
        g.fillRect(x + 0.5, (-b * k * load) / 2, w - 1, b * k * load);
      }
    }
    if (ship.type === 'general') {
      g.strokeStyle = '#F0EDE2';
      g.lineWidth = 0.9;
      for (let i = 1; i < n; i++) { const x = from + (i * span) / n - span / n * 0.13; g.beginPath(); g.moveTo(x, -b * 0.36); g.lineTo(x + L * 0.11, -b * 0.3); g.stroke(); }
    }
  }
  // Bridge with its wings out to the ship's side, and the funnel abaft it.
  g.fillStyle = '#F4F5F1';
  g.fillRect(house, -B * 0.36, houseLength, B * 0.72);
  g.fillRect(house + houseLength * 0.62, -B * 0.5, Math.max(1, houseLength * 0.26), B);
  g.fillStyle = 'rgba(19,37,43,.35)';
  g.fillRect(house + houseLength * 0.88, -B * 0.34, 0.7, B * 0.68);
  g.fillStyle = colour;
  g.fillRect(house - houseLength * 0.2, -B * 0.1, houseLength * 0.5, B * 0.2);
}

/** A picture of the ship at this size and stage of her work. */
export function sprite(ship, L, B, done, dpr) {
  const stepped = Math.round(done * 14) / 14;
  const key = `${ship.id}|${ship.name}|${Math.round(L * 2)}|${stepped}|${dpr}`;
  let c = cache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = Math.ceil((L + 6) * dpr);
    c.height = Math.ceil((B + 6) * dpr);
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    g.translate((L + 6) / 2, (B + 6) / 2);
    paint(g, ship, L, B, stepped);
    if (cache.size > 260) cache.clear();
    cache.set(key, c);
  }
  return c;
}
export const forgetSprites = () => cache.clear();
