// Lab 3, "who pushes whom?" (Newton 3). The machine sends 2/4/6/8 kg balls at the same speed into the pocket,
// in turns; the thrower's headset simulates it and reports how far the ball was knocked off its line (degrees).
// A slow-motion replay shows two equal force arrows. Prediction first: who pushes harder, the ball or the pin?
import { LAB_MASSES } from './lab1.js';
import { confOf } from '../scoring.js';

export const LAB3_SPEED = 7;

/** Typical deflection (degrees) when a result must be filled in (teacher skip): the lighter, the more. */
export const typicalDeflection = mass => Math.round((26 / mass + 0.8) * 10) / 10;

function turnFor(state, ctx, idx) {
  const ps = ctx.active();
  return ps.length ? ps[idx % ps.length].id : null;
}

export const lab3 = {
  enter(state) { state.lab3 = { phase: 'predict', predictions: {}, idx: 0, turn: null, results: [], conclusions: {} }; },
  maybeMeasure(state, ctx) {
    const L = state.lab3;
    if (L.phase !== 'predict') return;
    const ps = ctx.active();
    if (ps.length && ps.every(p => L.predictions[p.id])) { L.phase = 'measure'; L.turn = turnFor(state, ctx, 0); }
  },
  onJoin(state, ctx) {
    const L = state.lab3; if (!L || L.phase !== 'measure') return;
    if (!L.turn || !ctx.player(L.turn)?.connected) L.turn = turnFor(state, ctx, L.idx);
  },
  onIdle(state, ctx) {              // the turn stalled: the machine fires by itself (typical result from the model)
    const L = state.lab3; if (!L || L.phase !== 'measure') return false;
    const mass = LAB_MASSES[L.idx];
    L.results.push({ mass, by: null, deflection: typicalDeflection(mass), pins: 8 });
    L.idx++;
    if (L.idx >= LAB_MASSES.length) { L.phase = 'conclude'; L.turn = null; } else L.turn = turnFor(state, ctx, L.idx);
    return true;
  },
  onLeave(state, ctx, p) {
    const L = state.lab3; if (!L) return;
    if (L.phase === 'predict') lab3.maybeMeasure(state, ctx);
    if (L.phase === 'measure' && L.turn === p.id) L.turn = turnFor(state, ctx, L.idx);
    if (L.phase === 'conclude' && ctx.humans().every(h => L.conclusions[h.id])) L.phase = 'done';
  },
  act(state, ctx, a) {
    const L = state.lab3; if (!L) return false;
    const p = ctx.player(a.by); if (!p) return false;
    if (a.type === 'predict') {
      if (L.phase !== 'predict' || L.predictions[a.by] || !['ball', 'same', 'pin'].includes(a.who)) return false;
      L.predictions[a.by] = { who: a.who, conf: confOf(a.conf) };
      lab3.maybeMeasure(state, ctx);
      return true;
    }
    if (a.type === 'lab3Result') {
      if (L.phase !== 'measure' || a.by !== L.turn || a.mass !== LAB_MASSES[L.idx]) return false;
      const defl = Number.isFinite(+a.deflection) ? Math.min(90, Math.max(0, +a.deflection)) : 0;
      L.results.push({ mass: a.mass, by: a.by, deflection: Math.round(defl * 10) / 10, pins: Math.max(0, Math.min(10, a.pins | 0)) });
      L.idx++;
      if (L.idx >= LAB_MASSES.length) { L.phase = 'conclude'; L.turn = null; } else L.turn = turnFor(state, ctx, L.idx);
      return true;
    }
    if (a.type === 'conclude') {
      if (L.phase !== 'conclude' || p.bot || L.conclusions[a.by] || !['heavy', 'light', 'same'].includes(a.keeps)) return false;
      L.conclusions[a.by] = a.keeps;
      if (a.keeps === 'heavy') ctx.award(a.by, 30, 'the heavy ball keeps its line');
      if (L.predictions[a.by]?.who === 'same') ctx.award(a.by, 20, 'equal forces (Newton 3)');
      if (L.predictions[a.by]) ctx.award(a.by, 20, 'tested a prediction');
      if (ctx.humans().every(h => L.conclusions[h.id])) L.phase = 'done';
      return true;
    }
    return false;
  },
  skipFill(state) {
    const L = state.lab3; if (!L) return;
    for (let i = L.idx; i < LAB_MASSES.length; i++) L.results.push({ mass: LAB_MASSES[i], by: null, deflection: typicalDeflection(LAB_MASSES[i]), pins: 8 });
    L.idx = LAB_MASSES.length; L.phase = 'done'; L.turn = null;
  },
  isDone: state => state.lab3?.phase === 'done',
};
