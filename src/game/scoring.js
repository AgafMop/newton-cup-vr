// Points for predictions (pure).
export const BANDS = { low: [0, 3], mid: [4, 7], high: [8, 10] };
const CONF = { sure: [30, -10], think: [20, 0], guess: [10, 0] };

/** Bet points: calibrated confidence pays most (sure & right +30, sure & wrong −10). */
export function betPoints(right, conf) {
  const c = CONF[conf] || CONF.guess;
  return right ? c[0] : c[1];
}
/** A known confidence level, or 'guess' (never store arbitrary client strings). */
export const confOf = c => (['sure', 'think', 'guess'].includes(c) ? c : 'guess');
export const bandOf = pins => (pins <= 3 ? 'low' : pins <= 7 ? 'mid' : 'high');
