import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LANE, PIN, pinSpots, BALLS, SURFACES, GRAVITY, laneDecel, speedAfter, stopDistance,
  machineSpeed, handRelease, MAX_RELEASE, powerToHandSpeed, hookAccel,
} from '../src/game/model.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b}±${tol}, got ${a}`);

test('machine: same push, double mass → half the speed (Newton 2)', () => {
  assert.equal(machineSpeed(4), 6);
  assert.equal(machineSpeed(2), 12);
  assert.equal(machineSpeed(8), 3);
});

test('lane friction slows every mass at the same rate μg', () => {
  near(laneDecel('oil'), 0.392, 1e-9);
  assert.equal(laneDecel.length, 1, 'takes no mass (g has a default)');
});

test('speed after a distance and stopping distance', () => {
  near(speedAfter(6, 16, 'oil'), 4.843, 0.01);
  assert.equal(speedAfter(6, 16, 'carpet'), 0);
  near(stopDistance(6, 'carpet'), 12.24, 0.01);
  assert.ok(speedAfter(6, 18, 'ice') / 6 > 0.9);
});

test('surface order: ice < oil < dry < carpet', () => {
  const d = ['ice', 'oil', 'dry', 'carpet'].map(s => laneDecel(s));
  for (let i = 1; i < d.length; i++) assert.ok(d[i] > d[i - 1]);
  assert.deepEqual(Object.keys(SURFACES).sort(), ['carpet', 'dry', 'ice', 'oil']);
});

test('hand throw: a heavy ball comes out only moderately slower', () => {
  const r = handRelease(7, 2) / handRelease(7, 8);
  assert.ok(r >= 1.2 && r <= 1.35, `ratio ${r}`);
  assert.equal(handRelease(7, 5), 7);
});

test('hand throw: a tracking glitch is clamped to MAX_RELEASE', () => {
  assert.equal(MAX_RELEASE, 10);
  assert.equal(handRelease(30, 5), 10);
});

test('power meter maps 0..1 to 4.5..9 m/s, clamped (the weakest throw still reaches the pins on oil)', () => {
  assert.equal(powerToHandSpeed(0), 4.5);
  assert.equal(powerToHandSpeed(1), 9);
  assert.equal(powerToHandSpeed(2), 9);
  assert.equal(powerToHandSpeed(-1), 4.5);
  assert.ok(speedAfter(handRelease(powerToHandSpeed(0), 7), 18.3, 'oil') > 0);
});

test('spin needs friction to hook', () => {
  assert.ok(hookAccel('ice', 20) < 0.02);
  assert.ok(hookAccel('dry', 20) > 0.1);
  assert.equal(hookAccel('dry', -20), -hookAccel('dry', 20));
  assert.equal(hookAccel('dry', 100), hookAccel('dry', 20), 'clamped');
});

test('pin spots: real triangle, 0.3048 m apart', () => {
  const p = pinSpots();
  assert.equal(p.length, 10);
  assert.deepEqual(p.map(q => q.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  near(p[0].x, 0, 1e-9); near(p[0].z, -18.29, 1e-9);
  for (const id of [7, 8, 9, 10]) near(p[id - 1].z, -19.082, 0.001);
  const d12 = Math.hypot(p[1].x - p[0].x, p[1].z - p[0].z);
  const d23 = Math.hypot(p[2].x - p[1].x, p[2].z - p[1].z);
  near(d12, 0.3048, 0.001); near(d23, 0.3048, 0.001);
});

test('moon lane: weaker friction because g is smaller', () => {
  assert.ok(laneDecel('oil', GRAVITY.moon) < laneDecel('oil'));
  assert.equal(GRAVITY.earth, 9.8);
});

test('constants: lane, pin, rack balls', () => {
  assert.equal(LANE.length, 18.29); assert.equal(LANE.width, 1.0541); assert.equal(LANE.gutterW, 0.235);
  assert.equal(PIN.mass, 1.53); assert.equal(PIN.height, 0.381); assert.equal(PIN.maxR, 0.0605);
  assert.deepEqual(BALLS.map(b => [b.id, b.mass, b.radius, b.label]), [
    ['light-small', 3, 0.109, 'קל-קטן'], ['light-big', 3, 0.153, 'קל-ענק'],
    ['heavy-small', 7, 0.109, 'כבד-קטן'], ['heavy-big', 7, 0.153, 'כבד-ענק'],
  ]);
});
