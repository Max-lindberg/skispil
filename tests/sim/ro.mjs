// Steeze i tal: hvor lavt hænderne hænger, hvor roligt de bevæger sig, og hvor hurtigt kroppen falder til ro efter landingen.
// node tests/sim/ro.mjs ski
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
const [, , gear = 'ski'] = process.argv,
  sim = newSim({ gear }),
  r = sim.rider,
  V3 = r.com.constructor,
  Q = sim.ctrl.qF.constructor,
  m = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN),
  K = {
    lav: [],
    frem: [],
    ud: [],
    hoej: [],
    luftUd: [],
    luftFart: [],
    luftRyk: [],
    landUd: [],
    ro: [],
    koerFart: [],
    landing: [],
  };
for (const [spot, dir, amp] of [
  ['Medium', 'spin', 0.5],
  ['Large', 'spin', 0.4],
  ['Large', 'left', 0.6],
  ['Large', 'pop', 0],
  ['Medium', 'left', 0.35],
  ['XXL', 'spin', 0.35],
]) {
  sim.respawn(spawnOf(sim, spot));
  const base = thrower(dir, 0.28, amp);
  let P = [null, null],
    V = [null, null],
    sidst = 0,
    faldet = null,
    igen = false; // igen = en knold i banen har løftet ham, så resten handler ikke om landingen
  const ev = run(sim, 18, (s, t) => base(s, t), {
    each: (s, t) => {
      const c = s.ctrl,
        e = 14,
        q = new Q(r.rot[8], r.rot[9], r.rot[10], r.rot[11]).conjugate(),
        luft = !c.grounded && base.state() === 'throw' && c.airT > 0.3,
        koer = c.grounded && base.state() === 'wait' && t > 1.2 && !(c.lip?.t < 1.5),
        efter = base.state() === 'done' && c.grounded && c.landT < 2.5 && !igen;
      if (base.state() === 'done' && c.landT > 0.5 && r.Fn < 60) igen = true;
      let fart = 0;
      const bk = new V3(r.pos[6], r.pos[7], r.pos[8]),
        up = new V3(0, 1, 0),
        fr = c.travel.clone().setY(0).normalize(),
        si = new V3().crossVectors(fr, up);
      for (const i of [0, 1]) {
        const h = r.hand(i, new V3()),
          d = h.clone().sub(bk),
          rel = d.clone().applyQuaternion(q),
          v = P[i] ? rel.clone().sub(P[i]).multiplyScalar(60) : null;
        P[i] = rel;
        if (v) fart = Math.max(fart, v.length());
        if (koer) {
          K.lav.push(-d.y * 100);
          (i ? (K.lavest ??= []) : (K.v ??= [])).push(i ? Math.max(-d.y * 100, K.v.at(-1)) : -d.y * 100);
          K.frem.push(Math.abs(d.dot(fr)) * 100);
          K.ud.push(Math.abs(d.dot(si)) * 100);
          if (v) K.koerFart.push(v.length());
        }
        if (luft) {
          K.luftUd.push(Math.hypot(rel.x, rel.z) * 100);
          if (v) {
            K.luftFart.push(v.length());
            if (V[i]) K.luftRyk.push(v.clone().sub(V[i]).length() * 60);
          }
        }
        if (efter && c.landT > 0.3 && c.landT < 1.5) K.landUd.push(Math.hypot(rel.x, rel.z) * 100);
        V[i] = v;
      }
      if (koer) K.hoej.push(((r.com.y - r.feet.y) / 1.78) * 100);
      if (efter && (fart > 0.45 || Math.hypot(r.ang[6], r.ang[7], r.ang[8]) > 0.9)) sidst = c.landT;
      if (efter) faldet = true;
    },
    stop: (s, t, e) => e.some((z) => z.type === 'crash') || (base.state() === 'done' && s.ctrl.landT > 2.6),
  });
  const L = ev.find((e) => e.type === 'land' && e.trick.air > 0.6);
  if (faldet && !ev.some((e) => e.type === 'crash')) K.ro.push(sidst);
  if (L) K.landing.push((L.trick.quality ?? 0) * 100);
  else console.log(spot, dir, 'STYRT');
}
console.log(
  `${gear}: kørsel: laveste hånd ${f(m(K.lavest), 0)} cm under brystet, ${f(m(K.frem), 0)} cm fremme, ${f(m(K.ud), 0)} cm ude, tyngdepunkt ${f(m(K.hoej), 0)} % af højden | luft: hænder ${f(m(K.luftUd), 0)} cm fra kroppen, fart ${f(m(K.luftFart))} m/s, ryk ${f(m(K.luftRyk), 1)} m/s² | efter landing: hænder ${f(m(K.landUd), 0)} cm fra kroppen, i ro efter ${f(m(K.ro))} s, landing ${f(m(K.landing), 0)} %`,
);
const krav = [
  ['den ene hånd hænger ved låret', m(K.lavest) > 42],
  ['den anden er et andet sted', m(K.lavest) - m(K.lav) > 4],
  ['hænderne er tæt på kroppen, når han kører', m(K.ud) < 32],
  ['og i luften', m(K.luftUd) < 58],
  ['rolige arme i luften', m(K.luftFart) < 1.1],
  ['hurtigt i ro efter landingen', m(K.ro) < 1.35],
];
for (const [n, ok] of krav) if (!ok) console.log(`STYRT i ro: ${n}`);
console.log(`${krav.filter((k) => k[1]).length}/${krav.length}`);
