// The lane's game as this headset sees it. Online: the server's state, actions sent to it. Solo: the same reducer
// runs here with two bots. Either way: state, me, host, act(), onChange(); and the bots' throws are simulated here
// when this headset hosts the lane.
import { createLaneGame } from '../game/laneGame.js';
import { createDriver } from '../game/driver.js';
import { botThrowFor } from '../game/botBrain.js';
import { BALLS } from '../game/model.js';

const TURN_STAGES = new Set(['warmup', 'tournament']);

export function createSession(ctx, { net = null, name = 'אני', color = '#2ff3e0', seed = 1 } = {}) {
  const fns = new Set();
  const s = { state: null, me: null, host: null, online: !!net };
  const emit = () => fns.forEach(f => { try { f(s.state); } catch (e) { console.error(e); } });

  if (net) {
    s.me = net.id; s.state = net.game; s.host = net.host;
    net.on('game:state', d => { s.state = d.state; s.host = d.host; emit(); });
    net.on('joined', res => { s.me = res.id; s.state = res.game; s.host = res.host; emit(); });
    s.act = a => net.act(a);
  } else {
    const game = createLaneGame({ seed });
    const delays = ctx.auto ? { result: 500, stageDone: 700, bot: 200 } : undefined;
    const driver = createDriver(game, { delays, onChange: () => { s.state = game.state; emit(); } });
    s.driver = driver;
    s.me = 'me'; s.host = 'me'; s.state = game.state;
    driver.act({ type: 'join', id: 'me', name, color });
    driver.act({ type: 'join', id: 'bot-1', name: 'רובו-1', color: '#9aa7c7', bot: true });
    driver.act({ type: 'join', id: 'bot-2', name: 'רובו-2', color: '#c7b59a', bot: true });
    s.act = a => Promise.resolve(driver.act({ ...a, by: a.as || s.me, host: true }));
    // solo: the throw itself is the game's throw (online, the server ties the relay to the game)
    let thrower = null;
    ctx.throws.hooks.beforeLaunch = async ({ as }) => {
      thrower = as || s.me;
      if (!TURN_STAGES.has(s.state.stage)) return true;
      return driver.act({ type: 'throwStart', by: thrower }).ok;
    };
    ctx.throws.hooks.onEnd = res => {
      if (!TURN_STAGES.has(s.state.stage)) return;
      driver.act(res.kind === 'throw'
        ? { type: 'throwResult', by: thrower, pinsDown: res.pinsDown, gates: res.gates, ball: res.ballId }
        : { type: 'throwCancel', by: thrower });
    };
  }

  // whose turn: the rack answers only when it's mine (or anyone's, in the lobby)
  ctx.throws.hooks.canThrow = () => {
    const st = s.state; if (!st) return true;
    if (st.stage === 'lobby') return true;
    if (TURN_STAGES.has(st.stage)) return st[st.stage]?.phase === 'bet' && st[st.stage].turn === s.me;
    return !!s.allowThrow?.();
  };

  // bot throws, simulated by the lane host
  let botKey = null, botTimer = null;
  fns.add(st => {
    if (s.host !== s.me) return;
    const job = botThrowFor(st);
    if (!job || job.kind !== 'throw') { botKey = null; return; }
    const key = `${st.stage}:${st.version}:${job.by}`;
    if (botKey && botKey.startsWith(`${st.stage}:`) && botKey.endsWith(`:${job.by}`) && botTimer) return;
    botKey = key;
    clearTimeout(botTimer);
    botTimer = setTimeout(async function tryThrow() {
      botTimer = null;
      const now = s.state, j = botThrowFor(now);
      if (!j || j.by !== job.by) return;
      const ball = BALLS[Math.floor(Math.random() * BALLS.length)].id;
      const r = await ctx.throws.throwPower(0.35 + Math.random() * 0.6, ball, (Math.random() - 0.5) * 2, job.by);
      if (r?.kind === 'busy' || r?.kind === 'refused') botTimer = setTimeout(tryThrow, 1500);
    }, ctx.auto ? 300 : 1800);
  });

  return Object.assign(s, {
    onChange(fn) { fns.add(fn); return () => fns.delete(fn); },
    player: id => s.state?.players.find(p => p.id === id),
    get mine() { return s.state?.players.find(p => p.id === s.me); },
  });
}
