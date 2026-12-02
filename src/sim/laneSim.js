// One lane's physics (Rapier, no three). The ball's travel down the lane follows the science model
// (friction μg, hook from spin); Rapier handles the pins, the gutters and every collision.
import { LANE, PIN, pinSpots, GRAVITY, laneDecel, hookAccel } from '../game/model.js';
import { FRAME_LEN } from '../net/protocol.js';

let rapierP = null;
/** Load and initialise Rapier once (the same specifier works in Node and through the browser import map). */
export function loadRapier() {
  if (!rapierP) rapierP = import('@dimforge/rapier3d-compat').then(async m => {
    const R = m.default ?? m;
    await R.init();
    return R;
  });
  return rapierP;
}

const STEP = 1 / 120;
const HALF_W = LANE.width / 2;
const DECK_END = -LANE.length - 3 * 0.264 - 0.3;      // back edge of the pin deck (≈ −19.38)
const PIT_Z = -21;
const GATE1 = -1, GATE2 = -16.5;
const MODEL_END = -18.0;                                // past here the pins' world takes over
const TILT_DOWN = Math.cos(Math.PI / 4);
const G_BALL = 0x0001, G_PIN = 0x0002, G_WORLD = 0x0004;
const groups = (member, filter) => (member << 16) | filter;

export function createLaneSim(R, { surface = 'oil', g = GRAVITY.earth } = {}) {
  const world = new R.World({ x: 0, y: -g, z: 0 });
  world.timestep = STEP;
  const fixed = world.createRigidBody(R.RigidBodyDesc.fixed());
  const box = (hx, hy, hz, x, y, z, fric = 0.3) => world.createCollider(
    R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(fric)
      .setCollisionGroups(groups(G_WORLD, G_BALL | G_PIN)), fixed);

  // lane + pin deck (frictionless for the ball: the model applies friction), approach behind the foul line
  const zA = 2, zB = DECK_END, len = zA - zB;
  box(HALF_W, 0.05, len / 2, 0, -0.05, (zA + zB) / 2, 0);
  // gutters: lower floor and outer walls, running to the pit
  const GW = LANE.gutterW, gx = HALF_W + GW / 2;
  for (const s of [-1, 1]) {
    box(GW / 2, 0.05, len / 2, s * gx, -0.14, (zA + zB) / 2, 0.3);
    box(0.03, 0.3, len / 2, s * (HALF_W + GW + 0.03), 0.1, (zA + zB) / 2);
    box(0.03, 0.4, (zB - PIT_Z) / 2 + 0.5, s * (HALF_W + GW + 0.03), 0.1, (zB + PIT_Z) / 2);   // kickbacks by the pit
  }
  // pit floor + back curtain
  box(1.2, 0.05, (zB - PIT_Z) / 2, 0, -0.6, (zB + PIT_Z) / 2);
  box(1.2, 0.8, 0.05, 0, 0, PIT_Z);

  // pins: compound body (belly + neck), 1.53 kg
  const volume = Math.PI * 0.055 ** 2 * 0.25 + Math.PI * 0.03 ** 2 * 0.13;
  const pinDensity = PIN.mass / volume;
  const spots = pinSpots();
  const pins = spots.map(sp => {
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(sp.x, 0, sp.z)
      .setCanSleep(true).setAngularDamping(0.2).setLinearDamping(0.05));
    for (const [hh, r, y] of [[0.125, 0.055, 0.125], [0.065, 0.03, 0.315]]) {
      world.createCollider(R.ColliderDesc.cylinder(hh, r).setTranslation(0, y, 0).setDensity(pinDensity)
        .setFriction(0.35).setRestitution(0.45).setCollisionGroups(groups(G_PIN, G_BALL | G_PIN | G_WORLD)), body);
    }
    return { id: sp.id, body, home: sp };
  });

  let ball = null, ballCol = null, ballSpec = null, spin = 0, inGutter = false;
  let gates = { release: null, atPins: null }, lastZ = 0;
  let acc = 0, t = 0, stillFor = 0, finished = false;
  const out = new Float32Array(FRAME_LEN);

  function reset() {
    if (ball) { world.removeRigidBody(ball); ball = null; ballCol = null; }
    for (const p of pins) {
      p.body.setTranslation({ x: p.home.x, y: 0, z: p.home.z }, true);
      p.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      p.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    gates = { release: null, atPins: null };
    inGutter = false; acc = 0; t = 0; stillFor = 0; finished = false;
  }

  function launch({ ball: spec, pos, vel, spin: sp = 0 }) {
    if (ball) world.removeRigidBody(ball);
    ballSpec = spec; spin = sp;
    ball = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z)
      .setLinvel(vel.x, vel.y, vel.z).setCcdEnabled(true).setCanSleep(false));
    const vol = (4 / 3) * Math.PI * spec.radius ** 3;
    ballCol = world.createCollider(R.ColliderDesc.ball(spec.radius).setDensity(spec.mass / vol)
      .setFriction(0.2).setFrictionCombineRule(R.CoefficientCombineRule.Min).setRestitution(0.1)
      .setCollisionGroups(groups(G_BALL, G_PIN | G_WORLD)), ball);
    lastZ = pos.z; t = 0; stillFor = 0; finished = false; inGutter = false;
    gates = { release: null, atPins: null };
  }

  const hspeed = v => Math.hypot(v.x, v.z);

  function modelStep() {
    if (!ball) return;
    const p = ball.translation(), v = ball.linvel(), r = ballSpec.radius;
    // gates (speed read from the sim, as a real radar would)
    if (gates.release === null && lastZ > GATE1 && p.z <= GATE1) gates.release = hspeed(v);
    if (gates.atPins === null && lastZ > GATE2 && p.z <= GATE2) gates.atPins = hspeed(v);
    lastZ = p.z;
    // into the gutter: from now on it can't touch the pins
    if (!inGutter && Math.abs(p.x) > HALF_W && p.z > DECK_END) {
      inGutter = true;
      ballCol.setCollisionGroups(groups(G_BALL, G_WORLD));
    }
    const onLane = !inGutter && p.z > MODEL_END && p.y <= r + 0.01 && Math.abs(p.x) <= HALF_W;
    if (!onLane) return;
    const s = hspeed(v);
    if (s < 1e-3) { ball.setLinvel({ x: 0, y: v.y, z: 0 }, true); return; }
    const ux = v.x / s, uz = v.z / s;
    const dv = Math.min(s, laneDecel(surface, g) * STEP);     // friction slows, never reverses
    const a = hookAccel(surface, spin, g) * STEP;             // spin + friction push sideways
    // perpendicular to the motion, (−uz, ux): +x when rolling toward −z
    const nvx = v.x - ux * dv - uz * a;
    const nvz = v.z - uz * dv + ux * a;
    ball.setLinvel({ x: nvx, y: v.y, z: nvz }, true);
    ball.setAngvel({ x: nvz / r, y: 0, z: -nvx / r }, true);  // rolling, for the look
  }

  function settled() {
    if (!ball) return true;
    const p = ball.translation(), v = ball.linvel();
    const ballDone = p.z < -19.5 || p.y < -0.3 || (hspeed(v) < 0.05 && Math.abs(v.y) < 0.05);
    if (!ballDone) return false;
    return pins.every(q => hspeed(q.body.linvel()) < 0.03 && Math.abs(q.body.linvel().y) < 0.03
      && Math.hypot(q.body.angvel().x, q.body.angvel().y, q.body.angvel().z) < 0.1);
  }

  function step(dt) {
    acc += Math.min(dt, 0.1);
    while (acc >= STEP) {
      acc -= STEP;
      modelStep();
      world.step();
      if (ball && !finished) {
        t += STEP;
        stillFor = settled() ? stillFor + STEP : 0;
        if (stillFor >= 1.5 || t >= 8) finished = true;
      }
    }
  }

  function state() {
    const put = (i, b) => {
      const p = b.translation(), q = b.rotation();
      out[i] = p.x; out[i + 1] = p.y; out[i + 2] = p.z; out[i + 3] = q.x; out[i + 4] = q.y; out[i + 5] = q.z; out[i + 6] = q.w;
    };
    if (ball) put(0, ball); else { out.fill(0, 0, 7); out[1] = -10; out[6] = 1; }
    pins.forEach((q, k) => put(7 + k * 7, q.body));
    return out;
  }

  function pinsDown() {
    return pins.filter(q => {
      const r = q.body.rotation(), p = q.body.translation();
      const upY = 1 - 2 * (r.x * r.x + r.z * r.z);             // y of the pin's up axis
      return upY < TILT_DOWN || p.y < -0.05 || p.z < DECK_END || Math.abs(p.x) > HALF_W + 0.02;
    }).map(q => q.id);
  }

  return {
    reset, launch, step, state, pinsDown,
    gates: () => ({ ...gates }),
    done: () => finished,
    ballVelocity: () => (ball ? { ...ball.linvel() } : { x: 0, y: 0, z: 0 }),
    get surface() { return surface; },
  };
}
