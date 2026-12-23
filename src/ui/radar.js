// Speed gates and pin deck, seen from the approach.
import { BALLS } from '../game/model.js';

const n1 = v => `⁦${v.toFixed(1)}⁩`;
const n0 = v => `⁦${Math.round(v)}⁩`;
const VIEW = 6.6, PPM = 300;

export function createRadar(ui, parent, { x = 0, y = 2.86, z = -5.5 } = {}) {
  let rows = null, kind = null, fallen = [], gates = {}, experiment = null, ball;
  const p = ui.panel({
    w: 2.9, h: 1.32, ppm: PPM, viewDist: VIEW, name: 'radar',
    draw(g, W, H) {
      ui.rr(g, 4, 4, W - 8, H - 8, 34); g.fillStyle = '#19122f'; g.fill();
      g.lineWidth = 8; g.strokeStyle = '#84749b'; g.stroke();
      const min = ui.minPx(PPM, VIEW);
      const line = (text, x, y, w, h, color, size) => {
        g.fillStyle = color;
        ui.fitText(g, text, { x, y, w, h, maxPx: size, minPx: min, font: ui.FONT, weight: 800 });
      };
      if (experiment) {
        experiment.forEach((t, i) => line(t, 24, 16 + i * 120, W - 48, 113, ['#72fbe7', '#fff4df', '#ffbd59'][i], 76));
        return;
      }
      const foul = kind === 'lofted';
      const title = foul ? 'זריקה גבוהה מדי' : ball ? `מכ״ם מהירות · ⁦${ball.mass}⁩ ק״ג` : 'מכ״ם מהירות';
      line(title, 16, 12, W - 32, 82, foul ? '#ffbd59' : '#72fbe7', 65);
      if (!rows && gates.release == null) {
        line('המהירות תופיע כאן', 28, 104, W - 56, 92, '#fff4df', 67);
        line('ביציאה וליד הפינים', 28, 194, W - 56, 80, '#ded6f2', 56);
      } else {
        for (let i = 0; i < 2; i++) {
          const speed = i ? gates.atPins : gates.release;
          const label = i ? 'ליד הפינים' : 'ביציאה';
          const value = speed != null ? `${n1(speed)} מ׳/ש׳ (${n0(speed * 3.6)} קמ״ש)` : rows && i ? 'לא הגיע' : '—';
          line(`${label}  ${value}`, 22, 99 + i * 85, W - 44, 81, '#fff4df', 62);
        }
      }
      // Same order as the physical pins, seen from the approach.
      let id = 1;
      for (let r = 0; r < 4; r++) for (let i = 0; i <= r; i++) {
        const down = fallen.includes(id++);
        g.fillStyle = down ? '#ffbd59' : '#72fbe7';
        g.beginPath(); g.arc(117 + (i - r / 2) * 35, 365 - r * 27, 12, 0, 2 * Math.PI);
        if (down) { g.lineWidth = 4; g.strokeStyle = '#ffbd59'; g.stroke(); } else g.fill();
      }
      const result = foul ? 'הזריקה לא נספרה' : fallen.length === 10 ? 'סטרייק!' : `נפלו ⁦${fallen.length}⁩ מתוך ⁦10⁩`;
      line(rows ? result : 'עשרה פינים', 215, 276, W - 245, 102, '#ffbd59', 78);
    },
  });
  p.mesh.position.set(x, y, z);
  p.mesh.lookAt(0, 1.6, 1.0);
  p.mesh.material.transparent = false; p.mesh.material.alphaTest = 0.5;
  parent.add(p.mesh);

  const api = {
    text: '',
    show({ release, atPins, pinsDown, kind: k, ballId }) {
      kind = k;
      fallen = pinsDown;
      gates = { release, atPins };
      ball = BALLS.find(b => b.id === ballId);
      rows = [
        release != null ? `ביציאה: ${n1(release)} מ׳/ש׳ (${n0(release * 3.6)} קמ״ש)` : 'ביציאה: —',
        atPins != null ? `ליד הפינים: ${n1(atPins)} מ׳/ש׳ (${n0(atPins * 3.6)} קמ״ש)` : 'ליד הפינים: הכדור לא הגיע',
        `פינים שנפלו: ${n0(pinsDown.length)}${ball ? ` · ${ball.label} ⁦${ball.mass}⁩ ק״ג` : ''}`,
      ];
      api.text = rows.join(' | ').replace(/[⁦⁩]/g, '');
      p.redraw();
    },
    measure(next) {
      if (next.release === gates.release && next.atPins === gates.atPins) return;
      gates = next;
      p.redraw();
    },
    lab(lines) { experiment = lines; p.redraw(); },
    clear() { rows = null; kind = null; experiment = ball = null; gates = { release: null, atPins: null }; fallen = []; api.text = ''; p.redraw(); },
    mesh: p.mesh,
  };
  return api;
}
