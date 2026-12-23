// Walking around the hall: point at the floor and press (trigger, pinch or click) and you stand there, behind a short
// fade. The left stick turns in steps. Throwing happens only at the line, so away from it a "back to the lane" button
// stands on the way home, and picking a ball or a duel's start brings you back.
import * as THREE from 'three';
import { HOME, SPOTS, walkable, atHome } from '../game/floorPlan.js';

export function createWalk(ctx) {
  const { engine, input, ui, standing } = ctx;
  let away = false, moving = false, told = null;

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ visible: false }));
  floor.name = 'walkFloor'; floor.position.set(0, 0.002, 3.8);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.26, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x72fbe7, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.06, 24).rotateX(-Math.PI / 2), ring.material); ring.add(dot);
  ring.visible = false; ring.position.y = 0.012;
  const spot = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.4, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffbd59, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }));
  spot.position.set(HOME.x, 0.011, HOME.z); spot.visible = false;
  engine.scene.add(floor, ring, spot);
  const back = ui.button3d('חזרה למסלול', () => home(), { w: 0.46, h: 0.12, viewDist: 1.2 });
  back.mesh.visible = false; engine.scene.add(back.mesh);

  async function go({ x, z, yaw = null }) {
    if (moving) return false;
    moving = true;
    await engine.fade(1, 140);
    standing.goTo(x, z, yaw);
    away = !atHome(x, z); told = null;
    spot.visible = back.mesh.visible = away;
    if (away) {
      const d = Math.hypot(HOME.x - x, HOME.z - z), k = Math.min(1.1, d - 0.4) / d;       // on the way home, at arm's length
      back.mesh.position.set(x + (HOME.x - x) * k, 1.12, z + (HOME.z - z) * k); back.mesh.lookAt(x, 1.5, z);
    }
    await engine.nextFrame();
    await engine.fade(0, 200);
    moving = false;
    return true;
  }
  const home = () => go(HOME);

  input.register(floor, {
    noHighlight: true, quiet: true,
    onSelect: () => {
      const p = input.point; if (!p || moving || ctx.throws.holding || !walkable(p.x, p.z)) return;
      if (atHome(p.x, p.z)) { if (away) home(); } else go({ x: p.x, z: p.z });
    },
  });

  /** My duel is about to start or running: I must be at the line. Asked every frame, so a step in progress cannot miss it. */
  const duelCalls = () => { const st = ctx.gameState, d = st?.stage === 'duel' && st.duel; return !!d && ['ready', 'rolling'].includes(d.phase) && (d.pairs[d.idx] || []).includes(ctx.session?.me); };
  let latch = false;
  engine.onFrame(() => {
    if (away && !moving && duelCalls()) home();
    const p = !moving && !ctx.throws.holding && input.pointOn(floor);
    ring.visible = !!p && walkable(p.x, p.z) && (away || !atHome(p.x, p.z));
    if (ring.visible) { ring.position.x = p.x; ring.position.z = p.z; }
    if (away) spot.material.opacity = 0.55 + 0.3 * Math.sin(performance.now() / 350);
    // the left stick turns in steps of 30 degrees
    const ses = engine.renderer.xr.getSession?.(); if (!ses) return;
    const ax = [...ses.inputSources].find(s => s.handedness === 'left')?.gamepad?.axes?.[2] ?? 0;
    if (Math.abs(ax) > 0.65 && !latch) { latch = true; standing.turn(-Math.sign(ax) * Math.PI / 6); }
    else if (Math.abs(ax) < 0.3) latch = false;
  });
  addEventListener('keydown', e => { if (e.code === 'KeyH' && away && !engine.isXR()) home(); });
  engine.renderer.xr.addEventListener('sessionend', () => { away = false; spot.visible = back.mesh.visible = false; });

  /** Called with every new game state: something needs the player at the line. */
  function game(st, me) {
    if (!away || duelCalls()) return;
    const cur = st[st.stage];
    const mine = cur?.turn === me && ['bet', 'measure'].includes(cur?.phase), key = mine ? `turn:${st.stage}` : cur && 'turn' in cur ? st.stage : `${st.stage}:${cur?.phase}`;     // other people's turns are not news
    if (told === null) { told = key; if (!mine) return; }
    else if (key === told) return;
    told = key;
    ui.subtitles.show('pinbot', mine ? 'תורך! חזרו למסלול.' : 'יש עדכון במסלול. חזרו כשתרצו.', 4000);
  }

  return { go, home, game, floor, ring, back, to: name => (name === 'home' ? home() : go(SPOTS[name])), get away() { return away; }, get moving() { return moving; } };
}
