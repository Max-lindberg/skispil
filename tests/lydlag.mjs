// Hvordan lyder en tur, målt? Styrke, lysstyrke og bredde for hver del af den: på sneen, i luften, i landingen, i et sving, på et rail og i ro.
//   node tests/lydlag.mjs                       fire faste ture i Node, uden browser, og om de holder kravene nederst
//   node tests/lydlag.mjs solo=vind,sne         kun nogle af lagene (navnene står i tests/lyd/kasse.mjs)
//   node tests/lydlag.mjs gem=<mappe>           gemmer også hver tur som wav
//   node tests/lydlag.mjs wav=<fil> fx=<json>   måler en lydfil, der er lavet et andet sted. fx: [[fart, jord, rail, tryk, sekunder i luften], …] pr. 1/60 s
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { Kasse, goerKlar } from './lyd/kasse.mjs';
import { laesWav, puls, samlet, skrivWav, stykke } from './lyd/maal.mjs';
const A = Object.fromEntries(process.argv.slice(2).map((a) => a.split('='))),
  tal = (x, d = 1) => x.toFixed(d).replace('.', ',').padStart(6),
  FASER = ['glider', 'skærer', 'skrider', 'stiger', 'svæver', 'falder', 'lander', 'rail', 'styrt', 'står'];

/** Hvilken del af turen hører hvert billede til? L = [fart, jord, rail, sekunder i luften, kant, skrid, styrt, fart på tværs]. */
function faser(L) {
  const ud = L.map(([fart, jord, rail, , kant = 0, skrid = 0, styrt = 0]) =>
    styrt ? 'styrt' : rail ? 'rail' : !jord ? null : fart < 1.5 ? 'står' : skrid > 1.5 ? 'skrider' : kant > 0.35 ? 'skærer' : 'glider',
  ); // prettier-ignore
  for (let i = 0; i < L.length; i++) {
    if (ud[i] !== null || (i && ud[i - 1] === null)) continue;
    let j = i;
    while (j < L.length && L[j][1] === 0 && !L[j][2]) j++;
    const n = j - i;
    // et rigtigt svæv deles i tre: op, toppen og ned mod sneen. Et kort hop hører til det, han kører på
    for (let q = i; q < j; q++)
      ud[q] = n < 40 ? 'glider' : q < i + n * 0.25 ? 'stiger' : q < i + n * 0.65 ? 'svæver' : 'falder';
    if (n >= 40) for (let q = j; q < Math.min(L.length, j + 18); q++) if (ud[q] !== 'styrt') ud[q] = 'lander';
    i = j;
  }
  return ud;
}
/** Måler hver fase for sig: alle dens stykker på mindst 0,2 s sat sammen. */
function skema(navn, V, H, L) {
  const f = faser(L),
    R = {};
  for (const fase of FASER) {
    const v = [],
      h = [];
    for (let i = 0; i < f.length; i++) {
      if (f[i] !== fase) continue;
      let j = i;
      while (f[j] === fase) j++;
      if (j - i >= 12) (v.push(V.subarray(i * 800, j * 800)), h.push(H.subarray(i * 800, j * 800)));
      i = j;
    }
    const n = v.reduce((a, k) => a + k.length, 0),
      saml = (K) => {
        const ud = new Float32Array(n);
        let o = 0;
        for (const k of K) (ud.set(k, o), (o += k.length));
        return ud;
      };
    if (n > 9000) R[fase] = stykke(saml(v), saml(h), 0, n / 48000);
  }
  let top = 0;
  for (let i = 0; i < V.length; i++) top = Math.max(top, Math.abs(V[i]), Math.abs(H[i]));
  R.alt = { lufs: samlet(V, H), top };
  console.log(`\n${navn}: ${tal(R.alt.lufs)} LUFS i alt, højeste top ${tal(top, 2)}`);
  for (const k of FASER)
    if (R[k])
      console.log(
        `  ${k.padEnd(8)} ${tal(R[k].lufs)} LUFS   tyngdepunkt ${tal(R[k].lys, 0)} Hz   bredde ${tal(R[k].bred, 2)}   spids ${tal(R[k].crest)} dB`,
      );
  return R;
}

if (A.wav) {
  const [V, H] = laesWav(A.wav);
  skema(A.wav.split('/').at(-1), V, H, JSON.parse(readFileSync(A.fx, 'utf8')).fx.map(([v, j, r, , l]) => [v, j, r, l])); // prettier-ignore
  process.exit(0);
}

goerKlar(A.solo?.split(',') ?? null);
const { newSim, thrower, emptyInput } = await import('./sim/lib.mjs'),
  { BANER } = await import('../src/core/baner.js'),
  { FollowCam } = await import('../src/render/camera.js'),
  { readFx } = await import('../src/render/spray.js'),
  { Sound } = await import('../src/audio.js'),
  { FxSound } = await import('../src/replay.js'),
  sim = newSim({ map: BANER.bjerg }),
  start = (navn) => sim.terrain.map.spawns.find((s) => s.navn === navn),
  sving = (t) => ({ lean: 0.95 * Math.sin((t / 2.8) * 2 * Math.PI) }),
  R = {};
for (const [navn, sp, sek, styr] of [
  ['Et stort hop', start('The Wall'), 9, thrower('cork', 0.35, 0.7)],
  ['Sving', { navn: '', x: 30, s: 30, v: 13 }, 6, (s, t) => sving(t)],
  ['Rail', start('Pro Rails'), 4, () => ({})],
  ['Bremser og står', { navn: '', x: 30, s: 30, v: 9 }, 7, () => ({ brake: 1 })],
]) {
  sim.respawn(sp);
  sim.drain();
  const kam = new PerspectiveCamera(60, 16 / 9),
    cam = new FollowCam(kam),
    ctx = new Kasse(),
    c = { kam, vind: [1.2, 0, 0.4], T: { el: 23 }, terrain: sim.terrain, com: new Vector3(), v: new Vector3(), t: 0 },
    snd = new Sound(ctx, 0.8),
    fxs = new FxSound(snd),
    L = [];
  Sound.sted = { c };
  for (let i = 0; i < sek * 60; i++) {
    sim.advance(1 / 60, { ...emptyInput(), ...styr(sim, i / 60) });
    const S = sim.snapshot(),
      F = readFx(sim);
    c.com.set((S[0] + S[14]) / 2, (S[1] + S[15]) / 2, (S[2] + S[16]) / 2);
    c.v.set(F[22], F[23], F[24]);
    cam.update(1 / 60, c.com, c.v, S, (x, z) => sim.terrain.visible(x, z), F[3] ? 0 : F[7], 1, F[8] || F[9]);
    Object.assign(c, { S, F, t: i / 60 });
    fxs.step(F, sim.terrain, S, i / 60, 1);
    L.push([
      F[2],
      F[3],
      F[4],
      F[7],
      Math.max(F[13] * (F[10] > 60), F[19] * (F[16] > 60)),
      Math.max(F[11], F[17]),
      F[1] === 5 ? 1 : 0,
      F[22],
    ]);
  }
  await snd.klar();
  const [V, H] = ctx.regn(sek);
  R[navn] = skema(navn, V, H, L);
  if (navn === 'Sving') {
    // Kører han 6 m/s på tværs af riller med 3 cm imellem, skal det snurre 200 gange i sekundet. Halvanden gang så hurtigt er der ingenting, der snurrer
    const D = [];
    for (let i = 30; i < L.length - 12; i += 6) {
      const hz = Math.abs(L[i][7]) / 0.03;
      if (L[i][4] > 0.3 && hz > 50) D.push([puls(V, i / 60, hz), puls(V, i / 60, hz * 1.5)]);
    }
    const snit = (k) => D.reduce((a, d) => a + d[k], 0) / Math.max(1, D.length);
    R.snurrer = snit(0) / snit(1);
    console.log(
      `  rillerne snurrer med dybden ${tal(snit(0), 2).trim()} ved den rigtige tone og ${tal(snit(1), 2).trim()} ved siden af (${D.length} steder)`,
    );
  }
  if (A.gem) skrivWav(`${A.gem}/${navn.toLowerCase().replace(/ /g, '_')}.wav`, V, H);
}
if (A.solo) process.exit(0);
const h = R['Et stort hop'],
  krav = [
    ['sneen tier i luften: toppen af svævet er mindst 9 LU under sneen', h.glider.lufs - h['svæver'].lufs, 9],
    ['vinden vokser, før han lander: mindst 4 LU', h.falder.lufs - h['svæver'].lufs, 4],
    ['landingen er mindst 3 LU over sneen', h.lander.lufs - h.glider.lufs, 3],
    ['et sving er lysere end at glide i ro', R.Sving['skærer'].lys / h.glider.lys, 1],
    ['rillerne snurrer i takt med farten på tværs: mindst 1,5 gange så dybt som ved siden af', R.snurrer, 1.5],
    ['et svæv er bredere end sneen', h['svæver'].bred - h.glider.bred, 0.1],
    ['at stå stille er mindst 14 LU under at køre', h.glider.lufs - R['Bremser og står']['står'].lufs, 14],
    ['toppen er under 1', 1 - Math.max(...Object.values(R).map((r) => r.alt?.top ?? 0)), 0],
  ];
console.log('');
for (const [navn, v, k] of krav)
  console.log(v >= k ? 'OK  ' : 'FEJL', navn, `(${tal(v).trim()}, krav ${tal(k).trim()})`);
process.exit(krav.every(([, v, k]) => v >= k) ? 0 : 1);
