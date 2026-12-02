import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRemoteThrow } from '../src/net/remoteThrow.js';

const frame = (x, qw = 1) => { const s = new Array(77).fill(0); s[0] = x; s[6] = qw; for (let k = 0; k < 10; k++) s[7 + k * 7 + 6] = 1; return s; };

test('samples 100 ms behind, interpolating between frames', () => {
  const r = createRemoteThrow({ delayMs: 100 });
  r.push(0, frame(0)); r.push(33, frame(1)); r.push(66, frame(2));
  const s = r.sample(50 + 100);
  assert.ok(Math.abs(s[0] - 1.515) < 0.02, `x ${s[0]}`);
});

test('a throw can start from any frame (joined mid-throw)', () => {
  const r = createRemoteThrow();
  r.push(500, frame(3));
  assert.doesNotThrow(() => r.sample(520));
  assert.equal(r.sample(520)[0], 3);
});

test('quaternions stay normalised when interpolated', () => {
  const r = createRemoteThrow({ delayMs: 0 });
  const a = frame(0, 1), b = frame(0, 0); b[3] = 1;      // identity → 180° about x
  r.push(0, a); r.push(100, b);
  const s = r.sample(50);
  assert.ok(Math.abs(Math.hypot(s[3], s[4], s[5], s[6]) - 1) < 1e-6);
});

test('finish sets the exact final state; cancel clears', () => {
  const r = createRemoteThrow();
  r.push(0, frame(0));
  const fin = frame(9.25);
  r.finish(fin);
  assert.deepEqual(Array.from(r.sample(99999)), fin);
  r.cancel();
  assert.equal(r.sample(99999), null);
});

test('before any frame there is nothing to show', () => {
  assert.equal(createRemoteThrow().sample(10), null);
});
