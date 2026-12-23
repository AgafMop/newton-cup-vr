// How many pins fall for each push strength and direction (mean over small aim offsets), from the real lane physics.
// The green zone of the throw gauge (src/play/aimGuide.js) comes from this table.  Usage: node tools/throw-sweep.mjs [ballId] [surface]
import RAPIER from '@dimforge/rapier3d-compat';
import { createLaneSim } from '../src/sim/laneSim.js';
import { BALLS, handRelease, powerToHandSpeed } from '../src/game/model.js';
await RAPIER.init();
const only = process.argv[2], surface = process.argv[3] || 'oil';
const shot = (sim, b, p, x, deg) => {
  sim.reset(); const v = handRelease(powerToHandSpeed(p), b.mass), a = deg * Math.PI / 180;
  sim.launch({ ball: b, pos: { x, y: b.radius + 0.002, z: 0.2 }, vel: { x: Math.sin(a) * v, y: 0, z: -Math.cos(a) * v }, spin: 0 });
  for (let i = 0; i < 1500 && !sim.done(); i++) sim.step(1 / 60);
  return sim.pinsDown().length;
};
for (const b of BALLS.filter(b => !only || b.id === only)) {
  const sim = createLaneSim(RAPIER, { surface });
  const mean = f => { const xs = [0.02, 0.05, 0.08, 0.11].map(f); return (xs.reduce((a, c) => a + c, 0) / xs.length).toFixed(1); };
  console.log(b.id, surface, 'power 0..1:', [0, .15, .3, .45, .6, .75, .9, 1].map(p => mean(x => shot(sim, b, p, x, 0))).join(' '));
  console.log(b.id, surface, 'deg 0..3  :', [0, .25, .5, .75, 1, 1.5, 2, 3].map(d => mean(x => shot(sim, b, 0.75, x, d))).join(' '));
}
