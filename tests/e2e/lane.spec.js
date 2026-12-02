// Browser tests (desktop mode, software WebGL). Run in SMALL GROUPS:  npx playwright test -g "boots"
import { test, expect } from '@playwright/test';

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
  const errors = await boot(page, '&solo');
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
