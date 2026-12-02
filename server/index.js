// The lane relay: rooms per lane, one throw at a time per lane, poses and throw frames passed on.
// The thrower's headset runs the physics; this server only decides who may throw and forwards.
import express from 'express';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { Server } from 'socket.io';
import { createLanes } from './lanes.js';
import { EV, validPose, validFrame, validJoin, validThrowId } from '../src/net/protocol.js';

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

export function startServer({ port = Number(process.env.PORT) || 3000 } = {}) {
  const origins = [
    ...(process.env.CLIENT_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean),
    'http://localhost:8080', 'http://localhost:8081',
  ];
  const app = express();
  app.get('/health', (_req, res) => res.type('text').send('ok'));
  const http = createServer(app);
  const io = new Server(http, { cors: { origin: origins }, maxHttpBufferSize: 64 * 1024 });
  const lanes = createLanes();

  const publicPeers = n => lanes.peers(n).map(m => ({ id: m.id, name: m.name, color: m.color }));

  io.on('connection', socket => {
    const id = randomUUID();
    const poseOk = limiter(20), frameOk = limiter(40);
    let laneNo = null, ball = null;

    socket.on(EV.JOIN, safe((data, cb) => {
      cb = reply(cb);
      if (laneNo !== null || !validJoin(data)) return cb({ ok: false, reason: 'invalid' });
      const r = lanes.join(data.lane, { id, name: data.name.trim(), color: data.color });
      if (!r.ok) return cb(r);
      laneNo = data.lane;
      socket.join(room(laneNo));
      cb({ ok: true, id, peers: publicPeers(laneNo) });
      socket.to(room(laneNo)).emit(EV.PEERS, publicPeers(laneNo));
    }));

    socket.on(EV.POSE, safe(pose => {
      if (laneNo === null || !poseOk() || !validPose(pose)) return;
      socket.to(room(laneNo)).volatile.emit(EV.PEER_POSE, { id, pose });
    }));

    socket.on(EV.T_START, safe((data, cb) => {
      cb = reply(cb);
      if (laneNo === null || !data || !validThrowId(data.throwId) || !BALL_IDS.has(data.ball)) return cb({ ok: false });
      if (!lanes.tryStartThrow(laneNo, id, data.throwId)) return cb({ ok: false });
      ball = data.ball;
      cb({ ok: true });
      socket.to(room(laneNo)).emit(EV.T_START, { id, throwId: data.throwId, ball: data.ball });
    }));

    socket.on(EV.T_FRAME, safe(data => {
      if (laneNo === null || !data || !frameOk() || !validFrame(data.s) || !Number.isFinite(data.t)) return;
      if (!lanes.isThrowing(laneNo, id, data.throwId)) return;
      socket.to(room(laneNo)).emit(EV.T_FRAME, { id, throwId: data.throwId, ball, t: data.t, s: data.s });   // ball: for anyone who joined mid-throw
    }));

    socket.on(EV.T_END, safe(data => {
      if (laneNo === null || !data || !validFrame(data.s)) return;
      const pinsDown = Array.isArray(data.pinsDown) ? data.pinsDown.filter(n => Number.isInteger(n) && n >= 1 && n <= 10).slice(0, 10) : [];
      const num = v => (Number.isFinite(v) ? v : null);
      const gates = { release: num(data.gates?.release), atPins: num(data.gates?.atPins) };
      if (!lanes.endThrow(laneNo, id, data.throwId)) return;
      socket.to(room(laneNo)).emit(EV.T_END, { id, throwId: data.throwId, ball, s: data.s, pinsDown, gates });
    }));

    socket.on('disconnect', safe(() => {
      const { lane, cancelledThrow } = lanes.leave(id);
      if (lane === null) return;
      if (cancelledThrow) io.to(room(lane)).emit(EV.T_CANCEL, { id, throwId: cancelledThrow });
      io.to(room(lane)).emit(EV.PEERS, publicPeers(lane));
    }));
  });

  return new Promise(resolve => {
    http.listen(port, () => {
      const actual = http.address().port;
      resolve({ port: actual, close: () => new Promise(r => { io.close(); http.close(() => r()); }) });
    });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  startServer().then(s => console.log(`lane server on :${s.port}`));
}
