// Cover and link-preview pictures from the real scene (PC tier, real GPU): assets/cover.jpg, assets/og.jpg.
// Usage: node tools/cover-shots.mjs [extra-shots-dir]     needs ffmpeg
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { chromium } from '@playwright/test';
const PORT = 8123, tmp = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'nc-'));
const srv = spawn(process.execPath, ['node_modules/http-server/bin/http-server', '.', '-p', PORT, '-c-1', '-s']);
await new Promise(r => setTimeout(r, 1500));
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', e => console.log('ERR', String(e)));
  await page.goto(`http://localhost:${PORT}/?look&solo&free&pcstay`);
  await page.waitForFunction(() => window.__ctx?.throws && !document.getElementById('enter').disabled, null, { timeout: 60_000 });
  await page.click('#enter'); await page.waitForTimeout(3000);
  await page.addStyleTag({ content: 'body > :not(canvas) { display:none !important; }' });
  await page.evaluate(() => {
    const { engine, ui, avatars } = window.__ctx;
    avatars.setPeers([{ id: 'a', name: 'נוגה', color: '#2fa79a' }, { id: 'b', name: 'טיל', color: '#e07a3a' }], 'me');
    const q = [0, 0, 0, 1], f = (x, z) => [x, 1.62, z, 0, 0.12, 0, 0.993, x - 0.24, 1.0, z - 0.25, ...q, x + 0.24, 1.08, z - 0.3, ...q];
    avatars.offsetOf('a').set(0, 0, 0); avatars.offsetOf('b').set(0, 0, 0);
    avatars.set('a', f(-1.15, 0.9)); avatars.set('b', f(-1.95, 1.5));
    engine.scene.traverse(o => { if (o.material?.map?.isCanvasTexture && o.geometry?.type === 'PlaneGeometry' && !o.isInstancedMesh && o.material.toneMapped === false) o.visible = false; });
  });
  const shoot = async (name, v, w = 1920, h = 1080) => {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(v => { const { engine } = window.__ctx, c = engine.camera; window.__off?.();
      window.__off = engine.onFrame(() => { engine.rig.position.set(0, 0, 0); engine.rig.rotation.set(0, 0, 0); c.position.set(v[0], v[1], v[2]); c.rotation.set(v[4], v[3], 0, 'YXZ'); c.fov = v[5]; c.updateProjectionMatrix(); }); }, v);
    await page.waitForTimeout(700); await page.screenshot({ path: path.join(tmp, name + '.png') });
  };
  await shoot('cover', [1.75, 1.3, 2.0, 0.2, -0.07, 58]);
  await shoot('og', [1.3, 1.35, 2.1, 0.12, -0.06, 60], 1200, 630);
  await shoot('avatars', [-0.6, 1.5, -1.3, 2.75, -0.12, 50]);
  for (const n of ['cover', 'og']) execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(tmp, n + '.png'), '-q:v', '4', `assets/${n}.jpg`]);
  console.log('ok', tmp);
} finally { await browser.close(); srv.kill(); }
