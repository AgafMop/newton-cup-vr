import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLaneGame } from '../src/game/laneGame.js';
import { lab1Means, LAB_MASSES, GLITCH_BAR, OK_BAR } from '../src/game/stages/lab1.js';

function lane(ids, seed = 4) {
  const g = createLaneGame({ seed });
  ids.forEach((id, i) => g.act({ type: 'join', id, name: id, color: '#2ff3e0', bot: id.startsWith('bot') }));
  g.act({ type: 'setStage', stage: 'lab1' });
  return g;
}
const humans = g => g.state.players.filter(p => !p.bot).map(p => p.id);
function hypothesize(g, dir = 'down', graph = 'down') {
  for (const p of g.state.players) {
    g.act({ type: 'hypothesis', by: p.id, dir, graph, conf: 'think' });
    g.act({ type: 'fairTest', by: p.id, picks: ['force', 'time', 'lane'] });
  }
}
function measureAll(g) {
  let guard = 0;
  while (g.state.lab1.phase === 'measure' && guard++ < 200) for (const p of g.state.players) g.act({ type: 'machineRun', by: p.id });
}
const sc = (g, id) => g.state.players.find(p => p.id === id).score;

test('masses 2/4/6/8 are all covered, 3 runs each, for 1, 2, 3 and 5 players', () => {
  for (const ids of [['a'], ['a', 'b'], ['a', 'b', 'c'], ['a', 'b', 'c', 'd', 'e']]) {
    const g = lane(ids);
    hypothesize(g); measureAll(g);
    const masses = new Set(g.state.lab1.runs.map(r => r.mass));
    assert.deepEqual([...masses].sort((x, y) => x - y), LAB_MASSES, `players ${ids}`);
    for (const m of LAB_MASSES) assert.ok(g.state.lab1.runs.filter(r => r.mass === m).length >= 3);
    assert.equal(g.state.lab1.phase, 'review');
  }
});

test('exactly one planted pressure-drop run, on a human, clearly low', () => {
  const g = lane(['a', 'bot1', 'bot2']);
  hypothesize(g); measureAll(g);
  const bad = g.state.lab1.runs.filter(r => r.glitch);
  assert.equal(bad.length, 1);
  assert.equal(bad[0].by, 'a');
  assert.equal(bad[0].bar, GLITCH_BAR);
  assert.ok(g.state.lab1.runs.filter(r => !r.glitch).every(r => r.bar === OK_BAR));
  const same = g.state.lab1.runs.filter(r => r.mass === bad[0].mass && !r.glitch);
  const mean = same.reduce((s, r) => s + r.v, 0) / same.length;
  assert.ok(bad[0].v < mean * 0.8);
});

test('same push: double the mass, half the speed (clean means)', () => {
  const g = lane(['a', 'b']);
  hypothesize(g); measureAll(g);
  const bad = g.state.lab1.runs.find(r => r.glitch);
  g.act({ type: 'strike', by: 'a', row: bad.id, reason: 'pressure' }); g.act({ type: 'keep', by: 'b' });
  const m = lab1Means(g.state);
  assert.ok(Math.abs(m[2] / m[4] - 2) < 0.08, `${m[2]} / ${m[4]}`);
  assert.ok(Math.abs(m[4] / m[8] - 2) < 0.08);
  assert.ok(Math.abs(m[4] - 6) < 0.25);
});

test('striking the glitch with the right reason scores, and the row leaves the means', () => {
  const g = lane(['a', 'b']);
  hypothesize(g); measureAll(g);
  const bad = g.state.lab1.runs.find(r => r.glitch);
  const before = sc(g, 'a');
  g.act({ type: 'strike', by: 'a', row: bad.id, reason: 'pressure' });
  assert.equal(sc(g, 'a') - before, 40);
  const b0 = sc(g, 'b');
  g.act({ type: 'strike', by: 'b', row: bad.id, reason: 'dislike' });
  assert.equal(sc(g, 'b') - b0, -10);
  assert.equal(g.state.lab1.phase, 'conclude');
  assert.equal(g.state.lab1.runs.find(r => r.id === bad.id).struck, true);
  assert.ok(g.state.lab1.runs.some(r => r.redo && r.mass === bad.mass));
  const m = lab1Means(g.state);
  assert.ok(Math.abs(m[bad.mass] - 24 / bad.mass) / (24 / bad.mass) < 0.04);
});

test('a refuted hypothesis scores the same as a confirmed one; the right conclusion scores', () => {
  const g = createLaneGame({ seed: 9 });
  g.act({ type: 'join', id: 'a', name: 'a', color: '#ffffff' });
  g.act({ type: 'join', id: 'b', name: 'b', color: '#ffffff' });
  g.act({ type: 'setStage', stage: 'lab1' });
  g.act({ type: 'hypothesis', by: 'a', dir: 'down', graph: 'down', conf: 'guess' });
  g.act({ type: 'hypothesis', by: 'b', dir: 'up', graph: 'up', conf: 'guess' });
  for (const id of ['a', 'b']) g.act({ type: 'fairTest', by: id, picks: ['force', 'time', 'lane'] });
  measureAll(g);
  for (const id of ['a', 'b']) g.act({ type: 'keep', by: id });
  for (const id of ['a', 'b']) g.act({ type: 'conclude', by: id, choice: 'half' });
  assert.equal(g.state.lab1.phase, 'done');
  assert.equal(sc(g, 'a'), sc(g, 'b'));
});

test('a player leaving mid-measure: their masses are covered by someone else', () => {
  const g = lane(['a', 'b', 'c', 'd']);
  hypothesize(g);
  g.act({ type: 'machineRun', by: 'd' });
  g.act({ type: 'leave', id: 'd' });
  measureAll(g);
  const masses = new Set(g.state.lab1.runs.map(r => r.mass));
  assert.equal(masses.size, 4);
  assert.equal(g.state.lab1.phase, 'review');
});

test('teacher next in the middle: the lab is filled and the next stage starts', () => {
  const g = lane(['a', 'b']);
  hypothesize(g);
  g.act({ type: 'machineRun', by: 'a' });
  g.act({ type: 'next' });
  assert.equal(g.state.stage, 'lab2');
  assert.equal(g.state.lab1.phase, 'done');
  const m = lab1Means(g.state);
  for (const mass of LAB_MASSES) assert.ok(m[mass] > 0);
});

test('fair test: force, time and lane must stay the same (the colour does not matter)', () => {
  const g = lane(['a']);
  const s0 = sc(g, 'a');
  g.act({ type: 'fairTest', by: 'a', picks: ['force', 'time', 'lane'] });
  assert.equal(sc(g, 'a') - s0, 20);
  const h = lane(['a']);
  h.act({ type: 'fairTest', by: 'a', picks: ['force', 'color'] });
  assert.equal(sc(h, 'a'), 0);
});
