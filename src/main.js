// Boot: engine → input/UI → the hall and our lane → physics → throwing. Milestone 1: one lane, free play.
// URL flags:  ?test  audits + window.__ctx     ?solo  no server     ?quality=quest  no PC post-processing
//             ?auto  faster resets (tests)     ?lane=N  ?name=…  ?server=URL  (network, milestone 1 task 7)
import * as THREE from 'three';
import { createEngine } from './core/engine.js';
import { createInput } from './core/input.js';
import { createUI } from './core/ui3d.js';
import { placeStanding } from './core/standing.js';
import { buildHall } from './world/hall.js';
import { buildLane } from './world/laneScene.js';
import { enablePcQuality } from './world/pcQuality.js';
import { createRadar } from './ui/radar.js';
import { createBowlSound } from './fx/bowlSound.js';
import { loadRapier, createLaneSim } from './sim/laneSim.js';
import { createThrowController } from './play/throwController.js';
import { LINES } from './game/script.js';
import { serverUrl } from './net/config.js';
import { connectLane } from './net/client.js';
import { createLaneLink } from './net/laneLink.js';
import { createAvatars } from './world/avatars.js';

const NAMES = ['כוכב', 'ברק', 'טיל', 'שביט', 'נוגה', 'אורה', 'זיק', 'סער'];
const COLORS = ['#ff3fa4', '#2ff3e0', '#ffb43a', '#8a5cff', '#5cff8a', '#ff6a2a'];

const params = new URLSearchParams(location.search);
const TEST = params.has('test');
const AUTO = params.has('auto') || TEST;

const engine = createEngine(document.body);
const input = createInput(engine);
const ui = createUI(engine, input, { audit: TEST });
const sound = createBowlSound();
const ctx = { engine, input, ui, sound, params, auto: AUTO, ready: false, started: false };
if (TEST || params.has('look')) window.__ctx = ctx;   // ?look: hooks for art screenshots, PC tier stays on

const $ = id => document.getElementById(id);

// simple hands in the headset (a glove-like blob on each grip)
function addHands() {
  const mat = new THREE.MeshStandardMaterial({ color: 0x2ff3e0, roughness: 0.4, emissive: 0x0b3a38 });
  for (const p of input.pointers) {
    const hand = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.06, 4, 10).rotateX(Math.PI / 2), mat);
    p.grip.add(hand);
  }
}

async function boot() {
  // connect first, so the handshake isn't starved by the heavy scene build
  const laneNo = Math.min(8, Math.max(1, Number(params.get('lane')) || 1));
  const name = (params.get('name') || `${NAMES[Math.floor(Math.random() * NAMES.length)]} ${10 + Math.floor(Math.random() * 90)}`).slice(0, 20);
  const color = COLORS[Math.floor(Math.random() * COLORS.length)];
  let lateNet = null, pendingLate = null;
  const netT0 = performance.now();
  const netP = connectLane({ url: serverUrl(params), lane: laneNo, name, color, onLate: n => (lateNet ? lateNet(n) : (pendingLate = n)) });
  netP.then(() => { ctx.netMs = Math.round(performance.now() - netT0); });   // how long until online / solo was decided
  ctx.standing = placeStanding(engine, { x: 0, z: 1.0 });
  ctx.hall = buildHall(engine);
  ctx.lane = buildLane(engine, ui, { speed: AUTO ? 3 : 1 });
  const R = await loadRapier();
  ctx.laneSim = createLaneSim(R, { surface: 'oil' });
  ctx.laneSim.reset();
  ctx.radar = createRadar(ui, engine.scene);
  ctx.hall.bakeReflections(engine.renderer, ctx.lane.glossy);
  ctx.throws = createThrowController({ ...ctx, sim: ctx.laneSim });
  addHands();

  // test hooks
  ctx.throwPower = (...a) => ctx.throws.throwPower(...a);
  ctx.releaseHeld = (...a) => ctx.throws.releaseHeld(...a);
  ctx.rackHome = id => ctx.lane.isHome(id);
  ctx.sim = { get launched() { return ctx.throws.launched; }, lane: ctx.laneSim };
  ctx.throws.onResult(r => { ctx.lastResult = r; });

  // the lane room on the server (or solo): the connection was started first thing in boot()
  const net = await netP;
  ctx.avatars = createAvatars(engine, ui);
  const attach = n => { ctx.net = n; ctx.netMode = 'online'; ctx.link = createLaneLink(ctx, n, ctx.avatars); };
  ctx.netMode = 'solo';
  if (net) attach(net); else if (pendingLate) attach(pendingLate); else lateNet = attach;

  if (!TEST && params.get('quality') !== 'quest') ctx.pc = enablePcQuality(engine, null, { hold: params.has('pcstay'), showFps: params.has('fps') });

  await ui.fontsReady;
  $('enter').disabled = false; $('enter').textContent = 'כניסה במחשב';
  if (navigator.xr && await navigator.xr.isSessionSupported('immersive-vr').catch(() => false)) $('enterVR').hidden = false;
}

async function start(vr) {
  $('boot').hidden = true;
  sound.unlock();                 // inside the click: browsers only allow sound after a gesture
  if (vr) {
    try {
      const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
      await engine.renderer.xr.setSession(session);
      session.addEventListener('end', () => { $('boot').hidden = false; });
    } catch (e) { console.warn('VR session refused', e); $('boot').hidden = false; return; }
  } else if (!ctx.started) {
    $('hint').hidden = false;
    $('hint').textContent = 'לחיצה על כדור · רווח: להחזיק ולשחרר · חצים: כיוון · גרירה: להסתכל';
    setTimeout(() => { $('hint').hidden = true; }, 9000);
  }
  if (ctx.started) return;        // re-entering VR after the headset slept: never start twice
  ctx.started = true;
  ui.subtitles.show('pinbot', LINES.welcome.text, 4500);
  ctx.ready = true;
  if (TEST) setTimeout(() => {    // draw-call / triangle budget of the full view
    const { renderer, scene, camera } = engine;
    renderer.info.autoReset = false; renderer.info.reset(); renderer.render(scene, camera);
    (window.__budget ||= {}).lane = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
    renderer.info.autoReset = true;
  }, 1500);
}

$('enter').addEventListener('click', () => start(false));
$('enterVR').addEventListener('click', () => start(true));
boot().catch(err => { console.error(err); $('enter').textContent = 'שגיאה בטעינה'; });
