// The choices outside the windows and the numbers of every sky. Pure: src/world/scenery.js paints them, hall.js lights with them.
export const VIEWS = {
  desert: { label: 'מדבר', sunU: 0.60, lights: null },
  sea: { label: 'ים', sunU: 0.635, lights: null },
  snow: { label: 'יער מושלג', sunU: 0.60, lights: null },
  city: { label: 'עיר', sunU: 0.55, lights: [0.18, 0.80, -11, 34, 0.80] },      // u from, u to, elevation from, to, share of dark cells
};
export const TIMES = { day: { label: 'יום' }, dusk: { label: 'שקיעה' }, night: { label: 'לילה' } };
export const WEATHERS = { clear: { label: 'בהיר' }, cloudy: { label: 'מעונן' }, rain: { label: 'גשם' }, snow: { label: 'שלג' } };
export const DEFAULT = { view: 'desert', time: 'dusk', weather: 'clear' };
export const SUN_AZ = 50;                    // degrees to the right of the pins: in sight from the line

// linear colours. in = daylight into the hall [left, right]; lamps = how strong the hall's own light feels
const HOURS = {
  day: { elev: 36, top: [0.035, 0.125, 0.44], low: [0.20, 0.38, 0.66], sun: [1.0, 0.95, 0.85], glow: 0.22, disc: 6, land: [1.5, 1.42, 1.3], stars: 0, lit: [0.95, 0.96, 1.0], shade: [0.42, 0.48, 0.6], inL: [1.5, 1.72, 2.1], inR: [2.5, 2.35, 2.05], lamps: 0.92, key: [0xfff3e2, 1.5] },
  dusk: { elev: 3.2, top: [0.075, 0.075, 0.26], low: [0.62, 0.24, 0.17], sun: [1.0, 0.52, 0.22], glow: 0.62, disc: 5, land: [0.95, 0.62, 0.52], stars: 0.12, lit: [1.0, 0.36, 0.25], shade: [0.20, 0.12, 0.25], inL: [0.46, 0.40, 0.82], inR: [1.42, 0.68, 0.38], lamps: 1.0, key: [0xffe2bd, 1.1] },
  night: { elev: 17, top: [0.004, 0.008, 0.026], low: [0.018, 0.03, 0.075], sun: [0.75, 0.84, 1.0], glow: 0.05, disc: 1.5, land: [0.085, 0.115, 0.205], stars: 1, lit: [0.07, 0.085, 0.13], shade: [0.012, 0.016, 0.034], inL: [0.02, 0.035, 0.09], inR: [0.045, 0.065, 0.13], lamps: 0.9, key: [0xffd9b0, 0.95] },
};
// cover = how much cloud, grey = how far the sky turns to flat cloud, dim = light left, haze over the far land
const SKIES = {
  clear: { cover: 0.30, grey: 0, dim: 1, haze: 0.12, rain: 0, snow: 0 },
  cloudy: { cover: 0.66, grey: 0.45, dim: 0.62, haze: 0.3, rain: 0, snow: 0 },
  rain: { cover: 0.85, grey: 0.86, dim: 0.42, haze: 0.62, rain: 1, snow: 0 },
  snow: { cover: 0.85, grey: 0.9, dim: 0.62, haze: 0.66, rain: 0, snow: 1 },
};

const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const lum = a => a[0] * 0.3 + a[1] * 0.55 + a[2] * 0.15;
export const valid = s => !!(s && Object.hasOwn(VIEWS, s.view) && Object.hasOwn(TIMES, s.time) && Object.hasOwn(WEATHERS, s.weather));

/** The state to open with: the saved one, and ?view= ?time= ?weather= win over it. */
export function choice(saved, params) {
  const s = { ...DEFAULT, ...(valid(saved) ? { view: saved.view, time: saved.time, weather: saved.weather } : {}) };
  for (const k of ['view', 'time', 'weather']) { const t = { ...s, [k]: params.get(k) }; if (valid(t)) s[k] = t[k]; }
  return s;
}

/** All the numbers of one state, pure (tested in node). */
export function lookOf({ time, weather }) {
  const h = HOURS[time], w = SKIES[weather];
  const flat = lum(h.low) * 0.72 + lum(h.top) * 0.3, grey = [flat * 0.95, flat, flat * 1.08];
  const soft = c => mix(c, Array(3).fill(lum(c)).map((v, i) => v * [0.96, 1, 1.07][i]), w.grey * 0.85).map(v => v * w.dim);
  return {
    elev: h.elev, top: mix(h.top, grey.map(v => v * 0.75), w.grey), low: mix(h.low, grey, w.grey), sun: h.sun,
    glow: h.glow * (1 - w.grey), disc: h.disc * (1 - Math.min(1, w.grey * 1.15)), stars: h.stars * (1 - w.grey) * (w.cover > 0.5 ? 0.4 : 1),
    land: soft(h.land), lit: mix(h.lit, grey.map(v => v * 1.25), w.grey), shade: mix(h.shade, grey.map(v => v * 0.6), w.grey),
    cover: w.cover, haze: w.haze, rain: w.rain, snow: w.snow, lights: time === 'night' ? 1 : time === 'dusk' ? 0.55 : 0,
    inL: soft(h.inL), inR: soft(h.inR), lamps: h.lamps, key: h.key,
  };
}
