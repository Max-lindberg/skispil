// Kø af fotoopgaver til toejfoto.mjs: én Chrome ad gangen, og et nyt forsøg, når en travl maskine ikke når at åbne siden.
// node tests/fotokoe.mjs opgaver.json    opgaver = [[json til toejfoto, "billeder/navn"], ...]
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
const Q = JSON.parse(readFileSync(process.argv[2]));
let fejl = 0;
for (const [x, ud] of Q) {
  let ok = false;
  for (let i = 0; i < 4 && !ok; i++) {
    // vent på et roligt øjeblik, dog højst to minutter
    for (let v = 0; v < 12 && loadavg()[0] > 60; v++) spawnSync('sleep', ['10']);
    const t = Date.now(),
      r = spawnSync('node', ['tests/toejfoto.mjs', x, ud], { encoding: 'utf8', timeout: 900000 }),
      s = r.stdout + r.stderr;
    ok = r.status === 0 && !/window\.\w+ is not a function|Target .*closed/.test(s); // «blev aldrig klar» alene er kun en langsom start: billederne er taget
    console.log(
      `${ud} forsøg ${i + 1}: ${ok ? 'ok' : 'FEJL'} på ${Math.round((Date.now() - t) / 1000)} s, belastning ${loadavg()[0].toFixed(0)}\n${s.slice(-900)}`,
    );
  }
  if (!ok) fejl++;
}
console.log(`færdig: ${Q.length - fejl}/${Q.length}`);
process.exitCode = fejl ? 1 : 0;
