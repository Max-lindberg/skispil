// Er rails og sne faste? Tæller, hvor tit en ski eller en kropsdel ryger lige igennem noget, der skulle være hårdt.
// node tests/sim/fast.mjs               alle dele        node tests/sim/fast.mjs ned v     én del med en linje pr. fejl
//   ned     han lander på et rail med skiene i alle vinkler, også kun på snuden, halen eller den ene ski
//   side    han kører ind i siden på et rail
//   fald    han falder på et rail i en tilfældig stilling
//   loes    en løs ski falder ned på et rail
//   sne     han falder på kanter, vægge og snerampernes ender i en tilfældig stilling
//   mur     han kører ind i siden på hoppene
// En del er røget igennem, når dens midterlinje krydser railets midterlinje. Det måles for hvert fysikskridt på kroppene selv, aldrig på kræfterne.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { BANER } from '../../src/core/baner.js';
import { DT, f, newSim } from './lib.mjs';
const [, , del = 'alle', vis = '', antal = ''] = process.argv,
  NAVN = [
    'bækken',
    'mave',
    'bryst',
    'hoved',
    'overarm V',
    'underarm V',
    'overarm H',
    'underarm H',
    'lår V',
    'skinneben V',
    'støvle V',
    'lår H',
    'skinneben H',
    'støvle H',
  ],
  V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z),
  BANE = ['claw', 'classic', 'bjerg'],
  DYBT = 0.05, // så langt må en ski eller en krop højst være inde i et rail og en krop i sneen, m
  SPOR = 0.1; // og så dybt må en ski skære sig ned i en væg af sne, når han kører lige ind i den
let fro = 1;
const rnd = () => {
    fro = (fro + 0x6d2b79f5) | 0;
    let t = Math.imul(fro ^ (fro >>> 15), 1 | fro);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  },
  mellem = (a, b) => a + (b - a) * rnd(),
  en = (L) => L[Math.floor(rnd() * L.length)],
  drejet = () => {
    // en helt tilfældig stilling i rummet
    const [a, b, c] = [rnd(), rnd() * 2 * Math.PI, rnd() * 2 * Math.PI],
      p = Math.sqrt(1 - a),
      q = Math.sqrt(a);
    return new Quaternion(p * Math.sin(b), p * Math.cos(b), q * Math.sin(c), q * Math.cos(c));
  };

/** Midterlinjerne i kroppen og skiene: [navn, krop, fra, til] i kroppens egne mål. */
function linjer(r) {
  const o = r.sk.off,
    L = [];
  for (const i of [4, 6]) L.push([NAVN[i], i, o.upTop, o.upBot]);
  for (const i of [5, 7]) L.push([NAVN[i], i, o.foreTop, V(0, -r.sk.fore / 2 - 0.04, 0)]);
  for (const i of [8, 11]) L.push([NAVN[i], i, o.thTop, o.thBot]);
  for (const i of [9, 12]) L.push([NAVN[i], i, o.shTop, o.shBot]);
  for (const i of [10, 13]) L.push([NAVN[i], i, o.bootAnkle, V(0, -0.09, 0)]);
  for (const s of r.skis)
    s.segs.forEach((g, j) =>
      L.push([
        `ski ${s.i ? 'H' : 'V'} ${['hale', 'bag', 'midt', 'for', 'snude'][j]}`,
        g.idx,
        V(0, 0, g.len / 2),
        V(0, 0, -g.len / 2),
        s,
      ]),
    );
  return L;
}

/** Følger alle midterlinjer og melder, når en af dem går gennem et rail eller en stolpe. */
class Vagt {
  constructor(sim) {
    this.sim = sim;
    this.L = linjer(sim.rider);
    this.stave = []; // alt det tynde og hårde: [slags, rail, fra, til, første, sidste]
    for (const rl of sim.terrain.rails) {
      const ned = rl.tube ? rl.hw : 0.08;
      rl.pts.slice(1).forEach((b, i) => {
        const a = rl.pts[i];
        this.stave.push({
          slags: 'rail',
          rl,
          a: V(a.x, a.y - ned, a.z),
          b: V(b.x, b.y - ned, b.z),
          fri: [i === 0 ? 0 : 0.12, i === rl.pts.length - 2 ? 1 : 1.12],
        });
      });
      for (const p of rl.stolper)
        if (p.h > 0.37)
          this.stave.push({ slags: 'stolpe', rl, a: V(p.x, p.sne, p.z), b: V(p.x, p.y + p.h, p.z), fri: [0, 1] });
    }
  }
  /** Er alle midterlinjer mindst 8 cm fra sne og rails? */
  fri() {
    const r = this.sim.rider,
      T = this.sim.terrain,
      p = V();
    r.read();
    for (const [, i, a, b] of [...this.L, ...[0, 1, 2, 3].map((k) => ['', k, V(), V()])])
      for (const t of [0, 0.33, 0.67, 1]) {
        r.point(i, _m.lerpVectors(a, b, t), p);
        if (T.height(p.x, p.z) > p.y - 0.08) return false;
        for (const q of this.stave) {
          _u.subVectors(q.b, q.a);
          const l = Math.max(0, Math.min(1, _w.subVectors(p, q.a).dot(_u) / _u.lengthSq()));
          if (_w.copy(q.a).addScaledVector(_u, l).distanceTo(p) < q.rl.hw + 0.1) return false;
        }
      }
    return true;
  }
  start() {
    this.foer = new Map();
    this.gennem = [];
    this.dyb = 0;
    this.sne = 0;
    this.sneHvor = '';
    this.t = 0;
    this.skridt();
    this.gennem = [];
  }
  /** Kaldes efter hvert fysikskridt. */
  skridt() {
    const { sim, L } = this,
      r = sim.rider,
      p = r.com;
    r.read();
    this.t += DT;
    const naer = this.stave.filter(
      (q) =>
        Math.min(q.a.z, q.b.z) < p.z + 2.6 &&
        Math.max(q.a.z, q.b.z) > p.z - 2.6 &&
        Math.min(q.a.x, q.b.x) < p.x + 2.6 &&
        Math.max(q.a.x, q.b.x) > p.x - 2.6,
    );
    const krop = [0, 1, 2, 3].map((i) => V(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2])),
      alle = L.map(([navn, i, a, b, ski]) => [navn, r.point(i, a, V()), r.point(i, b, V()), i, ski]);
    for (let i = 0; i < 3; i++) alle.push([['bækken', 'mave', 'bryst'][i], krop[i], krop[i + 1], i]);
    const ny = new Map();
    for (const [navn, c, d, , ski] of alle) {
      for (const q of naer) {
        const u = _u.subVectors(q.b, q.a),
          w = _w.subVectors(d, c),
          n = _n.crossVectors(u, w),
          nn = n.lengthSq();
        if (nn < 1e-4 * u.lengthSq() * w.lengthSq()) continue; // næsten parallelle: dem tager dybden sig af
        const e = _e.subVectors(c, q.a),
          s = _x.crossVectors(e, w).dot(n) / nn,
          t = _x.crossVectors(e, u).dot(n) / nn;
        if (s < -q.fri[0] || s > q.fri[1] || t < 0 || t > 1) continue;
        const afst = e.dot(n) / Math.sqrt(nn),
          k = navn + '|' + this.stave.indexOf(q);
        ny.set(k, { afst, n: n.clone().normalize() });
        const g =
          this.foer.get(k) ??
          this.foer.get(navn + '|' + (this.stave.indexOf(q) - 1)) ??
          this.foer.get(navn + '|' + (this.stave.indexOf(q) + 1));
        if (g && g.afst * afst < 0 && Math.abs(g.afst - afst) < 0.25 && g.n.dot(ny.get(k).n) > 0) {
          const sidst = this.gennem.findLast((z) => z.navn === navn && z.slags === q.slags);
          if (!sidst || this.t - sidst.t > 0.12)
            this.gennem.push({ navn, slags: q.slags, t: this.t, ski: !!ski, loes: !!ski?.released, rl: q.rl });
        }
      }
      // skien langs railet: hvor langt er dens underside inde i det, og er den kommet hele vejen ned gennem det uden at glide ud over siden?
      if (ski && naer.length) {
        const k = navn + '|dybt',
          g = this.foer.get(k);
        for (const p of [_m.addVectors(c, d).multiplyScalar(0.5), c, d]) {
          const u = this.#nede(p, naer);
          if (!u) continue;
          this.dyb = Math.max(this.dyb, u.ind);
          if (u.y > u.tyk && g?.ovenfra && g.inde > 0.025) {
            if (!this.gennem.some((z) => z.navn === navn && this.t - z.t < 0.12))
              this.gennem.push({ navn, slags: 'rail', t: this.t, ski: true, loes: ski.released, rl: u.rl });
            ny.set(k, { ovenfra: false, inde: 0 });
          } else {
            // glider spidsen bare ned langs siden af røret, har den aldrig været rigtig inde i det
            const h = ny.get(k) ?? { ...(g ?? { ovenfra: u.y < 0.03, inde: 0 }) };
            h.inde = Math.max(h.inde, u.ind);
            ny.set(k, h);
          }
        }
      }
    }
    this.foer = ny;
  }
  /** Et punkt under skien, som er lige over, inde i eller lige under et rail: y = under railets top, ind = den korteste vej ud af det. */
  #nede(p, naer) {
    for (const q of naer) {
      if (q.slags !== 'rail') continue;
      const dx = q.b.x - q.a.x,
        dz = q.b.z - q.a.z,
        l2 = dx * dx + dz * dz,
        t = ((p.x - q.a.x) * dx + (p.z - q.a.z) * dz) / l2;
      if (t < 0 || t > 1) continue;
      const lat = Math.abs((p.x - q.a.x) * -dz + (p.z - q.a.z) * dx) / Math.sqrt(l2),
        hw = q.rl.hw;
      if (lat > hw) continue;
      const ned = q.rl.tube ? hw : 0.08,
        midt = q.a.y + (q.b.y - q.a.y) * t,
        py = p.y - 0.012,
        y = midt + ned - py;
      if (y > 0.5 || y < -0.3) continue;
      const ind = q.rl.tube ? hw - Math.hypot(lat, py - midt) : Math.min(hw - lat, ned - Math.abs(py - midt));
      return { y, ind, rl: q.rl, tyk: 2 * ned };
    }
    return null;
  }
  /** Så langt er kroppens midterlinjer nede i den faste sne, målt den korteste vej ud. */
  iSne() {
    const r = this.sim.rider,
      T = this.sim.terrain,
      P = [];
    for (const [navn, i, a, b, ski] of this.L) if (!ski) P.push([navn, r.point(i, a, V())], [navn, r.point(i, b, V())]);
    for (const i of [0, 1, 2, 3]) P.push([NAVN[i], V(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2])]);
    for (const [navn, p] of P) {
      const d = T.height(p.x, p.z) - p.y;
      if (d <= Math.max(0.02, this.sne)) continue;
      const e = udAf(T, p, d);
      if (e > this.sne) {
        this.sne = e;
        this.sneHvor = navn;
        this.sneT = this.t;
        this.sneP = p;
      }
    }
  }
}
const _u = V(),
  _w = V(),
  _n = V(),
  _e = V(),
  _x = V(),
  _m = V();
/** Den korteste vej ud af sneen fra p, som er d meter under den lodret. */
function udAf(T, p, d) {
  let b = d;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * 2 * Math.PI,
      c = Math.cos(a),
      s = Math.sin(a);
    for (let q = 0.02; q < b; q += 0.02) {
      const h = T.height(p.x + c * q, p.z + s * q) - p.y;
      if (h <= 0) {
        b = q;
        break;
      }
      b = Math.min(b, Math.hypot(q, h));
    }
  }
  return b;
}
const sims = {},
  S = (bane) => (sims[bane] ??= (() => ((s) => ({ s, v: new Vagt(s) }))(newSim({ map: BANER[bane] })))());
/** Punktet s meter inde på railet, og railets retning dér. */
const paa = (rl, s) => {
  const q = rl.seg.findLast((k) => s >= k.run) ?? rl.seg[0],
    a = s - q.run;
  return { x: q.ax + q.dx * a, y: q.ay + q.dy * a, z: q.az + q.dz * a, q };
};
/** Stiller ham i stilling q med punktet `lokal` (i fodrammen) i p og farten v, og kører T sekunder. */
function slip(o, p, q, lokal, v, T, { styrt = false, loes = false, sne = false } = {}) {
  p = p.clone();
  const { s, v: vagt } = o,
    r = s.rider;
  s.respawn({ navn: 'prøve', x: p.x, s: -p.z, v: 0 });
  r.place(r.pose, V(p.x, p.y, p.z).sub(lokal.clone().applyQuaternion(q)), q, v);
  // hele kroppen skal være fri af sne og rails, når han slippes. Ellers begynder prøven med det, den leder efter
  for (let i = 0; i < 80 && styrt && !vagt.fri(); i++) {
    p.y += 0.05;
    r.place(r.pose, V(p.x, p.y, p.z).sub(lokal.clone().applyQuaternion(q)), q, v);
  }
  if (styrt) s.ctrl.crash('prøve');
  if (loes) for (let i = 0; i < r.skis.length; i++) r.release(i);
  s.drain();
  vagt.start();
  const n = Math.round(T / DT);
  for (let i = 0; i < n; i++) {
    s.step();
    vagt.skridt();
    if (sne && i % 4 === 0) vagt.iSne();
  }
  return {
    gennem: vagt.gennem,
    dyb: vagt.dyb,
    sne: vagt.sne,
    hvor: vagt.sneHvor,
    naar: vagt.sneT,
    sted: vagt.sneP,
    cr: s.ctrl.crashed,
  };
}

const tal = {};
const tael = (navn, m, tekst) => {
  const t = (tal[navn] ??= { n: 0, ski: 0, krop: 0, stolpe: 0, dyb: [], sne: [], ok: 0 }),
    g = m.gennem.filter((q) => q.slags === 'rail'),
    ski = g.some((q) => q.ski),
    krop = g.some((q) => !q.ski),
    st = m.gennem.some((q) => q.slags === 'stolpe'),
    ok = !ski && !krop && !st && m.dyb <= (navn === 'mur' ? SPOR : DYBT) && m.sne <= DYBT;
  t.n++;
  if (ski) t.ski++;
  if (krop) t.krop++;
  if (st) t.stolpe++;
  t.dyb.push(m.dyb);
  t.sne.push(m.sne);
  if (ok) t.ok++;
  if (vis && !ok)
    console.log(
      `NEJ   ${navn}: ${tekst}: ${m.gennem.map((q) => `${q.navn} gennem ${q.slags} efter ${f(q.t)} s`).join(', ') || 'intet igennem'}, ski ${f(m.dyb * 100, 1)} cm nede${m.sne ? `, ${m.hvor} ${f(m.sne * 100, 0)} cm i sneen${m.sted ? ` efter ${f(m.naar)} s ved x ${f(m.sted.x, 1)} s ${f(-m.sted.z, 1)}` : ''}` : ''}`,
    );
};
const N = (n) => +(antal || n);

const DEL = {
  ned() {
    for (let i = 0; i < N(240); i++) {
      const o = S(BANE[i % 3]),
        rl = en(o.s.terrain.rails),
        th = en([0, 0, 15, 30, 45, 60, 75, 90, 90, -30, -60, -90]),
        ned = en([2, 4, 6, 8]),
        frem = en([4, 9, 14]),
        langs = Math.abs(th) < 20 ? 0 : en([-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75]), // hvor på skien railet rammer
        side = Math.abs(th) < 20 ? en([-0.16, 0, 0.16]) : 0, // kun den ene ski
        s = mellem(0.25, 0.7) * rl.len,
        P = paa(rl, s),
        h = Math.hypot(P.q.dx, P.q.dz),
        // han står vinkelret på railet, også når det går nedad, og skiene er drejet th grader
        op = V((-P.q.dx / h) * P.q.dy, h, (-P.q.dz / h) * P.q.dy),
        fr = V(P.q.dx, P.q.dy, P.q.dz).applyAxisAngle(op, (-th * Math.PI) / 180),
        q = new Quaternion().setFromRotationMatrix(
          new Matrix4().makeBasis(V().crossVectors(fr, op), op, fr.clone().negate()),
        ),
        v = V(P.q.dx, P.q.dy, P.q.dz).multiplyScalar(frem).addScaledVector(op, -ned);
      const T0 = 0.06,
        p = V(P.x - (P.q.dz / h) * side, P.y + 0.02, P.z + (P.q.dx / h) * side).addScaledVector(v, -T0);
      const m = slip(o, p, q, V(0, 0, langs), v, 0.7);
      tael(
        'ned',
        m,
        `${rl.o.shape} ${th}°, ${ned} m/s ned, ${frem} m/s frem, ${langs ? f(-langs) + ' m fra midten af skien' : side ? 'kun den ene ski' : 'midt på'}`,
      );
    }
  },
  side() {
    for (let i = 0; i < N(120); i++) {
      const o = S(BANE[i % 3]),
        rl = en(o.s.terrain.rails),
        vin = en([10, 20, 35, 50, 70, 90]),
        d = en([-1, 1]),
        v = en([6, 11, 17]),
        P = paa(rl, mellem(0.2, 0.8) * rl.len),
        a = (vin * Math.PI) / 180,
        g = Math.atan2(P.q.dx, -P.q.dz),
        hd = g - d * a, // mod railet
        vej = 2.2,
        x = P.x - Math.sin(hd) * vej,
        z = P.z + Math.cos(hd) * vej,
        { s, v: vagt } = o;
      s.respawn({ navn: 'prøve', x, s: -z, v, yaw: (hd * 180) / Math.PI });
      s.drain();
      vagt.start();
      for (let k = 0; k < 1.4 / DT; k++) {
        s.step();
        vagt.skridt();
      }
      tael(
        'side',
        { gennem: vagt.gennem, dyb: 0, sne: 0 },
        `${rl.o.shape} ${vin}° fra ${d > 0 ? 'højre' : 'venstre'}, ${v} m/s`,
      );
    }
  },
  fald(loes = false) {
    for (let i = 0; i < N(200); i++) {
      const o = S(BANE[i % 3]),
        rl = en(o.s.terrain.rails),
        P = paa(rl, mellem(0.15, 0.8) * rl.len),
        q = drejet(),
        op = mellem(0.05, 1.5),
        v = V(P.q.dx, P.q.dy, P.q.dz).multiplyScalar(mellem(2, 16));
      v.add(V(mellem(-4, 4), -mellem(1.5, 9), 0));
      const p = V(P.x, P.y, P.z).addScaledVector(v, -0.14),
        m = slip(o, p, q, V(mellem(-0.1, 0.1), loes ? 0 : op, loes ? mellem(-0.7, 0.7) : 0), v, 1.6, {
          styrt: true,
          loes,
        });
      if (loes) m.gennem = m.gennem.filter((k) => k.ski && k.slags === 'rail');
      m.dyb = loes ? m.dyb : 0;
      tael(loes ? 'loes' : 'fald', m, `${rl.o.shape} nr. ${i}, ${f(v.length(), 0)} m/s`);
    }
  },
  loes: () => DEL.fald(true),
  sne() {
    for (let i = 0; i < N(200); i++) {
      const o = S(BANE[i % 3]),
        T = o.s.terrain,
        slags = en(['kant', 'væg', 'rampe', 'flad']),
        K = slags === 'rampe' ? T.rails.map((k) => k.rampK).filter(Boolean) : T.kickers.filter((k) => k.halfW < 12),
        k = en(K),
        // et sted på kanten, på siden eller et helt almindeligt sted
        u = slags === 'væg' ? mellem(0.55, 0.98) * k.L : slags === 'flad' ? mellem(-6, -2) : k.L - mellem(0, 0.25),
        w = slags === 'væg' ? (k.halfW + mellem(0, 0.5)) * en([-1, 1]) : mellem(-0.9, 0.9) * k.halfW,
        x = k.x0 + k.n * u + k.c * w,
        z = -(k.s0 + k.c * u - k.n * w),
        q = drejet(),
        v = V(k.n, 0, -k.c)
          .multiplyScalar(mellem(0, 16))
          .add(V(mellem(-6, 6), -mellem(1, 10), 0)),
        p = V(x, T.height(x, z), z).addScaledVector(v, -0.16),
        m = slip(o, p, q, V(0, mellem(0.1, 1.5), 0), v, 1.6, { styrt: true, sne: true });
      m.gennem = [];
      m.dyb = 0;
      tael('sne ' + slags, m, `${k.P?.navn ?? 'snerampe'} nr. ${i}, ${f(v.length(), 0)} m/s`);
    }
  },
  mur() {
    for (let i = 0; i < N(80); i++) {
      const o = S(i % 2 ? 'claw' : 'bjerg'),
        { s, v: vagt } = o,
        T = s.terrain,
        k = en(T.kickers.filter((q) => q.halfW < 12)),
        d = en([-1, 1]),
        u = mellem(0.6, 0.95) * k.L,
        vin = en([15, 30, 50]),
        v = en([8, 13, 18]),
        a = (vin * Math.PI) / 180,
        nede = (c) => {
          const p = s.rider.point(c.seg, _m.set(c.x, c.y, c.z), _x);
          return T.height(p.x, p.z) - p.y;
        };
      // så tæt på væggen som muligt, men skiene skal være helt fri af den, når han slippes
      for (let vej = 3.2; vej < 8; vej += 0.3) {
        const w = d * (k.halfW + vej * Math.sin(a) + 0.4),
          ub = u - vej * Math.cos(a);
        s.respawn({
          navn: 'prøve',
          x: k.x0 + k.n * ub + k.c * w,
          s: k.s0 + k.c * ub - k.n * w,
          v,
          yaw: ((k.yaw - d * a) * 180) / Math.PI,
        });
        s.rider.read();
        if (Math.max(...s.rider.contacts.map(nede)) < 0.05) break;
      }
      s.drain();
      vagt.start();
      let ski = 0;
      for (let j = 0; j < 1.6 / DT; j++) {
        s.step();
        if (j % 4) continue;
        s.rider.read();
        vagt.iSne();
        // og skiene: undersiden må højst trykkes lidt ned
        for (const c of s.rider.contacts) {
          if (c.tip) continue;
          const p = s.rider.point(c.seg, _m.set(c.x, c.y, c.z), _x),
            h = T.height(p.x, p.z) - p.y;
          if (h > ski) ski = Math.max(ski, udAf(T, p, h));
        }
      }
      tael(
        'mur',
        { gennem: [], dyb: ski, sne: vagt.sne, hvor: vagt.sneHvor },
        `${k.P.navn} x ${f(k.o.x, 0)} s ${f(k.o.s, 0)}, ${vin}° fra ${d > 0 ? 'højre' : 'venstre'}, ${v} m/s`,
      );
    }
  },
};
const t0 = Date.now();
for (const [i, d] of Object.keys(DEL).entries())
  if (del === 'alle' || del.split(',').includes(d)) {
    fro = 1000 * (i + 1);
    DEL[d]();
  }
const pct = (A, p) => A.sort((a, b) => a - b)[Math.min(A.length - 1, Math.floor(A.length * p))] * 100;
let ok = 0,
  n = 0;
for (const [k, t] of Object.entries(tal)) {
  ok += t.ok;
  n += t.n;
  console.log(
    `     ${k.padEnd(10)} ${t.n} gange: ski igennem ${t.ski}, krop igennem ${t.krop}, stolpe ${t.stolpe}` +
      (t.dyb.some((x) => x > 0)
        ? `, ski nede i det: halvdelen ${f(pct(t.dyb, 0.5), 1)} cm, 9 af 10 ${f(pct(t.dyb, 0.9), 1)}, værst ${f(pct(t.dyb, 1), 1)}`
        : '') +
      (t.sne.some((x) => x > 0)
        ? `, krop nede i sneen: halvdelen ${f(pct(t.sne, 0.5), 1)} cm, 9 af 10 ${f(pct(t.sne, 0.9), 1)}, værst ${f(pct(t.sne, 1), 1)}`
        : ''),
  );
}
if (vis) console.log(`     ${((Date.now() - t0) / 1000).toFixed(0)} s`);
console.log(`${ok}/${n}`);
