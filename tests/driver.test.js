import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLaneGame } from '../src/game/laneGame.js';
import { createDriver } from '../src/game/driver.js';
import { botThrowFor } from '../src/game/botBrain.js';

const fast = { result: 5, stageDone: 5, bot: 2 };
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 3000) { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timeout'); await wait(5); } }

test('bots bet, and a result advances to the next turn by itself', async () => {
  const g = createLaneGame({ seed: 1 });
  const d = createDriver(g, { delays: fast });
  d.act({ type: 'join', id: 'a', name: 'a', color: '#ffffff' });
  d.act({ type: 'join', id: 'bot1', name: 'רובו-1', color: '#ffffff', bot: true });
  d.act({ type: 'join', id: 'bot2', name: 'רובו-2', color: '#ffffff', bot: true });
  d.act({ type: 'ready', by: 'a' });
  assert.equal(g.state.stage, 'warmup');
  await until(() => Object.keys(g.state.warmup.bets).length === 2);
  d.act({ type: 'throwStart', by: 'a' });
  d.act({ type: 'throwResult', by: 'a', pinsDown: [1, 2, 3, 4, 5], ball: 'heavy-small' });
  await until(() => g.state.warmup.turn === 'bot1' && g.state.warmup.phase === 'bet');
  assert.deepEqual(botThrowFor(g.state), { kind: 'throw', by: 'bot1' });
  d.destroy();
});

test('a lab with bots: bots hypothesise and run their machines; the human finishes it', async () => {
  const g = createLaneGame({ seed: 3 });
  const d = createDriver(g, { delays: fast });
  for (const [id, bot] of [['a', false], ['bot1', true], ['bot2', true]]) d.act({ type: 'join', id, name: id, color: '#ffffff', bot });
  d.act({ type: 'setStage', stage: 'lab1' });
  d.act({ type: 'hypothesis', by: 'a', dir: 'down', graph: 'down', conf: 'sure' });
  d.act({ type: 'fairTest', by: 'a', picks: ['force', 'time', 'lane'] });
  await until(() => g.state.lab1.phase === 'measure');
  while (g.state.lab1.phase === 'measure') { d.act({ type: 'machineRun', by: 'a' }); await wait(5); }
  assert.equal(g.state.lab1.phase, 'review');
  const bad = g.state.lab1.runs.find(r => r.glitch);
  d.act({ type: 'strike', by: 'a', row: bad.id, reason: 'pressure' });
  d.act({ type: 'conclude', by: 'a', choice: 'half' });
  await until(() => g.state.stage === 'lab2');
  d.destroy();
});

test('destroy stops every timer', async () => {
  const g = createLaneGame({ seed: 1 });
  const d = createDriver(g, { delays: fast });
  d.act({ type: 'join', id: 'bot1', name: 'b', color: '#ffffff', bot: true });
  d.destroy();
  const v = g.state.version;
  await wait(40);
  assert.equal(g.state.version, v);
});
