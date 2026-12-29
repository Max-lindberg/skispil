// Billeder af alle menuer: node tests/menu.mjs ud.png
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { open } from './web.mjs';
const out = process.argv[2],
  only = process.argv[3]?.split(','),
  dir = process.env.TMPDIR + '/ski/menu';
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const { page, log, close } = await open({ w: 1440, h: 900 });
await page.evaluate(() => {
  window.manual = true;
  window.testing = true;
  for (let i = 0; i < 90; i++) window.step(1 / 60);
});
const L = [],
  shot = async (n) => {
    if (only && !only.includes(n)) return;
    await page.evaluate(() => {
      for (let i = 0; i < 25; i++) window.step(1 / 60);
    });
    await page.waitForTimeout(350);
    const f = `${dir}/${n}.png`;
    await page.screenshot({ path: f });
    L.push(f);
  };
for (const t of ['kør', 'tøj', 'krop', 'ski', 'grabs', 'fysik', 'bane', 'styring', 'lyd']) {
  await page.evaluate((t) => (window.ui.menu ? window.ui.show(t) : window.ui.open(t)), t);
  await shot(t);
}
await page.evaluate(() => {
  window.ui.show('bane');
  window.ui.edit();
  const e = window.ui.editor;
  e.sel = e.m.objects[1];
  e.cam.s = 90;
  e.panel();
  e.draw();
});
await shot('editor');
await page.evaluate(() => {
  window.ui.editor.close();
  window.ui.close();
  for (let i = 0; i < 260; i++) window.step(1 / 60);
  window.rui.open();
  const r = window.replay;
  r.seek(r.in + 1.5);
  window.rui.mode('free');
  r.fly(0.4, { x: 1, y: 0.4, z: 0 });
  window.step(1 / 60);
  window.rui.key();
  r.seek(r.in + 3.5);
  r.fly(0.5, { x: -1, y: 0.2, z: 1.5 });
  window.step(1 / 60);
  window.rui.key();
  r.playing = false;
  window.rui.sync();
});
await shot('replay');
execFileSync(
  'magick',
  L.length === 1 ? [L[0], out] : ['montage', ...L, '-tile', '3x', '-geometry', '960x600+4+4', out],
);
console.log([...new Set(log)].slice(0, 8).join('\n') || 'ingen fejl');
await close();
