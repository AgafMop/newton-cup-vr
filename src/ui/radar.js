// The speed radar board over the lane: release speed, speed at the pins, pins down. Read from ~4 m away.
import { BALLS } from '../game/model.js';

const n1 = v => `⁦${v.toFixed(1)}⁩`;
const n0 = v => `⁦${Math.round(v)}⁩`;
const VIEW = 4.3, PPM = 420;

export function createRadar(ui, parent, { x = -1.35, y = 2.5, z = -2.6 } = {}) {
  let rows = null, kind = null;
  const p = ui.panel({
    w: 1.9, h: 0.86, ppm: PPM, viewDist: VIEW, name: 'radar',
    draw(g, W, H) {
      ui.rr(g, 4, 4, W - 8, H - 8, 34); g.fillStyle = '#0a0f24'; g.fill();
      g.lineWidth = 8; g.strokeStyle = '#2ff3e0'; g.stroke();
      const min = ui.minPx(PPM, VIEW);
      const title = kind === 'lofted' ? 'הכדור עף באוויר! לא נחשב' : 'מכ״ם מהירות';
      g.fillStyle = kind === 'lofted' ? '#ffb43a' : '#9fe8e2';
      ui.fitText(g, title, { x: 30, y: 14, w: W - 60, h: H * 0.2, maxPx: 58, minPx: min, font: ui.FONT, weight: 700 });
      const lines = rows || ['זרקו כדור, והמהירות תופיע כאן'];
      lines.forEach((t, i) => {
        g.fillStyle = i === 2 ? '#ffb43a' : '#ffffff';
        ui.fitText(g, t, { x: 30, y: H * 0.25 + i * H * 0.245, w: W - 60, h: H * 0.23, maxPx: 72, minPx: min, font: ui.FONT, weight: 800 });
      });
    },
  });
  p.mesh.position.set(x, y, z);
  p.mesh.lookAt(0, 1.6, 1.0);         // hung up-left of the lane, turned toward the player
  p.mesh.material.transparent = false; p.mesh.material.alphaTest = 0.5;
  parent.add(p.mesh);

  const api = {
    text: '',
    show({ release, atPins, pinsDown, kind: k, ballId }) {
      kind = k;
      const ball = BALLS.find(b => b.id === ballId);
      rows = [
        release != null ? `ביציאה: ${n1(release)} מ׳/ש׳ (${n0(release * 3.6)} קמ״ש)` : 'ביציאה: —',
        atPins != null ? `ליד הפינים: ${n1(atPins)} מ׳/ש׳ (${n0(atPins * 3.6)} קמ״ש)` : 'ליד הפינים: הכדור לא הגיע',
        `פינים שנפלו: ${n0(pinsDown.length)}${ball ? ` · ${ball.label} ⁦${ball.mass}⁩ ק״ג` : ''}`,
      ];
      api.text = rows.join(' | ').replace(/[⁦⁩]/g, '');
      p.redraw();
    },
    clear() { rows = null; kind = null; api.text = ''; p.redraw(); },
    mesh: p.mesh,
  };
  return api;
}
