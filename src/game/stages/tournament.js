// The tournament: rounds with a challenge card each; every player throws once per card, choosing a ball from the
// rack (light/heavy, small/huge); the others bet as in the warm-up. "Which ball is best FOR THIS CARD?"
import { BANDS, betPoints, bandOf, confOf } from '../scoring.js';

export const CARDS = {
  ice: { surface: 'ice', title: 'מסלול קרח', line: 'אין כמעט חיכוך: הכדור לא מאט ולא מתעקל.' },
  dry: { surface: 'dry', title: 'עץ יבש', line: 'הרבה חיכוך: כדור איטי מאט ומתעקל.' },
  moon: { g: 1.62, title: 'ירח', line: 'המשקל קטן פי 6, אבל המסה אותה מסה.' },
  heavyPins: { pinMass: 4.6, title: 'פינים כבדים', line: 'פינים כבדים פי 3: מי יזיז אותם?' },
};

function nextTurn(st, ctx, after = null) {
  const order = st.order, start = after === null ? 0 : order.indexOf(after) + 1;
  for (let k = 0; k < order.length; k++) {
    const id = order[(start + k) % order.length];
    if (ctx.player(id)?.connected && !st.thrown[`${st.round}:${id}`]) return id;
  }
  return null;
}

function startRound(st, ctx) {
  st.bets = {};
  st.turn = nextTurn(st, ctx);
  st.phase = st.turn ? 'bet' : 'done';
}

export const tournament = {
  enter(state, ctx) {
    const pool = Object.keys(CARDS).filter(k => state.options?.moon !== false || k !== 'moon');
    const cards = [];
    while (cards.length < 2 && pool.length) cards.push(pool.splice(Math.floor(ctx.rand() * pool.length), 1)[0]);
    state.tournament = { cards, round: 0, order: ctx.active().map(p => p.id), thrown: {}, turn: null, phase: 'bet', bets: {}, last: null, throws: [] };
    startRound(state.tournament, ctx);
  },
  onJoin(state, ctx, p) {
    const st = state.tournament; if (!st || st.order.includes(p.id)) return;
    st.order.push(p.id);
  },
  onIdle(state, ctx) {              // a turn nobody takes: skip it
    const st = state.tournament; if (!st || !['bet', 'rolling'].includes(st.phase) || !st.turn) return false;
    st.thrown[`${st.round}:${st.turn}`] = true;
    st.turn = nextTurn(st, ctx, st.turn); st.bets = {};
    if (st.turn) st.phase = 'bet'; else tournament.endRound(st, ctx);
    return true;
  },
  onLeave(state, ctx, p) {
    const st = state.tournament; if (!st || st.turn !== p.id || st.phase === 'result') return;
    st.turn = nextTurn(st, ctx, p.id); st.bets = {};
    if (!st.turn) tournament.endRound(st, ctx); else st.phase = 'bet';
  },
  endRound(st, ctx) {
    st.round++;
    if (st.round >= st.cards.length) { st.phase = 'done'; st.turn = null; return; }
    startRound(st, ctx);
  },
  act(state, ctx, a) {
    const st = state.tournament; if (!st) return false;
    if (a.type === 'bet') {
      if (st.phase !== 'bet' || a.by === st.turn || !BANDS[a.band] || !ctx.player(a.by)) return false;
      st.bets[a.by] = { band: a.band, conf: confOf(a.conf) }; return true;
    }
    if (a.type === 'throwStart') { if (st.phase !== 'bet' || a.by !== st.turn) return false; st.phase = 'rolling'; return true; }
    if (a.type === 'throwCancel') { if (st.phase !== 'rolling' || a.by !== st.turn) return false; st.phase = 'bet'; return true; }
    if (a.type === 'throwResult') {
      if (st.phase !== 'rolling' || a.by !== st.turn || !Array.isArray(a.pinsDown)) return false;
      const pins = Math.min(10, a.pinsDown.length), band = bandOf(pins), bets = {};
      ctx.award(a.by, pins, 'pins');
      if (pins === 10) { ctx.award(a.by, 10, 'strike'); if (st.cards[st.round] === 'moon') ctx.badge(a.by, 'astronaut'); }
      for (const [id, b] of Object.entries(st.bets)) { const pts = betPoints(b.band === band, b.conf); bets[id] = { ...b, right: b.band === band, points: pts }; ctx.award(id, pts, 'bet'); }
      st.thrown[`${st.round}:${a.by}`] = true;
      st.last = { by: a.by, pins, ball: a.ball, card: st.cards[st.round], band, bets };
      st.throws.push({ by: a.by, pins, ball: a.ball, card: st.cards[st.round] });
      st.phase = 'result';
      return true;
    }
    if (a.type === 'advance' && st.phase === 'result') {
      st.turn = nextTurn(st, ctx, st.turn); st.bets = {};
      if (st.turn) st.phase = 'bet'; else tournament.endRound(st, ctx);
      return true;
    }
    return false;
  },
  skipFill(state) { if (state.tournament) { state.tournament.phase = 'done'; state.tournament.turn = null; } },
  isDone: state => state.tournament?.phase === 'done',
};
