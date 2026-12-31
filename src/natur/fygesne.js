import { SNELYS, saetSnelys } from '../render/spray-lys.js';
import { krystaller } from './fygesne-krystal.js';
import { Fygelag, RETNING } from './fygesne-lag.js';
import { Puls } from './puls.js';

const HOVED = 3 * 7, // hovedets plads i S
  glat = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

/** Sne, der fyger hen over bakken, iskrystaller i luften og rytterens ånde. Hvad en del kan, står i natur.js. */
export class Fygesne {
  constructor(game) {
    this.game = game;
    const s = (this.spray = game.spray);
    this.lille = game.world.skygger.lille;
    s.taage.stoej = game.world.himmel.rum.texture; // skyernes støj former også røgen
    this.lag = new Fygelag(game.world.himmel.rum.texture, game.snow.uniforms.uSnow.value);
    this.krystal = krystaller(this.lille ? 900 : 3200);
    if (this.lille) {
      game.flakes.mesh.geometry.instanceCount = 4000;
      s.andel = 0.5;
      s.taage.medSkygge = false;
    }
    s.skarp.add(game.flakes.mesh, this.krystal);
    this.start();
  }
  bane(terrain) {
    if (!this.lille) this.lag.kamme(this.game.renderer, this.game.world.fjeld, terrain);
    // Alle kanter, sneen kan blæse ud over
    this.kanter = terrain.kickers
      .filter((k) => k.lip)
      .map((k) => ({ x: k.lip.x, y: k.lip.y, z: k.lip.z, c: k.c, n: k.n, b: k.halfW }));
  }
  tid(T, sol) {
    saetSnelys(T, sol, this.game.renderer, this.game.world.scene);
    this.krystal.visible = !T.snow; // kun i klar frost. I snevejr er der fnug
  }
  start() {
    this.loeb = this.bx = this.bz = 0;
    this.pust = this.kast = 0;
    this.puster = false;
    this.side = 1;
    this.puls = new Puls(); // en ny tur begynder altid med det samme åndedrag, så et klip bliver ens hver gang
  }
  trin(c) {
    const { dt, vind, S, F } = c,
      u = this.lag.u,
      U = Math.hypot(vind[0], vind[2]);
    if (c.T.night) this.#lamper(c);
    this.loeb = (this.loeb + (1 + U) * dt * 0.002) % 10; // slangerne løber omtrent så hurtigt som vinden
    this.bx = (this.bx + RETNING.x * (0.5 + U * 0.9) * dt) % 250;
    this.bz = (this.bz + RETNING.y * (0.5 + U * 0.9) * dt) % 250;
    u.uLoeb.value.set(this.loeb, this.bx, this.bz);
    u.uTid.value = c.t;
    // Er luften stille, ligger sneen stille. Vindstødene er stærkere end snittet, så den begynder at løbe i felter, længe før det blæser over det hele
    // I hård vind (over 1) løber det over det hele
    this.styrke = glat(0.25, 3, U) + 1.3 * glat(3, 10, U);
    u.uStyrke.value = this.styrke;
    this.krystal.material.uniforms.uW.value.set(vind[0], 0, vind[2]);
    if (!(c.sdt > 0)) return;
    this.#aande(c.sdt, S, F, vind);
    this.#kanter(c.sdt, c, U);
  }
  /** Vindstødet slår ned bag en kant og river sneen med ud over den. */
  #kanter(dt, c, U) {
    const R = Math.random,
      { x, z } = c.kam.position;
    for (const k of this.kanter) {
      const d = Math.hypot(k.x - x, k.z - z);
      if (d > 50 || d < 3) continue;
      const g = 0.5 + 0.5 * Math.sin(c.t * 0.9 + k.x * 0.31 + k.z * 0.17) * Math.sin(c.t * 0.37 + k.z * 0.05);
      this.kast += this.styrke * g * g * 20 * dt * Math.min(1, k.b / 3);
      while (this.kast > 1) {
        this.kast--;
        const e = (R() * 2 - 1) * k.b,
          v = 1.5 + Math.min(12, U * (1 + 0.4 * g)) * (0.6 + 0.6 * R()),
          l = Math.min(0.9, v * 0.1) * (0.6 + 0.8 * R()); // så langt er flagen trukket ud. Længere, og den bliver til en lige streg
        // lange, tynde flager, der ligger lavt over kanten og bliver trukket i stykker
        this.spray.taage.ny(
          k.x + k.c * e,
          k.y + 0.02,
          k.z + k.n * e,
          RETNING.x * v,
          0.05 + 0.9 * R() * R() * (0.3 + g),
          RETNING.y * v - 0.3,
          0.8 + 1.4 * R(),
          0.05 + 0.06 * R(),
          0.25 + 0.4 * R(),
          0.5 + 0.6 * g,
          RETNING.x * l,
          0.05,
          RETNING.y * l,
          1,
          -0.12,
        );
      }
    }
  }
  /**
   * Ånden kommer ud af munden, er varm og stiger. Når han kører, bremser luften den med det samme, og så ville han køre lige igennem den, og den hang som en bold
   * foran hans ryg. Luften går uden om ham, så ånden gør det også: forbi skulderen på den side, han kigger til, og smurt ud til en trevl på vejen.
   */
  #aande(dt, S, F, vind) {
    const p = this.puls.trin(dt, F),
      R = Math.random,
      // i fart er den revet i stykker, før den kan ses. Kun et stød efter en landing er kraftigt nok
      revet = 1 / (1 + (F[2] / 8) ** 2),
      takt = 14 + 26 * p.ud,
      puster = p.ud > 0.12 && (revet > 0.3 || p.stoed > 0.3),
      nyt = puster && !this.puster;
    this.puster = puster;
    if (puster) this.pust += dt * takt;
    if (this.pust < 1) return;
    const [x, y, z, a, b, c, w] = S.subarray(HOVED, HOVED + 7),
      // munden sidder foran og lidt nede i forhold til hovedets midte
      fx = -2 * (a * c + b * w),
      fy = -2 * (b * c - a * w),
      fz = -(1 - 2 * (a * a + b * b)),
      ux = 2 * (a * b - c * w),
      uy = 1 - 2 * (a * a + c * c),
      uz = 2 * (b * c + a * w),
      // vinden, som han mærker den, og retningen på tværs af den
      rx = F[22] - vind[0],
      rz = F[24] - vind[2],
      rel = Math.hypot(rx, rz) + 0.01,
      tx = -rz / rel,
      tz = rx / rel,
      til = fx * tx + fz * tz,
      v = 0.6 + 1.5 * p.ud;
    if (nyt) this.side = Math.abs(til) > 0.1 ? Math.sign(til) : -this.side;
    for (; this.pust > 1; this.pust--) {
      const uden = this.side * Math.min(rel, 9) * (0.55 + 0.35 * R()),
        bid = 0.6 / takt; // så langt når han, til det næste pust
      this.spray.taage.ny(
        x + fx * 0.15 - ux * 0.07,
        y + fy * 0.15 - uy * 0.07,
        z + fz * 0.15 - uz * 0.07,
        F[22] + fx * v + tx * uden + (R() - 0.5) * 0.25,
        F[23] + fy * v - 0.15 + (R() - 0.5) * 0.2,
        F[24] + fz * v + tz * uden + (R() - 0.5) * 0.25,
        (0.5 + 0.9 * R()) * (0.3 + 0.7 * revet),
        0.03 + 0.02 * R(),
        0.13 + 0.12 * R(),
        (1.8 + 4.5 * p.ud) * revet,
        rx * bid,
        F[23] * bid,
        rz * bid,
        5,
        0.22,
        0,
        1,
      );
    }
  }
  /** Om natten kommer lyset fra masterne. De fire nærmeste er nok til den sne, der er omkring ham. luftrum.js har dem sorteret efter afstand. */
  #lamper(c) {
    const L = c.natur.luftrum?.master ?? [],
      n = Math.min(4, L.length);
    for (let i = 0; i < n; i++) SNELYS.uLamp.value[i].set(L[i].x, L[i].y, L[i].z, 8);
    SNELYS.uLampN.value = n;
  }
  tegn(r, c) {
    if (!this.lille) this.lag.tegn(r, c);
  }
}
