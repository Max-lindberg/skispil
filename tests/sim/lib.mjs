// Fælles hjælp til Node-prøver: kør simuleringen med et manuskript af pinde-bevægelser.
import { loadJolt } from '../../src/core/jolt.js';
import { Sim, DT, defaultRider } from '../../src/core/sim.js';
import { emptyInput } from '../../src/core/controller.js';
import { defaults } from '../../src/core/config.js';
import * as Input from '../../src/input.js';

export const J = await loadJolt();
export const newSim = (o = {}) =>
  new Sim(J, {
    rider: defaultRider(o.gear ?? 'ski'),
    tweaks: { ...defaults(), ...(o.tw ?? {}) },
    ...(o.map ? { map: o.map } : {}),
  });

/** Folden kommer af pindene, præcis som i spillet. Så kan en spiller i prøverne også folde ved et uheld. */
const foldAf = Input.foldAf ?? (() => 0);
export const medFold = (q = {}) => ({ ...emptyInput(), fold: foldAf(q.fore ?? 0, q.ty ?? 0), ...q });

/** script(sim, t) -> delvis input. Kører til T sekunder eller til stop(sim) er sand. */
export function run(sim, T, script, { stop, each, every = 1 / 60 } = {}) {
  const t0 = sim.time,
    events = [];
  let next = 0,
    n = 0;
  while (sim.time - t0 < T) {
    const t = sim.time - t0;
    if (n++ % 8 === 0) sim.input = medFold(script?.(sim, t));
    sim.step();
    events.push(...sim.drain());
    if (each && t >= next) {
      each(sim, t);
      next += every;
    }
    if (stop?.(sim, t, events)) break;
  }
  return events;
}

export { WIND, folder, pinde, thrower } from './player.mjs';
import { thrower } from './player.mjs';
export const spawnOf = (sim, navn, X = {}) => ({
  ...sim.terrain.map.spawns.find((s) => s.navn === navn),
  ...(X.v !== undefined ? { v: X.v } : {}),
  ...(X.s !== undefined ? { s: X.s } : {}),
  ...(X.x !== undefined ? { x: X.x } : {}),
});

/** Ét kast fra et startpunkt til landingen er stået (eller styrtet). */
export function kast(sim, sp, dir, tau, amp = 1, X = {}) {
  sim.respawn(sp);
  const spil = thrower(dir, tau, amp, X);
  const ev = run(sim, X.T ?? 16, spil, {
    stop: (s, t, e) =>
      e.some((x) => x.type === 'crash') ||
      (e.some((x) => x.type === 'land' && x.trick.air > 0.6) && s.ctrl.landT > 1.2),
  });
  const land = ev.find((e) => e.type === 'land' && e.trick.air > 0.6),
    cr = ev.find((e) => e.type === 'crash'),
    b = ev.find((e) => e.type === 'bail');
  return { T: land?.trick ?? b?.trick, land: !!land && !cr, why: cr?.why, v: spil.v, ev };
}
export const f = (x, d = 2) => (x === undefined || x === null || Number.isNaN(x) ? String(x) : x.toFixed(d));
export function status(sim) {
  const r = sim.rider,
    c = sim.ctrl;
  return `t=${f(sim.time)} s=${f(-r.com.z, 1)} x=${f(r.com.x, 2)} v=${f(c.speed, 1)} h=${f(c.high, 2)} ben=${f(r.com.y - r.feet.y, 2)} last=${f(c.load, 2)} err=${f((c.err ?? 0) * 57.3, 0)}° phi=${f((c.phi ?? 0) * 57.3, 0)}° beta=${f((c.beta ?? 0) * 57.3, 0)}° cr=${f(c.crouch, 2)} ${c.phase} L=${f(r.L.length(), 1)}`;
}
export { DT, emptyInput };

/** Tom, jævn bakke til sneprøver: ingen hop eller rails at ramme. */
export const bakke = (grader = 20, half = 200) => ({
  format: 'skispil-bane',
  version: 1,
  name: 'prøve',
  seed: 3,
  pisteHalf: half,
  powder: 0.42,
  profile: [
    [0, grader],
    [900, grader],
  ],
  spawns: [{ navn: 'Start', x: 0, s: 10, v: 8 }],
  objects: [],
});
