// Køres i spillets side: andre spillere uden net. De kører den tur, man selv lige har kørt, forskudt i tid og sted, og kommer ind som rigtige pakker.
// Bruges af andrefart.mjs og af billeder i scratch. Kræver kildekoden fra vite (open() uden url).
export async function falskNet({ start = 'The Wall', sek = 9, styr = () => ({}) } = {}) {
  const { pak, hilsen, mitKort, baneNr } = await import('/src/pakke.js'),
    g = window.game,
    E = { lean: 0, fore: 0, tx: 0, ty: 0, crouch: 0, handL: 0, handR: 0, brake: 0 },
    TUR = [],
    send = (nr, t, S) => {
      const b = pak(nr, t, S);
      hilsen(b, true); // de tegner mig
      return b;
    },
    N = (window.N = { L: [], sendt: 0, sen: () => 0 });
  // turen, regnet uden at blive tegnet
  g.respawn(g.map.spawns.find((s) => s.navn === start));
  for (let i = 0; i < sek * 60; i++) {
    g.sim.advance(1 / 60, { ...E, ...styr(g.sim) });
    TUR.push(Float32Array.from(g.sim.snapshot()));
  }
  g.sim.drain();
  g.respawn();
  N.tur = TUR;
  class Falsk {
    constructor(rum, ved) {
      N.ved = ved;
      N.gange = (N.gange ?? 0) + 1; // så mange gange er der ringet op
      for (const q of N.L) {
        ved.ny(q.id);
        ved.kort(q.id, q.kort);
      }
      N.ur = setInterval(() => {
        const t = performance.now() / 1000;
        for (const q of N.L) {
          if (q.fast) {
            // står stille eller følger mig selv
            ved.stilling(q.id, send(++q.nr, t * 1e4, q.fast(g.S)));
            continue;
          }
          const u = (((t + q.tid) % sek) + sek) % sek,
            i = Math.min(TUR.length - 2, Math.floor(u * 60)),
            S = TUR[i].slice();
          for (let e = 0; e < S.length; e += 7) S[e] += q.x;
          ved.stilling(q.id, send(++q.nr, t * 1e4 - (u * 60 - i) * 166, S));
        }
      }, 1000 / 30);
    }
    get antal() {
      return N.L.length;
    }
    get online() {
      return true;
    }
    send() {
      N.sendt++;
      return true;
    }
    sendKort() {}
    sendBesked(d) {
      if (d.t) (N.beskeder ??= []).push(d);
      else (N.numre ??= []).push(d);
    }
    luk() {
      clearInterval(N.ur);
    }
  }
  /** Én mere på bakken. look = navnet på et outfit, x = meter til siden, tid = sekunder foran. */
  N.ind = (look, o = {}) => {
    const q = { id: 'p' + (N.i = (N.i ?? 0) + 1), nr: 0, x: 0, tid: 0, ...o };
    q.kort = JSON.parse(JSON.stringify(mitKort(g.cfg.ski, window.data.OUTFITS[look], baneNr(g.map))));
    N.ved.ny(q.id);
    N.ved.kort(q.id, q.kort);
    N.L.push(q);
    return q.id;
  };
  N.ud = () => N.ved.vaek(N.L.pop().id);
  N.klar = () => [...g.andre.L.values()].filter((r) => r.fig?.vis === 1).length;
  g.andre.Net = Falsk;
  g.andre.rum = 'falsk';
  g.andre.start();
  return N;
}
