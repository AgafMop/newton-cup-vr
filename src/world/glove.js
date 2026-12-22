// A bowler's glove: palm, four curled fingers, a thumb and a cuff, merged into two pieces (leather, cuff).
// Local frame = the controller grip: fingers point along -z, the back of the hand is +y. side: -1 left, +1 right.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const cache = {};
function pieces(side) {
  if (cache[side]) return cache[side];
  const m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(m.compose(new THREE.Vector3(x * side, y, z), q.setFromEuler(e.set(rx, ry * side, rz * side)), one));
  const seg = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10).rotateX(Math.PI / 2);
  const parts = [at(new THREE.SphereGeometry(1, 18, 12).scale(0.042, 0.021, 0.05), 0, 0, 0.012)];
  [-0.029, -0.010, 0.010, 0.028].forEach((x, i) => {
    const l = [0.026, 0.031, 0.029, 0.021][i], z = -0.03 + Math.abs(i - 1.4) * 0.003;
    parts.push(at(seg(0.0102, l), x, 0.001, z - l * 0.35, -0.28), at(seg(0.0094, l * 0.72), x, -0.0165, z - l * 1.05, -1.0), at(seg(0.0088, l * 0.4), x, -0.037, z - l * 1.05, -1.9));
  });
  parts.push(at(seg(0.0122, 0.03), -0.042, -0.006, -0.004, -0.3, 0.75), at(seg(0.0108, 0.02), -0.053, -0.017, -0.033, -0.5, 0.2));
  const cuff = mergeGeometries([at(new THREE.CylinderGeometry(0.031, 0.036, 0.034, 20).rotateX(Math.PI / 2).scale(1, 0.78, 1), 0, 0, 0.066), at(new THREE.TorusGeometry(0.035, 0.0045, 8, 24).scale(1, 0.78, 1), 0, 0, 0.084)]);
  return (cache[side] = { hand: mergeGeometries(parts), cuff });
}

export function createGlove(side = 1, color = '#c23a2c') {
  const { hand, cuff } = pieces(side), g = new THREE.Group();
  g.add(new THREE.Mesh(hand, new THREE.MeshStandardMaterial({ color: 0xf0e2c6, roughness: 0.62 })), new THREE.Mesh(cuff, new THREE.MeshStandardMaterial({ color, roughness: 0.5 })));
  return g;
}
