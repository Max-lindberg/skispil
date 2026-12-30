// Fotograf til tøjet: mange billeder i samme Chrome. Kører rytteren hen i en situation én gang og tager alle vinkler af præcis samme øjeblik.
// node tests/toejfoto.mjs '{"looks":["havregryn"],"situationer":["stil"],"vinkler":{"for":[2.75,0.03,3.2]},"w":900,"h":1100}' billeder/navn
// Giver billeder/navn_<look>_<situation>_<vinkel>.png. "lys": formiddag, solnedgang, overskyet ... "ret": {"jacket":{...}} lægges oven på hvert look.
// Et look kan også være {"fra":"havregryn","navn":"x","ret":{...},"sit":"nose","lys":"solnedgang","vinkler":{...}}: et færdigt sæt med rettelser, egen situation og egne vinkler.
// Vinkel = [drejning, højde, afstand, kropsdel?, [forskydning]]. Uden kropsdel er midten kroppens tyngdepunkt.
import { writeFileSync } from 'node:fs';
import { scene } from './toejscene.mjs';
const X = {
    looks: ['havregryn'],
    situationer: ['stil'],
    vinkler: { for: [2.75, 0.03, 3.2] },
    w: 900,
    h: 1100,
    lys: 'formiddag',
    ret: null,
    dpr: 1,
    gear: 'ski',
    ...JSON.parse(process.argv[2] ?? '{}'),
  },
  ud = process.argv[3] ?? 'billeder/foto';
const { page, log, close } = await scene(X);
for (const l of X.looks)
  for (const s of [].concat(l.sit ?? X.situationer))
    for (const t of [].concat(l.lys ?? X.lys)) {
      const navn = typeof l === 'string' ? l : (l.navn ?? l.fra),
        r = await page
          .evaluate(
            ([l, s, t, ret, vis, drej, fin]) => window.koer(l, s, t, ret, vis, drej, fin),
            [l.fra ?? l, s, t, l.ret ?? X.ret, l.vis, l.drej, l.fin],
          )
          .catch((e) => 'FEJL ' + e.message.slice(0, 600));
      for (const [v, o] of Object.entries(l.vinkler ?? X.vinkler)) {
        const u = await page.evaluate((o) => window.foto(o), o).catch((e) => (log.push(e.message.slice(0, 300)), null));
        if (u)
          writeFileSync(
            `${ud}_${navn}_${s}${[].concat(l.lys ?? X.lys).length > 1 ? '_' + t : ''}_${v}.png`,
            Buffer.from(u.split(',')[1], 'base64'),
          );
      }
      if (X.flimmer)
        for (const d of [].concat(X.flimmer))
          console.log(
            `${navn.padEnd(12)} ${String(d).padStart(3)} m`,
            JSON.stringify(await page.evaluate((d) => window.flimmer(d), d).catch((e) => e.message.slice(0, 300))),
          );
      console.log(navn, t, r);
    }
console.log([...new Set(log)].slice(0, 6).join('\n') || 'ingen fejl');
await close();
