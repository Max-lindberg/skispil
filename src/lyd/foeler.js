import { Puls } from '../natur/puls.js';
import { FX } from '../render/spray.js';
import { H, P } from './motor.js';
import { TAL } from './vaert.js';

/**
 * Måler på rytteren og bakken og gør det til de tal, motoren spiller efter. Alt kommer af kroppene, kræfterne og terrænet i det billede, der vises, så
 * spil, replay og video lyder ens, og en ny bane får sin egen lyd af sig selv.
 */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  glat = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  },
  BRYST = 2,
  // de dele, der kan slå mod sneen i et styrt: krop, slags (se H.krop) og hvor tykke de er
  FALD = [
    [0, 1, 0.16],
    [2, 1, 0.17],
    [3, 2, 0.14],
    [5, 0, 0.07],
    [7, 0, 0.07],
    [9, 0, 0.09],
    [12, 0, 0.09],
  ],
  RUDE = 16, // så store felter tælles skoven i, m
  VAEG = [2.5, 5, 8.5, 13],
  SIDER = [[-1, P.skovV], [1, P.skovH]], // prettier-ignore
  // her tælles granerne til hver side: meter ud, hvor meget de fylder, og meter frem
  SKOV = [[14, 0.4, -12], [14, 0.4, 16], [34, 0.34, -12], [34, 0.34, 16], [62, 0.26, -12], [62, 0.26, 16]]; // prettier-ignore

export class Foeler {
  constructor(vaert) {
    this.vaert = vaert;
    this.ud = new Float32Array(TAL);
    this.p = this.ud.subarray(2);
    this.p[P.rate] = 1;
    this.s = {}; // terrain.sample
    this.v = new Float32Array(24 * 3);
    this.w = new Float32Array(24 * 3);
    this.fri = new Float64Array(24); // hvornår en kropsdel må slå igen
    this.fod = [0, 1].map(() => ({})); // hver skis landing (#ned)
    this.o0 = [0, 0, 0];
    this.ov = [0, 0, 0];
    this.n = 0;
    this.hvil();
  }
  /** Ny start: glem alt om billedet før. */
  hvil() {
    this.puls = new Puls();
    this.S0 = null;
    this.t0 = null;
    this.last = 1;
    this.klapT = this.knirkT = 0;
    this.fladt = 1;
    this.laengde = 9;
    this.plet = 0.5; // sneen under ham: 0 = hård, 1 = kørt op
    this.vej = 0; // kraften under begge ski, N
    this.tryk = null; // et nedslag, kroppen endnu ikke har mærket
    for (const d of this.fod) Object.assign(d, { fri: 0, siden: 9, top: 0, foer: 0, slog: 9, hop: 0 });
  }

  /** Hvor meget verden åbner sig lige nu, og hvor i billedet han er. */
  get aaben() {
    return this.p[P.aaben];
  }
  get side() {
    return this.p[P.side];
  }

  /** rum = Rum med øret på plads, blafrer = skal tøjet slå i vinden? Sender tallene til motoren. */
  trin(F, S, t, rate, rum, blafrer = false) {
    const { p } = this,
      c = rum.c,
      T = c?.terrain,
      { o, h, f } = rum,
      dt = this.t0 === null ? 0 : F[0] - this.t0;
    this.t0 = F[0];
    if (!(dt >= 0 && dt < 0.25)) return this.hvil();
    this.n++;
    const luft = !F[FX.ground] && !F[FX.rail],
      styrt = F[FX.phase] === 5,
      airT = luft ? F[FX.airT] : 0,
      jx = S[BRYST * 7] - o[0],
      jy = S[BRYST * 7 + 1] - o[1],
      jz = S[BRYST * 7 + 2] - o[2],
      afst = Math.hypot(jx, jy, jz) || 1,
      side = (q) =>
        (((S[q] - o[0]) * h[0] + (S[q + 1] - o[1]) * h[1] + (S[q + 2] - o[2]) * h[2]) / Math.max(1.5, afst)) * 1.25;
    p[P.rate] = rate;
    p[P.tavs] = 0;
    p[P.afst] = afst;
    p[P.side] = clamp(side(0), -1, 1);
    p[P.naer] = clamp(1.12 - afst * 0.16, 0.22, 1);

    // Vinden om øret. Et kamera, der følger ham, har hans fart. Står det stille et sted, er der kun den vind, der blæser.
    const vind = c?.vind ?? NUL,
      { o0, ov } = this;
    if (dt > 0) {
      const k = 1 - Math.exp(-dt / 0.08);
      for (let i = 0; i < 3; i++) {
        const v = (o[i] - o0[i]) / dt;
        if (Math.abs(v) < 60) ov[i] += (v - ov[i]) * k;
        o0[i] = o[i];
      }
    }
    const med = Math.hypot(ov[0] - F[22], ov[1] - F[23], ov[2] - F[24]) < 9 || !c,
      ax = (med ? F[22] : ov[0]) - vind[0],
      ay = (med ? F[23] : ov[1]) - vind[1],
      az = (med ? F[24] : ov[2]) - vind[2],
      a = Math.hypot(ax, ay, az),
      l = 1 / Math.max(a, 0.5);
    p[P.vind] = a;
    p[P.vindSide] = (ax * h[0] + ay * h[1] + az * h[2]) * l;
    p[P.vindFra] = (ax * f[0] + ay * f[1] + az * f[2]) * l;
    p[P.blaest] = clamp(Math.hypot(vind[0], vind[2]) / 5 + 0.22, 0, 1.6);
    // Et svæv har tre dele: kanten slipper, og vinden er der stadig. Så hænger han næsten stille, og verden åbner sig. Og så falder han ned i vinden igen.
    const vy = F[23],
      hen = vy > 0 ? 0.36 + 0.5 * clamp(vy / 7, 0, 1) ** 1.4 : 0.36 + 0.98 * clamp(-vy / 12.5, 0, 1.1) ** 1.25;
    p[P.vindK] = 1 + (hen - 1) * (styrt ? 0 : glat(0.06, 0.42, airT));
    p[P.aaben] = styrt ? 0 : glat(0.08, 0.55, airT);

    this.#sne(F, S, dt, t, T, luft, styrt, side);
    this.#krop(F, S, dt, t, T, styrt, luft);
    this.#rail(F, S, T);
    this.#rundt(T, c, o, h, f, a);

    // åndedrættet
    this.puls.trin(dt, F);
    p[P.ud] = this.puls.ud + 0.9 * this.puls.stoed; // stødet i en landing skal kunne høres gennem sneen
    p[P.ind] = this.puls.ind;
    p[P.toej] = !blafrer ? 0 : styrt ? 0.5 : 0.4 + 0.6 * p[P.aaben]; // nylon mod nylon og vinden selv høres stadig
    (this.S0 ??= new Float32Array(S.length)).set(S);
    this.vaert.tal(t, this.ud);
  }

  /** Skiene mod sneen, og hvad det er for en sne. */
  #sne(F, S, dt, t, T, luft, styrt, side) {
    const { p, s } = this,
      n = S.length > 19 * 7 ? 2 : 1,
      x = S[0],
      z = S[2];
    let fast = 0.3,
      riller = 0.7,
      opkoert = 0.15;
    if (T) {
      T.sample(x, z, s);
      // pisten er ikke ens hele vejen: her er den hård, og dér er den kørt op
      const plet = Math.sin(x * 0.19 + z * 0.041) * Math.sin(z * 0.023 + 1.3) * 0.5 + 0.5;
      if (s.ramp) [fast, riller, opkoert] = [0.68, 0.2, 0.08];
      else if (s.k) [fast, riller, opkoert] = [0.34, 0.25, 0.5 + 0.3 * plet];
      else [fast, riller, opkoert] = [0.24 + 0.22 * plet, 0.95 - 0.6 * plet, 0.08 + 0.3 * plet];
      this.plet = s.ramp ? 0.1 : s.k ? 0.2 + 0.8 * plet : 0.65 * plet;
    }
    const m0 = side((14 + 2) * 7),
      m1 = n > 1 ? side((19 + 2) * 7) : m0,
      staal = F[FX.rail];
    for (let i = 0; i < 2; i++) {
      const o = P.ski + i * 10,
        k = FX.ski + i * 6,
        egen = i ? m1 : m0,
        // skiene står en halv meter fra hinanden. Det skal kunne høres, også når kameraet er langt bag ham
        fra = n > 1 ? clamp((egen - (i ? m0 : m1)) * 4, -0.42, 0.42) : 0;
      if (i >= n) {
        p[o] = 0;
        continue;
      }
      const jern = staal || F[FX.railN] > F[k] * 0.5;
      // i et styrt slæber skiene bare med, og det er kroppen, man skal høre
      p[o] = jern || ((luft || styrt) && F[k] < 40) ? 0 : (F[k] / 375) * (n > 1 ? 1 : 0.6) * (styrt ? 0.3 : 1);
      p[o + 1] = F[k + 1];
      p[o + 2] = F[k + 3];
      p[o + 3] = F[k + 2];
      p[o + 4] = F[FX.speed];
      p[o + 5] = Math.abs(F[22]); // rillerne ligger ned ad bakken
      p[o + 6] = clamp(egen + fra, -0.85, 0.85);
      p[o + 7] = fast;
      p[o + 8] = F[k + 2] > 0.02 ? 0 : riller;
      p[o + 9] = opkoert;
      this.#ned(i, F[k], S, F, dt, t, p[o + 6], styrt || jern, luft);
    }
    if (n < 2) p[P.ski + 10] = 0;
    // kroppen mærker det først, når benene bliver presset sammen, og det er sjældent i det øjeblik, den første ski rører
    this.vej = F[FX.ski] + F[FX.ski + 6];
    if (this.tryk && (this.vej > 700 || t - this.tryk.t > 0.055)) this.#bremset(S, F, t);
    // hvor fladt rammer skiene? Bruges, når han lander
    const e = (14 + 2) * 7,
      ux = 2 * (S[e + 3] * S[e + 4] - S[e + 5] * S[e + 6]),
      uy = 1 - 2 * (S[e + 3] ** 2 + S[e + 5] ** 2),
      uz = 2 * (S[e + 4] * S[e + 5] + S[e + 3] * S[e + 6]);
    this.fladt = T ? clamp((ux * s.nx + uy * s.ny + uz * s.nz - 0.86) / 0.13, 0, 1) : 1;
    this.pudder = clamp(Math.max(F[FX.ski + 2], F[FX.ski + 8]) * 6, 0, 1);
  }

  /**
   * Et nedslag, ski for ski. Kræfterne i de enkelte billeder fortæller, hvornår hver ski rører sneen, og hvornår den bliver trykket ned i den. Det sker aldrig
   * på samme måde to gange: den ene er tit 20-60 ms foran, og snuden eller halen kommer først. Hvert spring i kraften er et slag.
   */
  #ned(i, kraft, S, F, dt, t, side, nej, luft) {
    const d = this.fod[i],
      foer = d.foer;
    d.foer = kraft;
    d.siden += dt;
    d.slog += dt;
    if (kraft < 30) {
      d.fri += dt;
      d.op = luft ? 0 : (d.op ?? 0) + dt; // så længe har den været fri, mens han stod på den anden
      return;
    }
    const nyt = d.fri > 0.16;
    if (nyt) ((d.siden = 0), (d.top = d.hop = 0));
    // har den kun sluppet sneen et øjeblik, mens han stod på den anden, klasker den ned igen
    else if (d.op > 0.04 && kraft > 200 && !nej) this.vaert.slag(t, H.dask, clamp(kraft / 1400, 0.15, 1), side);
    d.fri = d.op = 0;
    const hop = kraft - Math.max(nyt ? 0 : foer, 0.85 * d.top);
    d.top = Math.max(d.top, kraft);
    if (nej || d.siden > 0.35 || !(nyt || (hop > 330 && (d.slog > 0.03 || hop > 1.6 * d.hop)))) return;
    d.slog = 0;
    d.hop = hop;
    // står den på kanten? Skiens tværretning mod bakken
    const e = (14 + i * 5 + 2) * 7,
      [x, y, z, w] = [S[e + 3], S[e + 4], S[e + 5], S[e + 6]],
      { nx = 0, ny = 1, nz = 0 } = this.s,
      kant = Math.abs((1 - 2 * (y * y + z * z)) * nx + 2 * (x * y + z * w) * ny + 2 * (x * z - y * w) * nz);
    this.vaert.slag(t, H.ned, clamp(hop / 2600, 0.06, 1.1), side, clamp(kant / 0.5, 0, 1), this.plet, this.pudder ?? 0, nyt ? 1 : 0); // prettier-ignore
  }
  /** Han er landet med styrken k. Skiene slår selv, og kroppen følger efter, når den bliver bremset. */
  land(k, t, S, F) {
    this.tryk = { k, t };
    if (this.vej > 700) this.#bremset(S, F, t);
  }
  #bremset(S, F, t) {
    const { k } = this.tryk,
      { nx = 0, ny = 1, nz = 0 } = this.s,
      n = S.length > 19 * 7 ? 2 : 1,
      a = 16 * 7,
      b = n > 1 ? 21 * 7 : a,
      // vægten i forhold til skiene, langs bakken og den vej, han kører
      v = F[22] * nx + F[23] * ny + F[24] * nz,
      [rx, ry, rz] = [F[22] - v * nx, F[23] - v * ny, F[24] - v * nz],
      r = Math.hypot(rx, ry, rz) || 1,
      d = [0, 1, 2].map((q) => (S[q] + S[BRYST * 7 + q] - S[a + q] - S[b + q]) / 2),
      laen = clamp((d[0] * rx + d[1] * ry + d[2] * rz) / r / 0.4, -1, 1);
    this.tryk = null;
    this.vaert.slag(t, H.land, k, this.p[P.side], this.fladt, this.pudder, laen, this.plet);
  }

  /** Arme, ben og fald: hvor hurtigt hver del bevæger sig, og hvornår den bliver stoppet af sneen. */
  #krop(F, S, dt, t, T, styrt, luft) {
    const { p, v, w, S0 } = this;
    if (!S0 || dt <= 0 || S0.length !== S.length) return;
    const k = 1 / dt;
    for (let i = 0; i < 14; i++)
      for (let j = 0; j < 3; j++) {
        w[i * 3 + j] = v[i * 3 + j];
        v[i * 3 + j] = (S[i * 7 + j] - S0[i * 7 + j]) * k;
      }
    const rel = (a, b) => Math.hypot(v[a * 3] - v[b * 3], v[a * 3 + 1] - v[b * 3 + 1], v[a * 3 + 2] - v[b * 3 + 2]),
      bl = 1 - Math.exp(-dt / 0.05),
      jaevn = (q, x) => (p[q] += (Math.min(12, x) - p[q]) * bl);
    jaevn(P.armV, rel(5, BRYST));
    jaevn(P.armH, rel(7, BRYST));
    jaevn(P.ben, (rel(9, 0) + rel(12, 0)) * 0.5);

    // støvlerne knirker, når benene bliver presset ned i dem, og en gang imellem klikker et spænde
    const d = Math.abs(F[FX.load] - this.last);
    this.last = F[FX.load];
    if (!luft && !styrt && d > 0.42 && t > this.knirkT) {
      this.knirkT = t + 0.35 + ((this.n * 7) % 11) * 0.12;
      this.vaert.slag(
        t,
        this.n % 5 ? H.knirk : H.spaende,
        clamp(d * 0.8, 0.3, 1),
        p[P.side] + (this.n % 2 ? 0.1 : -0.1),
      );
    }
    // skiene mod hinanden i luften: enderne nærmer sig, til de rammer
    if (S.length > 19 * 7 && t > this.klapT)
      for (const j of [0, 2, 4]) {
        const a = (14 + j) * 7,
          b = (19 + j) * 7,
          nu = Math.hypot(S[a] - S[b], S[a + 1] - S[b + 1], S[a + 2] - S[b + 2]),
          foer = Math.hypot(S0[a] - S0[b], S0[a + 1] - S0[b + 1], S0[a + 2] - S0[b + 2]),
          fart = (foer - nu) * k;
        if (nu < 0.14 && fart > 0.7) {
          this.vaert.slag(t, H.klap, clamp(fart / 4, 0.15, 1), p[P.side]);
          this.klapT = t + 0.14;
          break;
        }
      }
    p[P.skred] = 0;
    if (!styrt || !T) return;
    let paa = 0;
    for (const [i, slags, r] of FALD) {
      const y = S[i * 7 + 1] - T.visible(S[i * 7], S[i * 7 + 2]);
      if (y > r + 0.16) continue;
      paa++;
      const { nx, ny, nz } = this.s,
        foer = w[i * 3] * nx + w[i * 3 + 1] * ny + w[i * 3 + 2] * nz,
        nu = v[i * 3] * nx + v[i * 3 + 1] * ny + v[i * 3 + 2] * nz,
        slag = nu - foer; // så meget af farten ned i sneen blev taget i dette billede
      if (foer < -0.8 && slag > 0.9 && t > this.fri[i]) {
        this.fri[i] = t + 0.11;
        this.vaert.slag(t, H.krop, clamp(slag / 6, 0.08, 1), clamp(p[P.side] + (i % 3) * 0.12 - 0.12, -1, 1), slags);
      }
    }
    p[P.skred] = paa ? Math.hypot(v[0], v[1], v[2]) * Math.min(1, 0.35 + paa * 0.2) : 0;
  }

  /** Hvor på railet er han, og hvor langt er der til hver ende? */
  #rail(F, S, T) {
    const { p } = this,
      paa = F[FX.rail];
    p[P.rail] = paa;
    p[P.railV] = F[FX.speed];
    p[P.railN] = F[FX.railN];
    if (!paa || !T) return void (this.r = null);
    const x = S[0],
      s = -S[2];
    if (!this.r) {
      let bedst = 9;
      for (const r of T.rails) {
        if (s < r.smin - 2 || s > r.smax + 2) continue;
        for (let i = 0; i < r.pts.length; i += 2) {
          const d = Math.hypot(r.pts[i].x - x, -r.pts[i].z - s);
          if (d < bedst) ((bedst = d), (this.r = r));
        }
      }
      this.laengde = this.r?.len ?? 9;
    }
    const r = this.r;
    if (!r) return;
    const ned = F[24] <= 0,
      a = clamp(r.smax - s, 0, 60),
      b = clamp(s - r.smin, 0, 60);
    p[P.railFrem] = ned ? a : b;
    p[P.railBag] = ned ? b : a;
  }

  /** Det, der står omkring øret: skoven, stammer og master, der farer forbi, og høje vægge af sne. */
  #rundt(T, c, o, h, f, fart) {
    const { p } = this;
    if (!T) return;
    if (this.T !== T) this.#kort(T);
    p[P.kulde] = kulde(c.T);
    const K = this.kort,
      led = Math.hypot(h[0], h[2]) || 1,
      hx = h[0] / led,
      hz = h[2] / led;
    for (const [d, i] of SIDER) {
      let n = 0;
      for (const [u, g, w] of SKOV)
        n += (K.get(felt(o[0] + hx * d * u + f[0] * w, o[2] + hz * d * u + f[2] * w)) ?? 0) * g;
      p[i] += (Math.min(1, n / 5) - p[i]) * 0.06;
    }
    // forbi: lyden tager til, mens den kommer nærmere, og er væk igen med det samme
    let v = 0,
      r = 0;
    for (const q of this.taet.get(felt(o[0], o[2])) ?? INTET) {
      const dx = q.x - o[0],
        dz = q.z - o[2],
        d = Math.hypot(dx, dz);
      if (d > 7) continue;
      const g = (1 - d / 7) ** 2 * (q.navn === 'træ' ? 1 : 0.4);
      if (dx * hx + dz * hz > 0) r = Math.max(r, g);
      else v = Math.max(v, g);
    }
    // en side ad gangen, så terrænet højst bliver spurgt fire gange pr. billede
    const k = this.n & 1,
      d = k ? 1 : -1;
    let g = 0,
      m = 8;
    for (const u of VAEG) {
      const y = T.visible(o[0] + hx * d * u, o[2] + hz * d * u) - o[1] - 0.2;
      if (y > 0.25) {
        g = clamp(y / 2.6, 0, 1) * (1 - u / 18);
        m = u;
        break;
      }
    }
    const i = P.vaegV + k;
    p[i] += (g - p[i]) * 0.3;
    if (g > 0.02) p[P.vaegVm + k] += (m - p[P.vaegVm + k]) * 0.25;
    p[P.forbiV] = Math.max(v, p[P.vaegV] * 0.5) * Math.min(1, fart / 8);
    p[P.forbiH] = Math.max(r, p[P.vaegH] * 0.5) * Math.min(1, fart / 8);
  }
  /** Skoven talt op i felter, og det, man kan køre ind i, lagt i det felt, det står i, og dem omkring. */
  #kort(T) {
    this.T = T;
    this.kort = new Map();
    this.taet = new Map();
    for (const q of T.trees ?? []) {
      const k = felt(q.x, -q.s);
      this.kort.set(k, (this.kort.get(k) ?? 0) + 1);
    }
    for (const q of T.obstacles ?? [])
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const k = felt(q.x + i * RUDE, q.z + j * RUDE);
          if (!this.taet.has(k)) this.taet.set(k, []);
          this.taet.get(k).push(q);
        }
  }
}
const NUL = [0, 0, 0],
  INTET = [],
  felt = (x, z) => Math.floor(x / RUDE) * 4096 + Math.floor(z / RUDE);
/** Hvor kold er sneen? Kold sne skriger, og våd sne er stum. Solens højde fortæller det. */
export const kulde = (T) => (!T ? 0.4 : T.night ? 1 : T.snow ? 0.55 : clamp(0.85 - (T.el ?? 20) / 60, 0.05, 0.85));
