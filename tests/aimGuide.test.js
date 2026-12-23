import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aimQuality, pushQuality, landingX, verdictText, sway } from '../src/game/aim.js';
import { createHandPush } from '../src/game/throwMath.js';

test('the aim colours follow where the ball arrives', () => {
  assert.equal(aimQuality(0.06, 0), 'good');
  assert.equal(aimQuality(0.06, 0.7), 'near');
  assert.equal(aimQuality(0.06, 1.6), 'off');
  assert.ok(landingX(0.06, 1) > 0.3);
  assert.equal(pushQuality(0.6), 'good'); assert.equal(pushQuality(0.3), 'near'); assert.equal(pushQuality(0.05), 'off');
});
test('the verdict names the side and the push', () => {
  assert.equal(verdictText({ x: 0.06, deg: 0, power: 0.8 }), 'כיוון: ישר לפינים · דחיפה: חזקה');
  assert.equal(verdictText({ x: 0.06, deg: -2 }), 'כיוון: סטה שמאלה');
});
test('the swinging needle passes through straight, both ways', () => {
  const v = Array.from({ length: 500 }, (_, i) => sway(i / 60));
  assert.ok(Math.max(...v) > 1.4 && Math.min(...v) < -1.4 && Math.abs(v[0]) < 1e-9);
});
test('a hand push: straight stays straight, a crooked one drifts to its side, never past 3 degrees', () => {
  const go = dx => { const p = createHandPush(); p(0, { x: 0, z: 0 }); p(60, { x: dx / 2, z: -0.08 }); return p(120, { x: dx, z: -0.16 }); };
  assert.equal(Math.abs(go(0.01).deg), 0);
  assert.ok(go(0.08).deg > 1 && go(0.08).deg < 3); assert.ok(go(-0.08).deg < -1);
  assert.equal(go(5).deg, 3);
  assert.ok(go(0).live > 0.5);
});
