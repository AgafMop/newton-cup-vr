import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLaneGame } from '../src/game/laneGame.js';

function lane(ids, stage) {
  const g = createLaneGame({ seed: 5 });
  ids.forEach(id => g.act({ type: 'join', id, name: id, color: '#ffffff', bot: id.startsWith('bot') }));
  g.act({ type: 'setStage', stage });
  return g;
}
const sc = (g, id) => g.state.players.find(p => p.id === id).score;

test('duel: pairs cover everyone; an odd player plays twice', () => {
  const g = lane(['a', 'b', 'c'], 'duel');
  const flat = g.state.duel.pairs.flat();
  for (const id of ['a', 'b', 'c']) assert.ok(flat.includes(id));
  assert.equal(g.state.duel.pairs.length, 2);
});

test('duel: picks, a bet, the result — winner +30, pins, right bet +20', () => {
  const g = lane(['a', 'b', 'c'], 'duel');
  const [x, y] = g.state.duel.pairs[0];
  const z = ['a', 'b', 'c'].find(id => id !== x && id !== y);
  g.act({ type: 'bet', by: z, winner: x });
  g.act({ type: 'pick', by: x, ball: 'heavy-small' });
  assert.equal(g.state.duel.phase, 'pick');
  g.act({ type: 'pick', by: y, ball: 'light-small' });
  assert.equal(g.state.duel.phase, 'ready');
  assert.equal(g.state.duel.authority, x);
  g.act({ type: 'duelStart', by: x });
  g.act({ type: 'duelResult', by: x, pinsA: 6, pinsB: 3, collided: true });
  assert.equal(sc(g, x), 36); assert.equal(sc(g, y), 3); assert.equal(sc(g, z), 20);
  assert.equal(g.state.duel.results[0].winner, x);
  g.act({ type: 'advance' });
  assert.equal(g.state.duel.idx, 1);
  assert.equal(g.state.duel.phase, 'pick');
});

test('duel: a duelist leaving skips that duel', () => {
  const g = lane(['a', 'b', 'c', 'd'], 'duel');
  const [x] = g.state.duel.pairs[0];
  g.act({ type: 'leave', id: x });
  assert.equal(g.state.duel.idx, 1);
  assert.equal(g.state.duel.results[0].skipped, true);
});

test('duel: a pair of bots has no human authority (the lane host simulates)', () => {
  const g = lane(['bot1', 'bot2'], 'duel');
  assert.equal(g.state.duel.authority, null);
});

test('summary: the right sentence gets 30 and the physicist badge; the stage closes when all humans answered', () => {
  const g = lane(['a', 'bot1'], 'summary');
  g.act({ type: 'sentence', by: 'a', parts: { law1: 'nothing-needed', law2: 'lighter-faster', law3: 'same-force' } });
  assert.equal(sc(g, 'a'), 30);
  assert.ok(g.state.players[0].badges.includes('physicist'));
  assert.equal(g.state.summary.phase, 'done');
});

test('duel: only the authority (or the lane host for a bot pair) may start or report', () => {
  const g = lane(['a', 'b', 'c'], 'duel');
  const [x, y] = g.state.duel.pairs[0];
  const z = ['a', 'b', 'c'].find(id => id !== x && id !== y);
  g.act({ type: 'pick', by: x, ball: 'heavy-small' }); g.act({ type: 'pick', by: y, ball: 'light-small' });
  assert.equal(g.act({ type: 'duelStart', by: z }).ok, false);
  assert.equal(g.act({ type: 'duelStart', by: x }).ok, true);
  assert.equal(g.act({ type: 'duelResult', by: z, pinsA: 0, pinsB: 10 }).ok, false);
  const bots = lane(['bot1', 'bot2', 'h'], 'duel');
  const st = bots.state.duel;
  if (st.authority === null) {
    for (const id of st.pairs[0]) bots.act({ type: 'pick', by: id, ball: 'light-big' });
    assert.equal(bots.act({ type: 'duelStart', by: 'h' }).ok, false);
    assert.equal(bots.act({ type: 'duelStart', by: 'h', host: true }).ok, true);
  }
});

test('only the thrower can cancel their own throw', () => {
  for (const stage of ['warmup', 'tournament']) {
    const g = lane(['a', 'b'], stage);
    const by = g.state[stage].turn, other = by === 'a' ? 'b' : 'a';
    g.act({ type: 'throwStart', by });
    assert.equal(g.act({ type: 'throwCancel', by: other }).ok, false, stage);
    assert.equal(g.act({ type: 'throwCancel', by }).ok, true, stage);
  }
});
