// Regressions from the milestone 2 review (C1–C4, I1, I4–I5 reducer/server parts).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createLaneGame } from '../src/game/laneGame.js';
import { createDriver } from '../src/game/driver.js';
import { createGames, PLAYER_ACTIONS } from '../server/games.js';

const fast = { result: 5, stageDone: 5, bot: 2 };
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 3000) { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timeout'); await wait(5); } }
const made = [];
after(() => made.forEach(g => g.destroy()));
const games = () => { const g = createGames({ delays: fast }); made.push(g); return g; };

test('C1: the warm-up reflection can be answered online', () => {
  assert.ok(PLAYER_ACTIONS.has('reflect'));
});

test('C2: leaving lab 2 mid-measure when the remaining player has no assignment does not throw', () => {
  const G = games();
  G.join(1, { id: 'a', name: 'a', color: '#ffffff' }); G.join(1, { id: 'b', name: 'b', color: '#ffffff' });
  G.internal(1, { type: 'goto', stage: 'lab2' });
  for (const id of ['a', 'b']) G.act(1, id, { type: 'hypothesis', why: 'friction' });
  assert.equal(G.lane(1).game.state.lab2.phase, 'measure');
  assert.doesNotThrow(() => { G.leave(1, 'b'); G.leave(1, 'a'); });
});

for (const stage of ['lab1', 'lab2', 'lab3']) {
  test(`C3: in ${stage}, everyone leaves mid-measure, one comes back, and the stage can still be finished`, async () => {
    const g = createLaneGame({ seed: 3 });
    const d = createDriver(g, { delays: fast });
    d.act({ type: 'join', id: 'a', name: 'a', color: '#ffffff' });
    d.act({ type: 'join', id: 'b', name: 'b', color: '#ffffff' });
    d.act({ type: 'goto', stage });
    const pre = { lab1: [{ type: 'hypothesis', dir: 'down', graph: 'down' }, { type: 'fairTest', picks: ['force', 'time', 'lane'] }], lab2: [{ type: 'hypothesis', why: 'friction' }], lab3: [{ type: 'predict', who: 'same' }] }[stage];
    for (const id of ['a', 'b']) for (const a of pre) d.act({ ...a, by: id });
    assert.equal(g.state[stage].phase, 'measure');
    d.act({ type: 'leave', id: 'a' }); d.act({ type: 'leave', id: 'b' });
    d.act({ type: 'join', id: 'a', name: 'a', color: '#ffffff' });
    for (let i = 0; i < 40 && g.state[stage].phase === 'measure'; i++) {
      d.act({ type: 'machineRun', by: 'a' }); d.act({ type: 'surfaceRun', by: 'a' });
      const L = g.state.lab3; if (stage === 'lab3' && L.turn === 'a') d.act({ type: 'lab3Result', by: 'a', mass: [2, 4, 6, 8][L.idx], deflection: 5, pins: 8 });
    }
    assert.notEqual(g.state[stage].phase, 'measure', `${stage} still measuring`);
    d.destroy();
  });
}

test('teacher Next follows the class even if an earlier lane is now empty', () => {
  const G = games();
  G.join(1, { id: 'a', name: 'a', color: '#ffffff' });
  G.internal(1, { type: 'goto', stage: 'lab1' });
  G.leave(1, 'a');
  G.join(2, { id: 'b', name: 'b', color: '#ffffff' });
  G.teacher('next');
  assert.equal(G.lane(2).game.state.stage, 'warmup');
});

test('C4: teacher restart terminates and keeps the humans', () => {
  const G = games();
  G.join(1, { id: 'a', name: 'a', color: '#ffffff' }); G.join(2, { id: 'b', name: 'b', color: '#ffffff' });
  G.internal(1, { type: 'goto', stage: 'lab1' });
  G.teacher('restart');
  assert.equal(G.lane(1).game.state.stage, 'lobby');
  assert.ok(G.lane(1).game.state.players.some(p => p.id === 'a'));
  assert.ok(G.lane(2).game.state.players.some(p => p.id === 'b'));
});

test('I1: a lane with no connected human does not move on by itself', async () => {
  const g = createLaneGame({ seed: 1 });
  const d = createDriver(g, { delays: fast });
  d.act({ type: 'join', id: 'a', name: 'a', color: '#ffffff' });
  d.act({ type: 'goto', stage: 'warmup' });
  d.act({ type: 'leave', id: 'a' });
  await wait(60);
  assert.equal(g.state.stage, 'warmup');
  d.destroy();
});

test('I7: a turn nobody takes is skipped after the idle time (the class never waits forever)', async () => {
  const g = createLaneGame({ seed: 1 });
  const d = createDriver(g, { delays: { ...fast, idle: 40 } });
  d.act({ type: 'join', id: 'a', name: 'a', color: '#ffffff' });
  d.act({ type: 'join', id: 'b', name: 'b', color: '#ffffff' });
  d.act({ type: 'goto', stage: 'warmup' });
  assert.equal(g.state.warmup.turn, 'a');
  await until(() => g.state.warmup.turn === 'b');
  d.destroy();
});

test('M3: unknown confidence and reasons are not stored', () => {
  const g = createLaneGame({ seed: 1 });
  g.act({ type: 'join', id: 'a', name: 'a', color: '#ffffff' }); g.act({ type: 'join', id: 'b', name: 'b', color: '#ffffff' });
  g.act({ type: 'goto', stage: 'warmup' });
  g.act({ type: 'bet', by: 'b', band: 'high', conf: 'x'.repeat(5000) });
  assert.equal(g.state.warmup.bets.b.conf, 'guess');
});

test('idle: never while the teacher has "eyes on me", never in a lane with one human, and only one throw is skipped', async () => {
  const mk = humans => {
    const g = createLaneGame({ seed: 1 });
    const d = createDriver(g, { delays: { ...fast, idle: 30 } });
    humans.forEach(id => d.act({ type: 'join', id, name: id, color: '#ffffff' }));
    d.act({ type: 'goto', stage: 'warmup' });
    return { g, d };
  };
  const solo = mk(['a']);
  await wait(120);
  assert.equal(solo.g.state.warmup.turn, 'a', 'solo: no skip');
  solo.d.destroy();
  const eyes = mk(['a', 'b']);
  eyes.d.act({ type: 'eyes', on: true });
  await wait(120);
  assert.equal(eyes.g.state.warmup.turn, 'a', 'eyes on: no skip');
  eyes.d.act({ type: 'eyes', on: false });
  await until(() => eyes.g.state.warmup.turn === 'b');
  assert.equal(eyes.g.state.warmup.done.a, 1, 'one throw skipped, not both');
  eyes.d.destroy();
});
