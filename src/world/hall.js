// "Newton Lanes": a retro-future bowling hall at night. Seven lanes (ours in the middle at x = 0), neon arcs under a
// starry ceiling, the masking unit over the pin decks, sofas and score monitors behind the approach.
// Static geometry is merged per material to keep draw calls low on the Quest.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { LANE, pinSpots } from '../game/model.js';
import { laneWood, approachWood, carpet, stars, neonSign, softDot, rng } from './textures.js';
import { pinGeometry, pinMaterial } from './pinMesh.js';

export const LANE_PITCH = 1.8;
export const LANES_X = [-3, -2, -1, 0, 1, 2, 3].map(k => k * LANE_PITCH);
const HALL = { x: 6.6, zBack: 8, zFront: -21.2, h: 4.2 };
const DECK_END = -19.4, MASK_Z = -18.95, APPROACH = 4.6;
const HALF = LANE.width / 2, GW = LANE.gutterW;

const NEON = { pink: 0xff3fa4, teal: 0x2ff3e0, amber: 0xffb43a, violet: 0x8a5cff };

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const plane = (w, d, x, y, z) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, y, z);

/** Bright, bloom-friendly unlit material (values above 1 bloom on the PC tier). */
function glow(hex, k = 2.2) {
  const c = new THREE.Color(hex).multiplyScalar(k);
  return new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
}
function halo(hex, opacity = 0.14) {
  return new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
}

export function buildHall(engine) {
  const { scene } = engine;
  const group = new THREE.Group(); group.name = 'hall';
  const glossy = []; // materials that get the baked hall reflection

  // ---- lanes: wood (all seven merged), gutters, capping, approach ----
  const laneLen = -DECK_END;
  const woodMat = new THREE.MeshPhysicalMaterial({ map: laneWood({ length: laneLen }), roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 0.55 });
  const lanes = mergeGeometries(LANES_X.map(x => {
    const g = new THREE.PlaneGeometry(LANE.width, laneLen).rotateX(-Math.PI / 2).translate(x, 0, -laneLen / 2);
    // v = 0 at the foul line: flip v so arrows sit 4.3 m down the lane
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    return g;
  }));
  group.add(new THREE.Mesh(lanes, woodMat)); glossy.push(woodMat);

  const apMat = new THREE.MeshPhysicalMaterial({ map: approachWood({ length: APPROACH }), roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.08 });
  const ap = new THREE.PlaneGeometry(HALL.x * 2, APPROACH).rotateX(-Math.PI / 2).translate(0, 0, APPROACH / 2);
  const apTex = apMat.map; apTex.repeat.set(HALL.x * 2 / LANE.width, 1);
  const auv = ap.attributes.uv; for (let i = 0; i < auv.count; i++) auv.setY(i, 1 - auv.getY(i));
  group.add(new THREE.Mesh(ap, apMat)); glossy.push(apMat);

  const gutterMat = new THREE.MeshStandardMaterial({ color: 0x1b1c26, metalness: 0.8, roughness: 0.3 });
  const gutters = [];
  for (const x of LANES_X) for (const s of [-1, 1]) {
    const g = new THREE.CylinderGeometry(GW / 2, GW / 2, laneLen, 14, 1, true, -Math.PI / 2, Math.PI)
      .rotateX(Math.PI / 2).translate(x + s * (HALF + GW / 2), 0, -laneLen / 2);
    gutters.push(g);
  }
  group.add(new THREE.Mesh(mergeGeometries(gutters), Object.assign(gutterMat, { side: THREE.DoubleSide }))); glossy.push(gutterMat);

  const capMat = new THREE.MeshStandardMaterial({ color: 0x241a3a, roughness: 0.5, metalness: 0.2 });
  const caps = [];
  const capW = LANE_PITCH - LANE.width - 2 * GW;
  for (let i = 0; i <= LANES_X.length; i++) {
    const x = (i - LANES_X.length / 2) * LANE_PITCH;
    caps.push(box(capW, 0.04, laneLen, x, 0.01, -laneLen / 2));
  }
  caps.push(box(0.6, 0.04, laneLen, -HALL.x + 0.3, 0.01, -laneLen / 2), box(0.6, 0.04, laneLen, HALL.x - 0.3, 0.01, -laneLen / 2));
  group.add(new THREE.Mesh(mergeGeometries(caps), capMat));

  // glowing strips along every capping (cosmic-bowling style)
  const strips = [];
  for (let i = 0; i <= LANES_X.length; i++) strips.push(box(0.025, 0.012, laneLen - 1, (i - LANES_X.length / 2) * LANE_PITCH, 0.035, -laneLen / 2 - 0.5));
  group.add(new THREE.Mesh(mergeGeometries(strips), glow(NEON.teal, 1.6)));

  // ---- floor behind the approach, walls, ceiling ----
  const carpetMat = new THREE.MeshStandardMaterial({ map: carpet(), roughness: 0.95, emissive: 0xffffff, emissiveIntensity: 0.18 });
  carpetMat.emissiveMap = carpetMat.map;
  group.add(new THREE.Mesh(plane(HALL.x * 2, HALL.zBack - APPROACH, 0, 0, (HALL.zBack + APPROACH) / 2), carpetMat));
  const pitFloor = new THREE.Mesh(plane(HALL.x * 2, 1.8, 0, -0.6, -20.3), new THREE.MeshBasicMaterial({ color: 0x050308 }));
  group.add(pitFloor);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x2a1748, roughness: 0.8, emissive: 0x1a0d33 });
  const walls = [
    box(0.2, HALL.h + 1, HALL.zBack - HALL.zFront, -HALL.x - 0.1, HALL.h / 2 - 0.5, (HALL.zBack + HALL.zFront) / 2),
    box(0.2, HALL.h + 1, HALL.zBack - HALL.zFront, HALL.x + 0.1, HALL.h / 2 - 0.5, (HALL.zBack + HALL.zFront) / 2),
    box(HALL.x * 2, HALL.h, 0.2, 0, HALL.h / 2, HALL.zBack + 0.1),
  ];
  group.add(new THREE.Mesh(mergeGeometries(walls), wallMat));
  // the pit curtain behind the pins
  group.add(new THREE.Mesh(box(HALL.x * 2, 1.2, 0.1, 0, 0.0, HALL.zFront), new THREE.MeshBasicMaterial({ color: 0x07040c })));

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(HALL.x * 2, HALL.zBack - HALL.zFront).rotateX(Math.PI / 2).translate(0, HALL.h, (HALL.zBack + HALL.zFront) / 2),
    new THREE.MeshBasicMaterial({ map: stars(), color: 0xb9a8ff }));
  group.add(ceil);

  // ---- masking unit over the pin decks + the hall sign ----
  group.add(maskingUnit());
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.6), new THREE.MeshBasicMaterial({ map: neonSign('נתיבי ניוטון'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  sign.position.set(0, 3.5, MASK_Z + 0.03); group.add(sign);
  // the pin-deck light bar (what makes real pins glow)
  group.add(new THREE.Mesh(box(HALL.x * 2 - 0.4, 0.06, 0.12, 0, 1.06, MASK_Z + 0.08), glow(0xfff4e6, 1.4)));

  // ---- neon arcs under the ceiling (Googie boomerangs) ----
  const arcs = { pink: [], teal: [], amber: [] }, halos = { pink: [], teal: [], amber: [] };
  const keys = ['pink', 'teal', 'amber'];
  [-2, -7, -12.5].forEach((z, i) => {
    const k = keys[i % 3];
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-HALL.x + 0.2, 3.95, z + 0.8), new THREE.Vector3(-3, 3.55, z - 0.4), new THREE.Vector3(0, 3.35, z - 0.9),
      new THREE.Vector3(3, 3.55, z - 0.4), new THREE.Vector3(HALL.x - 0.2, 3.95, z + 0.8),
    ]);
    arcs[k].push(new THREE.TubeGeometry(curve, 80, 0.028, 8, false));
    halos[k].push(new THREE.TubeGeometry(curve, 60, 0.11, 8, false));
  });
  // wall stripes
  for (const s of [-1, 1]) {
    const c = new THREE.LineCurve3(new THREE.Vector3(s * (HALL.x - 0.03), 2.55, 4), new THREE.Vector3(s * (HALL.x - 0.03), 2.55, -18.5));
    arcs.pink.push(new THREE.TubeGeometry(c, 1, 0.025, 8, false)); halos.pink.push(new THREE.TubeGeometry(c, 1, 0.09, 8, false));
    const c2 = new THREE.LineCurve3(new THREE.Vector3(s * (HALL.x - 0.03), 2.75, 4), new THREE.Vector3(s * (HALL.x - 0.03), 2.75, -18.5));
    arcs.teal.push(new THREE.TubeGeometry(c2, 1, 0.02, 8, false));
  }
  for (const k of keys) {
    if (arcs[k].length) group.add(new THREE.Mesh(mergeGeometries(arcs[k]), glow(NEON[k], 2.4)));
    if (halos[k].length) group.add(new THREE.Mesh(mergeGeometries(halos[k]), halo(NEON[k], 0.12)));
  }

  // ---- neighbour pins (instanced) + their soft shadows ----
  const spots = pinSpots();
  const others = LANES_X.filter(x => x !== 0);
  const pins = new THREE.InstancedMesh(pinGeometry(), pinMaterial(), others.length * 10);
  const shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 0.2).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: softDot('rgba(0,0,0,0.55)'), transparent: true, depthWrite: false }), others.length * 10);
  const m = new THREE.Matrix4();
  others.forEach((x, li) => spots.forEach((s, i) => {
    pins.setMatrixAt(li * 10 + i, m.makeTranslation(x + s.x, 0, s.z));
    shadows.setMatrixAt(li * 10 + i, m.makeTranslation(x + s.x, 0.003, s.z));
  }));
  group.add(shadows, pins);

  // ---- behind the approach: sofas, tables, score monitors, ball returns ----
  group.add(lounge());

  // ---- light: dim and coloured, the pin decks bright ----
  RectAreaLightUniformsLib.init();
  const deck = new THREE.RectAreaLight(0xfff1e0, 9, HALL.x * 2 - 0.6, 0.5);
  deck.position.set(0, 1.0, MASK_Z + 0.2); deck.lookAt(0, 0, -18.7);
  const hemi = new THREE.HemisphereLight(0x7a6cff, 0x241238, 0.45);
  // warm down-light over the lanes so the maple reads as wood
  const key = new THREE.DirectionalLight(0xffe6c8, 1.1); key.position.set(-2, 6, 4); key.target.position.set(0, 0, -8);
  group.add(key, key.target);
  const p1 = new THREE.PointLight(NEON.pink, 14, 14, 1.6); p1.position.set(-4, 3.4, 3);
  const p2 = new THREE.PointLight(NEON.teal, 12, 16, 1.6); p2.position.set(4, 3.4, -5);
  const p3 = new THREE.PointLight(0xffe2c0, 10, 9, 1.8); p3.position.set(0, 3.2, 1.5);
  const spot = new THREE.SpotLight(0xffffff, 40, 7, 0.55, 0.7, 1.4); spot.position.set(0, 3.1, -16.6); spot.target.position.set(0, 0, -18.7);
  group.add(deck, hemi, p1, p2, p3, spot, spot.target);

  scene.fog = new THREE.Fog(0x120a26, 16, 42);
  scene.background = new THREE.Color(0x0b0718);
  scene.add(group);

  /** Render the hall once into a cube map and use it as every glossy surface's reflection. */
  function bakeReflections(renderer, extra = []) {
    const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
    const cam = new THREE.CubeCamera(0.1, 60, rt);
    cam.position.set(0, 0.6, -7);
    scene.add(cam); cam.update(renderer, scene); scene.remove(cam);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromCubemap(rt.texture).texture;
    pmrem.dispose(); rt.dispose();
    for (const mt of [...glossy, ...extra]) { mt.envMap = env; mt.envMapIntensity = mt.envMapIntensity ?? 1; mt.needsUpdate = true; }
    pinMaterial(env);
    return env;
  }

  return { group, bakeReflections, glossy };
}

function maskingUnit() {
  const W = 2048, H = 290;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), r = rng(21);
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#1a0f38'); grad.addColorStop(1, '#2a1250');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  // retro orbits and rockets, one panel per lane
  const per = W / LANES_X.length;
  LANES_X.forEach((x, i) => {
    const cx = per * (i + 0.5);
    g.strokeStyle = ['#ff3fa4', '#2ff3e0', '#ffb43a', '#8a5cff'][i % 4]; g.lineWidth = 5;
    for (let k = 0; k < 3; k++) { g.beginPath(); g.ellipse(cx, H * 0.48, per * 0.36, H * 0.13, (k - 1) * 0.9, 0, Math.PI * 2); g.stroke(); }
    g.fillStyle = '#fff3c4'; g.beginPath(); g.arc(cx, H * 0.48, 14, 0, Math.PI * 2); g.fill();
    // the lane number, big
    g.direction = 'ltr'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 64px Heebo, sans-serif'; g.fillStyle = '#ffffff'; g.fillText(String(i + 1), cx, H * 0.86);
    for (let s = 0; s < 14; s++) { g.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.6})`; g.fillRect(cx - per / 2 + r() * per, r() * H * 0.7, 2, 2); }
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(HALL.x * 2, 1.75), new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.75, roughness: 0.7 }));
  mesh.position.set(0, 1.1 + 0.875, MASK_Z);
  return mesh;
}

function lounge() {
  const g = new THREE.Group();
  const vinyl = new THREE.MeshStandardMaterial({ color: 0xff6a2a, roughness: 0.35, metalness: 0.05 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xc9d2e8, metalness: 1, roughness: 0.22 });
  const table = new THREE.MeshStandardMaterial({ color: 0x2ff3e0, roughness: 0.25, metalness: 0.1, emissive: 0x0c4a46 });
  const sofas = [], legs = [], tops = [];
  for (const x of [-3.6, 0, 3.6]) {
    const z = 6.3;
    sofas.push(new THREE.TorusGeometry(1.05, 0.24, 12, 40, Math.PI).rotateX(Math.PI / 2).scale(1, 1, 0.8).translate(x, 0.42, z - 0.1));
    sofas.push(new THREE.TorusGeometry(1.3, 0.12, 10, 40, Math.PI).rotateX(Math.PI / 2).translate(x, 0.75, z + 0.08));
    tops.push(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 32).translate(x, 0.72, z - 0.75));
    legs.push(new THREE.CylinderGeometry(0.05, 0.12, 0.7, 12).translate(x, 0.35, z - 0.75));
  }
  g.add(new THREE.Mesh(mergeGeometries(sofas), vinyl), new THREE.Mesh(mergeGeometries(legs), chrome), new THREE.Mesh(mergeGeometries(tops), table));

  // overhead score monitors (one per lane pair) + decorative ball returns
  const scr = scoreScreen();
  const frames = [], screens = [], hoods = [];
  for (const x of [-3.6, 0, 3.6]) {
    frames.push(box(1.5, 0.82, 0.1, x, 2.75, 3.2));
    screens.push(new THREE.PlaneGeometry(1.38, 0.72).rotateY(Math.PI).translate(x, 2.75, 3.14));
    frames.push(box(0.05, 0.9, 0.05, x, 3.6, 3.2));
  }
  for (const x of [-4.5, -0.9, 2.7]) hoods.push(new THREE.CapsuleGeometry(0.28, 0.9, 6, 16).rotateX(Math.PI / 2).translate(x, 0.32, 2.4));
  g.add(new THREE.Mesh(mergeGeometries(frames), chrome));
  g.add(new THREE.Mesh(mergeGeometries(screens), new THREE.MeshBasicMaterial({ map: scr, toneMapped: false })));
  g.add(new THREE.Mesh(mergeGeometries(hoods), new THREE.MeshStandardMaterial({ color: 0x8a5cff, metalness: 0.5, roughness: 0.3 })));
  return g;
}

function scoreScreen() {
  const W = 512, H = 270;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#071226'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#2ff3e0'; g.lineWidth = 3; g.strokeRect(12, 12, W - 24, H - 24);
  g.fillStyle = '#ffb43a'; g.font = '800 46px Heebo, sans-serif'; g.textAlign = 'center'; g.direction = 'rtl';
  g.fillText('גביע ניוטון', W / 2, 78);
  g.fillStyle = '#e6f1ff'; g.font = '600 30px Heebo, sans-serif';
  g.fillText('זורקים · מודדים · מתחרים', W / 2, 140);
  g.fillStyle = '#ff3fa4'; g.font = '800 64px Heebo, sans-serif'; g.direction = 'ltr';
  g.fillText('★ ★ ★', W / 2, 222);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
