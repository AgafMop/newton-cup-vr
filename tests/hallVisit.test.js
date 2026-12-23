import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPOTS, HOME, walkable, atHome } from '../src/game/floorPlan.js';
import { VIEWS, TIMES, WEATHERS, DEFAULT, choice, lookOf } from '../src/game/skies.js';

test('every quick spot is a place one can stand, and only home is home', () => {
  for (const [id, s] of Object.entries(SPOTS)) { assert.ok(walkable(s.x, s.z), id); assert.equal(atHome(s.x, s.z), id === 'home', id); }
});
test('nobody stands on the lanes, inside a booth, in the ball rack or beyond the walls', () => {
  for (const [x, z] of [[0, -3], [0, 0.2], [0, 6.05], [3.9, 6.05], [0.55, 0.33], [2.7, 2.5], [6.4, 2], [0, 8]]) assert.equal(walkable(x, z), false, `${x},${z}`);
  assert.ok(walkable(HOME.x, HOME.z));
});
test('all 48 skies give finite, positive light', () => {
  for (const view of Object.keys(VIEWS)) for (const time of Object.keys(TIMES)) for (const weather of Object.keys(WEATHERS)) {
    const k = lookOf({ view, time, weather });
    for (const v of [k.top, k.low, k.land, k.lit, k.shade, k.inL, k.inR].flat()) assert.ok(Number.isFinite(v) && v >= 0, `${view} ${time} ${weather}`);
  }
});
test('day is brighter than dusk, dusk than night; rain dims every hour', () => {
  const light = (time, weather) => { const k = lookOf({ time, weather }); return [...k.inL, ...k.inR].reduce((a, b) => a + b); };
  for (const w of Object.keys(WEATHERS)) assert.ok(light('day', w) > light('dusk', w) && light('dusk', w) > light('night', w), w);
  for (const t of Object.keys(TIMES)) assert.ok(light(t, 'rain') < light(t, 'clear'), t);
});
test('the opening view: saved choice, address wins, nonsense is ignored', () => {
  const q = s => new URLSearchParams(s);
  assert.deepEqual(choice(null, q('')), DEFAULT);
  assert.deepEqual(choice({ view: 'sea', time: 'day', weather: 'rain' }, q('time=night')), { view: 'sea', time: 'night', weather: 'rain' });
  assert.deepEqual(choice({ view: 'moon' }, q('view=toString&weather=x')), DEFAULT);
});
