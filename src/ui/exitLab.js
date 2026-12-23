// The way out, always there. Desktop: a button in the corner. Headset: a "יציאה" tag on the left wrist (point at it with
// the other hand and pull the trigger); with one controller it floats low on the left instead. Both ask once, then
// leave: the VR session ends and the page reloads to its start screen, which links back to the labs' site.
// It works while the game has input switched off (films, cut-scenes, the teacher's curtain): see `always` in core/input.js.
import * as THREE from 'three';

export function createExitLab(ctx, { note = '' } = {}) {
  const { engine, input, ui } = ctx;
  let leaving = false;

  async function leave() {
    if (leaving) return; leaving = true;
    try { await engine.renderer.xr.getSession?.()?.end(); } catch { /* the session had already ended */ }
    location.reload();                    // silence, timers and the network all stop; saved progress is offered on the start screen
  }

  // ---- desktop ----
  const css = document.createElement('style');
  css.textContent = `
    #exitLab { position:fixed; right:14px; bottom:14px; z-index:9; font:700 15px Heebo,"Segoe UI",sans-serif; color:#fff; background:rgba(8,12,20,.86); border:1px solid #8096ac; border-radius:10px; padding:9px 16px; cursor:pointer; }
    #boot:has(#enterVR[hidden]) #exitWhere { display:none; } #boot #exitWhere { margin:8px 0 0; }
    #exitLab:hover { background:#24384e; }
    #exitAsk { border:1px solid #8096ac; border-radius:16px; background:#0d1626; color:#eef2f8; font:500 17px/1.5 Heebo,"Segoe UI",sans-serif; padding:26px 30px; max-width:min(420px,86vw); text-align:center; }
    #exitAsk::backdrop { background:rgba(4,8,16,.66); }
    #exitAsk h2 { margin:0 0 6px; font-size:25px; } #exitAsk p { margin:0 0 20px; color:#c4d3e3; }
    #exitAsk div { display:flex; gap:12px; justify-content:center; flex-wrap:wrap; }
    #exitAsk button { font:700 17px Heebo,"Segoe UI",sans-serif; border-radius:10px; padding:11px 22px; cursor:pointer; border:1px solid #8096ac; background:#16233a; color:#fff; }
    #exitAsk button.go { background:#d9502f; border-color:#d9502f; }
    #exitLab:focus-visible, #exitAsk button:focus-visible { outline:3px solid #96f8fa; outline-offset:3px; }`;
  document.head.append(css);
  const btn = Object.assign(document.createElement('button'), { id: 'exitLab', type: 'button', textContent: 'יציאה מהניסוי', hidden: true });
  const dlg = Object.assign(document.createElement('dialog'), { id: 'exitAsk', dir: 'rtl' });
  dlg.setAttribute('aria-labelledby', 'exitAskT');
  dlg.innerHTML = '<h2 id="exitAskT">לצאת מהניסוי?</h2><p></p><div><button type="button" class="stay">להמשיך בניסוי</button><button type="button" class="go">יציאה</button></div>';
  dlg.querySelector('p').textContent = note;
  document.body.append(btn, dlg);
  // on the start screen, under the buttons, once there is a headset
  const where = Object.assign(document.createElement('p'), { id: 'exitWhere', className: 'fine', textContent: 'ליציאה, הצביעו על התג ביד שמאל וצבטו או לחצו על ההדק.' });
  document.getElementById('handTip')?.after(where);
  btn.onclick = () => { document.exitPointerLock?.(); dlg.showModal(); };
  dlg.querySelector('.stay').onclick = () => dlg.close();
  dlg.querySelector('.go').onclick = leave;

  // ---- headset: the tag ----
  const top = (p, order) => { p.mesh.renderOrder = order; p.mesh.material.fog = false; return p; };     // drawn over fades and curtains
  function tagButton(label, onSelect, { w, h, viewDist, fill, order, always }) {
    let hover = false;
    const ppm = Math.max(900, Math.round(200 / h));
    const p = top(ui.panel({
      w, h, ppm, viewDist, depthTest: false, name: `exit:${label}`,
      draw(g, W, H) {
        ui.rr(g, 4, 4, W - 8, H - 8, H / 3.4); g.fillStyle = hover ? '#ffffff' : fill; g.fill();
        g.lineWidth = 6; g.strokeStyle = '#ffffff'; g.stroke();
        g.fillStyle = hover ? '#0d1626' : '#ffffff';
        ui.fitText(g, label, { x: H * 0.25, y: H * 0.1, w: W - H * 0.5, h: H * 0.8, maxPx: Math.round(H * 0.5), minPx: ui.minPx(ppm, viewDist), font: ui.FONT, weight: 700 });
      },
    }), order);
    p.mesh.name = `exit:${label}`;
    input.register(p.mesh, { onSelect, onHover: on => { hover = on; p.redraw(); }, noHighlight: true, always });
    return p;
  }
  const tag = tagButton('יציאה', () => ask(true), { w: 0.12, h: 0.045, viewDist: 0.45, fill: '#d9502f', order: 10010, always: true });
  tag.mesh.visible = false;

  // ---- headset: the question ----
  const box = new THREE.Group(); box.name = 'exitAsk'; box.visible = false; engine.scene.add(box);
  const board = top(ui.panel({
    w: 0.78, h: 0.44, ppm: 1000, viewDist: 1, depthTest: false, name: 'exitAsk',
    draw(g, W, H) {
      ui.rr(g, 4, 4, W - 8, H - 8, 36); g.fillStyle = '#0d1626'; g.fill(); g.lineWidth = 6; g.strokeStyle = '#8096ac'; g.stroke();
      g.fillStyle = '#ffffff'; ui.fitText(g, 'לצאת מהניסוי?', { x: 40, y: 26, w: W - 80, h: 100, maxPx: 72, minPx: ui.minPx(1000, 1), font: ui.FONT, weight: 800 });
      g.fillStyle = '#c4d3e3'; ui.fitText(g, note, { x: 40, y: 134, w: W - 80, h: 116, maxPx: 40, minPx: ui.minPx(1000, 1), font: ui.FONT, weight: 500 });
    },
  }), 10020);
  const go = tagButton('יציאה', leave, { w: 0.3, h: 0.1, viewDist: 1, fill: '#d9502f', order: 10021, always: 'modal' });
  const stay = tagButton('להמשיך', () => ask(false), { w: 0.3, h: 0.1, viewDist: 1, fill: '#24384e', order: 10021, always: 'modal' });
  go.mesh.position.set(-0.18, -0.13, 0.01); stay.mesh.position.set(0.18, -0.13, 0.01);
  box.add(board.mesh, go.mesh, stay.mesh);

  const head = new THREE.Vector3(), fwd = new THREE.Vector3(), spot = new THREE.Vector3(), q = new THREE.Quaternion();
  const forward = () => { engine.headPosition(head); fwd.set(0, 0, -1).applyQuaternion(engine.headQuaternion(q)); fwd.y = 0; if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1); fwd.normalize(); };
  function ask(on) {
    input.setModal(on); box.visible = on;
    if (!on) return;
    forward();
    box.position.copy(head).addScaledVector(fwd, 1); box.position.y -= 0.08;
    box.lookAt(head);
  }

  engine.onFrame(() => {
    const xr = engine.isXR();
    btn.hidden = xr || !ctx.started;
    if (!xr) { tag.mesh.visible = false; if (box.visible) ask(false); return; }
    const on = input.pointers.filter(p => p.source && (!p.source.hand || p.hand.mesh.visible));
    const left = on.find(p => p.handedness === 'left');
    tag.mesh.visible = on.length > 0 && !box.visible;
    if (left && on.length > 1) {                  // on the wrist, just behind the watch and in its plane: from no angle does it cover it
      const wrist = left.source.hand ? left.hand.wrist : left.grip;
      if (tag.mesh.parent !== wrist) {
        wrist.add(tag.mesh);
        tag.mesh.position.set(0, 0.025, left.source.hand ? 0.06 : 0.1336);
        tag.mesh.rotation.set(-Math.PI / 2.4, 0, 0);
      }
      return;
    }
    if (tag.mesh.parent !== engine.scene) { engine.scene.add(tag.mesh); forward(); }
    engine.headPosition(head);
    const n = fwd.clone(); forward(); if (n.lengthSq() > 0 && n.dot(fwd) > 0.75) fwd.copy(n);      // follows only a real turn of the body
    spot.copy(head).addScaledVector(fwd, 0.5).add(new THREE.Vector3(fwd.z, 0, -fwd.x).multiplyScalar(0.3)); spot.y -= 0.42;
    tag.mesh.position.copy(spot); tag.mesh.lookAt(head);
  });

  return { ask, leave, tag, box };
}
