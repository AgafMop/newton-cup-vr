// Aim and push of a throw, pure math: where the ball arrives, and how good that is.
// The colours come from the lane physics, not from taste (tools/throw-sweep.mjs, mean pins over four aim offsets):
//   push  0 → 5   0.15 → 7   0.45 → 8   0.6 and up → 8.5, flat          so green starts at 0.55
//   aim   straight → 8.5   0.5° → 6.5   1° → 3.5   1.5° → 0.5 (gutter)  so green is ±0.12 m at the pins, pink from 0.42 m
export const POCKET = 0.06, PINS_Z = -17.95, START_Z = 0.2;
export const GREEN_FROM = 0.55, WEAK_BELOW = 0.15;

/** Where a ball sent from x at `deg` arrives, next to the pins. */
export const landingX = (x, deg) => x + Math.tan(deg * Math.PI / 180) * (START_Z - PINS_Z);
/** 'good' | 'near' | 'off' */
export function aimQuality(x, deg) {
  const d = Math.abs(landingX(x, deg) - POCKET);
  return d <= 0.12 ? 'good' : d <= 0.42 ? 'near' : 'off';
}
export const pushQuality = p => (p >= GREEN_FROM ? 'good' : p >= WEAK_BELOW ? 'near' : 'off');
/** The needle swings around the aim until the push starts: press when it is straight. */
export const sway = t => 1.5 * Math.sin(t * 1.55);
export function verdictText({ x, deg, power = null }) {
  const side = landingX(x, deg) < POCKET ? 'שמאלה' : 'ימינה';
  const aim = { good: 'ישר לפינים', near: `סטה מעט ${side}`, off: `סטה ${side}` }[aimQuality(x, deg)];
  if (power === null) return `כיוון: ${aim}`;
  return `כיוון: ${aim} · דחיפה: ${{ good: 'חזקה', near: 'בינונית', off: 'חלשה' }[pushQuality(power)]}`;
}
