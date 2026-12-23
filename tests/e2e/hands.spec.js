import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const runtime = fs.readFileSync('node_modules/iwer/build/iwer.min.js', 'utf8');

async function boot(page, height, free = false) {
  await page.addInitScript({ content: `${runtime}
    const device = window.__xrd = new IWER.XRDevice(IWER.metaQuest3);
    device.installRuntime({ forceInstall: true });
    device.primaryInputMode = 'hand';
    device.stereoEnabled = false;
    device.position.set(0, ${height}, 0);
    device.hands.left.position.set(-0.2, ${height - 0.3}, -0.4);
    device.hands.right.position.set(0.2, ${height - 0.3}, -0.4);` });
  await page.goto('/?solo&look&quality=quest' + (free ? '&free' : ''));
  await page.waitForSelector('#enterVR');
  await page.screenshot({ path: '.superpowers/hands-start.png' });
  await page.click('#enterVR');
  await page.waitForFunction(() => window.__ctx?.ready && window.__ctx.input.pointers.every(p => p.hand.mesh.visible), null, { timeout: 15000 });
  await page.waitForTimeout(550);
}
async function aim(page, which, side = 'right') {
  await page.evaluate(({ which, side }) => {
    const c = window.__ctx, T = c.engine.THREE, rig = c.engine.rig;
    const obj = which === 'ready' ? c.engine.scene.getObjectByName('button:מוכנים!')
      : which === 'exit' ? c.exit.tag.mesh : c.lane.balls[which].mesh;
    const hand = window.__xrd.hands[side];
    const at = rig.worldToLocal(obj.getWorldPosition(new T.Vector3()));
    const from = new T.Vector3().copy(hand.position);
    const q = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(from, at, new T.Vector3(0, 1, 0)));
    hand.quaternion.set(q.x, q.y, q.z, q.w);
  }, { which, side });
  await page.waitForTimeout(300);
}
async function pinch(page, value, side = 'right') {
  await page.evaluate(({ side, value }) => window.__xrd.hands[side].updatePinchValue(value), { side, value });
  await page.waitForTimeout(250);
}
test('hands: seated pinch selects the ready button and pushes a ball', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await boot(page, 1.14);
  await aim(page, 'ready');
  const eyeHeight = await page.evaluate(() => window.__ctx.engine.headPosition().y);
  expect(eyeHeight).toBeCloseTo(1.46, 1);
  await page.screenshot({ path: '.superpowers/hands-lobby.png' });
  await pinch(page, 1);
  await pinch(page, 0);
  await expect.poll(() => page.evaluate(() => window.__ctx.gameState.stage)).toBe('warmup');
  await page.evaluate(() => {
    const q = new window.__ctx.engine.THREE.Quaternion().setFromEuler(new window.__ctx.engine.THREE.Euler(-0.5, -0.52, 0, 'YXZ'));
    window.__xrd.quaternion.set(q.x, q.y, q.z, q.w);
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: '.superpowers/hands-rack.png' });
  await aim(page, 'light-small');
  await pinch(page, 1);
  expect(await page.evaluate(() => window.__ctx.lane.dots.visible)).toBe(true);
  await page.screenshot({ path: '.superpowers/hands-hold.png' });
  await page.evaluate(async () => {
    const r = window.__xrd.hands.right;
    const t = performance.now();
    while (performance.now() - t < 180) {
      r.position.z = -0.4 - (performance.now() - t) / 850;
      await window.__ctx.engine.nextFrame();
    }
    r.updatePinchValue(0);
  });
  await page.waitForFunction(() => window.__ctx.lastResult, null, { timeout: 18000 });
  expect(await page.evaluate(() => window.__ctx.lastResult)).toMatchObject({ ballId: 'light-small', kind: 'throw' });
  expect(errors).toEqual([]);
});

test('hands: standing left hand can drop, recover and disconnect without throwing', async ({ page }) => {
  await boot(page, 1.78, true);
  expect(await page.evaluate(() => window.__ctx.engine.headPosition().y)).toBeCloseTo(1.68, 1);
  await aim(page, 'heavy-big', 'left');
  await pinch(page, 1, 'left');
  expect(await page.evaluate(() => window.__ctx.lane.dots.visible)).toBe(true);
  await pinch(page, 0, 'left');
  await page.waitForFunction(() => window.__ctx.rackHome('heavy-big'), null, { timeout: 3500 });
  await pinch(page, 1, 'left');
  expect(await page.evaluate(() => window.__ctx.lane.dots.visible)).toBe(true);
  await page.evaluate(() => { window.__xrd.hands.left.connected = false; });
  await page.waitForFunction(() => window.__ctx.rackHome('heavy-big'), null, { timeout: 3500 });
  expect(await page.evaluate(() => window.__ctx.sim.launched)).toBe(false);
});

test('hands: near pickup works off-ray, and the other hand can open the exit question', async ({ page }) => {
  await boot(page, 1.55, true);
  await page.evaluate(() => {
    const c = window.__ctx, d = window.__xrd;
    const at = c.engine.rig.worldToLocal(c.lane.balls['light-small'].home.clone());
    d.hands.right.setPin({ anchor: 'grasp', target: at.toArray() });
    d.hands.right.quaternion.set(0, 1, 0, 0);
  });
  await pinch(page, 1);
  expect(await page.evaluate(() => window.__ctx.input.pointers.find(p => p.handedness === 'right').grabbed?.obj.name)).toBe('ball:light-small');
  await pinch(page, 0);
  await page.evaluate(() => {
    const d = window.__xrd;
    d.hands.right.setPin(null);
    d.hands.right.position.set(0.14, 1.48, -0.24);
    d.hands.left.setPin({ anchor: 'wrist', target: [-0.18, 1.25, -0.4], wristRotation: [0,0,0,1] });
  });
  await page.waitForTimeout(400);
  await aim(page, 'exit');
  await pinch(page, 1);
  expect(await page.evaluate(() => window.__ctx.exit.box.visible)).toBe(true);
  expect(await page.evaluate(() => window.__ctx.sim.launched)).toBe(false);
});
