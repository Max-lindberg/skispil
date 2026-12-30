// Scenen, som toejfoto.mjs og huller.mjs deler: starter spillet i Chrome, kører rytteren hen i en bestemt situation og stiller en udstillingsdukke op.
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { open } from './web.mjs';
export const SIT = {
  stil: { sp: { x: -33, s: 60, v: 12 }, t: 3.4 },
  staa: { sp: { x: -33, s: 60, v: 2.5 }, t: 2.2 },
  sving: { sp: { x: -30, s: 60, v: 15 }, t: 2.05, inp: (t) => ({ lean: t > 0.4 ? (t < 1.2 ? -1 : 1) : 0 }) },
  nose: { sp: { x: -33, s: 60, v: 9 }, t: 2.4, inp: (t) => ({ fore: t > 1.2 ? 1 : 0 }) },
  grab: { spot: 'Large', kast: ['pop', 0.3, 1, { grab: 'handR', ga: 0.12, gb: 0.42 }], luft: 0.85 },
  mute: { spot: 'Large', kast: ['spin', 0.3, 0.5, { grab: 'handL', ga: 0.12, gb: 0.42, lean: 1 }], luft: 0.8 },
  flip: { spot: 'XXL', kast: ['back', 0.35, 0.8, {}], luft: 0.75 },
  styrt: { spot: 'XXL', kast: ['back', 0.35, 0.5, {}], vaelt: 1.0, fald: 1.5 },
  styrt2: { spot: 'XXL', kast: ['back', 0.35, 0.5, {}], vaelt: 1.0, fald: 2.6 },
  luft: { spot: 'Large', kast: ['pop', 0.3, 1, {}], luft: 0.7 },
};
/** X = {w, h, dpr, gear}. Giver siden, hvor window.koer(look, situation, lys, rettelser), window.dukke og window.foto er klar. window.hver(billede, tid) kaldes undervejs. */
export async function scene(X) {
  // Koden oversættes, før Chrome åbner. På en presset maskine nåede siden ellers ikke at åbne på de 30 sekunder, web.mjs giver den.
  const root = fileURLToPath(new URL('..', import.meta.url)),
    srv = await createServer({
      root,
      configFile: root + 'vite.config.js',
      logLevel: 'error',
      server: {
        port: 3410 + Math.floor(Math.random() * 80),
        strictPort: false,
        host: '127.0.0.1',
        hmr: false,
        watch: null,
      },
    });
  await srv.listen();
  await srv.warmupRequest('/src/main.js');
  await srv.environments?.client?.waitForRequestsIdle?.();
  const { page, log, close: luk } = await open({ w: X.w, h: X.h, dpr: X.dpr, url: srv.resolvedUrls.local[0] }),
    close = async () => {
      await luk();
      await srv.close();
    };
  const kilde = Object.fromEntries(Object.entries(SIT).map(([k, v]) => [k, { ...v, inp: v.inp?.toString() }]));
  await page
    .evaluate(
      async ({ X, kilde }) => {
        const g = window.game;
        window.manual = true;
        window.testing = true;
        window.ui?.menu && window.ui.close();
        window.store.data.coach = 9;
        document.querySelector('.hud')?.remove();
        g.autoSkarp = false;
        const P = await import('/tests/sim/player.mjs'),
          { OUTFITS } = await import('/src/render/looks.js'),
          E = { lean: 0, fore: 0, tx: 0, ty: 0, crouch: 0, handL: 0, handR: 0, brake: 0 };
        const flet = (a, b) => {
          for (const k in b)
            a[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? flet({ ...(a[k] ?? {}) }, b[k]) : b[k];
          return a;
        };
        // Situationen kan have en tid på: «staa@1.4» stopper efter 1,4 sekunder, «grab@0.6» efter 0,6 sekunder i luften og «grab@t3.5» 3,5 sekunder efter starten. Svaret siger altid, hvilket tøj figuren faktisk har på.
        // Ler: samme net i ensfarvet gråt uden sømme, tryk og struktur, så man kun ser formen. fin = andre tal til folderne (STOF i fin.js)
        window.ler = async () => {
          const MeshStandardMaterial = g.view.mMetal.constructor, // kun spillets egen kode kender three ved navn
            { HENT } = await import('/src/render/fin.js'),
            { luft } = await import('/src/render/himmel.js');
          for (const [i, o] of g.world.scene.userData.rytterLod.filter((q) => q.userData.nr !== undefined).entries()) {
            const m = new MeshStandardMaterial({ color: i ? 0xa8a49c : 0x8d8a86, roughness: 0.85, side: 2 }),
              f = g.view.fin?.felter[i];
            if (f)
              m.onBeforeCompile = (s) => {
                Object.assign(s.uniforms, { tFX: f.tFX, tFN: f.tFN, uTyk: f.uTyk });
                s.vertexShader = s.vertexShader
                  .replace('#include <common>', '#include <common>\n' + HENT)
                  .replace('#include <beginnormal_vertex>', 'hentFin(); vec3 objectNormal = finN;')
                  .replace('#include <begin_vertex>', 'vec3 transformed = finX;');
              };
            m.customProgramCacheKey = () => 'ler' + !!f;
            o.material = luft(m, true);
          }
        };
        window.koer = async (look, sit, lys, ret, vis, drej, fin) => {
          if (fin) Object.assign((await import('/src/render/fin.js')).STOF, fin);
          window.S1 = window.F1 = null;
          if (g.time0 !== lys) g.setTime(lys);
          if (sit === 'dukke') return window.dukke(look, ret, vis, drej);
          const [ov, tid] = sit.split('@'),
            S = { ...kilde[ov] };
          if (tid?.[0] === 't') S.stop = +tid.slice(1);
          else if (tid) S[S.luft !== undefined ? 'luft' : S.fald !== undefined ? 'fald' : 't'] = +tid;
          if (g.time0 !== lys) g.setTime(lys);
          g.look = structuredClone(typeof look === 'string' ? OUTFITS[look] : look);
          if (ret) flet(g.look, structuredClone(ret));
          if (g.gear !== X.gear || !window.klar) {
            g.applyRider(X.gear, false);
            window.klar = true;
          } else g.view.set(g.cfg[g.gear], g.look); // rytteren bygges kun om, når det er nødvendigt
          for (const t = performance.now(); S.kast?.[3]?.grab && g.sim.rider.paaVej && performance.now() - t < 20000;)
            await new Promise((r) => setTimeout(r, 50)); // grebene regnes i en baggrundstråd
          g.respawn({ ...(g.map.spawns.find((s) => s.navn === S.spot) ?? {}), ...(S.sp ?? {}) });
          const t0 = g.sim.time,
            kast = S.kast ? P.thrower(...S.kast) : null,
            inp = S.inp ? (0, eval)(`(${S.inp})`) : null;
          let fald = null;
          g.input.read = () => ({ ...E, ...(kast ? kast(g.sim) : {}), ...(inp ? inp(g.sim.time - t0) : {}) });
          const tegn = g.post.render;
          g.post.render = () => {};
          g.mode = 'play';
          for (let i = 0; i < 1600; i++) {
            const c = g.sim.ctrl,
              t = g.sim.time - t0;
            if (S.vaelt && !c.crashed && !c.grounded && c.airT > S.vaelt) c.crash('prøve');
            if (c.crashed) fald ??= g.sim.time;
            if (
              S.stop
                ? t > S.stop
                : S.fald
                  ? fald && g.sim.time - fald > S.fald
                  : S.luft
                    ? !c.grounded && c.airT > S.luft && t > 0.5
                    : t > S.t
            )
              break;
            g.frame(1 / 60);
            window.hver?.(i, t);
          }
          g.post.render = tegn;
          g.view.fint?.(); // de fine udgaver laves ellers først lidt efter lidt, når kameraet er tæt på
          if (X.ler) await window.ler();
          const c = g.sim.ctrl;
          const paa = g.view.garments.map((q) => q.n).join('+');
          return `${g.look.navn} (${g.look.jacket.type ?? 'gammel'}, ${g.look.pants.type ?? 'gammel'}, ${paa} punkter) ${sit} t ${(g.sim.time - t0).toFixed(2)} fart ${c.speed.toFixed(1)} ${c.phase}${c.crashed ? ' styrtet' : ''}${g.sim.rider.grab.some(Boolean) ? ' greb' : ''}`;
        };
        // Udstillingsdukken: står ret op med armene ned langs siden på en hvid baggrund. vis = alt, bukser, overdel eller brille: så ses kun det
        window.dukke = async (look, ret, vis = 'alt', drej = 0, arm = 0.34) => {
          g.look = structuredClone(typeof look === 'string' ? OUTFITS[look] : look);
          if (ret) flet(g.look, structuredClone(ret));
          if (g.gear !== X.gear || !window.klar) {
            g.applyRider(X.gear, false);
            window.klar = true;
          } else g.view.set(g.cfg[g.gear], g.look);
          const V = g.com.constructor,
            Q = g.camera.quaternion.constructor,
            sk = g.view.sk,
            o = sk.off,
            Z = new V(0, 0, 1),
            P = Array.from({ length: 14 }, () => ({ p: new V(), q: new Q() })),
            led = (i, q, top, ved) => {
              P[i].q.setFromAxisAngle(Z, q);
              P[i].p.copy(top).applyQuaternion(P[i].q).negate().add(ved);
            },
            ud = (i, l) => l.clone().applyQuaternion(P[i].q).add(P[i].p);
          P[1].p.set(0, sk.toSpine1 + sk.abd / 2, 0);
          P[2].p.set(0, sk.toSpine1 + sk.abd + sk.chest / 2, 0);
          P[3].p.copy(P[2].p).add(o.chestNeck).sub(o.headBottom);
          for (const i of [0, 1]) {
            const s = i ? 1 : -1,
              a = 4 + i * 2,
              l = 8 + i * 3;
            led(a, s * arm, o.upTop, P[2].p.clone().add(o.shoulder[i]));
            led(a + 1, s * arm * 0.8, o.foreTop, ud(a, o.upBot));
            led(l, s * 0.085, o.thTop, o.hip[i].clone());
            led(l + 1, s * 0.085, o.shTop, ud(l, o.thBot));
            led(l + 2, 0, o.bootAnkle, ud(l + 1, o.shBot));
          }
          // drejes dukken rundt, har ryggen også solen på sig
          const D = new Q().setFromAxisAngle(new V(0, 1, 0), drej);
          for (const q of P) {
            q.p.applyQuaternion(D);
            q.q.premultiply(D);
          }
          const S = Float32Array.from(g.S),
            x = -33,
            z = -60,
            y = g.sim.terrain.visible(x, z) - P[10].p.y + 0.09;
          for (let i = 0; i < 14; i++)
            S.set([P[i].p.x + x, P[i].p.y + y, P[i].p.z + z, P[i].q.x, P[i].q.y, P[i].q.z, P[i].q.w], i * 7);
          g.view.last = null;
          for (let i = 0; i < 150; i++)
            g.view.update(S, 1 / 60, { wind: [0, 0, 0], g: 9.81, t: i / 60, grab: [0, 0], sub: 3 });
          window.S1 = S;
          const F = g.fx.slice().fill(0);
          F[0] = g.fx[0];
          F[24] = -1;
          window.F1 = F;
          const v = g.view,
            H = v.head.children,
            brille = new Set(H.slice(2)),
            mine = (m) =>
              vis === 'alt' ||
              (vis === 'bukser'
                ? m.material === v.mpants
                : vis === 'overdel'
                  ? m.material === v.mjacket
                  : brille.has(m));
          v.root.traverse((m) => {
            if (m.isMesh) m.visible = mine(m);
          });
          const hvid = g.world.scene;
          hvid.children.forEach((c) => {
            if (!c.isLight && c !== v.root && !c.isDirectionalLight && vis !== 'alt') {
              c.userData.foer ??= c.visible;
              c.visible = false;
            } else if (c.userData.foer !== undefined) c.visible = c.userData.foer;
          });
          hvid.background = vis === 'alt' ? null : new v.mpants.color.constructor(0.72, 0.73, 0.74);
          return `dukke ${vis}`;
        };
        window.foto = ([yaw, pitch, dist, del, off], type = 'image/png') => {
          const S = window.S1 ?? g.S,
            F = window.F1 ?? g.fx,
            y0 = window.S1 ? 0 : Math.atan2(-F[22], -F[24]),
            p =
              del === undefined || del === null
                ? null
                : g.com
                    .clone()
                    .set(...(off ?? [0, 0, 0]))
                    .applyQuaternion(
                      g.camera.quaternion.clone().set(S[del * 7 + 3], S[del * 7 + 4], S[del * 7 + 5], S[del * 7 + 6]),
                    )
                    .add({ x: S[del * 7], y: S[del * 7 + 1], z: S[del * 7 + 2] }),
            vis = (x, z) => (p ? -1e3 : g.sim.terrain.visible(x, z));
          let ud;
          for (let i = 0; i < 12; i++) {
            g.draw(S, F, 0, 1 / 60, () => {
              g.orbit.yaw = yaw;
              g.orbit.pitch = pitch;
              g.orbit.dist = dist;
              g.orbit.shift = 0;
              g.orbit.update(p ?? g.com, vis, y0);
            });
          }
          ud = g.canvas.toDataURL(type);
          return ud;
        };
        // Flimmer: kameraet flyttes en kvart prik ad gangen, og vi ser, hvor meget prikkerne hopper ud over den jævne bevægelse. Et mønster med for små
        // detaljer blinker, når det flyttes mindre end en prik; et, der glider sammen på afstand, gør ikke. Måles på det færdige billede, som spilleren ser det.
        window.flimmer = (afstand, n = 24) => {
          const S = window.S1,
            F = window.F1,
            w = g.canvas.width,
            h = g.canvas.height,
            c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const q = c.getContext('2d', { willReadFrequently: true }),
            prik = (2 * afstand * Math.tan((g.camera.fov * Math.PI) / 360)) / h,
            L = [];
          const midt = g.com.clone().set(S[0], S[1] - 0.25, S[2]),
            tag = (i, gem) => {
              const p = midt.clone();
              p.x += i * prik * 0.25;
              g.draw(S, F, 0, 1 / 60, () => {
                g.orbit.yaw = 3.14159;
                g.orbit.pitch = 0;
                g.orbit.dist = afstand;
                g.orbit.shift = 0;
                g.orbit.update(p, () => -1e3, 0);
              });
              if (!gem) return;
              q.drawImage(g.canvas, 0, 0);
              const d = q.getImageData(0, 0, w, h).data,
                l = new Float32Array(w * h);
              for (let k = 0; k < l.length; k++) l[k] = 0.3 * d[k * 4] + 0.59 * d[k * 4 + 1] + 0.11 * d[k * 4 + 2];
              L.push(l);
            };
          for (let i = -20; i < 0; i++) tag(i, false);
          for (let i = 0; i < n; i++) tag(i, true);
          // kun prikker, hvor stoffet er: dem, der bliver anderledes, når tøjet tages væk. Kanten af silhuetten tæller ikke med
          g.view.root.visible = false;
          for (let i = 0; i < 20; i++) tag(n - 1, false);
          tag(n - 1, true);
          g.view.root.visible = true;
          const tom = L.pop(),
            er = new Uint8Array(tom.length),
            paa = [];
          for (let k = 0; k < tom.length; k++)
            er[k] = Math.abs(L[0][k] - tom[k]) > 12 && Math.abs(L[n - 1][k] - tom[k]) > 12 ? 1 : 0;
          for (let k = 3 * w + 3; k < tom.length - 3 * w - 3; k++)
            if (er[k] && er[k - 3] && er[k + 3] && er[k - 3 * w] && er[k + 3 * w]) paa.push(k);
          let s = 0,
            m = 0,
            mm = 0,
            slem = 0;
          for (const k of paa) {
            let a = 0;
            for (let i = 1; i < n - 1; i++) a += Math.abs(L[i + 1][k] - 2 * L[i][k] + L[i - 1][k]);
            s += a / (n - 2);
            m += L[0][k];
            mm += L[0][k] ** 2;
            if (a / (n - 2) > 6) slem++;
          }
          m /= paa.length;
          return {
            prikker: paa.length,
            hop: +(s / paa.length).toFixed(2),
            blinker: `${((100 * slem) / paa.length).toFixed(1)} %`,
            kontrast: +Math.sqrt(mm / paa.length - m * m).toFixed(1),
          };
        };
      },
      { X, kilde },
    )
    .catch((e) => log.push('FEJL ' + e.message));
  return { page, log, close };
}
