// Sættes ind i siden af server.mjs og melder, hvad der sker: mål, fingre, trick, fart og fejl. Starter ved et hop, så prøven bliver kort.
const ud = (n, x) =>
    fetch('/log', {
      method: 'POST',
      body: `${(performance.now() / 1000).toFixed(2)} ${n} ${typeof x === 'string' ? x : JSON.stringify(x)}`,
    }).catch(() => {}),
  rund = (x, d = 2) => +(+x).toFixed(d);
addEventListener('error', (e) => ud('FEJL', `${e.message} ${e.filename?.slice(-40)}:${e.lineno}`)); // «Script error. :0» kommer fra iOS' egen delemenu
addEventListener('unhandledrejection', (e) => ud('FEJL', String(e.reason?.stack ?? e.reason).slice(0, 500)));
for (const n of ['error', 'warn']) {
  const f = console[n];
  console[n] = (...a) => (ud('console.' + n, a.map(String).join(' ').slice(0, 500)), f(...a));
}
const id = setInterval(() => {
  if (!window.ready) return;
  clearInterval(id);
  const g = window.game,
    T = window.ui.touch,
    maal = () =>
      ud('MÅL', {
        inde: [innerWidth, innerHeight],
        tegnet: [g.canvas.width, g.canvas.height],
        hjemme: navigator.standalone,
      }),
    fra = () => rund((performance.now() - start) / 1000);
  let start = 0,
    n = 0,
    a = performance.now();
  maal();
  addEventListener('resize', () => setTimeout(maal, 1200));
  g.on('spawn', () => (start = performance.now()));
  g.on('start', () =>
    setTimeout(
      () => g.respawn(g.map.spawns.find((q) => q.navn === 'Big Air') ?? g.map.spawns.find((q) => q.navn === 'Large')),
      300,
    ),
  );
  g.on('events', (ev) => {
    for (const e of ev)
      if (e.type === 'land' || e.type === 'crash')
        ud('TRICK', {
          type: e.type,
          fra: fra(),
          navn: e.trick?.text,
          spin: rund(e.trick?.spinRaw ?? 0, 0),
          luft: rund(e.trick?.air ?? 0),
          greb: e.trick?.grabs?.map((q) => q.name ?? q.navn),
        });
  });
  const op = T.h.op.bind(T.h);
  T.h.op = (t) => {
    const lip = g.sim.ctrl.lip?.t,
      svirp = op(t);
    ud('SLIP', { svirp, x: rund(T.h.x), fra: fra(), kant: lip === undefined ? 'ingen' : rund(lip) });
    return svirp;
  };
  const billede = () => {
    n++;
    if (performance.now() - a > 3000) {
      ud('FART', {
        fps: rund((n * 1000) / (performance.now() - a), 1),
        skarp: rund(g.skarp.k),
        mode: g.mode,
        online: g.andre.antal, // antallet på skærmen, og hvor mange af de andre der er tegnet
        tegnet: [...g.andre.L.values()].filter((r) => r.fig?.vis > 0).length,
      });
      n = 0;
      a = performance.now();
    }
    requestAnimationFrame(billede);
  };
  requestAnimationFrame(billede);
}, 200);
