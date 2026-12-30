// Unified pointing: XR controller rays (trigger = select, grip = grab) and desktop mouse/crosshair.
import * as THREE from 'three';
import { trackedHand } from './trackedHand.js';

const HOVER_EMISSIVE = new THREE.Color(0x3cc4bc);

export function createInput(engine) {
  const { renderer, scene, camera } = engine;
  const handlers = new Map();          // Object3D -> {onSelect, onHover, grabbable, onGrab, onRelease}
  const targets = [];
  const ray = new THREE.Raycaster();
  ray.far = 12;
  let enabled = true, modal = false, lastPoint = null;
  const selected = new Set();         // told about every real selection (the hint clock, stages/hud.js)
  const tip = new THREE.Vector3(), center = new THREE.Vector3();

  // ---- registration & hover highlight ----
  function ownMaterials(obj) {
    obj.traverse(o => {
      if (!o.isMesh || o.userData.__ownMat) return;
      o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone();
      o.userData.__ownMat = true;
    });
  }
  function setHover(obj, on) {
    const h = handlers.get(obj);
    if (!h || h.hovered === on) return;
    h.hovered = on;
    if (!h.noHighlight) obj.traverse(o => {
      if (!o.isMesh || !o.material.emissive) return;
      if (on) { o.userData.__em = o.material.emissive.clone(); o.material.emissive.lerp(HOVER_EMISSIVE, 0.45); }
      else if (o.userData.__em) o.material.emissive.copy(o.userData.__em);
    });
    h.onHover?.(on);
  }
  function findTarget(o) { while (o && !handlers.has(o)) o = o.parent; return o; }
  // `always` targets (the exit) work while input is off; while the exit question is up, only its own buttons do
  const open = h => (modal ? h.always === 'modal' : enabled || !!h.always);
  const live = obj => !!obj && handlers.has(obj) && open(handlers.get(obj));
  function pick() {
    const hits = ray.intersectObjects(targets, true);
    for (const h of hits) {
      let o = h.object, visible = true;
      for (let p = o; p; p = p.parent) if (!p.visible) { visible = false; break; }
      if (!visible) continue;
      const t = findTarget(o);
      if (t && handlers.get(t).enabled !== false && open(handlers.get(t))) return { obj: t, point: h.point, distance: h.distance };
    }
    return null;
  }

  // ---- XR controllers ----
  const pointers = [];
  const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
  for (let i = 0; i < 2; i++) {
    const ctrl = renderer.xr.getController(i);
    const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x9fe8e2, transparent: true, opacity: 0.7 }));
    line.scale.z = 3;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    ctrl.add(line);
    engine.rig.add(ctrl);
    scene.add(dot);
    const grip = renderer.xr.getControllerGrip(i);
    engine.rig.add(grip);
    const hand = renderer.xr.getHand(i);
    engine.rig.add(hand);
    const p = { ctrl, grip, hand: trackedHand(hand), line, dot, hover: null, grabbed: null, source: null, handedness: null };
    dot.visible = line.visible = false;
    ctrl.addEventListener('connected', e => { p.source = e.data; p.handedness = e.data.handedness; });
    ctrl.addEventListener('disconnected', () => { resetPointer(p); p.source = null; p.handedness = null; });
    // Bare hands are driven by joints below. Never also process the browser's synthetic trigger.
    ctrl.addEventListener('selectstart', () => !p.source?.hand && live(p.hover) && select(p.hover, p));
    ctrl.addEventListener('squeezestart', () => !p.source?.hand && live(p.hover) && grab(p, p.hover, grip));
    ctrl.addEventListener('squeezeend', () => { if (!p.source?.hand) release(p); });
    pointers.push(p);
  }
  renderer.xr.addEventListener('sessionend', () => pointers.forEach(resetPointer));

  function hover(p, obj) {
    if (obj === p.hover) return;
    const prev = p.hover;
    p.hover = obj;
    if (prev && !pointers.some(other => other.hover === prev)) setHover(prev, false);
    if (obj) { setHover(obj, true); if (!handlers.get(obj)?.quiet) pulse(p); }
  }
  function resetPointer(p) {
    hover(p, null);
    p.line.visible = p.dot.visible = false;
    p.hand.hide();
    if (p.grabbed) {
      const { obj, parent, managed } = p.grabbed;
      p.grabbed = null;
      if (managed) handlers.get(obj)?.onCancel?.();
      else parent.attach(obj);
    }
  }
  // Direct pickup also works when the pointing ray has already passed through the ball.
  function nearBall(p) {
    p.hand.anchor.getWorldPosition(tip);
    let best = null, gap = 0.045;
    for (const obj of targets) {
      const h = handlers.get(obj);
      if (!h.touchRadius || !open(h) || h.enabled === false || !obj.visible || !obj.parent?.visible) continue;
      const d = obj.getWorldPosition(center).distanceTo(tip) - h.touchRadius;
      if (d < gap) { gap = d; best = obj; }
    }
    return best;
  }

  function pulse(p, v = 0.25, ms = 25) {
    try { p.source?.gamepad?.hapticActuators?.[0]?.pulse(v, ms); } catch { /* no haptics */ }
  }

  // ---- desktop mouse ----
  const mouse = { ndc: new THREE.Vector2(0, 0), hover: null, grabbed: null, locked: false };
  const canvas = renderer.domElement;
  canvas.addEventListener('pointermove', e => {
    if (!mouse.locked) mouse.ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  });
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('click', e => {
    const dragged = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6;
    if (dragged || e.detail > 1) return;          // a look-drag or the 2nd click of a double-click is not a selection
    if (enabled && !engine.isXR() && mouse.hover) { lastPoint = mouse.hit; select(mouse.hover); }
  });
  document.addEventListener('pointerlockchange', () => {
    mouse.locked = document.pointerLockElement === canvas;
    if (mouse.locked) mouse.ndc.set(0, 0);
    document.body.classList.toggle('locked', mouse.locked);
  });
  addEventListener('keydown', e => {
    if (e.code !== 'KeyE' || engine.isXR()) return;
    if (mouse.grabbed) release(mouse); else if (mouse.hover) grab(mouse, mouse.hover, camera);
  });

  function select(obj, pointer) {
    const h = handlers.get(obj);
    if (!h || h.enabled === false) return;
    if (pointer) lastPoint = pointer.hit;
    selected.forEach(f => f(obj));
    h.onSelect?.(obj, pointer);
  }
  function grab(p, obj, holder = p.ctrl) {
    const h = handlers.get(obj);
    if (!h?.grabbable || h.enabled === false) return;
    if ([...pointers, mouse].some(q => q.grabbed?.obj === obj)) return;      // already in the other hand
    if (h.onGrab) {                                    // the owner attaches (lab handling)
      if (h.onGrab(obj, holder) === false) return;
      p.grabbed = { obj, managed: true };
    } else { p.grabbed = { obj, parent: obj.parent }; holder.attach(obj); }
    if (p !== mouse) pulse(p, 0.45, 40);
  }
  function release(p) {
    if (!p.grabbed) return;
    const { obj, parent, managed } = p.grabbed;
    p.grabbed = null;
    if (!managed) parent.attach(obj);
    handlers.get(obj)?.onRelease?.(obj);
  }
  // desktop press-and-drag of grabbable props (a drag that starts elsewhere still looks around)
  let drag = null;
  canvas.addEventListener('pointerdown', e => {
    if (!enabled || engine.isXR() || !drag || mouse.locked || e.button !== 0) return;
    const obj = mouse.hover; if (!obj || !handlers.get(obj)?.grabbable) return;
    mouse.pending = { obj, x: e.clientX, y: e.clientY };          // a click, unless the mouse moves while pressed
  });
  addEventListener('pointermove', e => {
    const p = mouse.pending; if (!p || mouse.grabbed) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return;
    mouse.pending = null;
    drag.begin(); ray.setFromCamera(mouse.ndc, camera); drag.move(ray.ray);
    grab(mouse, p.obj, drag.holder);
  });
  addEventListener('pointerup', () => { mouse.pending = null; if (mouse.grabbed?.managed) release(mouse); });

  // ---- per-frame hover ----
  engine.onFrame(() => {
    if (engine.isXR()) {
      for (const p of pointers) {
        const hand = p.source?.hand;
        const wasPinching = p.hand.pinching;
        if (!p.source || p.source.targetRayMode === 'gaze' || (hand ? !p.hand.update() : !p.ctrl.visible)) {
          resetPointer(p);
          continue;
        }
        if (p.grabbed) {
          p.line.visible = p.dot.visible = false;
          hover(p, null);
          if (hand && !p.hand.pinching) release(p);
          continue;
        }
        p.ctrl.updateWorldMatrix(true, false);
        ray.ray.origin.setFromMatrixPosition(p.ctrl.matrixWorld);
        ray.ray.direction.set(0, 0, -1).transformDirection(p.ctrl.matrixWorld);
        const near = hand && nearBall(p);
        const hit = !near && p.ctrl.visible && pick();
        const obj = near || hit?.obj || null;
        hover(p, obj);
        p.line.visible = !near && p.ctrl.visible;
        p.dot.visible = false;
        p.line.material.opacity = hit ? 0.85 : 0.32;
        p.line.scale.z = hit ? hit.distance : 0.42;
        p.hit = hit ? hit.point : null;
        if (hit) { p.dot.visible = true; p.dot.position.copy(hit.point); }
        if (hand && !wasPinching && p.hand.pinching && live(obj)) {
          if (handlers.get(obj).grabbable) grab(p, obj, p.hand.anchor);
          else select(obj, p);
        }
      }
    } else {
      ray.setFromCamera(mouse.ndc, camera);
      if (mouse.grabbed && drag) drag.move(ray.ray);
      const hit = pick();
      mouse.hit = hit ? hit.point : null;
      const obj = hit?.obj ?? null;
      if (obj !== mouse.hover) { if (mouse.hover) setHover(mouse.hover, false); if (obj) setHover(obj, true); mouse.hover = obj; }
      canvas.style.cursor = obj ? 'pointer' : 'default';
    }
  });

  return {
    register(obj, opts) {
      if (!handlers.has(obj)) targets.push(obj);
      handlers.set(obj, { ...opts, hovered: false });
      if (!opts.noHighlight) ownMaterials(obj);
      return obj;
    },
    unregister(obj) {
      if (!handlers.has(obj)) return;
      setHover(obj, false);
      handlers.delete(obj);
      targets.splice(targets.indexOf(obj), 1);
      for (const p of [...pointers, mouse]) if (p.hover === obj) p.hover = null;
    },
    onSelected(f) { selected.add(f); return () => selected.delete(f); },
    setEnabled(v) { enabled = v; if (!v) pointers.forEach(resetPointer); },
    /** The exit question is up: nothing else can be clicked. */
    setModal(v) { modal = v; if (v) pointers.forEach(resetPointer); },
    /** Where the last selection hit, in the world. */
    get point() { return lastPoint; },
    /** Where a pointer is on `obj` right now, or null. */
    pointOn(obj) { for (const p of engine.isXR() ? pointers : [mouse]) if (p.hover === obj && p.hit) return p.hit; return null; },
    clearGrab(p) { if (p) p.grabbed = null; },
    get usingHands() { return engine.isXR() && pointers.some(p => p.source?.hand); },
    get modal() { return modal; },
    setTargetEnabled(obj, v) { const h = handlers.get(obj); if (h) h.enabled = v; },
    /** Desktop drag holder for grabbable props: { holder, begin(), move(ray) } or null. */
    setDragHolder(d) { drag = d; },
    /** Programmatic select (auto-play tests). */
    select,
    hovered: () => mouse.hover ?? pointers.find(p => p.hover)?.hover ?? null,
    pointers, mouse,
  };
}
