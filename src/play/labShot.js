// Lab 3: the machine sends a lab ball (2/4/6/8 kg) at 7 m/s into the pocket. Slow motion at the hit with two equal
// force arrows; the ball's change of direction is measured (degrees). Runs its own sim; the lane's pins show it.
import * as THREE from 'three';
import { createLaneSim } from '../sim/laneSim.js';
import { LAB3_SPEED } from '../game/stages/lab3.js';
import { forceArrows } from './forceArrows.js';

let busy = Promise.resolve();

export function labShot(ctx, mass, { slowmo = true } = {}) {
  const run = busy.then(() => shot(ctx, mass, slowmo));
  busy = run.catch(() => {});
  return run;
}

async function shot(ctx, mass, slowmo) {
  const { engine, lane } = ctx;
  const R = 0.109;
  const sim = createLaneSim(ctx.R, {});
  sim.reset();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 20), new THREE.MeshPhysicalMaterial({ color: 0x9aa7c7, metalness: 0.85, roughness: 0.18, clearcoat: 1 }));
  engine.scene.add(ball);
  sim.launch({ ball: { mass, radius: R }, pos: { x: 0.06, y: R, z: -0.3 }, vel: { x: 0, y: 0, z: -LAB3_SPEED } });
  let before = null, after = null, arrows = null, slow = 0;
  const speedUp = ctx.auto ? 10 : 1;
  await new Promise(res => {
    const off = engine.onFrame(dt => {
      const z0 = sim.state()[2];
      if (slowmo && !arrows && z0 < -18.05) {
        if (ctx.gameState?.stage === 'lab3') ctx.radar.lab(['הכדור והפין', 'כוחות שווים בגודלם', 'בכיוונים מנוגדים']);
        const s = sim.state();
        arrows = forceArrows(ctx, new THREE.Vector3(s[7], 0.2, s[9] + 0.07));
        slow = ctx.auto ? 0.2 : 1.6;           // seconds of slow motion
      }
      const k = slow > 0 ? 0.2 : 1;
      if (slow > 0) slow -= dt;
      sim.step(dt * k * speedUp);
      const s = sim.state();
      ball.position.set(s[0], s[1], s[2]); ball.quaternion.set(s[3], s[4], s[5], s[6]);
      lane.applyState(s, null);
      if (!before && s[2] < -17.9) before = sim.ballVelocity();
      if (!after && s[2] < -19.0) after = sim.ballVelocity();
      if (sim.done()) { off(); res(); }
    });
  });
  const ang = v => Math.atan2(v.x, -v.z);
  const deflection = before && after ? Math.abs(ang(after) - ang(before)) * 180 / Math.PI : 0;
  const pins = sim.pinsDown().length;
  setTimeout(async () => {
    arrows?.dispose(); ball.removeFromParent(); ball.geometry.dispose(); sim.free();
    await lane.resetPins();
  }, ctx.auto ? 200 : 2500);
  return { deflection, pins };
}
