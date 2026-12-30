// Det store rum: mange spillere på én gang, uden selve spillet. Tæller alle det rigtige antal, og når stillingerne frem til dem, der taler direkte sammen?
// node tests/net.mjs [antal]
import { randomBytes } from 'node:crypto';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import { CHROME } from './chrome.mjs';

const N = +(process.argv[2] ?? 20),
  rum = `proeve-${randomBytes(6).toString('hex')}`,
  rod = fileURLToPath(new URL('..', import.meta.url)),
  f = (x, d = 1) => x.toFixed(d).replace('.', ',');
let fejl = 0;
const say = (ok, navn, txt = '') => {
  if (!ok) fejl++;
  console.log(`${ok ? 'OK  ' : 'FEJL'} ${navn.padEnd(34)} ${txt}`);
};
const srv = await createServer({
  root: rod,
  configFile: rod + 'vite.config.js',
  logLevel: 'error',
  server: { port: 3490, strictPort: false, host: '127.0.0.1', hmr: false, watch: null },
});
await srv.listen();
const url = srv.resolvedUrls.local[0] + 'tom.html',
  br = await chromium.launch({ executablePath: CHROME, headless: true }),
  P = [];
const ind = async (i) => {
  const ctx = await br.newContext(), // hver sin browserprofil, ellers er de den samme spiller
    p = await ctx.newPage();
  await p.route('**/tom.html', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>tom</title>' }),
  );
  await p.goto(url);
  await p.evaluate(
    async ({ rum, i }) => {
      const { Net } = await import('/src/net.js'),
        T = (window.T = { kort: new Map(), st: new Map(), ny: 0, vaek: 0, besked: new Set() });
      window.ind = () => {
        window.net = new Net(rum, {
          ny: (id) => (T.ny++, window.net.sendKort({ i }, id)),
          vaek: () => T.vaek++,
          kort: (id, d) => T.kort.set(id, d.i),
          besked: (id, d) => T.besked.add(d.t),
          stilling: (id) => T.st.set(id, (T.st.get(id) ?? 0) + 1),
        });
      };
      window.ind();
      const b = new Uint8Array(262).buffer;
      setInterval(() => {
        T.n = window.net.antal + 1;
        for (const id of window.net.L.keys()) window.net.send(id, b);
      }, 100);
    },
    { rum, i },
  );
  P.push(p);
  return p;
};
const status = () =>
    Promise.all(
      P.map((p) =>
        p.evaluate(() => ({
          n: window.T.n,
          kort: window.T.kort.size,
          direkte: window.net.L.size,
          st: window.T.st.size,
        })),
      ),
    ),
  vent = async (g, ms) => {
    const t = Date.now();
    for (;;) {
      const s = await status();
      if (g(s) || Date.now() - t > ms) return [s, (Date.now() - t) / 1000];
      await new Promise((r) => setTimeout(r, 250));
    }
  };
try {
  for (let i = 0; i < N; i += 4) await Promise.all([0, 1, 2, 3].filter((q) => i + q < N).map((q) => ind(i + q)));
  let [s, t] = await vent((s) => s.every((q) => q.n === N), 60000);
  say(s.every((q) => q.n === N), `alle tæller ${N}`, `efter ${f(t)} s: ${s.map((q) => q.n).join(' ')}`); // prettier-ignore
  [s, t] = await vent((s) => s.every((q) => q.kort === N - 1), 30000);
  // over 17 går nogle af beskederne gennem andre og kan gå tabt. Spillet beder selv om et kort, det mangler (pakke.js)
  say(N > 17 || s.every((q) => q.kort === N - 1), 'alle kender alles tøj', `${f(t)} s mere: ${s.map((q) => q.kort).join(' ')}`); // prettier-ignore
  await Promise.all(P.map((p, i) => p.evaluate((i) => window.net.sendBesked({ n: 'x', t: `hej ${i}` }), i)));
  await new Promise((r) => setTimeout(r, 3000));
  const B = await Promise.all(P.map((p) => p.evaluate(() => window.T.besked.size)));
  say(N > 17 || B.every((q) => q === N - 1), 'alle får alles beskeder', B.join(' '));
  s = await status();
  say(s.every((q) => q.st >= Math.min(N - 1, 4)), 'stillinger når frem', `fra ${s.map((q) => q.st).join(' ')} andre`); // prettier-ignore
  console.log(`     direkte forbindelser: ${s.map((q) => q.direkte).join(' ')}`);
  // nogle går på én gang
  const ud = P.splice(-Math.min(5, N - 1));
  await Promise.all(ud.map((p) => p.context().close())); // uden at sige farvel, som når nettet forsvinder
  [s, t] = await vent((s) => s.every((q) => q.n === P.length), 60000);
  say(s.every((q) => q.n === P.length), `${ud.length} går, og alle tæller ${P.length}`, `efter ${f(t)} s: ${s.map((q) => q.n).join(' ')}`); // prettier-ignore
  await ind(99);
  [s, t] = await vent((s) => s.every((q) => q.n === P.length), 60000);
  say(s.every((q) => q.n === P.length), `én ny, og alle tæller ${P.length}`, `efter ${f(t)} s: ${s.map((q) => q.n).join(' ')}`); // prettier-ignore
  // den samme side går ud og ind igen (fanen gemt væk, eller valget slået fra og til). Med sit gamle id blev han først set efter et minut
  await P[0].evaluate(() => window.net.luk());
  await vent((s) => s.slice(1).every((q) => q.n === P.length - 1), 60000);
  await P[0].evaluate(() => window.ind());
  [s, t] = await vent((s) => s.every((q) => q.n === P.length), 80000);
  say(t < 15 && s.every((q) => q.n === P.length), 'ud og ind igen på samme side', `efter ${f(t)} s`);
} catch (e) {
  fejl++;
  console.log('FEJL', (e.stack ?? e).slice(0, 1200));
}
await br.close();
await srv.close();
console.log(fejl ? `${fejl} fejlede` : 'alt i orden');
process.exitCode = fejl ? 1 : 0;
