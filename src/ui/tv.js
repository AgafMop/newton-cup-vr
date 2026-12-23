// The one screen of the hall: a TV hanging over the lane, like in any bowling alley. The top always says what to do now;
// the picture under it changes with the game: score frames, the throw (pins + speeds), a lab table, or a countdown.
// It is also ctx.radar: the throw controller and the labs send their readings here.
import * as THREE from 'three';
import { BALLS } from '../game/model.js';

export const TV_POS = new THREE.Vector3(0, 2.86, -3.6);
const W_M = 2.9, H_M = 1.3, PPM = 560, VIEW = 4.75;
const INK = '#ffffff', SOFT = '#d5cdee', TEAL = '#72fbe7', AMBER = '#ffbd59', PINK = '#ff7fc0', DIM = '#8d84ad';
const RESULT_MS = 6500, READING_MS = 3600;

const n1 = v => `⁦${v.toFixed(1)}⁩`;
const n0 = v => `⁦${Math.round(v)}⁩`;

/** The throws of one player as score frames: two in the warm-up, two in the tournament (null = not thrown yet). */
export function framesOf(state, id) {
  const pick = (stage, n) => {
    const got = (state[stage]?.throws || []).filter(t => t.by === id).map(t => t.pins);
    return Array.from({ length: n }, (_, i) => got[i] ?? null);
  };
  return [...pick('warmup', 2), ...pick('tournament', 2)];
}
export const frameMark = pins => (pins === null ? '' : pins >= 10 ? 'X' : pins === 0 ? '–' : String(pins));

export function createTv(ui, engine) {
  let state = null, me = null, card = null, strip = null;             // what the game says
  let note = null, table = null, flash = null, verdict = '';          // what the stages put on top
  let thrown = null, gates = {}, reading = null, readingUntil = 0, throwUntil = 0;
  const min = ui.minPx(PPM, VIEW);

  // ---- drawing helpers ----
  const text = (g, t, x, y, w, h, color, { max = min + 14, align = 'right', weight = 800 } = {}) => {
    g.fillStyle = color;
    return ui.fitText(g, t, { x, y, w, h, maxPx: Math.max(min, max), minPx: min, font: ui.FONT, weight, align, lineH: 1.1 });
  };
  const widthOf = (g, t, weight) => { g.font = `${weight} ${min}px ${ui.FONT}`; return g.measureText(t).width; };
  const clip = (g, t, w) => { if (widthOf(g, t, 700) <= w) return t; let s = t; while (s.length > 1 && widthOf(g, `${s}…`, 700) > w) s = s.slice(0, -1); return `${s.trim()}…`; };

  const panel = ui.panel({ w: W_M, h: H_M, ppm: PPM, viewDist: VIEW, name: 'tv', draw });
  const mesh = panel.mesh;
  mesh.material.transparent = false;
  mesh.position.copy(TV_POS); mesh.lookAt(0, 1.6, 1.0);
  housing(mesh);
  engine.scene.add(mesh);

  function draw(g, W, H) {
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#2b1a4a'); bg.addColorStop(1, '#0d0a20');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    if (flash) { text(g, flash, 40, 30, W - 80, H - 60, AMBER, { max: 430, align: 'center' }); return; }
    const top = header(g, W);
    const box = { x: 34, y: top + 12, w: W - 68, h: H - top - 26 };
    if (thrown) drawThrow(g, box);
    else if (reading) drawLines(g, box, reading);
    else if (table) drawTable(g, box, table);
    else if (state) drawScores(g, box);
    else drawThrow(g, box);
  }

  function header(g, W) {
    const what = note?.lines[0] ?? card?.what ?? 'גביע ניוטון', how = note ? note.lines[1] : card?.how;
    const w = W - 68, line = min * 1.1 + 6;
    const l1 = Math.min(2, widthOf(g, what, 800) > w ? 2 : 1);
    const l2 = !how || how === '—' ? 0 : widthOf(g, how, 700) > w ? 2 : 1;
    const h = 14 + (l1 + l2) * line + 8;
    g.fillStyle = 'rgba(114,251,231,0.10)'; g.fillRect(0, 0, W, h);
    g.fillStyle = TEAL; g.fillRect(0, h, W, 5);
    text(g, what, 34, 8, w, l1 * line, INK);
    if (l2) text(g, how, 34, 8 + l1 * line, w, l2 * line, TEAL, { weight: 700, max: min + 4 });
    return h + 5;
  }

  // ---- the score sheet: a row per player, a frame per throw ----
  function drawScores(g, b) {
    const cur = state[state.stage], turn = cur?.turn ?? null;
    const rows = [...state.players].filter(p => p.connected || !p.bot).sort((a, c) => c.score - a.score).slice(0, 5);
    const foot = strip || note?.lines[2] || (rows.length <= 3 && !note ? card?.why : null);
    const footH = foot ? min * 1.1 + 16 : 0;
    const rh = Math.min(104, (b.h - footH) / (rows.length + 1)), total = 210, fw = 150, frames = 4;
    const nameX = b.x + total + frames * fw, nameW = b.w - total - frames * fw;
    text(g, `מסלול ⁦${state.lane}⁩`, nameX, b.y, nameW - 14, rh, DIM, { max: min, weight: 700 });
    for (let k = 0; k < frames; k++) text(g, `⁦${k + 1}⁩`, nameX - (k + 1) * fw, b.y, fw, rh, DIM, { max: min, align: 'center', weight: 700 });
    text(g, 'נקודות', b.x, b.y, total, rh, DIM, { max: min, align: 'center', weight: 700 });
    rows.forEach((p, i) => {
      const y = b.y + (i + 1) * rh, up = p.id === turn, marks = framesOf(state, p.id), next = marks.indexOf(null);
      g.fillStyle = up ? '#5a3a63' : i % 2 ? '#1c1435' : '#251a42'; g.fillRect(b.x, y + 2, b.w, rh - 4);
      g.fillStyle = p.color; g.fillRect(b.x + b.w - 12, y + 2, 12, rh - 4);
      text(g, clip(g, p.name, nameW - 60), nameX + 16, y, nameW - 46, rh, p.id === me ? AMBER : p.connected ? INK : DIM, { weight: 700 });
      marks.forEach((m, k) => {
        const x = nameX - (k + 1) * fw;
        g.lineWidth = 4; g.strokeStyle = up && k === next ? TEAL : '#4b3f70'; g.strokeRect(x + 6, y + 8, fw - 12, rh - 16);
        if (m !== null) text(g, `⁦${frameMark(m)}⁩`, x, y, fw, rh, m >= 10 ? AMBER : INK, { align: 'center' });
      });
      text(g, `⁦${p.score}⁩`, b.x, y, total, rh, TEAL, { align: 'center' });
    });
    if (foot) text(g, foot, b.x, b.y + b.h - footH + 6, b.w, footH, strip ? AMBER : SOFT, { max: min + 2, weight: 600, align: 'center' });
  }

  // ---- a throw: the pin deck as the player sees it, the result, the two speeds ----
  function drawThrow(g, b) {
    const foul = thrown?.kind === 'lofted', done = !!thrown?.done, fallen = thrown?.pins ?? [];
    const deckW = 420, cx = b.x + deckW / 2, gap = 92, y0 = b.y + b.h - 62;
    let id = 1;
    for (let r = 0; r < 4; r++) for (let i = 0; i <= r; i++) {
      const down = fallen.includes(id++);
      g.beginPath(); g.arc(cx + (i - r / 2) * gap, y0 - r * 84, 31, 0, 2 * Math.PI);
      if (down) { g.lineWidth = 7; g.strokeStyle = '#6f6594'; g.stroke(); } else { g.fillStyle = '#fff4df'; g.fill(); }
    }
    const x = b.x + deckW + 30, w = b.w - deckW - 30, ball = BALLS.find(k => k.id === thrown?.ballId);
    const title = foul ? 'זריקה גבוהה מדי. לא נספרה' : !thrown ? 'עשרה פינים מחכים' : !done ? 'הכדור בדרך' : fallen.length === 10 ? 'סטרייק!' : `נפלו ${n0(fallen.length)} מתוך ⁦10⁩`;
    const rows = verdict ? 4 : 3, rh = b.h / rows;
    text(g, title, x, b.y, w, rh, AMBER, { max: 118 });
    const speed = (label, v, none) => (v != null ? `${label}: ${n1(v)} מ׳/ש׳ (${n0(v * 3.6)} קמ״ש)` : `${label}: ${none}`);
    text(g, thrown ? speed(ball ? `ביציאה, ${n0(ball.mass)} ק״ג` : 'ביציאה', gates.release, '—') : 'המהירות תופיע כאן', x, b.y + rh, w, rh, INK, { weight: 700 });
    text(g, thrown ? speed('ליד הפינים', gates.atPins, done ? 'לא הגיע' : '—') : 'ביציאה וליד הפינים', x, b.y + 2 * rh, w, rh, INK, { weight: 700 });
    if (verdict) text(g, verdict, x, b.y + 3 * rh, w, rh, TEAL, { weight: 700 });
  }

  function drawLines(g, b, lines) {
    const rh = b.h / lines.length;
    lines.forEach((t, i) => text(g, t, b.x, b.y + i * rh, b.w, rh, [TEAL, INK, AMBER][i % 3], { max: 128, align: 'center' }));
  }

  /** t = { cols: [relative widths], head: [...], rows: [[cell]] }; a cell is a string or { t, color, strike }. */
  function drawTable(g, b, t) {
    const sum = t.cols.reduce((a, c) => a + c, 0), rh = Math.min(110, b.h / (t.rows.length + (t.head ? 1 : 0)));
    const line = (cells, y, color, weight) => {
      let x = b.x + b.w;
      cells.forEach((c, i) => {
        const w = t.cols[i] / sum * b.w; x -= w;
        const o = typeof c === 'string' ? { t: c } : c || { t: '' };
        if (!o.t) return;
        text(g, o.t, x, y, w, rh, o.color || color, { align: 'center', weight, max: min + 8 });
        if (o.strike) { g.strokeStyle = PINK; g.lineWidth = 7; g.beginPath(); g.moveTo(x + 14, y + rh / 2); g.lineTo(x + w - 14, y + rh / 2); g.stroke(); }
      });
    };
    let y = b.y;
    if (t.head) { line(t.head, y, TEAL, 700); y += rh; }
    t.rows.forEach((r, i) => { g.fillStyle = i % 2 ? '#1c1435' : '#251a42'; g.fillRect(b.x, y + 2, b.w, rh - 4); line(r, y, INK, 700); y += rh; });
  }

  // a throw or a reading takes the screen for a few seconds, then the scores or the table come back
  engine.onFrame(() => {
    const now = performance.now();
    if (thrown?.done && state && now > throwUntil) { thrown = null; verdict = ''; panel.redraw(); }
    if (reading && table && now > readingUntil) { reading = null; panel.redraw(); }
  });

  // one owner at a time: a stage that closes late never wipes what the next one has put up
  const own = (set, get) => value => { set(value); panel.redraw(); return { dispose() { if (get() === value) { set(null); panel.redraw(); } } }; };

  const putNote = own(v => { note = v; }, () => note);

  const api = {
    mesh, text: '', panel,
    /** The game: the state, who I am, and the task card. */
    game(st, id, c) {
      const cur = st[st.stage];
      if (thrown?.done && st.stage !== state?.stage) { thrown = null; verdict = ''; }
      if (thrown?.done && cur?.phase === 'bet') throwUntil = Math.min(throwUntil, performance.now() + 1500);
      state = st; me = id; card = c; panel.redraw();
    },
    /** Up to three lines: they replace the task at the top while they are up. */
    note: lines => putNote({ lines }),
    table: own(v => { table = v; }, () => table),
    strip: own(v => { strip = v; }, () => strip),
    flash(t) { flash = t || null; panel.redraw(); },
    /** One line about the aim and the push, shown with the result. */
    verdict(t) { verdict = t || ''; },

    // ---- what ctx.radar always offered ----
    show({ release, atPins, pinsDown, kind, ballId }) {
      gates = { release, atPins };
      thrown = { pins: pinsDown, kind, ballId, done: true }; reading = null;
      throwUntil = performance.now() + RESULT_MS;
      const ball = BALLS.find(b => b.id === ballId);
      api.text = [
        release != null ? `ביציאה: ${n1(release)} מ׳/ש׳ (${n0(release * 3.6)} קמ״ש)` : 'ביציאה: —',
        atPins != null ? `ליד הפינים: ${n1(atPins)} מ׳/ש׳ (${n0(atPins * 3.6)} קמ״ש)` : 'ליד הפינים: הכדור לא הגיע',
        `פינים שנפלו: ${n0(pinsDown.length)}${ball ? ` · ${ball.label} ⁦${ball.mass}⁩ ק״ג` : ''}`,
      ].join(' | ').replace(/[⁦⁩]/g, '');
      panel.redraw();
    },
    /** The ball left the hand: pins up, speeds as the gates read them. */
    rolling(ballId) { gates = {}; thrown = { pins: [], ballId, done: false }; reading = null; panel.redraw(); },
    measure(next) {
      if (next.release === gates.release && next.atPins === gates.atPins) return;
      gates = { ...next }; panel.redraw();
    },
    lab(lines) { reading = lines; readingUntil = performance.now() + READING_MS; panel.redraw(); },
    clear() { thrown = null; reading = null; gates = {}; verdict = ''; api.text = ''; panel.redraw(); },
  };
  return api;
}

/** A real set: a thick dark body, a brushed frame, two ceiling rods, a standby light. */
function housing(screen) {
  const dark = new THREE.MeshStandardMaterial({ color: 0x17131f, roughness: 0.42, metalness: 0.3 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xd8a04c, roughness: 0.28, metalness: 1 });
  const add = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); screen.add(b); return b; };
  const t = 0.045;
  add(W_M + 2 * t, H_M + 2 * t, 0.09, 0, 0, -0.052, dark);
  for (const s of [-1, 1]) {
    add(W_M + 2 * t, t, 0.03, 0, s * (H_M + t) / 2, 0.004, dark); add(t, H_M, 0.03, s * (W_M + t) / 2, 0, 0.004, dark);
    add(0.03, 0.75, 0.03, s * 0.8, H_M / 2 + 0.38, -0.06, dark);
  }
  add(W_M + 2 * t, 0.012, 0.034, 0, -(H_M / 2 + t + 0.004), 0, trim);
  const led = add(0.02, 0.006, 0.004, W_M / 2 - 0.05, -(H_M + t) / 2, 0.021, new THREE.MeshBasicMaterial({ color: 0x72fbe7 }));
  led.name = 'standby';
}
