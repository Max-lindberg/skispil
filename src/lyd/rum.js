/**
 * Lyde, der kommer fra et sted på bjerget. Lytteren er kameraet: en kilde bliver svagere og mørkere med afstanden, kommer fra den side, den står til,
 * og sender lidt videre til dalens ekko.
 *
 * LYDDELE er en liste af funktioner (rum, snd). Hver bygger sine toner og sin støj, kobler dem til `rum.kilde({…}).ind` og giver en funktion (F, t, rate, c)
 * tilbage, som kaldes for hvert billede. F = fx (spray.js), t = lydens tid, rate = farten i et replay, c = det samme som i natur.js.
 *
 * Når der laves video, bliver hele turen planlagt først og regnet bagefter (OfflineAudioContext). Derfor to regler:
 *   planlæg med det t, du får, og aldrig med ctx.currentTime
 *   kobl ikke noter til og fra undervejs for at slukke dem. Skru ned med styrke(0), eller brug start(t) og stop(t)
 */
export const LYDDELE = [];

const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  HURTIG = 0.012,
  BLOED = 0.07;

export class Rum {
  /** ud = hvor kilderne spiller hen, verb = dalens ekko. */
  constructor(ctx, ud, verb) {
    this.ctx = ctx;
    this.ud = ud;
    this.verb = verb;
    this.live = !ctx.startRendering;
    this.t = 0; // lydens tid i det billede, der regnes lige nu
    this.c = null; // natur.c, eller en kopi med øret bag rytteren, når kameraet hører til et andet øjeblik
    this.kilder = [];
    this.n = 0;
    // øret: sted, retningen mod højre og retningen fremad
    this.o = [0, 0, 0];
    this.h = [1, 0, 0];
    this.f = [0, 0, -1];
    this.dele = null;
  }

  /** Flytter lytteren hen til kameraet i c.kam. */
  lyt(c, t = this.ctx.currentTime) {
    this.t = t;
    const { position: p, quaternion: q } = c.kam,
      { o, h, f } = this,
      hop = Math.abs(p.x - o[0]) + Math.abs(p.y - o[1]) + Math.abs(p.z - o[2]) > 12;
    o[0] = p.x;
    o[1] = p.y;
    o[2] = p.z;
    h[0] = 1 - 2 * (q.y * q.y + q.z * q.z);
    h[1] = 2 * (q.x * q.y + q.z * q.w);
    h[2] = 2 * (q.x * q.z - q.y * q.w);
    f[0] = -2 * (q.x * q.z + q.y * q.w);
    f[1] = -2 * (q.y * q.z - q.x * q.w);
    f[2] = -(1 - 2 * (q.x * q.x + q.y * q.y));
    // En fjerdedel af kilderne ad gangen: øret mærker ikke 60 ms, men hvert kald til en lydknap koster
    this.n++;
    for (let i = hop ? 0 : this.n & 3; i < this.kilder.length; i += hop ? 1 : 4) this.kilder[i].hoer(hop);
  }

  /**
   * En lyd med et sted. Kobl dine noder til `ind`.
   *   naer     så tæt på er den i fuld styrke (m), og derfra falder den med afstanden
   *   fjern    her er den væk (m)
   *   styrke   1 = som du sender den
   *   vaad     hvor meget der går til dalens ekko, 0-1
   *   bakke    hvor meget en bakke i vejen dæmper, 0-1
   * Giver { ind, flyt(x, y, z), styrke(v, tid = 0.1), slip() }.
   */
  kilde({ x = 0, y = 0, z = 0, naer = 6, fjern = 400, styrke = 1, vaad = 0.25, bakke = 1 } = {}) {
    const k = new Kilde(this, { x, y, z, naer, fjern, styrke, vaad, bakke });
    this.kilder.push(k);
    return k;
  }

  /** Tre sekunder støj, som alle deler: 'white', 'pink' (lige stærk i hver oktav) eller 'brown' (mest bas). Løkken er gjort hel, så skarven ikke kan høres. */
  stoej(farve) {
    this.lager ??= {};
    if (this.lager[farve]) return this.lager[farve];
    const n = this.ctx.sampleRate * 3,
      over = n >> 3,
      L = new Float32Array(n + over),
      b = this.ctx.createBuffer(1, n, this.ctx.sampleRate),
      d = b.getChannelData(0),
      p = [0, 0, 0];
    for (let i = 0; i < L.length; i++) {
      const w = Math.random() * 2 - 1;
      if (farve === 'white') L[i] = w * 0.5;
      else if (farve === 'pink') {
        p[0] = 0.99765 * p[0] + w * 0.099046;
        p[1] = 0.963 * p[1] + w * 0.2965164;
        p[2] = 0.57 * p[2] + w * 1.0526913;
        L[i] = (p[0] + p[1] + p[2] + w * 0.1848) * 0.16;
      } else L[i] = (p[0] = 0.997 * p[0] + w * 0.02) * 3.2;
    }
    for (let i = 0; i < n; i++) {
      const k = i < over ? Math.sqrt(i / over) : 1; // de sidste øjeblikke toner over i de første
      d[i] = i < over ? L[i] * k + L[n + i] * Math.sqrt(1 - i / over) : L[i];
    }
    return (this.lager[farve] = b);
  }

  /** Bygger bjergets dele. De skal bruge flere sekunders støj, så det sker helst, før nogen venter på et billede. */
  byg() {
    this.dele ??= LYDDELE.map((byg) => this.#proev(() => byg(this, this.snd))).filter(Boolean);
  }
  /** Hvert billede: flyt øret, og lad alle bjergets dele spille. natur = Natur eller ingenting, S = kroppene i dette billede. */
  trin(natur, F, t, rate, S) {
    this.c = this.#samme(natur?.c, F, S);
    if (!this.c) return;
    this.lyt(this.c, t);
    if (!natur) return;
    this.byg();
    for (let i = 0; i < this.dele.length; i++) {
      const d = this.dele[i];
      if (this.#proev(() => (d(F, t, rate, this.c), true)) === null) this.dele.splice(i--, 1);
    }
  }
  /** Går en del i stykker, tier den, og resten spiller videre. */
  #proev(f) {
    try {
      return f();
    } catch (e) {
      console.error('lyd:', e);
      return null;
    }
  }
  /**
   * Kameraet i c er det, der sidst blev tegnet. Regnes lyden for sig bagefter, står det stille ved turens slutning, og så ville alt lyde, som om han kørte
   * et par hundrede meter væk. Da sættes øret i stedet lige bag ham.
   */
  #samme(c, F, S) {
    if (c?.kam && (!S || (c.F && Math.abs(c.F[0] - F[0]) < 0.5))) return c;
    if (!S) return null;
    const v = (this.bag ??= Object.assign(Object.create(c ?? {}), {
        kam: { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 }, fov: 60 },
        com: { x: 0, y: 0, z: 0 },
        v: { x: 0, y: 0, z: 0 },
      })),
      { position: p, quaternion: q } = v.kam,
      vx = F[22],
      vz = F[24],
      l = Math.hypot(vx, vz);
    v.S = S;
    v.F = F;
    v.t = c?.F ? c.t + F[0] - c.F[0] : F[0];
    v.com.x = (S[0] + S[14]) / 2;
    v.com.y = (S[1] + S[15]) / 2;
    v.com.z = (S[2] + S[16]) / 2;
    v.v.x = vx;
    v.v.y = F[23];
    v.v.z = vz;
    if (l > 1) this.kurs = Math.atan2(-vx, -vz);
    const a = this.kurs ?? 0;
    p.x = v.com.x + Math.sin(a) * 4.5;
    p.y = v.com.y + 1.2;
    p.z = v.com.z + Math.cos(a) * 4.5;
    q.y = Math.sin(a / 2);
    q.w = Math.cos(a / 2);
    return v;
  }
}

class Kilde {
  constructor(rum, d) {
    const { ctx } = rum;
    this.rum = rum;
    Object.assign(this, {
      x: d.x,
      y: d.y,
      z: d.z,
      naer: d.naer,
      fjern: d.fjern,
      vaad: d.vaad,
      bakke: d.bakke,
      s: d.styrke,
    });
    this.ind = ctx.createGain();
    this.lp = ctx.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.Q.value = 0.4;
    this.lp.frequency.value = 9000;
    this.g = ctx.createGain();
    this.g.gain.value = 0;
    this.pan = ctx.createStereoPanner();
    this.send = ctx.createGain();
    this.send.gain.value = 0;
    this.ind.connect(this.lp).connect(this.g).connect(this.pan);
    this.lp.connect(this.send);
    this.foer = [-1, -1, -9, -1];
    this.laeg = 0; // 0-1: ligger der bakke imellem?
    this.sover = true; // et sted for langt væk koster ingenting
    if (!rum.live) this.#vaagn();
  }
  #vaagn() {
    this.sover = false;
    this.pan.connect(this.rum.ud);
    this.send.connect(this.rum.verb);
  }
  flyt(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
  }
  styrke(v, tid = 0.1) {
    this.s = v;
    this.tid = tid;
  }
  /** Lyden er slut og kommer ikke igen. */
  slip() {
    const { rum } = this,
      i = rum.kilder.indexOf(this);
    if (i >= 0) rum.kilder.splice(i, 1);
    this.g.gain.setTargetAtTime(0, rum.t, 0.03);
    this.send.gain.setTargetAtTime(0, rum.t, 0.03);
    if (rum.live)
      setTimeout(() => {
        this.pan.disconnect();
        this.send.disconnect();
      }, 400);
  }
  hoer(nu) {
    const { rum } = this,
      { o, h, f, t } = rum,
      dx = this.x - o[0],
      dy = this.y - o[1],
      dz = this.z - o[2],
      d = Math.hypot(dx, dy, dz),
      naer = this.naer / Math.max(this.naer, d),
      ude = clamp(1 - d / this.fjern, 0, 1),
      kant = Math.min(1, ude * ude * (3 - 2 * ude) * 2.5);
    let g = this.s * naer * kant;
    if (g < 1e-5) {
      if (this.sover) return;
      if (rum.live && this.foer[0] === 0) {
        this.sover = true;
        this.pan.disconnect();
        this.send.disconnect();
        return;
      }
      g = 0;
    } else if (this.sover) this.#vaagn();
    // Ligger der en bakke imellem, forsvinder diskanten, og der bliver lidt under halvdelen tilbage
    const T = rum.c?.terrain;
    if (T && this.bakke && d > 25 && g > 0) {
      let m = 0;
      for (const u of STIK) m = Math.max(m, T.visible(o[0] + dx * u, o[2] + dz * u) - (o[1] + dy * u) - 0.3);
      this.laeg += (this.bakke * clamp(m / 3, 0, 1) - this.laeg) * (nu ? 1 : 0.25);
    } else this.laeg = 0;
    const l = 1 / Math.max(d, 0.5),
      side = (dx * h[0] + dy * h[1] + dz * h[2]) * l,
      frem = (dx * f[0] + dy * f[1] + dz * f[2]) * l,
      // helt tæt på er en ting bred og ikke et punkt i det ene øre
      pan = clamp(side * 0.92 * Math.min(1, d / (this.naer * 0.7 + 0.5)), -1, 1),
      // luften og sneen tager diskanten på afstand, og hovedet lidt af den bagfra
      hz = Math.max(120, (17000 / (1 + d / 90)) * (1 - 0.35 * clamp(-frem, 0, 1)) * (1 - 0.86 * this.laeg)),
      ned = g * (1 - 0.55 * this.laeg),
      // rummet falder langsommere end lyden selv: på afstand er der mest ekko tilbage
      v = this.vaad * this.s * Math.sqrt(naer) * kant * (1 - 0.55 * this.laeg) * 0.6,
      k = nu ? HURTIG : Math.max(BLOED, this.tid ?? 0),
      F = this.foer;
    if (Math.abs(ned - F[0]) > 0.004 * (F[0] + 0.02)) this.g.gain.setTargetAtTime((F[0] = ned), t, k);
    if (Math.abs(hz - F[1]) > 0.02 * F[1]) this.lp.frequency.setTargetAtTime((F[1] = hz), t, k);
    if (Math.abs(pan - F[2]) > 0.01) this.pan.pan.setTargetAtTime((F[2] = pan), t, k);
    if (Math.abs(v - F[3]) > 0.01 * (F[3] + 0.02)) this.send.gain.setTargetAtTime((F[3] = v), t, k);
  }
}
const STIK = [0.15, 0.35, 0.6, 0.85]; // så langt ude på vejen til kilden ses der efter, om bakken er i vejen
