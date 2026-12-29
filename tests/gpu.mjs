// Hvad bruger grafikkortet tiden på? Fryser et billede, tegner det igen og igen med én ting skjult ad gangen og måler med grafikkortets eget ur.
// node tests/gpu.mjs [lys] [bredde højde]
import { open } from './web.mjs';
const [, , lys = 'overskyet', w = '2560', h = '1440'] = process.argv,
  { page, log, close } = await open({ w: +w, h: +h, url: new URL('../dist/index.html', import.meta.url).href });
await page.evaluate(() => {
  window.testing = true;
  window.game.autoSkarp = false;
  window.ui.menu && window.ui.close();
  window.store.data.coach = 9;
});
const r = await page.evaluate(async (lys) => {
  const g = window.game,
    R = g.renderer,
    S = g.world.scene,
    C = g.camera,
    gl = R.getContext(),
    ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'),
    raf = () => new Promise((d) => requestAnimationFrame(d)),
    O = [];
  if (!ext) return { fejl: 'intet ur på grafikkortet' };
  g.setTime(lys);
  await g.applyRider('ski', false);
  g.respawn(g.map.spawns[1]);
  window.manual = true;
  for (let i = 0; i < 150; i++) {
    window.step(1 / 60);
    if (i % 3 === 0) await raf();
  }
  const tegn = () =>
    g.post.render(S, C, {
      T: g.world.T,
      sol: g.world.dir,
      dt: 1 / 60,
      t: g.time,
      lamper: g.world.T.night ? g.world.lamper(C.position) : null,
      rytter: null,
    });
  const maal = async (n = 36) => {
    const Q = [];
    for (let i = 0; i < n; i++) {
      await raf();
      const q = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      tegn();
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      Q.push(q);
    }
    const T = [];
    for (const q of Q) {
      for (let k = 0; k < 200 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); k++) await raf();
      T.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(q);
    }
    T.sort((a, b) => a - b);
    return T[T.length >> 1];
  };
  await maal(20);
  const alt = await maal(60),
    px = [gl.drawingBufferWidth, gl.drawingBufferHeight, gl.getParameter(gl.SAMPLES)],
    pr = R.getPixelRatio();
  O.push(['alt', alt, null]);
  // Grafikkortet skifter fart undervejs. Derfor skiftes der mellem med og uden, og forskellen tages par for par.
  const uden = async (navn, fra, til, n = 7) => {
    const D = [],
      U = [];
    for (let i = 0; i < n; i++) {
      const a = await maal(9);
      fra();
      await raf();
      const b = await maal(9);
      til();
      await raf();
      D.push(a - b);
      U.push(b);
    }
    D.sort((a, b) => a - b);
    U.sort((a, b) => a - b);
    O.push([navn, D[n >> 1], U[n >> 1]]);
  };
  await uden(
    'skygger tegnes ikke igen',
    () => (R.shadowMap.autoUpdate = false),
    () => (R.shadowMap.autoUpdate = true),
  );
  await uden(
    'slet ingen skygger',
    () => {
      S.traverse((o) => {
        if (o.isLight && o.castShadow) {
          o.userData.cs = 1;
          o.castShadow = false;
        }
      });
    },
    () =>
      S.traverse((o) => {
        if (o.userData.cs) o.castShadow = true;
      }),
  );
  // alt, der deler materiale, skjules sammen
  const M = new Map();
  S.traverse((o) => {
    if (!o.material || !o.visible) return;
    const m = [].concat(o.material)[0],
      i = o.geometry,
      t = ((i.index?.count ?? i.attributes.position?.count ?? 0) / 3) * (o.isInstancedMesh ? o.count : 1);
    let r = o;
    while (r.parent && r.parent !== S) r = r.parent;
    const k = r === g.view.root ? 'rytter' : m.uuid,
      e = M.get(k) ?? { o: [], t: 0, m, k };
    e.o.push(o);
    e.t += t;
    M.set(k, e);
  });
  const navn = (e) =>
    e.k === 'rytter'
      ? 'rytteren'
      : e.m === (g.world.snow.material ?? g.world.snow.mat ?? g.world.snow)
        ? 'sneen'
        : e.m === g.world.sky?.material
          ? 'himlen'
          : `${e.m.name || e.m.type} #${e.m.color?.getHexString() ?? ''} ${e.o[0].type}`;
  for (const e of [...M.values()]
    .sort((a, b) => b.t - a.t)
    .slice(0, 14)
    .concat([...M.values()].filter((e) => e.m.isShaderMaterial)))
    if (!e.set) {
      e.set = 1;
      await uden(
        `uden ${navn(e)}: ${e.o.length} dele, ${(e.t / 1000).toFixed(0)}k trekanter`,
        () => e.o.forEach((o) => (o.visible = false)),
        () => e.o.forEach((o) => (o.visible = true)),
      );
    }
  {
    const P = g.post;
    await uden(
      'scenen i 60 % i stedet for 75 %',
      () => (P.skala = 0.6),
      () => (P.skala = 0.75),
    );
    await uden(
      'scenen i 100 % i stedet for 75 %',
      () => (P.skala = 1),
      () => (P.skala = 0.75),
    );
    await uden(
      'hele filmen (direkte på skærmen)',
      () => {
        P.render = (s, c) => {
          R.setRenderTarget(null);
          R.render(s, c);
        };
      },
      () => {
        delete P.render;
      },
    );
    await uden(
      'bevægelsessløring',
      () => (P.sloer = 0),
      () => (P.sloer = 1),
    );
  }
  for (const k of [0.75, 0.5])
    await uden(
      `opløsning x ${k}`,
      () => R.setPixelRatio(pr * k),
      () => R.setPixelRatio(pr),
    );
  const L = [];
  S.traverse((o) => {
    if (o.isLight)
      L.push(
        `${o.type}${o.visible ? '' : ' (slukket)'}${o.castShadow ? ` skygge ${o.shadow.mapSize.x}x${o.shadow.mapSize.y}` : ''}`,
      );
  });
  return {
    O,
    px,
    L,
    pr,
    aa: gl.getContextAttributes().antialias,
    kald: R.info.render.calls,
    tri: R.info.render.triangles,
  };
}, lys);
if (r.fejl) console.log(r.fejl);
else {
  console.log(`${lys}: ${r.px[0]}x${r.px[1]}, udjævning ${r.aa} (${r.px[2]} prøver pr. punkt), lys: ${r.L.join(', ')}`);
  for (const [navn, d, t] of [r.O[0], ...r.O.slice(1).sort((a, b) => b[1] - a[1])])
    console.log(`${d.toFixed(2).padStart(7)} ms  ${navn}${t === null ? '' : `  (resten ${t.toFixed(2)})`}`);
}
console.log(log.length ? log.slice(0, 3).join(' / ') : 'ingen fejl');
await close();
