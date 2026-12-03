import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { startServer } from '../server/index.js';
import { EV } from '../src/net/protocol.js';

const srv = await startServer({ port: 0, hostKey: 'test-key-123456', delays: { result: 20, stageDone: 20, bot: 10 } });
const url = `http://localhost:${srv.port}`;
const open = [];
after(async () => { open.forEach(s => s.close()); await srv.close(); });

const client = () => { const s = connect(url, { transports: ['websocket'], forceNew: true }); open.push(s); return s; };
const ack = (s, ev, data) => new Promise(r => s.emit(ev, data, r));
const join = (s, lane, name, pid) => ack(s, EV.JOIN, { lane, name, color: '#3366ff', pid });
const wait = ms => new Promise(r => setTimeout(r, ms));
function latest(s) { const box = { state: null, host: null }; s.on(EV.GAME_STATE, d => { box.state = d.state; box.host = d.host; }); return box; }
async function until(fn, ms = 4000) { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timeout'); await wait(10); } }

test('a lone player gets two bots; a second human sends them away', async () => {
  const a = client(), box = latest(a);
  const ja = await join(a, 1, 'A');
  assert.equal(ja.ok, true);
  assert.ok(ja.game);
  await until(() => box.state?.players.filter(p => p.bot).length === 2);
  const b = client();
  await join(b, 1, 'B');
  await until(() => box.state.players.filter(p => p.bot).length === 0);
  assert.equal(box.host, ja.id, 'the first human hosts the lane');
  a.close(); b.close();
});

test('game actions are stamped with the sender; teacher-only actions are refused', async () => {
  const a = client(), box = latest(a);
  const ja = await join(a, 2, 'A');
  assert.equal((await ack(a, EV.GAME_ACT, { type: 'next' })).ok, false);
  assert.equal((await ack(a, EV.GAME_ACT, { type: 'ready', by: 'someone-else' })).ok, true);
  await until(() => box.state?.stage === 'warmup');
  assert.equal(box.state.warmup.turn, ja.id);
  a.close();
});

test('one path for throws: the relay start/end is the game turn; the host throws for a bot; `as` a human is ignored', async () => {
  const a = client(), box = latest(a);
  const ja = await join(a, 3, 'A');
  await ack(a, EV.GAME_ACT, { type: 'ready' });
  await until(() => box.state?.stage === 'warmup');
  assert.equal((await ack(a, EV.GAME_ACT, { type: 'throwStart' })).ok, false, 'throws go through the relay only');
  assert.equal((await ack(a, EV.T_START, { throwId: 'w1', ball: 'heavy-small' })).ok, true);
  await until(() => box.state.warmup.phase === 'rolling');
  a.emit(EV.T_END, { throwId: 'w1', s: new Array(77).fill(0), pinsDown: [1, 2, 3, 3], gates: { release: 6 } });
  await until(() => box.state.warmup.phase === 'bet' && box.state.warmup.turn !== ja.id);
  assert.equal(box.state.players.find(p => p.id === ja.id).score, 3, 'pins deduplicated');
  const bot = box.state.warmup.turn;
  assert.equal((await ack(a, EV.T_START, { throwId: 'w2', ball: 'light-small', as: 'not-a-bot' })).ok, false);
  assert.equal((await ack(a, EV.T_START, { throwId: 'w3', ball: 'light-small', as: bot })).ok, true);
  a.emit(EV.T_END, { throwId: 'w3', s: new Array(77).fill(0), pinsDown: [1], gates: {} });
  await until(() => box.state.players.find(p => p.id === bot).score === 1);
  a.close();
});

test('watchdog: a throw that stops streaming is cancelled and the lane is free again', async () => {
  const a = client(), b = client();
  await join(a, 7, 'A'); await join(b, 7, 'B');
  assert.equal((await ack(a, EV.T_START, { throwId: 'z1', ball: 'heavy-big' })).ok, true);
  const cancel = new Promise(r => b.once(EV.T_CANCEL, r));
  const got = await cancel;
  assert.equal(got.throwId, 'z1');
  assert.equal((await ack(b, EV.T_START, { throwId: 'z2', ball: 'heavy-big' })).ok, true);
  a.close(); b.close();
});

test('a client can take back a throw whose yes came too late', async () => {
  const a = client(), b = client();
  await join(a, 8, 'A'); await join(b, 8, 'B');
  await ack(a, EV.T_START, { throwId: 'c1', ball: 'heavy-big' });
  const cancel = new Promise(r => b.once(EV.T_CANCEL, r));
  a.emit(EV.T_CANCEL, { throwId: 'c1' });
  assert.equal((await cancel).throwId, 'c1');
  a.close(); b.close();
});

test('the teacher: wrong key refused; next and eyes reach every lane', async () => {
  const a = client(), b = client(), boxA = latest(a), boxB = latest(b);
  await join(a, 4, 'A'); await join(b, 5, 'B');
  const t = client();
  assert.equal((await ack(t, EV.HOST_HELLO, 'nope')).ok, false);
  const hi = await ack(t, EV.HOST_HELLO, 'test-key-123456');
  assert.equal(hi.ok, true);
  t.emit(EV.HOST_CMD, { cmd: 'next' });
  await until(() => boxA.state?.stage === 'warmup' && boxB.state?.stage === 'warmup');
  t.emit(EV.HOST_CMD, { cmd: 'eyes', arg: true });
  await until(() => boxA.state.eyes && boxB.state.eyes);
  const snap = await new Promise(r => t.once(EV.HOST_STATE, r));
  assert.ok(snap.some(l => l.lane === 4) && snap.some(l => l.lane === 5));
  a.close(); b.close(); t.close();
});

test('a reconnect with the same secret is the same player; the public id is not the secret and cannot be replayed', async () => {
  const a = client();
  const ja = await join(a, 6, 'A', 'secret-abcdef-1');
  assert.notEqual(ja.id, 'secret-abcdef-1');
  a.close();
  await wait(100);
  const a2 = client();
  const j2 = await join(a2, 6, 'A', 'secret-abcdef-1');
  assert.equal(j2.id, ja.id);
  assert.equal(j2.game.players.filter(p => !p.bot).length, 1);
  assert.equal(j2.game.players.find(p => p.id === ja.id).connected, true);
  const thief = client();
  const jt = await join(thief, 6, 'T', ja.id.replace(/[^A-Za-z0-9-]/g, '').padEnd(6, 'x'));
  assert.notEqual(jt.id, ja.id);
  a2.close(); thief.close();
});

test('the teacher key: five wrong tries and the socket is dropped', async () => {
  const t = client();
  for (let i = 0; i < 5; i++) assert.equal((await ack(t, EV.HOST_HELLO, 'wrong')).ok, false);
  await until(() => !t.connected);
});

test('the teacher page is served', async () => {
  const r = await fetch(`${url}/host/`);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /גביע ניוטון/);
});

test('a headset that comes back while its old socket is still open takes its own place (the ghost is retired)', async () => {
  const a = client();
  const j1 = await join(a, 4, 'A', 'secret-ghost-77');
  const gone = new Promise(r => a.once('disconnect', r));
  const a2 = client();
  const j2 = await join(a2, 4, 'A', 'secret-ghost-77');
  await gone;
  assert.equal(j2.id, j1.id);
  assert.equal(j2.game.players.filter(p => !p.bot && p.id === j1.id).length, 1);
  a2.close();
});
