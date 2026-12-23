// What is outside the windows: a landscape, an hour, a weather. The land is a photo with its sky cut out
// (tools/build_views.py); the sky, sun, moon, stars, clouds, rain and snow are painted here, on one far dome that is
// drawn last, so only the pixels inside the windows cost anything. Each state also says how much light comes into the
// hall from each side: hall.js adds it to the lamps and captures new reflections.
import * as THREE from 'three';
import { VIEWS, SUN_AZ, lookOf } from '../game/skies.js';

const V3 = a => new THREE.Vector3(...a);

/** Tileable cloud noise, once, in a small texture: the sky shader only reads it. */
function noiseTexture(n = 256) {
  let s = 9; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const out = new Float32Array(n * n);
  for (let o = 0, cells = 4, amp = 0.5; o < 6; o++, cells *= 2, amp *= 0.5) {
    const g = Array.from({ length: cells * cells }, rnd), sm = t => t * t * (3 - 2 * t);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = x / n * cells, v = y / n * cells, i = Math.floor(u), j = Math.floor(v), a = sm(u - i), b = sm(v - j), at = (p, q) => g[(p % cells) + (q % cells) * cells];
      out[y * n + x] += amp * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b);
    }
  }
  const px = new Uint8Array(n * n * 4); out.forEach((v, i) => { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = Math.min(255, v * 255); px[i * 4 + 3] = 255; });
  const t = new THREE.DataTexture(px, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

const VERT = /* glsl */`
varying vec3 vDir;
void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`;

const FRAG = /* glsl */`
uniform sampler2D map, noiseMap;
uniform vec3 sunDir, top, low, sun, land, lit, shade;
uniform vec4 lightBox;
uniform float sunU, glow, disc, stars, cover, haze, rain, snow, lights, lightShare, time, moon;
varying vec3 vDir;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float flakes(vec2 p, float size, float speed, float seed) {
  p.y += time * speed; p.x += sin(time * 0.35 + seed) * 0.35 + sin(p.y * 0.7 + seed) * 0.12;
  vec2 c = floor(p); vec2 o = vec2(h21(c + seed), h21(c + seed + 7.7)) * 0.6 + 0.2;
  return smoothstep(size, size * 0.35, length(fract(p) - o)) * step(0.35, h21(c - seed));
}
void main() {
  vec3 d = normalize(vDir);
  float az = atan(d.x, -d.z), el = asin(clamp(d.y, -1.0, 1.0));          // 0 = the pins, + = right
  float deg = degrees(el), up = max(d.y, 0.0);
  float s = dot(d, sunDir), near = max(s, 0.0);
  vec3 warm = sun * glow * (pow(near, 6.0) * 0.55 + pow(near, 60.0) * 0.9) * (1.0 - smoothstep(0.0, 0.75, up) * 0.6);
  // ---- land ----
  float turn = sunU + (az - ${(SUN_AZ * Math.PI / 180).toFixed(5)}) / 6.2831853, u = fract(turn);        // turn has no jump, so no seam in the mip levels
  float v = pow(clamp((34.0 - deg) / 84.0, 0.0, 1.0), 0.6666667);
  vec4 t = texture2D(map, vec2(turn, 1.0 - v));
  float isLand = deg > 33.6 ? 0.0 : smoothstep(0.32, 0.78, t.a);
  // ---- sky ---- (only where it shows; explicit mip levels, because this is inside a branch)
  vec3 sky = vec3(0.0);
  if (isLand < 0.995) {
  sky = mix(low, top, pow(smoothstep(-0.02, 0.62, up), 0.62));
  sky += warm;
  if (stars > 0.01) {
    vec3 q = d * 70.0, c = floor(q); float r = h21(c.xy + c.z * 17.3);
    vec3 o = vec3(h21(c.yz + 3.1), h21(c.zx + 5.7), h21(c.xy + 9.2)) * 0.6 + 0.2;
    float st = smoothstep(0.17, 0.03, length(fract(q) - o)) * step(0.82, r) * (0.35 + 0.65 * fract(r * 91.7));
    sky += vec3(0.85, 0.92, 1.0) * st * stars * smoothstep(0.02, 0.2, up) * 1.3;
  }
  float face = smoothstep(0.99955, 0.99968, s);
  float pits = mix(1.0, 0.62 + 0.6 * textureLod(noiseMap, vec2(az, el) * 2.6, 0.0).r, moon);
  sky += sun * disc * mix(smoothstep(0.9993, 0.99975, s), face * pits, moon);
  // clouds: two reads of the noise on a flat ceiling
  vec2 cp = d.xz / (up + 0.13); float lod = clamp(1.5 - up * 6.0, 0.0, 1.5);
  float n = textureLod(noiseMap, cp * 0.055 + time * vec2(0.0007, 0.0003), 0.0).r * 0.68 + textureLod(noiseMap, cp * 0.21 - time * vec2(0.0009, 0.0), lod).r * 0.32;
  float body = smoothstep(1.0 - cover, 1.22 - cover * 0.95, n * 1.05 + 0.16);
  float edge = textureLod(noiseMap, cp * 0.055 + sunDir.xz * 0.03, 0.0).r;
  vec3 cloud = mix(lit, shade, smoothstep(0.35, 0.95, body * 0.7 + (edge - 0.3) * 0.6)) + warm * 0.55;
  sky = mix(sky, cloud, body * smoothstep(-0.01, 0.16, up) * 0.9);
  }
  float l = dot(t.rgb, vec3(0.3, 0.55, 0.15));
  vec3 ground = mix(t.rgb, vec3(l), rain * 0.35);
  ground = mix(ground, vec3(0.30 + l * 0.75), snow * 0.62 * smoothstep(9.0, -4.0, deg));
  ground *= land * (1.0 - rain * 0.12);
  ground = mix(ground, low + warm * 0.4, haze * smoothstep(-9.0 - 26.0 * max(rain, snow), 1.5, deg));
  if (lights > 0.01 && deg > lightBox.z && deg < lightBox.w && u >= lightBox.x && u <= lightBox.y) {     // windows lit in the evening
    vec2 g = vec2(u * 1240.0, deg * 2.3), c = floor(g), f = fract(g); float r = h21(c), block = h21(floor(c * vec2(0.11, 0.045)) + 3.0);
    float on = step(lightShare + 0.17 * block, r) * step(0.18, f.x) * step(f.x, 0.78) * step(0.25, f.y) * step(f.y, 0.75) * smoothstep(0.2, 0.07, l) * smoothstep(lightBox.z, lightBox.z + 5.0 * step(lightBox.z, 0.0) + 0.1, deg);
    ground += mix(vec3(1.0, 0.62, 0.26), vec3(0.75, 0.85, 1.0), step(0.8, fract(r * 37.0))) * on * lights * (0.12 + 0.6 * fract(r * 71.0));
  }
  vec3 col = mix(sky, ground, isLand);
  // ---- rain and snow in the air ----
  if (rain > 0.01) {
    float a = 0.0;
    for (int i = 0; i < 2; i++) {
      float k = float(i), W = 330.0 + k * 170.0, x = az * W + el * 14.0 * (1.0 + k), c = floor(x), h = h21(vec2(c, k + 2.0));
      float y = fract(el * (2.6 + k) + time * (1.5 + h * 0.5) + h * 9.0);
      a += smoothstep(0.0, 0.25, y) * smoothstep(0.42, 0.3, y) * smoothstep(0.5, 0.1, abs(fract(x) - 0.5)) * step(0.62, h) * (0.8 - k * 0.3);
    }
    col += (low + 0.03) * a * rain * 0.3;
  }
  if (snow > 0.01) {
    vec2 p = vec2(az, el);
    float a = flakes(p * 26.0, 0.10, 1.0, 1.0) + 0.8 * flakes(p * 44.0, 0.13, 1.3, 4.0) + 0.6 * flakes(p * 80.0, 0.17, 1.7, 8.0);
    col = mix(col, lit * 0.9 + vec3(0.06), min(1.0, a) * snow * 0.85);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createScenery(engine) {
  const { scene, renderer } = engine;
  const blank = new THREE.DataTexture(new Uint8Array([90, 70, 60, 26]), 1, 1); blank.needsUpdate = true;
  const U = Object.fromEntries(['glow', 'disc', 'stars', 'cover', 'haze', 'rain', 'snow', 'lights', 'lightShare', 'time', 'moon', 'sunU'].map(k => [k, { value: 0 }]));
  for (const k of ['sunDir', 'top', 'low', 'sun', 'land', 'lit', 'shade']) U[k] = { value: new THREE.Vector3() };
  Object.assign(U, { map: { value: blank }, noiseMap: { value: noiseTexture() }, lightBox: { value: new THREE.Vector4() } });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false }));
  dome.name = 'scenery'; dome.frustumCulled = false; dome.renderOrder = 5000;      // after the hall: hidden pixels are never shaded
  dome.material.depthFunc = THREE.LessEqualDepth;
  scene.add(dome); scene.background = null;
  engine.onFrame(dt => { U.time.value = (U.time.value + dt) % 3600; });

  let texture = null, loaded = null;
  /** Load the photo if it changes, then set every uniform. The caller hides the change behind a fade. */
  async function load(view) {
    if (loaded === view) return null;
    const t = await new THREE.TextureLoader().loadAsync(`assets/views/${view}.webp`);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; t.premultiplyAlpha = false;
    return t;
  }
  function apply(state, fresh) {
    const k = lookOf(state), view = VIEWS[state.view], az = SUN_AZ * Math.PI / 180, el = k.elev * Math.PI / 180;
    if (fresh) { texture?.dispose(); texture = fresh; loaded = state.view; U.map.value = fresh; }
    U.sunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    for (const n of ['top', 'low', 'sun', 'land', 'lit', 'shade']) U[n].value.copy(V3(k[n]));
    for (const n of ['glow', 'disc', 'stars', 'cover', 'haze', 'rain', 'snow']) U[n].value = k[n];
    U.moon.value = state.time === 'night' ? 1 : 0; U.sunU.value = view.sunU;
    U.lights.value = view.lights ? k.lights : 0;
    if (view.lights) { U.lightBox.value.set(...view.lights.slice(0, 4)); U.lightShare.value = view.lights[4]; }
    renderer.initTexture?.(U.map.value);
    return k;
  }
  return { dome, load, apply };
}
