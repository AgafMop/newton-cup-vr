// Straight and strong enough: what a throw needs, shown the way sports games show it. Glowing chevrons run down the lane
// to where the ball will arrive; a target waits at the pocket; a gauge by the ball fills with the push.
// Where the colours come from: game/aim.js.
import * as THREE from 'three';
import { POCKET, PINS_Z, GREEN_FROM, landingX, aimQuality, pushQuality } from '../game/aim.js';

const COLOR = { good: '#4dff9a', near: '#ffc24a', off: '#ff5fae' };
const glow = (hex, k = 1.5) => new THREE.Color(hex).multiplyScalar(k);

export function createAimGuide(ctx) {
  const { engine, ui, lane } = ctx;
  const group = new THREE.Group(); group.name = 'aimGuide'; group.visible = false;
  engine.scene.add(group);

  // the target: a ring on the floor in front of the head pin and a standing arrow the eye finds from the line
  const flat = (geo, hex, op) => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: glow(hex, 1.2), transparent: true, opacity: op, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
  const target = flat(new THREE.RingGeometry(0.15, 0.2, 40).rotateX(-Math.PI / 2).scale(1, 1, 2.6), '#ffffff', 0.8);
  target.position.set(POCKET, 0.007, PINS_Z + 0.75);
  // where this throw will arrive: a bright gate over the lane
  const mark = new THREE.Group();
  const beam = flat(new THREE.PlaneGeometry(0.13, 1.05), COLOR.good, 0.6); beam.position.y = 0.55;
  const disc = flat(new THREE.CircleGeometry(0.13, 28).rotateX(-Math.PI / 2).scale(1, 1, 2.6), COLOR.good, 0.9); disc.position.y = 0.008;
  const tip = flat(new THREE.CircleGeometry(0.17, 3).rotateZ(-Math.PI / 2), COLOR.good, 0.95); tip.position.y = 1.12;      // a pointer: down to the spot
  mark.add(beam, disc, tip); mark.position.z = PINS_Z + 0.75;
  group.add(target, mark);

  // the gauge: a still picture; only the fill and the needle move (no canvas redraw per frame)
  const GW = 0.56, GH = 0.17, BW = 0.48, BY = -0.035;
  const gauge = ui.panel({
    w: GW, h: GH, ppm: 900, viewDist: 1.2, name: 'pushGauge',
    draw(g, W, H) {
      ui.rr(g, 3, 3, W - 6, H - 6, 28); g.fillStyle = '#120c26'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#84749b'; g.stroke();
      g.fillStyle = '#ffffff'; ui.fitText(g, 'עוצמת הדחיפה', { x: 24, y: 8, w: W - 48, h: H * 0.42, maxPx: 42, minPx: ui.minPx(900, 1.2), font: ui.FONT, weight: 800 });
      const x0 = (W - BW * 900) / 2, w = BW * 900, y = H / 2 - BY * 900 - 25;
      g.fillStyle = '#2a2146'; g.fillRect(x0, y, w, 50);
      g.fillStyle = 'rgba(77,255,154,0.34)'; g.fillRect(x0, y, w * (1 - GREEN_FROM), 50);        // RTL: strong is on the left
      g.fillStyle = COLOR.good; g.fillRect(x0 + w * (1 - GREEN_FROM) - 3, y - 6, 6, 62);
    },
  });
  gauge.mesh.material.transparent = false; gauge.mesh.material.alphaTest = 0.5;
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.036).translate(-0.5, 0, 0), new THREE.MeshBasicMaterial({ color: COLOR.off, toneMapped: false }));
  fill.position.set(BW / 2, BY, 0.003);
  const needle = new THREE.Mesh(new THREE.PlaneGeometry(0.012, 0.066), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  needle.position.set(BW / 2, BY, 0.005);
  gauge.mesh.add(fill, needle);
  group.add(gauge.mesh);

  let quality = null, pushed = null, run = 0;
  engine.onFrame(dt => {
    if (!group.visible) return;
    run = (run + dt * 1.5) % 0.76;                 // the chevrons travel towards the pins
    lane.runArrows(run);
  });

  return {
    group, gauge,
    /** Aim from x at deg; push 0..1 fills the gauge, null hides it (a free swing has no gauge). */
    show(x, deg, push = null, { gaugeX = x - 0.42 } = {}) {
      const q = aimQuality(x, deg);
      if (q !== quality) {
        quality = q;
        lane.aimColor(COLOR[q]);
        for (const m of [beam, disc, tip]) m.material.color.copy(glow(COLOR[q], 1.4));
      }
      lane.aim(x, THREE.MathUtils.degToRad(deg), true);
      group.visible = true;
      mark.position.x = THREE.MathUtils.clamp(landingX(x, deg), -0.72, 0.72);
      gauge.mesh.visible = push !== null;
      if (push === null) return;
      const p = Math.max(0.001, Math.min(1, push));
      fill.scale.x = p * BW; needle.position.x = BW / 2 - p * BW;
      const pq = pushQuality(p); if (pq !== pushed) { pushed = pq; fill.material.color.set(COLOR[pq]); }
      gauge.mesh.position.set(gaugeX, 1.27, 0.12); gauge.mesh.lookAt(0, 1.45, 1.2);
    },
    hide() { group.visible = false; lane.aim(0, 0, false); },
    get quality() { return quality; },
  };
}
