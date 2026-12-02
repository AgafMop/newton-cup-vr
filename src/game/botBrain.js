// What a bot does next (pure). Bots bet, hypothesise, run the lab machines and pick duel balls like a student
// would (sometimes wrong). Their throws with pins are simulated by the lane host's headset (see botThrowFor).

const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const BALLS = ['light-small', 'light-big', 'heavy-small', 'heavy-big'];

export function botAction(state, id, r) {
  const me = state.players.find(p => p.id === id);
  if (!me?.bot) return null;
  const by = id;
  switch (state.stage) {
    case 'warmup': case 'tournament': {
      const st = state[state.stage];
      if (st?.phase === 'bet' && st.turn !== id && !st.bets[id]) return { type: 'bet', by, band: pick(r, ['low', 'mid', 'mid', 'high', 'high']), conf: pick(r, ['sure', 'think', 'guess']) };
      return null;
    }
    case 'lab1': {
      const L = state.lab1; if (!L) return null;
      if (L.phase === 'hypothesis') {
        if (!L.hyp[id]) { const dir = pick(r, ['down', 'down', 'up', 'same']); return { type: 'hypothesis', by, dir, graph: { down: 'down', up: 'up', same: 'flat' }[dir], conf: 'think' }; }
        if (!L.fair[id]) return { type: 'fairTest', by, picks: r() < 0.7 ? ['force', 'time', 'lane'] : ['force', 'color'] };
      }
      if (L.phase === 'measure' && (L.assign[id] || []).some(m => L.runs.filter(x => x.owner === id && x.mass === m && !x.redo).length < 3)) return { type: 'machineRun', by };
      return null;
    }
    case 'lab2': {
      const L = state.lab2; if (!L) return null;
      if (L.phase === 'hypothesis' && !L.hyp[id]) return { type: 'hypothesis', by, why: pick(r, ['runs-out', 'friction', 'air']), conf: 'guess' };
      if (L.phase === 'measure' && (L.assign[id] || []).some(s => !L.runs.some(x => x.surface === s))) return { type: 'surfaceRun', by };
      return null;
    }
    case 'lab3': {
      const L = state.lab3;
      if (L?.phase === 'predict' && !L.predictions[id]) return { type: 'predict', by, who: pick(r, ['ball', 'same', 'pin']), conf: 'guess' };
      return null;
    }
    case 'duel': {
      const st = state.duel; if (!st) return null;
      const pair = st.pairs[st.idx]; if (!pair) return null;
      if (st.phase === 'pick' && pair.includes(id) && !st.picks[id]) return { type: 'pick', by, ball: pick(r, BALLS) };
      if (['pick', 'ready'].includes(st.phase) && !pair.includes(id) && !st.bets[id]) return { type: 'bet', by, winner: pick(r, pair), conf: 'guess' };
      return null;
    }
    default: return null;
  }
}

/** A throw with pins that the lane host must simulate for a bot right now: { kind, by, ... } or null. */
export function botThrowFor(state) {
  const bot = id => state.players.find(p => p.id === id)?.bot;
  if (state.stage === 'warmup' || state.stage === 'tournament') {
    const st = state[state.stage];
    if (st?.phase === 'bet' && st.turn && bot(st.turn)) return { kind: 'throw', by: st.turn };
  }
  if (state.stage === 'lab3') {
    const L = state.lab3;
    if (L?.phase === 'measure' && L.turn && bot(L.turn)) return { kind: 'lab3', by: L.turn };
  }
  if (state.stage === 'duel') {
    const st = state.duel;
    if (st?.phase === 'ready' && st.authority === null) return { kind: 'duel', by: null };
  }
  return null;
}

