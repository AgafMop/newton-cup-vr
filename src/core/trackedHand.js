// WebXR joints are in rig space. A single instanced mesh draws a soft glove per hand.
import * as THREE from 'three';

const fingers = ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'].map(name =>
  ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip']
    .filter(part => !(name === 'thumb' && part === 'phalanx-intermediate')).map(part => name + '-' + part));
const ivory = new THREE.Color('#fff1dc'), mint = new THREE.Color('#55ffde'), navy = new THREE.Color('#35305d');
const axis = new THREE.Vector3(0, 1, 0);

export function trackedHand(hand) {
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8),
    new THREE.MeshStandardMaterial({ roughness: 0.52 }), 24);
  mesh.name = 'trackedGlove';
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const anchor = new THREE.Object3D(), transform = new THREE.Object3D(), dir = new THREE.Vector3();
  hand.add(mesh, anchor);
  let pinching = false, armed = false, n = 0;
  function part(color) {
    transform.updateMatrix();
    mesh.setMatrixAt(n, transform.matrix);
    mesh.setColorAt(n++, color);
  }
  function hide() {
    mesh.visible = false;
    armed = pinching = false;
  }
  hide();

  function update() {
    const joints = hand.joints;
    const wrist = joints.wrist, thumb = joints['thumb-tip'], index = joints['index-finger-tip'];
    if (!hand.visible || !wrist?.visible || !thumb?.visible || !index?.visible) {
      hide();
      return false;
    }
    mesh.visible = true;
    const gap = thumb.position.distanceTo(index.position);
    if (gap >= 0.031) { armed = true; pinching = false; }
    else if (armed && gap <= 0.019) pinching = true;
    anchor.position.lerpVectors(thumb.position, index.position, 0.5);
    anchor.quaternion.copy(wrist.quaternion);

    n = 0;
    transform.quaternion.copy(wrist.quaternion);
    transform.position.set(0, 0, -0.044).applyQuaternion(wrist.quaternion).add(wrist.position);
    transform.scale.set(0.045, 0.019, 0.057);
    part(ivory);
    transform.position.copy(wrist.position);
    transform.scale.set(0.036, 0.023, 0.023);
    part(navy);
    transform.scale.set(0.037, 0.024, 0.005);
    part(pinching ? mint : ivory);
    const base = joints['thumb-phalanx-proximal'];
    if (base?.visible) {
      transform.position.lerpVectors(wrist.position, base.position, 0.61);
      transform.quaternion.setFromUnitVectors(axis, dir.subVectors(base.position, wrist.position).normalize());
      transform.scale.set(0.019, 0.034, 0.019);
      part(ivory);
    }
    for (const chain of fingers) {
      for (let i = 1; i < chain.length; i++) {
        const a = joints[chain[i - 1]], b = joints[chain[i]];
        if (!a?.visible || !b?.visible) continue;
        dir.subVectors(b.position, a.position);
        const radius = Math.max(0.008, Math.min(0.014, b.jointRadius || 0.01));
        transform.scale.set(radius, dir.length() / 2 + radius * 0.85, radius);
        transform.position.lerpVectors(a.position, b.position, 0.5);
        transform.quaternion.setFromUnitVectors(axis, dir.normalize());
        part(pinching && (b === index || b === thumb) ? mint : ivory);
      }
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    return true;
  }
  return { update, hide, mesh, anchor, get pinching() { return pinching; }, get wrist() { return hand.joints.wrist; } };
}
