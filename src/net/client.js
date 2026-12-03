// Joining a lane on the server. Resolves to null (play solo) if the server can't be reached within 3 s, but keeps
// trying in the background (a free Render server takes ~1 min to wake): when it does join, onLate(net) is called.
// A secret kept in sessionStorage lets a refresh or a sleeping headset come back as the same player.
import { io } from 'socket.io-client';
import { EV } from './protocol.js';

const q4 = v => Math.round(v * 1e4) / 1e4;

function secret() {
  try {
    let s = sessionStorage.getItem('nc.secret');
    if (!s) { s = Array.from(crypto.getRandomValues(new Uint8Array(15)), b => b.toString(16).padStart(2, '0')).join(''); sessionStorage.setItem('nc.secret', s); }
    return s;
  } catch { return undefined; }
}

export function connectLane({ url, lane, name, color, timeoutMs = 3000, onLate = () => {} }) {
  if (!url) return Promise.resolve(null);
  return new Promise(resolve => {
    const socket = io(url, { transports: ['websocket'], reconnection: true, timeout: timeoutMs });
    const fns = new Map();
    const pid = secret();
    const net = {
      id: null, peers: [], socket, game: null, host: null,
      get connected() { return socket.connected; },
      on(ev, fn) { if (!fns.has(ev)) { fns.set(ev, new Set()); if (ev !== 'joined') socket.on(ev, d => fns.get(ev).forEach(f => f(d))); } fns.get(ev).add(fn); },
      sendPose(arr) { if (socket.connected) socket.volatile.emit(EV.POSE, arr.map(q4)); },
      /** true / false, or 'timeout' (then the caller cancels, so a late yes can't lock the lane). */
      startThrow(throwId, ball, as) {
        return new Promise(r => {
          if (!socket.connected) return r(false);
          const t = setTimeout(() => r('timeout'), 2000);
          socket.emit(EV.T_START, { throwId, ball, as }, res => { clearTimeout(t); r(!!res?.ok); });
        });
      },
      cancelThrow(throwId) { if (socket.connected) socket.emit(EV.T_CANCEL, { throwId }); },
      sendFrame(throwId, t, s) { if (socket.connected) socket.emit(EV.T_FRAME, { throwId, t, s: Array.from(s, q4) }); },
      endThrow({ throwId, s, pinsDown, gates, kind }) { if (socket.connected) socket.emit(EV.T_END, { throwId, s: Array.from(s, q4), pinsDown, gates, kind }); },
      act(action) {
        return new Promise(r => {
          if (!socket.connected) return r({ ok: false });
          const t = setTimeout(() => r({ ok: false }), 3000);
          socket.emit(EV.GAME_ACT, action, res => { clearTimeout(t); r(res || { ok: false }); });
        });
      },
      emit(ev, data) { if (socket.connected) socket.emit(ev, data); },
    };
    // the game state arrives before the session exists (boot screen): keep the latest here, always
    socket.on(EV.GAME_STATE, d => { net.game = d.state; net.host = d.host; });
    let settled = false, late = false, joinedOnce = false;
    const done = v => { if (!settled) { settled = true; resolve(v); } };
    const fail = setTimeout(() => { late = true; done(null); }, timeoutMs);
    const join = () => socket.emit(EV.JOIN, { lane, name, color, pid }, res => {
      if (!res?.ok) {
        // refused (the lane still counts my old socket, or it's full): try again shortly; never give up for good
        if (joinedOnce || late) setTimeout(() => { if (socket.connected) join(); }, 3000);
        else { clearTimeout(fail); socket.close(); done(null); }
        return;
      }
      joinedOnce = true;
      net.id = res.id; net.peers = res.peers; net.game = res.game; net.host = res.host;
      fns.get('joined')?.forEach(f => f(res));
      clearTimeout(fail);
      if (late && !net.lateDone) { net.lateDone = true; onLate(net); } else done(net);
    });
    socket.on('connect', join);              // also re-joins after a reconnect (same secret → same player)
    socket.on('connect_error', () => {});    // keep trying quietly
  });
}
