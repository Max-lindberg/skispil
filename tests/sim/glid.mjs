// Hvor godt glider han, når han bare står i sin stance og kører lige ud? Måler fart efter 6 s, og hvad hver ski gør: skrider den sidelæns, og ligger den på kant?
// node tests/sim/glid.mjs ski|board [v]
import { newSim, spawnOf } from './lib.mjs';
const gear = process.argv[2] ?? 'ski',
  vis = process.argv.includes('v'),
  f = (x, n = 1) => x.toFixed(n),
  DEG = Math.PI / 180,
  E = { lean: 0, fore: 0, tx: 0, ty: 0, crouch: 0, handL: 0, handR: 0, brake: 0 };
let ok = 0,
  n = 0;
const maal = gear === 'ski' ? [16.6, 17.4, 16.9] : [16.8, 17.6, 17.2]; // glider han dårligere end dette, bremser stancen ham
for (const [x, s, v] of [
  [-33, 60, 9],
  [-33, 60, 12],
  [30, 40, 9],
]) {
  const sim = newSim({ gear }),
    r = sim.rider,
    c = sim.ctrl;
  sim.respawn({ ...spawnOf(sim, 'Large'), x, s, v });
  const M = { skrid: [0, 0], kant: [0, 0], tryk: [0, 0], luft: 0, tyng: 0, ro: 0, k: 0 };
  let slut = 0,
    t0 = sim.time,
    k = 0;
  while (sim.time - t0 < 6 && !c.crashed) {
    if (k++ % 8 === 0) sim.input = { ...E };
    sim.step();
    if (k % 8 || sim.time - t0 < 2.5) continue;
    M.k++;
    M.ro += c.ro ?? 0;
    {
      const vh = r.vcom.clone().normalize(),
        m = r.totalNow;
      M.luft += c.acc.dot(vh) * m;
      M.tyng += -vh.y * m * sim.tw.gravity;
    }

    for (let i = 0; i < r.skis.length; i++) {
      const d = r.skiDir(i, r.com.clone()),
        u = r.skiUp(i, r.com.clone()),
        vel = r.vcom.clone(),
        nn = c.n;
      vel.addScaledVector(nn, -vel.dot(nn));
      d.addScaledVector(nn, -d.dot(nn)).normalize();
      const q = Math.atan2(vel.clone().cross(d).dot(nn), vel.dot(d));
      M.skrid[i] += q / DEG;
      if (u) M.kant[i] += Math.asin(Math.max(-1, Math.min(1, u.clone().cross(nn).dot(d)))) / DEG;
      M.tryk[i] += r.skis[i].load ?? 0;
    }
  }
  slut = r.vcom.length();
  n++;
  const godt = !c.crashed && slut >= maal[n - 1];
  if (godt) ok++;
  else console.log(`STYRT i glid: ${slut.toFixed(2)} m/s, kravet er ${maal[n - 1]}`);
  console.log(
    `${gear} v0 ${v}: ${c.crashed ? 'STYRT ' : ''}fart efter 6 s ${f(slut, 2)} m/s, ro ${f(M.ro / M.k, 2)}, langs farten: tyngde ${f(M.tyng / M.k, 1)}, luft ${f(M.luft / M.k, 1)} N, skrid ${M.skrid
      .slice(0, r.skis.length)
      .map((q) => f(q / M.k, 2))
      .join(' / ')}°, kant ${M.kant
      .slice(0, r.skis.length)
      .map((q) => f(q / M.k, 2))
      .join(' / ')}°, tryk ${M.tryk
      .slice(0, r.skis.length)
      .map((q) => f(q / M.k, 0))
      .join(' / ')}`,
  );
}
console.log(`${ok}/${n}`);
