// De andre spillere: to eller flere rigtige browsere med den byggede fil i et prøverum, koblet sammen gennem de samme offentlige relæer som i spillet.
// npm run build && node tests/andre.mjs [antal browsere] [mappe til billeder]     Fristerne er lange, for på en travl maskine tager alt flere gange så lang tid
import { randomBytes } from 'node:crypto';
import { open } from './web.mjs';

const N = +(process.argv[2] ?? 2),
  mappe = process.argv[3],
  rum = `proeve-${randomBytes(6).toString('hex')}`,
  url = new URL(`../dist/index.html?rum=${rum}`, import.meta.url).href,
  f = (x, d = 1) => (x ?? NaN).toFixed(d).replace('.', ','),
  LOOKS = ['havregryn', 'steez', 'dyne', 'penalhus', 'nordlys', 'halvfems'];
let fejl = 0;
const say = (ok, navn, txt = '') => {
  if (!ok) fejl++;
  console.log(`${ok ? 'OK  ' : 'FEJL'} ${navn.padEnd(34)} ${txt}`);
};
const B = await Promise.all(Array.from({ length: N }, () => open({ w: 1280, h: 720, url, bane: 'egen', synk: true }))),
  P = B.map((b) => b.page),
  [a, b] = P,
  alle = (g, ...x) => Promise.all(P.map((p, i) => p.evaluate(g, x.length ? x[0] : i))),
  vent = (p, g, x, timeout = 240000) =>
    p.waitForFunction(g, x, { timeout, polling: 100 }).then(
      () => true,
      () => false,
    );
try {
  await Promise.all(
    P.map((p, i) =>
      p.evaluate(
        ({ look, i }) => {
          window.testing = true;
          window.store.data.coach = 9;
          if (window.ui.menu) window.ui.close();
          const g = window.game,
            E = { lean: 0, fore: 0, tx: 0, ty: 0, crouch: 0, handL: 0, handR: 0, brake: 0 };
          g.autoSkarp = false;
          Object.assign(g.look, structuredClone(window.data.OUTFITS[look]));
          g.applyRider('ski', false);
          g.input.read = () => ({ ...E, brake: window.staa ? 1 : 0 });
          // side om side på den frie bakke. De glider langsomt, også med bremsen i, så de stilles på plads igen før hver del
          window.plads = () => {
            const { x, s } = g.map.spawns.find((s) => s.navn === 'The Wall');
            window.staa = true;
            g.respawn({ x: x - 1.8 * i, s: s - 14 + 2 * i, v: 0 });
          };
          window.plads();
        },
        { look: LOOKS[i % LOOKS.length], i },
      ),
    ),
  );
  const t0 = Date.now(),
    talt = await Promise.all(
      P.map((p) => vent(p, (n) => document.querySelector('.antal')?.textContent === `${n} online`, N)),
    );
  say(talt.every(Boolean), 'antallet står på skærmen', `${await a.evaluate(() => document.querySelector('.antal').textContent)} efter ${f((Date.now() - t0) / 1000)} s`); // prettier-ignore
  const ses = await Promise.all(P.map((p) => vent(p, (n) => [...window.game.andre.L.values()].filter((r) => r.fig?.vis === 1).length === n, N - 1))); // prettier-ignore
  say(ses.every(Boolean), 'alle ser alle', `efter ${f((Date.now() - t0) / 1000)} s`);
  if (mappe) {
    // et kamera foran dem, så man kan se dem begge to
    await alle(() => window.plads());
    await a.evaluate(() => {
      const g = window.game,
        tegn = Object.getPrototypeOf(g).draw;
      window.kamera = [2.2, 0.35, -4.6];
      g.draw = (S, F, x, y) =>
        tegn.call(g, S, F, x, y, window.kamera && ((c) => {
          const [dx, dy, dz] = window.kamera;
          c.up.set(0, 1, 0);
          c.position.set(g.com.x - 0.9 + dx, g.com.y + dy, g.com.z + dz);
          c.lookAt(g.com.x - 0.9, g.com.y - 0.1, g.com.z);
          c.fov = 42;
          c.updateProjectionMatrix();
        })); // prettier-ignore
    });
    await a.waitForTimeout(900);
    await a.screenshot({ path: `${mappe}/foran.png` });
    await a.evaluate(() => (window.kamera = [-2.4, 1.2, 4.4]));
    await a.waitForTimeout(900);
    await a.screenshot({ path: `${mappe}/bag.png` });
    await a.evaluate(() => (window.kamera = null));
    await a.waitForTimeout(600);
    await a.screenshot({ path: `${mappe}/staar.png` });
  }
  // ---- alle kører, og b's vej, som a ser den, holdes op mod den, b selv kørte
  await alle(() => window.plads());
  await a.waitForTimeout(1500);
  await alle(() => {
    const g = window.game;
    window.vej = [];
    window.staa = false;
    g.hooks.push(() => window.vej.push([g.S[0], g.S[1], g.S[2]]));
  });
  await a.evaluate(
    (x) => {
      // b er den, der står nærmest b's sted. Er der flere end to, kommer de ind i tilfældig rækkefølge
      const g = window.game,
        v = (r) => Math.abs((r.P.at(-1)?.S[0] ?? 1e9) - x),
        r = [...g.andre.L.values()].sort((p, q) => v(p) - v(q))[0];
      window.set = [];
      window.lang = [];
      g.hooks.push((dt) => {
        window.lang.push(dt);
        const m = r.fig?.anden.midte;
        if (m && r.fig.anden.rod.visible) window.set.push([m.x, m.y, m.z, r.vent]);
      });
    },
    await b.evaluate(() => window.game.S[0]),
  );
  await a.waitForTimeout(2500);
  if (mappe) await Promise.all(P.map((p, i) => p.screenshot({ path: `${mappe}/koerer${i}.png` })));
  await a.waitForTimeout(4500);
  const vej = await b.evaluate(() => window.vej),
    set = await a.evaluate(() => window.set),
    // set er midt mellem bækken og bryst, og vej er bækkenet: afstanden fra det sete punkt til b's vej. Regnet til stykkerne mellem punkterne, for på en travl maskine er der langt mellem dem
    til = (q, a, b) => {
      const d = b.map((x, i) => x - a[i]),
        l = d.reduce((s, x) => s + x * x, 0),
        k = l && l < 25 ? Math.max(0, Math.min(1, d.reduce((s, x, i) => s + x * (q[i] - a[i]), 0) / l)) : 0;
      return Math.hypot(...a.map((x, i) => x + d[i] * k - q[i]));
    },
    af = set.map((q) => vej.slice(1).reduce((m, v, i) => Math.min(m, til(q, vej[i], v)), 1e9)).sort((x, y) => x - y);
  say(af.length > 60 && af[Math.floor(af.length * 0.99)] < 0.6, 'han kører samme vej på begge skærme', `${f(af[Math.floor(af.length * 0.99)] * 100, 0)} cm fra bækkenets vej, ${af.length} billeder`); // prettier-ignore
  const net = await alle(() => {
    const q = [...window.game.andre.L.values()];
    return { vent: Math.max(...q.map((r) => r.vent)), fps: window.fps, sendt: window.game.andre.nr };
  });
  console.log('     ' + net.map((q, i) => `${'ABCDEF'[i]}: vist ${f(q.vent * 1000, 0)} ms bagud, ${f(q.fps, 0)} billeder/s`).join(' | ')); // prettier-ignore
  const L = await a.evaluate(() => window.lang.sort((x, y) => x - y));
  console.log(`     a's billeder: ${f(L[L.length >> 1] * 1000)} ms i midten, længste ${f(L.at(-1) * 1000)} ms`);
  // ---- chatten, skrevet med rigtige taster
  await b.keyboard.press('Enter');
  await b.keyboard.type('hej fra b');
  await b.keyboard.press('Enter');
  say(await vent(a, () => [...document.querySelectorAll('.chat p')].some((p) => /^Player [12]: hej fra b/.test(p.textContent)), null, 15000), 'en besked når frem'); // prettier-ignore
  const numre = () =>
    Promise.all([a, b].map((p) => p.evaluate(() => [window.game.andre.p, [...window.game.andre.L.values()][0]?.p])));
  await vent(a, () => window.game.andre.p && [...window.game.andre.L.values()][0]?.p, null, 15000);
  const [A, B2] = await numre();
  say(A[0] !== B2[0] && A[0] === B2[1] && A[1] === B2[0], 'begge er enige om numrene', `${A} / ${B2}`);
  // ---- den ene går, og skifter bane
  await b.evaluate(() => window.game.setMap({ ...structuredClone(window.game.map), name: 'Another' }));
  say(await vent(a, () => [...window.game.andre.L.values()].some((r) => !r.oensket && !r.fig)), 'på en anden bane ses han ikke'); // prettier-ignore
  say((await a.evaluate(() => document.querySelector('.antal').textContent)) === `${N} online`, '… men han tæller med');
  await B[1].close();
  const t1 = Date.now();
  say(await vent(a, (n) => document.querySelector('.antal').textContent === `${n} online`, N - 1), 'han går, og antallet falder', `efter ${f((Date.now() - t1) / 1000)} s`); // prettier-ignore
  await a.evaluate(() => {
    window.store.data.alene = true;
    window.game.andre.stop();
  });
  say(
    await a.evaluate(() => document.querySelector('.antal').hidden && !window.game.andre.L.size),
    'slået fra i menuen',
  );
} catch (e) {
  fejl++;
  console.log('FEJL', (e.stack ?? e).slice(0, 1500));
  console.log(JSON.stringify(await alle(() => [...(window.game?.andre?.L.values() ?? [])].map((r) => ({ P: r.P.length, hoert: performance.now() / 1000 - r.hoert, ser: r.ser, oensket: r.oensket, daarlig: r.daarlig, fig: !!r.fig, vis: r.fig?.vis, bane: r.kort?.bane }))).catch((q) => q.message))); // prettier-ignore
}
// et relæ, der er nede, gør ikke noget: der ringes op til otte
const slemt = [...new Set(B.flatMap((q) => q.log))].filter((l) => !/WebSocket connection to/.test(l));
say(!slemt.length, 'ingen fejl i konsollen', slemt.slice(0, 6).join('\n     '));
await Promise.all(B.map((q) => q.close().catch(() => {})));
console.log(fejl ? `${fejl} fejlede` : 'alt i orden');
process.exitCode = fejl ? 1 : 0;
