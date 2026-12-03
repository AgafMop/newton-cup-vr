// Warm-up: two throws each, in turn. While one throws, the others bet how many pins will fall, and how sure they are.
import { BANDS, betPoints, bandOf, confOf } from '../scoring.js';

export const THROWS_EACH = 2;

function nextTurn(st, ctx, after = null) {
  const order = st.order;
  const start = after === null ? 0 : order.indexOf(after) + 1;
  for (let k = 0; k < order.length; k++) {
    const id = order[(start + k) % order.length];
    const p = ctx.player(id);
    if (p?.connected && (st.done[id] || 0) < THROWS_EACH) return id;
  }
  return null;
}

// after the throws: "did one strike prove which ball is best?" (one result can mislead; we need more data)
const afterThrows = ctx => (ctx.humans().length ? 'reflect' : 'done');

export const warmup = {
  enter(state, ctx) {
    const order = ctx.active().map(p => p.id);
    state.warmup = { order, done: {}, turn: null, phase: 'bet', bets: {}, last: null, throws: [], reflect: {} };
    state.warmup.turn = nextTurn(state.warmup, ctx);
    if (!state.warmup.turn) state.warmup.phase = 'done';
  },
  onJoin(state, ctx, p) {
    const st = state.warmup; if (!st) return;
    if (!st.order.includes(p.id)) st.order.push(p.id);
    if (st.phase === 'done') { st.turn = nextTurn(st, ctx); if (st.turn) { st.phase = 'bet'; st.bets = {}; } }
  },
  onIdle(state, ctx) {              // a turn nobody takes: skip it (counts as thrown)
    const st = state.warmup; if (!st || !['bet', 'rolling'].includes(st.phase) || !st.turn) return false;
    st.done[st.turn] = (st.done[st.turn] || 0) + 1;      // this throw is skipped, not the player's next one
    st.turn = nextTurn(st, ctx, st.turn); st.bets = {};
    st.phase = st.turn ? 'bet' : afterThrows(ctx);
    return true;
  },
  onLeave(state, ctx, p) {
    const st = state.warmup; if (!st) return;
    if (st.phase === 'reflect') { if (ctx.humans().every(h => st.reflect[h.id])) st.phase = 'done'; return; }
    if (st.turn !== p.id || st.phase === 'result') return;
    st.turn = nextTurn(st, ctx, p.id);
    st.bets = {};
    st.phase = st.turn ? 'bet' : afterThrows(ctx);
  },
  act(state, ctx, a) {
    const st = state.warmup; if (!st) return false;
    if (a.type === 'bet') {
      if (st.phase !== 'bet' || a.by === st.turn || !BANDS[a.band] || !ctx.player(a.by)) return false;
      st.bets[a.by] = { band: a.band, conf: confOf(a.conf) };
      return true;
    }
    if (a.type === 'throwStart') {
      if (st.phase !== 'bet' || a.by !== st.turn) return false;
      st.phase = 'rolling'; return true;
    }
    if (a.type === 'throwResult') {
      if (st.phase !== 'rolling' || a.by !== st.turn || !Array.isArray(a.pinsDown)) return false;
      const pins = Math.min(10, a.pinsDown.length);
      ctx.award(a.by, pins, 'pins');
      if (pins === 10) ctx.award(a.by, 10, 'strike');
      const band = bandOf(pins), bets = {};
      for (const [id, b] of Object.entries(st.bets)) {
        const pts = betPoints(b.band === band, b.conf);
        bets[id] = { ...b, right: b.band === band, points: pts };
        ctx.award(id, pts, 'bet');
      }
      st.last = { by: a.by, pins, ball: a.ball, gates: a.gates || {}, band, bets };
      st.throws.push({ by: a.by, pins, ball: a.ball, release: a.gates?.release ?? null });
      st.done[a.by] = (st.done[a.by] || 0) + 1;
      st.phase = 'result';
      return true;
    }
    if (a.type === 'throwCancel') {
      if (st.phase !== 'rolling' || a.by !== st.turn) return false;
      st.phase = 'bet'; return true;
    }
    if (a.type === 'advance' && st.phase === 'result') {
      st.turn = nextTurn(st, ctx, st.turn);
      st.bets = {};
      st.phase = st.turn ? 'bet' : afterThrows(ctx);
      return true;
    }
    if (a.type === 'reflect') {
      const p = ctx.player(a.by);
      if (st.phase !== 'reflect' || !p || p.bot || st.reflect[a.by] || !['one-proves', 'need-more'].includes(a.answer)) return false;
      st.reflect[a.by] = a.answer;
      if (a.answer === 'need-more') ctx.award(a.by, 20, 'one result can mislead');
      if (ctx.humans().every(h => st.reflect[h.id])) st.phase = 'done';
      return true;
    }
    return false;
  },
  skipFill(state) { if (state.warmup) state.warmup.phase = 'done'; },
  isDone: state => state.warmup?.phase === 'done',
};
