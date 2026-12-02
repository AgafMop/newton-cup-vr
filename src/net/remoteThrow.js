// A throw watched from another headset: frames arrive ~30 per second; we show them `delayMs` behind,
// interpolated, so the motion is smooth even when packets bunch up. The thrower's final frame is the truth.
import { FRAME_LEN } from './protocol.js';

export function createRemoteThrow({ delayMs = 100 } = {}) {
  const frames = [];            // { t, s }
  let final = null, dead = false;
  let out = new Float32Array(FRAME_LEN);

  function nlerpQuat(a, b, i, k) {
    let bx = b[i], by = b[i + 1], bz = b[i + 2], bw = b[i + 3];
    if (a[i] * bx + a[i + 1] * by + a[i + 2] * bz + a[i + 3] * bw < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; }
    const x = a[i] + (bx - a[i]) * k, y = a[i + 1] + (by - a[i + 1]) * k, z = a[i + 2] + (bz - a[i + 2]) * k, w = a[i + 3] + (bw - a[i + 3]) * k;
    const n = Math.hypot(x, y, z, w) || 1;
    out[i] = x / n; out[i + 1] = y / n; out[i + 2] = z / n; out[i + 3] = w / n;
  }

  return {
    push(t, s) {
      if (dead || final) return;
      if (frames.length && t <= frames[frames.length - 1].t) return;     // out of order: drop
      frames.push({ t, s });
      if (frames.length > 90) frames.shift();
    },
    /** State at `nowT` (in the thrower's frame clock), or null before the first frame / after cancel. */
    sample(nowT) {
      if (dead) return null;
      if (final) return final;
      if (!frames.length) return null;
      const target = nowT - delayMs;
      let a = frames[0], b = frames[0];
      if (target <= frames[0].t) return Float32Array.from(a.s);
      for (let j = 1; j < frames.length; j++) { b = frames[j]; if (b.t >= target) { a = frames[j - 1]; break; } a = b; }
      if (a === b) return Float32Array.from(a.s);
      const k = (target - a.t) / (b.t - a.t);
      const n = Math.min(a.s.length, b.s.length);
      if (out.length !== n) out = new Float32Array(n);
      for (let base = 0; base < n; base += 7) {
        for (let c = 0; c < 3; c++) out[base + c] = a.s[base + c] + (b.s[base + c] - a.s[base + c]) * k;
        nlerpQuat(a.s, b.s, base + 3, k);
      }
      return out;
    },
    finish(s) { final = Float32Array.from(s); },
    cancel() { dead = true; frames.length = 0; final = null; },
    get finished() { return !!final; },
  };
}
