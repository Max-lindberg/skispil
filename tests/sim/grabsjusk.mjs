// Grabs, som et menneske bruger dem: midt i spins og flips, med skæv timing, tilfældig pind og en knap, der bliver holdt for længe.
// node tests/sim/grabsjusk.mjs ski Large 36 '{"dirs":["spin"],"v":1}'
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
const [, , gear = 'ski', spot = 'Large', N = '36', extra = '{}'] = process.argv,
  X = JSON.parse(extra),
  sim = newSim({ gear, tw: X.tw });
let s0 = X.seed ?? 7;
const rnd = () => (s0 = (s0 * 16807) % 2147483647) / 2147483647,
  r = (a, b) => a + (b - a) * rnd(),
  dirs = X.dirs ?? ['pop', 'spin', 'left', 'back', 'front', 'cork'],
  P = {},
  T = [],
  H = [];
for (let i = 0; i < 9; i++) rnd();
let mulig = 0,
  fik = 0,
  tabt = 0,
  landG = 0,
  landU = 0,
  n = 0;
for (let q = 0; q < +N; q++) {
  const dir = dirs[q % dirs.length],
    tau = r(0.16, 0.38),
    amp = r(0.45, 1),
    hi = rnd() < 0.5 ? 0 : 1,
    hand = hi ? 'handR' : 'handL',
    tp = r(-0.12, 0.5),
    hold = rnd() < 0.5 ? 9 : r(0.4, 1.1),
    a = Math.floor(rnd() * 9),
    m = r(0.6, 1),
    lean = a === 8 ? 0 : Math.cos((a * Math.PI) / 4) * m,
    fore = a === 8 ? 0 : Math.sin((a * Math.PI) / 4) * m;
  const proev = (greb) => {
    sim.respawn(spawnOf(sim, spot));
    const base = thrower(dir, tau, amp);
    let ned = false,
      t0 = null,
      tl = 0,
      fat = null,
      holdt = 0,
      navn = null,
      slap = 0,
      sp = 0;
    const ev = run(
      sim,
      16,
      (s, t) => {
        const i = { ...base(s, t) },
          c = s.ctrl;
        if (!greb || base.state() === 'done') return i;
        const luft = !c.grounded && base.state() === 'throw';
        if (
          !ned &&
          ((tp < 0 && c.grounded && c.lip?.k.kind === 'kicker' && c.lip.t < -tp) ||
            (luft && c.airT >= Math.max(0.02, tp)))
        )
          ned = true;
        if (ned && luft && t0 === null) {
          t0 = s.time;
          tl = c.pred?.t ?? 0;
        }
        if (ned && (t0 === null || s.time - t0 < hold)) {
          i[hand] = 1;
          i.lean = lean;
          i.fore = fore;
        }
        return i;
      },
      {
        each: (s) => {
          if (
            X.spor === q &&
            greb !== !!X.uden &&
            !s.ctrl.grounded &&
            s.ctrl.airT > 0 &&
            base.state() === 'throw' &&
            sp++ % 5 === 0
          ) {
            const c = s.ctrl,
              r = s.rider,
              w = r.wb.length(),
              L = r.L.length();
            console.log(
              `luft ${f(c.airT)} tilbage ${f(c.pred?.t)} | mangler ${f((c.rest ?? 0) * 57.3, 0)}° luft til at åbne ${f((c.openIn ?? 0) * 57.3, 0)}° behov/fart ${f(c.flipNeed)} | L ${f(L, 1)} w ${f(w, 1)} inerti ${f(L / Math.max(0.1, w), 1)} | saml ${f(c.tuckR)} drej ${f(c.wspin ?? 0, 1)} drift ${f((c.drift ?? 0) * 57.3, 0)}° | raek ${f(c.reach[hi], 1)} greb ${r.grab[hi]?.name ?? '-'} vaegt ${f(c.grabW[hi], 1)} afstand ${f(c.grabDist)} ben ${f(c.p.ext)}`,
            );
          }
          if (s.rider.grab[hi]) {
            holdt += 1 / 60;
            if (fat === null) {
              fat = s.time - t0;
              navn = s.rider.grab[hi].name;
            }
          }
        },
        stop: (s, t, e) =>
          e.some((z) => z.type === 'crash') ||
          (e.some((z) => z.type === 'land' && z.trick.air > 0.6) && s.ctrl.landT > 1),
      },
    );
    slap = ev.filter((e) => e.type === 'slip-grab' && e.kraft).length;
    const land = ev.find((e) => e.type === 'land' && e.trick.air > 0.6),
      cr = ev.find((e) => e.type === 'crash'),
      T = land?.trick ?? ev.find((e) => e.type === 'bail')?.trick;
    return {
      rot: T ? `spin ${f(T.spin, 0)} flip ${f(T.flip, 0)}` : '-',
      fat,
      holdt,
      navn,
      slap,
      tl,
      ok: !!land && !cr,
      why: cr?.why,
      txt: land?.trick.text,
    };
  };
  const G = proev(true),
    U = X.kun ? null : proev(false);
  n++;
  const kan = G.tl > 0.7;
  P[dir] ??= [0, 0, 0, 0, 0];
  const p = P[dir];
  p[0]++;
  if (kan) {
    mulig++;
    p[1]++;
    if (G.fat !== null) {
      fik++;
      p[2]++;
      T.push(G.fat);
      H.push(G.holdt / Math.max(0.1, Math.min(hold, G.tl) - G.fat));
    }
  }
  tabt += G.slap;
  if (G.ok) {
    landG++;
    p[3]++;
  }
  if (U?.ok) {
    landU++;
    p[4]++;
  }
  if (X.v && (X.spor === undefined || X.spor === q))
    console.log(
      `${q} ${dir.padEnd(4)} amp ${f(amp)} tryk ${f(tp)} s, pind ${f(lean, 1)}/${f(fore, 1)} ${hi ? 'højre' : 'venstre'}, ${f(G.tl)} s tilbage: ${G.fat === null ? 'fik IKKE fat' : `${G.navn} efter ${f(G.fat)} s, holdt ${f(G.holdt)} s`}${G.slap ? ', TABT' : ''} | ${G.ok ? 'landet ' + G.txt : 'STYRT ' + G.why} ${G.rot}${U ? ` | uden greb ${U.ok ? 'landet' : 'STYRT ' + U.why} ${U.rot}` : ''}`,
    );
}
T.sort((a, b) => a - b);
const pc = (L, k) => L[Math.min(L.length - 1, Math.floor(L.length * k))];
console.log(
  `${gear} ${spot.padEnd(6)} fat ${fik}/${mulig} | tid til fat ${f(pc(T, 0.5))} s, 90 % under ${f(pc(T, 0.9))} s | holdt ${f((H.reduce((a, b) => a + b, 0) / H.length) * 100, 0)} % af tiden | tabt ${tabt} | landet ${landG}/${n} mod ${landU}/${n} uden greb | ${Object.entries(
    P,
  )
    .map(([k, v]) => `${k} fat ${v[2]}/${v[1]} land ${v[3]}/${v[4]}`)
    .join(', ')}`,
);
