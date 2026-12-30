import { BufferAttribute, BufferGeometry, Quaternion, ShapeUtils, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bodyCapsules } from './cloth.js';
import { maerker } from './hjelm.js';
import { KRABBE } from './logo.js';
import { KNO, delMateriale, husk } from './udstyr.js';

/**
 * Skistave: korte, tynde og løse i hånden.
 *
 * Hver stav er ét stift legeme, der hænger i et punkt mellem tommel og pegefinger. Tyngden, vinden og håndens egen bevægelse svinger den,
 * en blød fjeder trækker den mod den retning, hånden holder den i, og fingrene dæmper. Den bremser blødt op foran krop, ski og sne og går aldrig igennem.
 * Det er kun til at se på. Intet herfra når tilbage til fysikken, så et træk er det samme med og uden stave.
 *
 * Regnestykket går i faste skridt på 1/240 sekund, ens ved alle billedhastigheder. Resten af et skridt regnes kun til billedet og glemmes igen.
 */
const H = 1 / 240,
  V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z),
  clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  lerp = (a, b, t) => a + (b - a) * t,
  /** 0 ved a, 1 ved b og blødt imellem. */
  blødt = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  },
  DEG = Math.PI / 180;

/** Hele stavens længde i meter. En voksen på 178 cm bruger 125 cm på pisten; i parken er de meget kortere, så de går fri af rails og ski. */
export const LAENGDE = { kort: 1.0, barn: 0.86 };
const TOP = 0.036, // så langt stikker grebet op over det sted, det drejer om
  HAAND = 0.12, // og så langt nede slutter grebet, og skaftet begynder
  RAD = 0.007; // skaftets radius øverst

// ------------------------------------------------------------------ bevægelsen
/** Hvordan staven ligger i hånden. Fingrene peger mod -y, tommelen sidder på -z-siden, og x regnes ind mod håndfladen. */
const GREB = {
    punkt: [0.0265, -KNO - 0.008, -0.034], // drejepunktet, set fra håndleddet
    // Retningen mod spidsen: i ro, lavt over sneen, med hånden inde foran benene og med hånden på skien.
    // De er fundet ved at prøve alle retninger i hop, sving, rails og greb og tage dem, der oftest går fri af krop, ski og sne.
    hold: [
      [-0.05, -0.34, 1],
      [-0.16, 0.26, 0.95],
      [-0.52, 0.46, 0.72], // langs ydersiden af underarmen, som når man kører med stavene inde under armene
      [-0.17, -0.58, 1], // ud over kanten og væk fra ski og ben i alle greb
    ],
    blød: [40, 58], // fjederen: for og bag, ud og ind (1/s²)
    fast: [130, 130], // når hånden holder i skien, eller armen går stærkt, klemmer tommelen til
    daemp: [7, 16],
    kraft: [110, 260], // så hårdt kan fingrene højst dreje den (rad/s²)
    ud: [44 * DEG, 30 * DEG], // her er grebet drejet så langt i hånden, at fingrene strammer til
  },
  JAEVN = 0.018, // så mange sekunder bliver et ryk i hånden tværet ud over, to gange
  TRAEK = [28, 12], // hårdere kan armen ikke rive i staven (m/s²). Resten giver fingrene efter for
  VRID = [45, 18], // og hårdere kan hånden ikke slynge den rundt (rad/s²)
  FORUD = [0, 0.015, 0.03, 0.045], // er noget i vejen nu eller om så mange sekunder?
  TRO = [0.6, 0.4, 0.3, 0.2], // og så meget tæller hvert af dem
  GLID = 42, // så hurtigt glider staven fri og tilbage igen i billedet (1/s)
  MEST = 0.42; // og så langt kan den højst flyttes (rad)

const _q = new Quaternion(),
  _r = new Quaternion(),
  _v = V(),
  _w = V(),
  _u = V(),
  _x = V(),
  _y = V(),
  _z = V(),
  _a = V(),
  _n = V(),
  _d = V(),
  _o = V(),
  _f = V(),
  _g = V(),
  _m = V(),
  _t = V(),
  _k = V(),
  _akse = V(),
  NED = V(0, -1, 0),
  EN = V(1, 1, 1),
  NUL = [0, 0, 0];

/** Drejer v om aksen w med vinklen |w| · t. */
function drejet(v, w, t) {
  const l = w.length();
  return l * Math.abs(t) < 1e-7 ? v : v.applyAxisAngle(_akse.copy(w).divideScalar(l), l * t);
}
/** Afstanden fra et punkt til en kasse om nul med de halve sider w, h og l. Under 0 er inde i den. */
const GYLDEN = 0.618034,
  kasse = (x, y, z, w, h, l) => {
    const a = Math.abs(x) - w,
      b = Math.abs(y) - h,
      c = Math.abs(z) - l;
    if (a <= 0 && b <= 0 && c <= 0) return Math.max(a, b, c);
    return Math.sqrt((a > 0 ? a * a : 0) + (b > 0 ? b * b : 0) + (c > 0 ? c * c : 0));
  };

/** Én stavs tilstand: retningen mod spidsen og farten i hånden, begge set fra hånden. Så følger den hånden af sig selv, og kun svinget regnes. */
class Stav {
  constructor(i) {
    this.i = i;
    this.del = 5 + i * 2;
    this.a0 = V(); // drejepunktet i forrige billede og i dette
    this.a1 = V();
    this.q0 = new Quaternion();
    this.q1 = new Quaternion();
    this.va = V(); // håndens fart og drejning i dette billede
    this.wa = V();
    this.vis = V(0, -1, 0); // retningen, der tegnes
    this.h = V(0, -1, 0);
    this.r = V();
    this.f1 = V(); // håndens fart, jævnet én og to gange
    this.f2 = V();
    this.w1 = V(); // og dens drejning
    this.w2 = V();
    this.d = V(); // retning og fart i verdens retninger, mens et skridt regnes
    this.w = V();
    this.u = V(); // og den retning, hånden holder staven i
    this.v = [0, 0, 0]; // hvor meget hver af de tre andre retninger gælder: lavt, foran, ved skien
    this.lavt0 = this.lavt1 = 0;
    this.ret = V(); // så langt er staven drejet i billedet for at gå fri: akse gange vinkel, set fra hånden
    this.retV = V(); // og farten i det
    this.maal = V(); // den drejning, den er på vej mod
    this.rest = 0;
    this.nye = 0; // 0 = skal begynde forfra, 1 = står klar, 2 = i gang
    this.spor = [this.h, this.r, this.f1, this.f2, this.w1, this.w2]; // det, der løber videre fra skridt til skridt
    this.gem = this.spor.map(() => V());
  }
}

/** Begge stave: bevægelse og net. */
export class Stave {
  constructor() {
    this.S = [new Stav(0), new Stav(1)];
    this.led = new Float64Array(14); // de tegnede staves sted og drejning, ligesom kroppens dele
    this.type = 'ingen';
    this.p0 = V(); // bækkenet i forrige billede og i dette
    this.p1 = V();
    this.o0 = new Quaternion();
    this.o1 = new Quaternion();
    this.tau = 0; // så langt frem i tiden ser #fri lige nu
    this.lim = false; // prøven kan lime dem fast til hånden og se, hvor meget bevægelsen betyder
  }
  /** Laver stavene til et sæt tøj. lod = riderview.js's måde at have en fin og en grov udgave på, P = stavene i sættet (looks.js). */
  byg(R, lod, sk, segs, sh, P, look) {
    this.saet(sk, segs, sh, P.type, [0.03 + 0.03 * (look.jacket.fit ?? 1), 0.035 + 0.045 * (look.pants.fit ?? 1)]);
    this.mat ??= stavMateriale(P);
    for (const s of this.S) {
      s.net = lod((grov) => stavnet(P.type, grov), this.mat);
      s.net.matrixAutoUpdate = false;
      s.net.onBeforeRender = (r, _, kam) => {
        if (kam.isPerspectiveCamera)
          this.mat.userData.u.uPix.value =
            (kam.projectionMatrix.elements[5] * (r.getRenderTarget() ?? r.domElement).height) / 2;
      };
      R.add(s.net);
    }
    return this;
  }
  farver(P) {
    this.mat.userData.farver(P);
  }
  /** sk = kroppens mål, segs = skiens stykker, sh = skiens form, loes = hvor langt tøjet står ud fra kroppen: [overdel, bukser]. */
  saet(sk, segs, sh, type, loes = [0.05, 0.06]) {
    this.type = type;
    this.L = (LAENGDE[type] ?? LAENGDE.kort) - TOP;
    const o = -sk.fore / 2;
    for (const s of this.S) {
      const m = s.i ? -1 : 1; // håndfladens side
      s.punkt = V(m * GREB.punkt[0], o + GREB.punkt[1], GREB.punkt[2]);
      s.hold = GREB.hold.map(([x, y, z]) => V(m * x, y, z).normalize());
      s.nye = 0;
    }
    // Kroppen som kapsler: [del, a, b, hård radius, tøjets tykkelse uden på]. Tøjet er blødt, kroppen er ikke.
    const K = bodyCapsules(sk, false).map((c) => ({
      del: c.part,
      a: c.a,
      b: c.b,
      r: c.r,
      m: c.part > 7 ? loes[1] : c.part > 3 ? 0.03 : loes[0],
    }));
    K.push({ del: 3, a: V(0, 0.03, 0.01), b: V(0, 0.05, 0.01), r: 0.135, m: 0.02 });
    for (const del of [10, 13])
      K.push(
        { del, a: V(0, -0.022, -0.1), b: V(0, -0.022, 0.105), r: 0.056, m: 0.02 },
        { del, a: V(0, 0, 0.03), b: V(0, 0.1, 0.025), r: 0.06, m: 0.03 },
      );
    this.K = K;
    this.k0 = new Float64Array(K.length * 6);
    this.k1 = new Float64Array(K.length * 6);
    // Skien: fem flade stykker til hver, og et skråt i hver ende, hvor den rejser sig
    const bred = (z) =>
        (sh.waist + ((z < 0 ? sh.tip : sh.tail) - sh.waist) * Math.min(1, Math.abs(z) / (0.42 * sh.length)) ** 2) / 2,
      flad = 0.4 * sh.length;
    this.B = [0, 1].flatMap((i) =>
      segs.flatMap((g, j) => {
        const del = 14 + i * 5 + j,
          w = bred(g.zc) + 0.004,
          s = Math.sign(g.zc),
          inde = Math.abs(g.zc) - g.len / 2,
          op = s < 0 ? 0.085 : 0.06,
          ud = sh.length / 2 - flad;
        if (j % 4) return [{ del, w, l: g.len / 2, p: V(0, -0.002, 0), y: V(0, 1, 0), z: V(0, 0, 1) }];
        return [
          {
            del,
            w,
            l: (flad - inde) / 2,
            p: V(0, -0.002, (s * (inde + flad)) / 2 - g.zc),
            y: V(0, 1, 0),
            z: V(0, 0, 1),
          },
          {
            del,
            w,
            l: Math.hypot(ud, op) / 2,
            p: V(0, op / 2, s * (flad + ud / 2) - g.zc),
            y: V(0, ud, -s * op).normalize(),
            z: V(0, s * op, ud).normalize(),
          },
        ];
      }),
    );
    for (const b of this.B) ((b.h = 0.011), (b.ud = Math.hypot(b.w, b.l)));
    this.b0 = new Float64Array(this.B.length * 12);
    this.b1 = new Float64Array(this.B.length * 12);
  }

  #haand(s, S) {
    const e = s.del * 7;
    s.q1.set(S[e + 3], S[e + 4], S[e + 5], S[e + 6]);
    s.a1.copy(s.punkt).applyQuaternion(s.q1);
    s.a1.x += S[e];
    s.a1.y += S[e + 1];
    s.a1.z += S[e + 2];
  }
  /** Kroppen og skiene i dette billede. */
  #former(S) {
    this.p0.copy(this.p1);
    this.o0.copy(this.o1);
    this.p1.set(S[0], S[1], S[2]);
    this.o1.set(S[3], S[4], S[5], S[6]);
    [this.k0, this.k1] = [this.k1, this.k0];
    [this.b0, this.b1] = [this.b1, this.b0];
    const { K, B, k1, b1 } = this;
    for (let i = 0; i < K.length; i++) {
      const c = K[i],
        e = c.del * 7;
      _q.set(S[e + 3], S[e + 4], S[e + 5], S[e + 6]);
      _v.copy(c.a).applyQuaternion(_q);
      _w.copy(c.b).applyQuaternion(_q);
      k1[i * 6] = S[e] + _v.x;
      k1[i * 6 + 1] = S[e + 1] + _v.y;
      k1[i * 6 + 2] = S[e + 2] + _v.z;
      k1[i * 6 + 3] = S[e] + _w.x;
      k1[i * 6 + 4] = S[e + 1] + _w.y;
      k1[i * 6 + 5] = S[e + 2] + _w.z;
    }
    for (let i = 0; i < B.length; i++) {
      const c = B[i],
        e = c.del * 7,
        n = i * 12;
      _q.set(S[e + 3], S[e + 4], S[e + 5], S[e + 6]);
      _v.copy(c.p).applyQuaternion(_q);
      b1[n] = S[e] + _v.x;
      b1[n + 1] = S[e + 1] + _v.y;
      b1[n + 2] = S[e + 2] + _v.z;
      _x.set(1, 0, 0)
        .applyQuaternion(_q)
        .toArray(b1, n + 3);
      _x.copy(c.y)
        .applyQuaternion(_q)
        .toArray(b1, n + 6);
      _x.copy(c.z)
        .applyQuaternion(_q)
        .toArray(b1, n + 9);
    }
  }

  /**
   * dt = spiltid siden sidst, frisk = kroppen er lige sat et nyt sted. grab = holder hånden i skien? jord(x, z) = sneens højde.
   * dt = 0 rører ikke ved bevægelsen, og efter et hop i tiden begynder stavene i ro i den stilling, de ville hænge i.
   */
  step(S, dt, { g = 9.81, wind = NUL, grab = NUL, jord = null, frisk = false } = {}) {
    const ny = frisk || !(dt >= 0 && dt <= 0.12);
    this.#former(S);
    this.svaev = jord ? blødt(0.1, 0.4, Math.min(S[113] - jord(S[112], S[114]), S[148] - jord(S[147], S[149]))) : 0; // er begge ski i luften?
    for (const s of this.S) {
      s.a0.copy(s.a1);
      s.q0.copy(s.q1);
      this.#haand(s, S);
      s.lavt0 = s.lavt1;
      s.lavt1 = jord ? blødt(0.85, 0.5, s.a1.y - jord(s.a1.x, s.a1.z)) : 0;
      if (ny || !s.nye || s.a0.distanceTo(s.a1) > 2.5) {
        this.#start(s, g, jord, grab[s.i]);
        continue;
      }
      if (this.lim) {
        s.vis.copy(s.hold[0]).applyQuaternion(s.q1);
        continue;
      }
      if (dt < 1e-4) {
        // tiden står stille: staven følger bare med, hvis hånden er flyttet
        _q.copy(s.q0).conjugate().premultiply(s.q1);
        s.vis.applyQuaternion(_q);
        continue;
      }
      _q.copy(s.q0).conjugate().premultiply(s.q1); // håndens drejning siden sidst
      const l = Math.hypot(_q.x, _q.y, _q.z),
        a = l > 1e-9 ? (2 * Math.atan2(l, Math.abs(_q.w)) * (_q.w < 0 ? -1 : 1)) / (l * dt) : 0;
      s.wa.set(_q.x * a, _q.y * a, _q.z * a);
      s.va.copy(s.a1).sub(s.a0).divideScalar(dt);
      if (s.nye === 1) {
        // andet billede efter en ny start: hånden har hele tiden haft den fart
        s.f1.copy(s.va);
        s.f2.copy(s.va);
        s.w1.copy(s.wa);
        s.w2.copy(s.wa);
        s.nye = 2;
      }
      s.rest += dt;
      const n = Math.floor(s.rest / H + 1e-9),
        t0 = dt - s.rest;
      s.rest = Math.max(0, s.rest - n * H);
      for (let j = 1; j <= n; j++) {
        const t = clamp((t0 + j * H) / dt, 0, 1);
        this.#skridt(s, H, t, dt, g, wind, jord, grab[s.i]);
      }
      // Resten af skridtet regnes kun til billedet
      for (let k = 0; k < 6; k++) s.gem[k].copy(s.spor[k]);
      const [v0, v1, v2] = s.v;
      this.#skridt(s, s.rest, 1, dt, g, wind, jord, grab[s.i]);
      for (let k = 0; k < 6; k++) s.spor[k].copy(s.gem[k]);
      s.v = [v0, v1, v2];
      // Staven glider mod den drejning, der får den fri. Den er kritisk dæmpet, så den hverken hopper ind eller ud eller svinger over
      this.#undvig(s, dt, jord, _m);
      const N = Math.max(1, Math.round(dt / H)),
        k = Math.exp((-GLID * dt) / N);
      for (let j = 1; j <= N; j++) {
        _o.copy(s.maal).lerp(_m, j / N); // målet flytter sig jævnt siden sidste billede, så banen er ens ved alle billedhastigheder
        _f.copy(s.ret).sub(_o);
        _g.copy(s.retV).addScaledVector(_f, GLID);
        s.ret
          .copy(_f)
          .addScaledVector(_g, dt / N)
          .multiplyScalar(k)
          .add(_o);
        s.retV.addScaledVector(_g, (-GLID * dt) / N).multiplyScalar(k);
      }
      s.maal.copy(_m);
      drejet(s.vis.copy(s.d), _f.copy(s.ret).applyQuaternion(s.q1), 1);
    }
    this.#tegn();
  }

  /**
   * Er noget i vejen for svinget nu eller lige om lidt? ud = den drejning, set fra hånden, der får staven fri. Hånd, krop og ski antages at fortsætte, som de bevægede sig siden sidste billede.
   * Tidspunkterne lægges sammen. Noget, der bliver liggende, tæller fuldt, men en ski, der farer tværs igennem, peger skiftevis til hver side og flytter næsten ikke staven.
   */
  #undvig(s, dt, jord, ud) {
    ud.set(0, 0, 0);
    let mest = 0;
    for (let i = 0; i < FORUD.length; i++) {
      const tau = (this.tau = FORUD[i]),
        t = 1 + tau / dt;
      _a.copy(s.a0).lerp(s.a1, t);
      drejet(_t.copy(s.d), _k.copy(s.wa).add(s.w), tau); // så langt er svinget nået til den tid
      this.#fri(s, _k.copy(_t), jord, t);
      const v = Math.min(_t.angleTo(_k), MEST);
      if (v < 1e-4) continue;
      mest = Math.max(mest, v);
      _o.crossVectors(_t, _k).normalize();
      drejet(_o, s.wa, -tau); // set fra hånden, som den vender til den tid
      ud.addScaledVector(_o, v * TRO[i]);
    }
    if (mest) ud.clampLength(0, mest).applyQuaternion(_q.copy(s.q1).conjugate());
  }

  /** Hvor er hånden? Lavt over sneen, inde foran kroppen eller på vej ned til skien. Så når staven at komme på plads, før der er noget i vejen. */
  #sted(s, t, h, grab) {
    const { B, b0, b1, svaev } = this;
    _v.copy(_a).sub(_o.copy(this.p0).lerp(this.p1, t)).applyQuaternion(_r.copy(this.o0).slerp(this.o1, t).conjugate()); // hånden set fra bækkenet
    const foran = blødt(0.27, 0.13, s.i ? _v.x : -_v.x) * blødt(-0.45, -0.28, _v.y);
    let m = grab ? 0 : 1;
    for (let i = 0; i < B.length && m; i++) {
      const c = B[i],
        e = i * 12,
        x = _a.x - lerp(b0[e], b1[e], t),
        y = _a.y - lerp(b0[e + 1], b1[e + 1], t),
        z = _a.z - lerp(b0[e + 2], b1[e + 2], t);
      if (x * x + y * y + z * z > (0.6 + c.ud) ** 2) continue;
      const i3 = (k) => x * b1[e + k] + y * b1[e + k + 1] + z * b1[e + k + 2];
      m = Math.min(m, kasse(i3(3), i3(6), i3(9), c.w, c.h, c.l));
    }
    const k = 1 - Math.exp(-h * 24);
    s.v[0] += (lerp(s.lavt0, s.lavt1, t) - s.v[0]) * k;
    s.v[1] += (foran - s.v[1]) * k;
    s.v[2] += (blødt(lerp(0.3, 0.6, svaev), lerp(0.12, 0.2, svaev), m) - s.v[2]) * k; // i luften er hånden kun så langt nede, når den er på vej ned for at gribe
  }
  /** Retningen, hånden holder staven i lige nu, set fra hånden. */
  #hold(s, ud) {
    ud.copy(s.hold[0]);
    for (let k = 0; k < 3; k++) if (s.v[k] > 1e-4) ud.lerp(s.hold[k + 1], s.v[k]); // den sidste vinder
    return ud.normalize();
  }

  /** Ny start: lad staven falde til ro i den stilling, hånden har. */
  #start(s, g, jord, grab) {
    s.a0.copy(s.a1);
    s.q0.copy(s.q1);
    this.k0.set(this.k1);
    this.b0.set(this.b1);
    this.p0.copy(this.p1);
    this.o0.copy(this.o1);
    for (const v of [s.va, s.wa, s.r, s.f1, s.f2, s.w1, s.w2, s.ret, s.retV]) v.set(0, 0, 0);
    s.rest = this.tau = 0;
    _a.copy(s.a1);
    this.#sted(s, 1, 9, grab);
    this.#hold(s, s.h);
    s.vis.copy(s.h).applyQuaternion(s.q1);
    s.nye = 1;
    if (this.lim) return;
    for (let j = 0; j < 200; j++) {
      this.#skridt(s, H * 2, 1, 1, g, NUL, jord, grab);
      s.r.multiplyScalar(0.95);
    }
    s.r.set(0, 0, 0);
    this.#fri(s, s.vis.copy(s.d), jord, 1);
    const v = Math.min(s.vis.angleTo(s.d), MEST);
    if (v > 1e-4) s.ret.crossVectors(s.d, s.vis).normalize().multiplyScalar(v);
    s.maal.copy(s.ret.applyQuaternion(_q.copy(s.q1).conjugate()));
  }

  /** Ét skridt på h sekunder. t = hvor langt inde i billedet (0-1), T = billedets længde. */
  #skridt(s, h, t, T, g, wind, jord, grab) {
    const { d, w, u } = s,
      ell = 0.71 * this.L, // så langt nede ligger det punkt, staven svinger som
      e = 1 - Math.exp(-h / JAEVN);
    _a.copy(s.a0).lerp(s.a1, t);
    _q.copy(s.q0).slerp(s.q1, t);
    d.copy(s.h).applyQuaternion(_q);
    w.copy(s.r).applyQuaternion(_q);
    if (h > 1e-5) {
      this.#sted(s, t, h, grab);
      const f = Math.max(s.v[2], clamp((s.w2.length() - 4) / 9, 0, 1)); // når hånden holder i skien, eller armen går stærkt, klemmer tommelen til
      // Tyngden, som staven føler den, når hånden selv flytter sig. Et ryk i armen bliver til et blødt træk
      s.f1.lerp(s.va, e);
      _v.copy(s.f2);
      s.f2.lerp(s.f1, e);
      _v.sub(s.f2).divideScalar(h);
      _v.multiplyScalar(1 / Math.sqrt(1 + _v.lengthSq() / lerp(TRAEK[0], TRAEK[1], f) ** 2));
      _v.y -= g;
      // luften trykker på skaftet
      _y.set(wind[0] - s.f2.x, wind[1] - s.f2.y, wind[2] - s.f2.z);
      _v.addScaledVector(_y, Math.min(0.022 * _y.length(), 0.8));
      w.addScaledVector(_w.crossVectors(d, _v), h / ell);
      // Når hånden begynder at dreje, bliver staven lidt bagefter, og når den drejer rundt, vil spidsen udad
      s.w1.lerp(s.wa, e);
      _v.copy(s.w2);
      s.w2.lerp(s.w1, e);
      _v.sub(s.w2).divideScalar(h);
      _v.addScaledVector(_w.crossVectors(d, s.w2), -s.w2.dot(d));
      w.addScaledVector(_v, h / Math.sqrt(1 + _v.lengthSq() / lerp(VRID[0], VRID[1], f) ** 2));
      // Fjederen mod den retning, hånden holder den i. For og bag drejer om håndens x, ud og ind om z
      this.#hold(s, u).applyQuaternion(_q);
      _x.set(1, 0, 0).applyQuaternion(_q);
      _x.addScaledVector(u, -_x.dot(u)).normalize();
      _z.crossVectors(u, _x);
      _w.crossVectors(d, u);
      const sn = _w.length(),
        vin = sn > 1e-6 ? Math.atan2(sn, d.dot(u)) / sn : 1,
        ex = _w.dot(_x) * vin,
        el = _w.dot(_z) * vin,
        st = 1 + 4 * ((ex / GREB.ud[0]) ** 2 + (el / GREB.ud[1]) ** 2),
        fx = ex * lerp(GREB.blød[0], GREB.fast[0], f) * st,
        fz = el * lerp(GREB.blød[1], GREB.fast[1], f) * st,
        k = h / (1 + Math.hypot(fx, fz) / lerp(GREB.kraft[0], GREB.kraft[1], f));
      w.addScaledVector(_x, fx * k).addScaledVector(_z, fz * k);
      w.multiplyScalar(Math.exp(-(lerp(GREB.daemp[0], GREB.daemp[1], f) + 1.2 * w.length()) * h)); // fingrene dæmper
      this.#puder(s, h, t, T, jord);
      w.addScaledVector(d, -w.dot(d));
      d.addScaledVector(_w.crossVectors(w, d), h).normalize();
    }
    _q.copy(s.q0).slerp(s.q1, t).conjugate();
    s.h.copy(d).applyQuaternion(_q);
    s.r.copy(w).applyQuaternion(_q);
  }

  /** Stedet this.l på skaftet er tæt på noget. n = retningen væk fra det, luft = afstanden, ind = hvor hurtigt det kommer mod staven. Laget på m meter uden på giver blødt efter. */
  #pude(s, n, luft, ind, m, h) {
    if (luft >= m) return;
    const { d, w } = s,
      l = this.l,
      u = _y.copy(w).add(s.wa).cross(d).dot(n) * l - ind, // under 0 er på vej ind i det
      a = clamp(420 * (m - luft) - 34 * u * Math.min(1, 1 - luft / m), 0, 90);
    w.addScaledVector(_w.crossVectors(d, n), (a * h * l) / (l * l + 0.03)); // tæt på hånden har et skub næsten ingen vægtstang
  }

  /** Hvor tæt kommer skaftet på kapsel i, hvis det peger i retningen d? Svaret er luften imellem i meter. Stedet på skaftet lægges i this.l og retningen væk i _n. */
  #kapsel(i, t, d, syn) {
    const { k0, k1, L } = this,
      e = i * 6,
      px = lerp(k0[e], k1[e], t) - _a.x,
      py = lerp(k0[e + 1], k1[e + 1], t) - _a.y,
      pz = lerp(k0[e + 2], k1[e + 2], t) - _a.z,
      ux = lerp(k0[e + 3], k1[e + 3], t) - _a.x - px,
      uy = lerp(k0[e + 4], k1[e + 4], t) - _a.y - py,
      uz = lerp(k0[e + 5], k1[e + 5], t) - _a.z - pz,
      r = this.K[i].r + RAD,
      // de to punkter, hvor skaftet og kapslens midterlinje er tættest på hinanden
      uu = ux * ux + uy * uy + uz * uz,
      du = d.x * ux + d.y * uy + d.z * uz,
      dp = d.x * px + d.y * py + d.z * pz,
      up = ux * px + uy * py + uz * pz,
      det = uu - du * du;
    let l = det > 1e-9 ? clamp((dp * uu - du * up) / det, 0, L) : 0.5 * L,
      m = clamp((l * du - up) / uu, 0, 1);
    l = clamp(dp + m * du, HAAND, L); // stykket inde i hånden tæller ikke med
    m = clamp((l * du - up) / uu, 0, 1);
    const nx = d.x * l - px - m * ux,
      ny = d.y * l - py - m * uy,
      nz = d.z * l - pz - m * uz,
      D = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (D > r + syn || D < 1e-6) return 1;
    _n.set(nx / D, ny / D, nz / D);
    this.l = l;
    this.m = m;
    return D - r;
  }
  /** De tre retninger for et stykke af skien til tiden t lægges i _x, _y og _z. */
  #akser(e, t) {
    const { b0, b1 } = this;
    _x.set(lerp(b0[e + 3], b1[e + 3], t), lerp(b0[e + 4], b1[e + 4], t), lerp(b0[e + 5], b1[e + 5], t)).normalize();
    _y.set(lerp(b0[e + 6], b1[e + 6], t), lerp(b0[e + 7], b1[e + 7], t), lerp(b0[e + 8], b1[e + 8], t)).normalize();
    _z.set(lerp(b0[e + 9], b1[e + 9], t), lerp(b0[e + 10], b1[e + 10], t), lerp(b0[e + 11], b1[e + 11], t)).normalize();
  }
  /** Det samme for et stykke af en ski. */
  #plade(i, t, d, syn) {
    const { b0, b1, L } = this,
      c = this.B[i],
      e = i * 12,
      px = _a.x - lerp(b0[e], b1[e], t),
      py = _a.y - lerp(b0[e + 1], b1[e + 1], t),
      pz = _a.z - lerp(b0[e + 2], b1[e + 2], t),
      lm = clamp(-px * d.x - py * d.y - pz * d.z, HAAND, L);
    if (Math.hypot(px + d.x * lm, py + d.y * lm, pz + d.z * lm) > c.ud + syn + RAD) return 1;
    this.#akser(e, t);
    // skaftet i pladens egne retninger
    const ax = px * _x.x + py * _x.y + pz * _x.z,
      ay = px * _y.x + py * _y.y + pz * _y.z,
      az = px * _z.x + py * _z.y + pz * _z.z,
      dx = d.dot(_x),
      dy = d.dot(_y),
      dz = d.dot(_z),
      til = (l) => kasse(ax + dx * l, ay + dy * l, az + dz * l, c.w, c.h, c.l);
    // Afstanden til en kasse har kun ét lavt sted hen ad en ret linje. Snævr ind om det
    let p = HAAND,
      q = L,
      m1 = q - GYLDEN * (q - p),
      m2 = p + GYLDEN * (q - p),
      f1 = til(m1),
      f2 = til(m2);
    for (let k = 0; k < 14; k++)
      if (f1 < f2) ((q = m2), (m2 = m1), (f2 = f1), (m1 = q - GYLDEN * (q - p)), (f1 = til(m1)));
      else ((p = m1), (m1 = m2), (f1 = f2), (m2 = p + GYLDEN * (q - p)), (f2 = til(m2)));
    const fl = til(L), // ofte er det spidsen selv
      fm = Math.min(f1, f2),
      l = fl <= fm ? L : f1 < f2 ? m1 : m2,
      luft = Math.min(fl, fm) - RAD;
    if (luft > syn) return 1;
    const x = ax + dx * l,
      y = ay + dy * l,
      z = az + dz * l,
      ux = Math.abs(x) - c.w,
      uy = Math.abs(y) - c.h,
      uz = Math.abs(z) - c.l;
    if (ux > 0 || uy > 0 || uz > 0)
      _n.set(0, 0, 0)
        .addScaledVector(_x, Math.max(0, ux) * Math.sign(x))
        .addScaledVector(_y, Math.max(0, uy) * Math.sign(y))
        .addScaledVector(_z, Math.max(0, uz) * Math.sign(z))
        .normalize();
    else if (ux > uy) _n.copy(_x).multiplyScalar(x < 0 ? -1 : 1);
    else _n.copy(_y).multiplyScalar(y < 0 ? -1 : 1);
    this.l = l;
    return luft;
  }

  /**
   * Går skaftet gennem stykke i af skien, bliver retningen d drejet den mindste vinkel, der får det fri: op, ned eller ud over en af kanterne.
   * Bruges kun til billedet. I luften farer skien forbi, og den er så tynd, at staven ellers kunne blive hængende på den forkerte side.
   */
  #fraSki(d, i, t) {
    const { b0, b1 } = this,
      c = this.B[i],
      e = i * 12,
      px = _a.x - lerp(b0[e], b1[e], t),
      py = _a.y - lerp(b0[e + 1], b1[e + 1], t),
      pz = _a.z - lerp(b0[e + 2], b1[e + 2], t),
      lm = clamp(-px * d.x - py * d.y - pz * d.z, HAAND, this.L);
    if (Math.hypot(px + d.x * lm, py + d.y * lm, pz + d.z * lm) > c.ud + 0.02) return false;
    this.#akser(e, t);
    const w = c.w + RAD + 0.001,
      h = c.h + RAD + 0.001,
      ax = px * _x.x + py * _x.y + pz * _x.z,
      ay = px * _y.x + py * _y.y + pz * _y.z,
      az = px * _z.x + py * _z.y + pz * _z.z,
      dx = d.dot(_x),
      dy = d.dot(_y),
      dz = d.dot(_z);
    // stykket af skaftet, der er inde i kassen
    let p = HAAND,
      q = this.L;
    for (let k = 0; k < 3; k++) {
      const o = k ? (k > 1 ? az : ay) : ax,
        r = k ? (k > 1 ? dz : dy) : dx,
        b = k ? (k > 1 ? c.l : h) : w;
      if (Math.abs(r) < 1e-7) {
        if (Math.abs(o) > b) return false;
        continue;
      }
      const u = (-b - o) / r,
        v = (b - o) / r;
      p = Math.max(p, Math.min(u, v));
      q = Math.min(q, Math.max(u, v));
    }
    if (p >= q) return false;
    // stykket, der ligger over eller under pladen, når højden ikke tælles med: hele det skal op eller ned, hvis den vej vælges
    let a = HAAND,
      b = this.L;
    for (let k = 0; k < 2; k++) {
      const o = k ? az : ax,
        r = k ? dz : dx,
        g = k ? c.l : w;
      if (Math.abs(r) < 1e-7) continue;
      a = Math.max(a, Math.min((-g - o) / r, (g - o) / r));
      b = Math.min(b, Math.max((-g - o) / r, (g - o) / r));
    }
    const fy = Math.sqrt(Math.max(0.01, 1 - dy * dy)),
      fx = Math.sqrt(Math.max(0.01, 1 - dx * dx)),
      op = Math.max((h - ay - dy * a) / a, (h - ay - dy * b) / b) / fy,
      ned = Math.max((h + ay + dy * a) / a, (h + ay + dy * b) / b) / fy,
      hoejre = Math.max((w - ax - dx * p) / p, (w - ax - dx * q) / q) / fx,
      venstre = Math.max((w + ax + dx * p) / p, (w + ax + dx * q) / q) / fx,
      m = Math.min(op, ned, hoejre, venstre),
      ud = m === op || m === ned ? _y : _x;
    ud.addScaledVector(d, -d.dot(ud)).normalize();
    d.addScaledVector(ud, Math.tan(Math.min(m, 0.6)) * (m === op || m === hoejre ? 1 : -1)).normalize();
    return true;
  }

  /** Luften mellem spidsen og sneen. Spidsen må stikke 1 cm i, og ligger staven fladt, hviler den på trinsen. */
  #sne(d, jord, syn) {
    const L = this.L,
      x = _a.x + d.x * L,
      z = _a.z + d.z * L,
      y = jord(x, z),
      fri = Math.max(-0.01, 0.026 * Math.sqrt(Math.max(0, 1 - d.y * d.y)) + 0.055 * d.y),
      op = _a.y + d.y * L - y - fri;
    if (op > syn) return 1;
    _n.set(jord(x - 0.06, z) - y, 0.06, jord(x, z - 0.06) - y).normalize();
    this.l = L;
    return op * _n.y;
  }

  /** Krop, ski og sne skubber blødt til staven i skridtet på h sekunder. */
  #puder(s, h, t, T, jord) {
    const { K, k0, k1, B, b0, b1 } = this,
      { d, w } = s,
      ax = s.a1.x - s.a0.x,
      ay = s.a1.y - s.a0.y,
      az = s.a1.z - s.a0.z;
    for (let i = 0; i < K.length; i++) {
      if (K[i].del === s.del) continue; // hånden, der holder den
      const luft = this.#kapsel(i, t, d, K[i].m);
      if (luft >= K[i].m) continue;
      // kapslens egen fart i forhold til drejepunktet
      const e = i * 6,
        m = this.m,
        vx = (k1[e] - k0[e]) * (1 - m) + (k1[e + 3] - k0[e + 3]) * m - ax,
        vy = (k1[e + 1] - k0[e + 1]) * (1 - m) + (k1[e + 4] - k0[e + 4]) * m - ay,
        vz = (k1[e + 2] - k0[e + 2]) * (1 - m) + (k1[e + 5] - k0[e + 5]) * m - az;
      this.#pude(s, _n, luft, (vx * _n.x + vy * _n.y + vz * _n.z) / T, K[i].m, h);
    }
    // I luften farer skien så hurtigt forbi, at den ikke når at skubbe til noget
    for (let i = 0; i < B.length && this.svaev < 0.5; i++) {
      const luft = this.#plade(i, t, d, 0.03);
      if (luft >= 0.03) continue;
      const e = i * 12,
        vx = b1[e] - b0[e] - ax,
        vy = b1[e + 1] - b0[e + 1] - ay,
        vz = b1[e + 2] - b0[e + 2] - az;
      this.#pude(s, _n, luft, (vx * _n.x + vy * _n.y + vz * _n.z) / T, 0.03, h);
    }
    if (!jord) return;
    const op = this.#sne(d, jord, 0.015);
    if (op >= 0.015) return;
    this.#pude(s, _n, op, -s.va.dot(_n), 0.015, h);
    if (op < 0.004) {
      // sneen bremser spidsen
      _y.copy(w).add(s.wa).cross(d).multiplyScalar(this.L).add(s.va);
      _y.addScaledVector(_n, -_y.dot(_n));
      const f = _y.length();
      if (f > 1e-3) w.addScaledVector(_w.crossVectors(d, _y), -Math.min(1, (1.6 * h) / f) / this.L);
    }
  }

  /**
   * Så dybt må stedet this.l på skaftet ligge i kapsel i. Presser hånden selv ind i låret og bukserne, gør staven det også lige ved hånden.
   * Ellers skulle den dreje over 40 grader på et øjeblik for at komme ud af et ben, hånden sidder i.
   */
  #dybt(s, i, t) {
    const v = blødt(0.42, 0.14, this.l);
    if (v <= 0) return 0;
    const { k0, k1 } = this,
      e = i * 6;
    _g.set(lerp(k0[e], k1[e], t), lerp(k0[e + 1], k1[e + 1], t), lerp(k0[e + 2], k1[e + 2], t));
    _f.set(lerp(k0[e + 3], k1[e + 3], t), lerp(k0[e + 4], k1[e + 4], t), lerp(k0[e + 5], k1[e + 5], t)).sub(_g);
    let m = 0;
    for (let k = 0; k < 3; k++) {
      // håndled, midten af hånden og knoerne
      _o.set(-s.punkt.x, (-k * KNO) / 2 - GREB.punkt[1], -s.punkt.z).applyQuaternion(s.q1);
      drejet(_o, s.wa, this.tau).add(_a).sub(_g);
      const u = clamp(_o.dot(_f) / (_f.lengthSq() || 1e-9), 0, 1);
      m = Math.max(m, this.K[i].r - _o.addScaledVector(_f, -u).length());
    }
    return m > 0 ? (m + 0.012) * v : 0;
  }
  /** Drejer retningen d den mindste vinkel, der får stedet this.l på skaftet dybt nok ud i retningen _n. */
  #ud(d, dyb) {
    const nd = _n.dot(d),
      l2 = Math.max(0.02, 1 - nd * nd);
    d.addScaledVector(_y.copy(_n).addScaledVector(d, -nd), Math.min(dyb / this.l, 0.3) / l2).normalize();
  }
  /** Går skaftet gennem noget til tiden t, bliver retningen d drejet fri. Kun til billedet: svinget regner videre, som om intet var hændt, så staven aldrig bliver hængende på en forkert side. */
  #fri(s, d, jord, t) {
    const { K, B } = this;
    _d.copy(d);
    for (let k = 0; k < 8; k++) {
      let ramt = false;
      for (let i = 0; i < K.length; i++) {
        if (K[i].del === s.del) continue;
        const luft = this.#kapsel(i, t, d, 0);
        if (luft >= -1e-4) continue;
        const dyb = -luft - this.#dybt(s, i, t);
        if (dyb > 1e-4) (this.#ud(d, dyb), (ramt = true));
      }
      for (let i = 0; i < B.length; i++) ramt = this.#fraSki(d, i, t) || ramt;
      if (jord) {
        const op = this.#sne(d, jord, 0);
        if (op < -1e-4) (this.#ud(d, -op), (ramt = true));
      }
      if (!ramt) return;
    }
    // Klemt inde mellem flere ting: prøv ringe af retninger, til én er fri, og gå så tæt på den oprindelige som muligt
    _x.set(1, 0, 0).applyQuaternion(s.q1);
    _x.addScaledVector(_d, -_x.dot(_d)).normalize();
    const x = _x.clone(),
      y = V().crossVectors(_d, x);
    for (let r = 1; r < 9; r++)
      for (let k = 0; k < 16; k++) {
        const v = (k * Math.PI) / 8,
          til = (a) =>
            d
              .copy(_d)
              .multiplyScalar(Math.cos(a))
              .addScaledVector(x, Math.sin(a) * Math.cos(v))
              .addScaledVector(y, Math.sin(a) * Math.sin(v));
        if (!this.#ren(s, til(r * 0.17), jord, t)) continue;
        let p = (r - 1) * 0.17,
          q = r * 0.17;
        for (let j = 0; j < 5; j++) this.#ren(s, til((p + q) / 2), jord, t) ? (q = (p + q) / 2) : (p = (p + q) / 2);
        til(q);
        return;
      }
    d.copy(_d);
  }
  /** Er retningen d fri for det hele til tiden t? */
  #ren(s, d, jord, t) {
    for (let i = 0; i < this.K.length; i++) {
      if (this.K[i].del === s.del) continue;
      const luft = this.#kapsel(i, t, d, 0);
      if (luft < -0.002 && -luft - this.#dybt(s, i, t) > 0.002) return false;
    }
    for (let i = 0; i < this.B.length; i++) if (this.#plade(i, t, d, 0) < -0.002) return false;
    return !jord || this.#sne(d, jord, 0) > -0.005;
  }

  // ---------------------------------------------------------------- nettet
  /** Sætter nettene efter den tegnede retning. */
  #tegn() {
    for (const s of this.S) {
      const o = s.net;
      if (!o) continue;
      // staven drejer om sig selv med hånden
      _u.copy(s.hold[0]).applyQuaternion(s.q1);
      _r.setFromUnitVectors(_u, s.vis);
      _q.setFromUnitVectors(NED, s.hold[0]);
      _r.multiply(s.q1).multiply(_q);
      o.matrix.compose(s.a1, _r, EN);
      o.matrixWorldNeedsUpdate = true;
      s.a1.toArray(this.led, s.i * 7);
      _r.toArray(this.led, s.i * 7 + 3);
    }
  }
}
// ------------------------------------------------------------------ formen
/** Et drejet rør: rækker af [y, radius, plads i paletten, slid] oppefra og ned. To rækker på samme sted giver en skarp kant. n = punkter rundt. */
function drej(P, n) {
  const pos = [],
    nrm = [],
    del = [],
    ix = [];
  P.forEach(([y, r, a, k = 0], i) => {
    const ens = (q) => q && q[2] === a && (q[0] !== y || q[1] !== r),
      f = ens(P[i - 1]) ? P[i - 1] : P[i],
      e = ens(P[i + 1]) ? P[i + 1] : P[i],
      l = Math.hypot(f[0] - e[0], e[1] - f[1]) || 1,
      nr = (f[0] - e[0]) / l,
      ny = (e[1] - f[1]) / l;
    for (let j = 0; j < n; j++) {
      const v = (j / n) * 2 * Math.PI,
        c = Math.cos(v),
        s = Math.sin(v);
      pos.push(r * c, y, r * s);
      nrm.push(nr * c, ny, nr * s);
      del.push(a, a, -1, k);
    }
    if (!i || !ens(P[i - 1])) return;
    for (let j = 0; j < n; j++) {
      const o = (i - 1) * n + j,
        o1 = (i - 1) * n + ((j + 1) % n);
      if (r > 1e-6) ix.push(o1, o1 + n, o + n);
      if (P[i - 1][1] > 1e-6) ix.push(o1, o + n, o);
    }
  });
  return net(pos, nrm, del, ix);
}
function net(pos, nrm, del, ix) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3));
  g.setAttribute('normal', new BufferAttribute(Float32Array.from(nrm), 3));
  g.setAttribute('del', new BufferAttribute(Float32Array.from(del), 4));
  g.setIndex(new BufferAttribute(Uint32Array.from(ix), 1));
  return g;
}
/** En sti fra logo.js som punkter. led = stykker pr. kurve. */
function punkter(sti, led) {
  const ud = [];
  let L = null,
    x = 0,
    y = 0;
  for (const [, c, tal] of sti.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
    const q = (tal.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    if (c === 'M') ud.push((L = []));
    if (c === 'M' || c === 'L') for (let i = 0; i < q.length; i += 2) L.push([(x = q[i]), (y = q[i + 1])]);
    if (c === 'C')
      for (let i = 0; i < q.length; i += 6) {
        const [a, b, e, f, u, v] = q.slice(i, i + 6);
        for (let j = 1; j <= led; j++) {
          const t = j / led,
            s = 1 - t;
          L.push([
            s * s * s * x + 3 * s * s * t * a + 3 * s * t * t * e + t * t * t * u,
            s * s * s * y + 3 * s * s * t * b + 3 * s * t * t * f + t * t * t * v,
          ]);
        }
        x = u;
        y = v;
      }
  }
  return ud;
}
/** Trinsen er parkens krabbe som en plade på tværs af staven. b = bredden, t = tykkelsen, y = højden. */
function krabbeplade(b, t, y, led) {
  const pos = [],
    nrm = [],
    del = [],
    ix = [],
    k = b / 1100;
  for (const L of punkter(KRABBE.lille.omrids, led)) {
    const P = L.filter((p, i) => Math.hypot(p[0] - L[(i + 1) % L.length][0], p[1] - L[(i + 1) % L.length][1]) > 1).map(
      (p) => new Vector2(p[0] * k, (p[1] + 60) * k),
    );
    if (ShapeUtils.isClockWise(P)) P.reverse();
    const T = ShapeUtils.triangulateShape(P, []);
    for (const s of [1, -1]) {
      const o = pos.length / 3;
      for (const p of P) {
        pos.push(p.x, y + (s * t) / 2, p.y);
        nrm.push(0, s, 0);
        del.push(2, 2, -1, 0);
      }
      for (const [a, c, e] of T) s > 0 ? ix.push(o + a, o + e, o + c) : ix.push(o + a, o + c, o + e);
    }
    P.forEach((p, i) => {
      const q = P[(i + 1) % P.length],
        l = Math.hypot(q.x - p.x, q.y - p.y),
        n = [(q.y - p.y) / l, 0, -(q.x - p.x) / l],
        o = pos.length / 3;
      for (const [e, s] of [
        [p, 1],
        [q, 1],
        [q, -1],
        [p, -1],
      ]) {
        pos.push(e.x, y + (s * t) / 2, e.y);
        nrm.push(...n);
        del.push(2, 2, -1, 0.2);
      }
      ix.push(o, o + 1, o + 2, o, o + 2, o + 3);
    });
  }
  return net(pos, nrm, del, ix);
}

/** Hele staven med drejepunktet i nul og spidsen nedad. Palet: 0 = skaft, 1 = greb, 2 = tryk, trinse og ringe, 3 = blankt metal. */
export function stavnet(type, grov = false) {
  return husk(`stav ${type}`, grov, () => {
    const L = LAENGDE[type] - TOP,
      n = grov ? 7 : 16,
      BUND = -0.112, // her slutter grebet
      TR = -L + 0.054, // og her sidder trinsen
      r = (y) => lerp(0.007, 0.0051, clamp((BUND - y) / (L - 0.16), 0, 1) ** 1.4),
      // en top som en dørknop, en flange og så ribber hele vejen ned som på et cykelgreb
      greb = [
        [TOP, 0, 1],
        [TOP - 0.0006, 0.0088, 1, 0.1],
        [TOP - 0.003, 0.0142, 1, 0.3],
        [TOP - 0.0066, 0.0163, 1, 0.3],
        [TOP - 0.0108, 0.0158, 1],
        [TOP - 0.0142, 0.0124, 1, -0.15],
      ];
    if (grov) greb.splice(1, 2);
    const y0 = TOP - 0.0175,
      N = 15,
      trin = (y0 - BUND - 0.009) / N;
    for (let i = 0; i < (grov ? 1 : N); i++) {
      const y = y0 - i * trin;
      greb.push([y, 0.0121, 1, -0.2], [y - 0.24 * trin, 0.0141, 1, 0.2], [y - 0.68 * trin, 0.0141, 1, 0.2]);
    }
    greb.push(
      [BUND + 0.0085, 0.0124, 1, -0.1],
      [BUND + 0.006, 0.0152, 1, 0.3],
      [BUND + 0.0015, 0.0148, 1, 0.3],
      [BUND, 0.0072, 1],
    );
    const skaft = [],
      ring = (a, b, f, tyk = 0) => skaft.push([a, r(a) + tyk, f], [b, r(b) + tyk, f]);
    ring(BUND + 0.001, BUND - 0.018, 0);
    if (!grov) ring(BUND - 0.018, BUND - 0.024, 2);
    ring(BUND - 0.024, -L * 0.6, 0);
    ring(-L * 0.6, TR + 0.085, 0);
    if (!grov) ring(TR + 0.085, TR + 0.079, 2);
    ring(TR + 0.079, TR + 0.004, 3);
    // muffen under trinsen og stålspidsen
    const bund = grov
      ? [
          [TR + 0.012, 0.0055, 1],
          [TR + 0.002, 0.024, 2],
          [TR - 0.001, 0.024, 2],
          [TR - 0.003, 0.006, 2],
          [TR - 0.004, 0.0058, 1],
          [TR - 0.036, 0.0042, 1],
          [TR - 0.036, 0.0026, 3],
          [TR - 0.054, 0.0012, 3],
        ]
      : [
          [TR + 0.014, 0.0056, 1],
          [TR + 0.012, 0.0074, 1, 0.3],
          [TR + 0.003, 0.0088, 1],
          [TR + 0.0015, 0.012, 1, 0.2],
          [TR - 0.0015, 0.012, 1, 0.2],
          [TR - 0.003, 0.0082, 1],
          [TR - 0.026, 0.0062, 1],
          [TR - 0.0375, 0.0048, 1, 0.2],
          [TR - 0.038, 0.003, 1],
          [TR - 0.037, 0.0031, 3],
          [TR - 0.05, 0.0027, 3, 0.3],
          [TR - 0.0525, 0.0021, 3, 0.4],
          [TR - 0.054, 0, 3, 0.4],
        ];
    const D = [drej(greb, n), drej(skaft, n), drej(bund, grov ? 8 : 14)];
    if (!grov) D.push(krabbeplade(0.064, 0.0026, TR, 2));
    return mergeGeometries(D);
  });
}

/** Skaft, greb, tryk og metal. Ordet er trykt på langs ad skaftet på begge sider, så det står ret op, når han kører forbi. Krabben sidder på toppen af grebet. Mærkerne er de samme som på hjelmen. */
export function stavMateriale(P) {
  const palet = (q) => [
      [q.c1, 'plast'],
      [q.c2, 'gummi'],
      [q.c3, 'mat'],
      ['#b9bec4', 'metal'],
    ],
    m = delMateriale(palet(P)),
    f = m.onBeforeCompile,
    saet = m.userData.palet;
  m.userData.farver = (q) => saet(palet(q));
  m.userData.u.uMk = { value: maerker() };
  m.userData.u.uPix = { value: 1e4 }; // billedpunkter pr. meter i en meters afstand
  m.onBeforeCompile = (s, r) => {
    f(s, r);
    // Et skaft på en centimeter er under et billedpunkt på afstand og ville blive stiplet. Det tegnes aldrig smallere end godt halvandet punkt
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uPix;').replace(
      '#include <project_vertex>',
      `if (position.y < -0.11) {
          float r = length(position.xz), mindst = -0.85 * (modelViewMatrix * vec4(0.0, position.y, 0.0, 1.0)).z / uPix;
          if (r > 1e-4 && r < mindst) transformed.xz *= mindst / r;
        }
        #include <project_vertex>`,
    );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uMk;')
      .replace(
        'diffuseColor.rgb = c;',
        `{
        vec2 t = vec2(-1.0);
        if (a == 0) t = vec2(0.5 + (vS.x > 0.0 ? 1.0 : -1.0) * (0.235 + vS.y) / 0.19, 0.75 + atan(vS.z, abs(vS.x)) * 0.156);
        else if (a == 1 && vS.y > ${(TOP - 0.004).toFixed(4)}) t = 0.25 + vS.xz * vec2(1.0, -1.0) / 0.052;
        float paa = a == 0 ? step(abs(t.x - 0.5), 0.5) * step(abs(t.y - 0.75), 0.2) : step(0.0, t.x);
        c = mix(c, uPal[2] * (0.92 + 0.08 * slid), texture2D(uMk, t).a * paa * smoothstep(0.97, 0.84, slid));
      }
      diffuseColor.rgb = c;`,
      );
  };
  m.customProgramCacheKey = () => 'stav';
  return m;
}
