// "נוף" : choose the landscape, the hour and the weather, and jump to a window. Headset: a second tag under the exit
// tag on the left wrist opens a panel in front of the player. Desktop: a button over the exit button.
import * as THREE from 'three';
import { VIEWS, TIMES, WEATHERS, choice } from '../game/skies.js';
import { SPOTS } from '../game/floorPlan.js';

const KEY = 'newton-cup-view';
/** The saved choice; ?view= ?time= ?weather= win over it. */
export function firstView(params) {
  let saved = null; try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* private mode */ }
  return choice(saved, params);
}
const ROWS = [['view', 'נוף', VIEWS], ['time', 'שעה', TIMES], ['weather', 'מזג אוויר', WEATHERS]];

export function createViewPanel(ctx) {
  const { engine, input, ui, hall } = ctx;
  let busy = false;
  async function choose(k, id) {
    if (busy || hall.view[k] === id) return;
    busy = true; mark(k, id);
    try {
      const v = await hall.setView({ ...hall.view, [k]: id }, { hide: [ctx.tv.mesh, box, ...(ctx.walk ? [ctx.walk.back.mesh] : [])] });
      ctx.sound.weather(v.weather);
      try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode */ }
    } catch (e) { console.warn('view', e); ui.subtitles.show('pinbot', 'הנוף לא נטען. נסו שוב.', 2600); engine.fade(0, 200); }
    busy = false; mark();
  }
  const walkTo = id => { show(false); dom.hidden = true; ctx.walk.to(id); };

  // ---- desktop ----
  const css = document.createElement('style');
  css.textContent = `
    #viewBtn { position:fixed; right:14px; bottom:64px; z-index:9; font:700 15px Heebo,"Segoe UI",sans-serif; color:#fff; background:rgba(25,17,45,.9); border:1px solid #837093; border-radius:10px; padding:9px 16px; cursor:pointer; }
    #viewBtn:hover { background:#46305e; }
    #viewBox { position:fixed; right:14px; bottom:112px; z-index:9; width:min(372px,calc(100vw - 28px)); max-height:calc(100vh - 130px); overflow:auto; box-sizing:border-box; padding:14px 16px 16px; border-radius:16px; border:1px solid #837093; background:rgba(22,14,40,.95); color:#fff; font:600 15px Heebo,"Segoe UI",sans-serif; }
    #viewBox[hidden] { display:none; } #viewBox h3 { margin:12px 0 6px; font-size:14px; font-weight:600; color:#cfc4e6; } #viewBox h3:first-child { margin-top:0; }
    #viewBox div { display:grid; grid-template-columns:repeat(4,1fr); gap:7px; } #viewBox .g3 { grid-template-columns:repeat(3,1fr); } #viewBox .g2 { grid-template-columns:repeat(2,1fr); }
    #viewBox button { font:inherit; color:#fff; background:#2c2147; border:2px solid #4b3b6b; border-radius:10px; padding:8px 4px; cursor:pointer; }
    #viewBox button:hover { border-color:#cfc4e6; } #viewBox button[aria-pressed=true] { border-color:#72fbe7; background:#24505a; }
    #viewBox img { display:block; width:100%; border-radius:6px; margin-bottom:5px; }
    #viewBtn:focus-visible, #viewBox button:focus-visible { outline:3px solid #72fbe7; outline-offset:2px; }`;
  document.head.append(css);
  const btn = Object.assign(document.createElement('button'), { id: 'viewBtn', type: 'button', textContent: 'נוף והליכה', hidden: true });
  const dom = Object.assign(document.createElement('section'), { id: 'viewBox', dir: 'rtl', hidden: true });
  dom.setAttribute('aria-label', 'נוף, שעה, מזג אוויר והליכה באולם');
  const domBtns = [];
  const add = (title, cls) => { const d = document.createElement('div'); if (cls) d.className = cls; dom.append(Object.assign(document.createElement('h3'), { textContent: title }), d); return d; };
  for (const [k, title, list] of ROWS) {
    const d = add(title, Object.keys(list).length === 3 ? 'g3' : '');
    for (const [id, o] of Object.entries(list)) {
      const b = Object.assign(document.createElement('button'), { type: 'button' });
      if (k === 'view') b.append(Object.assign(new Image(), { src: `assets/views/${id}_s.webp`, alt: '' }));
      b.append(o.label); b.dataset.pick = `${k}:${id}`; b.onclick = () => choose(k, id); d.append(b); domBtns.push([k, id, b]);
    }
  }
  const dw = add('ללכת אל', 'g2');
  for (const [id, o] of Object.entries(SPOTS)) { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: o.label }); b.dataset.walk = id; b.onclick = () => walkTo(id); dw.append(b); }
  document.body.append(btn, dom);
  btn.onclick = () => { document.exitPointerLock?.(); dom.hidden = !dom.hidden; btn.setAttribute('aria-expanded', String(!dom.hidden)); };

  // ---- headset ----
  const box = new THREE.Group(); box.name = 'viewPanel'; box.visible = false; engine.scene.add(box);
  const cards = [];
  let built = false;
  function build() {
    if (built) return; built = true;
    const W = 0.94, H = 0.7, VD = 0.85;
    const bg = ui.panel({
      w: W, h: H, ppm: 800, viewDist: VD, name: 'viewPanel',
      draw(g, w, h) {
        ui.rr(g, 4, 4, w - 8, h - 8, 30); g.fillStyle = '#19112d'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#837093'; g.stroke();
        g.fillStyle = '#ffffff'; ui.fitText(g, 'הנוף שבחוץ', { x: 190, y: 16, w: w - 220, h: 62, maxPx: 46, minPx: ui.minPx(800, VD), font: ui.FONT, weight: 800, align: 'right' });
      },
    });
    box.add(bg.mesh);
    const close = ui.button3d('סגירה', () => show(false), { w: 0.17, h: 0.07, viewDist: VD, style: 'plain' });
    close.mesh.position.set(-W / 2 + 0.115, H / 2 - 0.055, 0.004); box.add(close.mesh);
    let y = H / 2 - 0.115;
    const row = (n, h, make) => { const gap = 0.014, cw = (W - 0.06 - gap * (n - 1)) / n; for (let i = 0; i < n; i++) { const m = make(i, cw, h); m.position.set(W / 2 - 0.03 - cw / 2 - i * (cw + gap), y - h / 2, 0.004); box.add(m); } y -= h + 0.022; };
    for (const [k, , list] of ROWS) {
      const ids = Object.keys(list);
      row(ids.length, k === 'view' ? 0.2 : 0.095, (i, w, h) => {
        let img = null;
        const c = ui.card({ w, h, label: list[ids[i]].label, viewDist: VD, name: `view:${k}`, onSelect: () => { ctx.sound.click(); choose(k, ids[i]); }, icon: k === 'view' ? (g, x, y0, iw, ih) => { if (img?.complete) g.drawImage(img, x - 12, y0 - 12, iw + 24, ih + 16); } : undefined });
        if (k === 'view') { img = new Image(); img.onload = () => mark(); img.src = `assets/views/${ids[i]}_s.webp`; }
        cards.push([k, ids[i], c]); return c.mesh;
      });
    }
    const places = Object.entries(SPOTS);
    row(places.length, 0.105, (i, w, h) => ui.button3d(places[i][1].label, () => walkTo(places[i][0]), { w, h, viewDist: VD, style: 'plain' }).mesh);
    // over the balls, the rack and the subtitles; under the exit question and the pointer
    box.traverse(o => { if (o.isMesh) { o.material.depthTest = false; o.renderOrder = o === bg.mesh ? 10011 : 10012; } });
    mark();
  }
  function mark(k, id) {
    const v = { ...hall.view, ...(k ? { [k]: id } : {}) };
    for (const [a, b, el] of domBtns) el.setAttribute('aria-pressed', String(v[a] === b));
    for (const [a, b, c] of cards) c.setState(v[a] === b ? 'sel' : 'idle');
  }
  const head = new THREE.Vector3(), fwd = new THREE.Vector3(), q = new THREE.Quaternion();
  function show(on) {
    if (on) {
      build(); engine.headPosition(head); fwd.set(0, 0, -1).applyQuaternion(engine.headQuaternion(q)); fwd.y = 0; fwd.normalize();
      box.position.copy(head).addScaledVector(fwd, 0.8); box.position.y -= 0.22; box.lookAt(head);
    }
    box.visible = on;
  }
  const tag = ui.button3d('נוף', () => show(!box.visible), { w: 0.12, h: 0.045, viewDist: 0.45, style: 'plain' });
  tag.mesh.material.depthTest = false; tag.mesh.renderOrder = 10010; tag.mesh.position.set(0, -0.052, 0);
  ctx.exit.tag.mesh.add(tag.mesh);                 // under the exit tag, wherever that one is

  engine.onFrame(() => {
    const xr = engine.isXR();
    btn.hidden = xr || !ctx.started; if (btn.hidden) dom.hidden = true;
    if (!xr && box.visible) show(false);
  });
  mark();
  return { show, choose, box, tag, get busy() { return busy; } };
}
