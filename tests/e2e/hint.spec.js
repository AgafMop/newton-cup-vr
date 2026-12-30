// A minute in which the lane waits for this player: Pinbot gives a direction, twice at most. ?idle=N shortens the minute.
import { test, expect } from '@playwright/test';

test('hint: comes after an idle spell in the lobby, and again for the next question', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/?look&solo&idle=3');
  await expect(page.locator('#enter')).toBeEnabled({ timeout: 90_000 });
  await page.click('#enter');
  await page.waitForFunction(() => window.__ctx.hintLog?.includes('ready'), null, { timeout: 60_000 });
  await page.screenshot({ path: '.superpowers/look/hint.png' });
  await page.waitForTimeout(9000);
  expect(await page.evaluate(() => window.__ctx.hintLog.filter(h => h === 'ready').length)).toBe(2);
  await page.evaluate(() => window.__ctx.session.act({ type: 'ready' }));
  await page.waitForFunction(() => window.__ctx.hintLog.some(h => h !== 'ready'), null, { timeout: 60_000 });
  expect(errors).toEqual([]);
});
