// Stage the game's own meshes for the launch screen. Run with node tools/strike-cover.mjs.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
const server = spawn(process.execPath, ['node_modules/http-server/bin/http-server', '.', '-a', '127.0.0.1', '-p', '8137', '-c-1', '-s']);
let browser;
try {
  browser = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await new Promise(resolve => setTimeout(resolve, 1400));
  await page.goto('http://127.0.0.1:8137/?look&solo&free&pcstay');
  await page.click('#enter');
  await page.addStyleTag({ content: 'body > :not(canvas) {display:none!important}' });
  await page.evaluate(() => {
    const { engine, lane, radar, pc } = window.__ctx, T = engine.THREE;
    const camera = engine.camera;
    engine.rig.position.set(0,0,0);
    camera.position.set(0.02, 0.205, -4.5);
    camera.rotation.set(-0.034, -0.06, -0.075, 'YXZ');
    camera.fov = 45;
    camera.updateProjectionMatrix();
    radar.mesh.visible = false;
    pc.bloom.strength = 0.26;
    const ball = lane.balls['heavy-big'].mesh;
    ball.position.set(-0.172,0.153,-5.21);
    ball.rotation.set(0.2,-1.32,-0.13,'YXZ');
    const poses = [
      [-0.385,0.11,-5.51,0.43],[-0.26,0.16,-5.72,0.22],[-0.095,0.1,-5.51,-0.51],
      [0.065,0.035,-5.34,-0.84],[-0.47,0,-5.75,0],[-0.12,0,-5.79,0.05],
      [-0.33,0,-5.67,0], [0.18,0,-5.69,0], [0.37,0,-5.85,0], [0.04,0,-5.82,0],
    ];
    lane.pins.forEach(({ mesh, shadow }, i) => {
      const [x,y,z,tilt] = poses[i];
      mesh.position.set(x,y,z);
      mesh.rotation.z = tilt;
      shadow.scale.setScalar(0.26);
    });
    const shade = lane.balls['heavy-big'].shadow.clone();
    shade.scale.set(0.65,1,0.48);
    shade.position.set(-0.17,0.004,-5.21);
    shade.visible = true;
    engine.scene.add(shade, shade.clone());
    engine.scene.traverse(o => { if (o.material?.name === 'M_sign') o.visible = false; });
    for (const [x,y,z,color,k] of [[-0.65,0.55,-5.35,0x72fff5,0.28],[0.18,0.42,-5.6,0xff306c,0.41],[0,0.38,-4.76,0xadbfff,0.10]]) {
      const light = new T.PointLight(color,k,1.4);
      light.position.set(x,y,z); engine.scene.add(light);
    }
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'assets/strike.jpg', quality: 94 });
  await page.setViewportSize({ width: 960, height: 540 });
  await page.waitForTimeout(550);
  await page.screenshot({ path: '.superpowers/strike.png' });
} finally { await browser?.close(); server.kill(); }
