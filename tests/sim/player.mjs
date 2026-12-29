// "Spilleren" i prøverne. Uden afhængigheder, så den kan bruges både i Node og inde i Chrome.
/** Pindens stilling i windup. Kastet er den modsatte. */
export const WIND = {
  spin: [-1, 0],
  left: [1, 0],
  back: [0, 1],
  front: [0, -1],
  cork: [-0.75, 0.7],
  corkF: [-0.75, -0.7],
  pop: [0, 0],
  none: [0, 0],
};

/**
 * En "spiller", der vrider op på vej mod kanten, slipper `tau` sekunder før den, holder pinden i svævet og slipper alt ved landingen.
 * X: { wind: windup-tid, grab: 'handL'|'handR', ga/gb: hvornår grebet starter/slutter, lean, fore, tuck }
 */
export function thrower(dir, tau, amp = 1, X = {}) {
  const w = WIND[dir];
  let state = 'wait',
    air = 0;
  const f = (s) => {
    const c = s.ctrl,
      lip = c.lip,
      K = lip && lip.k.kind === (X.kind ?? 'kicker');
    if (state === 'wait') {
      if (K) f.v = c.speed;
      if (K && lip.t < tau) {
        state = 'throw';
        f.t0 = s.time;
      } else
        return K && lip.t < (X.wind ?? 1.4) ? { tx: w[0] * amp, ty: w[1] * amp, crouch: dir === 'pop' ? 1 : 0 } : {};
    }
    if (state === 'throw') {
      if (!c.grounded) air = Math.max(air, c.airT);
      else if (air > 0.3) state = 'done';
      else f.v = c.speed;
    }
    if (state === 'done') return {};
    const i = { tx: -w[0] * amp, ty: -w[1] * amp };
    if (!c.grounded) {
      const T = c.pred?.t ?? 9;
      if (X.grab && c.airT > (X.ga ?? 0.15) && T > (X.gb ?? 0.35)) {
        i[X.grab] = 1;
        i.lean = X.lean ?? 0;
        i.fore = X.fore ?? 0;
      }
      if (X.tuck) i.crouch = X.tuck;
    }
    return i;
  };
  f.v = 0;
  f.t0 = 1e9;
  f.state = () => state;
  return f;
}

/** Pindene, når han folder: -1 = tuck (venstre ned, højre op), 1 = strakt (venstre op, højre ned). */
export const pinde = (fold) => ({ fold, fore: fold, ty: -fold, tx: 0 });
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/**
 * En spiller, der kaster som `thrower`, folder i luften og slipper, når han kan se, at resten passer.
 * fold: -1 = tuck, 1 = strakt. X: { fra: sekunder efter kanten, omgange: flips i alt, mindst: så længe holder han altid, fejl: så meget for sent slipper han, senest: men aldrig med mindre tid igen end det, hold: slipper aldrig }
 * f.log viser bagefter, hvornår han begyndte og slap.
 */
export function folder(dir, tau, amp, fold, X = {}) {
  const base = thrower(dir, tau, amp, X),
    log = { fra: null, slap: null, til: null, drejet: 0 };
  let foer = null,
    maal = null,
    klar = null;
  const f = (s) => {
    const i = base(s),
      c = s.ctrl,
      r = s.rider;
    f.v = base.v;
    if (base.state() !== 'throw' || c.grounded || !c.lineB || !c.pred || c.pred.none) return i;
    const T = c.pred.t,
      a = c.airT;
    if (a < (X.fra ?? 0.2)) return i;
    log.fra ??= a;
    if (log.slap !== null) return X.efter ? X.efter(s, i) : {}; // begge pinde er sluppet
    const L = r.L.length(),
      h = r.L.clone().divideScalar(L);
    let passer = false;
    if (dir !== 'spin' && dir !== 'left') {
      // Flip: hvor langt er der igen rundt om rotationsaksen? Han tæller omgangene selv.
      const b = c.lineB.clone().addScaledVector(h, -c.lineB.dot(h)),
        n = c.lineT.clone().addScaledVector(h, -c.lineT.dot(h)),
        go = Math.atan2(h.dot(b.clone().cross(n)), b.dot(n));
      if (maal === null) {
        maal = go < 0 ? go + 2 * Math.PI : go;
        if (maal < 3.4) maal += 2 * Math.PI;
        maal += 2 * Math.PI * ((X.omgange ?? 1) - 1);
      } else log.drejet += wrap(foer - go);
      foer = go;
      passer = maal - log.drejet <= (L / (10.5 * r.inertiK)) * (T - 0.1); // så meget når han med almindelig krop
    } else {
      // Spin: peger skiene lige, når han lander, hvis han slipper nu?
      const ax = c.lineB,
        fl = (v) => v.addScaledVector(ax, -v.dot(ax)).normalize(),
        sk = fl(c.skiF.clone()),
        t = fl(c.travel.clone()),
        w = r.L.dot(ax) / (3.3 * r.inertiK),
        e = Math.atan2(sk.clone().cross(t).dot(ax), sk.dot(t)) - w * (T - 0.02);
      passer =
        T < 0.45 + Math.PI / Math.max(2, Math.abs(r.wb.dot(ax))) &&
        Math.abs(e - Math.round(e / Math.PI) * Math.PI) < 0.3; // han holder den længst muligt og slipper, sidste gang skiene kommer til at passe
    }
    if (passer && a - log.fra >= (X.mindst ?? 0.25)) klar ??= a;
    if (!X.hold && ((klar !== null && a >= klar + (X.fejl ?? 0)) || T < (X.senest ?? 0.42))) {
      log.slap = a;
      log.til = T;
      return {};
    }
    return { ...i, ...pinde(fold) };
  };
  f.v = 0;
  f.state = base.state;
  f.log = log;
  return f;
}
