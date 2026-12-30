// Browser tests (desktop mode, software WebGL). Run in SMALL GROUPS:  npx playwright test -g "boots"
import { test, expect } from '@playwright/test';
// the class dashboard's script lives on another site: tests never depend on it
test.beforeEach(({ page }) => page.route('**/connect/lab-connect.js', r => r.fulfill({ contentType: 'text/javascript', body: '' })));

const SHOTS = 'test-results/shots';

async function boot(page, query = '') {
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/?test' + query);
  await expect(page.locator('#enter')).toBeEnabled({ timeout: 120_000 });
  await page.click('#enter');
  await page.waitForFunction(() => window.__ctx?.ready === true, null, { timeout: 120_000 });
  return errors;
}

test('boots: the lane and the hall render inside the budget', async ({ page }) => {
  const errors = await boot(page, '&solo');
  await page.waitForFunction(() => window.__budget?.lane, null, { timeout: 30_000 });
  const b = await page.evaluate(() => window.__budget.lane);
  expect(b.calls).toBeLessThanOrEqual(150);
  expect(b.tris).toBeLessThanOrEqual(400_000);
  await page.screenshot({ path: `${SHOTS}/lane.png` });
  const text = await page.evaluate(() => window.__ctx.ui.textAudit);
  expect(text).toEqual([]);
  expect(errors).toEqual([]);
});

test('solo throw: a heavy ball down the middle knocks pins and the radar shows the speed', async ({ page }) => {
  const errors = await boot(page, '&solo');
  const r = await page.evaluate(() => window.__ctx.throwPower(0.8, 'heavy-small', 0));
  expect(r.kind).toBe('throw');
  expect(r.pinsDown.length).toBeGreaterThanOrEqual(6);
  const radar = await page.evaluate(() => window.__ctx.radar.text);
  const kmh = Math.round(r.gates.release * 3.6);
  expect(radar).toContain(String(kmh));
  await page.screenshot({ path: `${SHOTS}/after-throw.png` });
  expect(errors).toEqual([]);
});

test('drop is not a throw: a backward let-go rolls the ball home', async ({ page }) => {
  const errors = await boot(page, '&solo&free');
  const r = await page.evaluate(() => window.__ctx.releaseHeld('light-small', { x: 0, y: 0, z: 1 }));
  expect(r.kind).toBe('drop');
  expect(await page.evaluate(() => window.__ctx.sim.launched)).toBe(false);
  await page.waitForFunction(() => window.__ctx.rackHome('light-small'), null, { timeout: 4000 });
  expect(errors).toEqual([]);
});

// art review: the PC tier (bloom, grade) as a desktop visitor sees it. Look at these images.
test('look: the hall on the PC tier, the rack, and a throw in flight', async ({ page }) => {
  page.on('pageerror', e => { throw e; });
  await page.goto('/?look&solo&pcstay');
  await expect(page.locator('#enter')).toBeEnabled({ timeout: 120_000 });
  await page.click('#enter');
  await page.waitForFunction(() => window.__ctx?.ready === true);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${SHOTS}/look-hall.png` });
  await page.evaluate(() => { const s = window.__ctx.standing.desk; s.yaw = -0.55; s.pitch = -0.55; window.__ctx.engine.camera.rotation.set(s.pitch, s.yaw, 0, 'YXZ'); });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/look-rack.png` });
  await page.evaluate(() => { const s = window.__ctx.standing.desk; s.yaw = 0; s.pitch = -0.12; window.__ctx.engine.camera.rotation.set(s.pitch, s.yaw, 0, 'YXZ'); window.__ctx.engine.camera.fov = 30; window.__ctx.engine.camera.updateProjectionMatrix(); });
  const p = page.evaluate(() => window.__ctx.throwPower(0.85, 'heavy-big', 0));
  await page.waitForFunction(() => window.__ctx.laneSim.state()[2] < -17.6, null, { timeout: 120_000 });
  await page.screenshot({ path: `${SHOTS}/look-impact.png` });
  await p;
});

// ---- two players on one lane (the lane server on :3998 is started by playwright.config.js) ----
async function player(browser, query) {
  const context = await browser.newContext(); await context.route('**/connect/lab-connect.js', r => r.fulfill({ contentType: 'text/javascript', body: '' }));
  const page = await context.newPage();
  const errors = await boot(page, query);
  await page.waitForFunction(() => window.__ctx.netMode !== undefined);
  return { page, context, errors };
}
const laneQ = () => `&lane=${2 + Math.floor(Math.random() * 7)}`;     // a fresh lane per test run

test('sync: a throw on one headset is seen, pin for pin, on the other', async ({ browser }) => {
  test.setTimeout(420_000);   // two software-GL pages at once are slow
  const q = `${laneQ()}&free`;      // no self-playing game: its own throws made ours "busy" on a fast machine
  const A = await player(browser, `${q}&name=A`), B = await player(browser, `${q}&name=B`);
  expect(await A.page.evaluate(() => window.__ctx.netMode)).toBe('online');
  const r = await A.page.evaluate(() => window.__ctx.throwPower(0.8, 'heavy-small', 0));
  expect(r.kind).toBe('throw');
  await B.page.waitForFunction(() => window.__ctx.remoteLast, null, { timeout: 60_000 });
  const got = await B.page.evaluate(() => ({ last: window.__ctx.remoteLast, applied: window.__ctx.remoteApplied }));
  expect(got.last.pinsDown).toEqual(r.pinsDown);
  const final = await A.page.evaluate(() => window.__ctx.lastFinal);
  got.applied.forEach((p, k) => {
    const i = 7 + k * 7;
    expect(Math.hypot(p[0] - final[i], p[1] - final[i + 1], p[2] - final[i + 2])).toBeLessThan(0.01);
  });
  await B.page.screenshot({ path: `${SHOTS}/sync-B.png` });
  expect([...A.errors, ...B.errors]).toEqual([]);
  await A.context.close(); await B.context.close();
});

test('avatar: the other player is drawn from their head pose, on the waiting spot', async ({ browser }) => {
  const q = laneQ();
  const A = await player(browser, `${q}&name=A`), B = await player(browser, `${q}&name=B`);
  const aId = await A.page.evaluate(() => window.__ctx.net.id);
  const aHead = await A.page.evaluate(() => window.__ctx.engine.headPosition().toArray());
  await B.page.waitForFunction(id => { const h = window.__ctx.avatars.headOf(id); return h && h.length() > 0.5; }, aId, { timeout: 30_000 });
  await B.page.waitForTimeout(800);
  const { seen, off } = await B.page.evaluate(id => ({ seen: window.__ctx.avatars.headOf(id).toArray(), off: window.__ctx.avatars.offsetOf(id).toArray() }), aId);
  // A's head, moved to the waiting spot (everyone stands on the same spot in their own world)
  expect(off[0]).toBeLessThan(-0.5);
  expect(Math.hypot(seen[0] - (aHead[0] + off[0]), seen[1] - (aHead[1] + off[1]), seen[2] - (aHead[2] + off[2]))).toBeLessThan(0.1);
  expect([...A.errors, ...B.errors]).toEqual([]);
  await A.context.close(); await B.context.close();
});

test('offline: no server → solo within 5 s, and throwing still works', async ({ page }) => {
  const errors = await boot(page, '&server=http://localhost:1');
  expect(await page.evaluate(() => window.__ctx.netMode)).toBe('solo');
  expect(await page.evaluate(() => window.__ctx.netMs)).toBeLessThan(5000);
  const r = await page.evaluate(() => window.__ctx.throwPower(0.8, 'heavy-small', 0));
  expect(r.pinsDown.length).toBeGreaterThanOrEqual(6);
  expect(errors.filter(e => !/ERR_CONNECTION_REFUSED|WebSocket/.test(e))).toEqual([]);
});

// the whole game, solo with two bots, playing itself (?auto boards answer, my turns throw). Screenshots per stage.
test('full game: solo self-play from the lobby to the summary', async ({ page }) => {
  test.setTimeout(30 * 60_000);
  const errors = await boot(page, '&solo&seed=7');
  const seen = new Set();
  const t0 = Date.now();
  for (;;) {
    const st = await page.evaluate(() => ({ stage: window.__ctx.gameState?.stage, done: !!window.__gameDone, eyes: window.__ctx.gameState?.eyes }));
    if (st.stage && !seen.has(st.stage)) {
      seen.add(st.stage);
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${SHOTS}/stage-${seen.size}-${st.stage}.png` });
    }
    if (st.stage === 'lobby') await page.evaluate(() => window.__ctx.session.act({ type: 'ready' }));
    if (st.done) break;
    if (Date.now() - t0 > 28 * 60_000) throw new Error(`stuck in ${st.stage}`);
    await page.waitForTimeout(1500);
  }
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${SHOTS}/stage-end.png` });
  expect([...seen]).toEqual(['lobby', 'warmup', 'lab1', 'lab2', 'lab3', 'tournament', 'duel', 'summary']);
  const me = await page.evaluate(() => window.__ctx.session.mine);
  expect(me.score).toBeGreaterThan(100);
  const text = await page.evaluate(() => window.__ctx.ui.textAudit.map(v => `${v.name}: «${v.text}» ${v.overflow ? 'overflow' : ''}${v.small ? ` small ${v.px}<${v.need}` : ''}`));
  expect(text).toEqual([]);
  expect(errors).toEqual([]);
});

test('teacher: the teacher screen moves a lane to the next stage and shows "eyes on me" in the headset', async ({ browser }) => {
  test.setTimeout(300_000);
  // Use a dedicated lane and no autoplay: otherwise the student presses Ready
  // while the teacher page loads, and Next skips straight past warm-up.
  const context = await browser.newContext(); await context.route('**/connect/lab-connect.js', r => r.fulfill({ contentType: 'text/javascript', body: '' }));
  const S = { context, page: await context.newPage(), errors: [] };
  S.page.on('pageerror', e => S.errors.push(String(e)));
  S.page.on('console', m => { if (m.type() === 'error') S.errors.push(m.text()); });
  await S.page.goto('/?look&quality=quest&server=http://localhost:3998&lane=1&name=תלמידה');
  await S.page.click('#enter');
  await S.page.waitForFunction(() => window.__ctx.ready && window.__ctx.netMode === 'online');
  await S.page.waitForFunction(() => window.__ctx.gameState?.stage === 'lobby');
  const tctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const T = await tctx.newPage();
  const terr = [];
  T.on('pageerror', e => terr.push(String(e)));
  await T.goto('http://localhost:3998/host/#key=test-teacher-key');
  await expect(T.locator('#controls')).toBeVisible({ timeout: 30_000 });
  await expect(T.locator('.lane').first()).toBeVisible({ timeout: 30_000 });   // other tests' lanes may be listed too
  await T.click('#next');
  await S.page.waitForFunction(() => window.__ctx.gameState?.stage === 'warmup', null, { timeout: 30_000 });
  await T.click('#eyes');
  await S.page.waitForFunction(() => window.__ctx.gameState?.eyes === true, null, { timeout: 30_000 });
  await T.screenshot({ path: `${SHOTS}/teacher.png` });
  await S.page.screenshot({ path: `${SHOTS}/teacher-eyes-student.png` });
  await T.click('#eyes');
  expect(terr).toEqual([]);
  expect(S.errors).toEqual([]);
  await tctx.close(); await S.context.close();
});
