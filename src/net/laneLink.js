// Glue between this headset's lane and the lane room on the server:
//   my throws → ask the server first, then stream frames (30/s) and the final result;
//   their throws → shown from the stream, the thrower's final frame is the truth;
//   poses → head + hands 15 times a second, other players drawn as avatars.
import * as THREE from 'three';
import { EV } from './protocol.js';
import { createRemoteThrow } from './remoteThrow.js';

const FRAME_MS = 1000 / 30, POSE_MS = 1000 / 15;

export function createLaneLink(ctx, net, avatars) {
  const { engine, input, lane, throws, radar, sound, laneSim } = ctx;
  let mine = null;                  // { throwId, lastSent }
  let remote = null;                // { id, throwId, ball, rt, L0, t0 }
  let resetTimer = null;

  // ---- my throws ----
  throws.hooks.beforeLaunch = async ({ ballId }) => {
    if (remote) return false;
    const throwId = Math.random().toString(36).slice(2, 12);
    const ok = await net.startThrow(throwId, ballId);
    mine = ok ? { throwId, lastSent: -1e9 } : null;
    return ok;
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
    net.endThrow({ throwId: mine.throwId, s, pinsDown: res.pinsDown, gates: res.gates });
    mine = null;
  };

  // ---- their throws ----
  function beginRemote(d) {
    clearTimeout(resetTimer);
    remote = { id: d.id, throwId: d.throwId, ball: d.ball, rt: createRemoteThrow({ delayMs: 100 }), L0: null, t0: 0 };
    lane.setActive(d.ball);
    radar.clear();
  }
  net.on(EV.T_START, d => beginRemote(d));
  net.on(EV.T_FRAME, d => {
    if (!remote || remote.throwId !== d.throwId) beginRemote(d);          // joined mid-throw
    if (remote.L0 === null) { remote.L0 = performance.now(); remote.t0 = d.t; }
    remote.rt.push(d.t, d.s);
  });
  net.on(EV.T_END, d => {
    if (!remote || remote.throwId !== d.throwId) beginRemote(d);
    remote.rt.finish(d.s);
    lane.applyState(remote.rt.sample(0), remote.ball);
    ctx.remoteApplied = lane.pins.map(p => p.mesh.position.toArray());
    ctx.remoteLast = d;
    radar.show({ ...d.gates, pinsDown: d.pinsDown, kind: 'throw', ballId: d.ball });
    sound.crash(Math.max(1, d.pinsDown.length));
    if (d.pinsDown.length === 10) sound.strike();
    const ball = remote.ball;
    remote = null;
    resetTimer = setTimeout(async () => {
      await Promise.all([lane.resetPins(), lane.returnBall(ball)]);
      laneSim.reset(); lane.applyState(laneSim.state(), null);
    }, ctx.auto ? 600 : 4000);
  });
  net.on(EV.T_CANCEL, async d => {
    ctx.remoteCancelled = (ctx.remoteCancelled || 0) + 1;
    if (remote && remote.throwId === d.throwId) {
      const ball = remote.ball; remote.rt.cancel(); remote = null;
      await Promise.all([lane.resetPins(), lane.returnBall(ball)]);
      laneSim.reset(); lane.applyState(laneSim.state(), null);
    }
  });

  // ---- poses and avatars ----
  avatars.setPeers(net.peers, net.id);
  net.on(EV.PEERS, list => avatars.setPeers(list, net.id));
  net.on('joined', res => avatars.setPeers(res.peers, net.id));
  net.on(EV.PEER_POSE, d => avatars.set(d.id, d.pose));

  const P = new THREE.Vector3(), Q = new THREE.Quaternion(), off = new THREE.Vector3();
  const pose = new Array(21).fill(0);
  const put = (i, p, q) => { pose[i] = p.x; pose[i + 1] = p.y; pose[i + 2] = p.z; pose[i + 3] = q.x; pose[i + 4] = q.y; pose[i + 5] = q.z; pose[i + 6] = q.w; };
  let lastPose = 0;
  engine.onFrame(() => {
    const now = performance.now();
    if (remote && remote.L0 !== null) {
      const s = remote.rt.sample(now - remote.L0 + remote.t0);
      if (s) lane.applyState(s, remote.ball);
    }
    if (now - lastPose < POSE_MS) return;
    lastPose = now;
    engine.headPosition(P); engine.headQuaternion(Q); put(0, P, Q);
    const xr = engine.isXR();
    input.pointers.forEach((p, n) => {
      const hand = p.handedness === 'left' ? 1 : p.handedness === 'right' ? 2 : n + 1;
      if (xr && p.source) { p.grip.getWorldPosition(P); p.grip.getWorldQuaternion(Q); }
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
