// Fold: med begge pinde lodret hver sin vej folder han sig sammen (tuck) eller strækker sig ud (strakt) i luften. Alt måles på kroppene, aldrig på styringens egne tal.
// node tests/sim/fold.mjs                    alle dele
// node tests/sim/fold.mjs brug v double 60  én del med én linje pr. forsøg. Det tredje ord vælger kun nogle af forsøgene, og tallet er, hvor mange kast prøvespilleren får
// node tests/sim/fold.mjs tael sjusk.mjs ski Medium 8     kører en af de gamle prøver og tæller, hvor tit folden går i gang (den skal aldrig)
// dele: flip, spin, aerlig, svar, halvt, brug (double, Medium, Large, strakt), uheld, greb, sne, landing, navn
import { Quaternion, Vector3 } from 'three';
import { bakke, f, folder, medFold, newSim, pinde, run, spawnOf, thrower } from './lib.mjs';
const [, , del = 'alle', vis = '', kun = '', antal = ''] = process.argv;
if (del === 'tael') {
  const F = (await import('../../src/core/fold.js')).Fold.prototype,
    gl = F.tick;
  let n = 0;
  F.tick = function (dt, i) {
    const a = this.paa,
      r = gl.call(this, dt, i);
    if (!a && this.paa) n++;
    return r;
  };
  process.argv.splice(2, 2);
  await import('./' + vis);
  console.log(`folden gik i gang ${n} gange`);
  process.exit(n ? 1 : 0);
}

const G = 180 / Math.PI,
  sim = newSim(),
  r = sim.rider,
  V = () => new Vector3(),
  styrt = (ev) => ev.find((e) => e.type === 'crash'),
  landing = (ev) => ev.find((e) => e.type === 'land' && e.trick.air > 0.6)?.trick,
  trick = (ev) => landing(ev) ?? ev.find((e) => e.type === 'bail')?.trick,
  slut = (s, t, ev) => !!styrt(ev) || (!!landing(ev) && s.ctrl.landT > 1.2),
  snit = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN),
  midt = (a) => [...a].sort((x, y) => x - y)[a.length >> 1],
  NAVN = { [-1]: 'tuck', 1: 'strakt', 0: 'midte' };
let ok = 0,
  n = 0,
  stille = false;
const tael = (god, tekst) => {
  n++;
  if (god) ok++;
  if (!stille && (vis || !god)) console.log(`${god ? 'ok   ' : 'STYRT'} ${tekst}`);
};
let frø = 1;
const R = (a, b) => ((frø = (frø * 16807) % 2147483647), a + ((b - a) * frø) / 2147483647);

/** Kroppens led i grader: knæ, hofter, ryg, skuldre og albuer. Det er stillingen, som den faktisk er. */
const q1 = new Quaternion(),
  q2 = new Quaternion();
function led() {
  const om = (a, b) => (r.quat(a, q1).conjugate().multiply(r.quat(b, q2)), 2 * Math.atan2(q1.x, q1.w) * G);
  return [om(8, 9), om(11, 12), om(0, 8), om(0, 11), om(0, 2), om(2, 4), om(2, 6), om(4, 5), om(6, 7)].map(
    (x) => ((x + 540) % 360) - 180,
  );
}
const forskel = (a, b) => Math.hypot(...a.map((x, i) => x - b[i])) / Math.sqrt(a.length);

/** Ét kast med folden holdt fra `fra` sekunder efter kanten, til der er `til` sekunder igen, eller til `efter` sekunder efter landingen. Returnerer hele svævet, 120 målinger i sekundet. */
function kast(spot, dir, amp, fold, { fra = 0.3, til = 0.45, efter = 0, tau = 0.3, X = {} } = {}) {
  sim.respawn(spawnOf(sim, spot));
  const base = thrower(dir, tau, amp, X),
    S = [];
  const ev = run(
    sim,
    18,
    (s) => {
      const i = base(s),
        c = s.ctrl;
      return fold &&
        ((base.state() === 'throw' && !c.grounded && c.airT > fra && (c.pred?.t ?? 9) > til) ||
          (base.state() === 'done' && c.landT < efter))
        ? { ...i, ...pinde(fold) }
        : i;
    },
    {
      every: 1 / 120,
      each: (s) => {
        const c = s.ctrl;
        if (c.grounded || base.state() !== 'throw') return;
        const L = r.L.length(),
          // kropslinjen fra fødder til bryst, som i tricks.js: drejningen om den er det spin, spillet tæller
          b = V()
            .set(r.pos[6] - r.feet.x, r.pos[7] - r.feet.y, r.pos[8] - r.feet.z)
            .normalize()
            .addScaledVector(c.skiN, 0.6)
            .normalize();
        S.push({
          t: c.airT,
          T: c.pred?.t ?? 0,
          L: r.L.clone(),
          w: r.wb.dot(r.L) / L,
          I: (L * L) / r.wb.dot(r.L),
          spin: Math.abs(r.wb.dot(b)),
          led: led(),
        });
      },
      stop: slut,
    },
  );
  return { S, ev, trick: trick(ev), cr: styrt(ev) };
}
const i = (S, a, b, k) => snit(S.filter((q) => q.t >= a && q.t <= b).map((q) => q[k]));
const valgt = (ord) => !kun || kun.split(',').some((k) => ord.includes(k));

const DEL = {
  /** Farten på et flip: samme kast med pindene i midten, i tuck og strakt, over det samme stykke af svævet. */
  flip() {
    const T = [],
      U = [];
    for (const [spot, dir, amp] of [
      ['Medium', 'back', 1],
      ['Medium', 'back', 0.8],
      ['Large', 'back', 0.5],
      ['Large', 'back', 0.65],
      ['Large', 'back', 0.8],
      ['Large', 'front', 0.65],
      ['XXL', 'back', 0.5],
      ['XXL', 'back', 0.65],
      ['XXL', 'front', 0.65],
      ['XXL', 'front', 1],
    ]) {
      if (!valgt(`${spot} ${dir}`)) continue;
      const M = kast(spot, dir, amp, 0);
      for (const fold of [-1, 1]) {
        const K = kast(spot, dir, amp, fold),
          b = Math.min(...[M, K].map((q) => q.S.filter((z) => z.T > 0.5).at(-1)?.t ?? 0)),
          k = i(K.S, 0.6, b, 'w') / i(M.S, 0.6, b, 'w'),
          I0 = i(M.S, 0.6, b, 'I'),
          I1 = i(K.S, 0.6, b, 'I');
        (fold < 0 ? T : U).push(k);
        // I et for hårdt kast strækker hjælpen ham allerede i midten. Helt strakt er inertien 17,9, og længere kan en krop ikke blive, så da er 0,8 ikke muligt.
        const loft = fold > 0 && I0 > 0.8 * 17.9 && I1 > 17.3;
        // Det samme den anden vej: bliver kastet til en double af sig selv, har hjælpen allerede samlet ham halvt i midten (inerti 7,7-8,0). Mindre end 5,4 kan en krop ikke blive. Er han helt samlet, og går det mindst 25 % hurtigere, er der ikke mere at hente.
        const bund = fold < 0 && Math.abs(M.trick?.flipRaw ?? 0) > 540 && I1 < 5.6 && k >= 1.25;
        tael(
          fold < 0 ? k >= 1.4 || bund : k <= 0.8 || loft,
          `flip ${spot} ${dir} ${amp} ${NAVN[fold]}: ${f(i(K.S, 0.6, b, 'w') * G, 0)}°/s mod ${f(i(M.S, 0.6, b, 'w') * G, 0)}°/s i midten = ${f(k)} gange, inerti ${f(I1, 1)} mod ${f(I0, 1)}${loft && k > 0.8 ? ' (midten er næsten strakt i forvejen, og kroppen kan ikke blive længere)' : ''}`,
        );
      }
    }
    if (T.length && vis !== 'linjer')
      console.log(
        `      flip i midten af forsøgene: tuck ${f(midt(T))} (${f(Math.min(...T))}-${f(Math.max(...T))}), strakt ${f(midt(U))} (${f(Math.min(...U))}-${f(Math.max(...U))}) gange farten med pindene i midten`,
      );
  },

  /** Farten på et spin om kroppens længde, altså det, spillet tæller som 360 og 540. */
  spin() {
    const T = [],
      U = [];
    for (const [spot, dir, amp] of [
      ['Medium', 'spin', 0.6],
      ['Medium', 'left', 0.8],
      ['Large', 'spin', 0.4],
      ['Large', 'left', 0.5],
      ['Large', 'spin', 0.6],
      ['XXL', 'spin', 0.4],
      ['XXL', 'spin', 0.6],
      ['XXL', 'left', 0.5],
      ['XXL', 'spin', 0.8],
      ['XXL', 'spin', 1],
    ]) {
      if (!valgt(`${spot} ${dir}`)) continue;
      const M = kast(spot, dir, amp, 0);
      for (const fold of [-1, 1]) {
        const K = kast(spot, dir, amp, fold),
          b = Math.min(...[M, K].map((q) => q.S.filter((z) => z.T > 0.5).at(-1)?.t ?? 0)),
          k = i(K.S, 0.6, b, 'spin') / i(M.S, 0.6, b, 'spin');
        (fold < 0 ? T : U).push(k);
        tael(
          fold < 0 ? k <= 0.85 : k >= 1.15,
          `spin ${spot} ${dir} ${amp} ${NAVN[fold]}: ${f(i(K.S, 0.6, b, 'spin') * G, 0)}°/s mod ${f(i(M.S, 0.6, b, 'spin') * G, 0)}°/s i midten = ${f(k)} gange (om selve rotationsaksen ${f(i(K.S, 0.6, b, 'w') / i(M.S, 0.6, b, 'w'))})`,
        );
      }
    }
    if (T.length && vis !== 'linjer')
      console.log(
        `      spin i midten af forsøgene: tuck ${f(midt(T))} (${f(Math.min(...T))}-${f(Math.max(...T))}), strakt ${f(midt(U))} (${f(Math.min(...U))}-${f(Math.max(...U))}) gange farten med pindene i midten`,
      );
  },

  /** Ærlig fysik: impulsmomentet om tyngdepunktet er det samme før og efter foldningen. Farten kommer kun af, at inertien er blevet mindre eller større. */
  aerlig() {
    for (const [spot, dir, amp] of [
      ['Large', 'back', 0.65],
      ['XXL', 'back', 0.8],
      ['Large', 'front', 0.65],
      ['Large', 'spin', 0.5],
      ['XXL', 'spin', 0.4],
      ['XXL', 'left', 0.7],
      ['Large', 'cork', 0.8],
    ])
      for (const fold of [-1, 1]) {
        if (!valgt(`${spot} ${dir}`)) continue;
        const K = kast(spot, dir, amp, fold, { fra: 0.4 }),
          a = K.S.filter((q) => q.t <= 0.4).at(-1),
          b = K.S.find((q) => q.t >= 0.75),
          d = a && b ? (a.L.distanceTo(b.L) / a.L.length()) * 100 : NaN,
          I = (q) => q.L.length() / q.w;
        tael(
          d <= 3 && (dir === 'cork' || Math.abs(Math.log(I(b) / I(a))) > 0.1),
          `${spot} ${dir} ${amp} ${NAVN[fold]}: impulsmomentet flyttede sig ${f(d, 1)} % på de 0,35 s, foldningen tager, mens inertien gik fra ${f(I(a), 1)} til ${f(I(b), 1)} og farten fra ${f(a?.w * G, 0)} til ${f(b?.w * G, 0)}°/s`,
        );
      }
  },

  /** Svartid: 80 % af vejen til stillingen fra fuldt udslag, og 80 % af vejen hjem igen, efter at pindene er sluppet. Hjemme er det samme hop uden fold. */
  svar() {
    for (const [spot, dir, amp] of [
      ['Large', 'pop', 1],
      ['XXL', 'pop', 1],
      ['Large', 'back', 0.65],
      ['XXL', 'spin', 0.5],
    ]) {
      if (!valgt(`${spot} ${dir}`)) continue;
      const M = dir === 'pop' ? kast(spot, dir, amp, 0) : null;
      for (const fold of [-1, 1]) {
        const til = spot === 'XXL' ? 1 : 0.7,
          K = kast(spot, dir, amp, fold, { fra: 0.4, til }),
          a = K.S.find((q) => q.t > 0.4),
          s = K.S.find((q) => q.T <= til),
          m = K.S.filter((q) => q.t > 0.85 && q.t < s.t),
          maal = a.led.map((_, j) => snit(m.map((q) => q.led[j]))),
          op = K.S.find((q) => q.t > a.t && forskel(q.led, maal) < 0.2 * forskel(a.led, maal))?.t - a.t,
          vej = forskel(a.led, maal);
        tael(
          op <= 0.25 && vej > 12,
          `${spot} ${dir} ${NAVN[fold]}: 80 % af stillingen efter ${f(op)} s (leddene flyttede sig ${f(vej, 0)}° i snit)`,
        );
        if (!M) continue;
        const hjem = (q) =>
            forskel(q.led, M.S.reduce((x, y) => (Math.abs(y.t - q.t) < Math.abs(x.t - q.t) ? y : x)).led),
          ned = K.S.find((q) => q.t > s.t && hjem(q) < 0.2 * hjem(s))?.t - s.t;
        tael(ned <= 0.3, `${spot} ${dir} ${NAVN[fold]}: 80 % hjemme igen ${f(ned)} s efter slip`);
      }
    }
  },

  /**
   * Trinløst: halvt udslag giver omkring halvt så meget, og hver fjerdedel af pinden kan mærkes.
   * Målt på farten i et flip og et spin, for det er den, spilleren styrer. Før blev vinklen i leddene målt, men armene er nu lange fra start,
   * og så bukker albuen 60 grader, bare hånden flytter sig 7 cm. Med de gamle arme gav farten 48, 75 og 91 %, med de nye 45, 72 og 94 %.
   */
  halvt() {
    for (const [spot, dir] of [
      ['Large', 'back'],
      ['XXL', 'spin'],
    ])
      for (const fold of [-1, 1]) {
        const w = [0, 0.25, 0.5, 0.75, 1].map((k) =>
            snit(
              kast(spot, dir, 0.6, fold * k, { fra: 0.3, til: 0.7 })
                .S.filter((q) => q.t > 0.75 && q.T > 0.75)
                .map((q) => q.w),
            ),
          ),
          d = w.map((x) => (x - w[0]) / (w[4] - w[0]));
        tael(
          d[2] >= 0.4 &&
            d[2] <= 0.8 &&
            d.slice(1).every((x, j) => x - d[j] >= 0.04) &&
            Math.abs(w[4] / w[0] - 1) >= 0.2,
          `${dir} ${NAVN[fold]}: 25, 50 og 75 % udslag giver ${d
            .slice(1, 4)
            .map((x) => f(x * 100, 0))
            .join(', ')} % af ændringen (${f(w[0] * G, 0)} til ${f(w[4] * G, 0)}°/s)`,
        );
      }
  },

  /** Kan det bruges? En spiller, der folder og slipper, når resten passer. Kast, start og slip er forskellige fra gang til gang, som hos et menneske. */
  brug() {
    const prov = (spot, dir, amp, tau, fold, X) => {
      sim.respawn(spawnOf(sim, spot));
      const sp = fold ? folder(dir, tau, amp, fold, X) : thrower(dir, tau, amp),
        ev = run(sim, 18, (s) => sp(s), { stop: slut }),
        T = trick(ev);
      return { T, cr: styrt(ev), log: sp.log, ok: !!landing(ev) && !styrt(ev) };
    };
    const skriv = (q) =>
      `${q.T?.text ?? '-'} (flip ${f(q.T?.flipRaw, 0)}°, spin ${f(q.T?.spinRaw, 0)}°), foldet ${f(q.log?.fra)}-${f(q.log?.slap)} s, ${f(q.log?.til)} s igen, landing ${f((q.T?.quality ?? 0) * 100, 0)} %${q.cr ? ', ' + q.cr.why : ''}`;
    // Et menneske lander ikke alt, så hver gruppe har sit eget krav. I run.mjs er en gruppe én linje.
    const gruppe = (navn, N, krav, fn) => {
      if (!valgt(navn)) return;
      frø = 4711;
      const a = ok,
        b = n,
        v = vis === 'linjer';
      stille = v;
      for (let k = 0; k < (+antal || N); k++) fn(k);
      stille = false;
      const [g, m] = [ok - a, n - b];
      if (v) ((ok = a), (n = b), tael(g / m >= krav, `${navn}: ${g} af ${m} kast, mindst ${krav * 100} %`));
      else
        console.log(
          `${g / m >= krav ? 'OK  ' : 'FEJL'}  ${navn}: ${g} af ${m} = ${f((g / m) * 100, 0)} %, mindst ${krav * 100} %`,
        );
    };
    gruppe('double backflip på XXL', 30, 0.85, () => {
      const amp = R(0.6, 1),
        tau = R(0.2, 0.4),
        X = { omgange: 2, fra: R(0.12, 0.3), fejl: R(-0.05, 0.08) },
        q = prov('XXL', 'back', amp, tau, -1, X);
      tael(
        q.ok && Math.abs(q.T.flipRaw) > 540 && /^Double/.test(q.T.text),
        `double backflip XXL kast ${f(amp)} ${f(tau)} s før: ${skriv(q)}`,
      );
    });
    for (const spot of ['Medium', 'Large'])
      gruppe(`backflip på ${spot}`, 30, 0.9, () => {
        const amp = R(0.45, 1),
          tau = R(0.2, 0.4),
          X = { omgange: 1, fra: R(0.12, 0.3), fejl: R(-0.05, 0.08) },
          q = prov(spot, 'back', amp, tau, -1, X);
        // et helt hårdt kast på Large når to omgange i en tuck. Så er det en double, og den skal også lande
        tael(
          q.ok && (Math.abs(q.T.flipRaw) < 420 || (spot === 'Large' && amp > 0.8)),
          `backflip ${spot} kast ${f(amp)} ${f(tau)} s før: ${skriv(q)}`,
        );
      });
    gruppe('strakt spin på XXL, mindst 180° mere', 30, 0.85, (k) => {
      const dir = k % 2 ? 'left' : 'spin',
        amp = R(0.35, 1),
        tau = R(0.2, 0.4),
        X = { fra: R(0.12, 0.3), fejl: R(-0.05, 0.08) },
        a = prov('XXL', dir, amp, tau, 0),
        q = prov('XXL', dir, amp, tau, 1, X),
        mere = Math.abs(q.T?.spin ?? 0) - Math.abs(a.T?.spin ?? 0);
      tael(
        q.ok && mere >= 180,
        `strakt spin XXL ${dir} kast ${f(amp)} ${f(tau)} s før: ${Math.abs(a.T?.spin ?? 0)} uden, ${skriv(q)}, ${mere} mere`,
      );
    });
  },

  /** Intet ved et uheld. Folden regnes ud af pindene som i spillet, og kroppen skal følge præcis samme bane, som hvis folden slet ikke fandtes. */
  uheld() {
    // Styringens ur går videre fra tur til tur. Derfor to simuleringer med samme historie: i den ene er folden slået helt fra.
    const A = newSim(),
      B0 = newSim();
    const bane = (s0, sp, script, T) => {
      s0.respawn(sp);
      const B = [];
      let gang = 0,
        foer = false;
      const ev = run(s0, T, script, {
        every: 1 / 30,
        each: (s) => B.push(Array.from(s.rider.pos), Array.from(s.rider.rot)),
        stop: (s, t, e) => {
          const p = !!s.ctrl.folden?.paa;
          if (p && !foer) gang++;
          foer = p;
          return !!styrt(e) || (!!landing(e) && s.ctrl.landT > 0.3);
        },
      });
      return { B, gang, ev };
    };
    const ens = (navn, sp, script, T = 12) => {
      if (!valgt(navn)) return;
      const a = bane(A, sp, script, T),
        b = bane(B0, sp, (s, t) => ({ ...script(s, t), fold: 0 }), T),
        d = a.B.length === b.B.length && a.B.every((x, k) => x.every((y, j) => y === b.B[k][j])); // NaN er aldrig lig sig selv, så en ødelagt bane tæller ikke som ens
      tael(
        d && !a.gang,
        `${navn}: folden gik i gang ${a.gang} gange, banen er ${d ? 'præcis den samme' : 'EN ANDEN'} (${a.B.length / 2} billeder)`,
      );
    };
    const S = (spot) => spawnOf(sim, spot);
    // én pind alene, med og uden kast
    for (const [navn, fore, ty] of [
      ['venstre pind op', 1, 0],
      ['venstre pind ned', -1, 0],
      ['højre pind op', 0, 1],
      ['højre pind ned', 0, -1],
      ['begge pinde op', 1, 1],
      ['begge pinde ned', -1, -1],
    ]) {
      const base = [null];
      ens(
        `Large ${navn} i luften`,
        S('Large'),
        (s, t) => (
          t < 0.02 && (base[0] = thrower('pop', 0.3, 1)),
          s.ctrl.grounded ? base[0](s) : { ...base[0](s), fore, ty }
        ),
      );
    }
    // nose butter ud over kanten med et kast, og venstre pind bliver først sluppet et øjeblik efter. Højre pind står stadig, hvor kastet sluttede
    for (const spot of ['Medium', 'Large'])
      for (const [e, dir] of [
        [1, 'back'],
        [-1, 'front'],
        [1, 'cork'],
        [-1, 'spin'],
      ])
        for (const slip of spot === 'Large' ? [0, 0.15, 0.25] : [0.15]) {
          const base = [null];
          let trin = 0, // 0 = ikke begyndt, 1 = pinden holdes, 2 = på vej hjem. Det tager en tommelfinger en tiendedel
            t2 = 0;
          ens(
            `${spot} ${e > 0 ? 'nose' : 'tail'} butter med ${dir}-kast, venstre pind sluppet ${f(slip)} s efter kanten`,
            S(spot),
            (s, t) => {
              if (t < 0.02) ((base[0] = thrower(dir, 0.25, 0.8)), (trin = 0));
              const c = s.ctrl,
                i = base[0](s);
              if (trin === 0 && c.lip?.k.kind === 'kicker' && c.lip.t < 1.1) trin = 1;
              if (trin === 1 && base[0].state() === 'throw' && !c.grounded && c.airT >= slip) ((trin = 2), (t2 = t));
              return { ...i, fore: trin === 1 ? e : trin === 2 ? e * Math.max(0, 1 - (t - t2) / 0.1) : 0 };
            },
          );
        }
    // kastet kommer for sent, så højre pind først er ovre lige efter kanten
    for (const tau of [0.02, 0.05])
      for (const [e, dir] of [
        [1, 'back'],
        [-1, 'front'],
      ]) {
        const base = [null];
        let t0 = null,
          trin = 0;
        ens(
          `Large ${dir}-kast ${f(tau)} s før kanten på 0,1 s, venstre pind ${e > 0 ? 'op' : 'ned'} til 0,2 s efter`,
          S('Large'),
          (s, t) => {
            if (t < 0.02) ((base[0] = thrower(dir, tau, 1)), (t0 = null), (trin = 0));
            const c = s.ctrl,
              i = base[0](s);
            if (base[0].state() === 'throw') t0 ??= t;
            if (trin === 0 && c.lip?.k.kind === 'kicker' && c.lip.t < 1) trin = 1;
            if (trin === 1 && t0 !== null && !c.grounded && c.airT >= 0.2) trin = 2;
            const k = t0 === null ? 1 : Math.min(1, (t - t0) / 0.1);
            return {
              ...i,
              ty: t0 === null || base[0].state() === 'done' ? (i.ty ?? 0) : -i.ty + 2 * i.ty * k,
              fore: trin === 1 ? e : 0,
            };
          },
        );
      }
    // han vælger Nose eller Tail, mens højre pind stadig er holdt efter kastet, og pinden er der lidt før eller lidt efter knappen
    for (const [dir, fore] of [
      ['back', 1],
      ['front', -1],
    ])
      for (const foer of [-0.06, 0, 0.08]) {
        const base = [null];
        ens(
          `Large ${dir}-kast holdt, ${fore > 0 ? 'Nose' : 'Tail'} med venstre pind ${f(Math.abs(foer))} s ${foer < 0 ? 'efter' : 'før'} hånden`,
          S('Large'),
          (s, t) => {
            if (t < 0.02) base[0] = thrower(dir, 0.3, 0.8);
            const c = s.ctrl,
              i = base[0](s),
              T = c.pred?.t ?? 0;
            return c.grounded || base[0].state() !== 'throw'
              ? i
              : { ...i, fore: c.airT > 0.3 - foer && T > 0.4 ? fore : 0, handL: c.airT > 0.3 && T > 0.4 ? 1 : 0 };
          },
        );
      }
    // men holder han stillingen, eller laver han den på ny, så skal den komme
    const kommer = (navn, script, senest) => {
      if (!valgt(navn)) return;
      let t0 = null;
      const base = [null];
      sim.respawn(S('Large'));
      run(sim, 12, (s, t) => (t < 0.02 && (base[0] = thrower('back', 0.3, 0.8)), script(s, base[0](s), base[0])), {
        every: 1 / 480,
        each: (s) => (s.ctrl.folden?.paa ? (t0 ??= s.ctrl.airT) : 0),
        stop: slut,
      });
      tael(
        t0 !== null && t0 <= senest,
        `${navn}: folden begyndte ${t0 === null ? 'aldrig' : f(t0) + ' s efter kanten'}`,
      );
    };
    kommer(
      'begge pinde holdt fra sneen',
      (s, i, b) => ({ ...i, fore: (b.trin ||= s.ctrl.lip?.t < 1) && b.state() !== 'done' ? 1 : 0 }),
      0.45,
    );
    kommer(
      'venstre pind op, mens højre stadig er nede efter kastet',
      (s, i, b) => ({ ...i, fore: b.state() === 'throw' && s.ctrl.airT > 0.3 ? 1 : 0 }),
      0.45,
    );
    kommer(
      'begge pinde ført over i tuck lige efter kanten',
      (s, i, b) => (b.state() === 'throw' && s.ctrl.airT > 0.08 ? pinde(-1) : i),
      0.12,
    );
  },

  /** Har han fat i skien, må folden ikke rive hånden løs. Kroppen gøres mere samlet eller mere strakt, så langt hånden kan nå. */
  greb() {
    for (const [hand, lean, fore] of [
      ['handR', 0, 0],
      ['handL', 0, 0],
      ['handR', -0.8, 0],
      ['handL', 0, 0.8],
      ['handR', 0, -0.8],
    ])
      for (const [spot, dir, amp] of [
        ['Large', 'pop', 1],
        ['XXL', 'back', 0.5],
        ['XXL', 'spin', 0.5],
      ]) {
        if (!valgt(`${spot} ${dir}`)) continue;
        const I = {};
        for (const fold of [0, -1, 1]) {
          sim.respawn(spawnOf(sim, spot));
          const base = thrower(dir, 0.3, amp),
            A = [];
          let navn = null,
            holdt = 0,
            tabt = 0,
            slap = null;
          const ev = run(
            sim,
            18,
            (s) => {
              const c = s.ctrl,
                q = base(s),
                T = c.pred?.t ?? 0;
              if (c.grounded || base.state() !== 'throw' || c.airT < 0.15 || T < 0.5) return q;
              // først grebet, og så begge pinde over i folden, mens hånden sidder
              return c.airT < 0.65 || !fold
                ? { ...q, ty: 0, tx: 0, lean: c.airT < 0.65 ? lean : 0, fore: c.airT < 0.65 ? fore : 0, [hand]: 1 }
                : { ...q, ...pinde(fold), [hand]: 1 };
            },
            {
              every: 1 / 120,
              each: (s) => {
                const c = s.ctrl,
                  g = r.grab[hand === 'handR' ? 1 : 0];
                if (g) {
                  navn = g.name;
                  holdt += 1 / 120;
                  if (c.airT > 0.95 && c.pred?.t > 0.55) A.push(r.L.length() ** 2 / r.wb.dot(r.L));
                }
              },
              stop: slut,
            },
          );
          tabt = ev.filter((e) => e.type === 'slip-grab' && e.kraft).length;
          I[fold] = { I: midt(A), holdt, tabt, navn, cr: styrt(ev), T: trick(ev) };
          if (!fold) continue;
          const q = I[fold],
            o = I[0];
          tael(
            q.navn && !q.tabt && q.holdt > o.holdt - 0.12,
            `${spot} ${dir} ${q.navn ?? 'intet greb'} med ${NAVN[fold]}: holdt ${f(q.holdt)} s mod ${f(o.holdt)} uden fold, tabt ${q.tabt}, inerti ${f(q.I, 1)} mod ${f(o.I, 1)}, ${q.cr ? 'styrt ' + q.cr.why : 'landet'} ${q.T?.text ?? ''}`,
          );
        }
      }
  },

  /** På sne og rails sker der ingenting, heller ikke når begge pinde holdes i yderstilling. */
  sne() {
    const A = newSim(),
      B0 = newSim(),
      park = A.terrain.map;
    const spor = (s0, sp, script, T) => {
      s0.respawn(sp);
      const B = [];
      run(s0, T, script, {
        every: 1 / 30,
        each: (s) => (s.ctrl.grounded || s.ctrl.onRail) && B.push(...s.rider.pos),
        stop: (s) => !s.ctrl.grounded && s.ctrl.airT > 0.12,
      });
      return B;
    };
    const ens = (navn, sp, q, T) => {
      const a = spor(A, sp, (s, t) => (t > 0.8 ? q : {}), T),
        b = spor(B0, sp, (s, t) => (t > 0.8 ? { ...q, fold: 0 } : {}), T);
      tael(
        a.length > 100 && a.length === b.length && a.every((x, k) => x === b[k]),
        `${navn}: ${a.length === b.length && a.every((x, k) => x === b[k]) ? 'samme bane' : 'EN ANDEN BANE'} (${(a.length / r.pos.length) | 0} billeder)`,
      );
    };
    for (const fold of [-1, 1]) {
      for (const s of [A, B0]) s.setMap(bakke(12));
      ens(`flad sne, pindene i ${NAVN[fold]}`, { navn: 'b', x: 0, s: 60, v: 8 }, pinde(fold), 4);
      for (const s of [A, B0]) s.setMap(park);
      const a = A.terrain.rails[0].pts[0];
      ens(`rail, pindene i ${NAVN[fold]}`, { navn: 'rail', x: a.x, s: -a.z - 12, v: 7 }, pinde(fold), 4);
    }
  },

  /** Holdes pindene hele vejen ned, rækker han alligevel benene mod sneen, lige før han rammer. Rotationen reddes ikke for ham. */
  landing() {
    for (const [spot, dir, amp] of [
      ['Medium', 'pop', 1],
      ['Large', 'pop', 1],
      ['XXL', 'pop', 1],
      ['Large', 'spin', 0.5],
    ])
      for (const fold of [-1, 1]) {
        if (!valgt(`${spot} ${dir}`)) continue;
        const K = kast(spot, dir, amp, fold, { til: -1, efter: 0.4 }), // en tommelfinger slipper først lidt efter landingen
          a = K.S.filter((q) => q.T > 0.4).at(-1),
          b = K.S.at(-1),
          knae = (q) => -(q.led[0] + q.led[1]) / 2;
        // i lige luft skal det også lande. I et spin er det spillerens ansvar at slippe i tide
        tael(
          (dir !== 'pop' || !K.cr) && knae(b) < 75 && (fold > 0 || knae(a) > 85),
          `${spot} ${dir} ${NAVN[fold]} holdt hele vejen: knæene ${f(knae(a), 0)}° med 0,4 s igen og ${f(knae(b), 0)}° i nedslaget, ${K.cr ? 'styrt ' + K.cr.why : 'landet'}`,
        );
      }
  },

  /** Navnene måler kun. En strakt krop i mindst halvdelen af luften giver «Layout», og dobbelte og tredobbelte flips tælles rigtigt. */
  navn() {
    const prov = (vil, spot, dir, amp, fold, X, tw = {}) => {
      if (!valgt(vil)) return;
      Object.assign(sim.tw, { gravity: 9.81, ...tw });
      sim.respawn(spawnOf(sim, spot));
      const sp = fold ? folder(dir, 0.3, amp, fold, X) : thrower(dir, 0.3, amp),
        ev = run(sim, 25, (s) => sp(s), { stop: slut }),
        T = trick(ev);
      tael(
        T?.text === vil,
        `${spot} ${dir} ${amp} ${NAVN[fold]}: «${T?.text ?? '-'}», skulle være «${vil}» (flip ${f(T?.flipRaw, 0)}°, spin ${f(T?.spinRaw, 0)}°, strakt ${f((T?.strakt ?? 0) * 100, 0)} % af luften)${styrt(ev) ? ' styrt ' + styrt(ev).why : ''}`,
      );
      Object.assign(sim.tw, { gravity: 9.81 });
    };
    prov('Backflip', 'Large', 'back', 0.65, 0);
    prov('Backflip', 'Medium', 'back', 1, 0);
    prov('Backflip', 'XXL', 'back', 0.45, 0);
    prov('Frontflip', 'Large', 'front', 0.65, 0);
    prov('Double backflip', 'XXL', 'back', 0.65, 0);
    prov('Double backflip', 'XXL', 'back', 0.8, -1, { omgange: 2 });
    prov('Double frontflip', 'XXL', 'front', 0.8, -1, { omgange: 2 });
    prov('Layout backflip', 'Large', 'back', 1, 1, { hold: true });
    prov('Layout backflip', 'Large', 'back', 0.8, 1, { hold: true });
    prov('Triple backflip', 'XXL', 'back', 0.8, -1, { omgange: 3 }, { gravity: 5 });
  },
};
for (const [k, fn] of Object.entries(DEL)) {
  if (del !== 'alle' && !del.split(',').includes(k)) continue;
  const a = ok,
    b = n;
  fn();
  if (vis !== 'linjer') console.log(`fold ${k}: ${ok - a}/${n - b}`);
}
if (vis !== 'linjer') console.log(`fold: ${ok}/${n}`);
