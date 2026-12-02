import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLaneGame } from '../src/game/laneGame.js';
import { spinDrift, SURFACE_ORDER } from '../src/game/stages/lab2.js';
import { typicalDeflection } from '../src/game/stages/lab3.js';
import { CARDS } from '../src/game/stages/tournament.js';

function lane(ids, stage, seed = 6) {
  const g = createLaneGame({ seed });
  ids.forEach(id => g.act({ type: 'join', id, name: id, color: '#ffffff', bot: id.startsWith('bot') }));
  g.act({ type: 'setStage', stage });
  return g;
}
const sc = (g, id) => g.state.players.find(p => p.id === id).score;

test('lab2: four surfaces measured; carpet stops short, ice barely slows', () => {
  const g = lane(['a', 'bot1'], 'lab2');
  for (const id of ['a', 'bot1']) g.act({ type: 'hypothesis', by: id, why: 'runs-out', conf: 'think' });
  assert.equal(g.state.lab2.phase, 'measure');
  for (let i = 0; i < 4; i++) for (const id of ['a', 'bot1']) g.act({ type: 'surfaceRun', by: id });
  const runs = Object.fromEntries(g.state.lab2.runs.map(r => [r.surface, r]));
  assert.deepEqual(Object.keys(runs).sort(), [...SURFACE_ORDER].sort());
  assert.equal(runs.carpet.g2, 0);
  assert.ok(runs.carpet.reach < 16);
  assert.ok(runs.ice.g2 / runs.ice.v0 > 0.9);
  assert.ok(runs.oil.g2 > runs.dry.g2);
  assert.equal(g.state.lab2.phase, 'conclude');
});

test('lab2: spin drifts on dry wood, hardly on ice', () => {
  assert.ok(spinDrift(6, 'dry') > 0.25);
  assert.ok(spinDrift(6, 'ice') < 0.06);
});

test('lab2: "the force runs out" as a hypothesis still earns the testing points; the conclusion is friction', () => {
  const g = lane(['a', 'bot1'], 'lab2');
  for (const id of ['a', 'bot1']) g.act({ type: 'hypothesis', by: id, why: 'runs-out' });
  for (let i = 0; i < 4; i++) for (const id of ['a', 'bot1']) g.act({ type: 'surfaceRun', by: id });
  g.act({ type: 'conclude', by: 'a', why: 'friction', spin: 'no-friction' });
  assert.equal(sc(g, 'a'), 70);
  assert.equal(g.state.lab2.phase, 'done');
});

test('lab3: prediction, then four machine throws in turn, then conclusion', () => {
  const g = lane(['a', 'b'], 'lab3');
  g.act({ type: 'predict', by: 'a', who: 'same', conf: 'sure' });
  g.act({ type: 'predict', by: 'b', who: 'ball', conf: 'sure' });
  assert.equal(g.state.lab3.phase, 'measure');
  for (const m of [2, 4, 6, 8]) {
    const by = g.state.lab3.turn;
    assert.equal(g.act({ type: 'lab3Result', by: by === 'a' ? 'b' : 'a', mass: m, deflection: 3, pins: 9 }).ok, false, 'not your turn');
    assert.equal(g.act({ type: 'lab3Result', by, mass: m, deflection: typicalDeflection(m), pins: 9 }).ok, true);
  }
  assert.equal(g.state.lab3.phase, 'conclude');
  g.act({ type: 'conclude', by: 'a', keeps: 'heavy' });
  g.act({ type: 'conclude', by: 'b', keeps: 'heavy' });
  assert.equal(sc(g, 'a') - sc(g, 'b'), 20, 'the Newton-3 prediction earns 20 more');
  assert.equal(g.state.lab3.phase, 'done');
  assert.ok(typicalDeflection(2) > typicalDeflection(8));
});

test('tournament: two cards, one throw per player per card, then done', () => {
  const g = lane(['a', 'b'], 'tournament');
  const t = g.state.tournament;
  assert.equal(t.cards.length, 2);
  for (const c of t.cards) assert.ok(CARDS[c]);
  let n = 0;
  while (g.state.tournament.phase !== 'done' && n++ < 10) {
    const by = g.state.tournament.turn;
    g.act({ type: 'throwStart', by });
    g.act({ type: 'throwResult', by, pinsDown: [1, 2, 3], ball: 'light-small' });
    g.act({ type: 'advance' });
  }
  assert.equal(n, 4);
  assert.equal(g.state.tournament.throws.length, 4);
});

test('the whole game: next walks every stage in order', () => {
  const g = createLaneGame({ seed: 2 });
  g.act({ type: 'join', id: 'a', name: 'a', color: '#ffffff' });
  const seen = [g.state.stage];
  while (g.act({ type: 'next' }).ok) seen.push(g.state.stage);
  assert.deepEqual(seen, ['lobby', 'warmup', 'lab1', 'lab2', 'lab3', 'tournament', 'duel', 'summary']);
});
