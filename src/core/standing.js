// Seated or standing at the approach. Calibrate the rig once against local-floor.
// Desktop: eye height 1.6 m, drag (or pointer lock after a double click) to look around.
// XR: pressing the right thumbstick recenters the player on the spot, facing the pins.
import * as THREE from 'three';

export function placeStanding(engine, { x = 0, z = 1.0, yaw = 0 } = {}) {
  const { rig, camera, renderer } = engine;
  const start = { x, z, yaw };             // the player's spot at the line; x, z, yaw = where they stand now
  rig.position.set(x, 0, z); rig.rotation.set(0, yaw, 0);
  const desk = { yaw: 0, pitch: -0.115 };
  // desktop: the eye a little back (z + 0.4) so the rack is in view
  const apply = () => { if (!engine.isXR()) { camera.position.set(0, 1.6, x === start.x && z === start.z ? 0.4 : 0); camera.rotation.set(desk.pitch, desk.yaw, 0, 'YXZ'); } };
  apply();

  const canvas = renderer.domElement;
  let drag = null;
  canvas.addEventListener('pointerdown', e => { if (e.button === 0) drag = { x: e.clientX, y: e.clientY }; });
  addEventListener('pointerup', () => { drag = null; });
  const look = (dx, dy) => {
    desk.yaw = desk.yaw - dx * 0.0035;
    desk.pitch = THREE.MathUtils.clamp(desk.pitch - dy * 0.0035, -1.1, 0.6);
    apply();
  };
  addEventListener('pointermove', e => {
    if (engine.isXR()) return;
    if (document.pointerLockElement === canvas) return look(e.movementX, e.movementY);
    if (!drag || e.buttons !== 1) return;
    look(e.clientX - drag.x, e.clientY - drag.y); drag = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('dblclick', () => { if (!engine.isXR()) canvas.requestPointerLock?.(); });

  // XR recenter: put the head back over the spot, facing −z
  const head = new THREE.Vector3(), fwd = new THREE.Vector3();
  function recenter() {
    camera.getWorldPosition(head);
    fwd.set(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
    const headYaw = Math.atan2(-fwd.x, -fwd.z) - rig.rotation.y;
    rig.rotation.y = yaw - headYaw;
    rig.updateMatrixWorld(true);
    camera.getWorldPosition(head);
    rig.position.x += x - head.x; rig.position.z += z - head.z;
    // Calibrate once, keeping relative head motion 1:1. The same boards stay
    // within view whether the player starts seated or standing.
    rig.position.y += THREE.MathUtils.clamp(head.y, 1.46, 1.68) - head.y;
  }
  /** Stand at (nx, nz); yaw = null keeps looking the same way. Head height is never touched. */
  function goTo(nx, nz, nyaw = null) {
    x = nx; z = nz;
    if (!engine.isXR()) {
      if (nyaw !== null) { desk.yaw = nyaw; desk.pitch = -0.115; }
      rig.position.set(x, 0, z); apply();
      return;
    }
    if (nyaw !== null) {
      fwd.set(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
      rig.rotation.y += nyaw - Math.atan2(-fwd.x, -fwd.z); yaw = nyaw;
    }
    rig.updateMatrixWorld(true); camera.getWorldPosition(head);
    rig.position.x += x - head.x; rig.position.z += z - head.z;
  }
  /** XR: turn in place, around the head. */
  function turn(a) {
    camera.getWorldPosition(head); const hx = head.x, hz = head.z;
    rig.rotation.y += a; rig.updateMatrixWorld(true); camera.getWorldPosition(head);
    rig.position.x += hx - head.x; rig.position.z += hz - head.z;
  }
  let latch = false;
  engine.onFrame(() => {
    const ses = renderer.xr.getSession?.(); if (!ses) return;
    const down = [...ses.inputSources].some(s => s.handedness === 'right' && s.gamepad?.buttons[3]?.pressed);
    if (down && !latch) recenter();
    latch = down;
  });
  renderer.xr.addEventListener('sessionstart', async () => {
    const session = renderer.xr.getSession();
    await engine.nextFrame();
    await engine.nextFrame();
    if (session === renderer.xr.getSession()) recenter();
  });
  renderer.xr.addEventListener('sessionend', () => { ({ x, z, yaw } = start); desk.yaw = 0; rig.position.set(x, 0, z); rig.rotation.set(0, yaw, 0); apply(); });
  return { recenter, desk, goTo, turn };
}
