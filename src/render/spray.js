import {
  BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  Scene,
  ShaderMaterial,
  Vector3,
} from 'three';
import { Korn, SKARPT, SKARPT_U, SKJULT } from './spray-korn.js';
import { FRI_U, SNELYS_GLSL, SNELYS_U } from './spray-lys.js';
import { Taage } from './spray-taage.js';

/**
 * Det, øret og øjet skal bruge ud over kroppenes sted: tryk, sideglid, puddersne, rail og fart. Gemmes sammen med replay.
 * Felter: se FX. Pr. ski: tryk (N), sideglid (m/s), dybde (m), kant (0-1), glideretning x/z.
 */
export const FX = {
  t: 0,
  phase: 1,
  speed: 2,
  ground: 3,
  rail: 4,
  railN: 5,
  load: 6,
  airT: 7,
  grabL: 8,
  grabR: 9,
  ski: 10,
  vx: 22,
  vy: 23,
  vz: 24,
  wind: 25,
  throwX: 26,
  throwY: 27,
  N: 28,
};
const PH = { ride: 0, wind: 1, throw: 2, air: 3, rail: 4, crash: 5 };

export function readFx(sim, o = new Float32Array(FX.N)) {
  const r = sim.rider,
    c = sim.ctrl;
  o[0] = sim.time;
  o[1] = c.crashed ? 5 : c.onRail ? 4 : (PH[c.phase] ?? 0);
  o[2] = c.speed;
  o[3] = c.grounded ? 1 : 0;
  o[4] = c.onRail ? (c.rail?.rail?.tube === false ? 2 : 1) : 0;
  o[5] = r.railN;
  o[6] = c.load;
  o[7] = c.airT;
  o[8] = r.grab[0] ? 1 : 0;
  o[9] = r.grab[1] ? 1 : 0;
  for (let i = 0; i < 2; i++) {
    const s = r.skis[i],
      k = 10 + i * 6;
    if (!s) {
      o.fill(0, k, k + 6);
      continue;
    }
    const m = s.mid * 9,
      v = s.mid * 3,
      fx = -r.R[m + 2],
      fy = -r.R[m + 5],
      fz = -r.R[m + 8],
      a = r.vel[v] * fx + r.vel[v + 1] * fy + r.vel[v + 2] * fz;
    o[k] = s.load;
    o[k + 1] = s.slip;
    o[k + 2] = s.powder ?? 0;
    o[k + 3] = s.edge;
    o[k + 4] = r.vel[v] - a * fx;
    o[k + 5] = r.vel[v + 2] - a * fz;
  }
  o[22] = r.vcom.x;
  o[23] = r.vcom.y;
  o[24] = r.vcom.z;
  o[25] = sim.tw.wind;
  o[26] = sim.input.tx;
  o[27] = sim.input.ty;
  return o;
}

const R = () => Math.random(), // slås op hver gang, så en fast talrække giver den samme sne
  klem = (x, a, b) => Math.max(a, Math.min(b, x));

/**
 * Den sne, skiene kaster op. Mængden, retningen og farten kommer af kræfterne i fx: hvor hårdt skien trykker, hvor hurtigt den skrider til siden, hvor
 * meget den er på kant, og hvor dybt den går i pudderet. Et skrid skovler sneen den vej, skien skrider. Et rent sving hvæser en tynd stribe ud fra kanten.
 * Det samme kast bliver til to ting: korn og klumper, der flyver og falder (spray-korn.js), og fint støv, der bliver hængende i vinden (spray-taage.js).
 */
const LANDER = 0.2, // så længe efter den første berøring slår skien sne op, s
  EGEN = 250, // det tryk, han står på en ski med, N
  TUNGER = 7;
export class Spray {
  constructor() {
    this.korn = new Korn();
    this.taage = new Taage();
    this.taage.mPaa.uniforms.uFod = SKARPT_U.uFod;
    /** Det, der tegnes skarpt oven på den udjævnede film: kornene, og hvad fygesne.js lægger til. */
    this.skarp = new Scene();
    this.skarp.matrixWorldAutoUpdate = false;
    this.skarp.add(this.korn.mesh);
    // farverne kommer fra spray-lys.js. De her læses af game.js
    this.u = {
      uSun: { value: new Vector3() },
      uC: { value: new Vector3() },
      uA: { value: new Vector3() },
      uS: { value: new Vector3() },
    };
    this.tid = 0;
    this.rest = [0, 0, 0, 0];
    this.luft = [0, 0]; // så længe har hver ski været fri af sneen
    this.siden = [9, 9]; // så længe siden er det, hver ski landede
    this.tunger = [0, 1].map(() => new Float32Array(TUNGER * 6)); // [ud til siden, med fremad, styrke, hvor på skien, fra, til]
    this.foer = new Float32Array(10 * 3); // hvor skiene var i forrige billede, så et kast kan begynde midt imellem
    this.harFoer = false;
    this.midt = new Vector3(); // rytterens midte
    this.fod = new Vector3(); // og hans fødder
    this.sne = [0, 0];
    this.andel = 1; // så stor en del af kornene er med. Færre på en telefon
    this.landet = 0; // 1 lige i nedslaget. Dér tages det meste af sneen foran ham væk, for det er dér, landingen skal ses
  }
  get alive() {
    return this.taage.n;
  }
  clear() {
    this.korn.toem();
    this.taage.toem();
    this.tid = 0;
    this.harFoer = false;
    for (const l of [this.rest, this.luft, this.sne]) l.fill(0);
    this.siden.fill(9);
    this.landet = 0;
  }
  /** Hvor meget sne der har ramt ham for nylig: [ben, overkrop], 0-1. Benene får mest af det, skiene kaster op, og det meste er drysset af igen efter et kvart minut. */
  sneIKlaeder() {
    return this.sne;
  }

  /** Udsender ud fra skiens tryk, sideglid, kant og dybde. half = så langt ude til siden sidder kanten. */
  emit(S, F, dt, L, board, half) {
    const n = board ? 1 : 2,
      sp = F[FX.speed],
      { foer, korn, taage } = this;
    let kastet = 0;
    this.midt.set((S[0] + S[14]) / 2, (S[1] + S[15]) / 2, (S[2] + S[16]) / 2);
    this.fod.fromArray(S, 16 * 7);
    if (n > 1) this.fod.lerp(_v.fromArray(S, 21 * 7), 0.5);
    for (let i = 0; i < n; i++) {
      const k = FX.ski + i * 6,
        load = F[k],
        slip = F[k + 1],
        pow = F[k + 2],
        kant = F[k + 3],
        e = (14 + i * 5) * 7,
        staal = F[FX.rail] || F[FX.railN] > load * 0.5, // et slag mod et rail ryster kun lidt sne af skiene
        ramt = load >= 25;
      // En landing: skien har været i luften og rammer sneen. Slaget måles på trykket og ikke på farten ind mod sneen: rammer han lidt på skrå af skien, er den fart næsten nul
      // Løfter han kun den ene ski lidt i et sving eller et skrid, er det ikke en landing, når den sættes ned igen
      if (ramt && this.luft[i] > 0.15 && (n < 2 || this.luft[1 - i] > 0.1 || this.siden[1 - i] < LANDER)) {
        this.siden[i] = 0;
        // hvilken side skien ligger på, set den vej han kører: baglæns er det den modsatte
        const o = (19 - i * 5) * 7 + 14;
        this.#nyeTunger(i, n > 1 ? Math.sign((S[e + 14] - S[o]) * -F[24] + (S[e + 16] - S[o + 2]) * F[22]) || 1 : 1);
      }
      this.luft[i] = ramt ? 0 : this.luft[i] + dt;
      if (this.siden[i] < LANDER) {
        if (load > EGEN && !staal) this.#nedslag(S, F, i, Math.min(2.8, (load - EGEN) / 1000), dt);
        this.siden[i] += dt;
      }
      if (ramt && !staal) {
        const m = e + 14,
          [qx, qy, qz, qw] = [S[m + 3], S[m + 4], S[m + 5], S[m + 6]],
          tryk = Math.min(2.6, load / 500),
          // den vej, bunden vender: dér kommer sneen ud, når skien står på kant
          ox = -2 * (qx * qy - qz * qw),
          oz = -2 * (qy * qz + qx * qw),
          skrid = slip * (1 + 0.22 * slip),
          hvaes = Math.max(0, kant - 0.1) * sp * 0.16,
          pud = Math.min(1.2, pow * 6) * sp * 0.34,
          M = tryk * (skrid + hvaes + sp * 0.011) + pud * Math.min(1, tryk + 0.4);
        kastet += M;
        // Retningen: den vej, skien skrider, og ellers ud fra bunden. Skriddet er størst bag på skien, så midten kan stå næsten stille, mens halen fejer sneen væk
        const rx = F[k + 4] + ox * (0.3 + kant * 1.5),
          rz = F[k + 5] + oz * (0.3 + kant * 1.5),
          kraft = slip * 0.95 + kant * sp * 0.24,
          rl = kraft / (Math.hypot(rx, rz) + 0.05),
          kx = rx * rl,
          kz = rz * rl,
          op = 0.5 + kraft * 0.42 + pud * 0.35;
        // Et sving rejser et revet tæppe fra kanten. Et hårdt skrid skovler sneen op i en mur og er det ikke
        const taeppe = pud > 0.4 ? 0 : klem(1.8 - M / 5, 0, 1);
        // Røgen lægges ud i overlappende stykker langs sporet. Lidt sne giver tynde skyer og ikke færre, ellers ligner den en række vatkugler
        const takt = M > 0.5 ? Math.min(110, 24 + M * 6 + 30 * taeppe * Math.min(1, M - 0.5)) : 0, // lige ud er der kun korn. Så kan røgens pas blive slået fra
          bid = 0.55 / (takt + 1),
          tyk = 0.3 + 0.62 * Math.min(12, M) ** 0.75;
        for (let slags = 0; slags < 2; slags++) {
          const q = i * 2 + slags;
          this.rest[q] += (slags ? takt : Math.min(850 * M, 1100 * M ** 0.62, 3600) * this.andel) * dt;
          let c = Math.floor(this.rest[q]);
          this.rest[q] -= c;
          while (c-- > 0) {
            const u = R(), // hvornår i billedet
              w = R() ** 0.75 * 4, // hvor på skien: mest midt på og bagude
              j = Math.min(3, Math.floor(w)),
              f = w - j,
              a = e + j * 7,
              b = a + 7,
              fa = (i * 5 + j) * 3;
            let x = S[a] + (S[b] - S[a]) * f,
              y = S[a + 1] + (S[b + 1] - S[a + 1]) * f,
              z = S[a + 2] + (S[b + 2] - S[a + 2]) * f;
            if (this.harFoer) {
              x += (foer[fa] + (foer[fa + 3] - foer[fa]) * f - x) * u;
              y += (foer[fa + 1] + (foer[fa + 4] - foer[fa + 1]) * f - y) * u;
              z += (foer[fa + 2] + (foer[fa + 5] - foer[fa + 2]) * f - z) * u;
            }
            const ls = half / (kraft + 0.2),
              revet = R() < taeppe,
              // Tæppet rejser sig fra hele kanten og er revet foroven: overkanten bølger hen langs skien og fra øjeblik til øjeblik
              nu = this.tid - u * dt,
              flig = 0.5 + 0.5 * Math.sin(w * 2.6 + nu * 37 + i * 2) * Math.sin(w * 4.7 - nu * 61),
              // en del af sneen har allerede været undervejs lidt, så den står op i luften over kanten og ikke som en snor langs den
              siden = revet ? 0.11 * (0.12 + 0.88 * flig) * R() ** 0.8 : 0.03 * R() * R(),
              // en del følger med skien, og bag på skien kastes der højere: det er det, der giver viften
              med = 0.1 + R() * 0.28,
              styrke = revet ? 0.3 + 1.05 * R() : 0.45 + 0.75 * R(),
              hoej = op * (0.35 + 0.35 * f + 0.6 * R()) * (0.6 + w * 0.17) * (revet ? 0.7 + 0.6 * flig : 1),
              side = pud > 0.4 ? (R() < 0.5 ? -1 : 1) * (0.5 + R()) * Math.min(1.8, pud) : 0,
              vx = F[22] * med + kx * styrke - (F[24] / (sp + 1)) * side,
              vz = F[24] * med + kz * styrke + (F[22] / (sp + 1)) * side,
              vy = Math.max(F[23] * med, -2.5) + hoej;
            x += kx * ls;
            z += kz * ls;
            // hver anden sky er lille og kort: den er disen inde i tæppet
            const lille = slags && revet && R() < 0.5;
            if (slags)
              taage.ny(
                x + (lille ? vx * siden : 0),
                y + 0.05 + (lille ? Math.max(0, vy) * siden * 0.8 : 0),
                z + (lille ? vz * siden : 0),
                vx * 0.8,
                vy * 0.7,
                vz * 0.8,
                lille ? 0.22 + 0.3 * R() : 0.8 + 2.8 * R() * R() + pud * 0.6,
                0.06 + 0.08 * R() + pud * 0.03,
                lille ? 0.16 + 0.14 * R() : 0.35 + 0.5 * R() + kraft * 0.05 + pud * 0.22,
                tyk * (0.6 + 0.8 * R()) * (lille ? 0.45 : 1),
                F[22] * bid + vx * (lille ? 0.07 : 0.03),
                F[23] * bid + vy * (lille ? 0.07 : 0.03),
                F[24] * bid + vz * (lille ? 0.07 : 0.03),
                2.8,
                -0.15,
                u * dt,
              );
            else {
              // hvert 60. kast er klumper. De er tunge og kommer aldrig højere end til knæet
              const klump = R() < 1 / 60,
                ud = R() * 0.014,
                hoejt = revet || klump ? 0 : R() * R() * Math.min(0.14, 0.012 + 0.02 * kraft);
              korn.kast(
                x + kx * ud,
                y + 0.01 + hoejt,
                z + kz * ud,
                vx,
                klump ? Math.max(F[23] * med, -2.5) + Math.min(hoej, 1.7) : vy,
                vz,
                nu - (klump ? 0 : siden),
                0.4 + 0.65 * R(),
                klump ? 0.005 + 0.004 * R() : 0.001,
                klump ? 0.7 : 0.22 + 0.13 * kraft,
                // jo tættere tæppet er, jo mindre lys når ned i den nederste del af det
                1 - Math.min(0.92, 0.1 + M * 0.07) * klem(1.25 - hoej / op, 0, 1),
              );
            }
          }
        }
      }
    }
    for (let j = 0; j < n * 5; j++) for (let a = 0; a < 3; a++) foer[j * 3 + a] = S[(14 + j) * 7 + a];
    this.harFoer = true;
    const ned = Math.exp(-dt * 0.07);
    this.sne[0] = Math.min(1, this.sne[0] * ned + kastet * dt * 0.035);
    this.sne[1] = Math.min(1, this.sne[1] * ned + Math.max(0, kastet - 5) * dt * 0.012);
  }
  /** Tungerne i en landing. De er forskellige fra side til side, og en ski slår mest ud til sin egen side. De to første begynder straks, én til hver side, så viften altid har to vinger. */
  #nyeTunger(i, side) {
    const T = this.tunger[i];
    for (let k = 0; k < TUNGER; k++) {
      const o = k * 6,
        fra = k < 2 ? 0 : R() * 0.12;
      T[o] = (k === 1 || (k > 1 && R() < 0.36) ? -side : side) * (0.5 + 0.5 * R());
      T[o + 1] = 0.18 + 0.4 * R();
      T[o + 2] = 0.45 + 0.7 * R();
      T[o + 3] = R() * 4;
      T[o + 4] = fra;
      T[o + 5] = fra + (k < 2 ? 0.06 : 0.03) + 0.09 * R();
    }
  }
  /**
   * En landing, ét billede ad gangen: benene bremser ham over 150 ms, og så længe presser skien sneen ud. Mængden følger det tryk, skien har netop nu.
   * Sneen giver efter i flager, så den skyder ud i tunger, der begynder og slutter hver for sig: lave og hurtige til begge sider og bagud, korn, der er så små, at de flyder sammen,
   * og nogle få klumper. Bagefter hænger der en blød sky over sporet. Alt regnes ud fra bakkens hældning, som skien ligger på. slag = trykket ud over hans egen vægt, kN.
   */
  #nedslag(S, F, i, slag, dt) {
    const { korn, taage, foer } = this,
      T = this.tunger[i],
      t = this.siden[i],
      e = (14 + i * 5) * 7,
      [qx, qy, qz, qw] = [S[e + 17], S[e + 18], S[e + 19], S[e + 20]],
      nx = 2 * (qx * qy - qz * qw),
      ny = 1 - 2 * (qx * qx + qz * qz),
      nz = 2 * (qy * qz + qx * qw),
      vn = F[22] * nx + F[23] * ny + F[24] * nz,
      // hans fart langs sneen (t) og retningen til siden (h)
      tx = F[22] - vn * nx,
      ty = F[23] - vn * ny,
      tz = F[24] - vn * nz,
      sp = Math.hypot(tx, ty, tz) + 0.1,
      hx = (ty * nz - tz * ny) / sp,
      hy = (tz * nx - tx * nz) / sp,
      hz = (tx * ny - ty * nx) / sp,
      hast = 0.45 + 0.55 * Math.min(1, sp / 14),
      fart = (2.4 + 2.3 * Math.sqrt(slag)) * hast,
      K = slag * hast * dt,
      antal = (x) => Math.floor(x + R()),
      klumper = antal(34 * K),
      fine = antal(4800 * K * this.andel),
      skyer = antal(330 * K),
      haenger = antal(45 * K);
    for (let c = 0; c < klumper + fine + skyer + haenger; c++) {
      // en tunge, der er i gang lige nu
      let o = 0;
      for (let k = 0; k < 5; k++) {
        o = Math.floor(R() * TUNGER) * 6;
        if (t >= T[o + 4] && t < T[o + 5]) break;
      }
      const kraftig = T[o + 2],
        u = R(), // hvornår i billedet
        w = klem(T[o + 3] + (R() + R() - 1) * 0.7, 0, 3.99), // hvor på skien
        j = Math.floor(w),
        f = w - j,
        a = e + j * 7,
        fa = (i * 5 + j) * 3;
      let x = S[a] + (S[a + 7] - S[a]) * f,
        y = S[a + 1] + (S[a + 8] - S[a + 1]) * f,
        z = S[a + 2] + (S[a + 9] - S[a + 2]) * f;
      if (this.harFoer) {
        x += (foer[fa] + (foer[fa + 3] - foer[fa]) * f - x) * u;
        y += (foer[fa + 1] + (foer[fa + 4] - foer[fa + 1]) * f - y) * u;
        z += (foer[fa + 2] + (foer[fa + 5] - foer[fa + 2]) * f - z) * u;
      }
      const slags = c < klumper ? 0 : c < klumper + fine ? 1 : c < klumper + fine + skyer ? 2 : 3,
        // hvor langt ude i tungen: den er strakt ud fra skien til sin spids
        ude = R() ** 0.7,
        s = fart * kraftig * (slags === 0 ? 0.3 + 0.3 * R() : slags === 3 ? 0.12 + 0.2 * R() : 0.25 + 0.85 * ude),
        ud = T[o] * s,
        op = slags === 0 ? 0.7 + 1.0 * R() : slags === 3 ? 0.25 + 0.3 * R() : 0.2 + s * (0.1 + 0.34 * R() * R()),
        med = (slags === 3 ? 0.4 : 1) * T[o + 1] * (0.75 + 0.5 * R()),
        vx = tx * med + hx * ud + nx * op,
        vy = ty * med + hy * ud + ny * op,
        vz = tz * med + hz * ud + nz * op;
      x += hx * Math.sign(ud) * 0.05;
      z += hz * Math.sign(ud) * 0.05;
      if (slags < 2)
        korn.kast(
          x,
          y + 0.015,
          z,
          vx,
          vy,
          vz,
          this.tid - u * dt,
          slags ? 0.4 + 0.8 * R() : 0.5 + 0.3 * R(),
          slags ? 0.001 : 0.005 + 0.005 * R(),
          slags ? 0.55 : 0.8,
          0.45 + 0.55 * ude,
        );
      else if (slags === 2)
        taage.ny(
          x,
          y + 0.05,
          z,
          vx,
          vy,
          vz,
          0.3 + 0.5 * R() * R() + 0.2 * kraftig,
          0.045 + 0.05 * R(),
          0.18 + 0.24 * R() + 0.05 * slag,
          (6 + 2.4 * slag) * (0.5 + R()) * (0.5 + 0.6 * kraftig),
          vx * 0.022,
          vy * 0.022,
          vz * 0.022,
          3,
          -0.3,
          u * dt,
          0,
          0.12,
        );
      else
        taage.ny(
          x,
          y + 0.1,
          z,
          vx,
          vy,
          vz,
          0.7 + 0.7 * R(),
          0.12 + 0.08 * R(),
          0.4 + 0.3 * R(),
          1 + 0.9 * R(),
          tx * 0.028,
          ty * 0.028,
          tz * 0.028,
          2.2,
          -0.08,
          u * dt,
          0,
          0.12,
        );
    }
    this.landet = Math.max(this.landet, Math.min(1, slag));
    this.sne[0] = Math.min(1, this.sne[0] + 0.8 * K);
    this.sne[1] = Math.min(1, this.sne[1] + 0.27 * K);
  }
  step(dt, hoejde, wx = 0, wz = 0) {
    if (dt <= 0) return;
    this.tid += dt;
    this.landet *= Math.exp(-dt * 2.2);
    const klar = Math.min(1, this.landet * 2.4); // helt klart i 0,4 sekund: så længe kører kameraet igennem skyen
    this.taage.mPaa.uniforms.uKlar.value = 0.5 + 0.46 * klar;
    SKARPT_U.uKlar.value = 0.6 + 0.38 * klar;
    FRI_U.uBred.value.set(0.55 - 0.29 * klar, 1.15 - 0.55 * klar, klar);
    // Lige i nedslaget står sneen op om støvlerne, og så kommer skiene frem igen
    const siden = Math.min(this.siden[0], this.siden[1]);
    SKARPT_U.uFod.value.z = siden > 0.4 ? 1 : 0.4 + 0.5 * klem((siden - 0.06) / 0.1, 0, 1);
    this.korn.u.uVind.value.set(wx, 0, wz);
    this.taage.trin(dt, hoejde, wx, wz);
  }
  #fri(camera) {
    FRI_U.uRyt.value.copy(this.midt);
    FRI_U.uFri.value = this.midt.distanceTo(camera.position);
    const fod = _v.copy(this.fod).project(camera).y,
      knae = fod + (_v.copy(this.midt).project(camera).y - fod) * 0.6;
    SKARPT_U.uFod.value.setX(fod).setY(Math.max(knae, fod + 1e-3));
  }
  /** Røgen i halv størrelse. Kaldes, før der lægges noget oven på scenen (post.js). */
  forud(r, camera, lag, dybde, aux) {
    const auto = r.autoClear;
    r.autoClear = false;
    this.#fri(camera);
    this.taage.forud(r, camera, lag, dybde, aux);
    r.autoClear = auto;
  }
  /** Og røgen oven på scenen, før udjævningen over tid. */
  tegn(r, lag) {
    const auto = r.autoClear;
    r.autoClear = false;
    this.taage.tegn(r, lag);
    r.autoClear = auto;
  }
  /**
   * Korn, krystaller og fnug, oven på det udjævnede billede (post.js). j = så langt scenens billede er forskudt, kamV = kameraets fart.
   */
  skarpt(r, camera, til, dybde, aux, j, kamV) {
    const u = SKARPT_U,
      auto = r.autoClear;
    this.korn.send(this.tid);
    this.#fri(camera);
    // I det første billede er det hele med, så intet skal oversættes midt i en tur
    const nye = this.varm ? [] : this.skarp.children.filter((m) => !m.visible);
    this.varm = true;
    for (const m of nye) m.visible = true;
    if (!this.skarp.children.some((m) => m.visible)) return;
    u.tD.value = dybde;
    u.tA.value = aux;
    u.uD.value.set(dybde.image.width, dybde.image.height);
    u.uJ.value.copy(j);
    u.uNF.value.set(camera.near, camera.far);
    u.uPx.value = til.height / 2;
    u.uKV.value.copy(kamV);
    r.autoClear = false;
    r.setRenderTarget(til);
    r.render(this.skarp, camera);
    for (const m of nye) m.visible = false;
    r.autoClear = auto;
  }
}

/** Dalende sne omkring kameraet. Fnuggene er små skiver, der tumler, så de skifter form og lys, og i fart bliver de til streger. */
export class Snowfall {
  constructor(scene, n = 42000) {
    const g = new InstancedBufferGeometry(),
      s = new Float32Array(n * 4);
    for (let i = 0; i < n * 4; i++) s[i] = Math.random();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('s', new InstancedBufferAttribute(s, 4));
    g.instanceCount = n;
    this.u = {
      ...SNELYS_U,
      ...SKARPT_U,
      uW: { value: new Vector3() },
      uP: { value: new Vector3() },
      uC: { value: new Vector3() },
    };
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        ...SKARPT,
        uniforms: this.u,
        vertexShader: `attribute vec4 s; uniform float uT, uPx; uniform vec3 uP, uW, uKV; varying vec2 q; varying vec3 ko; varying float al;
${SNELYS_GLSL}
${SKJULT}
void main(){
  q = position.xy; gl_Position = vec4(0.0, 0.0, 2.0, 1.0); al = 0.0; float f = fract(s.w * 17.0), g = fract(s.w * 71.3), st = (0.0030 + 0.0090 * f * f * f * f) * (s.w < 0.6 ? 1.0 : 2.6);
  // to lag: de nærmeste fnug ses hver for sig, og resten er et slør af prikker længere ude
  vec3 B = s.w < 0.6 ? vec3(13.0, 9.0, 13.0) : vec3(44.0, 22.0, 44.0); vec3 v = vec3(uW.x, -(0.7 + 0.8 * g), uW.z), w = v * uT + 0.35 * vec3(sin(uT * (0.7 + g) + s.w * 40.0), 0.0, cos(uT * (0.6 + f) + s.w * 30.0));
  vec3 P = mod(s.xyz * B + w - uP, B) - B * 0.5 + uP; vec4 c = viewMatrix * vec4(P, 1.0); float z = -c.z; if (z < 0.35) return; vec4 G = projectionMatrix * c; if (skjult(G, z, 0.0)) return;
  float m = projectionMatrix[1][1] * uPx / z, rp = st * m, hw = clamp(rp, 0.6, uPx * 0.018), tum = uT * (1.5 + 3.0 * g) + s.w * 90.0; vec3 vv = mat3(viewMatrix) * (v - uKV); vec2 d = (vv.xy + c.xy * vv.z / z) * m; float L = length(d), hl = hw + min(L * 0.0016, 18.0); d = L > 1.0 ? d / L : vec2(0.0, 1.0);
  al = min(1.0, 1.5 * rp * rp / (hw * hw)) * hw / hl * smoothstep(0.35, 1.0, z) * min(1.0, 0.35 + z * 0.3) * smoothstep(0.5, 0.35, z / B.x) * (0.45 + 0.55 * abs(sin(tum)));
  c.xy += (d * position.y * hl + vec2(d.y, -d.x) * position.x * hw * (L * 0.0016 > hw ? 1.0 : 0.55 + 0.45 * abs(cos(tum)))) / m; gl_Position = projectionMatrix * c;
  vec3 di = normalize(P - cameraPosition); ko = uE * (0.20 + 0.10 * sin(tum) + fremad(dot(di, uSun)) * uSpids) + uHim * 1.7 + uBund * 0.3; if (uLampN > 0) { vec2 b = lampelys(P, di); ko += vec3(1.0, 0.94, 0.84) * (b.x * 0.2 + b.y); }
}`,
        fragmentShader:
          'varying vec2 q; varying vec3 ko; varying float al; void main(){ float r = dot(q, q), a = smoothstep(1.0, 0.25, r) * al; if (a < 0.004) discard; gl_FragColor = vec4(ko * a, a); }',
      }),
    );
    this.mesh.frustumCulled = false;
  }
  update(t, cam, wind, amount) {
    this.u.uP.value.copy(cam);
    this.u.uW.value.set(wind[0], 0, wind[2]);
    this.mesh.visible = amount > 0.5;
    SKARPT_U.uT.value = t;
  }
}
const _v = new Vector3();
