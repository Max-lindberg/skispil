// Passer grebets model med den ægte krop? Sammenligner inertien i fodrammen: løserens stilling, styringens mål og kroppen i fysikken. node tests/sim/model.mjs ski handR
import { f, newSim, run, spawnOf, thrower } from './lib.mjs';
import { inerti } from '../../src/core/reach.js';
import { PoseSolver } from '../../src/core/pose.js';
const [, , gear = 'ski', hand = 'handR', dir = 'spin', LX = '0', LY = '0', NAAR = '1.05'] = process.argv,
  sim = newSim({ gear }),
  r = sim.rider,
  i = hand === 'handR' ? 1 : 0,
  V3 = r.com.constructor;
sim.respawn(spawnOf(sim, 'Large'));
const base = thrower(dir, 0.28, 0.5);
let vist = false;
const minor = (I) => {
  const M = [
    [I[0], I[3], I[4]],
    [I[3], I[1], I[5]],
    [I[4], I[5], I[2]],
  ];
  let v = [0.1, 1, 0.1];
  const inv = (b) => {
    const A = M.map((q, k) => [...q, b[k]]);
    for (let c = 0; c < 3; c++) {
      for (let q = 0; q < 3; q++)
        if (q !== c) {
          const k = A[q][c] / A[c][c];
          for (let j = c; j < 4; j++) A[q][j] -= k * A[c][j];
        }
    }
    return A.map((q, k) => q[3] / q[k]);
  };
  for (let n = 0; n < 60; n++) {
    v = inv(v);
    const l = Math.hypot(...v);
    v = v.map((q) => q / l);
  }
  return v;
};
const vis = (n, I) => {
  const v = minor(I);
  console.log(
    `${n.padEnd(22)} xx ${f(I[0])} yy ${f(I[1])} zz ${f(I[2])} | xy ${f(I[3])} xz ${f(I[4])} yz ${f(I[5])} | let akse ${v.map((q) => f(q, 2)).join('/')}, ${f(Math.acos(Math.min(1, Math.abs(v[1]))) * 57.3, 0)}° fra kroppens længde`,
  );
};
run(
  sim,
  12,
  (s, t) => {
    const q = { ...base(s, t) };
    if (!s.ctrl.grounded && base.state() === 'throw' && s.ctrl.airT > 0.12) {
      q[hand] = 1;
      q.lean = +LX;
      q.fore = +LY;
    }
    return q;
  },
  {
    each: (s) => {
      const c = s.ctrl;
      if (vist || c.grounded || c.airT < +NAAR) return;
      console.log(
        `greb ${c.grabKey[i]?.navn ?? '-'} akse ${c.grabKey[i]?.ak} fat ${r.grab[i] ? 'ja' : 'nej'} afstand ${f(c.grabDist * 100, 0)} cm, vægt ${f(c.grabW[i], 1)}, model mangler ${f((c.grabP[i]?.gap ?? 0) * 100, 1)} cm, skulder ${f(c.grabP[i]?.shoulder ?? r.grabPose(i, c.grabKey[i] ?? {}, 0, 1, 0)?.shoulder)}`,
      );
      vist = true;
      const S = new PoseSolver(r.sk),
        I = new Float64Array(6),
        P = c.p;
      S.P.set(P.comX, 0.5, P.comZ);
      S.rise = 0;
      S.solve(P, 9);
      inerti(r, S, P, I);
      vis('styringens mål', [...I]);
      // den ægte krop i fodrammen
      const q = c.qF.clone().conjugate(),
        ex = ['x', 'y', 'z'],
        A = [0, 0, 0, 0, 0, 0],
        B = r.bodies.map((b, k) => k);
      let M = 0;
      const D = [];
      const R = r.I,
        ax = [new V3(1, 0, 0), new V3(0, 1, 0), new V3(0, 0, 1)].map((v) => v.applyQuaternion(c.qF));
      const mul = (a, b) => {
        let s0 = 0;
        const u = [a.x, a.y, a.z],
          w = [b.x, b.y, b.z];
        for (let m = 0; m < 3; m++) for (let n = 0; n < 3; n++) s0 += u[m] * R[m * 3 + n] * w[n];
        return s0;
      };
      vis('ægte krop', [
        mul(ax[0], ax[0]),
        mul(ax[1], ax[1]),
        mul(ax[2], ax[2]),
        mul(ax[0], ax[1]),
        mul(ax[0], ax[2]),
        mul(ax[1], ax[2]),
      ]);
      const G = c.grabP[i];
      const S2 = new PoseSolver(r.sk),
        p2 = { ...G, head: P.head, hand: P.hand, pole: P.pole, maxFlex: 9 };
      S2.P.set(G.comX, 0.5, G.comZ);
      S2.rise = 0;
      S2.solve(p2, 9);
      const h = p2.hand.map((q) => q.clone());
      p2.hand = h;
      h[1 - i].copy(G.free);
      inerti(r, S2, p2, I);
      vis('løserens stilling', [...I]);
      // hvor er delene? mål mod virkelighed i fodrammen
      const N = [
          'bækken',
          'mave',
          'bryst',
          'hoved',
          'overarm V',
          'underarm V',
          'overarm H',
          'underarm H',
          'lår V',
          'skinneben V',
          'støvle V',
          'lår H',
          'skinneben H',
          'støvle H',
        ],
        c0 = new V3(),
        c1 = new V3();
      let m0 = 0;
      for (let k = 0; k < 14; k++) {
        const m = r.sk.mass[k];
        m0 += m;
        c0.addScaledVector(S.pos[k], m);
        c1.add(new V3(r.pos[k * 3], r.pos[k * 3 + 1], r.pos[k * 3 + 2]).multiplyScalar(m));
      }
      c0.divideScalar(m0);
      c1.divideScalar(m0);
      for (let k = 0; k < 14; k++) {
        const a = S.pos[k].clone().sub(c0),
          b = new V3(r.pos[k * 3], r.pos[k * 3 + 1], r.pos[k * 3 + 2]).sub(c1).applyQuaternion(q),
          d = a.distanceTo(b);
        console.log(
          `  ${N[k].padEnd(12)} mål ${f(a.x)}/${f(a.y)}/${f(a.z)}  ægte ${f(b.x)}/${f(b.y)}/${f(b.z)}  forskel ${f(d * 100, 0)} cm`,
        );
      }
    },
    stop: () => vist,
  },
);
