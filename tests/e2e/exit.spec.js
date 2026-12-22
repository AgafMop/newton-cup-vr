// The way out: always reachable, asks once, ends the VR session, and lands on the start screen with the link to the site.
// Headset part: Meta's WebXR emulator (IWER), two controllers, a real ray and a real trigger.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SITE = 'https://stemvrlabs.vercel.app/';
const SHOTS = '.superpowers/exit';
const Q = '/?test&solo';
test.use({ launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] } });

const atStart = async page => {
  await page.waitForFunction(() => window.__ctx && !window.__ctx.started && !document.getElementById('boot').hidden, null, { timeout: 60_000 });
  await expect(page.locator('#toSite')).toBeVisible();
  await expect(page.locator('#toSite')).toHaveAttribute('href', SITE);
  await expect(page.locator('#enter')).toBeEnabled({ timeout: 60_000 });
};

test('exit: desktop', async ({ page }) => {
  await page.goto(Q);
  await atStart(page);
  await page.screenshot({ path: `${SHOTS}/start.png` });
  await expect(page.locator('#exitLab')).toBeHidden();
  await page.click('#enter');
  await page.waitForFunction(() => window.__ctx.started);
  await page.click('#exitLab');
  await expect(page.locator('#exitAsk')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/desktop-ask.png` });
  await page.click('#exitAsk .stay');
  await expect(page.locator('#exitAsk')).toBeHidden();
  expect(await page.evaluate(() => window.__ctx.started)).toBe(true);
  await page.click('#exitLab');
  await Promise.all([page.waitForEvent('load'), page.click('#exitAsk .go')]);
  await atStart(page);
});

for (const hands of [2, 1]) test(`exit: headset, ${hands} controller(s), input switched off by the game`, async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  const IWER = fs.readFileSync(path.resolve('node_modules/iwer/build/iwer.min.js'), 'utf8');
  await page.addInitScript({ content: `${IWER}
    window.__xrd = new IWER.XRDevice(IWER.metaQuest3); window.__xrd.installRuntime({ forceInstall: true });
    window.__xrd.stereoEnabled = false; window.__xrd.position.set(0, 1.4, 0);
    window.__xrd.controllers.left.position.set(-0.16, 1.12, -0.36); window.__xrd.controllers.right.position.set(0.3, 1.0, -0.2);
    ${hands === 1 ? 'window.__xrd.controllers.left.connected = false;' : ''}` });
  await page.goto(Q);
  await expect(page.locator('#enterVR')).toBeVisible({ timeout: 60_000 });
  await page.click('#enterVR');
  await page.waitForFunction(() => window.__ctx.engine.isXR() && window.__ctx.started && window.__ctx.exit.tag.mesh.visible, null, { timeout: 60_000 });
  await page.waitForTimeout(2500);
  await page.evaluate(() => window.__ctx.input.setEnabled(false));
  // aim the right controller at an object's centre from 35 cm in front of its face
  const aim = which => page.evaluate(async which => {
    const c = window.__ctx, T = c.engine.THREE, rig = c.engine.rig;
    const o = which === 'tag' ? c.exit.tag.mesh : c.exit.box.getObjectByName(which);
    o.updateWorldMatrix(true, false); rig.updateWorldMatrix(true, false);
    const at = o.getWorldPosition(new T.Vector3()), n = new T.Vector3(0, 0, 1).applyQuaternion(o.getWorldQuaternion(new T.Quaternion()));
    const from = at.clone().addScaledVector(n, 0.35);
    const m = new T.Matrix4().lookAt(from, at, new T.Vector3(0.01, 1, 0.02));
    const local = rig.matrixWorld.clone().invert().multiply(m.setPosition(from));
    const p = new T.Vector3(), q = new T.Quaternion(); local.decompose(p, q, new T.Vector3());
    const r = window.__xrd.controllers.right; r.position.set(p.x, p.y, p.z); r.quaternion.set(q.x, q.y, q.z, q.w);
    await new Promise(res => setTimeout(res, 500));
    return c.input.pointers.map(k => k.hover?.name ?? null);
  }, which);
  const trigger = async () => {
    await page.evaluate(() => window.__xrd.controllers.right.updateButtonValue('trigger', 1)); await page.waitForTimeout(200);
    await page.evaluate(() => window.__xrd.controllers.right.updateButtonValue('trigger', 0)).catch(() => {});
  };
  const isUp = () => page.evaluate(() => window.__ctx.exit.box.visible);
  // look down at the tag, as a student would
  await page.evaluate(() => { const a = -0.45; window.__xrd.quaternion.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2)); });
  await page.waitForTimeout(400);
  expect(await aim('tag')).toContain('exit:יציאה');
  await page.evaluate(() => window.__xrd.quaternion.set(0, 0, 0, 1)); await page.waitForTimeout(100);
  await page.screenshot({ path: `${SHOTS}/xr${hands}-tag.png` });
  await trigger();
  expect(await isUp()).toBe(true);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/xr${hands}-ask.png` });
  await aim('exit:להמשיך'); await trigger();
  expect(await isUp()).toBe(false);
  await aim('tag'); await trigger();
  expect(await isUp()).toBe(true);
  const text = await page.evaluate(() => window.__ctx.ui.textAudit.filter(v => v.name.startsWith('exit')));
  expect(text).toEqual([]);
  await aim('exit:יציאה');
  await Promise.all([page.waitForEvent('load'), trigger()]);
  await atStart(page);
  expect(await page.evaluate(() => window.__ctx.engine.isXR())).toBe(false);
  expect(errors).toEqual([]);
});
