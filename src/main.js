// Boot: engine → input/UI → the hall and our lane → physics → throwing. Milestone 1: one lane, free play.
// URL flags:  ?test  audits + window.__ctx     ?solo  no server     ?quality=quest  no PC post-processing
//             ?view=desert|sea|snow|city  ?time=day|dusk|night  ?weather=clear|cloudy|rain|snow   what is outside
//             ?auto  faster resets (tests)     ?lane=N  ?name=…  ?server=URL  (network, milestone 1 task 7)
import * as THREE from 'three';
import { createEngine } from './core/engine.js';
import { createInput } from './core/input.js';
import { createUI } from './core/ui3d.js';
import { placeStanding } from './core/standing.js';
import { buildHall } from './world/hall.js';
import { buildLane } from './world/laneScene.js';
import { enablePcQuality } from './world/pcQuality.js';
import { createTv } from './ui/tv.js';
import { createBowlSound } from './fx/bowlSound.js';
import { loadRapier, createLaneSim } from './sim/laneSim.js';
import { createThrowController } from './play/throwController.js';
import { LINES } from './game/script.js';
import { serverUrl } from './net/config.js';
import { connectLane } from './net/client.js';
import { createLaneLink } from './net/laneLink.js';
import { createGlove } from './world/glove.js';
import { createAvatars } from './world/avatars.js';
import { createExitLab } from './ui/exitLab.js';
import { createWalk } from './play/walk.js';
import { createViewPanel, firstView } from './ui/viewPanel.js';
import { createSession } from './play/session.js';
import { createHud } from './stages/hud.js';
import { createStages } from './stages/presenters.js';
import { createDuelPlay } from './play/duelPlay.js';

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
/** The first name given on the dashboard's sign-in card (shared by all the labs on this device). */
const signedName = () => { try { return JSON.parse(localStorage.getItem('stemvr.student'))?.name; } catch { return null; } };

// bowling gloves in the headset, one per controller, on the side the controller says it is
function addHands() {
  for (const p of input.pointers) {
    let glove = null;
    p.ctrl.addEventListener('connected', e => {
      glove?.removeFromParent();
      if (e.data.hand) return;
      glove = createGlove(e.data.handedness === 'left' ? -1 : 1, ctx.player?.color);
      p.grip.add(glove);
    });
  }
}

async function boot() {
  // connect first, so the handshake isn't starved by the heavy scene build
  const laneNo = Math.min(8, Math.max(1, Number(params.get('lane')) || 1));
  const name = (params.get('name') || signedName() || `${NAMES[Math.floor(Math.random() * NAMES.length)]} ${10 + Math.floor(Math.random() * 90)}`).slice(0, 20);
  const color = COLORS[Math.floor(Math.random() * COLORS.length)];
  let lateNet = null, pendingLate = null;
  const netT0 = performance.now();
  let lateWake = null;
  const netP = connectLane({ url: serverUrl(params), lane: laneNo, name, color, onLate: n => { lateWake?.(n); return lateNet ? lateNet(n) : (pendingLate = n); } });
  netP.then(() => { ctx.netMs = Math.round(performance.now() - netT0); });   // how long until online / solo was decided
  ctx.standing = placeStanding(engine, { x: 0, z: 1.0 });
  ctx.hall = await buildHall(engine);
  ctx.lane = buildLane(engine, ui, { speed: AUTO ? 3 : 1 });
  const R = await loadRapier();
  ctx.laneSim = createLaneSim(R, { surface: 'oil' });
  ctx.laneSim.reset();
  ctx.tv = ctx.radar = createTv(ui, engine);      // one screen for everything
  await ctx.hall.setView(firstView(params), { fade: false });
  ctx.sound.weather(ctx.hall.view.weather);
  ctx.hall.bakeReflections(engine.renderer, () => Object.values(ctx.lane.balls).map(b => b.mesh.material));
  ctx.R = R;
  ctx.sim = ctx.laneSim;                       // the controller keeps this sim (swappable per tournament card)
  ctx.throws = createThrowController(ctx);
  ctx.walk = createWalk(ctx);
  ctx.viewPanel = createViewPanel(ctx);
  addHands();
  let cfgKey = 'oil|9.8|1.53', pendingCfg = null;
  ctx.setLaneConfig = (cfg = {}) => {
    const c = { surface: 'oil', g: 9.8, pinMass: 1.53, ...cfg };
    const key = `${c.surface}|${c.g}|${c.pinMass}`;
    if (key === cfgKey) { pendingCfg = null; return; }
    const old = ctx.throws.sim, next = createLaneSim(R, c);
    if (ctx.throws.setSim(next)) { cfgKey = key; pendingCfg = null; if (old !== ctx.laneSim) old.free?.(); }
    else { next.free(); pendingCfg = cfg; }          // mid-throw: try again when it's over
  };
  ctx.throws.onResult(() => setTimeout(() => { if (pendingCfg) ctx.setLaneConfig(pendingCfg); }, 4500));

  // test hooks
  ctx.throwPower = (...a) => ctx.throws.throwPower(...a);
  ctx.releaseHeld = (...a) => ctx.throws.releaseHeld(...a);
  ctx.rackHome = id => ctx.lane.isHome(id);
  ctx.sim = { get launched() { return ctx.throws.launched; }, lane: ctx.laneSim };
  ctx.throws.onResult(r => { ctx.lastResult = r; });

  // the lane room on the server (or solo): the connection was started first thing in boot()
  // building the scene can block the page for seconds, starving the handshake: give it another 3 s before going solo
  let net = await netP;
  if (!net && serverUrl(params)) net = pendingLate || await new Promise(r => { lateWake = r; setTimeout(() => r(null), 3000); });
  if (net) pendingLate = null;
  ctx.avatars = createAvatars(engine, ui);
  const attach = n => {
    if (ctx.session) {          // the server woke up after the game began solo
      let reloaded = false; try { reloaded = !!sessionStorage.getItem('nc.lateReload'); sessionStorage.setItem('nc.lateReload', '1'); } catch { /* */ }
      if (!reloaded && ctx.session.state?.stage === 'lobby' && !ctx.engine.isXR()) {    // still at the door: join the group now (once per tab)
        ui.subtitles.show('pinbot', 'השרת התעורר! מצטרפים לקבוצה…', 2500);
        setTimeout(() => location.reload(), 2500);
      } else ui.subtitles.show('pinbot', 'השרת התעורר! כדי לשחק עם הקבוצה, רעננו את הדף.', 6000);
      return;
    }
    ctx.net = n; ctx.netMode = 'online'; ctx.link = createLaneLink(ctx, n, ctx.avatars);
  };
  ctx.player = { name, color };
  ctx.netMode = 'solo';
  if (net) attach(net); else if (pendingLate) attach(pendingLate); else lateNet = attach;

  if (!TEST && params.get('quality') !== 'quest') ctx.pc = enablePcQuality(engine, null, { hold: params.has('pcstay'), showFps: params.has('fps') });

  await ui.fontsReady;
  $('enter').disabled = false; $('enter').querySelector('span').textContent = 'כניסה במחשב';
  if (navigator.xr && await navigator.xr.isSessionSupported('immersive-vr').catch(() => false)) $('enterVR').hidden = false;
}

ctx.exit = createExitLab(ctx, { note: 'המשחק הנוכחי ייפסק. בכניסה הבאה מתחילים משחק חדש.' });

async function start(vr) {
  $('boot').hidden = true;
  sound.unlock();                 // inside the click: browsers only allow sound after a gesture
  if (vr) {
    try {
      const session = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking'] });
      await engine.renderer.xr.setSession(session);
      session.addEventListener('end', () => { $('boot').hidden = false; });
    } catch (e) {
      console.warn('VR session refused', e);
      $('vrError').textContent = 'הכניסה למשקפיים לא הצליחה. בדקו את הרשאות ה־VR ונסו שוב.';
      $('vrError').hidden = false;
      $('boot').hidden = false;
      return;
    }
  } else if (!ctx.started) {
    $('hint').hidden = false;
    $('hint').textContent = 'לחצו על כדור · החזיקו רווח כשהחיצים ירוקים · שחררו כשהמד בירוק · חיצי המקלדת מזיזים את הקו';
    setTimeout(() => { $('hint').hidden = true; }, 9000);
  }
  if (ctx.started) return;        // re-entering VR after the headset slept: never start twice
  ctx.started = true;
  if (params.has('free')) ui.subtitles.show('pinbot', LINES.welcome.text, 4500);
  // the game: online (the server's lane game) or solo (the same game here, with two bots)
  if (!params.has('free')) {
    ctx.session = createSession(ctx, { net: ctx.net || null, name: ctx.player.name, color: ctx.player.color, seed: Number(params.get('seed')) || (Date.now() % 100000) });
    window.labGame = ctx.session;    // read (never changed) by the live class dashboard
    ctx.duel = createDuelPlay(ctx, ctx.session);
    ctx.hud = createHud(ctx, ctx.session);
    ctx.stages = createStages(ctx, ctx.session);
    ctx.session.onChange(st => { ctx.gameState = st; ctx.walk.game(st, ctx.session.me); if (st.stage === 'summary' && st.summary?.answers?.[ctx.session.me]) window.__gameDone = true; });
    ctx.gameState = ctx.session.state;
  }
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
