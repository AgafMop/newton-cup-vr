// Feeds the TV over the lane (the task now, the scores), points toasts, and the teacher's "eyes on me" curtain.
import { taskCard } from '../game/taskCards.js';
import { waitingFor, HINTS, HINT_AFTER } from '../game/idleHint.js';

export function createHud(ctx, session) {
  const { ui, engine } = ctx;
  let state = session.state;

  const mode = () => ctx.input.usingHands ? 'hands' : engine.isXR() ? 'controllers' : 'desktop';
  let controls = mode();
  /** The task card, with the words that fit how this player throws. */
  function task() {
    const c = taskCard(state, session.me);
    if (state.stage === 'lobby') c.why = 'אפשר לטייל באולם: לחצו על הרצפה.';
    if (state.stage === 'lobby' && controls === 'hands') { c.how = 'הצביעו על ״מוכנים״ וצבטו'; c.why = 'לטיול באולם: צבטו על הרצפה.'; }
    if (['warmup', 'tournament'].includes(state.stage) && state[state.stage]?.turn === session.me && state[state.stage].phase === 'bet') {
      c.how = {
        hands: 'צבטו כדור מימין, דחפו קדימה ושחררו',
        controllers: 'אחזו והניפו, או בחרו בהדק וזרקו בירוק',
        desktop: 'בחרו כדור, החזיקו רווח כשהחיצים ירוקים, ושחררו בירוק',
      }[controls];
    }
    return c;
  }
  const show = () => ctx.tv.game(state, session.me, task());
  engine.onFrame(() => { if (mode() !== controls) { controls = mode(); show(); } });

  // a minute in which the lane waits for this player and nothing is pressed: a hint (twice at most per question)
  const limit = Number(ctx.params.get('idle')) || HINT_AFTER;
  let need = null, idle = 0, given = 0, lastT = performance.now();
  ctx.hintLog = [];
  ctx.input.onSelected?.(() => { idle = 0; });
  engine.onFrame(() => {
    const now = performance.now(), dt = Math.min(1000, now - lastT) / 1000; lastT = now;
    const w = waitingFor(state, session.me);
    if (w !== need) { need = w; idle = 0; given = 0; return; }
    if (!w || given >= 2 || document.hidden || ctx.input.modal || (idle += dt) < limit) return;
    idle = 0; given++; ctx.hintLog.push(w);
    ui.subtitles.show('pinbot', `רמז: ${HINTS[w]}`, 11000);
  });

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
    show();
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
  return { update };
}
