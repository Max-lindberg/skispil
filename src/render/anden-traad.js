import { Color, Matrix3, Matrix4, Quaternion, Scene, Vector3 } from 'three';
import { ryd } from '../ryd.js';
import { LAG, moenstre } from './moenster.js';
import { RiderView } from './riderview.js';
import { harVaevet, vaevede, vaevet, vaevninger } from './vaev.js';

/**
 * Baggrundstråd: andre ryttere på bakken. Her bygges de med spillets egen rytterkode (riderview.js), og her regnes deres tøj.
 * Så kan de komme til, uden at ens eget spil mærker det: at bygge en rytter tager op til et halvt sekund, og det sker på en anden kerne.
 * Hver spiller har sin egen tråd.
 *
 * Ens egen rytter tegnes i over 30 stykker. En anden pakkes i tre: kroppen med ski, bukserne og overdelen.
 * Tråden har intet grafikkort. Relieffet i syninger og tryk bliver derfor sendt som tegning, og skærmen regner det (anden.js).
 * id er figurens nummer og er med i alle beskeder.
 *   ind  {id, byg: {cfg, look, S, skala, vaevet, sidste}}   hvem han er, hvordan han står lige nu, og de stoffer, skærmen har i forvejen. sidste = der kommer ikke flere i denne tråd
 *   ud   {id, klar: {krop, ark, stof, segs, …}}  alt, skærmen skal bruge (anden.js)
 *   ind  {id, nr, S, dt, vind, tom, klip}        en ny stilling. tom = et brugt lager, der kan bruges igen. klip = han er sat ned et nyt sted
 *   ud   {id, nr, b}                             tøjets punkter i den stilling, regnet fra kroppens midte, og til sidst stavene, hvis han har dem
 *   ind  {id, slip}                              han skal ikke tegnes mere
 */
const laerreder = [];
/** Rytteren tegner tryk og ski på lærreder, og i en tråd er der ingen side. De tegnes af processoren: billederne skal alligevel læses tilbage, og et grafikkort til tråden alene fylder 40 MB. */
function laerred() {
  const c = new OffscreenCanvas(1, 1),
    hent = c.getContext.bind(c);
  c.getContext = (slags, valg) => hent(slags, { ...valg, willReadFrequently: true });
  laerreder.push(c);
  return c;
}
globalThis.document ??= { createElement: laerred };

const figurer = new Map(), // id → {view, tøj, stofnet}. tøj = {pants, jacket}: hvor mange punkter, og hætten, som sidder fast på brystet
  sendt = new Set(); // mønstre, skærmen har fået herfra

/** Et materiales egne værdier. Nogle af dem findes først, når det bliver sat sammen med shaderen, så her lader vi, som om det sker. */
const vaerdier = (m) => {
  const uniforms = {};
  if (Object.hasOwn(m, 'onBeforeCompile')) m.onBeforeCompile({ uniforms, vertexShader: '', fragmentShader: '' });
  return uniforms;
};
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bland = (a, b, t) => a + (b - a) * t;
/** Nogle dele tegnes lidt længere væk, end de er, så stoffet altid dækker dem: bagved() i riderview.js. Dens navn og meter står i materialets nøgle, og her er, hvor på delen det gælder. */
const BAG = {
  fyld: (p, del) => (del === 2 ? 0.18 + 0.82 * Math.max(ss(0.06, -0.02, p.y), ss(0.1, 0.13, Math.abs(p.x))) : 1),
  haand: (p, del, R) => ss(-R.sk.fore / 2 - 0.02, -R.sk.fore / 2 + 0.02, p.y),
  stoevle: (p, del, R) =>
    R.board
      ? ss(-0.01, 0.05, p.y)
      : Math.max(ss(-0.01, 0.05, p.y), 0.6 * ss(-0.06, -0.035, p.y) * ss(-0.05, 0.01, p.z)),
  skaft: () => 1,
};
function bagved(m, R) {
  const [, navn, meter] = /bagved (\S+) ([\d.]+)/.exec(Object.hasOwn(m, 'customProgramCacheKey') ? m.customProgramCacheKey() : '') ?? []; // prettier-ignore
  if (!navn) return () => 0;
  if (!Object.hasOwn(BAG, navn)) {
    console.warn(`anden-traad.js: BAG has no «${navn}»`); // et nyt navn i riderview.js skal også stå her
    return () => 0;
  }
  return (p, del) => meter * BAG[navn](p, del, R);
}

/** Huden, som hud() i hoved.js maler den: blegere end farven og rød i kinder og næse, med hår i nakken og skægskygge. Det fine, som porer og læbernes kant, kan ikke ses på afstand. */
function hudfarve(c, p, u, ansigt) {
  const { r, g, b } = u.uHud.value,
    hud = ss(0.2, 0.06, Math.hypot(c.r - r, c.g - g, c.b - b)), // halsedissen er i det samme net og er ikke hud
    l = 0.3 * c.r + 0.6 * c.g + 0.1 * c.b,
    ax = Math.abs(p.x);
  if (!hud) return 0;
  let roed = 0.08,
    skaeg = 0,
    haar = 0;
  if (ansigt) {
    const k = [(ax - 0.041) / 0.021, (p.y + 0.024) / 0.019, (p.z + 0.066) / 0.03],
      t = [p.x / 0.015, (p.y + 0.024) / 0.0115, (p.z + 0.112) / 0.017],
      oere = Math.hypot((ax - 0.0805) / 0.0125, (p.y + 0.007) / 0.0345, (p.z - 0.0165) / 0.0205),
      lav = bland(bland(-0.02, -0.034, ss(0.004, 0.034, p.z)), -0.062, ss(0.036, 0.074, p.z));
    roed +=
      0.3 * Math.exp(-(k[0] ** 2 + k[1] ** 2 + k[2] ** 2)) + 0.52 * Math.exp(-(t[0] ** 2 + t[1] ** 2 + t[2] ** 2));
    roed += 0.42 * ss(0.0735, 0.0815, ax);
    skaeg = 0.9 * ss(-0.03, -0.056, p.y + 0.42 * Math.max(0, p.z + 0.022)) * ss(-0.128, -0.1, p.y) * ss(0.022, 0.004, p.z); // prettier-ignore
    haar = Math.min(1, 1.1 * ss(lav - 0.021, lav + 0.017, p.y) * ss(-0.028, -0.014, p.z) * ss(0.96, 1.22, oere));
  }
  roed = Math.min(0.85, roed);
  ['r', 'g', 'b'].forEach((q, i) => {
    const h = bland(bland(l, c[q], 0.62) * [1.03, 0.985, 0.98][i] * bland(1, [0.76, 0.8, 0.86][i], skaeg * 0.62), u.uHaar.value[q] * 0.9, skaeg * 0.17); // prettier-ignore
    c[q] = bland(c[q], bland(h * bland(1, [1.05, 0.73, 0.68][i], roed), u.uHaar.value[q], haar * 0.93), hud);
  });
  return hud;
}
/**
 * Et materiales farve, ruhed og metal i hvert punkt. Meget af udstyret får først sin farve i shaderen, og den er ikke med her, så det regnes ud én gang for alle.
 * Et punkt i udstyr.js husker to materialer og sit sted i forhold til grænsen mellem dem. Begge kommer med, så grænsen også er skarp hos de andre. graense = -2 er hjelmens skal, og -3 er huen.
 */
function overflade(m, g) {
  const u = { ...vaerdier(m), ...m.userData.u },
    A = g.attributes,
    F = m.vertexColors ? A.color : null,
    hjelm = m.defines?.HJELM !== undefined,
    noegle = m.customProgramCacheKey?.() ?? '',
    ansigt = noegle.includes('hud4true'),
    hue = noegle.includes('strik'),
    o = { c: new Color(), ru: 0, me: 0, c2: new Color(), ru2: 0, me2: 0, graense: -1 };
  return (i, p) => {
    o.graense = hue ? -3 : -1;
    o.ru = o.ru2 = m.roughness;
    o.me = o.me2 = m.metalness;
    if (u.uPal) {
      const [a, b] = [A.del.getX(i), A.del.getY(i)].map(Math.round),
        w = A.del.getW(i),
        slid = (c, j) => {
          const [plast, metal] = [u.uDy.value[j].z, u.uSl.value[j].z];
          c.copy(u.uPal.value[j]);
          const k = plast * 0.55 * ss(0.06, 0.3, w) * (1 - metal);
          c.setRGB(...c.toArray().map((x) => bland(x, x * 0.7 + 0.1, k) * (1 - 0.6 * ss(0, -0.22, w)))); // slidte kanter og snavsede riller
        };
      slid(o.c, a);
      slid(o.c2, b);
      [o.ru, o.me, o.ru2, o.me2] = [a, b].flatMap((j) => [u.uSl.value[j].y, u.uSl.value[j].z]);
      o.graense = hjelm && a === 0 && b === 0 ? -2 : A.del.getZ(i);
      return o;
    }
    o.c.copy(m.color);
    if (u.uKantF)
      o.c.copy(u.uMidt.value).lerp(u.uKantF.value, ss(0.024, 0.0015, A.kant.getX(i))); // spejlglasset
    else if (u.uS) o.c.setRGB(...[0, 1, 2].map((q) => u.uS.value.reduce((s, x) => s + x.toArray()[q], 0) / 4)); // et stel med mønster får mønstrets gennemsnit
    if (F) o.c.setRGB(o.c.r * F.getX(i), o.c.g * F.getY(i), o.c.b * F.getZ(i));
    if (u.uHud) o.ru = bland(0.95, 0.5, hudfarve(o.c, p, u, ansigt));
    o.c2.copy(o.c);
    return o;
  };
}

/** Et lærred som rå punkter i den størrelse, det skal bruges i. */
function punkter(t, skala) {
  const w = Math.max(4, Math.round(t.image.width * skala)),
    h = Math.max(4, Math.round(t.image.height * skala)),
    g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(t.image, 0, 0, w, h);
  const { flipY, colorSpace, wrapS, wrapT, anisotropy } = t;
  return { w, h, data: g.getImageData(0, 0, w, h).data.buffer, flipY, colorSpace, wrapS, wrapT, anisotropy };
}

/** Alle faste dele samlet i ét net: hvert punkt ved, hvilken kropsdel det sidder på, sin farve, hvor blankt det er, og hvor langt bagved det tegnes. Stavene er del 24 og 25. */
function samlKrop(R, stofnet, segs, skala) {
  const del = new Map(R.parts.map(({ part, obj }) => [obj, part]));
  R.skis.forEach((s, i) => del.set(s.group, 14 + i * 5));
  R.stave?.S.forEach((s, i) => del.set(s.net, 24 + i));
  const T = [],
    ark = new Map(); // billeder (skiens over- og underside, brillens rem) → deres spalte i det fælles ark
  let nv = 0,
    ni = 0;
  R.root.traverse((o) => {
    if (!o.isMesh || !o.visible || stofnet.has(o)) return;
    let a = o;
    while (a && !del.has(a)) a = a.parent;
    if (!a) return;
    const g = o.geometry,
      map = o.material.map ?? null;
    if (map && !ark.has(map)) ark.set(map, ark.size);
    T.push({ o, a, del: del.get(a), map, g });
    nv += g.attributes.position.count;
    ni += g.index?.count ?? g.attributes.position.count;
  });
  const pos = new Float32Array(nv * 3),
    nrm = new Float32Array(nv * 3),
    farve = new Float32Array(nv * 3),
    farve2 = new Float32Array(nv * 4), // farven på den anden side af en grænse, og hvor grænsen er
    flade2 = new Float32Array(nv * 2), // og dens ruhed og metal
    uv = new Float32Array(nv * 2),
    flade = new Float32Array(nv * 3), // ruhed, metal, meter bagved
    ben = new Uint8Array(nv * 4),
    vaegt = new Float32Array(nv * 4),
    ix = new Uint32Array(ni),
    M = new Matrix4(),
    N = new Matrix3(),
    p = new Vector3(),
    // arket: 1024 højt, én spalte pr. billede og en hvid til alt det andet. Den, der kun ses på afstand, får det halve
    halv = skala < 0.5 ? 0.5 : 1,
    H = 1024 * halv,
    B = 128 * halv,
    luftet = 6 * halv,
    spalte = (i, x, y) => [(i * B + luftet + x * (B - 2 * luftet)) / ((ark.size + 1) * B), y];
  let v0 = 0,
    i0 = 0;
  for (const { o, a, del: d, map, g } of T) {
    const m = o.material,
      P = g.attributes.position,
      Q = g.attributes.normal,
      U = g.attributes.uv,
      bag = bagved(m, R),
      hvordan = overflade(m, g),
      ski = o.isSkinnedMesh,
      staaende = map && map.image.height >= map.image.width,
      n = P.count;
    if (ski) M.identity();
    else M.copy(a.matrixWorld).invert().multiply(o.matrixWorld);
    N.getNormalMatrix(M);
    for (let i = 0; i < n; i++) {
      const v = v0 + i;
      p.fromBufferAttribute(P, i);
      const q = hvordan(i, p);
      q.c.toArray(farve, v * 3);
      q.c2.toArray(farve2, v * 4);
      farve2[v * 4 + 3] = q.graense;
      flade.set([q.ru, q.me, bag(p, d)], v * 3);
      flade2.set([q.ru2, q.me2], v * 2);
      p.applyMatrix4(M);
      // skiens fem stykker regnes alle i skiens egne mål, så et punkt mellem to stykker kan følge dem begge
      if (d >= 14 && d < 24 && !ski) p.z += segs[(d - 14) % 5].zc;
      p.toArray(pos, v * 3);
      if (ski) {
        let j = 0;
        while (j < 3 && p.z < segs[j + 1].zc) j++;
        const t = Math.min(1, Math.max(0, (segs[j].zc - p.z) / (segs[j].zc - segs[j + 1].zc))),
          w = t * t * (3 - 2 * t);
        ben.set([d + j, d + j + 1, 0, 0], v * 4);
        vaegt.set([1 - w, w, 0, 0], v * 4);
      } else {
        ben[v * 4] = d;
        vaegt[v * 4] = 1;
      }
      p.fromBufferAttribute(Q, i)
        .applyMatrix3(N)
        .normalize()
        .toArray(nrm, v * 3);
      // et liggende billede (remmen) lægges på højkant
      uv.set(map ? spalte(ark.get(map), staaende ? U.getX(i) : U.getY(i), staaende ? U.getY(i) : U.getX(i)) : spalte(ark.size, 0.5, 0.5), v * 2); // prettier-ignore
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) ix[i0++] = v0 + g.index.getX(i);
    else for (let i = 0; i < n; i++) ix[i0++] = v0 + i;
    v0 += n;
  }
  const lag = new OffscreenCanvas((ark.size + 1) * B, H),
    k = lag.getContext('2d', { willReadFrequently: true });
  k.imageSmoothingQuality = 'high';
  k.fillStyle = '#fff';
  k.fillRect(0, 0, lag.width, H);
  for (const [t, i] of ark) {
    const { image: b } = t;
    // billedet lægges to gange: først lidt for bredt, så farven går ud i kanten, og naboens ikke blandes ind på afstand
    for (const luft of [0, luftet]) {
      k.save();
      k.beginPath();
      k.rect(i * B, 0, B, H);
      k.clip();
      k.translate(i * B + luft, 0);
      if (b.height >= b.width) k.drawImage(b, 0, 0, B - 2 * luft, H);
      else {
        k.translate(0, H);
        k.rotate(-Math.PI / 2);
        k.scale(1, -1);
        k.drawImage(b, 0, -(B - 2 * luft), H, B - 2 * luft);
      }
      k.restore();
    }
  }
  return {
    krop: { pos, nrm, farve, farve2, uv, flade, flade2, ben, vaegt, ix },
    ark: { w: lag.width, h: H, data: k.getImageData(0, 0, lag.width, H).data.buffer },
  };
}

/** Tøjets faste oplysninger. Punkternes sted kommer med hver ny stilling. ud = det, der skal sendes, og tøj = det, tråden selv skal bruge. */
function samlStof(R, stofnet) {
  const ud = {},
    tøj = {};
  R.garments.forEach((G) => {
    const jakke = G.kind === 'jacket',
      // hætten er syet af det samme stof som trøjen, men sidder fast på brystet
      fast = jakke ? [...stofnet].filter((o) => !R.garments.some((q) => q.geo === o.geometry)) : [],
      dele = [G.geo, ...fast.map((o) => o.geometry)],
      n = dele.reduce((s, g) => s + g.attributes.position.count, 0),
      rest = new Float32Array(n * 3),
      info = new Float32Array(n * 2),
      ix = [];
    let v = 0;
    for (const g of dele) {
      rest.set(g.attributes.rest.array, v * 3);
      info.set(g.attributes.info.array, v * 2);
      for (const i of g.index.array) ix.push(v + i);
      v += g.attributes.position.count;
    }
    ud[G.kind] = { n, rest, info, ix: Uint32Array.from(ix) };
    tøj[G.kind] = { G, fast, n };
  });
  return { ud, tøj };
}
/** Tøjets farver, tryk og detaljer, så de kan sendes: tal, farver, vektorer og billeder. */
function farver(m, skala) {
  const ud = {},
    et = (v) =>
      v?.isColor || v?.isVector2 || v?.isVector3 || v?.isVector4
        ? { a: v.toArray() }
        : v?.isTexture
          ? { t: punkter(v, skala) }
          : Array.isArray(v)
            ? { l: v.map(et) }
            : { v };
  for (const [k, { value }] of Object.entries(m.userData.u))
    if (!['uDecal', 'uMoen', 'uVaev', 'uKam'].includes(k) && value !== null) ud[k] = et(value); // de tre første deler alle, og den sidste følger kameraet
  if (m.userData.tryk) ud.uTrykN = et(m.userData.tryk.tM); // trykkets højder. Skærmen gør dem til et relief
  return ud;
}

function byg(id, { cfg, look, S, skala, vaevet: har = [], sidste }) {
  const t0 = performance.now();
  harVaevet(har);
  for (const { image: b } of [moenstre(), vaevninger()]) b.data ??= new Uint8Array(b.width * b.height * b.depth * 4); // de blev smidt væk efter den forrige
  const R = new RiderView(new Scene(), cfg, look),
    stofnet = new Set();
  R.update(S, 1 / 60);
  R.root.updateMatrixWorld(true);
  R.root.traverse((o) => o.isMesh && o.geometry.attributes.rest && stofnet.add(o));
  const { ud: stof, tøj } = samlStof(R, stofnet),
    { krop, ark } = samlKrop(R, stofnet, R.segs, skala),
    { jacket, pants } = look,
    data = R.mjacket.userData.u.uMoen.value.image,
    fylde = data.width * data.height * 4,
    klar = {
      krop,
      ark,
      stof,
      farver: { pants: farver(R.mpants, skala), jacket: farver(R.mjacket, skala) },
      // de tegnede mønstre deles af alle ryttere, så kun dem, han bruger, sendes med
      moenstre: [...new Set([jacket.pattern, jacket.under?.pattern, jacket.foer?.pattern, pants.pattern])]
        .filter((n) => n in LAG && !sendt.has(n))
        .map((n) => (sendt.add(n), [n, data.data.slice(LAG[n] * fylde, (LAG[n] + 1) * fylde)])),
      vaev: vaevede()
        .filter((n) => !har.includes(n))
        .map((n) => [n, vaevet(n)]),
      // hovedets størrelse og farven på hjelmens mærker, til hjelm og hue i anden.js
      hoved: { k: Math.sqrt(R.sk.k), tryk: R.mHjelm?.userData.u.uTryk.value.toArray() ?? [0, 0, 0] },
      stave: !!R.stave,
      segs: R.segs,
      ms: 0,
    },
    flyt = new Set();
  // alle de store lagre flyttes i stedet for at blive kopieret
  const find = (o) => {
    if (ArrayBuffer.isView(o)) flyt.add(o.buffer);
    else if (o instanceof ArrayBuffer) flyt.add(o);
    else if (o && typeof o === 'object') Object.values(o).forEach(find);
  };
  find(klar);
  // mønstre og stoffer er sendt og skal ikke bruges mere her. De fylder 26 MB
  moenstre().image.data = vaevninger().image.data = null;
  klar.ms = performance.now() - t0;
  figurer.set(id, { view: R, tøj, stofnet });
  postMessage({ id, klar }, [...flyt]);
  // tegningerne er sendt, og tøjets net bruger dem ikke. De fylder ellers, så længe figuren er her. De små er pensler, som den næste skal bruge
  for (const c of laerreder.splice(0)) if (c.width * c.height > 65536) c.width = c.height = 1;
  if (sidste) {
    toem();
    setTimeout(ryd); // når den her er helt færdig, så det, den brugte, også kan gå
  }
}
/** Kroppens net er sendt, og herfra bruges kun tøjets. Udstyret, som alle figurerne er bygget af, ligger i de samme net, så det må først slippes efter den sidste. */
function toem() {
  for (const { view, stofnet } of figurer.values())
    view.root.traverse((o) => {
      if (!o.isMesh || stofnet.has(o)) return;
      for (const g of [o.geometry, o.userData.fjern, o.userData.naer]) if (g) ((g.attributes = {}), (g.index = null));
    });
}

const _p = new Vector3(),
  _n = new Vector3(),
  _q = new Quaternion(),
  _r = new Matrix3(),
  _m4 = new Matrix4();
/**
 * Sætter kroppen i en ny stilling og regner tøjet derhen. Svaret er bukser og overdel efter hinanden, hver med punkter og så retninger.
 * De er regnet ud fra kroppens midte i bækkenets egne retninger. Så følger de med rundt i et spin, når skærmen finder stedet mellem to stillinger.
 */
function skridt({ id, nr, S, dt, vind, tom, klip }) {
  const { view, tøj } = figurer.get(id);
  if (klip) view.last = null; // så falder tøjet på plads forfra (riderview.js), også når han kun er flyttet en meter
  view.update(S, dt, { wind: vind, t: nr / 30, sub: Math.max(3, Math.min(10, Math.round(dt * 240))) });
  const b = tom ?? new ArrayBuffer((tøj.pants.n + tøj.jacket.n) * 24 + (view.stave ? 56 : 0)),
    c = view.last;
  let v = 0;
  for (const k of ['pants', 'jacket']) {
    const { G, fast, n } = tøj[k],
      P = new Float32Array(b, v * 24, n * 3),
      N = new Float32Array(b, v * 24 + n * 12, n * 3);
    P.set(G.geo.attributes.position.array);
    N.set(G.geo.attributes.normal.array);
    let i = G.geo.attributes.position.count * 3;
    for (const o of fast) {
      o.updateWorldMatrix(true, false);
      const { position, normal } = o.geometry.attributes;
      for (let j = 0; j < position.count; j++, i += 3) {
        _p.fromBufferAttribute(position, j).applyMatrix4(o.matrixWorld).sub(c).toArray(P, i);
        _n.fromBufferAttribute(normal, j).transformDirection(o.matrixWorld).toArray(N, i);
      }
    }
    const e = _r.setFromMatrix4(_m4.makeRotationFromQuaternion(_q.set(-S[3], -S[4], -S[5], S[6]))).elements;
    for (const A of [P, N])
      for (let j = 0; j < n * 3; j += 3) {
        const x = A[j],
          y = A[j + 1],
          z = A[j + 2];
        A[j] = e[0] * x + e[3] * y + e[6] * z;
        A[j + 1] = e[1] * x + e[4] * y + e[7] * z;
        A[j + 2] = e[2] * x + e[5] * y + e[8] * z;
      }
    v += n;
  }
  if (view.stave) new Float32Array(b, v * 24).set(view.stave.led);
  postMessage({ id, nr, b }, [b]);
}

onmessage = ({ data }) => {
  if (data.byg) byg(data.id, data.byg);
  else if (data.slip) figurer.delete(data.id);
  else if (figurer.has(data.id)) skridt(data);
};
