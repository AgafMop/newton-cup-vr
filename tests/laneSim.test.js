import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadRapier, createLaneSim } from '../src/sim/laneSim.js';
import { FRAME_LEN } from '../src/net/protocol.js';
import { speedAfter } from '../src/game/model.js';

const R = await loadRapier();
const HEAVY = { mass: 7, radius: 0.109 }, LIGHT = { mass: 3, radius: 0.109 };
const DT = 1 / 72;

function run(sim, maxS = 16, each) {
  for (let t = 0; t < maxS && !sim.done(); t += DT) { sim.step(DT); each?.(); }
}
function roll({ surface = 'oil', ball = HEAVY, x = 0, speed = 7, spin = 0 } = {}) {
  const sim = createLaneSim(R, { surface });
  sim.reset();
  sim.launch({ ball, pos: { x, y: ball.radius, z: -0.5 }, vel: { x: 0, y: 0, z: -speed }, spin });
  return sim;
}

test('state is a frame of 77 floats', () => {
  const sim = createLaneSim(R);
  sim.reset();
  assert.equal(FRAME_LEN, 77);
  assert.equal(sim.state().length, 77);
});

test('untouched pins stay standing', () => {
  const sim = createLaneSim(R);
  sim.reset();
  for (let t = 0; t < 3; t += DT) sim.step(DT);
  assert.deepEqual(sim.pinsDown(), []);
});

test('a straight 7 m/s heavy ball through the middle knocks most pins', () => {
  const sim = roll();
  run(sim);
  assert.ok(sim.done(), 'finished');
  assert.ok(sim.pinsDown().length >= 6, `down ${sim.pinsDown()}`);
});

test('a gutter ball knocks nothing', () => {
  const sim = roll({ x: 0.6 });
  run(sim);
  assert.deepEqual(sim.pinsDown(), []);
});

test('oil: the speed at the pins matches the model within 3%', () => {
  const sim = roll({ speed: 6 });
  run(sim);
  const g = sim.gates();
  const want = speedAfter(6, 15.5, 'oil');
  assert.ok(Math.abs(g.atPins - want) / want < 0.03, `atPins ${g.atPins} vs ${want}`);
  assert.ok(Math.abs(g.release - speedAfter(6, 0.5, 'oil')) < 0.1, `release ${g.release}`);
});

test('a slow ball (4 m/s) that takes ~7 s to arrive is still counted after the pins settle', () => {
  const sim = roll({ speed: 4, x: 0.06 });
  run(sim, 20);
  assert.ok(sim.done());
  assert.ok(sim.pinsDown().length >= 3, `down ${sim.pinsDown()}`);
});

test('carpet: the ball stops halfway, no pins, and the throw ends', () => {
  const sim = roll({ surface: 'carpet', speed: 6 });
  let minZ = 0;
  run(sim, 9, () => { minZ = Math.min(minZ, sim.state()[2]); });
  assert.ok(minZ > -16, `rolled to ${minZ}`);
  assert.deepEqual(sim.pinsDown(), []);
  assert.ok(sim.done());
});

function deflection(ball, x) {
  const sim = roll({ ball, x });
  let before = null, after = null;
  run(sim, 9, () => {
    const z = sim.state()[2];
    if (!before && z < -17.9) before = sim.ballVelocity();
    if (!after && z < -19.0) after = sim.ballVelocity();
  });
  const ang = v => Math.atan2(v.x, -v.z);
  return Math.abs(ang(after) - ang(before)) * 180 / Math.PI;
}

test('pocket hit: the pins push a light ball off its line more than a heavy one (Newton 3)', () => {
  const offs = [0.05, 0.06, 0.07];
  const light = offs.reduce((s, x) => s + deflection(LIGHT, x), 0) / offs.length;
  const heavy = offs.reduce((s, x) => s + deflection(HEAVY, x), 0) / offs.length;
  assert.ok(light > heavy, `light ${light}° vs heavy ${heavy}°`);
});

function driftAt16(surface) {
  const sim = roll({ surface, speed: 7, spin: 20 });
  let drift = null;
  run(sim, 9, () => { const s = sim.state(); if (drift === null && s[2] < -16) drift = { x: s[0] }; });
  return drift.x;
}

test('spin hooks on a dry lane but not on ice', () => {
  assert.ok(Math.abs(driftAt16('ice')) < 0.06, 'ice');
  const dry = Math.abs(driftAt16('dry'));
  assert.ok(dry >= 0.25 && dry < 0.527, `dry ${dry}`);
});

test('duel: two balls together; each pin is credited to the ball that knocked it; a collision is noticed', () => {
  const sim = createLaneSim(R);
  sim.reset();
  sim.launch({ ball: HEAVY, pos: { x: -0.25, y: HEAVY.radius, z: -0.5 }, vel: { x: 0.25, y: 0, z: -7 } });
  sim.addBall({ ball: LIGHT, pos: { x: 0.25, y: LIGHT.radius, z: -0.5 }, vel: { x: -0.25, y: 0, z: -7 } });
  run(sim);
  assert.ok(sim.done());
  const by = sim.downBy();
  assert.equal(by.length, 2);
  assert.equal(by[0] + by[1], sim.pinsDown().length);
  assert.equal(sim.collided, true);
});

test('heavy pins (×3) are harder to knock down', () => {
  const light = roll({ x: 0.06 }); run(light);
  const heavy = createLaneSim(R, { pinMass: 4.6 }); heavy.reset();
  heavy.launch({ ball: HEAVY, pos: { x: 0.06, y: HEAVY.radius, z: -0.5 }, vel: { x: 0, y: 0, z: -7 } });
  run(heavy);
  assert.ok(heavy.pinsDown().length < light.pinsDown().length, `${heavy.pinsDown().length} vs ${light.pinsDown().length}`);
});
