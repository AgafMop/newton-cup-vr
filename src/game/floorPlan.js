// Where a visitor can stand (metres; the pins are at -z, the player's spot at 0, 1). Pure.
export const HOME = { x: 0, z: 1, yaw: 0 };
export const SPOTS = {
  right: { label: 'חלון ימין', x: 5.7, z: 1.1, yaw: -Math.PI / 2 + 0.35 },
  left: { label: 'חלון שמאל', x: -5.7, z: 1.1, yaw: Math.PI / 2 - 0.35 },
  lounge: { label: 'פינת הגביע', x: 0, z: 3.9, yaw: Math.PI },
  home: { label: 'חזרה למסלול', ...HOME },
};
const ROUND = [[0.55, 0.33, 0.8], [-3.9, 6.05, 1.65], [0, 6.05, 1.65], [3.9, 6.05, 1.65]];       // the rack, the booths
const BOXES = [-4.5, 2.7, 4.5].map(x => [x - 0.6, x + 0.6, 1.5, 3.5]);                            // the ball returns

export function walkable(x, z) {
  if (Math.abs(x) > 6.0 || z < 0.35 || z > 7.2) return false;
  if (Math.hypot(x - HOME.x, z - HOME.z) < 0.45) return true;
  return !ROUND.some(([a, b, r]) => Math.hypot(x - a, z - b) < r) && !BOXES.some(([a, b, c, d]) => x > a && x < b && z > c && z < d);
}
export const atHome = (x, z) => Math.hypot(x - HOME.x, z - HOME.z) < 0.8;
