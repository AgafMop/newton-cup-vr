// The goodbye question of every lab: "how was it?", five flat smileys on a white tile in the air, each one a button.
// The same file in all the labs (source: grade9-labs/connect/smileys.js); the theme only colours the tile's edge.
// 1 = not at all, on the right, to 5 = very much, on the left. The choice goes to window.labMood, and the class dashboard's
// connector (lab-connect.js) sends it. No answer within a minute: the lab simply goes on.
export const MOODS = [
  { v: 1, text: 'לא מרוצה בכלל', color: '#d8402f' },
  { v: 2, text: 'לא מרוצה', color: '#f0853a' },
  { v: 3, text: 'בסדר', color: '#f7c63a' },
  { v: 4, text: 'מרוצה', color: '#9ccb3b' },
  { v: 5, text: 'מרוצה מאוד', color: '#2fa856' },
];
const EDGE = { bubble: '#3cc4bc', tyre: '#ffb62e', ball: '#ff3fa4', beetle: '#d9a93f' };

/** A flat smiley in a 48 × 48 box, the same drawing as on the dashboard. */
function drawFace(g, v, color) {
  const p = (d, w, fill) => { const q = new Path2D(d); if (fill) { g.fillStyle = fill; g.fill(q); } if (w) { g.lineWidth = w; g.stroke(q); } };
  g.fillStyle = color; g.beginPath(); g.arc(24, 24, 22, 0, 7); g.fill();
  g.strokeStyle = '#1c2733'; g.lineCap = g.lineJoin = 'round';
  if (v === 5) p('M16.5 23l-5-5a2.9 2.9 0 0 1 5-3 2.9 2.9 0 0 1 5 3zM31.5 23l-5-5a2.9 2.9 0 0 1 5-3 2.9 2.9 0 0 1 5 3z', 0, '#d8203a'); else p('M17 19v2M31 19v2', 4.6);
  if (v === 1) p('M12.5 12.5l7 3M35.5 12.5l-7 3', 2.8);
  p(['M15 33Q24 24 33 33', 'M16 32Q24 27 32 32', 'M16 31H32', 'M15 28Q24 36 33 28', 'M13 27H35Q33 38 24 38T13 27Z'][v - 1], v === 5 ? 2.2 : 2.8, v === 5 && '#fff');
}

/**
 * scene, head(v) → world position of the eyes, look(q) → world rotation of the head, isXR() → in a headset?
 * fov() → { v, aspect } of the desktop camera; tips() → [{ at: Vector3, pulse?() }] world points that can touch; sound(name) 'near' | 'pick'
 */
export function createSmileys(THREE, { scene, theme = 'bubble', head, look, isXR, fov, tips = () => [], sound = () => {} }) {
  const STEP = 0.132, SIDE = 0.12, LIFT = 0.014, W = STEP * 5 + 0.05, HIGH = 0.292, PPM = 2400, FONT = 'Heebo, "Segoe UI", Arial, sans-serif';
  const trash = [], group = new THREE.Group(); group.name = 'smileys'; group.visible = false;
  const keep = x => { trash.push(x); return x; };

  /** A drawn rectangle. Everything is painted in order, so nothing on the tile fights with the tile. */
  function sheet(w, h, order, parent, draw) {
    const c = document.createElement('canvas'); c.width = Math.round(w * PPM); c.height = Math.round(h * PPM);
    const g = c.getContext('2d'), tex = keep(new THREE.CanvasTexture(c)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const o = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), keep(new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false, fog: false })));
    o.renderOrder = order; parent.add(o);
    let was; o.userData.draw = (...a) => { const k = JSON.stringify(a); if (k === was) return; was = k; g.clearRect(0, 0, c.width, c.height); draw(g, c.width, c.height, ...a); tex.needsUpdate = true; };
    o.userData.again = () => { const a = was && JSON.parse(was); was = undefined; if (a) o.userData.draw(...a); };
    return o;
  }
  const box = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  const text = (g, t, x, y, px, weight, color) => { g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${weight} ${px}px ${FONT}`; g.fillStyle = color; g.fillText(t, x, y); };

  const card = sheet(W + 0.03, HIGH + 0.03, 20, group, (g, w, h) => {
    const m = 0.015 * PPM, r = 0.028 * PPM;
    g.shadowColor = 'rgba(6,16,28,.5)'; g.shadowBlur = m * 0.9; g.shadowOffsetY = m * 0.25; g.fillStyle = '#fff'; box(g, m, m, w - 2 * m, h - 2 * m, r); g.fill();
    g.shadowColor = 'transparent'; g.lineWidth = 0.004 * PPM; g.strokeStyle = EDGE[theme]; box(g, m + g.lineWidth / 2, m + g.lineWidth / 2, w - 2 * m - g.lineWidth, h - 2 * m - g.lineWidth, r - g.lineWidth / 2); g.stroke();
  });
  const title = sheet(W - 0.04, 0.078, 21, group, (g, w, h, t, sub) => { text(g, t, w / 2, sub ? h * 0.3 : h * 0.5, 0.034 * PPM, 800, '#193b50'); if (sub) text(g, sub, w / 2, h * 0.78, 0.0205 * PPM, 500, '#4d6677'); });
  title.position.set(0, HIGH / 2 - 0.054, 0.001);
  const word = sheet(0.24, 0.036, 21, group, (g, w, h, t) => { if (t) text(g, t, w / 2, h / 2, 0.0235 * PPM, 700, '#193b50'); });

  const ROW = -0.028;
  const items = MOODS.map((m, i) => {
    const o = new THREE.Group(); o.name = `smiley:${m.v}`; o.position.set((2 - i) * STEP, ROW, 0); group.add(o);
    const shade = sheet(SIDE + 0.02, SIDE + 0.02, 22, o, (g, w, h) => { const k = 0.01 * PPM; g.shadowColor = 'rgba(20,50,75,.42)'; g.shadowBlur = k * 0.8; g.shadowOffsetY = k * 0.45; g.fillStyle = '#c9d8e2'; box(g, k, k, w - 2 * k, h - 2 * k, 0.02 * PPM); g.fill(); });
    const face = sheet(SIDE, SIDE, 23, o, (g, w, h, on) => {
      const l = (on ? 0.0045 : 0.002) * PPM; g.fillStyle = on ? '#eef7fc' : '#fff'; g.strokeStyle = on ? '#226a9b' : '#c3d3de'; g.lineWidth = l; box(g, l / 2, l / 2, w - l, h - l, 0.019 * PPM); g.fill(); g.stroke();
      const s = w * 0.8 / 48; g.translate(w * 0.1, h * 0.1); g.scale(s, s); drawFace(g, m.v, m.color); g.setTransform(1, 0, 0, 1, 0, 0);
    });
    shade.position.z = 0.001; face.name = o.name; face.userData.draw(false);
    return { ...m, o, shade, hit: face, home: o.position.clone(), near: 0, point: false, size: 0, z: LIFT };
  });
  card.userData.draw(); items.forEach(it => it.shade.userData.draw());
  // where the hand touches, so the student sees what to touch with
  const dots = [0, 1].map(() => { const o = new THREE.Mesh(keep(new THREE.SphereGeometry(0.0065, 14, 10)), keep(new THREE.MeshBasicMaterial({ color: 0x226a9b, transparent: true, toneMapped: false, fog: false }))); o.renderOrder = 30; o.visible = false; scene.add(o); return o; });
  scene.add(group);

  const H = new THREE.Vector3(), F = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler();
  let yaw = 0, T = 0, done = null, picked = null, gone = 0, closing = false, limit = 60, scale = 1, following = false, armed = false, open = 0;
  const headYaw = () => { F.set(0, 0, -1).applyQuaternion(look(Q)); return Math.atan2(-F.x, -F.z); };

  /** In a headset: within arm's reach, at chest height, leaning back towards the eyes. On a screen: in the middle of the view. */
  function place() {
    head(H);
    if (isXR()) {
      scale = 1; group.position.set(H.x - Math.sin(yaw) * 0.46, H.y - 0.19, H.z - Math.cos(yaw) * 0.46);
      group.rotation.set(-0.36, yaw, 0, 'YXZ');
    } else {
      const f = fov(), d = 0.75, half = Math.tan(f.v * Math.PI / 360) * d, pitch = E.setFromQuaternion(look(Q), 'YXZ').x;
      scale = Math.min(1.12, half * f.aspect * 2 * 0.94 / W); group.rotation.set(pitch, yaw, 0, 'YXZ');
      group.position.set(0, 0, -d).applyEuler(group.rotation).add(H);
    }
  }

  function end(v) { const f = done; done = null; group.visible = false; dots.forEach(o => { o.visible = false; }); f?.(v); }
  function pick(v) {
    if (!done || picked || closing || T < 0.7) return false;
    picked = items[v - 1]; gone = 0; window.labMood = { v, t: Date.now() };
    title.userData.draw('תודה!'); sound('pick', v);
    return true;
  }

  function frame(dt) {
    if (!group.visible) return;
    T += dt;
    if (!picked) {                                                    // turned far away: come back in front, gently
      let d = headYaw() - yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) > 0.9 || following) { following = Math.abs(d) > 0.06; yaw += d * Math.min(1, dt * 2.5); place(); }
    }
    const shut = closing || (picked && gone > 1.35);
    open += ((shut ? 0 : 1) - open) * Math.min(1, dt * 10); group.scale.setScalar(Math.max(0.001, scale * (0.85 + 0.15 * open)));
    for (const o of [card, title, word]) o.material.opacity = open;
    group.updateMatrixWorld(true);

    // touching with a controller or a finger: it presses the button in, like a real one
    let touch = null, close = null, best = 0.11, clear = true; const list = isXR() && !picked && !closing ? tips() : [];
    dots.forEach((o, i) => { const t = list[i]; o.visible = !!t; if (t) o.position.copy(t.at); });
    items.forEach(it => { it.push = LIFT; });
    for (const t of list) {
      group.worldToLocal(P.copy(t.at));
      const it = items.find(q => Math.abs(P.x - q.home.x) < STEP / 2 && Math.abs(P.y - q.home.y) < SIDE / 2 + 0.008); if (!it || P.z < -0.09) continue;
      if (P.z < best) { best = P.z; close = { it, t }; }
      if (P.z < LIFT) it.push = Math.max(0.002, P.z);
      if (P.z < 0.006) { clear = false; touch = { it, t }; }
    }
    if (T > 0.7 && clear) armed = true;                               // a hand that was already there does not count as a touch
    for (const it of items) {
      const on = !picked && !closing && (it.point || close?.it === it);
      if (on && !it.on) { sound('near'); if (close?.it === it) close.t.pulse?.(0.2, 20); }
      it.on = on; it.near += ((on || picked === it ? 1 : 0) - it.near) * Math.min(1, dt * 14);
      it.size += ((T > 0.12 + (it.v - 1) * 0.06 ? 1 : 0) - it.size) * Math.min(1, dt * 12);
      const lift = armed && it.push < LIFT ? it.push : LIFT + it.near * 0.006;
      it.z += (lift - it.z) * Math.min(1, dt * 22);
      it.hit.userData.draw(on || picked === it); it.hit.position.z = it.z;
      const other = picked && picked !== it ? Math.max(0.22, 1 - gone * 4) : 1;
      it.hit.material.opacity = it.size * open * other; it.shade.material.opacity = it.size * open * other;
      it.o.scale.setScalar((0.7 + 0.3 * it.size) * (1 + it.near * 0.05 + (picked === it ? Math.sin(Math.min(1, gone * 3) * Math.PI) * 0.12 : 0)));
    }
    const w = picked || items.find(it => it.on);
    word.userData.draw(w ? w.text : ''); if (w) word.position.set(w.home.x + (w.v === 1 ? -0.012 : w.v === 5 ? 0.012 : 0), ROW - SIDE / 2 - 0.027, 0.002);
    if (picked) { gone += dt; if (gone > 1.8) end(picked.v); }
    else if (closing) { gone += dt; if (gone > 0.5) end(null); }
    else if (touch && armed) { if (pick(touch.it.v)) touch.t.pulse?.(0.7, 90); }
    else if (T > limit) { closing = true; gone = 0; }
  }

  return {
    group, items, frame, pick,
    get open() { return !!done; }, get picked() { return picked?.v ?? null; },
    /** Half the width of a button in the world, for labs that aim by distance. */
    get reach() { return STEP / 2 * scale; },
    /** The ray or the mouse is over a smiley. */
    hover(v, on) { items[v - 1].point = on; },
    /** Ask once. Resolves with 1–5, or null when nobody answers. */
    ask({ seconds = 60 } = {}) {
      window.labMood = null; T = 0; picked = null; closing = false; gone = 0; limit = seconds; following = false; armed = false; open = 0;
      items.forEach(it => { it.size = 0; it.near = 0; it.point = false; it.on = false; });
      yaw = headYaw(); place(); title.userData.draw('איך הייתה החוויה?', isXR() ? 'נוגעים בסמיילי שמתאים לכם' : 'לוחצים על הסמיילי שמתאים לכם'); group.visible = true;
      Promise.all(['800', '700', '500'].map(w => document.fonts?.load?.(`${w} 40px Heebo`, 'א'))).then(() => { title.userData.again(); word.userData.again(); }).catch(() => {});
      return new Promise(r => { done = r; });
    },
    dispose() { end(null); group.removeFromParent(); dots.forEach(o => o.removeFromParent()); trash.forEach(x => x.dispose?.()); },
  };
}
