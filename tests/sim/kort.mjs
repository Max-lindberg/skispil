// Kort oversigt over mange kast: node tests/sim/kort.mjs ski Medium spin,back 1 '{"tau":[0.3,0.4]}'
import { f, kast, newSim, spawnOf } from './lib.mjs';
const [, , gear = 'ski', spot = 'Medium', dirs = 'spin', amp = '1', extra = '{}'] = process.argv,
  X = JSON.parse(extra),
  sim = newSim({ gear, tw: X.tw }),
  sp = spawnOf(sim, spot, X);
for (const dir of dirs.split(','))
  for (const tau of X.tau ?? [0.2, 0.3, 0.4]) {
    const q = kast(sim, sp, dir, tau, +amp, X),
      T = q.T;
    const info = T
      ? `${(T.text || '-').padEnd(18)} spin ${f(T.spinRaw, 0).padStart(5)} flip ${f(T.flipRaw, 0).padStart(5)} luft ${f(T.air)} L ${f(T.L, 1).padStart(5)} skæv ${f(T.tilt, 0).padStart(3)} side ${f(T.side, 0).padStart(4)} frem ${f(T.fwd, 0).padStart(4)} fejl ${f((T.Lerr / Math.max(1, T.L)) * 100, 1).padStart(4)}% dist ${f(T.dist, 1)}`
      : 'intet';
    console.log(
      `${gear} ${spot.padEnd(6)} ${dir.padEnd(5)}${amp.padStart(4)} ${f(tau)} v${f(q.v, 1).padStart(5)} ${info} ${q.land ? 'LANDET ' : 'styrt ' + q.why} ${f(T?.quality)}${T?.grabs?.length ? ' ' + T.grabs.map((g) => g.navn + ' ' + f(g.t)).join(',') : ''}`,
    );
  }
