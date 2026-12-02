import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLaneGame } from '../src/game/laneGame.js';

function lane(ids, stage, seed = 8) {
  const g = createLaneGame({ seed });
  ids.forEach(id => g.act({ type: 'join', id, name: id, color: '#ffffff', bot: id.startsWith('bot') }));
  if (stage) g.act({ type: 'setStage', stage });
  return g;
}
const sc = (g, id) => g.state.players.find(p => p.id === id).score;
const throwOnce = (g, by, pins) => {
  g.act({ type: 'throwStart', by });
  g.act({ type: 'throwResult', by, pinsDown: Array.from({ length: pins }, (_, i) => i + 1), gates: {}, ball: 'heavy-small' });
  g.act({ type: 'advance' });
};

test('warm-up ends with "does one strike prove it?" — "we need more throws" scores', () => {
  const g = lane(['a', 'bot1'], 'warmup');
  for (let i = 0; i < 4; i++) throwOnce(g, g.state.warmup.turn, 10);
  assert.equal(g.state.warmup.phase, 'reflect');
  const before = sc(g, 'a');
  g.act({ type: 'reflect', by: 'a', answer: 'need-more' });
  assert.equal(sc(g, 'a') - before, 20);
  assert.equal(g.state.warmup.phase, 'done');
});

test('lab 1: the conclusion comes with the rows that prove it (a pair of masses ×2 apart)', () => {
  const g = lane(['a', 'b'], 'lab1');
  for (const id of ['a', 'b']) { g.act({ type: 'hypothesis', by: id, dir: 'down', graph: 'down' }); g.act({ type: 'fairTest', by: id, picks: ['force', 'time', 'lane'] }); }
  while (g.state.lab1.phase === 'measure') for (const id of ['a', 'b']) g.act({ type: 'machineRun', by: id });
  for (const id of ['a', 'b']) g.act({ type: 'keep', by: id });
  const a0 = sc(g, 'a'), b0 = sc(g, 'b');
  g.act({ type: 'conclude', by: 'a', choice: 'half', evidence: [2, 4] });
  g.act({ type: 'conclude', by: 'b', choice: 'half', evidence: [2, 6] });
  assert.equal((sc(g, 'a') - a0) - (sc(g, 'b') - b0), 10);
});

test('summary: telling what we saw from what we inferred', () => {
  const g = lane(['a', 'bot1'], 'summary');
  g.act({ type: 'sentence', by: 'a', parts: { law1: 'nothing-needed', law2: 'lighter-faster', law3: 'same-force' }, kinds: { s1: 'saw', s2: 'inferred' } });
  assert.equal(sc(g, 'a'), 50);
});

test('a lane counts only connected humans toward its 5 places', () => {
  const g = lane(['a', 'b', 'c', 'd', 'e']);
  g.act({ type: 'leave', id: 'e' });
  assert.equal(g.act({ type: 'join', id: 'f', name: 'f', color: '#ffffff' }).ok, true);
});

test('teacher goto: every lane lands on the same stage, the skipped ones filled', () => {
  const g = lane(['a', 'b']);
  g.act({ type: 'goto', stage: 'lab2' });
  assert.equal(g.state.stage, 'lab2');
  assert.equal(g.state.lab1.phase, 'done');
  assert.ok(g.state.lab1.runs.length >= 12);
  assert.equal(g.act({ type: 'goto', stage: 'lab2' }).ok, false, 'already there');
});

test('a lane never holds more than 5 human records: a new player replaces a disconnected one', () => {
  const g = lane(['a', 'b', 'c', 'd', 'e']);
  for (let i = 0; i < 20; i++) {
    g.act({ type: 'leave', id: g.state.players.find(p => !p.bot && p.connected).id });
    g.act({ type: 'join', id: `n${i}`, name: 'n', color: '#ffffff' });
  }
  assert.ok(g.state.players.filter(p => !p.bot).length <= 5);
});

test('lab 1 evidence is stored only as two valid masses', () => {
  const g = lane(['a'], 'lab1');
  g.act({ type: 'hypothesis', by: 'a', dir: 'down', graph: 'down' }); g.act({ type: 'fairTest', by: 'a', picks: ['force', 'time', 'lane'] });
  while (g.state.lab1.phase === 'measure') g.act({ type: 'machineRun', by: 'a' });
  g.act({ type: 'keep', by: 'a' });
  g.act({ type: 'conclude', by: 'a', choice: 'half', evidence: new Array(10000).fill(2) });
  assert.deepEqual(g.state.lab1.conclusions.a.evidence, []);
});
