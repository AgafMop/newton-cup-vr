import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLaneGame } from '../src/game/laneGame.js';
import { waitingFor, HINTS, HINT_AFTER } from '../src/game/idleHint.js';
import { DELAYS } from '../src/game/driver.js';

test('only the player the lane waits for gets a hint', () => {
  const g = createLaneGame({ seed: 1 });
  for (const id of ['a', 'b']) g.act({ type: 'join', id, name: id, color: '#ffffff' });
  assert.equal(waitingFor(g.state, 'a'), 'ready');
  g.act({ type: 'ready', by: 'a' });
  assert.equal(waitingFor(g.state, 'a'), null);
  g.act({ type: 'ready', by: 'b' });
  assert.equal(g.state.stage, 'warmup');
  const thrower = g.state.warmup.turn, other = thrower === 'a' ? 'b' : 'a';
  assert.equal(waitingFor(g.state, thrower), 'throw');
  assert.equal(waitingFor(g.state, other), 'bet');
  g.act({ type: 'bet', by: other, band: 'mid', conf: 'think' });
  assert.equal(waitingFor(g.state, other), null);
  assert.equal(waitingFor({ ...g.state, eyes: true }, thrower), null);
});

test('every hint is short, and comes before a stalled group is moved on', () => {
  for (const [id, t] of Object.entries(HINTS)) assert.ok(t.split(/\s+/).length <= 15, id);
  assert.ok(HINT_AFTER * 1000 < DELAYS.idle);
});
