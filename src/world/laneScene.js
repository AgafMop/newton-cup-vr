// Our lane (x = 0): 10 live pins, the 4 rack balls, the rack and its labels, soft contact shadows, the aim line.
import * as THREE from 'three';
import { BALLS, pinSpots } from '../game/model.js';
import { ballSkin, softDot } from './textures.js';
import { pinGeometry, pinMaterial } from './pinMesh.js';
import { makeTween, ease } from '../core/tween.js';

// Two tiers, angled towards the approach. Each pair has the same mass.
const RACK_SPOTS = {
  'light-small': [0.26, 0.74, 0.42], 'light-big': [0.585, 0.74, 0.64],
  'heavy-small': [0.475, 0.99, 0.015], 'heavy-big': [0.835, 0.99, 0.255],
};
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
  const metal = (color, roughness) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness });
  const brass = metal(0xd8a04c, 0.22), chrome = metal(0xd5dcef, 0.14);
  const cream = new THREE.MeshStandardMaterial({ color: 0xefe2c8, roughness: 0.3 }), teal = new THREE.MeshStandardMaterial({ color: 0x14585c, roughness: 0.35 });
  const rack = new THREE.Group(); rack.name = 'rack';
  // four tulip stands on one low plinth: open, so nothing hides the balls or their labels
  const turned = (pts, mat) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 40), mat);
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb43a).multiplyScalar(1.7) });
  const base = turned([[0.525, 0], [0.525, 0.03], [0.515, 0.046], [0.49, 0.052], [0, 0.052]], teal); base.position.set(0.55, 0, 0.33);
  const rim = turned([[0.512, 0.0505], [0.5, 0.057], [0.488, 0.0535]], brass); rim.position.copy(base.position);
  const under = new THREE.Mesh(new THREE.TorusGeometry(0.535, 0.007, 8, 72).rotateX(Math.PI / 2), ringMat); under.position.set(0.55, 0.012, 0.33);
  const floorShade = new THREE.Mesh(shadowGeo, shadowMat); floorShade.scale.setScalar(1.5); floorShade.position.set(0.55, 0.003, 0.33);
  rack.add(floorShade, base, rim, under);
  for (const [x, top, z] of Object.values(RACK_SPOTS)) {
    const foot = turned([[0.1, 0.052], [0.098, 0.062], [0.05, 0.085], [0.024, 0.15], [0.017, 0.3], [0.017, top - 0.2], [0.026, top - 0.09], [0.05, top - 0.03], [0.073, top - 0.008]], cream);
    const cup = turned([[0.073, top - 0.012], [0.082, top - 0.004], [0.083, top + 0.004], [0.075, top + 0.009], [0.068, top + 0.002], [0.05, top - 0.02]], brass);
    const collar = turned([[0.018, 0.3], [0.024, 0.306], [0.024, 0.318], [0.018, 0.324]], chrome);
    for (const m of [foot, cup, collar]) { m.position.set(x, 0, z); rack.add(m); }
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
    const [x, top, z] = RACK_SPOTS[spec.id];
    const home = new THREE.Vector3(x, top + spec.radius * 0.80, z);
    mesh.position.copy(home);
    mesh.rotation.set(-0.2, -Math.PI / 2 - Math.atan2(x, 1.15 - z), 0.23 * (i % 2 ? 1 : -1), 'YXZ');
    mesh.name = `ball:${spec.id}`;
    const shadow = new THREE.Mesh(shadowGeo, shadowMat); shadow.visible = false;
    rack.add(mesh, shadow);
    balls[spec.id] = { spec, mesh, shadow, home, homeQ: mesh.quaternion.clone() };
    // a label for each ball, facing the player
    const label = ui.panel({
      w: 0.26, h: 0.075, ppm: 1200, viewDist: 1.18, name: `rackLabel:${spec.id}`,
      draw(g, W, H) {
        ui.rr(g, 3, 3, W - 6, H - 6, 21); g.fillStyle = '#19132e'; g.fill();
        g.lineWidth = 5; g.strokeStyle = i === 3 ? '#899aff' : c1; g.stroke();
        g.fillStyle = '#fff';
        ui.fitText(g, `${spec.label.split('-')[1]}  ·  ⁦${spec.mass}⁩ ק״ג`, { x: 12, y: 8, w: W - 24, h: H - 16, maxPx: 46, minPx: ui.minPx(1200, 1.18), font: ui.FONT, weight: 800 });
      },
    });
    label.mesh.position.set(-x, 0, 1.15 - z).setLength(spec.radius + 0.044).add(home);
    label.mesh.position.y = top - 0.02;
    label.mesh.lookAt(0, 1.55, 1.15);                         // turned toward the player's eyes
    label.mesh.material.transparent = false; label.mesh.material.alphaTest = 0.5;
    rack.add(label.mesh);
  });

  // ---- the aim: chevrons on the lane, running from the ball to the pins (play/aimGuide.js moves and colours them) ----
  const chevron = new THREE.Shape([[0, 0.5], [0.5, 0], [0.5, -0.3], [0, 0.2], [-0.5, -0.3], [-0.5, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
  const dotGeo = new THREE.ShapeGeometry(chevron).rotateX(-Math.PI / 2);
  const dotMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2ff3e0).multiplyScalar(1.6), transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
  const dots = new THREE.InstancedMesh(dotGeo, dotMat, 22);
  dots.visible = false;
  dots.frustumCulled = false;
  const dotM = new THREE.Matrix4();
  /** `run` 0..0.76 m: how far the chevrons have travelled. They grow with distance, to stay readable down the lane. */
  function runArrows(run) {
    for (let i = 0; i < dots.count; i++) {
      const d = 0.25 + i * 0.76 + run, s = Math.min(1, d / 0.8, (17.2 - d) / 0.8) * (0.3 + d * 0.014);
      dots.setMatrixAt(i, dotM.makeScale(Math.max(1e-4, s), 1, Math.max(1e-4, s * (0.75 + d * 0.06))).setPosition(0, 0.006, -d));
    }
    dots.instanceMatrix.needsUpdate = true;
  }
  runArrows(0);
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
      b.shadow.visible = p.y < 1.4 && p.y > -0.1 && p.distanceToSquared(b.home) > 0.01;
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
    b.returning = true;
    await tween(350, k => b.mesh.scale.setScalar(1 - k), ease.inOut);
    b.mesh.position.copy(b.home); b.mesh.quaternion.copy(b.homeQ);
    await tween(450, k => b.mesh.scale.setScalar(k), ease.outBack);
    b.mesh.scale.setScalar(1);
    b.returning = false;
  }

  const isHome = id => {
    const b = balls[id];
    return !b.returning && b.mesh.position.distanceTo(b.home) < 0.01 && Math.abs(b.mesh.scale.x - 1) < 1e-3;
  };

  return {
    group, pins, balls, glossy, dots, rack,
    applyState, resetPins, returnBall, isHome,
    setActive(id) { active = id; },
    runArrows, aimColor(hex) { dotMat.color.set(hex).multiplyScalar(1.3); },
    /** Show the power-mode aim line from `x` at `angleRad` (0 = straight). */
    aim(x, angleRad, on = true) {
      dots.visible = on;
      dots.position.set(x, 0, 0);
      dots.rotation.y = -angleRad;
    },
  };
}
