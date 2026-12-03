// One lane's game, as a pure reducer: the server runs it (authoritative), a solo client runs the same code.
// state is plain JSON; act(action) → { ok, events }. Stages plug in through STAGE_DEFS.
import { STAGE_DEFS } from './stages/index.js';

export const STAGES = ['lobby', 'warmup', 'lab1', 'lab2', 'lab3', 'tournament', 'duel', 'summary'];
export { BANDS, betPoints, bandOf } from './scoring.js';

/** Seeded rng kept inside the state (mulberry32), so every replay of the same actions gives the same numbers. */
export function rand(state) {
  let t = (state.rng = (state.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createLaneGame({ lane = 1, seed = 1, stages = STAGES } = {}) {
  const state = {
    lane, stages: stages.filter(s => STAGES.includes(s)), stage: 'lobby', rng: seed >>> 0,
    players: [], eyes: false, version: 0, log: [],
  };
  for (const s of STAGES) state[s] = null;
  const ctx = {
    rand: () => rand(state),
    player: id => state.players.find(p => p.id === id),
    humans: () => state.players.filter(p => !p.bot && p.connected),
    active: () => state.players.filter(p => p.connected),
    award(id, points, why) {
      const p = ctx.player(id); if (!p || !points) return;
      p.score += points;
      ctx.events.push({ type: 'score', by: id, points, why });
    },
    badge(id, badge) {
      const p = ctx.player(id); if (!p || p.badges.includes(badge)) return;
      p.badges.push(badge); ctx.events.push({ type: 'badge', by: id, badge });
    },
    events: [],
  };

  function enter(stage) {
    state.stage = stage;
    STAGE_DEFS[stage]?.enter?.(state, ctx);
    ctx.events.push({ type: 'stage', stage });
  }
  function nextStage({ fill }) {
    const def = STAGE_DEFS[state.stage];
    if (fill) def?.skipFill?.(state, ctx);
    const i = state.stages.indexOf(state.stage);
    if (i < 0 || i >= state.stages.length - 1) return false;
    enter(state.stages[i + 1]);
    return true;
  }

  function act(a) {
    ctx.events = [];
    let ok = false;
    if (!a || typeof a.type !== 'string') return { ok, events: [] };
    switch (a.type) {
      case 'join': {
        let p = ctx.player(a.id);
        if (p) { p.connected = true; STAGE_DEFS[state.stage]?.onJoin?.(state, ctx, p, { rejoin: true }); ok = true; break; }
        if (!a.bot && state.players.filter(q => !q.bot).length >= 5) {
          // full: a newcomer takes the place of someone who left (never more than 5 human records)
          const stale = state.players.find(q => !q.bot && !q.connected);
          if (!stale) { ok = false; break; }
          state.players = state.players.filter(q => q !== stale);
        }
        p = { id: a.id, name: String(a.name || '').slice(0, 20), color: a.color, bot: !!a.bot, connected: true, score: 0, badges: [], ready: false };
        state.players.push(p);
        STAGE_DEFS[state.stage]?.onJoin?.(state, ctx, p);
        ok = true; break;
      }
      case 'leave': {
        const p = ctx.player(a.id); if (!p) break;
        p.connected = false;
        if (p.bot) state.players = state.players.filter(q => q !== p);
        STAGE_DEFS[state.stage]?.onLeave?.(state, ctx, p);
        ok = true; break;
      }
      case 'ready': {
        if (state.stage !== 'lobby') break;
        const p = ctx.player(a.by); if (!p) break;
        p.ready = true; ok = true;
        if (ctx.humans().every(h => h.ready)) nextStage({ fill: false });
        break;
      }
      case 'next': ok = nextStage({ fill: true }); break;
      case 'goto': {          // the teacher moves the whole class to one stage; stages skipped on the way are filled
        const to = state.stages.indexOf(a.stage), from = state.stages.indexOf(state.stage);
        if (to < 0 || to === from) break;
        if (to < from) { enter(a.stage); ok = true; break; }
        while (state.stages.indexOf(state.stage) < to && nextStage({ fill: true }));
        ok = true; break;
      }
      case 'setStage': {
        if (!state.stages.includes(a.stage)) break;
        enter(a.stage); ok = true; break;
      }
      case 'eyes': state.eyes = !!a.on; ok = true; break;
      case 'idle': ok = !!STAGE_DEFS[state.stage]?.onIdle?.(state, ctx); break;     // the driver: nothing happened for a long time
      case 'advance': {
        const def = STAGE_DEFS[state.stage];
        const r = def?.act?.(state, ctx, a);
        if (r) { ok = true; break; }
        if (def?.isDone?.(state)) ok = nextStage({ fill: false });
        break;
      }
      default: ok = !!STAGE_DEFS[state.stage]?.act?.(state, ctx, a);
    }
    if (ok) state.version++;
    return { ok, events: ctx.events };
  }

  return { state, act };
}
