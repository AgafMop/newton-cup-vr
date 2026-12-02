// The bowling pin: a lathe of the real profile (height 0.381 m, belly radius 0.0605 m), white with red neck stripes.
import * as THREE from 'three';
import { PIN } from '../game/model.js';
import { pinSkin } from './textures.js';

const PROFILE = [   // [radius, height] in metres, base to crown
  [0, 0], [0.026, 0], [0.042, 0.012], [0.053, 0.05], [0.0598, 0.1], [0.0605, 0.12], [0.058, 0.16], [0.049, 0.205],
  [0.036, 0.245], [0.026, 0.275], [0.0225, 0.295], [0.0245, 0.315], [0.029, 0.338], [0.03, 0.352], [0.027, 0.367],
  [0.017, 0.377], [0, PIN.height],
];

let geo = null, mat = null;
export function pinGeometry() {
  if (geo) return geo;
  geo = new THREE.LatheGeometry(PROFILE.map(([r, h]) => new THREE.Vector2(r, h)), 28);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setY(i, pos.getY(i) / PIN.height);   // v = height, so stripes sit at the neck
  geo.computeVertexNormals();
  return geo;
}

export function pinMaterial(envMap = null) {
  if (!mat) {
    mat = new THREE.MeshPhysicalMaterial({ map: pinSkin(), roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12 });
  }
  if (envMap) { mat.envMap = envMap; mat.envMapIntensity = 0.9; mat.needsUpdate = true; }
  return mat;
}
