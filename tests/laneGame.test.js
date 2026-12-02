import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLaneGame, STAGES, betPoints } from '../src/game/laneGame.js';

const join = (g, id, bot = false) => g.act({ type: 'join', id, name: id, color: '#ff3fa4', bot });
const throwOnce = (g, by, pins) => {
  g.act({ type: 'throwStart', by });
  g.act({ type: 'throwResult', by, pinsDown: Array.from({ length: pins }, (_, i) => i + 1), gates: { release: 6, atPins: 5 }, ball: 'heavy-small' });
  g.act({ type: 'advance' });
};
const toWarmup = g => { g.act({ type: 'next' }); assert.equal(g.state.stage, 'warmup'); };

test('stages in order, lobby first', () => {
  assert.deepEqual(STAGES, ['lobby', 'warmup', 'lab1', 'lab2', 'lab3', 'tournament', 'duel', 'summary']);
  const g = createLaneGame({ lane: 1, seed: 1 });
  assert.equal(g.state.stage, 'lobby');
});

test('lobby: when every human is ready, the warm-up starts', () => {
  const g = createLaneGame({ seed: 1 });
  join(g, 'a'); join(g, 'b'); join(g, 'r1', true);
  g.act({ type: 'ready', by: 'a' });
  assert.equal(g.state.stage, 'lobby');
  g.act({ type: 'ready', by: 'b' });
  assert.equal(g.state.stage, 'warmup');
});

test('warm-up: turns rotate in join order, two throws each, then done', () => {
  const g = createLaneGame({ seed: 1 });
  join(g, 'a'); join(g, 'b');
  toWarmup(g);
  const seq = [];
  for (let i = 0; i < 4; i++) { seq.push(g.state.warmup.turn); throwOnce(g, g.state.warmup.turn, 5); }
  assert.deepEqual(seq, ['a', 'b', 'a', 'b']);
  assert.equal(g.state.warmup.phase, 'reflect');
  g.act({ type: 'reflect', by: 'a', answer: 'need-more' }); g.act({ type: 'reflect', by: 'b', answer: 'one-proves' });
  assert.equal(g.state.warmup.phase, 'done');
});

test('bets close when the throw starts', () => {
  const g = createLaneGame({ seed: 1 });
  join(g, 'a'); join(g, 'b'); toWarmup(g);
  g.act({ type: 'throwStart', by: 'a' });
  const r = g.act({ type: 'bet', by: 'b', band: 'high', conf: 'sure' });
  assert.equal(r.ok, false);
  assert.equal(g.state.warmup.bets.b, undefined);
});

test('the thrower cannot bet on their own throw', () => {
  const g = createLaneGame({ seed: 1 });
  join(g, 'a'); join(g, 'b'); toWarmup(g);
  assert.equal(g.act({ type: 'bet', by: 'a', band: 'high', conf: 'sure' }).ok, false);
});

test('bet points: calibrated confidence pays most', () => {
  assert.equal(betPoints(true, 'sure'), 30); assert.equal(betPoints(false, 'sure'), -10);
  assert.equal(betPoints(true, 'think'), 20); assert.equal(betPoints(false, 'think'), 0);
  assert.equal(betPoints(true, 'guess'), 10); assert.equal(betPoints(false, 'guess'), 0);
});

test('scores: pins, strike bonus, and resolved bets', () => {
  const g = createLaneGame({ seed: 1 });
  join(g, 'a'); join(g, 'b'); join(g, 'c'); toWarmup(g);
  g.act({ type: 'bet', by: 'b', band: 'high', conf: 'sure' });
  g.act({ type: 'bet', by: 'c', band: 'low', conf: 'sure' });
  throwOnce(g, 'a', 10);
  const sc = id => g.state.players.find(p => p.id === id).score;
  assert.equal(sc('a'), 20);
  assert.equal(sc('b'), 30);
  assert.equal(sc('c'), -10);
});

test('a disconnected player is skipped', () => {
  const g = createLaneGame({ seed: 1 });
  join(g, 'a'); join(g, 'b'); join(g, 'c'); toWarmup(g);
  throwOnce(g, 'a', 3);
  assert.equal(g.state.warmup.turn, 'b');
  g.act({ type: 'leave', id: 'b' });
  assert.equal(g.state.warmup.turn, 'c');
  throwOnce(g, 'c', 3); throwOnce(g, 'a', 3); throwOnce(g, 'c', 3);
  assert.equal(g.state.warmup.phase, 'reflect');
});

test('a duplicate or stray result is ignored', () => {
  const g = createLaneGame({ seed: 1 });
  join(g, 'a'); join(g, 'b'); toWarmup(g);
  g.act({ type: 'throwStart', by: 'a' });
  const res = { type: 'throwResult', by: 'a', pinsDown: [1, 2], gates: {}, ball: 'light-small' };
  assert.equal(g.act(res).ok, true);
  assert.equal(g.act(res).ok, false);
  assert.equal(g.act({ ...res, by: 'b' }).ok, false);
  assert.equal(g.state.players[0].score, 2);
});

test('teacher next: warm-up → lab1, and a finished stage advances by itself', () => {
  const g = createLaneGame({ seed: 1 });
  join(g, 'a'); toWarmup(g);
  g.act({ type: 'next' });
  assert.equal(g.state.stage, 'lab1');
  const h = createLaneGame({ seed: 1 });
  join(h, 'a'); toWarmup(h);
  throwOnce(h, 'a', 1); throwOnce(h, 'a', 1);
  h.act({ type: 'reflect', by: 'a', answer: 'need-more' });
  assert.equal(h.state.warmup.phase, 'done');
  h.act({ type: 'advance' });
  assert.equal(h.state.stage, 'lab1');
});

test('a rejoin with the same id reconnects the same player', () => {
  const g = createLaneGame({ seed: 1 });
  join(g, 'a'); g.act({ type: 'leave', id: 'a' });
  join(g, 'a');
  assert.equal(g.state.players.length, 1);
  assert.equal(g.state.players[0].connected, true);
});

test('state is plain JSON (it travels over the network)', () => {
  const g = createLaneGame({ seed: 3 });
  join(g, 'a'); toWarmup(g);
  assert.deepEqual(JSON.parse(JSON.stringify(g.state)), g.state);
});
