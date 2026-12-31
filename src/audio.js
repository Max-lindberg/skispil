import { Foeler } from './lyd/foeler.js';
import { H } from './lyd/motor.js';
import { Rum } from './lyd/rum.js';
import { Steder } from './lyd/steder.js';
import { Vaert } from './lyd/vaert.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  SLAG = {
    land: H.land,
    pop: H.pop,
    grab: H.greb,
    railOn: H.railPaa,
    boxOn: H.kassePaa,
    railOff: H.railAf,
    release: H.binding,
  };

/**
 * Al lyd regnes ud, mens der spilles. Der er ingen optagelser.
 *
 *   foeler.js  måler på kroppen og bakken: tryk, skrid, fart, vind, åndedræt, skov og vægge
 *   motor.js   laver lyden af de tal i browserens lydtråd
 *   steder.js  musikken i huset, liften, lamper, flag og fugle
 *   rum.js     stiller alt, der har et sted, op omkring øret. Andre dele af bjerget sætter deres egne lyde op gennem LYDDELE
 *
 * Alt går gennem `master` (styrken fra menuen) og derfra til loftet, som holder toppen under 1. `verb` går ud i dalen og kommer tilbage som ekko.
 */
export class Sound {
  /** Bjerget (natur/natur.js), sat af main.js. Uden det spiller kun rytteren. */
  static sted = null;
  /** blafrer: tøjet slår i vinden 10-18 gange i sekundet, og det lyder som en helikopter. Derfor kun for dem, der slår det til. Må ændres undervejs. */
  constructor(ctx, vol = 0.8, blafrer = false) {
    this.ctx = ctx;
    this.blafrer = blafrer;
    this.vol = vol;
    this.master = ctx.createGain();
    this.master.gain.value = vol;
    this.verb = ctx.createGain();
    this.ude = ctx.createGain(); // alt, der kommer udefra. Bliver han begravet, ligger sneen imellem
    this.bjerg = ctx.createGain(); // alt det, der står på bjerget. Det viger for et hårdt nedslag og træder frem, når han er i luften
    this.bjerg.connect(this.ude);
    this.rum = new Rum(ctx, this.bjerg, this.verb);
    this.rum.snd = this;
    this.vaert = new Vaert(ctx, this, (k, til) => this.steder.kobl(k, til));
    this.foeler = new Foeler(this.vaert);
    this.steder = new Steder(this.rum, this.vaert);
    this.tavs = false;
    this.frem = 1;
  }
  volume(v) {
    this.vol = v;
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }
  /** Vent på det her, lige før en video bliver regnet: så er motoren på plads og har fået hele turen. */
  klar() {
    return this.vaert.klar();
  }
  /** Alt toner ud, til update() bliver kaldt igen. */
  quiet(t = this.ctx.currentTime) {
    if (this.tavs) return;
    this.tavs = true;
    this.bjerg.gain.setTargetAtTime(0, t, 0.05);
    this.vaert.stille(t, this.foeler.p);
  }
  /** Følger tilstanden. t = lydens tid (live: nu, eksport: planlagt). rate = afspilningshastighed i replay. S = kroppene. */
  update(F, t = this.ctx.currentTime, rate = 1, S = null) {
    this.rum.trin(Sound.sted, F, t, rate, S);
    if (!S || !this.rum.c) return;
    this.F = F;
    this.S = S;
    this.foeler.trin(F, S, t, rate, this.rum, this.blafrer);
    if (Sound.sted) this.steder.trin(F, t, rate, this.rum.c);
    const frem = 1 + 1.2 * this.foeler.aaben;
    if (this.tavs || Math.abs(frem - this.frem) > 0.04) {
      this.tavs = false;
      this.bjerg.gain.setTargetAtTime((this.frem = frem), t, 0.12);
    }
  }
  /** Enkeltlyde. k = styrke 0-1. Et styrt har ingen fast lyd: hver kropsdel, der rammer sneen, slår for sig (foeler.js). */
  hit(type, k = 0.5, t = this.ctx.currentTime) {
    k = clamp(k, 0, 1.2);
    if (!SLAG[type] || (type === 'land' && !this.S)) return;
    const f = this.foeler,
      staal = type === 'railOn' || type === 'boxOn';
    if (type === 'land') f.land(k, t, this.S, this.F);
    else this.vaert.slag(t, SLAG[type], k, f.side, staal || type === 'railOff' ? f.laengde : f.fladt, f.pudder);
    if (type === 'land' && k > 0.15) {
      this.bjerg.gain.setTargetAtTime(1 - 0.75 * Math.min(1, k), t, 0.012);
      this.bjerg.gain.setTargetAtTime((this.frem = 1), t + 0.09, 0.3);
    }
  }
}
