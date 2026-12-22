// Art review shots on the real GPU: SHOT_TAG=name npx playwright test -c playwright.gpu.config.js
import { test } from '@playwright/test';
const TAG = process.env.SHOT_TAG || 'now', OUT = '.superpowers/look-gpu';
const VIEWS = {   // [x, y, z, yaw, pitch, fov]
  start: [0, 1.6, 1.0, 0, -0.08, 70], rack: [0, 1.6, 1.0, -0.55, -0.55, 70], pins: [0, 0.75, -14.6, 0, -0.1, 50],
  lounge: [0, 1.7, -1.5, Math.PI, -0.1, 75], corner: [-5.4, 2.6, 6.6, -0.55, -0.16, 75], side: [-4.8, 1.5, 1.5, -1.0, -0.12, 70],
};
for (const tier of ['pc', 'quest']) test(`look ${tier}`, async ({ page }) => {
  const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await page.goto(`/?look&solo&free&pcstay${tier === 'quest' ? '&quality=quest' : ''}`);
  await page.waitForFunction(() => !document.getElementById('enter').disabled, null, { timeout: 120_000 });
  await page.click('#enter'); await page.waitForFunction(() => window.__ctx?.ready); await page.waitForTimeout(6000);
  for (const [n, v] of Object.entries(VIEWS)) {
    if (tier === 'quest' && !['start', 'pins', 'lounge'].includes(n)) continue;
    await page.evaluate(v => {
      const { engine } = window.__ctx, c = engine.camera;
      window.__v = v; window.__off?.();
      window.__off = engine.onFrame(() => { engine.rig.position.set(0, 0, 0); engine.rig.rotation.set(0, 0, 0); c.position.set(v[0], v[1], v[2]); c.rotation.set(v[4], v[3], 0, 'YXZ'); c.fov = v[5]; c.updateProjectionMatrix(); });
    }, v);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/${TAG}-${tier}-${n}.png` });
  }
  console.log(tier, 'budget', JSON.stringify(await page.evaluate(() => { const { renderer, scene, camera } = window.__ctx.engine; renderer.info.autoReset = false; renderer.info.reset(); renderer.render(scene, camera); const r = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, tex: renderer.info.memory.textures }; renderer.info.autoReset = true; return r; })), 'errors', errs);
});
