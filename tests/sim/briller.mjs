// Sidder begge slags store goggles rigtigt? Skummet skal nå ind til hud, halsedisse, hjelm eller hue hele vejen rundt, og intet må stikke ind i hjelmen.
// node tests/sim/briller.mjs
import { byg } from '../../src/render/briller.js';
import { helmetShell } from '../../src/render/hjelm.js';
import { ansigt } from '../../src/render/hoved.js';
import { hueF } from '../../src/render/riderview.js';
const f = (x, d = 1) => (x * 1000).toFixed(d).replace('.', ',');
let ok = 0,
  n = 0;
for (const [form, navn, hat] of [
  ['retro', 'hjelm', helmetShell],
  ['retro', 'hue', hueF],
  ['vid', 'hjelm', helmetShell],
  ['vid', 'hue', hueF],
])
  for (const mask of [false, true]) {
    const t = performance.now(),
      A = ansigt(mask),
      under = form === 'vid' && navn === 'hjelm', // remmen går ind under skallen, og glasset ligger lige inden for dens kant
      B = byg(form, A, hat, navn === 'hue'),
      ms = performance.now() - t,
      P = B.skum.attributes.position,
      r = 5,
      hoved = (...p) => Math.min(A(...p), hat(...p)),
      paa = under ? A : hat;
    // skummets inderste ring: hvor langt fra hovedet? Under 0 er inde i huden, så der er ingen sprække
    let vaerst = -1;
    for (let i = r - 1; i < P.count; i += r) vaerst = Math.max(vaerst, hoved(P.getX(i), P.getY(i), P.getZ(i)));
    // stellets forkant og glasset må ikke ligge inde i hjelmen eller næsen
    let inde = 1;
    for (const g of [B.glas]) {
      const q = g.attributes.position;
      for (let i = 0; i < q.count; i++) inde = Math.min(inde, (under ? A : hoved)(q.getX(i), q.getY(i), q.getZ(i)));
    }
    // remmen skal ligge på hjelmen eller spænde frit over den, aldrig gå ind i den
    let rem = 1,
      fri = 0;
    const R = B.rem.attributes.position;
    for (let i = 0; i < R.count; i++) {
      const d = paa(R.getX(i), R.getY(i), R.getZ(i));
      rem = Math.min(rem, d);
      if (R.getZ(i) > -0.02) fri = Math.max(fri, d);
    }
    let st = 0;
    for (const g of [B.stel, B.rem, B.skum, B.glas]) {
      const q = g.attributes.position;
      for (let i = 0; i < q.count; i++) st = Math.max(st, Math.hypot(q.getX(i), q.getY(i), q.getZ(i)));
    }
    // vender alle flader udad? En flade, der vender indad, bliver usynlig i spillet
    const udad = ([g, ret]) => {
      const q = g.attributes.position,
        I = g.index.array;
      let rigtig = 0,
        alt = 0;
      for (let i = 0; i < I.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => [q.getX(I[i + k]), q.getY(I[i + k]), q.getZ(I[i + k])]),
          u = b.map((x, k) => x - a[k]),
          v = c.map((x, k) => x - a[k]),
          N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
          m = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3),
          r = ret(m),
          A = Math.hypot(...N);
        alt += A;
        if (N[0] * r[0] + N[1] * r[1] + N[2] * r[2] > 0) rigtig += A;
      }
      return rigtig / alt;
    };
    const vend = [
        [B.glas, () => [0, 0, -1]],
        [B.rem, (m) => [m[0], 0, m[2]]],
        [B.skum, (m) => [m[0], m[1] - 0.009, 0]],
      ].map(udad),
      alleUd = vend.every((q) => q > 0.8);
    const god = alleUd && B.huller === 0 && vaerst < 0 && inde > 0.004 && rem > -0.0035 && st < 0.2;
    n++;
    if (god) ok++;
    console.log(
      `${god ? '  ' : '✗ '}${form.padEnd(6)} ${navn.padEnd(6)} ${mask ? 'med ' : 'uden'} halsedisse: ${B.huller} sprækker, skummets inderkant ${f(-vaerst)} mm inde i huden (værste sted), dybeste skum ${f(B.dybest)} mm | glas ${f(inde)} mm fra hoved og hjelm | rem ${f(rem)} mm fra hatten, højst ${f(fri)} mm fri bagtil | længst ude ${f(st, 0)} mm | flader udad (glas, rem, skum) ${vend.map((q) => (q * 100).toFixed(0)).join('/')} % | ${B.stel.index.count / 3 + B.glas.index.count / 3 + B.skum.index.count / 3 + B.rem.index.count / 3} trekanter, bygget på ${ms.toFixed(0)} ms`,
    );
  }
console.log(`goggles: ${ok}/${n}`);
process.exitCode = ok === n ? 0 : 1;
