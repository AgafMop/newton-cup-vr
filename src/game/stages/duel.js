import { confOf } from '../scoring.js';

// The duel, in one sentence: "both of you throw together at the same pins; whoever knocks more wins."
// Pairs are made by the reducer; each picks a ball openly; the others bet who wins. One headset (the authority)
// simulates both balls and reports the result.
const BALLS = ['light-small', 'light-big', 'heavy-small', 'heavy-big'];

function shuffle(ctx, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(ctx.rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function makePairs(ctx) {
  const ids = shuffle(ctx, ctx.active().map(p => p.id));
  const pairs = [];
  for (let i = 0; i + 1 < ids.length; i += 2) pairs.push([ids[i], ids[i + 1]]);
  if (ids.length % 2 === 1 && ids.length > 1) pairs.push([ids[ids.length - 1], ids[0]]);   // the odd one out plays the first again
  return pairs;
}

function authorityOf(ctx, pair) {
  const human = pair.find(id => !ctx.player(id)?.bot && ctx.player(id)?.connected);
  return human ?? null;            // null: both bots → the lane host simulates
}

function begin(st, ctx) {
  st.picks = {}; st.bets = {};
  const pair = st.pairs[st.idx];
  if (!pair) { st.phase = 'done'; return; }
  st.phase = 'pick';
  st.authority = authorityOf(ctx, pair);
}

export const duel = {
  enter(state, ctx) {
    state.duel = { pairs: makePairs(ctx), idx: 0, phase: 'pick', picks: {}, bets: {}, results: [], authority: null };
    begin(state.duel, ctx);
  },
  onLeave(state, ctx, p) {
    const st = state.duel; if (!st || st.phase === 'done') return;
    const pair = st.pairs[st.idx];
    if (pair?.includes(p.id) && st.phase !== 'result') {   // the duel can't happen: skip it
      st.results.push({ pair, skipped: true });
      st.idx++; begin(st, ctx);
    }
  },
  act(state, ctx, a) {
    const st = state.duel; if (!st) return false;
    const pair = st.pairs[st.idx];
    if (a.type === 'pick') {
      if (st.phase !== 'pick' || !pair?.includes(a.by) || !BALLS.includes(a.ball)) return false;
      st.picks[a.by] = a.ball;
      if (pair.every(id => st.picks[id])) st.phase = 'ready';
      return true;
    }
    if (a.type === 'bet') {
      if (!['pick', 'ready'].includes(st.phase) || pair?.includes(a.by) || !pair?.includes(a.winner) || !ctx.player(a.by)) return false;
      st.bets[a.by] = { winner: a.winner, conf: confOf(a.conf) };
      return true;
    }
    // only the duel's authority may start/report; a bot pair (authority null) only through the lane host (`host`
    // is set by the server, never by a client)
    const authorized = a.by === st.authority || (st.authority === null && a.host === true);
    if (a.type === 'duelStart') {
      if (st.phase !== 'ready' || !authorized) return false;
      st.phase = 'rolling'; return true;
    }
    if (a.type === 'duelResult') {
      if (st.phase !== 'rolling' || !pair || !authorized) return false;
      const pa = Math.max(0, Math.min(10, a.pinsA | 0)), pb = Math.max(0, Math.min(10, a.pinsB | 0));
      const winner = pa > pb ? pair[0] : pb > pa ? pair[1] : 'tie';
      ctx.award(pair[0], pa, 'duel pins'); ctx.award(pair[1], pb, 'duel pins');
      if (winner !== 'tie') { ctx.award(winner, 30, 'duel win'); }
      for (const [id, b] of Object.entries(st.bets)) if (b.winner === winner) ctx.award(id, 20, 'duel bet');
      st.results.push({ pair, picks: { ...st.picks }, pinsA: pa, pinsB: pb, winner, collided: !!a.collided });
      st.phase = 'result';
      return true;
    }
    if (a.type === 'advance' && st.phase === 'result') { st.idx++; begin(st, ctx); return true; }
    return false;
  },
  onIdle(state, ctx) {              // a duel that stalls: missing picks are made; a duel that never rolls is skipped
    const st = state.duel; if (!st || st.phase === 'done' || st.phase === 'result') return false;
    const pair = st.pairs[st.idx];
    if (st.phase === 'pick' && pair) { for (const id of pair) st.picks[id] ||= 'heavy-small'; st.phase = 'ready'; return true; }
    st.results.push({ pair, skipped: true });
    st.idx++; begin(st, ctx);
    return true;
  },
  skipFill(state) { if (state.duel) state.duel.phase = 'done'; },
  isDone: state => state.duel?.phase === 'done',
};
