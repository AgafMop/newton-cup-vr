// The other players on the lane: a bowling helmet with a dark visor (no faces), two gloves, a name above the head.
// Poses arrive ~15 per second and are smoothed toward every frame.
import * as THREE from 'three';
import { createGlove } from './glove.js';

export function createAvatars(engine, ui) {
  const peers = new Map();       // id -> { group, head, hands:[l,r], label, target, name, color }
  const tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), cam = new THREE.Vector3();

  function make(id, name, color) {
    const col = new THREE.Color(color);
    const shell = new THREE.MeshStandardMaterial({ color: col, roughness: 0.32 });
    const cream = new THREE.MeshStandardMaterial({ color: 0xf0e2c6, roughness: 0.6 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xd8a04c, roughness: 0.25, metalness: 1 });
    const visorMat = new THREE.MeshStandardMaterial({ color: 0x14101f, roughness: 0.04, metalness: 0.9 });
    const group = new THREE.Group(); group.name = `avatar:${id}`;
    const head = new THREE.Group();
    const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); head.add(m); return m; };
    const turn = pts => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 32);
    // helmet: shell, a cream racing stripe, a wide visor in a brass frame, ear pads
    add(new THREE.SphereGeometry(0.135, 32, 22).scale(0.95, 1.04, 1.06), shell);
    add(new THREE.TorusGeometry(0.1365, 0.011, 8, 48).scale(1, 1.04, 1.06).rotateY(Math.PI / 2), cream).scale.x = 2.2;
    const vis = (r, a, t) => new THREE.SphereGeometry(r, 32, 16, Math.PI * 1.5 - a, a * 2, Math.PI * 0.5 - t, t * 1.75).scale(0.95, 1.04, 1.06);
    add(vis(0.1395, 1.08, 0.40), brass); add(vis(0.1425, 1.0, 0.34), visorMat);
    for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.04, 0.045, 0.02, 24).rotateZ(Math.PI / 2), brass, s * 0.13, -0.01, 0.01);
    // a retro bowling shirt: body, collar, button band
    add(turn([[0, -0.64], [0.13, -0.64], [0.15, -0.6], [0.158, -0.45], [0.178, -0.32], [0.182, -0.26], [0.15, -0.2], [0.075, -0.155], [0.055, -0.12]]).scale(1.12, 1, 0.78), shell);
    add(turn([[0.062, -0.142], [0.085, -0.158], [0.118, -0.185], [0.112, -0.192], [0.07, -0.17]]).scale(1.1, 1, 0.85), cream);
    add(new THREE.CapsuleGeometry(0.024, 0.34, 4, 10).scale(1, 1, 0.5), cream, 0, -0.43, -0.128).rotation.x = -0.05;
    for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.066, 18, 12).scale(1, 1.15, 0.95), shell, s * 0.168, -0.272, 0);
    const hands = [createGlove(-1, color), createGlove(1, color)];
    const label = ui.panel({
      w: 0.42, h: 0.11, ppm: 700, viewDist: 2.5, name: `avatarName`,
      draw(g, W, H) {
        ui.rr(g, 3, 3, W - 6, H - 6, 24); g.fillStyle = 'rgba(10,8,24,0.9)'; g.fill();
        g.lineWidth = 5; g.strokeStyle = color; g.stroke();
        g.fillStyle = '#fff';
        ui.fitText(g, name, { x: 14, y: 6, w: W - 28, h: H - 12, maxPx: 54, minPx: ui.minPx(700, 2.5), font: ui.FONT, weight: 800 });
      },
    });
    label.mesh.material.transparent = false; label.mesh.material.alphaTest = 0.5;
    group.add(head, ...hands, label.mesh);
    engine.scene.add(group);
    return { group, head, hands, label, target: null, name, color, offset: new THREE.Vector3() };
  }

  engine.onFrame(dt => {
    const k = Math.min(1, dt * 12);
    engine.headPosition(cam);
    for (const p of peers.values()) {
      if (!p.target) { p.group.visible = false; continue; }
      p.group.visible = true;
      const t = p.target;
      const far = Math.min(1, Math.max(0, Math.hypot(t[0], t[2] - 1.2) - 0.9)), at = tmpV.copy(p.offset).multiplyScalar(1 - far);     // someone walking in the hall is shown where they really are
      [p.head, ...p.hands].forEach((o, n) => {
        const i = n * 7;
        o.position.lerp(new THREE.Vector3(t[i], t[i + 1], t[i + 2]).add(at), p.fresh ? 1 : k);
        tmpQ.set(t[i + 3], t[i + 4], t[i + 5], t[i + 6]).normalize();
        o.quaternion.slerp(tmpQ, p.fresh ? 1 : k);
      });
      p.fresh = false;
      p.label.mesh.position.copy(p.head.position).add(new THREE.Vector3(0, 0.3, 0));
      p.label.mesh.lookAt(cam.x, p.label.mesh.position.y, cam.z);
    }
  });

  return {
    setPeers(list, selfId) {
      const keep = new Set();
      let slot = 0;
      for (const m of list) {
        if (m.id === selfId) continue;
        keep.add(m.id);
        if (!peers.has(m.id)) peers.set(m.id, make(m.id, m.name, m.color));
        // everyone stands on the same spot in their own world: show the others on a waiting spot behind-left
        peers.get(m.id).offset.set(-1.0 - 0.7 * slot++, 0, 1.3);
      }
      for (const [id, p] of peers) if (!keep.has(id)) { p.group.removeFromParent(); p.label.dispose(); peers.delete(id); }
    },
    set(id, pose) {
      const p = peers.get(id); if (!p) return;
      if (!p.target) p.fresh = true;
      p.target = pose;
    },
    headOf(id) { return peers.get(id)?.head.position ?? null; },
    offsetOf(id) { return peers.get(id)?.offset ?? null; },
    get count() { return peers.size; },
  };
}
