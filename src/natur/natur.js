import { Group, Vector3 } from 'three';
import { LYDDELE } from '../lyd/rum.js';
import { DELE } from './dele.js';

/**
 * Alt det på bjerget, der lever uden rytteren: luften, sneen i vinden, folk ved hoppene og maskiner.
 * Hver del er en klasse i sin egen fil og står i dele.js. Den har kun de metoder, den har brug for:
 *
 *   constructor(game, natur)   byg det, der ikke hører til en bestemt bane
 *   bane(terrain)              ny bane: byg det, der skal stå på den, i `this.g` (en Group, som natur.js selv lægger i scenen og tømmer igen)
 *   tid(T, sol)                nyt lys. T = lysstemningen fra TIMES (world.js), sol = retningen mod solen
 *   start(sp)                  rytteren begynder forfra ved startstedet sp
 *   trin(c)                    hvert billede, før der tegnes. c står nedenfor
 *   forud(r, c)                lige før tegn: det, der regnes i egne, mindre billeder. Alt i tegn ligger så i ét stræk oven på scenen, og grafikkortet slipper for at hente og gemme den imellem
 *   tegn(r, c)                 oven på den færdige scene i HDR, før udjævningen over tid. Tegnemålet c.lag er sat, og autoClear er slået fra.
 *                              Der er ingen dybdebuffer: læs c.dybde (scenens dybde som billede). c.foerste = sandt i det allerførste billede: kør alle pas én gang dér
 *   stoerrelse(w, h)           scenens størrelse i punkter er ændret (kaldes før tegn)
 *   egne()                     de felter, der hører til ét billede: [objektet, 'felt' ...]. Fiskeøjet tegner to billeder ad gangen (#skift)
 *   lyd(rum, snd)              dens lyde (lyd/rum.js). Giver en funktion (F, t, rate, c) tilbage, som kaldes for hvert billede
 *
 * Går en del i stykker, bliver den slået fra, og spillet kører videre uden den.
 */
export class Natur {
  constructor(game) {
    this.game = game;
    this.fra = new Set();
    this.gruppe = new Group();
    game.world.scene.add(this.gruppe);
    /** Det, delene får at vide om billedet. S = kroppene, F = fx (spray.js), sdt = simuleret tid, dt = virkelig tid, t = sekunder, com = rytterens midte, v = hans fart, kam = kameraet, vind = [x, y, z] m/s. */
    this.c = {
      S: null,
      F: null,
      sdt: 0,
      dt: 0,
      t: 0,
      com: new Vector3(),
      v: new Vector3(),
      kam: game.camera,
      vind: [0, 0, 0],
      T: game.world.T,
      sol: game.world.dir,
      terrain: game.sim.terrain,
      game,
      natur: this,
      lag: null,
      dybde: null,
      aux: null,
      w: 0,
      h: 0,
      foerste: false,
    };
    this.side = 0; // hvilket billede der tegnes: 0 = det almindelige, 1 og 2 = fiskeøjets to (post.js)
    this.maal = [];
    this.skjult = false; // i byen i Urban film er der hverken tilskuere, maskiner eller fygesne
    this.dele = [];
    for (const [navn, Del] of DELE)
      try {
        const d = new Del(game, this);
        d.navn = navn;
        d.g ??= new Group();
        this.gruppe.add(d.g);
        this.dele.push(d);
        this[navn] = d;
      } catch (e) {
        console.error(`natur/${navn}:`, e);
      }
    for (const d of this.dele) if (d.lyd) LYDDELE.push((rum, snd) => d.lyd(rum, snd));
  }
  #alle(m, ...a) {
    for (const d of this.dele)
      if (d[m] && !this.fra.has(d.navn))
        try {
          d[m](...a);
        } catch (e) {
          console.error(`natur/${d.navn}.${m}:`, e);
          this.fra.add(d.navn);
          d.g.visible = false;
        }
  }
  bane(terrain) {
    this.c.terrain = terrain;
    for (const d of this.dele) {
      d.g.traverse((o) => o.geometry?.dispose());
      d.g.clear();
    }
    this.#alle('bane', terrain);
  }
  tid(T, sol) {
    this.c.T = T;
    this.c.sol = sol;
    this.#alle('tid', T, sol);
  }
  start(sp) {
    this.#alle('start', sp);
  }
  trin(S, F, sdt, dt, t, com, vind) {
    const c = this.c;
    Object.assign(c, { S, F, sdt, dt, t, vind });
    c.kam = this.game.camera;
    c.com.copy(com);
    c.v.set(F[22], F[23], F[24]);
    this.gruppe.visible = !(this.skjult = !!this.game.world.byen?.gruppe.visible);
    this.#alle('trin', c);
  }
  /**
   * Fiskeøjet tegner scenen to gange i hver sin størrelse. Hvert billede har sine egne mellembilleder og sin egen fortid, ellers blev de lavet om og glemt to gange pr. billede.
   * En del med mellembilleder siger i `egne()`, hvor de ligger: [objektet, navnene på felterne ...].
   */
  #skift(side) {
    if (side === this.side) return;
    const { c, maal } = this;
    for (const d of this.dele) {
      const [o, ...felter] = d.egne?.() ?? [];
      if (!o) continue;
      const L = (d.sider ??= []);
      L[this.side] = felter.map((f) => o[f]);
      felter.forEach(
        (f, i) => (o[f] = L[side] ? L[side][i] : o[f]?.clone && !Array.isArray(o[f]) ? o[f].clone() : undefined),
      );
    }
    maal[this.side] = [c.w, c.h];
    [c.w, c.h] = maal[side] ?? [0, 0];
    this.side = side;
  }
  /** Fiskeøjets mellembilleder lægges væk, når replayet lukkes. */
  slip() {
    this.#skift(0);
    this.maal = [];
    for (const d of this.dele) {
      for (const L of (d.sider ?? []).slice(1))
        for (const v of L ?? []) if (Array.isArray(v)) for (const t of v) t.dispose?.();
      d.sider = null;
    }
  }
  /** Kaldes af filmen (post.js), når scenen er tegnet, og før der lægges noget oven på den. kam = det kamera, den er tegnet fra. */
  forud(r, kam, lag, dybde, aux, foerste, side = 0) {
    if (this.skjult) return;
    this.#skift(side);
    const c = this.c;
    c.kam = kam;
    c.lag = lag;
    c.dybde = dybde;
    c.aux = aux;
    c.foerste = foerste;
    if (c.w !== lag.width || c.h !== lag.height) this.#alle('stoerrelse', (c.w = lag.width), (c.h = lag.height));
    this.#alle('forud', r, c);
  }
  /** Og når skyggerne i krogene er på. */
  tegn(r) {
    if (this.skjult) return;
    const { c } = this,
      { lag } = c,
      auto = r.autoClear;
    r.autoClear = false;
    for (const d of this.dele)
      if (d.tegn && !this.fra.has(d.navn))
        try {
          r.setRenderTarget(lag);
          d.tegn(r, c);
        } catch (e) {
          console.error(`natur/${d.navn}.tegn:`, e);
          this.fra.add(d.navn);
        }
    r.autoClear = auto;
  }
}
