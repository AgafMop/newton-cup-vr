// Always on: the task card (what / how / why), the lane scoreboard, points toasts, and the teacher's
// "eyes on me" curtain. Fixed spots in the hall, readable from the line.
import * as THREE from 'three';
import { taskCard, STAGE_NAMES } from '../game/taskCards.js';

const LOOK = new THREE.Vector3(0, 1.6, 1.15);

export function createHud(ctx, session) {
  const { ui, engine } = ctx;
  let state = session.state;

  const mode = () => ctx.input.usingHands ? 'hands' : engine.isXR() ? 'controllers' : 'desktop';
  let controls = mode();
  function screen(g, W, H, accent) {
    ui.rr(g, 4, 4, W - 8, H - 8, 32);
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#302047'); bg.addColorStop(1, '#100c22');
    g.fillStyle = bg; g.fill();
    g.lineWidth = 6; g.strokeStyle = '#736083'; g.stroke();
    g.fillStyle = accent;
    for (let i = 0; i < 3; i++) {
      const x = 34 + i * 25;
      g.beginPath(); g.moveTo(x, 24); g.lineTo(x + 16, 24); g.lineTo(x + 7, 47); g.lineTo(x - 9, 47); g.fill();
    }
  }
  const TV = 2.6, TP = 640;
  const task = ui.panel({
    w: 1.3, h: 0.64, ppm: TP, viewDist: TV, name: 'taskCard',
    draw(g, W, H) {
      const c = taskCard(state, session.me);
      if (state.stage === 'lobby' && controls === 'hands') {
        c.how = 'הצביעו על ״מוכנים״ וצבטו';
        c.why = 'הצמידו אגודל ואצבע לבחירה.';
      }
      if (['warmup', 'tournament'].includes(state.stage) && state[state.stage]?.turn === session.me && state[state.stage].phase === 'bet') {
        c.how = {
          hands: 'צבטו כדור מימין, דחפו קדימה ושחררו',
          controllers: 'אחזו והניפו, או בחרו בהדק',
          desktop: 'בחרו כדור, החזיקו רווח ושחררו',
        }[controls];
      }
      screen(g, W, H, '#ffbd59');
      const min = ui.minPx(TP, TV);
      const x = W * 0.04, w = W * 0.92;
      g.fillStyle = '#ffbd59'; ui.fitText(g, STAGE_NAMES[state.stage] || '', { x: x + 94, y: H * 0.03, w: w - 94, h: H * 0.14, maxPx: 46, minPx: min, font: ui.FONT, weight: 700, align: 'right' });
      g.fillStyle = '#ffffff'; ui.fitText(g, c.what, { x, y: H * 0.17, w, h: H * 0.26, maxPx: 62, minPx: min, font: ui.FONT, weight: 800, align: 'right' });
      g.fillStyle = '#72fbe7'; ui.fitText(g, c.how, { x, y: H * 0.42, w, h: H * 0.29, maxPx: 49, minPx: min, font: ui.FONT, weight: 700, align: 'right' });
      g.fillStyle = '#ded6f2'; ui.fitText(g, c.why, { x, y: H * 0.71, w, h: H * 0.25, maxPx: 43, minPx: min, font: ui.FONT, weight: 500, align: 'right' });
    },
  });
  task.mesh.position.set(-1.38, 2.18, -1.12); task.mesh.lookAt(LOOK);
  engine.onFrame(() => {
    if (mode() !== controls) { controls = mode(); task.redraw(); }
  });
  task.mesh.material.transparent = false; task.mesh.material.alphaTest = 0.5;
  engine.scene.add(task.mesh);

  const SV = 2.8, SP = 640;
  const score = ui.panel({
    w: 1.23, h: 0.71, ppm: SP, viewDist: SV, name: 'scoreboard',
    draw(g, W, H) {
      screen(g, W, H, '#72fbe7');
      const min = ui.minPx(SP, SV);
      g.fillStyle = '#72fbe7'; ui.fitText(g, `מסלול ⁦${state.lane}⁩ · ניקוד`, { x: 116, y: 10, w: W - 152, h: H * 0.16, maxPx: 50, minPx: min, font: ui.FONT, weight: 800, align: 'right' });
      const st = state[state.stage];
      const turn = st?.turn ?? null;
      const rows = [...state.players].filter(p => p.connected || !p.bot).sort((a, b) => b.score - a.score).slice(0, 5);
      rows.forEach((p, i) => {
        const y = H * 0.21 + i * H * 0.15;
        ui.rr(g, 22, y - 3, W - 44, H * 0.14, 14);
        g.fillStyle = p.id === turn ? '#503957' : '#312747'; g.fill();
        g.fillStyle = p.color; g.beginPath(); g.arc(W - 54, y + H * 0.06, 15, 0, Math.PI * 2); g.fill();
        g.fillStyle = p.id === session.me ? '#ffb43a' : p.connected ? '#ffffff' : '#6d6690';
        const mark = p.id === turn ? '◀ ' : '';
        ui.fitText(g, p.name, { x: W * 0.28, y, w: W * 0.72 - 90, h: H * 0.12, maxPx: 46, minPx: min, font: ui.FONT, weight: 700, align: 'right' });
        g.direction = 'ltr'; g.textAlign = 'left';
        ui.fitText(g, `${mark}${p.score}`, { x: 40, y, w: W * 0.22, h: H * 0.12, maxPx: 46, minPx: min, font: ui.FONT, weight: 800, align: 'left' });
        g.direction = 'rtl';
      });
    },
  });
  score.mesh.position.set(1.45, 2.22, -1.3); score.mesh.lookAt(LOOK);
  score.mesh.material.transparent = false; score.mesh.material.alphaTest = 0.5;
  engine.scene.add(score.mesh);

  // the teacher's curtain: in front of the eyes, everything else dimmed
  const curtain = ui.panel({
    w: 1.6, h: 0.9, ppm: 600, viewDist: 1.3, depthTest: false, name: 'eyes',
    draw(g, W, H) {
      g.fillStyle = 'rgba(6,4,14,0.96)'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#ffb43a'; ui.fitText(g, 'הקשיבו למורה 👀', { x: 40, y: H * 0.3, w: W - 80, h: H * 0.3, maxPx: 120, minPx: ui.minPx(600, 1.3), font: ui.FONT, weight: 800 });
      g.fillStyle = '#b9b0d8'; ui.fitText(g, 'המשחק ממשיך מיד אחרי ההסבר', { x: 40, y: H * 0.64, w: W - 80, h: H * 0.14, maxPx: 50, minPx: ui.minPx(600, 1.3), font: ui.FONT, weight: 600 });
    },
  });
  curtain.mesh.renderOrder = 9500; curtain.mesh.visible = false; curtain.mesh.position.set(0, 0, -1.3);
  engine.camera.add(curtain.mesh);

  let lastScore = session.mine?.score ?? 0;
  function update(st) {
    state = st;
    task.redraw(); score.redraw();
    curtain.mesh.visible = !!st.eyes;
    ctx.input.setEnabled(!st.eyes);
    const mine = session.mine;
    if (mine && mine.score !== lastScore) {
      const d = mine.score - lastScore; lastScore = mine.score;
      if (d >= -30) ui.subtitles.show('pinbot', d > 0 ? `+⁦${d}⁩ נקודות!` : `⁦${d}⁩ נקודות`, 1800);
    }
  }
  session.onChange(update);
  update(session.state);
  return { task, score, update };
}
