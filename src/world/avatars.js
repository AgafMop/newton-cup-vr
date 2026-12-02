// The other players on the lane: a bowling helmet with a dark visor (no faces), two gloves, a name above the head.
// Poses arrive ~15 per second and are smoothed toward every frame.
import * as THREE from 'three';

export function createAvatars(engine, ui) {
  const peers = new Map();       // id -> { group, head, hands:[l,r], label, target, name, color }
  const tmpQ = new THREE.Quaternion(), cam = new THREE.Vector3();

  function make(id, name, color) {
    const col = new THREE.Color(color);
    const shell = new THREE.MeshStandardMaterial({ color: col, roughness: 0.3, metalness: 0.2 });
    const visorMat = new THREE.MeshStandardMaterial({ color: 0x07070f, roughness: 0.05, metalness: 0.9 });
    const group = new THREE.Group(); group.name = `avatar:${id}`;
    const head = new THREE.Group();
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 16), shell);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.135, 24, 12, Math.PI * 0.7, Math.PI * 0.6, Math.PI * 0.32, Math.PI * 0.32), visorMat);
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.008, 6, 40).rotateY(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffffff).multiplyScalar(1.5), toneMapped: false }));
    head.add(helmet, visor, stripe);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.28, 6, 16), shell);
    torso.position.y = -0.42;
    head.add(torso);
    const glove = () => new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.06, 4, 10).rotateX(Math.PI / 2), shell);
    const hands = [glove(), glove()];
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
      [p.head, ...p.hands].forEach((o, n) => {
        const i = n * 7;
        o.position.lerp(new THREE.Vector3(t[i], t[i + 1], t[i + 2]).add(p.offset), p.fresh ? 1 : k);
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
