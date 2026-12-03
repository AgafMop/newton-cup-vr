// Lab 2, "what slows the ball?" (Newton 1 + friction). The lane splits into 4 surfaces (ice / oil / dry wood /
// carpet); the same machine ball (4 kg, 6 m/s) on each; two speed gates; how far it got; then the same ball with
// spin: it hooks on wood and goes straight on ice. Numbers from the model + a little seeded noise.
import { speedAfter, stopDistance, hookAccel, laneDecel, LANE } from '../model.js';
import { confOf } from '../scoring.js';

export const SURFACE_ORDER = ['ice', 'oil', 'dry', 'carpet'];
const V0 = 6, GATE1 = 2, GATE2 = 16, SPIN = 20;

/** Sideways drift (m) with spin by the time the ball reaches 16 m (or stops). */
export function spinDrift(v0, surface) {
  const a = laneDecel(surface), reach = Math.min(GATE2, stopDistance(v0, surface));
  const vEnd = speedAfter(v0, reach, surface);
  const t = (v0 - vEnd) / a;                         // time to cover `reach` under constant deceleration
  return Math.min(0.5, 0.5 * Math.abs(hookAccel(surface, SPIN)) * t * t);
}

function measure(ctx, surface) {
  const v0 = V0 * (1 + 0.01 * (ctx.rand() * 2 - 1));
  const r2 = x => Math.round(x * 100) / 100;
  return {
    surface, v0: r2(v0),
    g1: r2(speedAfter(v0, GATE1, surface)), g2: r2(speedAfter(v0, GATE2, surface)),
    reach: r2(Math.min(stopDistance(v0, surface), LANE.length)),
    drift: r2(spinDrift(v0, surface)),
  };
}

function pendingOf(L, id) { return (L.assign[id] || []).find(s => !L.runs.some(r => r.surface === s)); }

export const lab2 = {
  enter(state) { state.lab2 = { phase: 'hypothesis', hyp: {}, assign: {}, runs: [], conclusions: {} }; },
  maybeMeasure(state, ctx) {
    const L = state.lab2;
    if (L.phase !== 'hypothesis') return;
    const ps = ctx.active();
    if (!ps.length || !ps.every(p => L.hyp[p.id])) return;
    L.phase = 'measure';
    ps.forEach(p => { L.assign[p.id] = []; });
    SURFACE_ORDER.forEach((s, i) => L.assign[ps[i % ps.length].id].push(s));
  },
  onLeave(state, ctx, p) {
    const L = state.lab2; if (!L) return;
    if (L.phase === 'hypothesis') lab2.maybeMeasure(state, ctx);
    if (L.phase === 'measure' && L.assign[p.id]) {
      const left = L.assign[p.id].filter(s => !L.runs.some(r => r.surface === s));
      delete L.assign[p.id];
      const q = ctx.active()[0];
      if (q) (L.assign[q.id] ||= []).push(...left);       // a bot that came later has no entry yet
      if (SURFACE_ORDER.every(s => L.runs.some(r => r.surface === s))) L.phase = 'conclude';
    }
    if (L.phase === 'conclude' && ctx.humans().every(h => L.conclusions[h.id])) L.phase = 'done';
  },
  onJoin(state, ctx, p) {
    const L = state.lab2; if (!L || L.phase !== 'measure') return;
    const held = new Set(ctx.active().filter(q => q.id !== p.id).flatMap(q => L.assign[q.id] || []));
    const orphan = SURFACE_ORDER.filter(s => !held.has(s) && !L.runs.some(r => r.surface === s) && !(L.assign[p.id] || []).includes(s));
    if (orphan.length) (L.assign[p.id] ||= []).push(...orphan);
  },
  onIdle(state, ctx) {
    const L = state.lab2; if (!L || L.phase !== 'measure') return false;
    for (const s of SURFACE_ORDER) if (!L.runs.some(r => r.surface === s)) L.runs.push({ ...measure(ctx, s), by: null });
    L.phase = 'conclude';
    return true;
  },
  act(state, ctx, a) {
    const L = state.lab2; if (!L) return false;
    const p = ctx.player(a.by); if (!p) return false;
    if (a.type === 'hypothesis') {
      if (L.phase !== 'hypothesis' || L.hyp[a.by] || !['runs-out', 'friction', 'air'].includes(a.why)) return false;
      L.hyp[a.by] = { why: a.why, conf: confOf(a.conf) };
      lab2.maybeMeasure(state, ctx);
      return true;
    }
    if (a.type === 'surfaceRun') {
      if (L.phase !== 'measure') return false;
      const s = pendingOf(L, a.by); if (!s) return false;
      L.runs.push({ ...measure(ctx, s), by: a.by });
      if (SURFACE_ORDER.every(x => L.runs.some(r => r.surface === x))) L.phase = 'conclude';
      return true;
    }
    if (a.type === 'conclude') {
      if (L.phase !== 'conclude' || p.bot || L.conclusions[a.by]) return false;
      if (!['runs-out', 'friction', 'air'].includes(a.why) || !['no-friction', 'too-fast'].includes(a.spin)) return false;
      L.conclusions[a.by] = { why: a.why, spin: a.spin };
      if (a.why === 'friction') ctx.award(a.by, 30, 'friction slows the ball');
      if (a.spin === 'no-friction') ctx.award(a.by, 20, 'spin needs friction');
      if (L.hyp[a.by]) ctx.award(a.by, 20, 'tested a hypothesis');
      if (ctx.humans().every(h => L.conclusions[h.id])) L.phase = 'done';
      return true;
    }
    return false;
  },
  skipFill(state, ctx) {
    const L = state.lab2; if (!L) return;
    for (const s of SURFACE_ORDER) if (!L.runs.some(r => r.surface === s)) L.runs.push({ ...measure(ctx, s), by: null });
    L.phase = 'done';
  },
  isDone: state => state.lab2?.phase === 'done',
};
