// Den byggede grab-editor i Chrome. Kør efter npm run build.
import assert from 'node:assert/strict';
import { open } from './web.mjs';

const { page, log, close } = await open({
  url: new URL('../dist/index.html?kold', import.meta.url).href,
  w: 1440,
  h: 900,
  bane: 'egen',
  ctx: { hasTouch: true },
  init: () => localStorage.setItem('tordenparken-1', JSON.stringify({ v: 7, alene: true })),
});
try {
  page.setDefaultTimeout(15000);
  const step = () => page.evaluate(() => window.step(1 / 60)),
    part = (id) => page.locator(`.mannequin [data-part="${id}"]`),
    position = (id) =>
      page.evaluate((id) => {
        const { camera, S, canvas } = game,
          p = game.com
            .clone()
            .fromArray(S, 7 * id)
            .project(camera),
          r = canvas.getBoundingClientRect();
        return [r.left + ((p.x + 1) * r.width) / 2, r.top + ((1 - p.y) * r.height) / 2];
      }, id),
    picture = async (name) => {
      if (process.argv[2]) await page.screenshot({ path: process.argv[2] + '-' + name + '.png' });
    },
    checkGrip = async () => {
      const gap = await page.evaluate(() => {
        const { i, si, side, G } = game.grebVis,
          r = game.sim.rider;
        return r.hand(i, game.com.clone()).distanceTo(r.skiPoint(si, G.along, side, game.com.clone()));
      });
      assert.ok(gap < 0.0001, `grip gap ${gap}`);
    };
  await page.evaluate(() => {
    window.testing = window.manual = true;
    ui.show('grabs');
    for (let i = 0; i < 6; i++) window.step(1 / 60);
  });
  await page.waitForSelector('.load', { state: 'detached' });
  await picture('ski');
  await checkGrip();
  assert.equal(await page.locator('.mannequin button').count(), 14);
  for (let i = 0; i < 14; i++) {
    await part(i).click();
    assert.equal(await part(i).getAttribute('aria-pressed'), 'true');
    assert.ok(await page.locator('.pose-fields input').count());
  }
  await page.locator('.pose-fields input').first().press('End');
  await step();
  await checkGrip();
  await picture('ankle');
  await page.getByText('Reset this part', { exact: true }).click();
  await step();
  const head = await position(3),
    before = await page.evaluate(() => game.orbit.yaw);
  await page.touchscreen.tap(...head);
  assert.equal(await part(3).getAttribute('aria-pressed'), 'true');
  await page.mouse.move(...head);
  await page.mouse.down();
  await page.mouse.move(head[0] + 32, head[1] - 24, { steps: 6 });
  await page.mouse.up();
  await step();
  await checkGrip();
  await picture('drag');
  const after = await position(3);
  assert.ok(Math.hypot(after[0] - head[0], after[1] - head[1]) > 4, 'head moves');
  assert.equal(await page.evaluate(() => game.orbit.yaw), before, 'body drag leaves camera still');
  assert.ok(await page.evaluate(() => Object.values(game.grebVis.G.krop.head).some((v) => v)));
  await page.mouse.move(1340, 100);
  await page.mouse.down();
  await page.mouse.move(1260, 140, { steps: 3 });
  await page.mouse.up();
  assert.notEqual(await page.evaluate(() => game.orbit.yaw), before, 'empty space rotates');
  await page.getByText('Reset body', { exact: true }).click();
  assert.equal(await page.evaluate(() => game.grebVis.G.krop), undefined);
  await page.getByRole('button', { name: 'Snowboard', exact: true }).click();
  await page.locator('.grab-picker').click();
  await page.locator('.grab-options .pick').filter({ hasText: 'Method' }).click();
  await part(10).click();
  await page.locator('.pose-fields input').first().press('End');
  await step();
  await checkGrip();
  await picture('board');
  await page.getByRole('button', { name: 'Back hand' }).click();
  await step();
  await checkGrip();
  await page.evaluate(() => ui.close());
  assert.equal(await page.locator('.pose-marker').count(), 0);
  assert.equal(await page.evaluate(() => game.grebVis), null);
  assert.deepEqual(
    log.filter((l) => !l.startsWith('warning')),
    [],
  );
  console.log('14 parts, tap, drag, orbit, reset, grip and gear changes passed');
} finally {
  console.log(log.slice(0, 4));
  await close();
}
