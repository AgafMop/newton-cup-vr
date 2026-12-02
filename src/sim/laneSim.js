// One lane's physics (Rapier, no three). The ball's travel down the lane follows the science model
// (friction μg, hook from spin); Rapier handles the pins, the gutters and every collision.
import { LANE, PIN, pinSpots, GRAVITY, laneDecel, hookAccel } from '../game/model.js';
import { FRAME_LEN, DUEL_FRAME_LEN } from '../net/protocol.js';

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
export const MAX_T = 14;                                // a slow ball takes ~7 s to arrive; the server watchdog waits longer
const HALF_W = LANE.width / 2;
const DECK_END = -LANE.length - 3 * 0.264 - 0.3;      // back edge of the pin deck (≈ −19.38)
const PIT_Z = -21;
const GATE1 = -1, GATE2 = -16.5;
const MODEL_END = -18.0;                                // past here the pins' world takes over
const TILT_DOWN = Math.cos(Math.PI / 4);
const G_BALL = 0x0001, G_PIN = 0x0002, G_WORLD = 0x0004;
const groups = (member, filter) => (member << 16) | filter;

export function createLaneSim(R, { surface = 'oil', g = GRAVITY.earth, pinMass = PIN.mass } = {}) {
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
  const pinDensity = pinMass / volume;
  const spots = pinSpots();
  const pins = spots.map(sp => {
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(sp.x, 0, sp.z)
      .setCanSleep(true).setAngularDamping(0.2).setLinearDamping(0.05));
    for (const [hh, r, y] of [[0.125, 0.055, 0.125], [0.065, 0.03, 0.315]]) {
      world.createCollider(R.ColliderDesc.cylinder(hh, r).setTranslation(0, y, 0).setDensity(pinDensity)
        .setFriction(0.4).setFrictionCombineRule(R.CoefficientCombineRule.Max)   // pins grip the deck (and tip), the ball (Min) does not
        .setRestitution(0.45).setCollisionGroups(groups(G_PIN, G_BALL | G_PIN | G_WORLD)), body);
    }
    return { id: sp.id, body, home: sp };
  });

  // balls[0] is the thrown ball (gates, velocity); a duel adds a second one with addBall()
  let balls = [];
  let gates = { release: null, atPins: null };
  let acc = 0, t = 0, stillFor = 0, ballDoneFor = 0, finished = false, collided = false;
  let owners = new Array(10).fill(null);           // which ball knocked each pin (first touch, chains follow)
  const out = new Float32Array(FRAME_LEN), out2 = new Float32Array(DUEL_FRAME_LEN);

  function removeBalls() { for (const b of balls) world.removeRigidBody(b.body); balls = []; }

  function reset() {
    removeBalls();
    for (const p of pins) {
      p.body.setTranslation({ x: p.home.x, y: 0, z: p.home.z }, true);
      p.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      p.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    gates = { release: null, atPins: null };
    acc = 0; t = 0; stillFor = 0; ballDoneFor = 0; finished = false; collided = false;
    owners = new Array(10).fill(null);
  }

  function makeBall({ ball: spec, pos, vel, spin: sp = 0 }) {
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z)
      .setLinvel(vel.x, vel.y, vel.z).setCcdEnabled(true).setCanSleep(false));
    const vol = (4 / 3) * Math.PI * spec.radius ** 3;
    const col = world.createCollider(R.ColliderDesc.ball(spec.radius).setDensity(spec.mass / vol)
      .setFriction(0.2).setFrictionCombineRule(R.CoefficientCombineRule.Min).setRestitution(0.1)
      .setCollisionGroups(groups(G_BALL, G_BALL | G_PIN | G_WORLD)), body);
    return { body, col, spec, spin: sp, inGutter: false, lastZ: pos.z };
  }

  function launch(opts) {
    removeBalls();
    balls.push(makeBall(opts));
    t = 0; stillFor = 0; ballDoneFor = 0; finished = false; collided = false;
    gates = { release: null, atPins: null };
    owners = new Array(10).fill(null);
  }
  /** A second ball in the same throw (the duel). Returns its index. */
  function addBall(opts) { balls.push(makeBall(opts)); return balls.length - 1; }

  const hspeed = v => Math.hypot(v.x, v.z);

  function modelStep() {
    balls.forEach((b, i) => {
      const p = b.body.translation(), v = b.body.linvel(), r = b.spec.radius;
      if (i === 0) {     // gates (speed read from the sim, as a real radar would)
        if (gates.release === null && b.lastZ > GATE1 && p.z <= GATE1) gates.release = hspeed(v);
        if (gates.atPins === null && b.lastZ > GATE2 && p.z <= GATE2) gates.atPins = hspeed(v);
      }
      b.lastZ = p.z;
      // into the gutter: from now on it can't touch the pins
      if (!b.inGutter && Math.abs(p.x) > HALF_W && p.z > DECK_END) {
        b.inGutter = true;
        b.col.setCollisionGroups(groups(G_BALL, G_WORLD));
      }
      const onLane = !b.inGutter && p.z > MODEL_END && p.y <= r + 0.01 && Math.abs(p.x) <= HALF_W;
      if (!onLane) return;
      const s = hspeed(v);
      if (s < 1e-3) { b.body.setLinvel({ x: 0, y: v.y, z: 0 }, true); return; }
      const ux = v.x / s, uz = v.z / s;
      const dv = Math.min(s, laneDecel(surface, g) * STEP);     // friction slows, never reverses
      const a = hookAccel(surface, b.spin, g) * STEP;           // spin + friction push sideways
      // perpendicular to the motion, (−uz, ux): +x when rolling toward −z
      const nvx = v.x - ux * dv - uz * a;
      const nvz = v.z - uz * dv + ux * a;
      b.body.setLinvel({ x: nvx, y: v.y, z: nvz }, true);
      b.body.setAngvel({ x: nvz / r, y: 0, z: -nvx / r }, true);  // rolling, for the look
    });
  }

  // who knocked each pin: when a pin starts moving, the nearest ball (or an already-moving owned pin) gets it
  function trackOwners() {
    if (!balls.length) return;
    if (balls.length > 1 && !collided) {
      const a = balls[0], b = balls[1], pa = a.body.translation(), pb = b.body.translation();
      if (Math.hypot(pa.x - pb.x, pa.y - pb.y, pa.z - pb.z) < a.spec.radius + b.spec.radius + 0.01) collided = true;
    }
    pins.forEach((q, k) => {
      if (owners[k] !== null) return;
      const v = q.body.linvel(); if (Math.hypot(v.x, v.y, v.z) < 0.15) return;
      const p = q.body.translation();
      let best = null, bd = 0.4;
      balls.forEach((b, i) => { const bp = b.body.translation(); const d = Math.hypot(bp.x - p.x, bp.z - p.z) - b.spec.radius; if (d < bd) { bd = d; best = i; } });
      if (best === null) pins.forEach((o, j) => { if (owners[j] === null || j === k) return; const op = o.body.translation(); const d = Math.hypot(op.x - p.x, op.z - p.z); if (d < bd + 0.1) { bd = d; best = owners[j]; } });
      owners[k] = best ?? 0;
    });
  }

  function ballDone() {
    return balls.every(b => {
      const p = b.body.translation(), v = b.body.linvel();
      return p.z < -19.5 || p.y < -0.3 || (hspeed(v) < 0.05 && Math.abs(v.y) < 0.05);
    });
  }
  function settled() {
    if (!ballDone()) return false;
    // standing pins must be still; pins already down may still roll a little (a round pin rolls), pins in the pit don't count
    return pins.every(q => {
      const p = q.body.translation(), v = q.body.linvel(), w = q.body.angvel();
      if (p.y < -0.2 || p.z < DECK_END || Math.abs(p.x) > HALF_W) return true;     // in the pit or a gutter
      if (isDown(q)) return hspeed(v) < 0.3 && Math.abs(v.y) < 0.3;
      return hspeed(v) < 0.03 && Math.abs(v.y) < 0.03 && Math.hypot(w.x, w.y, w.z) < 0.1;
    });
  }

  function step(dt) {
    acc += Math.min(dt, 0.5);                 // up to 60 substeps a frame (fast-forward in tests)
    while (acc >= STEP) {
      acc -= STEP;
      modelStep();
      world.step();
      if (balls.length && !finished) {
        trackOwners();
        t += STEP;
        stillFor = settled() ? stillFor + STEP : 0;
        ballDoneFor = ballDone() ? ballDoneFor + STEP : 0;
        // done: everything still for 1.5 s, or 4 s after the ball stopped (a pin rocking on the deck edge), or the cap
        if (stillFor >= 1.5 || ballDoneFor >= 4 || t >= MAX_T) finished = true;
      }
    }
  }

  function state() {
    const put = (i, b) => {
      const p = b.translation(), q = b.rotation();
      out[i] = p.x; out[i + 1] = p.y; out[i + 2] = p.z; out[i + 3] = q.x; out[i + 4] = q.y; out[i + 5] = q.z; out[i + 6] = q.w;
    };
    if (balls[0]) put(0, balls[0].body); else { out.fill(0, 0, 7); out[1] = -10; out[6] = 1; }
    pins.forEach((q, k) => put(7 + k * 7, q.body));
    if (balls.length < 2) return out;
    out2.set(out);                                            // the 77 floats, then ball 2
    const p = balls[1].body.translation(), q = balls[1].body.rotation();
    out2[77] = p.x; out2[78] = p.y; out2[79] = p.z; out2[80] = q.x; out2[81] = q.y; out2[82] = q.z; out2[83] = q.w;
    return out2;
  }

  function isDown(q) {
    const r = q.body.rotation(), p = q.body.translation();
    const upY = 1 - 2 * (r.x * r.x + r.z * r.z);               // y of the pin's up axis
    return upY < TILT_DOWN || p.y < -0.05 || p.z < DECK_END || Math.abs(p.x) > HALF_W + 0.02;
  }
  const pinsDown = () => pins.filter(isDown).map(q => q.id);

  return {
    reset, launch, addBall, step, state, pinsDown,
    gates: () => ({ ...gates }),
    done: () => finished,
    ballVelocity: (i = 0) => (balls[i] ? { ...balls[i].body.linvel() } : { x: 0, y: 0, z: 0 }),
    /** Position + rotation of ball i (the duel's second ball). */
    ballPose(i) { const b = balls[i]; if (!b) return null; return { p: b.body.translation(), q: b.body.rotation() }; },
    /** Pins down per ball (duel scoring) and whether the balls touched. */
    downBy: () => { const d = pinsDown(); return balls.map((_, i) => d.filter(id => owners[id - 1] === i).length); },
    get collided() { return collided; },
    free() { world.free(); },
    get surface() { return surface; },
  };
}
