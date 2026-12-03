// "The lane splits": dividers rise out of the lane and make 5 narrow measuring channels (Labs 1 and 2). A lab ball
// rolls down a channel at the speed the model gives; two gate readouts float above it. Lab 2 paints each channel
// with its surface (ice, oil, dry wood, carpet).
import * as THREE from 'three';
import { laneDecel } from '../game/model.js';
import { makeTween, ease } from '../core/tween.js';

export const CH_W = 0.21;
export const channelX = i => (i - 2) * CH_W;          // 5 channels, the middle one (2) in front of the player
const SURF_COL = { ice: 0xbfe9ff, oil: 0xd9b27a, dry: 0xc49a6c, carpet: 0xb0304a };

export function createChannels(ctx) {
  const { engine, ui } = ctx;
  const tween = makeTween(engine, ctx.auto ? 4 : 1);
  const group = new THREE.Group(); group.name = 'channels'; group.visible = false;
  const divMat = new THREE.MeshStandardMaterial({ color: 0xd5dcef, metalness: 0.9, roughness: 0.25 });
  const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2ff3e0).multiplyScalar(1.8), toneMapped: false });
  const dividers = new THREE.Group();
  for (let i = 0; i <= 5; i++) {
    const x = (i - 2.5) * CH_W;
    const d = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.1, 18.6), divMat); d.position.set(x, 0.05, -9.3);
    const g = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.008, 18.6), glowMat); g.position.set(x, 0.104, -9.3);
    dividers.add(d, g);
  }
  dividers.position.y = -0.12;
  group.add(dividers);

  // surface strips (Lab 2)
  const strips = [];
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(CH_W - 0.014, 18.2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, transparent: true, opacity: 0.75 }));
    m.position.set(channelX(i), 0.003, -9.2); m.visible = false; strips.push(m); group.add(m);
  }

  // the push machine at the head of the middle channel: a pneumatic piston with a pressure gauge
  const machine = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.16, 0.34), new THREE.MeshStandardMaterial({ color: 0x8a5cff, metalness: 0.5, roughness: 0.3 }));
  body.position.set(0, 0.08, 0.32);
  const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 16).rotateX(Math.PI / 2), divMat); piston.position.set(0, 0.09, 0.1);
  machine.add(body, piston);
  group.add(machine);
  const gauge = ui.panel({
    w: 0.26, h: 0.13, ppm: 1200, viewDist: 1.1, name: 'gauge',
    draw(g, W, H, bar = 6.0) {
      ui.rr(g, 3, 3, W - 6, H - 6, 20); g.fillStyle = '#0a0f24'; g.fill(); g.lineWidth = 5; g.strokeStyle = bar < 5 ? '#ffb43a' : '#2ff3e0'; g.stroke();
      g.fillStyle = bar < 5 ? '#ffb43a' : '#ffffff';
      ui.fitText(g, `לחץ: ⁦${bar.toFixed(1)}⁩ בר`, { x: 10, y: 6, w: W - 20, h: H - 12, maxPx: 60, minPx: ui.minPx(1200, 1.1), font: ui.FONT, weight: 800 });
    },
  });
  gauge.mesh.position.set(0.2, 0.42, 0.42); gauge.mesh.lookAt(0, 1.6, 1.2);
  gauge.mesh.material.transparent = false; gauge.mesh.material.alphaTest = 0.5;
  machine.add(gauge.mesh);

  const ballMat = new THREE.MeshPhysicalMaterial({ color: 0x9aa7c7, metalness: 0.85, roughness: 0.18, clearcoat: 1 });
  engine.scene.add(group);

  const labels = [];
  function readout(text, x, z) {
    const p = ui.panel({
      w: 0.36, h: 0.1, ppm: 900, viewDist: Math.max(1.5, -z + 1), name: 'gateReadout', realWorld: true,
      draw(g, W, H) { ui.rr(g, 2, 2, W - 4, H - 4, 16); g.fillStyle = 'rgba(10,15,36,0.92)'; g.fill(); g.fillStyle = '#2ff3e0'; ui.fitText(g, text, { x: 8, y: 4, w: W - 16, h: H - 8, maxPx: 56, minPx: 18, font: ui.FONT, weight: 800 }); },
    });
    p.mesh.position.set(x, 0.32, z); p.mesh.lookAt(0, 1.6, 1.2); p.mesh.material.depthTest = true;
    group.add(p.mesh); labels.push(p);
    return p;
  }

  return {
    group,
    async open(surfaces = null) {
      group.visible = true;
      strips.forEach((s, i) => { const k = surfaces?.[i]; s.visible = !!k; if (k) s.material.color.setHex(SURF_COL[k]); });
      await tween(900, k => { dividers.position.y = -0.12 + 0.12 * k; }, ease.out);
    },
    async close() {
      await tween(700, k => { dividers.position.y = -0.12 * k; }, ease.inOut);
      group.visible = false; labels.splice(0).forEach(l => l.dispose());
      gauge.dispose(); group.removeFromParent();
      group.traverse(o => { if (o.isMesh) o.geometry?.dispose(); });
    },
    setBar(bar) { gauge.redraw(bar); },
    /** Roll a lab ball down channel i: speed v0, on `surface`, mass for its size; gates at 2 m and 16 m. */
    async roll(i, { v0, surface = 'oil', mass = 4, g1 = null, g2 = null }) {
      const r = 0.06 + mass * 0.006;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), ballMat);
      const x = channelX(i);
      ball.position.set(x, r, 0.05); group.add(ball);
      if (i === 2) await tween(120, k => { piston.position.z = 0.1 - 0.08 * k; });
      const a = laneDecel(surface);
      const stopT = v0 / a, maxD = 18.2;
      let t = 0, shown1 = false, shown2 = false, done = false;
      await new Promise(res => {
        const off = engine.onFrame(dt => {
          t += dt * (ctx.auto ? 4 : 1);
          const tt = Math.min(t, stopT);
          const d = v0 * tt - 0.5 * a * tt * tt;
          ball.position.z = 0.05 - Math.min(d, maxD);
          ball.rotation.x -= (dt * (v0 - a * tt)) / r;
          if (!shown1 && d >= 2 && g1 != null) { shown1 = true; readout(`⁦${g1.toFixed(2)}⁩ מ׳/ש׳`, x, -2); }
          if (!shown2 && d >= 16 && g2 != null) { shown2 = true; readout(`⁦${g2.toFixed(2)}⁩ מ׳/ש׳`, x, -16); }
          if (!done && (d >= maxD || t >= stopT)) { done = true; off(); res(); }
        });
      });
      if (i === 2) tween(300, k => { piston.position.z = 0.02 + 0.08 * k; });
      setTimeout(() => { ball.removeFromParent(); ball.geometry.dispose(); }, ctx.auto ? 300 : 2500);
      if (g2 == null && shown1) readout('נעצר!', x, ball.position.z);
    },
  };
}
