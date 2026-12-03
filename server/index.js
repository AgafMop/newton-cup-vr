// The lane relay: rooms per lane, one throw at a time per lane, poses and throw frames passed on.
// The thrower's headset runs the physics; this server only decides who may throw and forwards.
import express from 'express';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { Server } from 'socket.io';
import { createLanes } from './lanes.js';
import { createGames } from './games.js';
import { timingSafeEqual, createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { EV, validPose, validFrame, validJoin, validThrowId, validPid } from '../src/net/protocol.js';

const BALL_IDS = new Set(['light-small', 'light-big', 'heavy-small', 'heavy-big']);
const room = n => `lane:${n}`;

/** A per-socket token bucket: at most `perSec` events per second. */
function limiter(perSec) {
  let tokens = perSec, last = Date.now();
  return () => {
    const now = Date.now();
    tokens = Math.min(perSec, tokens + ((now - last) / 1000) * perSec);
    last = now;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}

const safe = fn => (...args) => { try { fn(...args); } catch (e) { console.error('handler error:', e?.message); } };
const reply = cb => (typeof cb === 'function' ? cb : () => {});

const HERE = dirname(fileURLToPath(import.meta.url));

function keyMatches(given, key) {
  const a = Buffer.from(String(given ?? '')), b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The public player id is derived from the client's secret, so knowing someone's id doesn't let you become them. */
const publicId = secret => 'p' + createHash('sha256').update(secret).digest('hex').slice(0, 15);

export function startServer({ port = Number(process.env.PORT) || 3000, hostKey = process.env.HOST_KEY, delays } = {}) {
  if (!hostKey) {                       // no default key: make one up and print it (local runs)
    hostKey = randomBytes(9).toString('base64url');
    console.log(`teacher key (no HOST_KEY set): ${hostKey}`);
  }
  if (hostKey.length < 12 && process.env.RENDER) throw new Error('HOST_KEY must be at least 12 characters on a public server');
  const origins = [
    ...(process.env.CLIENT_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean),
    'http://localhost:8080', 'http://localhost:8081',
  ];
  const app = express();
  app.get('/health', (_req, res) => res.type('text').send('ok'));
  app.use('/host', express.static(join(HERE, 'hostPage')));
  // the teacher page shares the pure game modules (task cards, stage names, the model) with the headsets
  app.use('/src/game', express.static(join(HERE, '..', 'src', 'game')));
  const http = createServer(app);
  const io = new Server(http, { cors: { origin: origins }, maxHttpBufferSize: 64 * 1024 });
  const lanes = createLanes();
  const online = new Set();
  const socketOf = new Map();          // player id -> its socket (to retire a ghost when the same player comes back)
  let hostTimer = null;
  const pushHosts = () => {
    if (hostTimer) return;
    hostTimer = setTimeout(() => { hostTimer = null; io.to('hosts').emit(EV.HOST_STATE, games.snapshot()); }, 250);
  };
  // one throw at a time per lane: who, which id, and (warm-up/tournament) the game turn it belongs to
  const throwsNow = new Map();     // lane -> { socketId, throwId, ball, as, turnBased, started, last }
  const TURN_STAGES = new Set(['warmup', 'tournament']);
  function cancelThrow(n, reason) {
    const t = throwsNow.get(n); if (!t) return;
    throwsNow.delete(n);
    lanes.endThrow(n, t.socketId, t.throwId);
    if (t.turnBased) games.internal(n, { type: 'throwCancel', by: t.as || t.socketId });
    io.to(room(n)).emit(EV.T_CANCEL, { id: t.socketId, throwId: t.throwId, reason });
  }
  // watchdog: a throw that stops streaming (headset asleep, crash) frees the lane after 3 s; nothing lasts over 20 s
  const watchdog = setInterval(() => {
    const now = Date.now();
    for (const [n, t] of throwsNow) {
      if ((now - t.last > 3000 && now - t.started > 3000) || now - t.started > 20000) cancelThrow(n, 'stalled');
    }
  }, 1000);
  const teacherHere = () => (io.sockets.adapter.rooms.get('hosts')?.size || 0) > 0;
  const games = createGames({
    delays,
    autoStage: () => !teacherHere(),     // with a teacher connected, the teacher moves the whole class together
    onChange: (n, state) => { io.to(room(n)).emit(EV.GAME_STATE, { state, host: games.hostOf(n) }); pushHosts(); },
  });

  const publicPeers = n => lanes.peers(n).map(m => ({ id: m.id, name: m.name, color: m.color }));

  io.on('connection', socket => {
    let id = randomUUID();
    const poseOk = limiter(20), frameOk = limiter(40), actOk = limiter(12), duelOk = limiter(2);
    let isHost = false, hostFails = 0;
    let laneNo = null, ball = null;

    socket.on(EV.JOIN, safe((data, cb) => {
      cb = reply(cb);
      if (laneNo !== null || !validJoin(data)) return cb({ ok: false, reason: 'invalid' });
      // keep the player's id across reconnects (refresh, headset sleep) unless it's in use right now
      if (validPid(data.pid)) {
        const pid = publicId(data.pid);
        // the same player again (refresh, a headset that slept): the old socket is a ghost — retire it, take its place
        if (online.has(pid)) { const ghost = socketOf.get(pid); if (ghost && ghost !== socket) ghost.disconnect(true); }
        if (!online.has(pid)) id = pid;
      }
      const r = lanes.join(data.lane, { id, name: data.name.trim(), color: data.color });
      if (!r.ok) return cb(r);
      online.add(id); socketOf.set(id, socket);
      laneNo = data.lane;
      socket.join(room(laneNo));
      games.join(laneNo, { id, name: data.name.trim(), color: data.color });
      cb({ ok: true, id, peers: publicPeers(laneNo), game: games.lane(laneNo).game.state, host: games.hostOf(laneNo) });
      socket.to(room(laneNo)).emit(EV.PEERS, publicPeers(laneNo));
    }));

    socket.on(EV.GAME_ACT, safe((action, cb) => {
      cb = reply(cb);
      if (laneNo === null || !actOk() || !action || typeof action !== 'object') return cb({ ok: false });
      cb({ ok: games.act(laneNo, id, action).ok });
    }));

    // a duel: the other duelist's release goes to the duel's authority headset
    socket.on(EV.DUEL_RELEASE, safe(data => {
      if (laneNo === null || !data || typeof data !== 'object' || !duelOk()) return;
      const d = games.lane(laneNo).game.state;
      if (d.stage !== 'duel' || d.duel?.phase !== 'rolling' || !(d.duel.pairs[d.duel.idx] || []).includes(id)) return;
      const num = v => Number.isFinite(v);
      if (!['x', 'y', 'z'].every(k => num(data.pos?.[k]) && num(data.vel?.[k])) || !BALL_IDS.has(data.ball)) return;
      socket.to(room(laneNo)).emit(EV.DUEL_RELEASE, { id, ball: data.ball, pos: data.pos, vel: data.vel, spin: num(data.spin) ? data.spin : 0 });
    }));

    // the teacher
    socket.on(EV.HOST_HELLO, safe((key, cb) => {
      cb = reply(cb);
      if (!keyMatches(key, hostKey)) {
        if (++hostFails >= 5) setTimeout(() => socket.disconnect(true), 0);   // no guessing
        return cb({ ok: false });
      }
      isHost = true; socket.join('hosts');
      cb({ ok: true, lanes: games.snapshot() });
    }));
    socket.on(EV.HOST_CMD, safe(data => {
      if (!isHost || !data) return;
      if (['next', 'eyes', 'restart'].includes(data.cmd)) games.teacher(data.cmd, data.arg);
      if (data.cmd === 'stage' && typeof data.arg === 'string') games.teacher('stage', data.arg);
      pushHosts();
    }));

    socket.on(EV.POSE, safe(pose => {
      if (laneNo === null || !poseOk() || !validPose(pose)) return;
      socket.to(room(laneNo)).volatile.emit(EV.PEER_POSE, { id, pose });
    }));

    socket.on(EV.T_START, safe((data, cb) => {
      cb = reply(cb);
      if (laneNo === null || !data || !validThrowId(data.throwId) || !BALL_IDS.has(data.ball)) return cb({ ok: false });
      if (lanes.throwerOf(laneNo)) return cb({ ok: false });
      const turnBased = TURN_STAGES.has(games.lane(laneNo).game.state.stage);
      const as = typeof data.as === 'string' ? data.as : undefined;
      // in a turn-based stage the throw must be the game's turn (a bot's turn only through the lane host)
      if (turnBased && !games.throwStart(laneNo, id, as).ok) return cb({ ok: false });
      if (!lanes.tryStartThrow(laneNo, id, data.throwId)) return cb({ ok: false });
      const by = turnBased ? games.lane(laneNo).game.state[games.lane(laneNo).game.state.stage]?.turn : id;
      throwsNow.set(laneNo, { socketId: id, throwId: data.throwId, ball: data.ball, as: turnBased ? by : undefined, turnBased, started: Date.now(), last: Date.now() });
      ball = data.ball;
      cb({ ok: true });
      socket.to(room(laneNo)).emit(EV.T_START, { id, throwId: data.throwId, ball: data.ball });
    }));

    socket.on(EV.T_FRAME, safe(data => {
      if (laneNo === null || !data || !frameOk() || !validFrame(data.s) || !Number.isFinite(data.t)) return;
      if (!lanes.isThrowing(laneNo, id, data.throwId)) return;
      const t = throwsNow.get(laneNo); if (t) t.last = Date.now();
      socket.to(room(laneNo)).emit(EV.T_FRAME, { id, throwId: data.throwId, ball, t: data.t, s: data.s });   // ball: for anyone who joined mid-throw
    }));

    socket.on(EV.T_END, safe(data => {
      if (laneNo === null || !data || !validFrame(data.s)) return;
      const pinsDown = Array.isArray(data.pinsDown) ? [...new Set(data.pinsDown.filter(n => Number.isInteger(n) && n >= 1 && n <= 10))] : [];
      const kind = ['throw', 'lofted'].includes(data.kind) ? data.kind : 'throw';
      const num = v => (Number.isFinite(v) ? v : null);
      const gates = { release: num(data.gates?.release), atPins: num(data.gates?.atPins) };
      if (!lanes.endThrow(laneNo, id, data.throwId)) return;
      const t = throwsNow.get(laneNo); throwsNow.delete(laneNo);
      socket.to(room(laneNo)).emit(EV.T_END, { id, throwId: data.throwId, ball, s: data.s, pinsDown, gates, kind });
      // the game scores the throw (a lofted throw doesn't count: the turn is played again)
      if (t?.turnBased) games.internal(laneNo, kind === 'throw'
        ? { type: 'throwResult', by: t.as, pinsDown, gates, ball }
        : { type: 'throwCancel', by: t.as });
    }));

    // the thrower gives up on a throw (its "yes" came too late)
    socket.on(EV.T_CANCEL, safe(data => {
      const t = laneNo !== null && throwsNow.get(laneNo);
      if (t && t.socketId === id && data?.throwId === t.throwId) cancelThrow(laneNo, 'client');
    }));

    socket.on('disconnect', safe(() => {
      if (isHost) setTimeout(() => games.reschedule(), 0);      // the teacher left: lanes pace themselves again
      if (laneNo !== null && throwsNow.get(laneNo)?.socketId === id) cancelThrow(laneNo, 'left');
      const { lane } = lanes.leave(id);
      if (lane === null) return;
      online.delete(id); if (socketOf.get(id) === socket) socketOf.delete(id);
      games.leave(lane, id);
      io.to(room(lane)).emit(EV.PEERS, publicPeers(lane));
    }));
  });

  return new Promise(resolve => {
    http.listen(port, () => {
      const actual = http.address().port;
      resolve({ port: actual, close: () => new Promise(r => { clearInterval(watchdog); games.destroy(); clearTimeout(hostTimer); io.close(); http.close(() => r()); }) });
    });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  startServer().then(s => console.log(`lane server on :${s.port}`));
}
