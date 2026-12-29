// Den tegnede ski: buer den jævnt, eller knækker den ved leddene? Regner fladen ud på samme måde som grafikkortet, midt i en butter. node tests/sim/bue.mjs [v] [ski]
import { Matrix4, Quaternion, Vector3 } from 'three';
import { Bue } from '../../src/render/bue.js';
import { bakke, f, newSim, run } from './lib.mjs';
const G = 57.2958,
  [, , vis, kun] = process.argv;
let ok = 0,
  n = 0;
/** Skiens bund skåret i skiver på 1 cm: højden y og stedet z i et system, der følger det midterste stykke. led = [{ z, M }] fra hale til snude, vaegt(z) = [a, b, t]. */
const flade = (L, led, vaegt) => {
  const P = [];
  for (let z = L / 2 - 0.02; z > -L / 2 + 0.02; z -= 0.01) {
    const [a, b, t] = vaegt(z),
      p = new Vector3(0, 0, z - led[a].z).applyMatrix4(led[a].M).multiplyScalar(1 - t);
    P.push(p.add(new Vector3(0, 0, z - led[b].z).applyMatrix4(led[b].M).multiplyScalar(t)));
  }
  return P;
};
/** Krumningen i grader pr. 10 cm, målt over 6 cm ad gangen. */
const krum = (P) => {
  const v = P.slice(1).map((p, i) => Math.atan2(p.y - P[i].y, -(p.z - P[i].z)) * G),
    k = [];
  for (let i = 6; i < v.length; i++) k.push(((v[i] - v[i - 6]) / 6) * 10);
  return k;
};
for (const gear of kun ? [kun] : ['ski', 'board'])
  for (const e of [1, -1]) {
    const sim = newSim({ gear });
    sim.setMap(bakke(9));
    sim.respawn({ navn: 'b', x: 0, s: 60, v: 8 });
    run(sim, 1.9, (s, t) => (t > 0.6 ? { fore: e } : {}));
    const r = sim.rider,
      S = sim.snapshot(),
      k = r.skis[0],
      segs = k.segs.map((s) => ({ zc: s.zc, len: s.len })),
      inv = new Matrix4()
        .compose(
          new Vector3(S[16 * 7], S[16 * 7 + 1], S[16 * 7 + 2]),
          new Quaternion(S[16 * 7 + 3], S[16 * 7 + 4], S[16 * 7 + 5], S[16 * 7 + 6]),
          new Vector3(1, 1, 1),
        )
        .invert(),
      mat = (p, q) => inv.clone().multiply(new Matrix4().compose(p, q, new Vector3(1, 1, 1))),
      // som det blev tegnet før: to stive stykker blandet
      gl = segs.map((s, j) => ({
        z: s.zc,
        M: mat(
          new Vector3(...S.slice((14 + j) * 7, (14 + j) * 7 + 3)),
          new Quaternion(...S.slice((14 + j) * 7 + 3, (14 + j) * 7 + 7)),
        ),
      })),
      gv = (z) => {
        if (z >= segs[0].zc) return [0, 0, 0];
        if (z <= segs[4].zc) return [4, 4, 0];
        let j = 0;
        while (z < segs[j + 1].zc) j++;
        const t = (segs[j].zc - z) / (segs[j].zc - segs[j + 1].zc);
        return [j, j + 1, t * t * (3 - 2 * t)];
      },
      bue = new Bue(segs),
      ny = bue.led.map((l) => ({ z: l.z }));
    bue.regn(S, 14, (j, p, q) => (ny[j].M = mat(p, q)));
    const A = flade(r.shape.length, gl, gv),
      B = flade(r.shape.length, ny, (z) => bue.led2(z)),
      a = krum(A),
      b = krum(B),
      mx = (q) => Math.max(...q.map(Math.abs)),
      // går kurven gennem stykkernes egne midter?
      fejl = Math.max(
        ...segs.map((s, j) =>
          j === 2
            ? 0
            : new Vector3()
                .setFromMatrixPosition(ny[bue.led.findIndex((l) => Math.abs(l.z - s.zc) < 1e-9)].M)
                .distanceTo(new Vector3().setFromMatrixPosition(gl[j].M)),
        ),
      ),
      mod = (q) => Math.max(0, ...q.map((x) => -x)), // bøjer den et sted den gale vej?
      god = mx(b) < 0.72 * mx(a) && mod(b) < 0.8 && fejl < 1e-3;
    n++;
    if (god) ok++;
    console.log(
      `${god ? 'ok   ' : 'STYRT'} ${gear} ${e > 0 ? 'nose' : 'tail'} butter: skarpeste sted ${f(mx(a), 1)}° pr. 10 cm før, ${f(mx(b), 1)}° nu, og højst ${f(mod(a), 1)}° den gale vej før, ${f(mod(b), 1)}° nu. Kurven rammer stykkernes midte inden for ${f(fejl * 1000, 2)} mm`,
    );
    if (vis && vis !== 'linjer')
      console.log(
        '   før ' +
          a
            .filter((_, i) => i % 8 === 0)
            .map((q) => f(q, 1))
            .join(' ') +
          '\n   nu  ' +
          b
            .filter((_, i) => i % 8 === 0)
            .map((q) => f(q, 1))
            .join(' '),
      );
  }
if (vis !== 'linjer') console.log(`bue: ${ok}/${n}`);
