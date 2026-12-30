// Puts the five smileys (smileys.js) in this lab: the controllers' tips and fingers touch them, the ray or the mouse picks from afar.
import * as THREE from 'three';
import { createSmileys } from './smileys.js';

/** Ask "how was it?" once. Resolves with 1–5, or null when nobody answers. `scope` (optional) ends it with the chapter. */
export async function askMood(ctx, theme, { scope, sound = () => {} } = {}) {
  if (ctx.auto && !ctx.params?.has('mood')) return null;                // the automatic tests play on (?mood: they stop here too)
  const { engine, input } = ctx, { renderer, camera, scene } = engine, v = () => new THREE.Vector3();
  const spots = Array.from({ length: 6 }, v), dir = v();
  const pulse = p => (s, ms) => { try { p.source?.gamepad?.hapticActuators?.[0]?.pulse(s, ms); } catch { /* no haptics */ } };
  function tips() {
    const out = [];
    input.pointers.forEach((p, i) => {
      if (!p.source || p.source.targetRayMode === 'gaze') return;
      const finger = p.source.hand && renderer.xr.getHand(i).joints?.['index-finger-tip'];
      const at = spots[i];
      if (finger?.visible) finger.getWorldPosition(at);
      else if (p.source.hand) return;
      else { p.ctrl.updateWorldMatrix(true, false); dir.set(0, 0, -1).transformDirection(p.ctrl.matrixWorld); at.setFromMatrixPosition(p.ctrl.matrixWorld).addScaledVector(dir, 0.045); }
      out.push({ at, pulse: pulse(p) });
    });
    return out;
  }
  const s = createSmileys(THREE, {
    scene, theme, tips, sound, isXR: engine.isXR, head: t => engine.headPosition(t), look: q => engine.headQuaternion(q),
    fov: () => ({ v: camera.fov, aspect: camera.aspect }),
  });
  for (const it of s.items) input.register(it.hit, { onSelect: () => s.pick(it.v), onHover: on => s.hover(it.v, on), noHighlight: true });
  const off = engine.onFrame(dt => s.frame(dt));
  let gone = false;
  const close = () => { if (gone) return; gone = true; off(); s.items.forEach(it => input.unregister(it.hit)); s.dispose(); };
  scope?.add(close); ctx.smileys = s;
  try { const p = s.ask(); return await (scope ? scope.guard(p) : p); } finally { close(); ctx.smileys = null; }
}
