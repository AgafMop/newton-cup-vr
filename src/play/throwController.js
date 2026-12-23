// Holding and throwing. Three ways, the student chooses:
//   pinch — hand tracking: aim sideways and push forward to set the power of an assisted roll.
//   swing — grip a rack ball (from a distance too: it flies to the hand), swing, let go. The ball hangs on a capped
//           spring, so a heavy one lags behind the hand (inertia you can feel).
//   power — trigger (or click) a ball: it rolls to the line; hold the trigger / Space, release at the right power.
//           Aim with the stick or the arrow keys. Also the accessibility option.
import * as THREE from 'three';
import { BALLS, LANE, handRelease, powerToHandSpeed } from '../game/model.js';
import { holdStep, createVelocityTracker, classifyRelease, releaseVelocity, spinFromAngular, createHandPush } from '../game/throwMath.js';
import { LINES } from '../game/script.js';
import { makeTween, ease } from '../core/tween.js';

const SPEC = Object.fromEntries(BALLS.map(b => [b.id, b]));
const HALF = LANE.width / 2;
const RESET_AFTER_MS = 4000;
const DEFAULT_LINE = 0.06;           // the pocket, just right of the head pin

export function createThrowController(ctx) {
  const { engine, input, ui, lane, radar, sound } = ctx;
  let sim = ctx.sim;
  const tween = makeTween(engine, ctx.auto ? 3 : 1);
  // hooks: the session decides whose turn it is (canThrow), the network asks the server (beforeLaunch) and streams
  // interceptLaunch: the duel's second duelist sends the release to the headset that runs the duel instead
  const hooks = { canThrow: () => true, interceptLaunch: () => false, beforeLaunch: async () => true, afterLaunch: () => {}, onFrame: () => {}, onEnd: () => {}, onRemoteExtra: () => {} };
  const resultFns = new Set();
  let held = null, flight = null, resetting = false, launching = false, launchCount = 0, saidHeavy = false;
  let remote = null;                 // { ball, last } while another player's throw is shown on this lane
  let resetTimer = null, resetBall = null;
  const aimState = { x: DEFAULT_LINE, deg: 0 };
  const say = (id, ms = 3200) => ui.subtitles.show('pinbot', LINES[id].text, ms);
  const busy = () => !!flight || resetting || launching || !!remote;

  // ---------------- swing (XR grip) ----------------
  const V = new THREE.Vector3(), Q = new THREE.Quaternion(), Qprev = new THREE.Quaternion(), Qd = new THREE.Quaternion();
  function startSwing(id, holder, pointer) {
    if (busy() || held || lane.balls[id].returning) return false;
    if (!hooks.canThrow(id)) { say('wait'); return false; }
    const b = lane.balls[id];
    held = {
      id, mode: 'swing', holder, pointer,
      push: pointer?.source?.hand ? createHandPush() : null,
      s: { p: { ...b.mesh.position }, v: { x: 0, y: 0, z: 0 } },
      handTr: createVelocityTracker(80), ballTr: createVelocityTracker(80),
      ang: { x: 0, y: 0, z: 0 }, hasQ: false, buzz: 0,
    };
    if (held.push) ui.subtitles.hide();
    else if (SPEC[id].mass >= 7 && !saidHeavy) { saidHeavy = true; say('heavy'); }
    sound.click();
    return true;
  }

  function updateSwing(dt) {
    const h = held, b = lane.balls[h.id], now = performance.now();
    h.holder.getWorldPosition(V);
    const hand = { x: V.x, y: V.y, z: V.z };
    if (h.push) {
      hand.y -= SPEC[h.id].radius * 0.65;
      const shot = h.push(now, h.pointer.hand.wrist.getWorldPosition(V));
      lane.aim(shot.x, 0, true);
    }
    h.handTr.push(now, hand);
    h.s = holdStep(h.s, hand, h.handTr.velocity(), SPEC[h.id].mass, dt);
    b.mesh.position.set(h.s.p.x, h.s.p.y, h.s.p.z);
    h.ballTr.push(now, h.s.p);
    // wrist angular velocity (for spin), smoothed
    h.holder.getWorldQuaternion(Q);
    if (h.hasQ && dt > 0) {
      Qd.copy(Q).multiply(Qprev.clone().invert());
      const ang = 2 * Math.acos(Math.min(1, Math.abs(Qd.w))) * Math.sign(Qd.w || 1);
      const s = Math.sqrt(Math.max(1e-9, 1 - Qd.w * Qd.w));
      const k = Math.min(1, dt * 20);
      for (const ax of ['x', 'y', 'z']) h.ang[ax] += ((Qd[ax] / s) * (ang / dt) - h.ang[ax]) * k;
    }
    Qprev.copy(Q); h.hasQ = true;
    b.mesh.quaternion.slerp(Q, Math.min(1, dt * 6));
    // haptics: a heavier ball buzzes harder
    if ((h.buzz -= dt) <= 0 && h.pointer?.source?.gamepad?.hapticActuators?.[0]) {
      h.buzz = 0.1;
      try { h.pointer.source.gamepad.hapticActuators[0].pulse(0.05 + SPEC[h.id].mass * 0.03, 60); } catch { /* none */ }
    }
  }

  /** Let go of a swung ball. ballVel/handSpeed can be passed directly (tests). */
  async function releaseSwing({ ballVel, handSpeed } = {}) {
    const h = held; if (!h || h.mode !== 'swing') return null;
    if (h.push) {
      const shot = h.push(performance.now(), h.pointer.hand.wrist.getWorldPosition(V));
      if (shot.power === null || busy() || !hooks.canThrow(h.id)) {
        cancelHold();
        ui.subtitles.show('pinbot', 'נסו שוב. דחפו מעט קדימה ושחררו תוך כדי תנועה.', 2600);
        return;
      }
      h.mode = 'power';
      return throwPowerNow(shot.power, { x: shot.x, deg: 0 });
    }
    held = null;
    if (busy()) { await lane.returnBall(h.id); return { kind: 'busy', ballId: h.id }; }
    const spec = SPEC[h.id];
    const bv = ballVel ?? h.ballTr.velocity();
    const hv = h.handTr.velocity();
    const hs = handSpeed ?? Math.hypot(hv.x, hv.z);
    const c = classifyRelease(bv, h.s.p, spec.radius);
    if (c.kind === 'drop') {
      say('drop');
      await lane.returnBall(h.id);
      return { kind: 'drop', ballId: h.id };
    }
    const v = releaseVelocity(bv, hs, spec.mass);
    if (Math.hypot(v.x, v.z) < 1.0) {           // the hand had stopped: it would roll a few cm. A let-go, not a throw.
      say('drop');
      await lane.returnBall(h.id);
      return { kind: 'drop', ballId: h.id };
    }
    if (c.kind === 'lofted') v.y = Math.max(0, bv.y);
    const pos = { x: THREE.MathUtils.clamp(h.s.p.x, -(HALF - spec.radius), HALF - spec.radius), y: Math.max(spec.radius, h.s.p.y), z: Math.min(h.s.p.z, 0.6) };
    const spin = spinFromAngular(h.ang, v);
    return launch(h.id, pos, v, spin, c.kind);
  }

  // ---------------- power mode (trigger / click / Space) ----------------
  const meter = ui.panel({
    w: 0.6, h: 0.14, ppm: 900, viewDist: 1.2, name: 'powerMeter',
    draw(g, W, H, p = 0) {
      ui.rr(g, 3, 3, W - 6, H - 6, 26); g.fillStyle = '#0a0f24'; g.fill();
      g.lineWidth = 5; g.strokeStyle = '#2ff3e0'; g.stroke();
      const x0 = 24, w = W - 48;
      const grd = g.createLinearGradient(x0 + w, 0, x0, 0);
      grd.addColorStop(0, '#2ff3e0'); grd.addColorStop(0.6, '#ffb43a'); grd.addColorStop(1, '#ff3fa4');
      g.fillStyle = '#1b2240'; g.fillRect(x0, H * 0.58, w, H * 0.26);
      g.fillStyle = grd; g.fillRect(x0 + w * (1 - p), H * 0.58, w * p, H * 0.26);    // fills right → left (RTL)
      g.fillStyle = '#fff';
      ui.fitText(g, 'החזיקו, ושחררו בכוח הרצוי', { x: x0, y: 6, w, h: H * 0.48, maxPx: 34, minPx: ui.minPx(900, 1.2), font: ui.FONT, weight: 700 });
    },
  });
  meter.mesh.visible = false; meter.mesh.material.transparent = false; meter.mesh.material.alphaTest = 0.5;
  engine.scene.add(meter.mesh);
  let charge = null;   // { t }

  async function selectPower(id, as = undefined, pointer = null) {
    if (busy() || held || lane.balls[id].returning) return false;
    if (!as && !hooks.canThrow(id)) { say('wait'); return false; }     // a bot's throw (as) is the host's job
    const selection = { id, mode: 'power', ready: false, as, pointer };
    held = selection;
    sound.click();
    const b = lane.balls[id];
    const from = b.mesh.position.clone(), to = new THREE.Vector3(aimState.x, 1.05, 0.1);
    await tween(450, k => { if (held === selection) b.mesh.position.lerpVectors(from, to, k); }, ease.inOut);
    if (held !== selection) return false;
    held.ready = true;
    meter.mesh.position.set(aimState.x - 0.42, 1.28, 0.15); meter.mesh.lookAt(0, 1.4, 1.2);
    meter.redraw(0); meter.mesh.visible = true;
    lane.aim(aimState.x, THREE.MathUtils.degToRad(aimState.deg), true);
    return true;
  }
  function startCharge(src = null) { if (held?.mode === 'power' && held.ready && !charge && !busy()) charge = { t: 0, src }; }
  const powerAt = t => 0.5 - 0.5 * Math.cos(2 * Math.PI * 0.8 * t);
  async function releaseCharge(src = null) {
    if (!charge || (charge.src && src && charge.src !== src)) return null;     // only the hand that charged ends it
    const p = powerAt(charge.t); charge = null;
    return throwPowerNow(p);
  }
  async function throwPowerNow(power, aim = aimState) {
    const h = held; if (!h || h.mode !== 'power') return null;
    held = null; meter.mesh.visible = false; lane.aim(0, 0, false);
    if (busy()) { await lane.returnBall(h.id); return { kind: 'busy', ballId: h.id }; }
    launching = true;
    const spec = SPEC[h.id], b = lane.balls[h.id];
    const pos = new THREE.Vector3(aim.x, spec.radius + 0.002, 0.2);
    const from = b.mesh.position.clone();
    await tween(220, k => b.mesh.position.lerpVectors(from, pos, k), ease.inOut);
    const speed = handRelease(powerToHandSpeed(power), spec.mass);
    const a = THREE.MathUtils.degToRad(aim.deg);
    return launch(h.id, { x: pos.x, y: pos.y, z: pos.z }, { x: Math.sin(a) * speed, y: 0, z: -Math.cos(a) * speed }, 0, 'throw', h.as);
  }
  function nudge(dx, ddeg) {
    aimState.x = THREE.MathUtils.clamp(aimState.x + dx, -0.4, 0.4);
    aimState.deg = THREE.MathUtils.clamp(aimState.deg + ddeg, -3, 3);
    if (held?.mode === 'power' && held.ready) {
      const b = lane.balls[held.id]; b.mesh.position.x = aimState.x;
      meter.mesh.position.x = aimState.x - 0.42;
      lane.aim(aimState.x, THREE.MathUtils.degToRad(aimState.deg), true);
    }
  }

  // desktop keys
  addEventListener('keydown', e => {
    if (engine.isXR() || e.repeat) return;
    if (e.code === 'Space') { e.preventDefault(); startCharge(); }
    if (e.code === 'ArrowLeft') nudge(-0.05, 0);
    if (e.code === 'ArrowRight') nudge(0.05, 0);
    if (e.code === 'ArrowUp') nudge(0, -0.5);
    if (e.code === 'ArrowDown') nudge(0, 0.5);
  });
  addEventListener('keyup', e => { if (e.code === 'Space' && !engine.isXR()) releaseCharge(); });
  // XR trigger while a power ball is ready: hold to charge, release to throw; the right stick aims
  for (const p of input.pointers) {
    p.ctrl.addEventListener('selectstart', () => { if (!p.source?.hand && !input.modal) startCharge(p); });
    p.ctrl.addEventListener('selectend', () => { if (!p.source?.hand) releaseCharge(p); });
    p.ctrl.addEventListener('disconnected', () => { if (held?.pointer === p || charge?.src === p) cancelHold(); });
  }
  let stickLatch = 0;
  function xrStick(dt) {
    if ((stickLatch -= dt) > 0 || held?.mode !== 'power') return;
    const ses = engine.renderer.xr.getSession?.(); if (!ses) return;
    for (const s of ses.inputSources) {
      const ax = s.gamepad?.axes; if (!ax || s.handedness !== 'right') continue;
      if (Math.abs(ax[2]) > 0.6) { nudge(Math.sign(ax[2]) * 0.05, 0); stickLatch = 0.18; }
      else if (Math.abs(ax[3]) > 0.6) { nudge(0, Math.sign(ax[3]) * 0.5); stickLatch = 0.18; }
    }
  }

  // register the rack balls: grip = swing, trigger/click = power
  for (const [id, b] of Object.entries(lane.balls)) {
    input.register(b.mesh, {
      grabbable: true, touchRadius: b.spec.radius,
      onGrab: (_obj, holder) => startSwing(id, holder, input.pointers.find(p => p.hand.anchor === holder || p.grip === holder)),
      onRelease: () => releaseSwing(),
      onCancel: () => cancelHold(),
      onSelect: (_obj, pointer) => selectPower(id, undefined, pointer),
    });
  }

  // ---------------- flight ----------------
  async function launch(id, pos, vel, spin, kind, as = undefined) {
    const spec = SPEC[id];
    if (!as && hooks.interceptLaunch({ ballId: id, pos, vel, spin })) { launching = false; await lane.returnBall(id); return { kind: 'sent', ballId: id }; }
    launching = true;
    const ok = await hooks.beforeLaunch({ ballId: id, as });
    if (!ok || flight || remote) {
      launching = false;
      say('busy');
      await lane.returnBall(id);
      return { kind: 'refused', ballId: id };
    }
    if (kind === 'lofted') say('lofted');
    radar.clear();
    lane.setActive(id);
    sim.launch({ ball: spec, pos, vel, spin });
    launchCount++;
    hooks.afterLaunch({ ballId: id, pos, vel, as });
    return new Promise(resolve => {
      flight = { id, kind, resolve, t: 0, landed: pos.y <= spec.radius + 0.02, crashed: false };
      launching = false;
    });
  }

  function updateFlight(dt) {
    const f = flight;
    const k = (ctx.timeScale ?? 1) * (ctx.auto ? 8 : 1);      // slow motion (duel collision) / fast-forward in tests
    sim.step(dt * k); f.t += dt * k;
    radar.measure(sim.gates());
    const s = sim.state();
    lane.applyState(s, f.id);
    hooks.onFrame(s, f.t);
    const r = SPEC[f.id].radius, v = sim.ballVelocity();
    const onFloor = s[1] <= r + 0.02 && s[2] > -18.2 && Math.abs(s[0]) < HALF + 0.3;
    if (!f.landed && onFloor) { f.landed = true; sound.thud(Math.min(1, Math.abs(v.y) / 3 + 0.4)); }
    sound.roll(onFloor ? Math.min(1, Math.hypot(v.x, v.z) / 9) : 0);
    if (!f.crashed && s[2] < -18.15) { f.crashed = true; sound.crash(Math.max(1, sim.pinsDown().length || 4)); }
    if (!sim.done()) return;
    sound.roll(0);
    const res = { kind: f.kind, pinsDown: sim.pinsDown(), gates: sim.gates(), ballId: f.id };
    flight = null; resetting = true;
    radar.show({ ...res, ...res.gates });
    hooks.onEnd(res, sim.state());
    if (res.pinsDown.length === 10 && res.kind === 'throw') { sound.strike(); say('strike', 2000); }
    for (const fn of resultFns) fn(res);
    f.resolve(res);
    scheduleReset(res.ballId);
  }

  // ---------------- one owner for lane resets (local and remote throws) ----------------
  function scheduleReset(ballId) {
    resetting = true; resetBall = ballId;
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => { resetTimer = null; resetLane(); }, ctx.auto ? 600 : RESET_AFTER_MS);
  }
  let resetP = null;
  function resetLane() {
    if (resetP) return resetP;
    const ballId = resetBall; resetBall = null;
    resetP = (async () => {
      await Promise.all([lane.resetPins(), ballId ? lane.returnBall(ballId) : null]);
      sim.reset();
      lane.applyState(sim.state(), null);
      resetting = false; resetP = null;
    })();
    return resetP;
  }
  /** Finish a pending reset right now (a new throw is coming). */
  async function flushReset() {
    if (resetTimer) { clearTimeout(resetTimer); resetTimer = null; return resetLane(); }
    if (resetP) return resetP;
    return null;
  }

  function cancelHold() {
    const h = held; held = null; charge = null;
    input.clearGrab(h?.pointer);
    meter.mesh.visible = false; lane.aim(0, 0, false);
    if (h) lane.returnBall(h.id);
  }
  engine.renderer.xr.addEventListener('sessionend', () => cancelHold());

  // ---------------- another player's throw, shown on this lane ----------------
  async function remoteBegin(ballId) {
    if (remote?.ball === ballId) return;
    await flushReset();
    if (held?.id === ballId) cancelHold();          // that ball is going down the lane: let go of it
    remote = { ball: ballId, last: performance.now() };
    lane.setActive(ballId);
    radar.clear();
  }
  function remoteFrame(s) {
    if (!remote) return;
    remote.last = performance.now();
    lane.applyState(s, remote.ball);
    if (s.length >= 84) hooks.onRemoteExtra(s);          // a duel: the second ball
  }
  function remoteEnd({ state, pinsDown, gates, kind = 'throw' }) {
    if (!remote) return;
    const ball = remote.ball; remote = null;
    if (state) { lane.applyState(state, ball); if (state.length >= 84) hooks.onRemoteExtra(state, true); }
    radar.show({ ...(gates || {}), pinsDown, kind, ballId: ball });
    sound.crash(Math.max(1, pinsDown.length));
    if (pinsDown.length === 10 && kind === 'throw') sound.strike();
    scheduleReset(ball);
  }
  function remoteCancel() {
    if (!remote) return null;
    const ball = remote.ball; remote = null;
    resetting = true; resetBall = ball;
    return resetLane();
  }

  engine.onFrame(dt => {
    if (held && !held.as && (input.modal || ctx.gameState?.eyes || !hooks.canThrow(held.id))) cancelHold();
    if (remote && performance.now() - remote.last > 3000) remoteCancel();     // the stream died: don't stay frozen
    if (held?.mode === 'swing') updateSwing(dt);
    if (charge) { charge.t += dt; meter.redraw(powerAt(charge.t)); }
    xrStick(dt);
    if (flight) updateFlight(dt);
  });

  return {
    hooks,
    onResult(fn) { resultFns.add(fn); return () => resultFns.delete(fn); },
    get busy() { return busy(); },
    get launched() { return launchCount > 0; },
    remoteBegin, remoteFrame, remoteEnd, remoteCancel, cancelHold, flushReset,
    get sim() { return sim; },
    /** Swap the lane physics (a tournament card: ice, moon, heavy pins). Only between throws. */
    setSim(next) { if (flight || launching) return false; sim = next; sim.reset(); lane.applyState(sim.state(), null); return true; },
    get remote() { return remote?.ball ?? null; },
    /** The server cancelled my throw (watchdog / lost turn): drop the flight and reset. */
    async cancelFlight() {
      if (!flight) return;
      const id = flight.id; flight.resolve({ kind: 'cancelled', ballId: id }); flight = null;
      sound.roll(0);
      resetting = true; resetBall = id;
      await resetLane();
    },
    /** Tests: a power throw straight away. */
    /** A power throw straight away (tests, and the lane host throwing for a bot: `as`). */
    async throwPower(power, ballId, aimDeg = 0, as = undefined) {
      const keep = { ...aimState };
      aimState.deg = aimDeg;
      if (!(await selectPower(ballId, as))) { Object.assign(aimState, keep); return { kind: 'busy' }; }
      const r = await throwPowerNow(power);
      if (as) Object.assign(aimState, keep);         // a bot's aim doesn't move the player's line
      return r;
    },
    /** Tests: pick up a ball with a virtual hand and let go with this ball velocity. */
    async releaseHeld(ballId, vel) {
      const hand = new THREE.Object3D(); hand.position.set(0.25, 0.75, 0.6); engine.scene.add(hand); hand.updateMatrixWorld();
      startSwing(ballId, hand, null);
      const r = await releaseSwing({ ballVel: vel, handSpeed: Math.hypot(vel.x, vel.z) });
      hand.removeFromParent();
      return r;
    },
  };
}
