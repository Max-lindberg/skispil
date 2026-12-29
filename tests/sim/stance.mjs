// Står han som en rigtig freestyle-skiløber, når han bare kører? Måler de samme punkter, som kan måles på et foto af en: hænder, ryg, hoved, ben og fødder.
// Fotoets højre hånd er foran maven. Det gav bukkede albuer som på en T-rex, så nu hænger begge arme, og hænderne skal bare ikke hænge ens. Resten af armene måles i arme.mjs.
// node tests/sim/stance.mjs ski
import { f, newSim, run } from './lib.mjs';
const [, , gear = 'ski', v = ''] = process.argv,
  sim = newSim({ gear }),
  r = sim.rider,
  V3 = r.com.constructor,
  K = {},
  D = 57.3,
  put = (k, x) => (K[k] ??= []).push(x),
  m = (k) => K[k].reduce((a, b) => a + b, 0) / K[k].length,
  sd = (k) => Math.sqrt(K[k].reduce((a, b) => a + (b - m(k)) ** 2, 0) / K[k].length);
const pt = (i) => new V3(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2]),
  ax = (i, k) => r.axis(i, k, new V3());
let styrt = 0;
for (const S of [
  { navn: '', x: -33, s: 60, v: 7 },
  { navn: '', x: -33, s: 60, v: 12 },
  { navn: '', x: -33, s: 60, v: 16 },
]) {
  sim.respawn(S);
  const ev = run(sim, 7, () => ({}), {
    each: (s, t) => {
      const c = s.ctrl;
      if (t < 2.6 || !c.grounded || c.airT > 0 || c.lip?.t < 1.6 || c.landT < 1.5) return;
      const n = c.skiN.clone().normalize(),
        fr = c.travel.clone().addScaledVector(n, -c.travel.dot(n)).normalize(),
        si = new V3().crossVectors(fr, n).normalize(),
        bk = pt(0),
        br = pt(2),
        ho = pt(3),
        H = ho.clone().sub(r.feet).dot(n) + 0.17,
        op = (p) => (p.clone().sub(r.feet).dot(n) / H) * 100,
        pit = (i) => {
          const u = ax(i, 1);
          return Math.atan2(u.dot(fr), u.dot(n)) * D;
        },
        rul = (i) => {
          const u = ax(i, 1);
          return Math.atan2(u.dot(si), u.dot(n)) * D;
        },
        h = [r.hand(0, new V3()), r.hand(1, new V3())],
        lo = h[0].dot(n) < h[1].dot(n) ? 0 : 1,
        kn = [8, 11].map((p) => Math.acos(Math.max(-1, Math.min(1, ax(p, 1).dot(ax(p + 1, 1))))) * D),
        fd = [10, 13].map((p) => pt(p)); // 1 = opad
      put('lav hånd', op(h[lo]));
      put('høj hånd', op(h[1 - lo]));
      put('høj hånd frem', h[1 - lo].clone().sub(bk).dot(fr) * 100);
      put('lav hånd ud', Math.abs(h[lo].clone().sub(bk).dot(si)) * 100);
      put('bækken', pit(0));
      put('bryst', pit(2));
      const b = ax(3, 2).negate();
      put('blik ned', -Math.atan2(b.dot(n), Math.hypot(b.dot(fr), b.dot(si))) * D);
      put('hoved frem', (ho.clone().sub(bk).dot(fr) / H) * 100);
      put('hofte bag fødder', (-bk.clone().sub(r.feet).dot(fr) / H) * 100);
      put('hofte til siden', Math.abs(bk.clone().sub(r.feet).dot(si)) * 100);
      put('skuldre skrå', Math.abs(rul(2)));
      put('knæ min', Math.min(...kn));
      put('knæ max', Math.max(...kn));
      put('fod foran', Math.abs(fd[0].sub(fd[1]).dot(fr)) * 100);
      put('hældning', rul(0));
      const w = Math.hypot(r.ang[6], r.ang[7], r.ang[8]);
      put('uro', w * D);
      put(
        'vægt',
        Math.abs(
          ((r.skis[0].load ?? 0) - (r.skis[1]?.load ?? 0)) /
            Math.max(1, (r.skis[0].load ?? 0) + (r.skis[1]?.load ?? 0)),
        ) * 100,
      );
    },
  });
  if (ev.some((e) => e.type === 'crash')) styrt++;
}
const FOTO = { 'lav hånd': 33, 'høj hånd': 63, 'høj hånd frem': 27, 'fod foran': 30, 'hoved frem': 10 };
console.log(`${gear}: ${K['bryst'].length} billeder, ${styrt} styrt`);
for (const k of Object.keys(K))
  console.log(
    `  ${k.padEnd(17)} ${f(m(k), 0).padStart(4)}${FOTO[k] !== undefined ? `   foto ca. ${FOTO[k]}` : ''}${v ? `   svinger ${f(sd(k), 1)}` : ''}`,
  );
const krav = [
  ['ingen styrt', styrt === 0],
  ['den ene hånd hænger lavt', m('lav hånd') < 48],
  ['de to hænder hænger ikke ens', m('høj hånd') - m('lav hånd') > 4],
  ['blikket er sænket', m('blik ned') > 4 && m('blik ned') < 28],
  ['bløde knæ, ikke stylter', m('knæ min') > 18 && m('knæ max') < 50],
  ['skuldrene er skrå', m('skuldre skrå') > 3],
  ...(gear === 'ski'
    ? [
        ['rund ryg', m('bryst') - m('bækken') > 22],
        ['den ene fod foran', m('fod foran') > 14],
        ['hoften bag fødderne', m('hofte bag fødder') > 2],
      ]
    : []),
];
for (const [n, ok] of krav) if (!ok) console.log(`STYRT i stance: ${n}`);
console.log(`${krav.filter((q) => q[1]).length}/${krav.length}`);
