// The lane games on the server: one reducer + driver per lane, bots for a lone player, teacher commands.
import { createLaneGame } from '../src/game/laneGame.js';
import { createDriver } from '../src/game/driver.js';

// throwStart / throwResult / throwCancel are NOT here: throws reach the game only through the relay (one path)
export const PLAYER_ACTIONS = new Set(['ready', 'bet', 'reflect', 'hypothesis', 'fairTest',
  'machineRun', 'strike', 'keep', 'conclude', 'surfaceRun', 'predict', 'lab3Result', 'pick', 'duelStart', 'duelResult', 'sentence']);
const BOT_NAMES = ['רובו-1', 'רובו-2'];
const BOT_COLORS = ['#9aa7c7', '#c7b59a'];

export function createGames({ onChange = () => {}, delays, autoStage = () => true } = {}) {
  const lanes = new Map();
  let seq = 1, eyes = false;          // the teacher's curtain also covers lanes made later

  function lane(n) {
    if (!lanes.has(n)) {
      const game = createLaneGame({ lane: n, seed: (Date.now() + n * 7919) >>> 0 });
      const L = { n, game, driver: null };
      L.driver = createDriver(game, { delays, autoStage, onChange: (state, events) => onChange(n, state, events) });
      lanes.set(n, L);
      if (eyes) L.driver.act({ type: 'eyes', on: true });
    }
    return lanes.get(n);
  }

  /** The lane host: the first connected human (simulates bot throws). */
  const hostOf = n => lane(n).game.state.players.find(p => !p.bot && p.connected)?.id ?? null;

  function syncBots(n) {
    const L = lane(n), ps = L.game.state.players;
    const humans = ps.filter(p => !p.bot && p.connected).length;
    const bots = ps.filter(p => p.bot);
    if (humans === 1 && bots.length < 2) {
      for (let i = bots.length; i < 2; i++) L.driver.act({ type: 'join', id: `bot-${n}-${seq++}`, name: BOT_NAMES[i], color: BOT_COLORS[i], bot: true });
    } else if (humans !== 1) {
      for (const b of bots) L.driver.act({ type: 'leave', id: b.id });
    }
  }

  return {
    lane: n => lane(n),
    hostOf,
    join(n, member) {
      const r = lane(n).driver.act({ type: 'join', id: member.id, name: member.name, color: member.color });
      syncBots(n);
      return r.ok;
    },
    leave(n, id) { lane(n).driver.act({ type: 'leave', id }); syncBots(n); },
    /** A player's action: `by` is stamped here; only the host may act as a bot; `host` can't be forged. */
    act(n, id, action) {
      if (!action || !PLAYER_ACTIONS.has(action.type)) return { ok: false };
      const L = lane(n), isHost = hostOf(n) === id;
      let by = id;
      if (action.as && isHost && L.game.state.players.some(p => p.id === action.as && p.bot)) by = action.as;
      const { as, host, ...rest } = action;
      return L.driver.act({ ...rest, by, host: isHost });
    },
    /** A relay throw start in a turn-based stage: the sender's own turn, or a bot's turn if the sender hosts the lane. */
    throwStart(n, id, as) {
      const L = lane(n);
      const by = as && hostOf(n) === id && L.game.state.players.some(p => p.id === as && p.bot) ? as : id;
      return L.driver.act({ type: 'throwStart', by });
    },
    /** Server-side actions (relay events → the game), not from a client. */
    internal(n, action) { return lane(n).driver.act(action); },
    teacher(cmd, arg) {
      // "next" is absolute: every lane goes to the stage after the one most lanes are in (skipped work is filled)
      let target = null;
      if (cmd === 'next') {
        const live = [...lanes.values()].filter(L => L.game.state.players.some(p => !p.bot && p.connected));
        const count = {};
        for (const L of live) count[L.game.state.stage] = (count[L.game.state.stage] || 0) + 1;
        const common = Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0];
        const stages = live[0]?.game.state.stages || [];
        target = common ? stages[stages.indexOf(common) + 1] : null;
      }
      for (const L of lanes.values()) {
        if (cmd === 'next' && target) L.driver.act({ type: 'goto', stage: target });
        if (cmd === 'eyes') { eyes = !!arg; L.driver.act({ type: 'eyes', on: eyes }); }
        if (cmd === 'stage') L.driver.act({ type: 'goto', stage: arg });
      }
      if (cmd === 'restart') {
        for (const n of [...lanes.keys()]) {          // a copy: the loop re-creates each lane
          const L = lanes.get(n);
          const keep = L.game.state.players.filter(p => !p.bot);
          L.driver.destroy(); lanes.delete(n);
          for (const p of keep) { lane(n).driver.act({ type: 'join', id: p.id, name: p.name, color: p.color }); if (!p.connected) lane(n).driver.act({ type: 'leave', id: p.id }); }
          syncBots(n);
          onChange(n, lane(n).game.state, []);
        }
      }
    },
    snapshot() {
      return [...lanes.values()].filter(L => L.game.state.players.some(p => !p.bot)).map(L => {
        const s = L.game.state;
        return {
          lane: L.n, stage: s.stage, eyes: s.eyes,
          players: s.players.map(p => ({ name: p.name, color: p.color, score: p.score, bot: p.bot, connected: p.connected, badges: p.badges })),
          lab1: (s.lab1?.runs || []).map(r => ({ mass: r.mass, v: r.v, struck: r.struck, glitch: r.glitch })),
          lab2: (s.lab2?.runs || []).map(r => ({ surface: r.surface, v0: r.v0, g2: r.g2, reach: r.reach })),
          lab3: (s.lab3?.results || []).map(r => ({ mass: r.mass, deflection: r.deflection })),
        };
      });
    },
    /** Re-check every lane's timers (a teacher joined or left). */
    reschedule() { for (const L of lanes.values()) L.driver.schedule(); },
    destroy() { for (const L of lanes.values()) L.driver.destroy(); },
  };
}
