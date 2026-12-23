// Glue between this headset's lane and the lane room on the server:
//   my throws → ask the server first, then stream frames (30/s) and the final result;
//   their throws → shown from the stream through the throw controller (the one owner of lane resets);
//   poses → head + hands 15 times a second, other players drawn as avatars.
import * as THREE from 'three';
import { EV } from './protocol.js';
import { createRemoteThrow } from './remoteThrow.js';

const FRAME_MS = 1000 / 30, POSE_MS = 1000 / 15;

export function createLaneLink(ctx, net, avatars) {
  const { engine, input, throws } = ctx;
  let mine = null;                  // { throwId, lastSent }
  let remote = null;                // { throwId, ball, rt, L0, t0 }

  // ---- my throws ----
  throws.hooks.beforeLaunch = async ({ ballId, as }) => {
    if (remote) return false;
    const throwId = Math.random().toString(36).slice(2, 12);
    const r = await net.startThrow(throwId, ballId, as);
    if (r === 'timeout') { net.cancelThrow(throwId); return false; }   // a late "yes" must not lock the lane
    if (r !== true) return false;
    mine = { throwId, lastSent: -1e9 };
    return true;
  };
  throws.hooks.onFrame = (s, t) => {
    if (!mine) return;
    const ms = t * 1000;
    if (ms - mine.lastSent < FRAME_MS) return;
    mine.lastSent = ms;
    net.sendFrame(mine.throwId, Math.round(ms), s);
  };
  throws.hooks.onEnd = (res, s) => {
    if (!mine) return;
    ctx.lastFinal = Array.from(s);
    net.endThrow({ throwId: mine.throwId, s, pinsDown: res.pinsDown, gates: res.gates, kind: res.kind });
    mine = null;
  };

  // ---- their throws ----
  function beginRemote(d) {
    if (remote?.throwId === d.throwId) return;
    remote = { throwId: d.throwId, ball: d.ball, rt: createRemoteThrow({ delayMs: 100 }), L0: null, t0: 0 };
    throws.remoteBegin(d.ball);
  }
  net.on(EV.T_START, d => beginRemote(d));
  net.on(EV.T_FRAME, d => {
    beginRemote(d);                                              // joined mid-throw: start from this frame
    if (remote.L0 === null) { remote.L0 = performance.now(); remote.t0 = d.t; }
    remote.rt.push(d.t, d.s);
  });
  net.on(EV.T_END, d => {
    beginRemote(d);
    remote.rt.finish(d.s);
    throws.remoteEnd({ state: remote.rt.sample(0), pinsDown: d.pinsDown, gates: d.gates, kind: d.kind });
    ctx.remoteApplied = ctx.lane.pins.map(p => p.mesh.position.toArray());
    ctx.remoteLast = d;
    remote = null;
  });
  net.on(EV.T_CANCEL, d => {
    ctx.remoteCancelled = (ctx.remoteCancelled || 0) + 1;
    if (mine && mine.throwId === d.throwId) { mine = null; throws.cancelFlight(); return; }   // the server dropped my throw
    if (remote && remote.throwId === d.throwId) { remote = null; throws.remoteCancel(); }
  });
  // after a reconnect we may have missed the end of a throw: don't stay frozen
  net.on('joined', res => { if (remote) { remote = null; throws.remoteCancel(); } avatars.setPeers(res.peers, net.id); });

  // ---- poses and avatars ----
  avatars.setPeers(net.peers, net.id);
  net.on(EV.PEERS, list => avatars.setPeers(list, net.id));
  net.on(EV.PEER_POSE, d => avatars.set(d.id, d.pose));

  const P = new THREE.Vector3(), Q = new THREE.Quaternion(), off = new THREE.Vector3();
  const pose = new Array(21).fill(0);
  const put = (i, p, q) => { pose[i] = p.x; pose[i + 1] = p.y; pose[i + 2] = p.z; pose[i + 3] = q.x; pose[i + 4] = q.y; pose[i + 5] = q.z; pose[i + 6] = q.w; };
  let lastPose = 0;
  engine.onFrame(() => {
    const now = performance.now();
    if (remote && remote.L0 !== null && !remote.rt.finished) {
      const s = remote.rt.sample(now - remote.L0 + remote.t0);
      if (s) throws.remoteFrame(s);
    }
    if (now - lastPose < POSE_MS) return;
    lastPose = now;
    engine.headPosition(P); engine.headQuaternion(Q); put(0, P, Q);
    const xr = engine.isXR();
    input.pointers.forEach((p, n) => {
      const hand = p.handedness === 'left' ? 1 : p.handedness === 'right' ? 2 : n + 1;
      if (xr && p.source && (!p.source.hand || p.hand.mesh.visible)) {
        const pose = p.source.hand ? p.hand.wrist : p.grip;
        pose.getWorldPosition(P); pose.getWorldQuaternion(Q);
      }
      else {   // desktop: gloves resting in front of the body
        engine.headPosition(P); engine.headQuaternion(Q);
        off.set(hand === 1 ? -0.22 : 0.22, -0.55, -0.25).applyQuaternion(Q); off.y = -0.55; P.add(off);
      }
      put(hand * 7, P, Q);
    });
    net.sendPose(pose);
  });

  return { get watching() { return !!remote; } };
}
