// Holding and releasing a ball, pure math (no three). The ball is not glued to the hand: a spring with a
// capped force pulls it along, so a heavy ball lags behind (Newton 2, felt in the hand).
import { handRelease } from './model.js';

// A short, seated push controls the existing power meter. Measure wrist travel, not
// fingertip movement as the pinch opens. A stationary release or a pull back cancels.
export function createHandPush() {
  const samples = [];
  let originX;
  return (time, wrist) => {
    originX ??= wrist.x;
    samples.push({ time, x: wrist.x, z: wrist.z });
    while (samples.length > 1 && time - samples[0].time > 240) samples.shift();
    let start = samples[0], closest = start.z;
    for (const sample of samples) {
      if (sample.z >= start.z) start = sample;
      closest = Math.min(closest, sample.z);
    }
    const distance = start.z - wrist.z, elapsed = time - start.time;
    const speed = distance / Math.max(0.08, elapsed / 1000);
    const forward = distance >= 0.07 && elapsed >= 40 && wrist.z - closest < 0.025;
    const x = Math.max(-0.4, Math.min(0.4, 0.06 + wrist.x - originX));
    // A crooked push sends the ball a little to that side: 6° of slack, then an eighth of the angle.
    const slant = distance >= 0.03 ? Math.atan2(wrist.x - start.x, distance) * 180 / Math.PI : 0;
    const deg = Math.sign(slant) * Math.min(3, Math.max(0, Math.abs(slant) - 6) * 0.125);
    return { x, deg, live: distance >= 0.03 ? Math.min(1, speed / 1.6) : 0, power: forward ? Math.min(1, speed / 1.6) : null };
  };
}

export const HOLD = { k: 1200, c: 90, fMax: 260 };   // N/m, N·s/m, N — tuned in the headset later
const SUB = 1 / 240;                                  // integration substep (s)

/** One frame of the held ball. s = {p, v}; returns a new state. */
export function holdStep(s, handPos, handVel, mass, dt, g = 9.8) {
  let p = { ...s.p }, v = { ...s.v };
  const n = Math.max(1, Math.ceil(dt / SUB)), h = dt / n;
  for (let i = 0; i < n; i++) {
    let fx = HOLD.k * (handPos.x - p.x) + HOLD.c * (handVel.x - v.x);
    let fy = HOLD.k * (handPos.y - p.y) + HOLD.c * (handVel.y - v.y);
    let fz = HOLD.k * (handPos.z - p.z) + HOLD.c * (handVel.z - v.z);
    const f = Math.hypot(fx, fy, fz);
    if (f > HOLD.fMax) { const k = HOLD.fMax / f; fx *= k; fy *= k; fz *= k; }
    v = { x: v.x + (fx / mass) * h, y: v.y + (fy / mass - g) * h, z: v.z + (fz / mass) * h };
    p = { x: p.x + v.x * h, y: p.y + v.y * h, z: p.z + v.z * h };
  }
  return { p, v };
}

/** Average velocity over the last `windowMs` of pushed positions. */
export function createVelocityTracker(windowMs = 80) {
  const buf = [];
  return {
    push(tMs, pos) {
      buf.push({ t: tMs, x: pos.x, y: pos.y, z: pos.z });
      while (buf.length > 2 && buf[buf.length - 1].t - buf[1].t >= windowMs) buf.shift();
    },
    velocity() {
      if (buf.length < 2) return { x: 0, y: 0, z: 0 };
      const a = buf[0], b = buf[buf.length - 1], dt = (b.t - a.t) / 1000;
      if (dt <= 0) return { x: 0, y: 0, z: 0 };
      return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt, z: (b.z - a.z) / dt };
    },
    clear() { buf.length = 0; },
  };
}

const MIN_THROW = 1.0, LOFT = 0.9;     // ball bottom above the floor: standing players release near the hip
/** What a release was: a let-go (drop), a ball thrown too high (lofted), or a throw. */
export function classifyRelease(ballVel, ballPos, radius) {
  const speed = Math.hypot(ballVel.x, ballVel.z);
  if (speed < MIN_THROW || ballVel.z >= 0) return { kind: 'drop', speed };
  if (ballPos.y - radius > LOFT) return { kind: 'lofted', speed };
  return { kind: 'throw', speed };
}

/** Launch velocity: where the ball was heading (horizontally), as fast as the hand model allows. */
export function releaseVelocity(ballVel, handSpeed, mass) {
  const h = Math.hypot(ballVel.x, ballVel.z) || 1;
  const s = handRelease(handSpeed, mass);
  return { x: (ballVel.x / h) * s, y: 0, z: (ballVel.z / h) * s };
}

/** Spin (rad/s) = the wrist's angular velocity around the throw direction. */
export function spinFromAngular(angVel, dir) {
  const n = Math.hypot(dir.x, dir.y, dir.z) || 1;
  return (angVel.x * dir.x + angVel.y * dir.y + angVel.z * dir.z) / n;
}
