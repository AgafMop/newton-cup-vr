// "Newton Lanes": a retro bowling hall. The building is one Blender model (blender/build_hall.py) with its light
// baked into a lightmap; here it gets canvas textures (lanes, carpet, mural, posters), neon glow, the view outside the
// windows (scenery.js), and reflections: one cube map of the hall, box-projected so the lanes mirror the neon and windows in the right
// place. No real-time lights fall on the building, which is what keeps it cheap on the Quest.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { LANE, pinSpots } from '../game/model.js';
import { laneWood, approachWood, carpet, stars, softDot, mural, posters, scoreScreen } from './textures.js';
import { pinGeometry, pinMaterial } from './pinMesh.js';
import { createScenery } from './scenery.js';

export const LANE_PITCH = 1.8;
export const LANES_X = [-3, -2, -1, 0, 1, 2, 3].map(k => k * LANE_PITCH);
export const TUNE = { lightMap: 6.6 };
const LANE_LEN = 19.4, APPROACH = 4.6;
const PROBE = new THREE.Vector3(0, 1.3, -6.5);                                      // where the reflections are captured
const BOX = [new THREE.Vector3(-6.6, 0, -18.95), new THREE.Vector3(6.6, 3.95, 8)];   // the hall's walls

const GLOW = { M_neonPink: [0xff3fa4, 2.6], M_neonTeal: [0x2ff3e0, 1.9], M_neonAmber: [0xffb43a, 2.2], M_sign: [0xff6fb8, 2.4], M_lampWarm: [0xffdca6, 2.6], M_deckLamp: [0xfff0dc, 1.7] };
const REFLECT = { M_lane: 3.4, M_approach: 2.4, M_gutter: 2, M_cream: 1.6, M_teal: 1.8, M_leather: 1.5, M_brass: 2.4, M_chrome: 2.2, M_gold: 2.8, M_red: 2, M_blue: 2, M_orange: 2, M_green: 2 };

const TINT = { M_brass: 0xf0c987, M_gold: 0xffd27a, M_leather: 0x9a4a3a };

// Two baked maps: the lamps in colour, and the daylight (red = through the left windows, green = the right ones), tinted
// by the hour and the weather outside.
const LIGHT = { map: { value: null }, left: { value: new THREE.Vector3() }, right: { value: new THREE.Vector3() }, lamps: { value: 1 } };
function lit(sh) {
  Object.assign(sh.uniforms, { dayMap: LIGHT.map, dayL: LIGHT.left, dayR: LIGHT.right, lampK: LIGHT.lamps });
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D dayMap; uniform vec3 dayL, dayR; uniform float lampK;
vec3 hallLight(vec3 lamps, vec2 at) { vec4 d = texture2D(dayMap, at); return lamps * lampK + dayL * d.r + dayR * d.g; }`);
}
const LM = 'lightMapTexel.rgb * lightMapIntensity', LM_LIT = 'hallLight(lightMapTexel.rgb, vLightMapUv) * lightMapIntensity';
/** Matte baked surface: albedo x light. */
function matte(mat) {
  mat.onBeforeCompile = sh => { lit(sh); sh.fragmentShader = sh.fragmentShader.replace(LM, LM_LIT); };
  mat.customProgramCacheKey = () => 'hall-matte';
  return mat;
}

/** Baked surface: diffuse light only from the lightmap, plus a box-projected reflection of the hall. */
function baked(mat) {
  mat.onBeforeCompile = sh => {
    lit(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHall;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvHall = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    const v = p => `vec3(${p.x.toFixed(3)}, ${p.y.toFixed(3)}, ${p.z.toFixed(3)})`;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHall;')
      .replace('#include <envmap_physical_pars_fragment>', `#include <envmap_physical_pars_fragment>
#ifdef USE_ENVMAP
vec3 hallRadiance(const in vec3 viewDir, const in vec3 normal, const in float rough) {
  vec3 r = reflect(-viewDir, normal);
  r = inverseTransformDirection(normalize(mix(r, normal, rough * rough)), viewMatrix);
  vec3 far = max((${v(BOX[1])} - vHall) / r, (${v(BOX[0])} - vHall) / r);
  r = vHall + r * max(0.0, min(min(far.x, far.y), far.z)) - ${v(PROBE)};
  return textureCubeUV(envMap, r, rough).rgb * envMapIntensity;
}
#endif`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(/NUM_(DIR|POINT|SPOT|RECT_AREA|HEMI)_LIGHTS/g, '0'))
      .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace(LM, LM_LIT)
        .replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '')
        .replace('getIBLRadiance( geometryViewDir, geometryNormal, material.roughness )', 'hallRadiance( geometryViewDir, geometryNormal, material.roughness )'));
  };
  mat.customProgramCacheKey = () => 'hall-baked';
  return mat;
}

const image = url => new THREE.TextureLoader().loadAsync(url);

export async function buildHall(engine) {
  const { scene, renderer } = engine;
  const group = new THREE.Group(); group.name = 'hall';
  const [gltf, lightMap, daylight] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('assets/hall.glb'), image('assets/hall_lightmap.webp'), image('assets/hall_daylight.webp'),
    document.fonts?.load ? Promise.race([document.fonts.load('800 40px Heebo', 'א1'), new Promise(r => setTimeout(r, 2500))]).catch(() => {}) : null,
  ]);
  lightMap.flipY = false; lightMap.channel = 1; lightMap.colorSpace = THREE.SRGBColorSpace; lightMap.anisotropy = 2;
  daylight.flipY = false; daylight.colorSpace = THREE.SRGBColorSpace; LIGHT.map.value = daylight;
  const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());

  const canvasMap = {
    M_lane: () => ({ map: laneWood({ length: LANE_LEN }), roughness: 0.13 }),
    M_approach: () => ({ map: approachWood({ length: APPROACH }), roughness: 0.2 }),
    M_carpet: () => ({ map: carpet() }),
    M_mural: () => ({ map: mural(LANES_X.length), color: new THREE.Color(1.7, 1.7, 1.7) }),
    M_poster: () => ({ map: posters() }),
    M_ceiling: () => ({ map: stars(), color: new THREE.Color(0x8f82c8), lightMap: null }),
  };
  const reflective = [];
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    const src = o.material, name = src.name;
    if (GLOW[name]) { const [hex, k] = GLOW[name]; o.material = new THREE.MeshBasicMaterial({ name, color: new THREE.Color(hex).multiplyScalar(k) }); }
    else if (name === 'M_screen') o.material = new THREE.MeshBasicMaterial({ name, map: scoreScreen() });
    else {
      // polished things reflect the hall; everything matte is plain albedo x lightmap (the cheapest shader there is)
      const shiny = REFLECT[name] !== undefined, common = { name, color: src.color, map: src.map, lightMap, lightMapIntensity: TUNE.lightMap };
      const m = shiny ? new THREE.MeshStandardMaterial({ ...common, roughness: src.roughness, metalness: Math.min(src.metalness, 0.6) }) : new THREE.MeshBasicMaterial(common);
      if (canvasMap[name]) { m.color.set(0xffffff); Object.assign(m, canvasMap[name]()); }
      if (name === 'M_lane' || name === 'M_approach') m.color.set(0xd6c6b4);      // lacquer: part of the light goes to the mirror
      if (TINT[name]) m.color.set(TINT[name]);
      if (m.map) m.map.anisotropy = /lane|approach/.test(name) ? aniso : 2;
      if (shiny) { m.envMapIntensity = REFLECT[name]; reflective.push(baked(m)); } else if (m.lightMap) matte(m);
      o.material = m;
    }
    o.matrixAutoUpdate = false; o.updateMatrix();
  });
  group.add(gltf.scene);

  scene.fog = null;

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

  // ---- the one real light: shape for what moves (pins, balls, players); the building ignores it ----
  const key = new THREE.DirectionalLight(0xffe2bd, 1.1); key.position.set(-2, 6, 5); key.target.position.set(0, 0, -6);
  group.add(key, key.target);
  scene.add(group);

  /** Render the hall into a cube map: the reflection on the building, and the light on everything that moves. Again
   *  after every change outside the windows. Only the building, the lane and the view are
   *  captured: no fade, hands, boards, avatars or TV picture frozen into the mirror. */
  let env = null, extra = () => [];       // extra(): the glossy materials in use now (a highlight clones them)
  function bakeReflections(rend, also = extra) {
    extra = also;
    const hide = scene.children.filter(o => o.visible && !o.isLight && !['hall', 'lane', 'channels', 'scenery'].includes(o.name)); hide.forEach(o => { o.visible = false; });
    const rt = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType });
    const cam = new THREE.CubeCamera(0.1, 80, rt); cam.position.copy(PROBE);
    scene.add(cam); cam.update(rend, scene); scene.remove(cam);
    hide.forEach(o => { o.visible = true; });
    const pmrem = new THREE.PMREMGenerator(rend), old = env;
    env = pmrem.fromCubemap(rt.texture);
    pmrem.dispose(); rt.dispose();
    const put = mt => { mt.envMap = env.texture; if (!old) mt.needsUpdate = true; };      // same shader afterwards: only the picture changes
    for (const mt of reflective) put(mt);
    for (const mt of extra()) { mt.envMapIntensity = 1.9; put(mt); }
    pinMaterial(env.texture);
    scene.environment = env.texture;            // avatars, gloves, the lab machine
    old?.dispose();
    return env.texture;
  }

  // ---- the view outside, and the light it sends in ----
  const scenery = createScenery(engine);
  let view = null;
  async function setView(next, { fade = true } = {}) {
    const fresh = await scenery.load(next.view);
    if (fade) await engine.fade(1, 220);
    const k = scenery.apply(next, fresh); view = { ...next };
    LIGHT.left.value.set(...k.inL); LIGHT.right.value.set(...k.inR); LIGHT.lamps.value = k.lamps;
    key.color.set(k.key[0]); key.intensity = k.key[1];
    if (fade || env) bakeReflections(renderer);
    if (fade) await engine.fade(0, 320);
    return view;
  }

  return { group, bakeReflections, setView, get view() { return view; }, scenery };
}
