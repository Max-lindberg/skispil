import { Mesh, Vector3, Vector4 } from 'three';
import { clamp, smooth } from '../core/math.js';
import { luft } from '../render/himmel.js';
import { Fugle } from './liv/fugle.js';
import { livLyd } from './liv/lyde.js';
import { Lygter, maskinskygge, MUND, pistemaskine, SPIDS } from './liv/maskiner.js';
import { FOLK, Mennesker, maske, skriv, terning, tilfaeldig } from './liv/menneske.js';
import { Pladser } from './liv/pladser.js';
import { Puffer, TOT } from './liv/puffer.js';
import { KLIP } from './liv/stillinger.js';
import { bygDynger, bygTing, tingMat } from './liv/ting.js';

/**
 * Folk, maskiner og dyr på bjerget. Hvad en del kan, står i natur.js. Delene ligger i liv/:
 *   menneske.js, stillinger.js   kroppene og deres bevægelser
 *   pladser.js                   hvem og hvad der står hvor, regnet ud fra banen
 *   ting.js                      redskaber, borde, skure og dynger af sne
 *   maskiner.js                  pistemaskine, snescooter, snekanoner og lyset fra lygter og vinduer
 *   fugle.js, lyde.js            allikerne på lysmasterne, og hvordan det hele lyder
 *   puffer.js                    sne i luften, røg og skyen fra snekanonerne
 *
 * Alt herfra kan kun ses og høres. Intet kan røres, og intet ændrer kørslen.
 */
const NAER = 27, // meter ved almindelig synsvinkel: herfra og ind tegnes den fine krop
  MIDT = 85,
  FJERN = 560;

/** Overfladen af sneen, som man ser den, med den løse sne ovenpå. */
const sne = (T, x, z) => T.height(x, z) + T.powder(x, z);
const V1 = new Vector3(),
  V2 = new Vector3(),
  V3 = new Vector3();

export class Liv {
  constructor(game) {
    this.game = game;
    this.lille = game.world.skygger.lille;
    this.folk = [];
    this.gaester = []; // dem i liften
    this.m = new Mennesker(this.lille ? [14, 50, 160] : [40, 110, 420], this.lille);
    luft(this.m.mat);
    this.lys = { uGloed: { value: new Vector4() } }; // vinduer, lamper og blink
    this.stoej = game.snow.uniforms.uSnow.value;
    this.mTing = luft(tingMat(this.stoej, this.lys));
    this.n = [0, 0, 0];
    this.fugle = new Fugle(luft);
    this.lygter = new Lygter(26);
    this.maskine = new Mesh(pistemaskine(), luft(tingMat(this.stoej, this.lys, true)));
    this.maskine.matrixAutoUpdate = false;
    this.maskine.castShadow = false;
    this.mSkygge = maskinskygge(this.m.u.uMoerk);
    this.m0 = { x: 0, y: 0, z: 0, gas: 1, vender: false, sne: 0 };
    this.lyd = livLyd(this);
    this.puf = new Puffer(this.stoej, this.lille ? 200 : 420, this.lille ? 80 : 300);
    this.fr = new Vector3();
    this.stille = 0; // sekunder, hvor folk har trukket vejret, mens simuleringen stod stille
    this.t = this.ft = this.nr = 0;
    game.on('events', (L) => {
      for (const e of L) if (e.type === 'land') this.#landet(e.trick);
    });
  }

  bane(T) {
    const W = this.game.world;
    this.T = T;
    this.pl = new Pladser(T, vinduer(W)).alt();
    this.folk = this.pl.folk;
    this.#lift();
    for (const m of [...this.m.lod, this.fugle.mesh, this.maskine, this.mSkygge]) this.g.add(m);
    this.fugle.bane(T);
    this.maskine.visible = this.mSkygge.visible = !!this.pl.spor;
    this.puf.ryd();
    for (const [x, y, z] of this.pl.roeg) this.puf.kilde(TOT.roeg, [x, y, z], [0, 1.1, 0], 6.5, 0.16, 1.5, 0.17, 13);
    for (const k of this.pl.kanoner) {
      const [a, b, c] = k.lanse ? SPIDS : MUND,
        si = Math.sin(k.yaw),
        co = Math.cos(k.yaw),
        [ud, op] = k.lanse ? [6.5, 1.2] : [13, 4.4];
      k.mund = [k.x + a * co + c * si, k.y + b, k.z - a * si + c * co];
      this.puf.kilde(TOT.kanon, k.mund, [-si * ud, op, -co * ud], k.lanse ? 5.4 : 5.2, k.lanse ? 0.16 : 0.36, k.lanse ? 3.2 : 4.8, k.lanse ? 0.3 : 0.5, k.lanse ? 20 : 34); // prettier-ignore
    }
    const sk = this.m.skygger(this.folk);
    for (const m of [
      ...sk,
      ...bygTing(this.pl.ting, this.pl.r, this.mTing),
      bygDynger(this.pl.dynger, T, W.mRamp, T.map.seed ?? 11),
    ]) {
      // prettier-ignore
      this.g.add(m);
      W.skygger.med(m);
    }
    for (const m of sk) m.layers.disable(0); // kun i skyggekortene
    W.skygger.fjernGammel = W.skygger.naerGammel = true;
  }
  tid(T, sol) {
    const g = this.game,
      u = this.puf.u;
    this.m.u.uNat.value = T.night ? 1 : 0;
    // skyggen på sneen er himlens lys alene: blå om dagen og næsten sort under projektørerne
    this.m.u.uMoerk.value.set(...(T.night ? [0.3, 0.32, 0.38] : T.snow ? [0.86, 0.88, 0.9] : T.el < 12 ? [0.3, 0.37, 0.56] : [0.3, 0.38, 0.52])); // prettier-ignore
    u.uSun.value.copy(sol);
    u.uA.value.copy(g.spray.u.uA.value).multiplyScalar(0.95);
    u.uC.value.set(...T.sun).multiplyScalar(T.night ? 0.05 : T.snow ? 0.08 : T.si * 0.16);
    u.uLa.value.set(1, 0.93, 0.8).multiplyScalar(T.night ? 1.5 : 0);
    // sneen laves i kulden: om natten, om morgenen og igen, når solen går ned
    this.kan = u.uKan.value = T.night || T.el < 12 || (T.az > 125 && !T.snow && T.el < 30) ? 1 : 0;
    this.nat = T.night ? 1 : 0;
    this.skumring = T.night ? 1 : T.el < 12 ? 0.22 : 0;
    // nogle har en pandelampe på om natten
    for (const p of this.folk) p.tal[18] = T.night && p.r < 0.45 ? p.maske | maske('lygte') : p.maske;
    // vinduerne ses om dagen som en varm rude, og ved solnedgang er lyset tændt
    this.lys.uGloed.value.set(
      T.night ? 1.7 : T.el < 12 ? 0.75 : T.snow ? 0.5 : 0.16,
      T.night ? 14 : 0.6,
      T.night ? 9 : 2.5,
      0,
    );
  }

  /** Hvem sidder i stolene på vej op? Stol nr. i har altid de samme gæster. */
  #lift() {
    const r = terning(77 + (this.T.map.seed ?? 11)),
      n = this.game.world.chairs.count;
    this.gaester = [];
    for (let i = 1; i < n; i += 2) {
      const antal = r() < 0.3 ? 0 : 1 + Math.floor(r() * 3.4),
        P = [0, 1, 2, 3].sort(() => r() - 0.5).slice(0, antal);
      for (const p of P)
        this.gaester.push({
          stol: i,
          x: -0.765 + p * 0.51,
          fase: r(),
          fart: 0.1 + r() * 0.08,
          h: 0.92 + r() * 0.1,
          maske: tilfaeldig(r, r() < 0.8 ? maske('ski') : maske('braet'), maske('rygsaek')),
          saet: Math.floor(r() * FOLK),
          r: r(),
          tal: new Float32Array(20),
        });
    }
  }

  /** Sender de første n personer i et net til grafikkortet. */
  #send(m, n, vis) {
    m.geometry.instanceCount = n;
    m.visible = n > 0 || !!vis;
    if (!n) return;
    const b = m.geometry.userData.tal;
    b.clearUpdateRanges();
    b.addUpdateRange(0, n * 20);
    b.needsUpdate = true;
  }
  tegn(r, c) {
    this.lygter.tegn(r, c);
    this.puf.tegn(r, c, this.t);
  }

  /** Pistemaskinen kører op og ned ad sit stykke, vender på stedet og lægger sig efter bakken. */
  #maskinen({ sdt, kam }) {
    const P = this.pl.spor,
      m = this.m0;
    if (!P) return;
    const T = this.T,
      { t } = this,
      l = P.s1 - P.s0,
      fart = 2.3,
      vend = 5,
      hel = 2 * (l / fart + vend),
      q = (this.ft + hel * 0.12) % hel,
      halv = q < hel / 2 ? q : q - hel / 2,
      ned = q < hel / 2,
      k = Math.min(1, (halv * fart) / l),
      s = ned ? P.s0 + k * l : P.s1 - k * l,
      drej = smooth(0, 1, (halv - l / fart) / vend),
      x = P.x(s),
      e = 1.9,
      h = (dx, ds) => T.height(x + dx, -s - ds) + T.powder(x + dx, -s - ds) * 0.3,
      gs = (h(0, e) - h(0, -e)) / (2 * e),
      gx = (h(e, 0) - h(-e, 0)) / (2 * e),
      a = (P.x(s + 1) - P.x(s - 1)) / 2,
      yaw = -Math.atan(a) + (ned ? 0 : Math.PI) + drej * Math.PI;
    m.vender = halv > l / fart;
    m.gas = m.vender ? 0.35 : ned ? 0.75 : 1;
    m.x = x;
    m.z = -s;
    m.y = (h(0, e) + h(0, -e) + h(e, 0) + h(-e, 0)) / 4 + 0.03;
    // op er bakkens normal, og frem er retningen lagt ned på den
    const op = V1.set(-gx, 1, gs).normalize(),
      z = V2.set(Math.sin(yaw), 0, Math.cos(yaw)),
      hoejre = V3.crossVectors(op, z).normalize();
    z.crossVectors(hoejre, op);
    this.maskine.matrix.makeBasis(hoejre, op, z).setPosition(m.x, m.y, m.z);
    this.maskine.matrixWorldNeedsUpdate = true;
    const d = Math.hypot(kam.position.x - x, kam.position.z + s),
      D = this.game.world.dir;
    this.mSkygge.visible = d < 300 && D.y > 0.02;
    if (this.mSkygge.visible) {
      const { uInv, uSted, uBak } = this.mSkygge.userData.u,
        v = Math.hypot(D.x, D.z) || 1,
        L = clamp((2.9 * v) / D.y, 3, 34),
        g = sne(T, x, -s),
        h1 = sne(T, x - (D.x / v) * L * 0.5, -s - (D.z / v) * L * 0.5) - g,
        h2 = sne(T, x - (D.x / v) * L, -s - (D.z / v) * L) - g;
      uInv.value.copy(this.maskine.matrix).invert();
      uSted.value.set(x, g, -s);
      uBak.value.set((4 * h1 - h2) / L, (2 * (h2 - 2 * h1)) / (L * L), L + 4);
    }
    if (d < 260 && !m.vender && sdt > 0 && (m.sne -= sdt) < 0) {
      // fræseren hvirvler tør sne op
      m.sne = 0.055;
      const u = ((t * 7.31) % 1) * 4.2 - 2.1;
      this.puf.ny(TOT.maskine, t, x + z.x * 3.7 + hoejre.x * u, m.y + z.y * 3.7 + 0.3, m.z + z.z * 3.7 + hoejre.z * u, z.x * 1.6, 0.9, z.z * 1.6, 1.9, 0.3, 1.5, 0.3, (t * 3.17) % 1); // prettier-ignore
    }
    if (!this.nat || d > 420) return;
    // to kegler frem og en bagud, og blinket går rundt
    const at = (a, b, c) => [m.x + hoejre.x * a + op.x * b + z.x * c, m.y + hoejre.y * a + op.y * b + z.y * c, m.z + hoejre.z * a + op.z * b + z.z * c]; // prettier-ignore
    this.lygter.lys(...at(0, 2.9, -1.6), 34, -z.x, -z.y - 0.24, -z.z, 0.72, 26, 24, 20.5);
    this.lygter.lys(...at(0, 2.9, 0.1), 20, z.x, z.y - 0.62, z.z, 0.5, 17, 15.8, 13.5);
    const b = t * 7.5;
    this.lygter.lys(...at(0, 3.05, -0.55), 26, Math.cos(b), -0.1, Math.sin(b), 0.8, 9, 3.6, 0.5);
  }

  /** Lyset fra kanoner, ruder og pandelamper i nærheden af kameraet. */
  #lamper({ kam }) {
    const k = kam.position,
      n = this.skumring;
    for (const [x, s, h, dx, ds, vidde = 9, k2 = 1] of this.pl.vinduer)
      if (Math.abs(k.z + s) < 260)
        this.lygter.lys(
          x,
          this.T.height(x, -s) + h,
          -s,
          vidde,
          dx,
          -0.55,
          -ds,
          0.1,
          5 * n * k2,
          2.9 * n * k2,
          1.2 * n * k2,
        );
    if (!this.nat) return;
    for (const q of this.pl.kanoner)
      if (Math.abs(k.z - q.z) < 320) this.lygter.lys(q.mund[0], q.mund[1] + 0.35, q.mund[2], q.lanse ? 13 : 19, -Math.sin(q.yaw), -0.5, -Math.cos(q.yaw), 0.35, 7, 6.6, 5.9); // prettier-ignore
    for (const p of this.folk) {
      if (p.r >= 0.45 || Math.hypot(k.x - p.x, k.z - p.z) > 70) continue;
      const a = p.yaw + p.hy;
      this.lygter.lys(p.x - Math.sin(a) * 0.2, p.y + 1.75 * p.h, p.z - Math.cos(a) * 0.2, 13, -Math.sin(a), -0.3 - p.hp, -Math.cos(a), 0.6, 1.3, 1.27, 1.2); // prettier-ignore
    }
  }

  /** Til lyden: det nærmeste af hver slags. */
  hoer({ kam }) {
    const k = kam.position,
      { t } = this,
      ud = this.hoert ?? (this.hoert = { flok: null, raab: null, jubel: 0, kanon: null, kan: 0, maskine: null }),
      naer = (L, max) => {
        let b = null,
          m = max * max;
        for (const p of L) {
          const d = (p.x - k.x) ** 2 + (p.z - k.z) ** 2;
          if (d < m) ((m = d), (b = p));
        }
        return b;
      };
    ud.flok = naer(this.folk, 60);
    ud.jubel = 0;
    for (const p of this.folk)
      if (p.glad > 0.02 && (p.x - k.x) ** 2 + (p.z - k.z) ** 2 < 6400) {
        ud.jubel += p.glad * 0.3 * clamp((p.til - t) / 1.2, 0.15, 1);
        ud.raab = p;
      }
    ud.jubel = Math.min(1, ud.jubel);
    ud.kan = this.kan;
    ud.kanon = this.kan ? naer(this.pl.kanoner, 170) : null;
    ud.maskine = this.pl.spor && Math.hypot(this.m0.x - k.x, this.m0.z - k.z) < 220 ? this.m0 : null;
    return ud;
  }

  /** Han er landet: de, der står tæt på, jubler, når de har set det. Et stort trick får flere med og varer længere. */
  #landet({ air = 0.5, spin = 0, flips = 0 }) {
    const c = this.game.com,
      stort = clamp((air - 0.5) * 0.35 + Math.abs(spin) / 1100 + Math.abs(flips) * 0.4, 0, 1);
    for (const p of this.folk) {
      const d = Math.hypot(p.x - c.x, p.z - c.z);
      if (d > 48 || p.r > (stort + 0.2) * p.jubel * 1.3) continue;
      p.fra = this.t + 0.12 + p.fase * 0.5;
      p.til = p.fra + 1.2 + stort * 2.2 * (0.5 + p.r);
    }
  }

  start() {
    for (const p of this.folk) p.glad = p.til = p.hy = p.hp = 0;
  }

  /** Lægger en person i den bunke, hans afstand siger. Uden for billedet eller for langt væk: ingen. */
  #put(t, x, y, z) {
    const k = this.kam,
      dx = x - k.x,
      dy = y + 0.9 - k.y,
      dz = z - k.z,
      f = this.fr,
      d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > this.fjern2 || dx * f.x + dy * f.y + dz * f.z < this.vid * Math.sqrt(d2) - 2.2) return;
    let i = d2 < this.naer2 ? 0 : d2 < this.midt2 ? 1 : 2;
    while (i < 2 && this.n[i] >= this.m.lod[i].userData.maks) i++;
    if (this.n[i] < this.m.lod[i].userData.maks) skriv(this.m.lod[i].geometry, this.n[i]++, t);
  }

  trin(c) {
    const { kam, com, dt } = c,
      replay = this.game.mode === 'replay',
      tan = Math.tan((kam.fov * Math.PI) / 360),
      z = tan / 0.577; // en vidvinkel gør alting mindre
    // Folkene og maskinen følger simuleringens tid, så et replay viser dem, hvor de var. I en pause trækker folk stadig vejret
    if (!(c.sdt > 0) && !replay) this.stille += dt;
    this.ft = c.F[0];
    const t = (this.t = this.ft + this.stille);
    this.nr = (this.nr + 1) | 0;
    this.kam = kam.position;
    kam.getWorldDirection(this.fr);
    this.naer2 = (NAER / z) ** 2;
    this.midt2 = (MIDT / z) ** 2;
    this.fjern2 = FJERN ** 2;
    this.vid = Math.cos(Math.atan(tan * Math.hypot(1, kam.aspect)) + 0.06);
    this.n.fill(0);
    const roligt = 1 - Math.exp(-4.5 * dt),
      glat = 1 - Math.exp(-6 * dt);
    for (let i = 0; i < this.folk.length; i++) {
      const p = this.folk[i],
        a = p.tal,
        kx = p.x - this.kam.x,
        kz = p.z - this.kam.z,
        k2 = kx * kx + kz * kz;
      // Dem, der ikke kan ses, bliver kun set til hvert ottende billede.
      if (k2 > 3600 && (k2 > this.fjern2 || kx * this.fr.x + kz * this.fr.z < -12) && (i + this.nr) & 7) continue;
      const dx = com.x - p.x,
        dz = com.z - p.z,
        d = Math.hypot(dx, dz);
      // hovedet følger ham, når han er inden for 70 m, så langt en nakke kan dreje
      let hy = 0,
        hp = 0;
      if (d < 70 && p.kig > 0) {
        let v = Math.atan2(-dx, -dz) - p.yaw;
        v -= Math.round(v / 6.2832) * 6.2832;
        if (Math.abs(v) < 2.2) {
          hy = clamp(v, -1.25, 1.25) * p.kig;
          hp = clamp((p.y + 1.6 - com.y) / Math.max(3, d), -0.6, 0.5) * p.kig;
        }
      }
      p.hy += (hy - p.hy) * roligt;
      p.hp += (hp - p.hp) * roligt;
      p.glad += ((t > p.fra && t < p.til ? 1 : 0) - p.glad) * glat;
      // kommer rytteren eller kameraet helt tæt på, toner han ud, så man aldrig ser ind i ham
      a[7] = clamp((d - 0.9) / 0.7, 0, 1) * clamp((Math.hypot(this.kam.x - p.x, this.kam.z - p.z) - 0.5) / 0.6, 0, 1);
      a[9] = p.fase + t * p.fart;
      a[11] = p.r + t * 0.62;
      a[12] = p.glad < 0.004 ? 0 : p.glad;
      a[13] = p.hy;
      a[14] = p.hp;
      if (a[7] > 0.01) this.#put(a, p.x, p.y, p.z);
    }
    this.#gaester(t);
    this.fugle.trin(t, dt, com);
    this.lygter.begynd();
    this.#maskinen(c);
    if (this.skumring) this.#lamper(c);
    this.m.lod.forEach((m, i) => this.#send(m, this.n[i], c.foerste));
  }

  /** De sidder i stolene, som world.js flytter, og svinger med dem. */
  #gaester(t) {
    const M = this.game.world.chairs.instanceMatrix.array,
      k = this.kam;
    for (const p of this.gaester) {
      const o = p.stol * 16,
        z = M[o + 14];
      if (Math.abs(z - k.z) > 330) continue;
      const a = p.tal,
        ned = -2.445, // sædets overside under wiren
        x = M[o + 12] + M[o] * p.x + M[o + 4] * ned,
        y = M[o + 13] + M[o + 1] * p.x + M[o + 5] * ned;
      a[0] = x;
      a[1] = y;
      a[2] = z + M[o + 2] * p.x + M[o + 6] * ned;
      a[3] = p.h;
      a[4] = Math.PI;
      a[5] = 0;
      a[6] = -Math.asin(M[o + 1]);
      a[7] = 1;
      a[8] = KLIP.stol;
      a[9] = p.fase + t * p.fart;
      a[13] = Math.sin(t * 0.13 + p.r * 40) * 0.7;
      a[14] = 0.1 + 0.15 * Math.sin(t * 0.21 + p.r * 17);
      a[15] = p.saet;
      a[18] = p.maske;
      a[19] = p.r;
      this.#put(a, x, y, a[2]);
    }
  }
}

/** Ruderne i husene, fundet i den tegnede bane: hver er en kasse på 36 punkter i det fælles net med glas. Så følger folk og røg med, når husene flyttes. */
function vinduer(W) {
  const L = [];
  W.course.traverse((o) => {
    if (!o.isMesh || o.material !== W.mGlas) return;
    const p = o.geometry.attributes.position.array;
    for (let i = 0; i + 107 < p.length; i += 108) {
      let [a, b, y0, y1, z] = [1e9, -1e9, 1e9, -1e9, -1e9];
      for (let k = i; k < i + 108; k += 3) {
        a = Math.min(a, p[k]);
        b = Math.max(b, p[k]);
        y0 = Math.min(y0, p[k + 1]);
        y1 = Math.max(y1, p[k + 1]);
        z = Math.max(z, p[k + 2]);
      }
      L.push({ x: (a + b) / 2, y: (y0 + y1) / 2, z, b: b - a });
    }
  });
  return L;
}
