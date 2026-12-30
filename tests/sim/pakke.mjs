// Det, spillerne sender til hinanden: kommer stillingen rigtigt frem, og kan noget fra en fremmed få spillet til at gå i stykker?
// node tests/sim/pakke.mjs
import { Sim, defaultRider } from '../../src/core/sim.js';
import { loadJolt } from '../../src/core/jolt.js';
import { PARK } from '../../src/core/baner.js';
import { OUTFITS, fuld, tilfaeldigt } from '../../src/render/looks.js';
import { baneNr, laesBesked, laesKort, mellem, mitKort, pak, pakUd } from '../../src/pakke.js';

let fejl = 0;
const say = (ok, navn, txt = '') => {
    if (!ok) fejl++;
    console.log(`${ok ? 'OK  ' : 'FEJL'} ${navn.padEnd(34)} ${txt}`);
  },
  f = (x, d = 1) => x.toFixed(d).replace('.', ','),
  grader = (A, B, e) =>
    (2 * Math.acos(Math.min(1, Math.abs([3, 4, 5, 6].reduce((s, q) => s + A[e + q] * B[e + q], 0)))) * 180) / Math.PI;

// ---- en rigtig tur ned over de første hop, sendt som pakker
const J = await loadJolt(),
  sim = new Sim(J, { map: PARK, rider: defaultRider('ski') }),
  T = [];
sim.respawn(PARK.spawns.find((s) => s.navn === 'Wall') ?? PARK.spawns[0]);
for (let i = 0; i < 1200; i++) {
  sim.advance(1 / 120, { ...sim.input, tx: i > 200 && i < 330 ? 0.9 : i < 400 ? -0.9 : 0 });
  T.push(Float32Array.from(sim.snapshot()));
}
let mm = 0,
  gr = 0;
T.forEach((S, i) => {
  const { nr, t, S: U } = pakUd(pak(i, i * 83.3, S));
  if (nr !== i || Math.abs(t - i * 0.00833) > 1e-4) fejl++;
  for (let e = 0; e < S.length; e += 7) {
    mm = Math.max(mm, Math.hypot(S[e] - U[e], S[e + 1] - U[e + 1], S[e + 2] - U[e + 2]) * 1000);
    gr = Math.max(gr, grader(S, U, e));
  }
});
say(mm < 1.5 && gr < 0.4, 'stillingen kommer frem', `${pak(0, 0, T[0]).byteLength} byte, højst ${f(mm)} mm og ${f(gr, 2)}° ved siden af`); // prettier-ignore
// 30 pakker i sekundet, og resten regnes ud imellem dem
const M = new Float32Array(T[0].length),
  L = [];
for (let i = 0; i + 4 < T.length; i += 4)
  for (let k = 1; k < 4; k++) {
    mellem(T[i], T[i + 4], k / 4, M);
    for (let e = 0; e < M.length; e += 7)
      L.push(Math.hypot(...[0, 1, 2].map((q) => M[e + q] - T[i + k][e + q])) * 1000);
  }
L.sort((a, b) => a - b);
const p = (q) => L[Math.floor(L.length * q)];
say(
  p(0.5) < 4 && p(0.99) < 80,
  'mellem to pakker',
  `${f(p(0.5))} mm i midten, ${f(p(0.99))} mm i den værste hundrededel`,
);

// ---- mit eget kort er det samme, når det er læst af en anden
const ens = (a, b) => JSON.stringify(a) === JSON.stringify(b),
  gennem = (l, g = 'ski') => {
    const k = mitKort(defaultRider(g), l, 7);
    return [k, laesKort(JSON.parse(JSON.stringify(k)))];
  };
const saet = [...Object.values(OUTFITS), ...Array.from({ length: 400 }, () => tilfaeldigt())];
let tabt = [];
for (const l of saet) {
  const [k, u] = gennem(l);
  if (!ens(k, u)) tabt.push('ændret af at blive sendt');
  // hvert felt i outfittet skal med, på nær navnet
  const gaa = (a, b, sti) => {
    for (const q in a) {
      if (a[q] === undefined || a[q] === null || (sti === '' && q === 'navn')) continue;
      if (typeof a[q] === 'object') gaa(a[q], b?.[q], `${sti}${q}.`);
      else if (a[q] !== b?.[q]) tabt.push(`${sti}${q}: ${a[q]} → ${b?.[q]}`);
    }
  };
  gaa(fuld(l), k.look, '');
}
tabt = [...new Set(tabt)];
say(!tabt.length, 'alt tøj kommer med', tabt.slice(0, 6).join(', ') || `${saet.length} outfits`);
say(gennem(OUTFITS.steez, 'board')[1].n === 19, 'snowboard har sine egne dele');
say(baneNr(PARK) === baneNr(structuredClone(PARK)) && baneNr(PARK) !== baneNr({ ...PARK, name: 'x' }), 'banens tal');

// ---- skrald: tilfældige byte og forkerte kort må hverken vælte noget eller slippe igennem
let R = 12345;
const r = () => (R = (R * 16807) % 2147483647) / 2147483647,
  // nyt hver gang, ellers ender det samme objekt inde i sig selv
  skrald = () => [undefined, null, NaN, Infinity, -1e30, 1e30, 0, '', 'ren', '#zzzzzz', '__proto__', 'constructor', [], {}, [[]], true, () => 1, '<img src=x onerror=alert(1)>', 'x'.repeat(5000)], // prettier-ignore
  SKRALD = skrald();
let slap = 0,
  kast = 0;
for (let i = 0; i < 40000; i++) {
  const n = [22 + 240, 22 + 190, Math.floor(r() * 400)][i % 3],
    b = Uint8Array.from({ length: n }, () => r() * 256).buffer;
  if (i % 2 && n > 10) new DataView(b).setUint8(9, i % 3 ? 19 : 24);
  try {
    const u = pakUd(b);
    if (u && !(u.S.every((x) => Math.abs(x) < 5100) && Number.isFinite(u.t))) slap++;
    if (u)
      for (let e = 0; e < u.S.length; e += 7) if (Math.abs(Math.hypot(...u.S.slice(e + 3, e + 7)) - 1) > 1e-3) slap++;
  } catch {
    kast++;
  }
}
for (const x of SKRALD) if (pakUd(x)) slap++;
say(!slap && !kast, 'tilfældige byte', `${slap} slap igennem, ${kast} væltede`);
slap = kast = 0;
const std = laesKort(null),
  tjek = (a, b, sti = '') => {
    // samme felter som et rigtigt kort, og kun almindelige værdier
    for (const k of Object.keys(b)) {
      const v = b[k];
      if (!sti && !(k in a)) slap++;
      if (typeof v === 'number' && !Number.isFinite(v)) slap++;
      else if (typeof v === 'string' && !/^(#[0-9a-f]{6}|[a-zæøå]{2,12})$/i.test(v)) slap++;
      else if (typeof v === 'function') slap++;
      else if (v && typeof v === 'object') tjek({}, v, sti + k);
    }
  },
  roer = (o) => {
    for (const k of Object.keys(o)) {
      if (r() < 0.12) o[k] = skrald()[Math.floor(r() * SKRALD.length)];
      else if (o[k] && typeof o[k] === 'object') roer(o[k]);
    }
    if (r() < 0.1) o[['__proto__', 'constructor', 'navn', 'x'][Math.floor(r() * 4)]] = { a: 1 };
    return o;
  };
for (let i = 0; i < 20000; i++)
  try {
    tjek(std, laesKort(i < SKRALD.length ? SKRALD[i] : roer(structuredClone(mitKort(defaultRider(i % 5 ? 'ski' : 'board'), saet[i % saet.length], 1))))); // prettier-ignore
  } catch (e) {
    kast++;
    if (kast < 3) console.log(e.message);
  }
say(!slap && !kast && {}.a === undefined, 'forkerte kort', `${slap} slap igennem, ${kast} væltede`);

// ---- beskeder i chatten
const B = (t, p = 2, k = 5) => laesBesked({ t, p, k });
say(
  B('Hej æøå 👨‍👩‍👧 🎿')?.t === 'Hej æøå 👨‍👩‍👧 🎿' &&
    B('  a\n\n b\u202e\u200b\0c ')?.t === 'a bc' &&
    B('x', 7).p === 7 &&
    B(undefined, 7).p === 7 &&
    [0, -1, 1.5, 1000, '3', NaN, null].every((p) => B('x', p).p === 0) &&
    B('x', 3, 'nu').p === 0 &&
    [...B('x'.repeat(5000)).t].length === 140 &&
    B('e' + '\u0301'.repeat(500)).t.length === 3,
  'beskeder bliver renset',
);
slap = kast = 0;
for (const x of [
  ...SKRALD,
  ...SKRALD.map((t) => ({ t })),
  ...SKRALD.map((p) => ({ p, k: 1, t: 'x' })),
  ...SKRALD.map((k) => ({ p: 1, k })),
  { t: '\u200b\u3164 ' },
])
  try {
    const b = laesBesked(x);
    if (
      b &&
      !(typeof b.t === 'string' && b.t.length <= 140 && Number.isInteger(b.p) && Number.isFinite(b.k) && (b.t || b.p))
    )
      slap++;
  } catch {
    kast++;
  }
say(
  !slap && !kast && !laesBesked({ t: '\u200b\u3164 ' }),
  'forkerte beskeder',
  `${slap} slap igennem, ${kast} væltede`,
);
console.log(fejl ? `${fejl} fejlede` : 'alt i orden');
process.exitCode = fejl ? 1 : 0;
