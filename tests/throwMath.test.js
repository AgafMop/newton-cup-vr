import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOLD, holdStep, createVelocityTracker, classifyRelease, releaseVelocity, spinFromAngular, createHandPush } from '../src/game/throwMath.js';

test('a pinch needs a recent forward push, not a tap, jitter, pullback or a stale pose', () => {
  const push = createHandPush();
  assert.equal(push(0, { x: -0.2, z: 0 }).power, null);
  assert.equal(push(30, { x: -0.2, z: -0.01 }).power, null);
  assert.equal(push(130, { x: -0.2, z: 0.1 }).power, null);
  assert.equal(push(160, { x: -0.2, z: 0 }).power, null);
  const shot = push(260, { x: -0.1, z: -0.09 });
  assert.ok(shot.power > 0.8 && shot.power <= 1);
  assert.ok(Math.abs(shot.x - 0.16) < 1e-6);
  assert.equal(push(285, { x: -0.1, z: -0.04 }).power, null);
  assert.equal(push(570, { x: -0.1, z: -0.4 }).power, null);
});

const hold = (p = { x: 0, y: 1, z: 0 }) => ({ p: { ...p }, v: { x: 0, y: 0, z: 0 } });

function sagAfterOneSecond(mass) {
  let s = hold();
  const hand = { x: 0, y: 1, z: 0 }, still = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 72; i++) s = holdStep(s, hand, still, mass, 1 / 72);
  return hand.y - s.p.y;
}

test('a held ball sags a little under its weight, a heavy one more', () => {
  assert.ok(HOLD.k > 0 && HOLD.c > 0 && HOLD.fMax > 0);
  const s7 = sagAfterOneSecond(7), s3 = sagAfterOneSecond(3);
  assert.ok(s7 > 0 && s7 < 0.07, `7 kg sag ${s7}`);
  assert.ok(s3 < s7, `3 kg sag ${s3} < ${s7}`);
});

function maxLag(mass) {
  let s = hold({ x: 0, y: 1, z: 0 });
  const hand = { x: 0, y: 1, z: 0 };
  let lag = 0, v = 0;
  const dt = 1 / 72;
  for (let t = 0; t < 0.4; t += dt) {
    v = Math.min(7, v + (7 / 0.4) * dt);        // the hand speeds up to 7 m/s toward the pins
    hand.z -= v * dt;
    s = holdStep(s, hand, { x: 0, y: 0, z: -v }, mass, dt);
    lag = Math.max(lag, Math.hypot(s.p.x - hand.x, s.p.z - hand.z));
  }
  return lag;
}

test('the same swing: a heavy ball lags behind the hand more (inertia)', () => {
  const l7 = maxLag(7), l3 = maxLag(3);
  assert.ok(l7 >= 1.5 * l3, `lag 7 kg ${l7} vs 3 kg ${l3}`);
});

test('holdStep stays stable at a long frame (dt 0.05)', () => {
  let s = hold();
  for (let i = 0; i < 40; i++) s = holdStep(s, { x: 0.3, y: 1.2, z: -0.2 }, { x: 0, y: 0, z: 0 }, 7, 0.05);
  assert.ok(Math.hypot(s.p.x - 0.3, s.p.y - 1.2, s.p.z + 0.2) < 0.1);
});

test('velocity tracker averages over the last 80 ms', () => {
  const tr = createVelocityTracker(80);
  for (let t = 0; t <= 300; t += 11) tr.push(t, { x: 0, y: 0, z: -5 * t / 1000 });
  const v = tr.velocity();
  assert.ok(Math.abs(v.z + 5) < 0.05, `vz ${v.z}`);
  assert.ok(Math.abs(v.x) < 1e-9);
});

test('classifyRelease: backward or slow is a drop, high is lofted, else a throw', () => {
  const low = { x: 0, y: 0.2, z: 0 };
  assert.equal(classifyRelease({ x: 0, y: 0, z: 2 }, low, 0.109).kind, 'drop');
  assert.equal(classifyRelease({ x: 0, y: 0, z: -0.5 }, low, 0.109).kind, 'drop');
  assert.equal(classifyRelease({ x: 0, y: 0, z: -6 }, low, 0.109).kind, 'throw');
  // standing students release around knee-to-hip height: that is a normal throw; overhand (ball bottom > 0.9 m) is lofted
  assert.equal(classifyRelease({ x: 0, y: 0, z: -6 }, { x: 0, y: 0.75, z: 0 }, 0.109).kind, 'throw');
  assert.equal(classifyRelease({ x: 0, y: 0, z: -6 }, { x: 0, y: 1.1, z: 0 }, 0.109).kind, 'lofted');
  assert.equal(classifyRelease({ x: 0, y: 0, z: -6 }, low, 0.109).speed, 6);
});

test('releaseVelocity: horizontal direction of the ball, magnitude from the hand model', () => {
  const v = releaseVelocity({ x: 0, y: -3, z: -4 }, 7, 5);
  assert.equal(v.y, 0);
  assert.ok(Math.abs(Math.hypot(v.x, v.z) - 7) < 1e-9);
  assert.ok(v.z < 0);
});

test('spin: wrist rotation around the throw direction, signed', () => {
  assert.equal(spinFromAngular({ x: 0, y: 0, z: -10 }, { x: 0, y: 0, z: -1 }), 10);
  assert.equal(spinFromAngular({ x: 0, y: 0, z: 10 }, { x: 0, y: 0, z: -1 }), -10);
  assert.equal(spinFromAngular({ x: 5, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }), 0);
});
