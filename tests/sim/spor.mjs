// Alt om en tur uden input, billede for billede: node tests/sim/spor.mjs ski Top 55 72
import { f, newSim, run } from './lib.mjs';
const [, , gear = 'ski', navn = 'Top', a = '55', b = '72', inp = '{}', each = '1'] = process.argv,
  sim = newSim({ gear }),
  I = JSON.parse(inp);
sim.respawn(sim.terrain.map.spawns.find((s) => s.navn === navn));
let n = 0;
const o = {},
  g = (x) => f(x, 1);
const ev = run(sim, 45, () => I, {
  each: (s) => {
    const c = s.ctrl,
      r = s.rider,
      S = -r.com.z;
    if (S < +a || S > +b || n++ % +each) return;
    const q = s.terrain.sample(r.com.x, r.com.z, o),
      h = r.com.y - q.h;
    const ft = r.skis.map((k) => {
      const j = k.mid * 3,
        t = s.terrain.sample(r.pos[j], r.pos[j + 2], {});
      return `${f(r.pos[j + 1] - t.h, 2)}`;
    });
    console.log(
      `s ${g(S)} x ${f(r.com.x, 2)} v ${g(c.speed)} ${c.phase.padEnd(5)} last ${g(c.load)} | sne n (${f(q.nx, 2)} ${f(q.ny, 2)} ${f(q.nz, 2)}) krop ${f(h, 2)} ski ${ft.join('/')} | w (${g(r.wb.x)} ${g(r.wb.y)} ${g(r.wb.z)}) L ${g(r.L.length())} hjælp ${f(c.assistNm, 0)} kant ${c.lip ? `${c.lip.k.kind} ${c.lip.k.P?.navn ?? ''} ${f(c.lip.t)}` : '-'} cr ${f(c.crouch)} luft ${f(c.airT)}`,
    );
  },
  stop: (s, t, e) => e.some((x) => x.type === 'crash') || -s.rider.com.z > +b,
});
console.log(ev.map((e) => `${e.type} ${e.why ?? e.trick?.text ?? ''}`).join(', '));
