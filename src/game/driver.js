// Runs a lane game over time: pauses after a result, moves on when a stage is done (self-paced lanes), and lets
// the bots act. Used by the server for every lane and by a solo client. Timers only; the game itself is pure.
import { STAGE_DEFS } from './stages/index.js';
import { botAction } from './botBrain.js';

export const DELAYS = { result: 3200, stageDone: 3500, bot: 1100 };

function inResult(state) {
  const st = state[state.stage];
  return !!st && st.phase === 'result';
}

// autoStage(): may a finished stage move on by itself? (no: when a teacher is connected, the teacher moves the class)
export function createDriver(game, { onChange = () => {}, delays = DELAYS, rand = Math.random, autoStage = () => true } = {}) {
  let tResult = null, tStage = null, tBot = null, dead = false;

  function act(action) {
    if (dead) return { ok: false, events: [] };
    const r = game.act(action);
    if (r.ok) { onChange(game.state, r.events); schedule(); }
    return r;
  }

  function schedule() {
    if (dead) return;
    const s = game.state;
    if (inResult(s) && !tResult) tResult = setTimeout(() => { tResult = null; act({ type: 'advance' }); }, delays.result);
    if (!inResult(s) && tResult) { clearTimeout(tResult); tResult = null; }
    const done = STAGE_DEFS[s.stage]?.isDone?.(s) && s.stage !== 'summary' && autoStage();
    if (done && !tStage) { const stage = s.stage; tStage = setTimeout(() => { tStage = null; if (game.state.stage === stage) act({ type: 'advance' }); }, delays.stageDone); }
    if (!tBot && s.players.some(p => p.bot)) {
      tBot = setTimeout(() => {
        tBot = null;
        for (const p of game.state.players.filter(q => q.bot)) {
          const a = botAction(game.state, p.id, rand);
          if (a && act(a).ok) return;          // one bot action per tick looks natural
        }
      }, delays.bot * (0.7 + rand() * 0.6));
    }
  }

  schedule();
  return {
    act, schedule, get state() { return game.state; },
    destroy() { dead = true; clearTimeout(tResult); clearTimeout(tStage); clearTimeout(tBot); },
  };
}
