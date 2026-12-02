// Joining a lane on the server. Resolves to null (play solo) if the server can't be reached within 3 s, but keeps
// trying in the background (a free Render server takes ~1 min to wake): when it does join, onLate(net) is called.
import { io } from 'socket.io-client';
import { EV } from './protocol.js';

const q4 = v => Math.round(v * 1e4) / 1e4;

export function connectLane({ url, lane, name, color, timeoutMs = 3000, onLate = () => {} }) {
  if (!url) return Promise.resolve(null);
  return new Promise(resolve => {
    const socket = io(url, { transports: ['websocket'], reconnection: true, timeout: timeoutMs });
    const fns = new Map();
    const net = {
      id: null, peers: [], socket,
      on(ev, fn) { if (!fns.has(ev)) { fns.set(ev, new Set()); socket.on(ev, d => fns.get(ev).forEach(f => f(d))); } fns.get(ev).add(fn); },
      sendPose(arr) { if (socket.connected) socket.volatile.emit(EV.POSE, arr.map(q4)); },
      startThrow(throwId, ball) {
        return new Promise(r => {
          if (!socket.connected) return r(false);
          const t = setTimeout(() => r(false), 2000);
          socket.emit(EV.T_START, { throwId, ball }, res => { clearTimeout(t); r(!!res?.ok); });
        });
      },
      sendFrame(throwId, t, s) { socket.emit(EV.T_FRAME, { throwId, t, s: Array.from(s, q4) }); },
      endThrow({ throwId, s, pinsDown, gates }) { socket.emit(EV.T_END, { throwId, s: Array.from(s, q4), pinsDown, gates }); },
    };
    let settled = false, late = false;
    const done = v => { if (!settled) { settled = true; resolve(v); } };
    const fail = setTimeout(() => { late = true; done(null); }, timeoutMs);
    const join = () => socket.emit(EV.JOIN, { lane, name, color }, res => {
      if (!res?.ok) { clearTimeout(fail); socket.close(); return done(null); }
      net.id = res.id; net.peers = res.peers;
      fns.get('joined')?.forEach(f => f(res));
      clearTimeout(fail);
      if (late && !net.lateDone) { net.lateDone = true; onLate(net); } else done(net);
    });
    socket.on('connect', join);              // also re-joins after a reconnect (the server gives a new id)
    socket.on('connect_error', () => {});    // keep trying quietly until the timeout
  });
}
