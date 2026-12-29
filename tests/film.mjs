// Filmlooks og spillerens egen shader i det rigtige spil: oversættes de, ændrer de billedet, vises fejl med det rigtige linjenummer, og huskes det hele?
// node tests/film.mjs [--bygget]
import { mkdirSync } from 'node:fs';
import { open } from './web.mjs';
const dir = (process.env.TMPDIR ?? '/tmp') + '/ski/film';
mkdirSync(dir, { recursive: true });
const { page, log, close } = await open({
  w: 1440,
  h: 860,
  url: process.argv.includes('--bygget') ? new URL('../dist/index.html', import.meta.url).href : undefined,
});
let bad = 0;
const say = (n, ok, t) => {
  if (!ok) bad++;
  console.log(`${ok ? 'OK  ' : 'FEJL'} ${n.padEnd(30)} ${t}`);
};
await page.mouse.click(1300, 800);
await page.evaluate(() => {
  window.testing = true;
  window.store.data.coach = 9;
  window.ui.menu && window.ui.close();
  window.game.respawn(window.game.map.spawns[1]);
});
await page.waitForTimeout(900);
await page.evaluate(() => window.ui.open('lyd'));
await page.waitForTimeout(300);
// gennemsnitlig farve af det tegnede billede, uden menuen
const maal = () =>
  page.evaluate(() => {
    const g = window.game,
      c = document.createElement('canvas');
    c.width = 96;
    c.height = 54;
    const x = c.getContext('2d');
    g.frame(1 / 60);
    x.drawImage(g.canvas, 0, 0, 96, 54);
    const d = x.getImageData(0, 0, 96, 54).data;
    let r = 0,
      gr = 0,
      b = 0,
      q = 0;
    for (let i = 0; i < d.length; i += 4) {
      r += d[i];
      gr += d[i + 1];
      b += d[i + 2];
      q += Math.abs(d[i] - d[i + 1]) + Math.abs(d[i + 1] - d[i + 2]);
    }
    const n = d.length / 4;
    return [r / n, gr / n, b / n, q / n].map((v) => +v.toFixed(1));
  });
const knap = (t) =>
    page.evaluate((t) => {
      const b = [...document.querySelectorAll('.menu button')].find((e) => e.textContent.trim() === t);
      if (!b) throw new Error('mangler knappen ' + t);
      b.click();
    }, t),
  set = [];
for (const n of ['Clean', 'Film', 'Ice', 'VHS', 'Black and white']) {
  await knap(n);
  await page.waitForTimeout(150);
  const m = await maal();
  const ens = set.some((s) => s.every((v, i) => Math.abs(v - m[i]) < 0.35));
  set.push(m);
  say(
    `look ${n}`,
    m[0] > 15 && !ens && (n !== 'Sort-hvid' || m[3] < 6),
    `snitfarve ${m.slice(0, 3).join('/')}, farvespænd ${m[3]}`,
  );
}
await knap('Custom shader');
await page.waitForTimeout(250);
const felt = page.locator('textarea.kode');
say(
  'editoren åbner',
  (await felt.count()) === 1 && (await felt.inputValue()).includes('vec3 look('),
  await page.locator('.shud').textContent(),
);
for (const n of ['Neon in the air', 'Pencil', 'Thermal camera', 'Pixels']) {
  await knap(n);
  await page.waitForTimeout(250);
  const s = await page.locator('.shud').textContent(),
    m = await maal();
  say(
    `eksempel ${n}`,
    s === 'The shader is running.' && m[0] + m[1] + m[2] > 20,
    `${s} snitfarve ${m.slice(0, 3).join('/')}`,
  );
  await page.screenshot({ path: `${dir}/${n.split(' ')[0].toLowerCase()}.png` });
}
const virker = await page.evaluate(() => window.game.egen);
await felt.fill(
  'vec3 look(vec3 c, vec2 uv, float t, float fart, float luft) {\n  c.r = 0.5;\n  return c + mangler;\n}',
);
await page.waitForTimeout(450);
const fejl = await page.locator('.shud').textContent(),
  efter = await maal();
say(
  'fejl vises med linjenummer',
  /Line 3:/.test(fejl) && /mangler/.test(fejl),
  fejl.replace(/\n/g, ' / ').slice(0, 90),
);
say(
  'spillet beholder den gamle',
  (await page.evaluate(() => window.game.egen)) === virker && efter[0] + efter[1] + efter[2] > 20,
  `snitfarve ${efter.slice(0, 3).join('/')}`,
);
await page.screenshot({ path: `${dir}/fejl.png` });
await felt.fill('vec3 look(vec3 c, vec2 uv, float t, float fart, float luft) {\n  return vec3(1.0, 0.0, 0.0);\n}');
await page.waitForTimeout(450);
const roed = await maal();
say(
  'min egen kode slår igennem',
  roed[0] > 235 && roed[1] < 25 && roed[2] < 25,
  `snitfarve ${roed.slice(0, 3).join('/')}`,
);
await page.evaluate(() => window.store.write());
await page.reload();
await page
  .waitForFunction(() => window.game?.sim && !document.querySelector('.load'), null, { timeout: 60000 })
  .catch(() => {});
await page.waitForTimeout(700);
say(
  'huskes efter genindlæsning',
  await page.evaluate(
    () =>
      window.game.post.look === 'egen' && window.game.egen.includes('vec3(1.0, 0.0, 0.0)') && !!window.game.post.mEgen,
  ),
  'look og kode er der stadig',
);
say('ingen fejl i konsollen', !log.length, log[0]?.slice(0, 200) ?? 'tom');
await close();
console.log(bad ? `${bad} fejl` : 'filmen virker i alle prøver', '|', dir);
process.exitCode = bad ? 1 : 0;
