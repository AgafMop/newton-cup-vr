// Two equal and opposite force arrows (Newton 3), shown in slow motion at a collision.
import * as THREE from 'three';

export function forceArrows(ctx, at, dir = new THREE.Vector3(0, 0, -1), { len = 0.38, label = 'אותו כוח בדיוק' } = {}) {
  const { engine, ui } = ctx;
  const g = new THREE.Group(); g.name = 'forceArrows';
  const d = dir.clone().setY(0).normalize();
  const mk = (from, to, color) => {
    const v = to.clone().sub(from), L = v.length();
    const a = new THREE.ArrowHelper(v.normalize(), from, L, color, 0.09, 0.06);
    a.line.material.linewidth = 3; a.line.material.toneMapped = false; a.cone.material.toneMapped = false;
    // a thick shaft (lines are 1px in WebGL)
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, L - 0.09, 10), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    shaft.position.copy(from).addScaledVector(v, (L - 0.09) / 2);
    shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
    g.add(a, shaft);
  };
  const c = at.clone(); c.y = Math.max(c.y, 0.25);
  mk(c.clone().addScaledVector(d, 0.02), c.clone().addScaledVector(d, 0.02 + len), new THREE.Color(0xff3fa4).multiplyScalar(1.6));   // on the pin, forward
  mk(c.clone().addScaledVector(d, -0.02), c.clone().addScaledVector(d, -0.02 - len), new THREE.Color(0x2ff3e0).multiplyScalar(1.6)); // on the ball, back
  const tag = ui.panel({
    w: 0.6, h: 0.13, ppm: 800, viewDist: 3, name: 'forceLabel', realWorld: true,
    draw(gc, W, H) { ui.rr(gc, 3, 3, W - 6, H - 6, 20); gc.fillStyle = 'rgba(10,8,24,0.9)'; gc.fill(); gc.fillStyle = '#ffffff'; ui.fitText(gc, label, { x: 10, y: 6, w: W - 20, h: H - 12, maxPx: 70, minPx: 20, font: ui.FONT, weight: 800 }); },
  });
  tag.mesh.position.copy(c).add(new THREE.Vector3(0, 0.32, 0)); tag.mesh.lookAt(0, 1.6, 1.2);
  g.add(tag.mesh);
  engine.scene.add(g);
  return { dispose() { g.removeFromParent(); tag.dispose(); } };
}
