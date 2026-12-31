import kode from './motor.js?raw';
import { P, STEDER } from './motor.js';

/**
 * Sætter motoren (motor.js) op i en lydkontekst og sender den tallene. Lydtråden skal først hente koden, og det tager et øjeblik. Alt, der bliver sendt
 * imens, venter i en kø.
 *
 * En video er anderledes: hele turen planlægges først, måske i ét stræk uden at vente på noget, og så regner lydtråden den ud uden at se efter post undervejs.
 * Derfor holder den pause i første øjeblik, får hele køen på én gang og kvitterer for den, før den går i gang. Uden kvitteringen blev en video tavs.
 */
export class Vaert {
  /**
   * snd = { master, verb, ude }: master går gennem loftet ud i højttaleren, og verb går ud i dalen. Alt det, der kommer udefra, samles i ude.
   * sted(k, til) får udgangen fra hver ting på bjerget.
   */
  constructor(ctx, snd, sted) {
    this.ctx = ctx;
    this.live = !ctx.startRendering;
    this.port = null;
    this.vent = { rytter: [], sted: [] };
    this.bygget = this.#byg(snd, sted).catch((e) => {
      // uden motor spiller kun de lyde, andre har sat op, og de skal stadig kunne høres
      console.error('lyd:', e);
      this.vent = null;
      snd.ude.connect(snd.master).connect(ctx.destination);
    });
    if (!this.live && ctx.suspend)
      ctx.suspend(0).then(async () => {
        await this.klar();
        ctx.resume();
      });
  }
  /** Venter, til motoren er på plads og har fået alt, der er sendt. */
  async klar() {
    await this.bygget;
    if (!this.port) return;
    const v = this.vent;
    this.vent = this.live ? null : { rytter: [], sted: [] };
    await Promise.all(
      Object.entries(v ?? {}).map(
        ([navn, L]) =>
          new Promise((faerdig) => {
            const port = this.port[navn];
            if (!L.length) return faerdig();
            port.onmessage = faerdig;
            port.postMessage(L);
          }),
      ),
    );
  }
  /** Koden ind i lydtråden. En side, der er åbnet direkte fra en fil, må ikke hente en blob derind, men gerne koden skrevet i selve adressen. */
  async #hent() {
    const lyd = this.ctx.audioWorklet;
    if (globalThis.location?.protocol === 'file:')
      return lyd.addModule('data:text/javascript;charset=utf-8,' + encodeURIComponent(kode));
    const url = URL.createObjectURL(new Blob([kode], { type: 'text/javascript' }));
    try {
      await lyd.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  async #byg({ master, verb, ude }, sted) {
    const { ctx } = this;
    await this.#hent();
    const node = (navn, ind, ud) =>
        new AudioWorkletNode(ctx, navn, {
          numberOfInputs: ind,
          numberOfOutputs: ud.length,
          outputChannelCount: ud,
          channelCount: navn === 'dal' ? 1 : 2,
          channelCountMode: 'explicit',
        }),
      rytter = node('rytter', 0, [2, 1]),
      ting = node(
        'sted',
        0,
        STEDER.map(() => 1),
      ),
      dal = node('dal', 1, [2]),
      loft = node('loft', 1, [2]);
    rytter.connect(ude, 0);
    rytter.connect(verb, 1);
    verb.connect(dal).connect(ude);
    ude.connect(master);
    master.connect(loft).connect(ctx.destination);
    STEDER.forEach((_, k) => sted(k, (ind) => ting.connect(ind, k)));
    this.port = { rytter: rytter.port, sted: ting.port };
    if (this.live) this.klar();
  }
  #send(til, d) {
    if (this.vent) this.vent[til].push(d);
    else this.port?.[til].postMessage(d);
  }
  /** Rytterens tal for et billede. `tal` er P efter to pladser til slags og tid. */
  tal(t, tal) {
    tal[0] = 0;
    tal[1] = t;
    this.#send('rytter', this.vent ? tal.slice() : tal);
  }
  /** Alt fra rytteren og bjerget toner ud, til der kommer nye tal. */
  stille(t) {
    this.tavse ??= new Float32Array(TAL);
    this.tavse[2 + P.rate] = 1;
    this.tavse[2 + P.tavs] = 1;
    this.tal(t, this.tavse);
  }
  /** Hvilke ting på bjerget der kan høres lige nu. */
  til(t, til) {
    this.#send('sted', Float32Array.from([0, t, ...til]));
  }
  slag(t, type, k = 1, side = 0, x = 0, y = 0, z = 0, w = 0.5) {
    this.#send('rytter', Float32Array.from([1, t, type, k, side, x, y, z, w]));
  }
  ting(t, type, k = 1, x = 0) {
    this.#send('sted', Float32Array.from([1, t, type, k, x]));
  }
}
export const TAL = P.N + 2;
