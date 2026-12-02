// The duel on this headset: "both throw together at the same pins; whoever knocks more wins".
// The duel's authority headset (a human duelist, or the lane host for two bots) runs the physics: 3-2-1-THROW,
// the duelist throws as usual (left half of the lane), the partner's ball rolls from the right half at the same
// moment, pins are credited to the ball that knocked them, and if the balls touch: slow motion + equal arrows.
import * as THREE from 'three';
import { BALLS, handRelease, powerToHandSpeed } from '../game/model.js';
import { forceArrows } from './forceArrows.js';
import { EV } from '../net/protocol.js';

const SPEC = Object.fromEntries(BALLS.map(b => [b.id, b]));

export function createDuelPlay(ctx, session) {
  const { engine, ui, throws, lane } = ctx;
  let started = null, go = false, partner = null, arrows = null, slowTimer = null;

  const big = ui.panel({
    w: 1.4, h: 0.6, ppm: 500, viewDist: 4, name: 'countdown', realWorld: true,
    draw(g, W, H, text = '') { if (!text) return; g.fillStyle = '#ffb43a'; g.shadowColor = '#ff3fa4'; g.shadowBlur = 30; ui.fitText(g, text, { x: 20, y: 10, w: W - 40, h: H - 20, maxPx: 300, minPx: 40, font: ui.FONT, weight: 800 }); g.shadowBlur = 0; },
  });
  big.mesh.position.set(0, 2.2, -3.5); big.mesh.lookAt(0, 1.6, 1.2); big.mesh.visible = false;
  engine.scene.add(big.mesh);
  const say = (t, ms = 900) => new Promise(r => { big.redraw(t); big.mesh.visible = true; setTimeout(() => { if (ms) big.mesh.visible = false; r(); }, ctx.auto ? 120 : ms); });

  const amAuthority = d => d.authority === session.me || (d.authority === null && session.host === session.me);

  // while it's GO and I'm a duelist on the authority headset: my picked ball only
  session.allowThrow = () => {
    const d = session.state?.duel;
    return go && !!d && d.phase === 'rolling' && (d.pairs[d.idx] || []).includes(session.me);
  };

  // online: the other duelist (a human on another headset) sends their release here
  let partnerRelease = null, waitPartner = null;
  ctx.net?.on(EV.DUEL_RELEASE, d => {
    const st = session.state?.duel; if (!st || session.state.stage !== 'duel' || st.phase !== 'rolling') return;
    const pair = st.pairs[st.idx] || [];
    if (!pair.includes(d.id)) return;
    partnerRelease = d;
    if (waitPartner) waitPartner();
  });
  // …and that duelist's own throw goes to the authority instead of the lane
  throws.hooks.interceptLaunch = ({ ballId, pos, vel, spin }) => {
    const d = session.state?.duel;
    if (!ctx.net || !d || session.state.stage !== 'duel' || d.phase !== 'rolling' || amAuthority(d)) return false;
    if (!(d.pairs[d.idx] || []).includes(session.me)) return false;
    ctx.net.emit(EV.DUEL_RELEASE, { ball: d.picks[session.me] || ballId, pos, vel, spin });
    go = false;
    say('הכדור שלך בדרך!', 1200);
    return true;
  };

  // the partner's ball goes with mine: a bot's at once, a human's when their release arrives (≤ 3 s)
  throws.hooks.afterLaunch = async ({ ballId, as }) => {
    const d = session.state?.duel;
    if (!go || !d || session.state.stage !== 'duel') return;
    go = false;
    const pair = d.pairs[d.idx];
    const meIdx = pair.indexOf(as || session.me);
    const otherId = pair[1 - meIdx];
    const pick = d.picks[otherId] || 'heavy-small';
    const spec = SPEC[pick];
    const human = !session.player(otherId)?.bot && session.online;
    let rel = null;
    if (human) {
      if (!partnerRelease) await new Promise(r => { waitPartner = r; setTimeout(r, 3000); });
      waitPartner = null; rel = partnerRelease; partnerRelease = null;
    }
    const speed = rel ? Math.min(10, Math.hypot(rel.vel.x, rel.vel.z)) : handRelease(powerToHandSpeed(0.55 + Math.random() * 0.4), spec.mass);
    const dir = rel ? Math.atan2(rel.vel.x, -rel.vel.z) : -0.012 - Math.random() * 0.02;
    const x = 0.22;          // the partner rolls from the right half of the lane
    throws.sim.addBall({ ball: spec, pos: { x, y: spec.radius + 0.002, z: 0.2 }, vel: { x: Math.sin(dir) * speed, y: 0, z: -Math.cos(dir) * speed }, spin: rel?.spin || 0 });
    // a mesh for the partner's ball (a clone: both may have picked the same ball)
    const src = lane.balls[pick].mesh;
    const mesh = src.clone(); mesh.material = src.material; mesh.scale.setScalar(1);
    engine.scene.add(mesh);
    partner = { mesh, order: meIdx === 0 ? [0, 1] : [1, 0], pair };
  };

  // keep the partner's ball on its body; slow motion + arrows when the balls touch
  engine.onFrame(() => {
    if (!partner) return;
    const pose = throws.sim.ballPose(1);
    if (pose) { partner.mesh.position.set(pose.p.x, pose.p.y, pose.p.z); partner.mesh.quaternion.set(pose.q.x, pose.q.y, pose.q.z, pose.q.w); }
    if (throws.sim.collided && !arrows) {
      const a = throws.sim.ballPose(0), b = throws.sim.ballPose(1);
      if (a && b) {
        const mid = new THREE.Vector3((a.p.x + b.p.x) / 2, 0.25, (a.p.z + b.p.z) / 2);
        arrows = forceArrows(ctx, mid, new THREE.Vector3(b.p.x - a.p.x, 0, b.p.z - a.p.z), { label: 'אותו כוח על שניכם!' });
        ctx.timeScale = 0.25;
        slowTimer = setTimeout(() => { ctx.timeScale = 1; }, ctx.auto ? 200 : 1800);
      }
    }
  });

  throws.onResult(res => {
    const d = session.state?.duel;
    if (!partner || !d || session.state.stage !== 'duel') return;
    const by = throws.sim.downBy();
    const pins = [by[partner.order[0]] ?? 0, by[partner.order[1]] ?? 0];      // in pair order
    const as = d.authority === null ? undefined : undefined;
    session.act({ type: 'duelResult', pinsA: pins[0], pinsB: pins[1], collided: throws.sim.collided, ...(as ? { as } : {}) });
    const m = partner.mesh; partner = null;
    setTimeout(() => { m.removeFromParent(); arrows?.dispose(); arrows = null; }, ctx.auto ? 300 : 3500);
    ctx.lastDuel = { pins, collided: throws.sim.collided, res };
  });

  // spectators (another headset runs the duel): draw the partner's ball from the stream
  let ghost = null;
  throws.hooks.onRemoteExtra = (s, end = false) => {
    const d = session.state?.duel; if (!d) return;
    const pair = d.pairs[d.idx] || [];
    const pick = d.picks[d.authority === pair[1] ? pair[0] : pair[1]] || 'light-big';
    if (!ghost) { const src = lane.balls[pick].mesh; ghost = src.clone(); ghost.material = src.material; ghost.scale.setScalar(1); engine.scene.add(ghost); }
    ghost.position.set(s[77], s[78], s[79]); ghost.quaternion.set(s[80], s[81], s[82], s[83]);
    if (end) { const g = ghost; ghost = null; setTimeout(() => g.removeFromParent(), ctx.auto ? 300 : 3500); }
  };

  async function run(d) {
    const pair = d.pairs[d.idx];
    await say('3'); await say('2'); await say('1');
    await session.act({ type: 'duelStart' });
    go = true;
    say('זרוק!', 1200);
    const mine = pair.includes(session.me);
    partnerRelease = null;
    const who = mine ? session.me : pair[0];
    // throw for a bot pair (or in the self-play test) at once; for a human who hasn't thrown after 15 s, roll it for
    // them so the class never waits. A lane still resetting from the last duel → try again shortly.
    const auto = async () => {
      if (!go || session.state.stage !== 'duel' || session.state.duel.idx !== d.idx) return;
      const r = await throws.throwPower(0.6 + Math.random() * 0.35, d.picks[who] || 'heavy-small', -1.2, mine ? undefined : who);
      if (r?.kind === 'busy' || r?.kind === 'refused') setTimeout(auto, 700);
    };
    setTimeout(auto, !mine || ctx.auto ? (ctx.auto ? 200 : 900) : 15000);
  }

  return {
    update(st) {
      const d = st.duel; if (!d || st.stage !== 'duel') return;
      const key = `${d.idx}`;
      if (d.phase === 'ready' && amAuthority(d) && started !== key) { started = key; run(d); }
      // the other duelist (online, not the authority): it's GO when the duel starts rolling
      if (d.phase === 'rolling' && !amAuthority(d) && (d.pairs[d.idx] || []).includes(session.me) && started !== key) {
        started = key; go = true; say('זרוק!', 1200);
      }
    },
    reset() { go = false; partner?.mesh.removeFromParent(); partner = null; arrows?.dispose(); arrows = null; ctx.timeScale = 1; clearTimeout(slowTimer); big.mesh.visible = false; session.allowThrow = null; },
  };
}
