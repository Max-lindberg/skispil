import { H, STEDER } from './motor.js';

/**
 * Bjergets egne lyde: musikken i huset i dalen, liftens motor og master, lamperne om natten, flag og fugle. Motoren spiller dem, og rum.js stiller dem op.
 * Der er én af hver, og den flytter hen til den nærmeste mast eller lampe, så prisen er den samme, lige meget hvor mange der står.
 */
const ALT = {
    //          naer fjern styrke vaad
    musik: { naer: 30, fjern: 640, styrke: 0.19, vaad: 0.06 },
    motor: { naer: 9, fjern: 260, styrke: 0.7, vaad: 0.12 },
    ruller: { naer: 7, fjern: 150, styrke: 1.1, vaad: 0.2 },
    lampe: { naer: 3.5, fjern: 60, styrke: 0.14, vaad: 0.02 },
    flag: { naer: 3, fjern: 70, styrke: 0.7, vaad: 0.03 },
    fugl: { naer: 26, fjern: 700, styrke: 0.38, vaad: 0.9 },
  },
  LIFT = 0.055, // liftens fart i master pr. sekund (world.js)
  naermest = (L, x, z) => {
    let b = null,
      m = 1e9;
    for (const q of L) {
      const d = (q[0] - x) ** 2 + (q[2] - z) ** 2;
      if (d < m) ((m = d), (b = q));
    }
    return b;
  };

export class Steder {
  constructor(rum, vaert) {
    this.rum = rum;
    this.vaert = vaert;
    this.k = STEDER.map((n) => rum.kilde({ ...ALT[n], styrke: 0 }));
    this.til = new Float32Array(STEDER.length);
    this.n = 0;
    this.fugl = null;
    this.stol = null;
  }
  /** Udgangen fra motoren er klar. */
  kobl(k, til) {
    til(this.k[k].ind);
  }
  #bane(T, W) {
    this.T = T;
    const y = (x, z, h) => [x, T.visible(x, z) + h, z],
      lx = T.liftX ?? T.half + 21,
      master = [];
    for (let s = -20; s < T.len; s += 62) master.push(y(lx, -s, 10));
    this.master = master;
    this.motorer = T.linjer ? [y(lx, 26, 4), y(lx, 34 - T.len, 4)] : [master[0], master.at(-1)];
    this.lamper = T.masts.map((m) => y(m.x, -m.s, 8.5));
    // Flagene ved hoppene i de små parker. I den store er der ingen, der blafrer
    this.flag = T.kickers
      .filter((k) => !k.type)
      .flatMap((k) =>
        [-1, 1].map((d) => {
          const u = k.L * 0.55,
            v = d * (k.halfW + 2.3 + k.lipRel * 0.35);
          return y(k.x0 + k.n * u + k.c * v, -(k.s0 + k.c * u - k.n * v), 2.6);
        }),
      );
    // park.js fortæller, hvor huset står. Hvor der intet hus er, kommer musikken fra liften i bunden
    const hus = T.hus ?? { x: lx - 6, s: T.len - 6 };
    this.hus = y(hus.x, -hus.s, 2.5);
    this.k[0].flyt(...this.hus);
    // en stol pr. så mange master: 150 i den store park og 60 i de små (world.js)
    const n = W?.chairs?.count ?? (T.linjer ? 150 : 60);
    this.stole = (4 * (master.length - 1)) / n;
    this.fugl = null;
  }
  trin(F, t, rate, c) {
    const T = c?.terrain;
    if (!T) return;
    if (this.T !== T) this.#bane(T, c.game?.world);
    const { rum, k } = this,
      [x, , z] = rum.o,
      sim = F[0];
    if (this.n++ % 6 === 0) {
      const m = naermest(this.master, x, z);
      if (m !== this.m) {
        this.m = m;
        this.stol = null;
        k[2].flyt(...m);
      }
      k[1].flyt(...naermest(this.motorer, x, z));
      const nat = !!c.T?.night,
        l = nat && naermest(this.lamper, x, z);
      if (l) k[3].flyt(...l);
      const fl = this.flag.length ? naermest(this.flag, x, z) : null;
      if (fl) k[4].flyt(...fl);
      const paa = [1, 1, 1, nat ? 1 : 0, fl ? 1 : 0, 1];
      let nyt = false;
      STEDER.forEach((navn, i) => {
        const q = k[i],
          d = Math.hypot(q.x - x, q.z - z),
          // musikken får at vide, hvor tæt han er på, i trin på en tyvendedel. Resten er bare til eller fra
          hoert =
            !paa[i] || d > ALT[navn].fjern
              ? 0
              : i
                ? 1
                : Math.max(0.05, Math.round(20 * (1 - Math.min(1, d / 330)) ** 1.5) / 20);
        q.styrke(paa[i] * ALT[navn].styrke, 0.2);
        if (this.til[i] !== hoert) ((this.til[i] = hoert), (nyt = true));
      });
      if (nyt) this.vaert.til(t, this.til);
    }
    // en stol kommer over masten, først på den ene side og så på den anden, præcis når man ser den
    const j = this.master.indexOf(this.m),
      stol = Math.floor(((sim * LIFT - j) / this.stole) * 2);
    if (this.stol !== null && stol !== this.stol && this.til[2]) this.vaert.ting(t, H.ruller, 0.45);
    this.stol = stol;
    // fuglene: sjældent, langt væk og højt oppe
    this.fugl ??= sim + 5 + ((sim * 7.3) % 9);
    if (sim > this.fugl || sim < this.fugl - 60) {
      const nr = Math.floor(sim * 13.7) % 97,
        a = nr * 2.4,
        d = 110 + (nr % 7) * 22;
      this.fugl = sim + 13 + (nr % 23);
      if (!c.T?.night) {
        k[5].flyt(x + Math.sin(a) * d, rum.o[1] + 45 + (nr % 5) * 8, z - Math.abs(Math.cos(a)) * d);
        this.vaert.ting(t, H.fugl, 1, nr % 3 ? 1 : 0);
      }
    }
  }
}
