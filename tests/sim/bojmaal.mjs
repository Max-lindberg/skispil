import { f, newSim, run } from './lib.mjs';
const V = (r, i) => ({ x: r.pos[i * 3], y: r.pos[i * 3 + 1], z: r.pos[i * 3 + 2] });
for (const gear of ['ski', 'board'])
  for (const [navn, inp] of [
    ['lige ud', {}],
    ['pind frem', { fore: 1 }],
    ['pind tilbage', { fore: -1 }],
    ['sving', { lean: 0.7 }],
  ]) {
    const sim = newSim({ gear });
    sim.respawn({ navn: '', x: -33, s: 90, v: 8 });
    const r = sim.rider,
      A = [],
      N = [],
      H = [],
      C = [];
    let st = 0;
    const ev = run(sim, 3.5, (s, t) => (t > 0.8 ? inp : {}), {
      each: (s, t) => {
        if (t < 1.4) return;
        const k = r.skis[0],
          P = k.segs.map((g) => g.idx * 9),
          up = (a) => {
            const fx = -r.R[a + 2],
              fy = -r.R[a + 5],
              fz = -r.R[a + 8];
            return Math.asin(fy / Math.hypot(fx, fy, fz)) * 57.3;
          },
          p = P.map(up);
        A.push(p[4] - p[2]);
        N.push(p[2] - p[0]);
        const T = s.terrain,
          h = (j) => {
            const q = V(r, k.segs[j].idx);
            return (q.y - T.visible(q.x, q.z)) * 100;
          };
        H.push([h(4), h(0)]);
        C.push(1);
      },
    });
    const m = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length),
      e4 = r.skis[0].segs.map((g) => f(g.zc));
    if (navn === 'lige ud')
      console.log(
        gear,
        'stykkernes midte langs skien (rider-z):',
        e4.join(' '),
        'laengder',
        r.skis[0].segs.map((g) => f(g.len)).join(' '),
        'haengsel-k',
        r.skis[0].hinges.map((h) => f(h.k, 0)).join(' '),
      );
    console.log(
      `${gear.padEnd(5)} ${navn.padEnd(13)} vinkel stykke4-midte ${f(m(A), 1)}°, midte-stykke0 ${f(m(N), 1)}° | højde over sneen: stykke4 ${f(m(H.map((q) => q[0])), 1)} cm, stykke0 ${f(m(H.map((q) => q[1])), 1)} cm | ${ev.some((e) => e.type === 'crash') ? 'STYRT' : 'stående'}`,
    );
  }
