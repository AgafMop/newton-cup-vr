// Lab 1, "the same push" (Newton 2). Hypothesis + fair test → the machine pushes lab balls of 2/4/6/8 kg with the
// same force for the same time, 3 runs each → one run had a pressure drop (not the student's fault): strike it,
// for the right reason → conclusion. Every number comes from the model (v = F·t/m) plus a little seeded noise.
import { machineSpeed } from '../model.js';
import { confOf } from '../scoring.js';

export const LAB_MASSES = [2, 4, 6, 8];
export const REPS = 3;
export const OK_BAR = 6.0, GLITCH_BAR = 4.1;
const NOISE = 0.015, GLITCH_FACTOR = 0.75;
const FAIR = ['force', 'time', 'lane'];               // must stay the same; 'color' doesn't matter

function gauss(ctx) {
  const u = Math.max(1e-9, ctx.rand()), v = ctx.rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
const consistent = (dir, graph) => (dir === 'down' && graph === 'down') || (dir === 'up' && graph === 'up') || (dir === 'same' && graph === 'flat');

/** Mean speed per mass, struck rows left out. */
export function lab1Means(state) {
  const out = {};
  for (const m of LAB_MASSES) {
    const rows = (state.lab1?.runs || []).filter(r => r.mass === m && !r.struck);
    if (rows.length) out[m] = rows.reduce((s, r) => s + r.v, 0) / rows.length;
  }
  return out;
}

function assign(state, ctx) {
  const L = state.lab1;
  const ps = ctx.active();
  L.assign = {};
  ps.forEach(p => { L.assign[p.id] = []; });
  if (!ps.length) return;
  // every mass once, round robin; extra players (5th) repeat a mass to compare
  LAB_MASSES.forEach((m, i) => L.assign[ps[i % ps.length].id].push(m));
  for (let i = LAB_MASSES.length; i < ps.length; i++) L.assign[ps[i].id].push(LAB_MASSES[(i - LAB_MASSES.length) % LAB_MASSES.length]);
  // the planted pressure drop: on a human if there is one, their first mass, 2nd run
  const humans = ps.filter(p => !p.bot);
  const target = (humans.length ? humans : ps)[Math.floor(ctx.rand() * (humans.length || ps.length))];
  L.glitch = { by: target.id, mass: L.assign[target.id][0], rep: 2 };
}

function pendingOf(L, id) {
  for (const m of L.assign[id] || []) {
    const done = L.runs.filter(r => r.owner === id && r.mass === m && !r.redo).length;
    if (done < REPS) return { mass: m, rep: done + 1 };
  }
  return null;
}
const allMeasured = L => Object.keys(L.assign).every(id => !pendingOf(L, id));

function addRun(state, ctx, owner, by, { mass, rep }, redo = false) {
  const L = state.lab1;
  const glitch = !redo && L.glitch && L.glitch.by === owner && L.glitch.mass === mass && L.glitch.rep === rep;
  let v = machineSpeed(mass) * (1 + NOISE * gauss(ctx));
  if (glitch) v *= GLITCH_FACTOR;
  const row = { id: L.runs.length + 1, owner, by, mass, rep, v: Math.round(v * 100) / 100, bar: glitch ? GLITCH_BAR : OK_BAR, glitch, struck: false, redo };
  L.runs.push(row);
  return row;
}

function toReviewIfDone(state) {
  const L = state.lab1;
  if (L.phase === 'measure' && allMeasured(L)) L.phase = 'review';
}

function finishReview(state, ctx) {
  const L = state.lab1;
  const bad = L.runs.find(r => r.glitch);
  const anyRight = Object.values(L.decisions).some(d => d.strike && d.row === bad?.id && d.reason === 'pressure');
  if (bad && anyRight) {
    bad.struck = true;
    addRun(state, ctx, bad.owner, bad.owner, { mass: bad.mass, rep: bad.rep }, true);
  }
  L.phase = 'conclude';
}

function finishConclude(state) { state.lab1.phase = 'done'; }

export const lab1 = {
  enter(state) {
    state.lab1 = { phase: 'hypothesis', hyp: {}, fair: {}, assign: {}, glitch: null, runs: [], decisions: {}, conclusions: {} };
  },
  onJoin(state, ctx, p) {
    const L = state.lab1; if (!L || L.phase !== 'measure') return;
    // masses still to measure that no connected player holds (everyone had left) go to whoever comes in
    const held = new Set(ctx.active().filter(q => q.id !== p.id).flatMap(q => L.assign[q.id] || []));
    const orphan = LAB_MASSES.filter(m => !held.has(m) && L.runs.filter(r => r.mass === m && !r.redo).length < REPS && !(L.assign[p.id] || []).includes(m));
    if (!orphan.length) return;
    (L.assign[p.id] ||= []).push(...orphan);
    for (const m of orphan) L.runs.filter(r => r.mass === m).forEach(r => { r.owner = p.id; });
    if (L.glitch && orphan.includes(L.glitch.mass)) L.glitch.by = p.id;
  },
  onIdle(state, ctx) {              // the measuring stalled: one run for everyone who still has some
    const L = state.lab1; if (!L || L.phase !== 'measure') return false;
    let any = false;
    for (const id of Object.keys(L.assign)) { const n = pendingOf(L, id); if (n) { addRun(state, ctx, id, id, n); any = true; } }
    toReviewIfDone(state);
    return any;
  },
  onLeave(state, ctx, p) {
    const L = state.lab1; if (!L) return;
    if (L.phase === 'hypothesis') return lab1.maybeMeasure(state, ctx);
    if (L.phase === 'measure' && L.assign[p.id]) {
      // hand the masses still to measure to the active player with the least work
      const left = (L.assign[p.id] || []).filter(m => L.runs.filter(r => r.owner === p.id && r.mass === m).length < REPS);
      delete L.assign[p.id];
      const others = ctx.active();
      for (const m of left) {
        if (!others.length) break;
        const q = others.reduce((a, b) => ((L.assign[a.id]?.length ?? 0) <= (L.assign[b.id]?.length ?? 0) ? a : b));
        (L.assign[q.id] ||= []).push(m);
        // runs already made for this mass keep counting: move them to the new owner
        L.runs.filter(r => r.owner === p.id && r.mass === m).forEach(r => { r.owner = q.id; });
        if (L.glitch?.by === p.id && L.glitch.mass === m) L.glitch.by = q.id;
      }
      toReviewIfDone(state);
    }
    if (L.phase === 'review' && ctx.humans().every(h => L.decisions[h.id])) finishReview(state, ctx);
    if (L.phase === 'conclude' && ctx.humans().every(h => L.conclusions[h.id])) finishConclude(state);
  },
  maybeMeasure(state, ctx) {
    const L = state.lab1;
    if (L.phase !== 'hypothesis') return;
    const ps = ctx.active();
    if (ps.length && ps.every(p => L.hyp[p.id] && L.fair[p.id])) { L.phase = 'measure'; assign(state, ctx); }
  },
  act(state, ctx, a) {
    const L = state.lab1; if (!L) return false;
    const p = ctx.player(a.by);
    if (a.type === 'hypothesis') {
      if (L.phase !== 'hypothesis' || !p || L.hyp[a.by]) return false;
      if (!['up', 'down', 'same'].includes(a.dir) || !['up', 'down', 'flat'].includes(a.graph)) return false;
      L.hyp[a.by] = { dir: a.dir, graph: a.graph, conf: confOf(a.conf) };
      if (consistent(a.dir, a.graph)) ctx.award(a.by, 10, 'graph matches hypothesis');
      lab1.maybeMeasure(state, ctx);
      return true;
    }
    if (a.type === 'fairTest') {
      if (L.phase !== 'hypothesis' || !p || L.fair[a.by] || !Array.isArray(a.picks)) return false;
      const picks = [...new Set(a.picks)].filter(x => ['force', 'time', 'lane', 'color'].includes(x));
      L.fair[a.by] = picks;
      if (picks.length === FAIR.length && FAIR.every(x => picks.includes(x))) ctx.award(a.by, 20, 'fair test');
      lab1.maybeMeasure(state, ctx);
      return true;
    }
    if (a.type === 'machineRun') {
      if (L.phase !== 'measure' || !p) return false;
      const next = pendingOf(L, a.by);
      if (!next) return false;
      addRun(state, ctx, a.by, a.by, next);
      toReviewIfDone(state);
      return true;
    }
    if (a.type === 'strike' || a.type === 'keep') {
      if (L.phase !== 'review' || !p || p.bot || L.decisions[a.by]) return false;
      if (a.type === 'strike') {
        const row = L.runs.find(r => r.id === a.row);
        if (!row) return false;
        const reason = ['pressure', 'dislike', 'small'].includes(a.reason) ? a.reason : 'other';
        L.decisions[a.by] = { strike: true, row: row.id, reason };
        if (row.glitch && reason === 'pressure') { ctx.award(a.by, 40, 'struck the bad reading, for the right reason'); ctx.badge(a.by, 'fair-judge'); }
        else ctx.award(a.by, -10, 'struck without a measured reason');
      } else L.decisions[a.by] = { strike: false };
      if (ctx.humans().every(h => L.decisions[h.id])) finishReview(state, ctx);
      return true;
    }
    if (a.type === 'conclude') {
      if (L.phase !== 'conclude' || !p || p.bot || L.conclusions[a.by]) return false;
      if (!['half', 'same', 'double'].includes(a.choice)) return false;
      if (a.choice === 'half') ctx.award(a.by, 30, 'conclusion from the data');
      // the rows that prove it: two masses, one twice the other
      const raw = Array.isArray(a.evidence) && a.evidence.length === 2 ? a.evidence.map(Number) : [];
      const ev = raw.every(m => LAB_MASSES.includes(m)) ? raw : [];
      if (ev.length === 2 && Math.max(...ev) === 2 * Math.min(...ev)) ctx.award(a.by, 10, 'evidence rows');
      L.conclusions[a.by] = { choice: a.choice, evidence: ev };
      if (L.hyp[a.by]) ctx.award(a.by, 20, 'tested a hypothesis');
      if (ctx.humans().every(h => L.conclusions[h.id])) finishConclude(state);
      return true;
    }
    return false;
  },
  skipFill(state, ctx) {
    const L = state.lab1; if (!L) return;
    if (L.phase === 'hypothesis') { L.phase = 'measure'; assign(state, ctx); }
    if (L.phase === 'measure') {
      for (const id of Object.keys(L.assign)) { let n; while ((n = pendingOf(L, id))) addRun(state, ctx, id, id, n); }
      L.phase = 'review';
    }
    if (L.phase === 'review') {
      const bad = L.runs.find(r => r.glitch);
      if (bad && !bad.struck) { bad.struck = true; addRun(state, ctx, bad.owner, bad.owner, { mass: bad.mass, rep: bad.rep }, true); }
      L.phase = 'conclude';
    }
    L.phase = 'done';
  },
  isDone: state => state.lab1?.phase === 'done',
};
