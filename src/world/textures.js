// Procedural canvas textures for the hall (no downloads): maple lane boards, blacklight carpet, marbled balls,
// pins, a starry ceiling, neon signs. Seeded so every headset draws the same hall.
import * as THREE from 'three';

export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function tex(c, { repeat = [1, 1], srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = aniso;
  return t;
}

/**
 * Maple lane boards (39 across), v runs along the lane (v = 0 at the foul line end).
 * marks: draw the 7 target arrows and the guide dots (only on the lane, not the approach).
 */
export function laneWood({ length = 19.4, marks = true, seed = 7 } = {}) {
  const W = 512, H = 4096, r = rng(seed);
  const [c, g] = canvas(W, H);
  const boards = 39, bw = W / boards;
  for (let b = 0; b < boards; b++) {
    // each board is made of pieces of different lengths and slightly different tone
    let y = 0;
    while (y < H) {
      const len = 300 + r() * 900;
      const base = 196 + r() * 34, warm = 0.86 + r() * 0.06;
      g.fillStyle = `rgb(${base | 0},${(base * warm) | 0},${(base * warm * 0.78) | 0})`;
      g.fillRect(b * bw, y, bw, len);
      // grain
      for (let k = 0; k < 9; k++) {
        g.strokeStyle = `rgba(120,80,40,${0.04 + r() * 0.06})`;
        g.lineWidth = 0.6 + r();
        const x = b * bw + r() * bw;
        g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + r() * 3 - 1.5, y + len / 3, x + r() * 3 - 1.5, y + (2 * len) / 3, x + r() * 2 - 1, y + len); g.stroke();
      }
      g.fillStyle = 'rgba(60,35,15,0.35)'; g.fillRect(b * bw, y, bw, 1.5);         // end joint
      y += len;
    }
    g.fillStyle = 'rgba(70,40,20,0.28)'; g.fillRect(b * bw, 0, 1, H);                // seam between boards
  }
  if (marks) {
    const px = H / length;                         // pixels per metre along the lane
    const board = i => (i + 0.5) * bw;             // board centre, i = 0 … 38
    // target arrows at ~4.6 m, every 5th board, in a shallow V
    g.fillStyle = '#7a1f2a';
    for (let k = -3; k <= 3; k++) {
      const x = board(19 + k * 5), v = (4.3 + Math.abs(k) * 0.3) * px;
      g.beginPath(); g.moveTo(x, v); g.lineTo(x - bw * 0.9, v + 0.28 * px); g.lineTo(x + bw * 0.9, v + 0.28 * px); g.closePath(); g.fill();
    }
    // guide dots at 2.1 m
    g.fillStyle = '#3a2416';
    for (const i of [2, 4, 9, 14, 24, 29, 34, 36]) { g.beginPath(); g.arc(board(i), 2.1 * px, bw * 0.3, 0, Math.PI * 2); g.fill(); }
  }
  return tex(c);
}

/** Approach boards with the foul line along v = 0 and the stance dots. */
export function approachWood({ length = 4.6, seed = 11 } = {}) {
  const t = laneWood({ length, marks: false, seed });
  const c = t.image, g = c.getContext('2d'), H = c.height, px = H / length, bw = c.width / 39;
  g.fillStyle = '#121016'; g.fillRect(0, 0, c.width, 0.06 * px);          // the foul line
  g.fillStyle = '#3a2416';
  for (const d of [1.9, 3.6]) for (const i of [3, 7, 11, 15, 19, 23, 27, 31, 35]) { g.beginPath(); g.arc((i + 0.5) * bw, d * px, bw * 0.3, 0, Math.PI * 2); g.fill(); }
  t.needsUpdate = true;
  return t;
}

/** Lounge carpet: midnight blue with a woven grain, planets, comets and boomerangs in worn retro colours. */
export function carpet(seed = 3) {
  const S = 1024, r = rng(seed);
  const [c, g] = canvas(S, S);
  g.fillStyle = '#1d1a45'; g.fillRect(0, 0, S, S);
  const cols = ['#d8587f', '#3fb3a8', '#e6a04a', '#7d6bd0', '#efe0bd'];
  // everything is drawn nine times, so the pattern tiles without a seam
  const tiled = (x, y, a, fn) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { g.save(); g.translate(x + dx, y + dy); g.rotate(a); fn(); g.restore(); } };
  for (let gy = 0; gy < 5; gy++) for (let gx = 0; gx < 5; gx++) {
    const x = (gx + 0.2 + r() * 0.6) * S / 5, y = (gy + 0.2 + r() * 0.6) * S / 5, a = r() * 6.3, col = cols[(gx * 2 + gy * 3) % 5], kind = (gx + gy * 2) % 4;
    tiled(x, y, a, () => {
      g.fillStyle = g.strokeStyle = col; g.lineCap = 'round';
      if (kind === 0) { g.beginPath(); g.arc(0, 0, 26, 0, 7); g.fill(); g.lineWidth = 6; g.strokeStyle = '#efe0bd'; g.beginPath(); g.ellipse(0, 0, 52, 13, 0, 0, 7); g.stroke(); }
      else if (kind === 1) { g.lineWidth = 24; g.beginPath(); g.moveTo(-52, 26); g.quadraticCurveTo(0, -46, 52, 26); g.stroke(); }
      else if (kind === 2) { g.beginPath(); g.arc(0, 0, 13, 0, 7); g.fill(); g.lineWidth = 7; for (const k of [-12, 0, 12]) { g.beginPath(); g.moveTo(22, k); g.lineTo(76 - Math.abs(k), k); g.stroke(); } }
      else { for (let k = 0; k < 4; k++) { g.rotate(Math.PI / 4); g.lineWidth = 5; g.beginPath(); g.moveTo(-30, 0); g.lineTo(30, 0); g.stroke(); } }
    });
  }
  for (let i = 0; i < 26000; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,240,220,0.07)' : 'rgba(0,0,0,0.12)'; g.fillRect(r() * S, r() * S, 2, 4); }   // pile
  return tex(c);
}

const smooth = t => t * t * (3 - 2 * t);
/** Tileable (in x) value noise, 0..1. */
function noise2(seed) {
  const N = 64, r = rng(seed), v = Array.from({ length: N * N }, r);
  return (x, y, wrap) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = smooth(x - x0), fy = smooth(y - y0);
    const at = (i, j) => v[((((i % wrap) + wrap) % wrap) + (((j % N) + N) % N) * N) % (N * N)];
    return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  };
}

/** Poured-resin ball: two colours folded into each other with pearl veins, and three drilled holes. */
export function ballSkin(c1, c2, seed = 1) {
  const W = 768, H = 384, n = noise2(seed);
  const [c, g] = canvas(W, H);
  const A = new THREE.Color(c1).convertLinearToSRGB(), B = new THREE.Color(c2).convertLinearToSRGB(), img = g.createImageData(W, H), d = img.data;
  const fbm = (x, y, w) => n(x, y, w) * 0.55 + n(x * 2, y * 2 + 9, w * 2) * 0.3 + n(x * 4, y * 4 + 21, w * 4) * 0.15;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W * 6, v = y / H * 3;
    const q = fbm(u, v, 6), w = fbm(u + 0, v + q * 3.2 + 5, 6);
    const k = smooth(Math.min(1, Math.max(0, (w - 0.34) * 3.4))), vein = Math.pow(1 - Math.min(1, Math.abs(w - 0.52) * 22), 2) * 0.75, i = (y * W + x) * 4;
    for (let j = 0; j < 3; j++) { const ch = ['r', 'g', 'b'][j], base = A[ch] * (1 - k) + B[ch] * k; d[i + j] = 255 * Math.min(1, base + (1 - base) * vein); }
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  for (const [x, y, rad] of [[W * 0.5 - 23, H * 0.28, 13], [W * 0.5 + 23, H * 0.28, 13], [W * 0.5, H * 0.42, 16]]) {
    const grd = g.createRadialGradient(x, y + rad * 0.3, 0, x, y, rad * 1.25);
    grd.addColorStop(0, '#000'); grd.addColorStop(0.72, '#0b0b12'); grd.addColorStop(0.8, 'rgba(255,255,255,0.65)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.beginPath(); g.ellipse(x, y, rad * 1.25, rad * 1.4, 0, 0, Math.PI * 2); g.fill();
  }
  return tex(c, { aniso: 4 });
}

/** The painting over the pins: a desert dusk where a ball is a comet and pins are rockets. One numbered bay per lane. */
export function mural(lanes = 7) {
  const W = 4096, H = 544, r = rng(21);
  const [c, g] = canvas(W, H);
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#241046'); sky.addColorStop(0.42, '#7a2d6b'); sky.addColorStop(0.68, '#e2684f'); sky.addColorStop(0.84, '#ffb765');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 420; i++) { g.fillStyle = `rgba(255,240,220,${0.25 + r() * 0.7})`; g.beginPath(); g.arc(r() * W, Math.pow(r(), 1.6) * H * 0.55, 0.8 + r() * 1.8, 0, 7); g.fill(); }
  for (const [k, a] of [[310, 0.12], [245, 0.18], [185, 0.28], [128, 1]]) { g.fillStyle = `rgba(255,214,130,${a})`; g.beginPath(); g.arc(W / 2, H * 0.74, k, 0, 7); g.fill(); }
  const planet = (x, y, R, a, b, ring) => {
    const gr = g.createRadialGradient(x - R * 0.4, y - R * 0.4, R * 0.1, x, y, R); gr.addColorStop(0, a); gr.addColorStop(1, b);
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill();
    if (ring) { g.strokeStyle = ring; g.lineWidth = R * 0.14; g.beginPath(); g.ellipse(x, y, R * 1.8, R * 0.42, -0.35, 0.35, Math.PI * 2 - 2.6 + 2.35); g.stroke(); }
  };
  planet(W * 0.115, H * 0.25, 66, '#ffd9a0', '#c4532f', '#f8e2b0'); planet(W * 0.87, H * 0.24, 80, '#9ff3e4', '#1b6d7c', '#ffd59a'); planet(W * 0.665, H * 0.17, 28, '#fff', '#a894e8');
  const comet = (x, y, R, dir) => { const t = g.createLinearGradient(x, y, x - dir * 560, y - 90); t.addColorStop(0, 'rgba(255,240,205,0.95)'); t.addColorStop(1, 'rgba(255,170,90,0)'); g.fillStyle = t; g.beginPath(); g.moveTo(x, y - R); g.lineTo(x - dir * 560, y - 100); g.lineTo(x, y + R); g.fill(); planet(x, y, R, '#7f9dff', '#1a1f70'); g.fillStyle = '#090b26'; for (const [a, b] of [[-9, -12], [11, -14], [3, 6]]) { g.beginPath(); g.arc(x + a, y + b, 5, 0, 7); g.fill(); } };
  comet(W * 0.36, H * 0.33, 42, 1);
  const rocket = (x, y, a, s) => { g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s); const f = g.createLinearGradient(0, 60, 0, 190); f.addColorStop(0, '#fff3c0'); f.addColorStop(0.4, '#ff9a3a'); f.addColorStop(1, 'rgba(255,90,60,0)'); g.fillStyle = f; g.beginPath(); g.moveTo(-20, 60); g.quadraticCurveTo(0, 250, 20, 60); g.fill();
    g.fillStyle = '#fbf4e4'; g.beginPath(); g.moveTo(-22, 64); g.bezierCurveTo(-52, 10, -22, -26, -14, -52); g.bezierCurveTo(-24, -92, 24, -92, 14, -52); g.bezierCurveTo(22, -26, 52, 10, 22, 64); g.fill(); g.fillStyle = '#c8302e'; g.fillRect(-16, -48, 32, 7); g.fillRect(-18, -36, 36, 7); g.restore(); };
  rocket(W * 0.245, H * 0.36, 0.5, 0.95); rocket(W * 0.76, H * 0.36, -0.55, 1); rocket(W * 0.575, H * 0.24, 0.9, 0.55);
  // mesas, far to near
  for (const [col, y0, amp, sd] of [['#a34a63', 0.74, 0.17, 3], ['#6b2c58', 0.81, 0.17, 8], ['#33173f', 0.9, 0.11, 15]]) {
    const q = rng(sd); let x = -40, y = H * y0; g.fillStyle = col; g.beginPath(); g.moveTo(-50, H); g.lineTo(-50, y);
    while (x < W + 60) { const up = H * (y0 - q() * amp), w = 60 + q() * 230; g.lineTo(x += 14 + q() * 20, up); g.lineTo(x += w, up + q() * 8); g.lineTo(x += 16 + q() * 26, y); g.lineTo(x += 40 + q() * 170, y); }
    g.lineTo(W + 60, H); g.fill();
  }
  const per = W / lanes;                      // the bays run lane pitch by lane pitch (13.2 m wide wall, 1.8 m each)
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'ltr';
  for (let i = 0; i < lanes; i++) {
    const cx = W / 2 + (i - (lanes - 1) / 2) * (1.8 / 13.2) * W;
    g.fillStyle = '#f7ead0'; g.beginPath(); g.arc(cx, H * 0.845, 58, 0, 7); g.fill(); g.lineWidth = 7; g.strokeStyle = '#d8a04c'; g.stroke();
    g.fillStyle = '#4a1d4d'; g.font = '800 82px Heebo, sans-serif'; g.fillText(String(i + 1), cx, H * 0.853);
  }
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

/** Three framed posters, one per law (an atlas: thirds of the width). */
export function posters() {
  const w = 512, H = 708;
  const [c, g] = canvas(w * 3, H);
  const P = [['#e9b45c', '#7c2d3f', 'גוף מתמיד', 'בלי כוח, אין שינוי במהירות'], ['#4fb0a5', '#173a56', 'F = m·a', 'כוח שקול, מסה, תאוצה'], ['#e07a5a', '#3b1f58', 'פעולה ותגובה', 'שני גופים, שני כוחות שווים']];
  P.forEach(([a, b, title, sub], i) => {
    g.save(); g.translate(i * w, 0); g.beginPath(); g.rect(0, 0, w, H); g.clip();
    g.fillStyle = a; g.fillRect(0, 0, w, H);
    g.fillStyle = 'rgba(255,245,220,0.24)'; for (let k = 0; k < 12; k++) { g.save(); g.translate(w / 2, 300); g.rotate(k * Math.PI / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(-48, -760); g.lineTo(48, -760); g.fill(); g.restore(); }
    const ball = (x, y, R) => { const q = g.createRadialGradient(x - R * 0.35, y - R * 0.4, 4, x, y, R); q.addColorStop(0, '#fff'); q.addColorStop(0.16, b); q.addColorStop(1, '#0d0820'); g.fillStyle = q; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); };
    const pin = (x, y, s, rot = 0) => { g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s); g.fillStyle = '#fff8e8'; g.beginPath(); g.moveTo(-22, 64); g.bezierCurveTo(-52, 10, -22, -26, -14, -52); g.bezierCurveTo(-24, -92, 24, -92, 14, -52); g.bezierCurveTo(22, -26, 52, 10, 22, 64); g.fill(); g.fillStyle = '#c8302e'; g.fillRect(-16, -48, 32, 7); g.fillRect(-18, -36, 36, 7); g.restore(); };
    const arrow = (x0, x1, y) => { const s = Math.sign(x1 - x0); g.fillStyle = '#fff8e8'; g.fillRect(Math.min(x0, x1 - s * 34), y - 10, Math.abs(x1 - x0) - 34, 20); g.beginPath(); g.moveTo(x1, y); g.lineTo(x1 - s * 38, y - 28); g.lineTo(x1 - s * 38, y + 28); g.fill(); };
    if (i === 0) { g.strokeStyle = 'rgba(255,248,232,.85)'; g.lineWidth = 9; g.lineCap = 'round'; for (const k of [-56, 0, 56]) { g.beginPath(); g.moveTo(40, 300 + k); g.lineTo(150 - Math.abs(k) / 3, 300 + k); g.stroke(); } ball(290, 300, 112); }
    if (i === 1) { ball(160, 290, 92); arrow(270, 470, 290); }
    if (i === 2) { ball(170, 270, 88); pin(372, 262, 1.5, 0.22); arrow(240, 60, 420); arrow(272, 452, 420); }
    g.fillStyle = b; g.fillRect(0, 474, w, H - 474); g.fillStyle = '#fff4dc'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.direction = i === 1 ? 'ltr' : 'rtl'; g.font = '800 74px Heebo, sans-serif'; g.fillText(title, w / 2, 556, w - 50);
    g.direction = 'rtl'; g.font = '600 34px Heebo, sans-serif'; g.fillStyle = a; g.fillText(sub, w / 2, 638, w - 50);
    g.restore();
  });
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

/** The hanging screens over the lounge. */
export function scoreScreen() {
  const W = 768, H = 400;
  const [c, g] = canvas(W, H);
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#2a1250'); bg.addColorStop(1, '#a03a5e'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = '#ffb765'; g.beginPath(); g.arc(W / 2, H * 1.05, 190, 0, 7); g.fill();
  g.fillStyle = '#1c0d33'; g.beginPath(); g.moveTo(0, H); for (const [x, y] of [[0, 330], [90, 300], [190, 300], [215, 345], [520, 345], [550, 285], [700, 285], [768, 330], [768, 400]]) g.lineTo(x, y); g.fill();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
  g.fillStyle = '#fff4dc'; g.font = '800 96px Heebo, sans-serif'; g.fillText('גביע ניוטון', W / 2, 112);
  g.fillStyle = '#ffce86'; g.font = '600 42px Heebo, sans-serif'; g.fillText('זורקים · מודדים · מתחרים', W / 2, 200);
  const t = tex(c, { aniso: 4 }); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

/** Pin skin: white with two red neck stripes (v = height / 0.381). */
export function pinSkin() {
  const [c, g] = canvas(16, 512);
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#fbfaf6'); grad.addColorStop(1, '#f1eee6');
  g.fillStyle = grad; g.fillRect(0, 0, 16, 512);
  g.fillStyle = '#c8102e';
  // canvas y is flipped relative to v: y = (1 − v)·512
  for (const [v0, v1] of [[0.735, 0.765], [0.785, 0.815]]) g.fillRect(0, (1 - v1) * 512, 16, (v1 - v0) * 512);
  const t = tex(c, { aniso: 2 });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** A dark ceiling with a soft starfield (emissive). */
export function stars(seed = 5) {
  const S = 1024, r = rng(seed);
  const [c, g] = canvas(S, S);
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 700; i++) {
    const a = 0.25 + r() * 0.75;
    g.fillStyle = r() > 0.85 ? `rgba(255,180,240,${a})` : `rgba(200,230,255,${a})`;
    g.beginPath(); g.arc(r() * S, r() * S, 0.6 + r() * 1.6, 0, Math.PI * 2); g.fill();
  }
  return tex(c);
}

/** Soft round blob (for contact shadows and neon halos). */
export function softDot(inner = 'rgba(0,0,0,0.85)', outer = 'rgba(0,0,0,0)') {
  const [c, g] = canvas(128, 128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, inner); grad.addColorStop(1, outer);
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
