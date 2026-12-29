// Aben ved controlleren: tilfældige pinde og knapper i lang tid. Finder nedbrud og umulige tilstande.
// node tests/sim/abe.mjs ski 10 1      (udstyr, minutter, frø)
import { f, newSim } from './lib.mjs';
const [, , gear = 'ski', min = '5', seed = '1'] = process.argv,
  sim = newSim({ gear });
let a = +seed * 7919 + 13;
const R = () => (a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296,
  pick = (l) => l[Math.floor(R() * l.length)];
const S = new Float32Array(sim.rider.n * 7),
  n = +min * 60 * 60,
  st = { styrt: 0, tricks: 0, greb: 0, rails: 0, start: 0, maxv: 0, maxh: 0 };
let i = {},
  hold = 0,
  down = 0,
  nan = 0,
  far = 0,
  slow = 0,
  t0 = performance.now();
const names = {};
sim.respawn(pick(sim.terrain.map.spawns));
for (let k = 0; k < n; k++) {
  if (hold-- <= 0) {
    hold = 3 + R() * 50;
    const s = () => (R() < 0.35 ? 0 : R() < 0.4 ? pick([-1, 1]) : R() * 2 - 1);
    i = {
      lean: s(),
      fore: s(),
      tx: s(),
      ty: s(),
      crouch: R() < 0.3 ? R() : 0,
      handL: R() < 0.2 ? 1 : 0,
      handR: R() < 0.2 ? 1 : 0,
      brake: R() < 0.06 ? 1 : 0,
    };
  }
  sim.advance(1 / 60, i);
  sim.snapshot(S);
  if (!S.every(Number.isFinite)) {
    nan++;
    console.log(`NaN efter ${f(k / 60)} s, input ${JSON.stringify(i)}, fase ${sim.ctrl.phase}`);
    break;
  }
  for (const e of sim.drain()) {
    if (e.type === 'crash') {
      st.styrt++;
      names[e.why] = (names[e.why] ?? 0) + 1;
    }
    if (e.type === 'trick') st.tricks++;
    if (e.type === 'grab') st.greb++;
    if (e.type === 'rail') st.rails++;
  }
  const c = sim.ctrl;
  st.maxv = Math.max(st.maxv, c.speed);
  down = c.crashed ? down + 1 : 0;
  slow = c.speed < 0.6 ? slow + 1 : 0;
  for (let j = 0; j < S.length; j += 7)
    if (Math.hypot(S[j] - S[0], S[j + 1] - S[1], S[j + 2] - S[2]) > 60) {
      far++;
      break;
    }
  if (down > 100 || slow > 240 || -S[2] > 470 || Math.abs(S[0]) > 140 || S[1] < sim.terrain.height(S[0], S[2]) - 6) {
    if (S[1] < sim.terrain.height(S[0], S[2]) - 6) console.log(`faldt gennem jorden ved x ${f(S[0])} s ${f(-S[2])}`);
    st.start++;
    down = slow = 0;
    sim.respawn(pick(sim.terrain.map.spawns));
  }
}
console.log(
  `${nan || far > 60 ? 'FEJL' : 'OK'} ${gear} ${min} min, frø ${seed}: ${st.start} genstarter, ${st.styrt} styrt ${JSON.stringify(names)}, ${st.tricks} tricks, ${st.greb} greb, ${st.rails} rails, topfart ${f(st.maxv * 3.6, 0)} km/t, langt fra kroppen ${far} billeder, ${f((+min * 60000) / (performance.now() - t0), 1)}x realtid`,
);
process.exitCode = nan ? 1 : 0;
