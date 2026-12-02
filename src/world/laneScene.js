// Our lane (x = 0): 10 live pins, the 4 rack balls, the rack and its labels, soft contact shadows, the aim line.
import * as THREE from 'three';
import { BALLS, pinSpots } from '../game/model.js';
import { ballSkin, softDot } from './textures.js';
import { pinGeometry, pinMaterial } from './pinMesh.js';
import { makeTween, ease } from '../core/tween.js';

// rack: a 2×2 block to the front-right of the player (who stands at z = +1.0), within ~50° of straight ahead
const RACK_Y = 0.86;
const RACK_SPOTS = { 'light-small': [0.42, 0.82], 'light-big': [0.78, 0.82], 'heavy-small': [0.42, 0.46], 'heavy-big': [0.78, 0.46] };
const SKINS = {
  'light-small': ['#14c8c0', '#e9fffd'], 'light-big': ['#ffcf3a', '#ff7a1a'],
  'heavy-small': ['#d81b77', '#2a0b3d'], 'heavy-big': ['#2a3cff', '#0a0f3d'],
};

export function buildLane(engine, ui, { speed = 1 } = {}) {
  const tween = makeTween(engine, speed);
  const group = new THREE.Group(); group.name = 'lane';
  const shadowMat = new THREE.MeshBasicMaterial({ map: softDot('rgba(0,0,0,0.6)'), transparent: true, depthWrite: false });
  const shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

  // ---- pins ----
  const spots = pinSpots();
  const pins = spots.map(s => {
    const m = new THREE.Mesh(pinGeometry(), pinMaterial());
    m.position.set(s.x, 0, s.z); m.name = `pin${s.id}`;
    const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.scale.setScalar(0.2); sh.position.set(s.x, 0.004, s.z);
    group.add(m, sh);
    return { id: s.id, mesh: m, shadow: sh, home: new THREE.Vector3(s.x, 0, s.z) };
  });

  // ---- rack ----
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd5dcef, metalness: 1, roughness: 0.18 });
  const body = new THREE.MeshStandardMaterial({ color: 0x2b1b52, metalness: 0.3, roughness: 0.35 });
  const rack = new THREE.Group(); rack.name = 'rack';
  // four slim chrome pedestals, each with a cup and a neon ring at its foot (light, open, nothing blocks the view)
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2ff3e0).multiplyScalar(2), toneMapped: false });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.05, 48), body); base.position.set(0.6, 0.025, 0.64);
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.012, 8, 64).rotateX(Math.PI / 2), ringMat); baseRing.position.set(0.6, 0.05, 0.64);
  rack.add(base, baseRing);
  for (const [x, z] of Object.values(RACK_SPOTS)) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.035, RACK_Y - 0.1, 16), chrome); post.position.set(x, (RACK_Y - 0.1) / 2 + 0.03, z);
    const cup = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.016, 10, 32).rotateX(Math.PI / 2), chrome); cup.position.set(x, RACK_Y - 0.09, z);
    const glowCup = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.005, 6, 32).rotateX(Math.PI / 2), ringMat); glowCup.position.set(x, RACK_Y - 0.105, z);
    rack.add(post, cup, glowCup);
  }
  group.add(rack);

  // ---- balls ----
  const balls = {};
  const glossy = [];
  BALLS.forEach((spec, i) => {
    const [c1, c2] = SKINS[spec.id];
    const mat = new THREE.MeshPhysicalMaterial({ map: ballSkin(c1, c2, 31 + i), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03, metalness: 0.05 });
    glossy.push(mat);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(spec.radius, 40, 28), mat);
    const [x, z] = RACK_SPOTS[spec.id];
    const home = new THREE.Vector3(x, RACK_Y - 0.09 + spec.radius * 0.72, z);
    mesh.position.copy(home); mesh.rotation.set(0.3, i * 1.3, 0); mesh.name = `ball:${spec.id}`;
    const shadow = new THREE.Mesh(shadowGeo, shadowMat); shadow.visible = false;
    group.add(mesh, shadow);
    balls[spec.id] = { spec, mesh, shadow, home, homeQ: mesh.quaternion.clone() };
    // a label for each ball, facing the player
    const label = ui.panel({
      w: 0.2, h: 0.075, ppm: 1100, viewDist: 0.8, name: `rackLabel:${spec.id}`,
      draw(g, W, H) {
        ui.rr(g, 3, 3, W - 6, H - 6, 18); g.fillStyle = 'rgba(14,10,30,0.92)'; g.fill();
        g.lineWidth = 4; g.strokeStyle = c1; g.stroke();
        g.fillStyle = '#fff';
        ui.fitText(g, `${spec.label} · ⁦${spec.mass}⁩ ק״ג`, { x: 12, y: 8, w: W - 24, h: H - 16, maxPx: 40, minPx: ui.minPx(1100, 0.8), font: ui.FONT, weight: 700 });
      },
    });
    label.mesh.position.set(x - 0.02, RACK_Y - 0.16, z + spec.radius * 0.6 + 0.05);
    label.mesh.lookAt(0, 1.55, 1.15);                         // turned toward the player's eyes
    label.mesh.material.transparent = false; label.mesh.material.alphaTest = 0.5;
    group.add(label.mesh);
  });

  // ---- aim line (power mode): a dotted line on the lane ----
  const dots = new THREE.Group(); dots.visible = false;
  const dotMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2ff3e0).multiplyScalar(1.6), transparent: true, opacity: 0.75, toneMapped: false });
  for (let i = 0; i < 22; i++) { const d = new THREE.Mesh(new THREE.CircleGeometry(0.018, 12).rotateX(-Math.PI / 2), dotMat); d.position.set(0, 0.005, -0.4 - i * 0.6); dots.add(d); }
  group.add(dots);

  engine.scene.add(group);

  // ---- per-frame contact shadows ----
  engine.onFrame(() => {
    for (const p of pins) {
      const y = p.mesh.position.y;
      p.shadow.position.set(p.mesh.position.x, 0.004, p.mesh.position.z);
      p.shadow.visible = y > -0.2 && p.mesh.position.z > -19.4;
    }
    for (const b of Object.values(balls)) {
      const p = b.mesh.position;
      b.shadow.visible = p.y < 1.4 && p.y > -0.1 && !(Math.abs(p.x - 0.6) < 0.45 && p.z > 0.2 && p.z < 1.1 && p.y > RACK_Y - 0.2);
      if (!b.shadow.visible) continue;
      b.shadow.position.set(p.x, 0.005, p.z);
      const s = b.spec.radius * 2.6 * Math.max(0.35, 1 - p.y * 0.6);
      b.shadow.scale.setScalar(s);
    }
  });

  let active = null;
  const q = new THREE.Quaternion();
  /** Show a sim frame: ball (if `ballId`) + pins. */
  function applyState(s, ballId = active) {
    if (ballId && balls[ballId]) {
      const b = balls[ballId].mesh;
      if (s[1] > -5) { b.position.set(s[0], s[1], s[2]); b.quaternion.set(s[3], s[4], s[5], s[6]); }
    }
    pins.forEach((p, k) => {
      const i = 7 + k * 7;
      p.mesh.position.set(s[i], s[i + 1], s[i + 2]);
      p.mesh.quaternion.set(s[i + 3], s[i + 4], s[i + 5], s[i + 6]);
    });
  }

  /** The pinsetter: pins glide back upright (never pop). */
  async function resetPins() {
    const from = pins.map(p => ({ p: p.mesh.position.clone(), q: p.mesh.quaternion.clone() }));
    // pins that fell into the pit come up from below the deck, the others slide home
    await tween(900, k => pins.forEach((p, i) => {
      p.mesh.position.lerpVectors(from[i].p, p.home, k);
      p.mesh.quaternion.slerpQuaternions(from[i].q, q.identity(), k);
    }), ease.inOut);
  }

  /** The ball shrinks away where it is and grows back on the rack (the ball return), never jumping. */
  async function returnBall(id) {
    const b = balls[id];
    await tween(350, k => b.mesh.scale.setScalar(1 - k), ease.inOut);
    b.mesh.position.copy(b.home); b.mesh.quaternion.copy(b.homeQ);
    await tween(450, k => b.mesh.scale.setScalar(k), ease.outBack);
    b.mesh.scale.setScalar(1);
  }

  const isHome = id => {
    const b = balls[id];
    return b.mesh.position.distanceTo(b.home) < 0.01 && Math.abs(b.mesh.scale.x - 1) < 1e-3;
  };

  return {
    group, pins, balls, glossy, dots, rack,
    applyState, resetPins, returnBall, isHome,
    setActive(id) { active = id; },
    /** Show the power-mode aim line from `x` at `angleRad` (0 = straight). */
    aim(x, angleRad, on = true) {
      dots.visible = on;
      dots.position.set(x, 0, 0);
      dots.rotation.y = -angleRad;
    },
  };
}
