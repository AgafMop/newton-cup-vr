// Walking in the hall and choosing the view outside: desktop buttons, and a headset (IWER) with a real ray and trigger.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SHOTS = '.superpowers/visit';
const Q = '/?test&solo&free&view=desert&time=dusk&weather=clear';
test.use({ launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] } });
const watch = page => { const e = []; page.on('pageerror', x => e.push(String(x))); page.on('console', m => m.type() === 'error' && e.push(m.text())); return e; };
const head = page => page.evaluate(() => window.__ctx.engine.headPosition().toArray());
const still = page => page.waitForFunction(() => !window.__ctx.walk.moving && !window.__ctx.viewPanel.busy);
const view = page => page.evaluate(() => window.__ctx.hall.view);

test('visit: desktop, choose a view, walk to a window, a ball brings you back', async ({ page }) => {
  const errors = watch(page);
  await page.goto(Q);
  await expect(page.locator('#enter')).toBeEnabled({ timeout: 60_000 });
  await expect(page.locator('#viewBtn')).toBeHidden();
  await page.click('#enter'); await page.waitForFunction(() => window.__ctx?.ready);
  await page.click('#viewBtn');
  for (const pick of ['view:sea', 'time:night', 'weather:rain']) {
    await page.click(`[data-pick="${pick}"]`); await page.waitForFunction(p => window.__ctx.hall.view[p[0]] === p[1], pick.split(':')); await still(page);
    await expect(page.locator(`[data-pick="${pick}"]`)).toHaveAttribute('aria-pressed', 'true');
  }
  await page.screenshot({ path: `${SHOTS}/desktop-box.png` });
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('newton-cup-view')))).toEqual({ view: 'sea', time: 'night', weather: 'rain' });
  // changing the view again and again must not pile up textures
  const count = () => page.evaluate(() => window.__ctx.engine.renderer.info.memory.textures);
  const cycle = async () => { for (const v of ['city', 'sea']) { await page.evaluate(v => window.__ctx.viewPanel.choose('view', v), v); await still(page); } };
  await cycle(); const before = await count(); await cycle(); await cycle();
  expect(await count()).toBeLessThanOrEqual(before);
  await page.click('[data-walk="right"]'); await page.waitForFunction(() => window.__ctx.walk.away); await still(page);
  expect((await head(page))[0]).toBeCloseTo(5.7, 1);
  await page.screenshot({ path: `${SHOTS}/desktop-window.png` });
  await page.evaluate(() => window.__ctx.throws.pick?.('heavy-small'));
  if (await page.evaluate(() => window.__ctx.walk.away)) await page.keyboard.press('KeyH');
  await page.waitForFunction(() => !window.__ctx.walk.away); await still(page);
  expect(Math.abs((await head(page))[0])).toBeLessThan(0.1);
  const r = await page.evaluate(() => window.__ctx.throwPower(0.8, 'heavy-small', 0));
  expect(r.pinsDown.length).toBeGreaterThanOrEqual(6);
  expect(await page.evaluate(() => window.__ctx.ui.textAudit)).toEqual([]);
  expect(errors).toEqual([]);
});

test('visit: headset, wrist tag opens the panel, the floor and the back button move you', async ({ page }) => {
  const errors = watch(page), IWER = fs.readFileSync(path.resolve('node_modules/iwer/build/iwer.min.js'), 'utf8');
  await page.addInitScript({ content: `${IWER}
    window.__xrd = new IWER.XRDevice(IWER.metaQuest3); window.__xrd.installRuntime({ forceInstall: true });
    window.__xrd.stereoEnabled = false; window.__xrd.position.set(0, 1.4, 0);
    window.__xrd.controllers.left.position.set(-0.16, 1.12, -0.36); window.__xrd.controllers.right.position.set(0.3, 1.0, -0.2);` });
  await page.goto(Q);
  await expect(page.locator('#enterVR')).toBeVisible({ timeout: 60_000 });
  await page.click('#enterVR');
  await page.waitForFunction(() => window.__ctx.engine.isXR() && window.__ctx.started && window.__ctx.exit.tag.mesh.visible, null, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  // point the right controller at a world point or at an object's face
  const aim = arg => page.evaluate(async arg => {
    const c = window.__ctx, T = c.engine.THREE, rig = c.engine.rig; rig.updateWorldMatrix(true, false);
    let at, from;
    if (Array.isArray(arg)) { at = new T.Vector3(...arg); from = c.engine.headPosition(new T.Vector3()); from.y -= 0.3; }
    else {
      let o = arg === 'tag' ? c.viewPanel.tag.mesh : null;
      if (!o) c.engine.scene.traverse(x => { if (!o && x.name === arg) o = x; });
      o.updateWorldMatrix(true, false); at = o.getWorldPosition(new T.Vector3());
      from = at.clone().addScaledVector(new T.Vector3(0, 0, 1).applyQuaternion(o.getWorldQuaternion(new T.Quaternion())), 0.35);
    }
    const local = rig.matrixWorld.clone().invert().multiply(new T.Matrix4().lookAt(from, at, new T.Vector3(0.01, 1, 0.02)).setPosition(from));
    const p = new T.Vector3(), q = new T.Quaternion(); local.decompose(p, q, new T.Vector3());
    const r = window.__xrd.controllers.right; r.position.set(p.x, p.y, p.z); r.quaternion.set(q.x, q.y, q.z, q.w);
    await new Promise(res => setTimeout(res, 300));
    return c.input.pointers.map(k => k.hover?.name ?? null);
  }, arg);
  const trigger = async () => {
    await page.evaluate(() => window.__xrd.controllers.right.updateButtonValue('trigger', 1)); await page.waitForTimeout(150);
    await page.evaluate(() => window.__xrd.controllers.right.updateButtonValue('trigger', 0)); await page.waitForTimeout(150);
  };
  await page.evaluate(() => { const a = -0.45; window.__xrd.quaternion.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2)); }); await page.waitForTimeout(300);
  await aim('tag'); await page.screenshot({ path: `${SHOTS}/xr-tags.png` });
  await page.evaluate(() => window.__xrd.quaternion.set(0, 0, 0, 1)); await page.waitForTimeout(100);
  await trigger();
  expect(await page.evaluate(() => window.__ctx.viewPanel.box.visible)).toBe(true);
  await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/xr-panel.png` });
  // the snow card, with a real ray and trigger
  await aim('view:view:יער מושלג'); await trigger(); await page.waitForFunction(() => window.__ctx.hall.view.view === 'snow'); await still(page);
  expect((await view(page)).view).toBe('snow');
  await aim('button:סגירה'); await trigger();
  expect(await page.evaluate(() => window.__ctx.viewPanel.box.visible)).toBe(false);
  // the floor
  const tall = (await head(page))[1];
  expect(await aim([-3, 0, 3.4])).toContain('walkFloor');
  expect(await page.evaluate(() => window.__ctx.walk.ring.visible)).toBe(true);
  await trigger(); await page.waitForFunction(() => window.__ctx.walk.away); await still(page);
  let h = await head(page); expect(Math.hypot(h[0] + 3, h[2] - 3.4)).toBeLessThan(0.1); expect(Math.abs(h[1] - tall)).toBeLessThan(0.02);
  // a step of 30 degrees keeps the head where it is
  await page.evaluate(() => window.__xrd.controllers.left.updateAxes('thumbstick', 1, 0)); await page.waitForTimeout(250);
  await page.evaluate(() => window.__xrd.controllers.left.updateAxes('thumbstick', 0, 0)); await page.waitForTimeout(150);
  const h2 = await head(page); expect(Math.hypot(h2[0] - h[0], h2[2] - h[2])).toBeLessThan(0.02);
  // a booth is not a floor
  await aim([-3.9, 0, 5.2]); await trigger(); await page.waitForTimeout(500);
  h = await head(page); expect(Math.hypot(h[0] + 3, h[2] - 3.4)).toBeLessThan(0.1);
  await aim('button:חזרה למסלול'); await page.screenshot({ path: `${SHOTS}/xr-back.png` }); await trigger();
  await page.waitForFunction(() => !window.__ctx.walk.away); await still(page);
  h = await head(page); expect(Math.hypot(h[0], h[2] - 1)).toBeLessThan(0.1);
  expect(await page.evaluate(() => window.__ctx.ui.textAudit)).toEqual([]);
  expect(errors).toEqual([]);
});
