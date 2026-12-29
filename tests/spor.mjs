// Optager Chromes eget spor under et løb og viser, hvad de længste billeder bruger tid på. node tests/spor.mjs ski
import { open } from './web.mjs';
const gear = process.argv[2] ?? 'ski',
  { page, close } = await open({
    w: 1512,
    h: 860,
    synk: true,
    url: new URL('../dist/index.html', import.meta.url).href + (process.argv[3] ? '?' + process.argv[3] : ''),
  });
await page.mouse.click(900, 400);
await page.evaluate(() => {
  window.testing = true;
  window.ui.menu && window.ui.close();
  window.store.data.coach = 9;
});
const cdp = await page.context().newCDPSession(page),
  ev = [];
cdp.on('Tracing.dataCollected', (d) => ev.push(...d.value));
await page.evaluate((gear) => {
  const g = window.game;
  g.applyRider(gear, false);
  g.respawn(g.map.spawns[1]);
}, gear);
await cdp.send('Tracing.start', {
  transferMode: 'ReportEvents',
  traceConfig: {
    includedCategories: [
      'devtools.timeline',
      'v8',
      'disabled-by-default-v8.gc',
      'disabled-by-default-v8.compile',
      'gpu',
      'viz',
    ],
  },
});
await page.waitForTimeout(12000);
const done = new Promise((r) => cdp.on('Tracing.tracingComplete', r));
await cdp.send('Tracing.end');
await done;
const X = ev.filter((e) => e.ph === 'X' && e.dur > 0),
  sum = {};
const fr = X.filter((e) => e.name === 'FireAnimationFrame').sort((a, b) => b.dur - a.dur),
  t0 = X.reduce((m, e) => Math.min(m, e.ts), Infinity),
  ms = (x) => (x / 1000).toFixed(1);
for (const e of X)
  if (/GC|Deopt|Compile|Optimi/i.test(e.name)) {
    const s = (sum[e.name] ??= { n: 0, t: 0, m: 0 });
    s.n++;
    s.t += e.dur;
    s.m = Math.max(s.m, e.dur);
  }
{
  const A = X.filter((e) => e.name === 'FireAnimationFrame' && e.tdur).map((e) => e.tdur / 1000),
    over = (k) => A.filter((q) => q > k).length;
  console.log(
    `${gear} ${process.argv[3] ?? 'varm'}: ${A.length} billeder, processortid i snit ${(A.reduce((p, q) => p + q, 0) / A.length).toFixed(1)} ms, over 12 ms: ${over(12)}, over 16 ms: ${over(16)}, over 25 ms: ${over(25)}, værst ${Math.max(...A).toFixed(1)}`,
  );
  if (process.argv[4]) {
    await close();
    process.exit();
  }
}
console.log(
  Object.entries(sum)
    .sort((a, b) => b[1].m - a[1].m)
    .slice(0, 14)
    .map(([k, s]) => `${k}: ${s.n} stk, i alt ${ms(s.t)} ms, længste ${ms(s.m)} ms`)
    .join('\n'),
);
for (const f of fr.slice(0, 6)) {
  const inside = X.filter(
    (e) => e.tid === f.tid && e.ts >= f.ts && e.ts + e.dur <= f.ts + f.dur + 1 && e !== f && e.dur > 1500,
  ).sort((a, b) => b.dur - a.dur);
  console.log(
    `\nbillede ved ${ms(f.ts - t0)} ms: ${ms(f.dur)} ms (processortid ${f.tdur === undefined ? '?' : ms(f.tdur)} ms): ${inside
      .slice(0, 7)
      .map((e) => `${e.name} ${ms(e.dur)}`)
      .join(', ')}`,
  );
}
const long = X.filter((e) => e.dur > 25000 && e.name !== 'FireAnimationFrame')
  .sort((a, b) => b.dur - a.dur)
  .slice(0, 12);
console.log('\nlængste i alle tråde: ' + long.map((e) => `${e.name} ${ms(e.dur)} ved ${ms(e.ts - t0)}`).join(', '));
await close();
