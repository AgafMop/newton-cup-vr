import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLanes } from '../server/lanes.js';
import { validPose, validFrame, validJoin } from '../src/net/protocol.js';

const m = id => ({ id, name: `p${id}`, color: '#ff8800' });

test('a lane holds 5; the 6th is refused', () => {
  const L = createLanes();
  for (let i = 1; i <= 5; i++) assert.equal(L.join(1, m(`a${i}`)).ok, true);
  assert.deepEqual(L.join(1, m('a6')), { ok: false, reason: 'full' });
  assert.equal(L.peers(1).length, 5);
  assert.equal(L.join(2, m('b1')).ok, true);
});

test('one throw at a time per lane', () => {
  const L = createLanes();
  L.join(1, m('a')); L.join(1, m('b')); L.join(2, m('c'));
  assert.equal(L.tryStartThrow(1, 'a', 't1'), true);
  assert.equal(L.tryStartThrow(1, 'b', 't2'), false);
  assert.equal(L.tryStartThrow(2, 'c', 't3'), true, 'other lanes are independent');
  assert.equal(L.throwerOf(1), 'a');
  assert.equal(L.endThrow(1, 'b', 't1'), false, 'only the thrower ends it');
  assert.equal(L.endThrow(1, 'a', 't1'), true);
  assert.equal(L.tryStartThrow(1, 'b', 't2'), true);
});

test('the thrower leaving cancels the throw and frees the lane', () => {
  const L = createLanes();
  L.join(1, m('a')); L.join(1, m('b'));
  L.tryStartThrow(1, 'a', 't1');
  assert.deepEqual(L.leave('a'), { lane: 1, cancelledThrow: 't1' });
  assert.equal(L.throwerOf(1), null);
  assert.equal(L.tryStartThrow(1, 'b', 't2'), true);
  assert.deepEqual(L.leave('nobody'), { lane: null, cancelledThrow: null });
});

test('validators', () => {
  assert.equal(validPose(new Array(21).fill(0.5)), true);
  assert.equal(validPose(new Array(20).fill(0.5)), false);
  assert.equal(validPose([...new Array(20).fill(0), NaN]), false);
  assert.equal(validFrame(new Array(77).fill(1)), true);
  assert.equal(validFrame(new Array(76).fill(1)), false);
  assert.equal(validFrame('x'.repeat(77)), false);
  assert.equal(validJoin({ lane: 1, name: 'דנה', color: '#12abef' }), true);
  assert.equal(validJoin({ lane: 9, name: 'דנה', color: '#12abef' }), false);
  assert.equal(validJoin({ lane: 1, name: '', color: '#12abef' }), false);
  assert.equal(validJoin({ lane: 1, name: 'x'.repeat(21), color: '#12abef' }), false);
  assert.equal(validJoin({ lane: 1, name: 'דנה', color: 'red' }), false);
  assert.equal(validJoin(null), false);
});
