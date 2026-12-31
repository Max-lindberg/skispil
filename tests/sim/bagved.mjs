// «Behind the rider» og «Close-up» er spillerens eget blik: kameraet skal være lige bagved og over ham, i tilløbet, i luften, på et rail og i en butter. Dér er det gledet ud før.
//   node tests/sim/bagved.mjs
import { PerspectiveCamera, Vector3 } from 'three';
import { BANER } from '../../src/core/baner.js';
import { FollowCam } from '../../src/render/camera.js';
import { Operatoer } from '../../src/render/operatoer.js';
import { FX, readFx } from '../../src/render/spray.js';
import { f, newSim, run, thrower } from './lib.mjs';

const TURE = {
    'backflip fra Big Air': ['Big Air', 5, thrower('back', 0.35, 0.55)],
    'butter fra Middle Jumps': ['Middle Jumps', 5, (s, t) => (t > 0.8 && t < 2.6 ? { fore: 1 } : {})],
    'rails fra Top Rails': ['Top Rails', 6, () => ({})],
  },
  SIDE = 8, // grader ud fra lige bagved
  OVER = { follow: 0.5, close: 0.2 }, // m over rytterens midte, også i afsættet. Det gamle kamera kommer ned på 0,60 og 0,25
  sim = newSim({ map: BANER.bjerg }),
  { terrain: T, rider: r } = sim,
  vis = (x, z) => T.visible(x, z),
  c = new Vector3(),
  v = new Vector3(),
  S = new Float32Array(r.n * 7),
  F = new Float32Array(FX.N);
vis.base = (x, z) => T.base(x, -z);
let ok = 0,
  n = 0;
for (const [navn, [sted, sek, spil]] of Object.entries(TURE)) {
  const K = Object.keys(OVER).map((view) => {
    const cam = new FollowCam(new PerspectiveCamera(60, 16 / 9, 0.08, 14000));
    cam.view = view;
    cam.op = new Operatoer({ sim, fx: F, natur: {} }); // filmeren er med, som i spillet
    cam.reset();
    return { view, cam, side: 0, over: 9 };
  });
  sim.respawn(T.map.spawns.find((s) => s.navn === sted));
  run(sim, sek, spil, {
    every: 1 / 60,
    each: (_, t) => {
      sim.snapshot(S);
      readFx(sim, F);
      c.set((S[0] + S[14]) / 2, (S[1] + S[15]) / 2, (S[2] + S[16]) / 2);
      v.set(F[FX.vx], F[FX.vy], F[FX.vz]);
      for (const q of K) {
        q.cam.update(1 / 60, c, v, S, vis, F[FX.rail] ? 0 : F[FX.airT], 1, 0);
        if (t < 0.4 || sim.ctrl.crashed || Math.hypot(v.x, v.z) < 4) continue;
        const p = q.cam.cam.position,
          a = Math.atan2(c.x - p.x, p.z - c.z) - Math.atan2(v.x, -v.z);
        q.side = Math.max(q.side, Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) * 57.3);
        q.over = Math.min(q.over, p.y - c.y);
      }
    },
  });
  for (const { view, side, over } of K) {
    const godt = side < SIDE && over > OVER[view];
    n++;
    if (godt) ok++;
    console.log(
      `${godt ? '' : 'STYRT '}${navn}, ${view}: højst ${f(side, 1)}° ude til siden, mindst ${f(over, 2)} m over ham`,
    );
  }
}
console.log(`${ok}/${n}`);
