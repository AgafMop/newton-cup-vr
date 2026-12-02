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

/** Blacklight carpet: deep navy with neon planets, comets and squiggles (original pattern). */
export function carpet(seed = 3) {
  const S = 1024, r = rng(seed);
  const [c, g] = canvas(S, S);
  g.fillStyle = '#100c2a'; g.fillRect(0, 0, S, S);
  const neon = ['#ff3fa4', '#2ff3e0', '#ffb43a', '#8a5cff'];
  for (let i = 0; i < 26; i++) {           // planets with a ring
    const x = r() * S, y = r() * S, rad = 10 + r() * 26, col = neon[i % 4];
    g.strokeStyle = col; g.lineWidth = 4; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.stroke();
    if (r() > 0.5) { g.beginPath(); g.ellipse(x, y, rad * 1.7, rad * 0.45, r() * 3, 0, Math.PI * 2); g.stroke(); }
  }
  for (let i = 0; i < 40; i++) {           // squiggles
    g.strokeStyle = neon[(i + 1) % 4]; g.lineWidth = 3; g.beginPath();
    let x = r() * S, y = r() * S; g.moveTo(x, y);
    for (let k = 0; k < 4; k++) { x += 14 + r() * 10; y += (k % 2 ? -1 : 1) * (8 + r() * 8); g.lineTo(x, y); }
    g.stroke();
  }
  for (let i = 0; i < 160; i++) {          // star dots
    g.fillStyle = neon[i % 4]; g.globalAlpha = 0.7; g.beginPath(); g.arc(r() * S, r() * S, 1.5 + r() * 2, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
  return tex(c, { repeat: [4, 4] });
}

/** Marbled ball skin with three finger holes. */
export function ballSkin(c1, c2, seed = 1) {
  const W = 1024, H = 512, r = rng(seed);
  const [c, g] = canvas(W, H);
  g.fillStyle = c1; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 60; i++) {           // swirls
    g.strokeStyle = i % 3 ? c2 : 'rgba(255,255,255,0.55)';
    g.globalAlpha = 0.18 + r() * 0.35; g.lineWidth = 6 + r() * 30;
    g.beginPath();
    let x = r() * W, y = r() * H; g.moveTo(x, y);
    for (let k = 0; k < 5; k++) { const nx = x + (r() - 0.5) * 380, ny = y + (r() - 0.5) * 200; g.quadraticCurveTo(x + (r() - 0.5) * 300, y + (r() - 0.5) * 200, nx, ny); x = nx; y = ny; }
    g.stroke();
  }
  g.globalAlpha = 1;
  // finger holes (u wraps around; holes near the top of the "front")
  g.fillStyle = '#07070c';
  for (const [x, y, rad] of [[W * 0.5 - 30, H * 0.28, 17], [W * 0.5 + 30, H * 0.28, 17], [W * 0.5, H * 0.42, 21]]) {
    g.beginPath(); g.ellipse(x, y, rad, rad * 1.15, 0, 0, Math.PI * 2); g.fill();
  }
  return tex(c, { aniso: 4 });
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
  return tex(c, { repeat: [3, 6] });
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

/** A neon text sign on black (used as an emissive map). */
export function neonSign(text, { w = 2048, h = 512, color = '#ff3fa4', glow = '#ff9ad2', font = 'Heebo' } = {}) {
  const [c, g] = canvas(w, h);
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `800 ${Math.round(h * 0.56)}px ${font}, sans-serif`;
  g.shadowColor = glow; g.shadowBlur = h * 0.12;
  for (let i = 0; i < 3; i++) { g.fillStyle = color; g.fillText(text, w / 2, h * 0.53); }
  g.shadowBlur = 0; g.fillStyle = '#fff6fb'; g.globalAlpha = 0.85; g.fillText(text, w / 2, h * 0.53);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
