import { Matrix4, Quaternion, Vector3 } from 'three';
import { LAYER } from './jolt.js';
import { AY } from './math.js';

export const DYB = 0.015, // så langt inde i railet begynder det helt hårde, m. Yderst bærer fjederkraften i rider.js, så han glider blødt hen over samlingerne
  ENDE = 0.015, // så meget dybere ligger det under skiens ender. I et press er det dem, der bærer, og uden plads til at give efter hopper han af kasserne
  SNE = 0.05; // og så langt nede i sneen. En ski må godt sætte spor, men ikke forsvinde
const H = 0.5, // et stykke kerne er 1 m langt
  KORDE = 0.25, // retningen måles så langt til hver side, så et knæk bliver rundt
  FAS = 0.05, // begyndelsen af railet er skråt af, som på et rigtigt, så en ski, der kommer lidt for lavt ind, glider op på det
  FASL = 0.8,
  PLADE = 0.45, // pladen i sneen er større end et stykke ski, så det aldrig når dens kant
  NAER = 0.42; // så langt fra railets side kan midten af en ski være og stadig røre det med enden, m

/**
 * Det hårde inde i rails og sne. Fjederkraften i rider.js bærer skien i de øverste centimeter, men i en hård landing, på tværs eller mod en væg er den for blød, og så røg skien lige igennem.
 * Hvert stykke ski og hver støvle har derfor sit eget korte, lige stykke rail og sin egen plade i sneen, som kun netop det stykke kan støde på. De flyttes i hvert fysikskridt hen, hvor railet og sneen er nærmest.
 * Var railet i stedet ét langt net af kasser, ville skien hugge mod samlingerne. Her er der altid en halv meter til enden, undtagen dér, hvor railet selv ender.
 */
export class Kerne {
  /** dele: [krop, gruppe, så meget dybere]. Railets stykker har gruppen `skub` højere, og sneens plader to gange `skub`. */
  constructor(r, dele, skub) {
    this.r = r;
    this.rails = null;
    this.former = new Map();
    const p = r.phys,
      gem = p.box(0.05, 0.05, 0.05),
      plade = p.box(PLADE, 0.2, PLADE, 0.01),
      ny = (n, form, gruppe) => {
        const hjem = { x: n * 4, y: -9000, z: 0 };
        return { hjem, vaek: true, b: p.static(form, hjem, undefined, 0, LAYER.KERNE, r.group, gruppe) };
      };
    this.dele = dele.map(([i, sub, ned], n) => ({ i, ned, rl: null, k: 0, form: null, ...ny(n, gem, skub + sub) }));
    this.plader = r.skis.flatMap((s, i) =>
      s.segs.map((g, j) => ({ g, ...ny(50 + i * 5 + j, plade, 2 * skub + dele.find(([k]) => k === g.idx)[1]) })),
    );
  }

  /** Pladen i sneen under hvert stykke ski. Den følger sneens hældning dér, hvor stykket er dybest nede, så en stejl væg også er hård. */
  sne() {
    for (const d of this.plader) {
      const { dyb, x, y, z, nx, ny, nz, vn } = d.g;
      // når han bare glider, når skien aldrig så langt ned. Pladen lægges først, når den er to skridt fra det hårde
      if (dyb < 0.001 || dyb - Math.min(0, vn) / 240 < SNE - 0.005 || dyb > 0.6) {
        this.#hjem(d);
        continue;
      }
      d.vaek = false;
      _y.set(nx, ny, nz);
      _q.setFromUnitVectors(AY, _y);
      this.#saet(d, _a.set(x, y, z).addScaledVector(_y, -SNE - 0.2), _q);
    }
  }
  #hjem(d) {
    if (d.vaek) return;
    d.vaek = true;
    this.#saet(d, d.hjem, _q.identity());
  }

  /** Kernens form for et rail. Den er lidt mindre end det, man ser. */
  #form(rl) {
    const k = (rl.tube ? 'r' : 'b') + rl.hw;
    if (!this.former.has(k)) {
      const p = this.r.phys,
        s = rl.tube ? p.cylinder(H, rl.hw - DYB) : p.box(rl.hw - DYB, (0.16 - DYB) / 2, H, 0.01);
      s.AddRef(); // en form uden en krop bliver ellers slettet, når kernen skifter rail
      this.former.set(k, s);
    }
    return this.former.get(k);
  }

  /** Flytter hvert stykke hen til det nærmeste rail, eller væk, når der ikke er noget. Kaldes før hvert fysikskridt. */
  flyt() {
    const { r } = this,
      R = r.terrain.rails;
    if (R !== this.rails) {
      this.rails = R;
      for (const d of this.dele) d.rl = null;
    }
    for (const d of this.dele) {
      const a = d.i * 3,
        x = r.pos[a],
        y = r.pos[a + 1],
        z = r.pos[a + 2];
      let rl = null,
        naer = 1e9,
        k = 0,
        s = 0;
      for (const q of R) {
        if (-z < q.smin - NAER || -z > q.smax + NAER || x < q.xmin - q.hw - NAER || x > q.xmax + q.hw + NAER) continue;
        const j = stykke(q, x, z, d.rl === q ? d.k : -1),
          g = q.seg[j],
          t = Math.max(0, Math.min(g.l, ((x - g.ax) * g.dx + (z - g.az) * g.dz) / (g.dx * g.dx + g.dz * g.dz))),
          v = Math.hypot(x - g.ax - g.dx * t, z - g.az - g.dz * t) - q.hw,
          h = Math.abs(y - g.ay - g.dy * t);
        if (v > NAER || h > 0.75 || v + h > naer) continue;
        naer = v + h;
        rl = q;
        k = j;
        s = g.run + t;
      }
      if (rl) this.#stil(d, rl, k, s);
      else {
        d.rl = null;
        this.#hjem(d);
      }
    }
  }

  #stil(d, rl, k, s) {
    d.rl = rl;
    d.k = k;
    d.vaek = false;
    const f = this.#form(rl);
    if (d.form !== f) {
      this.r.phys.form(d.b, f);
      d.form = f;
    }
    const s1 = Math.max(0, s - KORDE),
      s2 = Math.min(rl.len, s + KORDE);
    punkt(rl, s1, k, _a);
    punkt(rl, s2, k, _b);
    if (rl.rampK) {
      _a.y -= FAS * Math.max(0, 1 - s1 / FASL);
      _b.y -= FAS * Math.max(0, 1 - s2 / FASL);
    }
    const c = Math.max(H, Math.min(rl.len - H, s)), // stopper, hvor railet stopper
      frem = _z.subVectors(_b, _a).normalize(),
      op = railRamme(frem, rl.tube, _q);
    this.#saet(
      d,
      _a.addScaledVector(frem, c - s1).addScaledVector(op, (rl.tube ? -rl.hw : -(0.16 + DYB) / 2) - d.ned),
      _q,
    );
  }
  #saet(d, p, q) {
    this.r.phys.flyt(d.b, p, q);
  }

  destroy() {
    for (const d of [...this.dele, ...this.plader]) this.r.phys.remove(d.b);
    for (const f of this.former.values()) f.Release();
    this.dele = this.plader = [];
  }
}

/** Drejer en form langs railets retning `frem` med oversiden opad: røret har sin længde langs y og kassen langs z. Giver railets normal. */
export function railRamme(frem, roer, q) {
  const op = _y.set(-frem.x * frem.y, 1 - frem.y * frem.y, -frem.z * frem.y).normalize(),
    side = _x.crossVectors(op, frem);
  q.setFromRotationMatrix(roer ? _m.makeBasis(side.negate(), frem, op) : _m.makeBasis(side, op, frem));
  return op;
}
/** Det stykke af railet, der er nærmest (x, z) set oppefra. k = det, der var nærmest sidst, eller -1. */
function stykke(rl, x, z, k) {
  const S = rl.seg,
    n = S.length;
  if (k < 0) {
    const a = S[0],
      e = rl.pts[n],
      ux = e.x - a.ax,
      uz = e.z - a.az;
    k = Math.max(0, Math.min(n - 1, Math.floor((((x - a.ax) * ux + (z - a.az) * uz) / (ux * ux + uz * uz)) * n)));
  }
  for (let vej = 0, i = 0; i < n; i++) {
    const g = S[k],
      t = ((x - g.ax) * g.dx + (z - g.az) * g.dz) / (g.dx * g.dx + g.dz * g.dz),
      d = t < 0 ? -1 : t > g.l ? 1 : 0;
    if (!d || d === -vej || k + d < 0 || k + d >= n) break; // d === -vej: ud for et hjørne ligger man mellem to stykker
    k += d;
    vej = d;
  }
  return k;
}
/** Punktet s meter inde på railets top. k = et stykke i nærheden. */
function punkt(rl, s, k, out) {
  const S = rl.seg;
  while (k > 0 && s < S[k].run) k--;
  while (k < S.length - 1 && s > S[k].run + S[k].l) k++;
  const g = S[k],
    t = s - g.run;
  return out.set(g.ax + g.dx * t, g.ay + g.dy * t, g.az + g.dz * t);
}
const _a = new Vector3(),
  _b = new Vector3(),
  _x = new Vector3(),
  _y = new Vector3(),
  _z = new Vector3(),
  _q = new Quaternion(),
  _m = new Matrix4();
