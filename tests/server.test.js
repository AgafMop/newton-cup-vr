import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { startServer } from '../server/index.js';
import { EV } from '../src/net/protocol.js';

const srv = await startServer({ port: 0 });
const url = `http://localhost:${srv.port}`;
const open = [];
after(async () => { open.forEach(s => s.close()); await srv.close(); });

const client = () => { const s = connect(url, { transports: ['websocket'], forceNew: true }); open.push(s); return s; };
const ack = (s, ev, data) => new Promise(r => s.emit(ev, data, r));
const once = (s, ev) => new Promise(r => s.once(ev, r));
const quiet = (s, ev, ms = 300) => new Promise(r => { let got = false; s.on(ev, () => { got = true; }); setTimeout(() => r(!got), ms); });
const frame = n => new Array(77).fill(n);
const join = (s, lane, name) => ack(s, EV.JOIN, { lane, name, color: '#3366ff' });

test('health endpoint', async () => {
  const r = await fetch(`${url}/health`);
  assert.equal(await r.text(), 'ok');
});

test('a throw is relayed to its lane only, in order', async () => {
  const a = client(), b = client(), c = client();
  const ja = await join(a, 1, 'A'); await join(b, 1, 'B'); await join(c, 2, 'C');
  assert.equal(ja.ok, true); assert.ok(ja.id);
  const cQuiet = quiet(c, EV.T_FRAME, 500);
  const got = [];
  b.on(EV.T_FRAME, f => got.push(f.t));
  const start = once(b, EV.T_START);
  assert.deepEqual(await ack(a, EV.T_START, { throwId: 't1', ball: 'heavy-small' }), { ok: true });
  assert.equal((await start).throwId, 't1');
  for (const t of [0, 33, 66]) a.emit(EV.T_FRAME, { throwId: 't1', t, s: frame(t) });
  const end = once(b, EV.T_END);
  a.emit(EV.T_END, { throwId: 't1', s: frame(9), pinsDown: [1, 2], gates: { release: 6, atPins: 5 } });
  const e = await end;
  assert.deepEqual(e.pinsDown, [1, 2]);
  assert.deepEqual(got, [0, 33, 66]);
  assert.equal(await cQuiet, true, 'lane 2 heard nothing');
  [a, b, c].forEach(s => s.close());
});

test('a second thrower is refused while a throw is running', async () => {
  const a = client(), b = client();
  await join(a, 3, 'A'); await join(b, 3, 'B');
  assert.equal((await ack(a, EV.T_START, { throwId: 'x1', ball: 'light-small' })).ok, true);
  assert.equal((await ack(b, EV.T_START, { throwId: 'x2', ball: 'light-small' })).ok, false);
  a.close(); b.close();
});

test('the thrower disconnecting cancels the throw and frees the lane', async () => {
  const a = client(), b = client();
  await join(a, 4, 'A'); await join(b, 4, 'B');
  await ack(a, EV.T_START, { throwId: 'd1', ball: 'heavy-big' });
  const cancel = once(b, EV.T_CANCEL);
  a.close();
  assert.equal((await cancel).throwId, 'd1');
  assert.equal((await ack(b, EV.T_START, { throwId: 'd2', ball: 'heavy-big' })).ok, true);
  b.close();
});

test('a malformed frame is not relayed', async () => {
  const a = client(), b = client();
  await join(a, 5, 'A'); await join(b, 5, 'B');
  await ack(a, EV.T_START, { throwId: 'm1', ball: 'light-big' });
  const silent = quiet(b, EV.T_FRAME, 400);
  a.emit(EV.T_FRAME, { throwId: 'm1', t: 0, s: new Array(76).fill(0) });
  a.emit(EV.T_FRAME, null);
  assert.equal(await silent, true);
  a.close(); b.close();
});

test('poses go to the other players in the lane', async () => {
  const a = client(), b = client();
  const ja = await join(a, 6, 'A'); await join(b, 6, 'B');
  const p = once(b, EV.PEER_POSE);
  a.emit(EV.POSE, new Array(21).fill(0.25));
  const got = await p;
  assert.equal(got.id, ja.id);
  assert.equal(got.pose.length, 21);
  a.close(); b.close();
});

test('joining lane 9 is refused', async () => {
  const a = client();
  assert.equal((await join(a, 9, 'A')).ok, false);
  a.close();
});
