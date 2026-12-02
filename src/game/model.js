// The science of the lab, pure (no three, no DOM). Every number the student reads comes from here.
// World axes: x lateral (+ right facing the pins), y up, the lane runs toward −z, foul line at z = 0.

export const LANE = { length: 18.29, width: 1.0541, gutterW: 0.235 };
export const PIN = { mass: 1.53, height: 0.381, maxR: 0.0605 };
const PIN_GAP = 0.3048;                          // 12 in between neighbouring pins
const ROW_GAP = PIN_GAP * Math.sqrt(3) / 2;      // 0.2640 m between rows

/** The 10 pin spots, id 1 = head pin at (0, −18.29); rows of 1, 2, 3, 4 behind it. */
export function pinSpots() {
  const out = [];
  let id = 1;
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i <= row; i++) {
      out.push({ id: id++, x: (i - row / 2) * PIN_GAP, z: -LANE.length - row * ROW_GAP });
    }
  }
  return out;
}

export const BALLS = [
  { id: 'light-small', mass: 3, radius: 0.109, label: 'קל-קטן' },
  { id: 'light-big', mass: 3, radius: 0.153, label: 'קל-ענק' },
  { id: 'heavy-small', mass: 7, radius: 0.109, label: 'כבד-קטן' },
  { id: 'heavy-big', mass: 7, radius: 0.153, label: 'כבד-ענק' },
];

/** Effective friction coefficient of each lane surface (rolling + sliding, lumped). */
export const SURFACES = { ice: 0.01, oil: 0.04, dry: 0.08, carpet: 0.15 };
export const GRAVITY = { earth: 9.8, moon: 1.62, mars: 3.71 };

/** Deceleration from friction, μ·g. The same for every mass (Newton 2: F = μmg, a = F/m). */
export function laneDecel(surface, g = GRAVITY.earth) {
  return SURFACES[surface] * g;
}

/** Speed after rolling `dist` metres; 0 if the ball stops first. */
export function speedAfter(v0, dist, surface, g = GRAVITY.earth) {
  const v2 = v0 * v0 - 2 * laneDecel(surface, g) * dist;
  return v2 > 0 ? Math.sqrt(v2) : 0;
}

export function stopDistance(v0, surface, g = GRAVITY.earth) {
  return (v0 * v0) / (2 * laneDecel(surface, g));
}

/** The lab push machine: the same force for the same time → v = F·t/m. */
export function machineSpeed(mass, F = 120, t = 0.2) {
  return (F * t) / mass;
}

// A hand throw also accelerates the arm, so mass matters less than on the machine:
// the swing gives arm+ball about the same energy, ½(ARM+m)v², calibrated so a 5 kg ball leaves at hand speed.
const ARM = 6, REF = 5;
export const MAX_RELEASE = 10;

export function handRelease(handSpeed, mass) {
  return Math.min(MAX_RELEASE, handSpeed * Math.sqrt((ARM + REF) / (ARM + mass)));
}

/** Power-meter throw (accessibility / desktop): 0..1 → an equivalent hand speed of 4.5..9 m/s. */
export function powerToHandSpeed(power) {
  const p = Math.max(0, Math.min(1, power));
  return 4.5 + 4.5 * p;
}

const SPIN_REF = 20, HOOK_K = 0.15;
/** Sideways acceleration from spin. Friction does the turning: no friction, no hook. */
export function hookAccel(surface, spin, g = GRAVITY.earth) {
  const s = Math.max(-1, Math.min(1, spin / SPIN_REF));
  return s * HOOK_K * SURFACES[surface] * g;
}
