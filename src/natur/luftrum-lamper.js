import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  ConeGeometry,
  CustomBlending,
  DataTexture,
  FloatType,
  HalfFloatType,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  MaxEquation,
  NearestFilter,
  NoBlending,
  OneFactor,
  RGBAFormat,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGL3DRenderTarget,
  WebGLRenderTarget,
} from 'three';
import { LAG, SKYGGE } from '../render/skygge.js';

/**
 * Lysmasterne om natten. Det er den samme lampe over det hele: i disen (luftrum-lys.js), på sneen (snow.js), på rytteren og på træer, master og folk (luft() i himmel.js).
 * Derfor passer keglen i luften sammen med pølen på sneen. Lyset falder med afstanden i anden og med hældningen, og længere ude end `R` er der intet.
 *
 * Masterne står stille, så deres lys på sneen regnes én gang for hele banen med skygger fra hop og træer og gemmes i ét kort. Det tager pladsen fra solens bagte kort, når det er nat:
 *   r = månens lys (som om dagen), gba = retningen op mod lamperne gange styrken
 * Det koster ét opslag, uanset hvor mange master der er. Kun rytterens skygge tegnes for hvert billede, fra de to stærkeste af lamperne og månen (skygge.js). Inde i en pøl er der som regel kun én, der kan ses.
 */
const HOEJDE = 8.9, // lampernes højde over sneen
  STYRKE = 1.1, // lyset dér, hvor lampen peger hen, i samme mål som solens (T.si)
  FARVE = [1, 0.95, 0.87],
  SKYGGER = 2, // så mange skygger kan rytteren have på én gang. Hver af dem tegner ham én gang til
  TOM = new Matrix4().set(0, 0, 0, 5, 0, 0, 0, 5, 0, 0, 0, 0.5, 0, 0, 0, 1); // et sted uden for kortet

const _rest = new Vector3(),
  _n = new Vector3(),
  vek = (n, f) => ({ value: Array.from({ length: n }, f) }),
  clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const LAMPER = {
  uLaT: { value: 0 }, // 1 = lamperne er tændt
  uLaF: { value: new Vector3() }, // farve gange styrke
  uLaP: vek(3, () => new Vector4()), // de to lamper, der lyser mest på rytteren, og så alle de andre som ét lys langt væk. w = styrken gange afstanden i anden
  uLaV: { value: [-1, -1, -1] }, // hvilken af de to skygger lampen har (-1 = ingen)
  uLaMaane: { value: -1 }, // det samme for månen
  uLaOp: { value: new Vector3() }, // lyset op fra sneen under ham
  uLaM: vek(SKYGGER, () => TOM.clone()), // fra verden til hans skygge set fra lampen
  uLaS: vek(SKYGGER, () => new Vector4()), // hvor skyggen kommer fra, og så langt når lampen. w = 0: fra månen
  uLaA: vek(SKYGGER, () => new Vector4()), // lampens retning og styrke
  uLaK: vek(SKYGGER, () => new Vector2()), // hvor synlig skyggen er, og hvor langt der er fra lampen til ham
  uLaFod: vek(8, () => new Vector3(0, -1e4, 0)), // begge ender af de to ski og de to skinneben: det, der står på sneen
  tLaRum: { value: null }, // lyset i luften, til alt det, der ikke er sne
  uLaRum: { value: new Vector4() },
  tLaFelt: { value: null },
  uLaFelt: { value: new Vector4() },
  uLaPlan: { value: new Vector2() },
  uLaPix: { value: 900 }, // scenens højde i billedpunkter
};

const STAERK = 1.5, // pølerne ned langs pisten: den ene af de to lamper, der lyser på det samme stykke
  SVAG = 0.3,
  LANDING = 0.8, // så lys skal en landing være i alt, når pølerne er talt med. De to lamper deles om det, der mangler
  KANT = 0.95, // det samme for kanten af et hop og den side, han kører op ad
  RYG = 3, // lampen bagfra på en, der lander. Den strejfer kun sneen, så han er lysere end den
  HOEJ = 15.6, // så høj er masten oven for landingen bag et stort hop. En almindelig når ikke ned bag knækket
  LANGT = 116; // længere væk lyser ingen lampe

/** Den lampe på masten m, der er h meter oppe og sidder i retningen o set fra det, den peger på. kant = cosinus til keglens kant, I = lyset i én meters afstand, glod = hvor meget rimen gløder om den. */
const lampe = (T, m, h, o, kant, R, I, glod) => ({
  m,
  h,
  x: m.x - o[0] * 0.3,
  y: T.base(m.x, m.s) + h,
  z: -m.s - o[2] * 0.3,
  R: Math.min(R, LANGT), // så langt når lyset
  A: new Vector4(o[0] * kant, o[1] * kant, o[2] * kant, I),
  glod,
});

/**
 * Pølerne ned langs pisten. En mast mellem to linjer lyser til begge sider, halvvejs over til den næste mast, så hver linje får en pøl fra hver side.
 * Den ene side er altid stærkest, og det skifter fra række til række. Er de lige stærke, lyser de hinandens skygger væk, og så ser både hop og rytter flade ud.
 */
function poeler(T, hoejde) {
  const R = new Map(),
    L = [];
  for (const m of T.masts) R.has(m.s) ? R.get(m.s).push(m) : R.set(m.s, [m]);
  [...R.values()].forEach((r, n) => {
    r.sort((a, b) => a.x - b.x);
    // den peger tre fjerdedele af vejen ind og lidt ned ad bakken, så den rammer de flader, rytteren kører hen imod, og den er lige så stærk, som der skal til dér
    const til = (m, D, side) => {
      const h = hoejde(m),
        a = 0.75 * D,
        l = Math.hypot(a, h),
        staerk = (n & 1 ? 1 : -1) === side,
        o = [(side * a * 0.927) / l, h / l, (a * 0.375) / l];
      L.push(lampe(T, m, h, o, 0.35, 25 + 1.05 * D, (l ** 3 / h) * (staerk ? STAERK : SVAG), staerk ? 1.2 : 0.45));
    };
    r.forEach((m, i) => {
      if (i) til(m, (m.x - r[i - 1].x) / 2, 1);
      if (i < r.length - 1) til(m, (r[i + 1].x - m.x) / 2, -1);
    });
  });
  return L;
}

/**
 * Hoppene lyses op først, som i en rigtig park: to lamper på hver landing, helst én fra hver side, og én hen over hver kant. De sidder på de master, der har fri udsigt dertil.
 * Bag et stort hop ligger landingen i læ for alt det lys, der kommer oppefra, og rytteren ses bagfra. Derfor er masterne lige oven for landingen høje dér, og en af dem har en lampe på hans ryg.
 * H = masternes højde, hvis den ikke er den almindelige. Her bestemmes den, og derfor sættes pølerne også op herfra.
 */
function hoplamper(T, H) {
  let L = [];
  const K = [],
    hoejde = (m) => H.get(m) ?? HOEJDE,
    sne = (x, s) => T.height(x, -s),
    // hvor stor en del af stederne [x, s, meter over sneen] kan se en lampe hm meter oppe på masten?
    ser = (m, hm, P) => {
      const y1 = T.base(m.x, m.s) + hm;
      let n = 0;
      for (const [x, s, o] of P) {
        const y0 = sne(x, s) + o;
        let fri = 1;
        for (let t = 0.04; t < 1 && fri; t += 0.065)
          if (y0 + (y1 - y0) * t < sne(x + (m.x - x) * t, s + (m.s - s) * t) + 0.05) fri = 0;
        n += fri;
      }
      return n / P.length;
    },
    // retningen fra stedet op mod lampen, afstanden, og hvor meget sneen dér vender mod den
    mod = (m, [x, s, o]) => {
      const d = [m.x - x, T.base(m.x, m.s) + hoejde(m) - sne(x, s) - o, s - m.s],
        r = Math.hypot(...d),
        g = (sne(x, s - 0.6) - sne(x, s + 0.6)) / 1.2; // faldet ned ad bakken
      return { o: d.map((q) => q / r), r, c: (d[1] - d[2] * g) / r / Math.hypot(1, g) };
    },
    // en lampe på m mod stedet. E = lyset, hvor den rammer, halv = så langt til siden skal den række. flad = E er på sneen og ikke på en, der vender lige mod lampen
    ret = (m, sted, E, halv, flad) => {
      const { o, r, c } = mod(m, sted),
        R = Math.min(LANGT, 1.6 * r + 15),
        v = 1 - (r / R) ** 4;
      L.push(
        lampe(
          T,
          m,
          hoejde(m),
          o,
          Math.cos(Math.min(1, 2 * Math.atan(halv / r) + 0.05)),
          R,
          (E * r * r) / (flad ? Math.max(c, 0.2) : 1) / (v * v),
          1,
        ),
      );
    },
    // den bedste mast til stederne P. sted = midten af dem. Først regnes der på afstand og hældning, og så ses der kun efter hop i vejen, til der ikke kan komme en bedre
    bedst = (M, sted, P) => {
      let b = null;
      const Q = M.map((m) => ({ m, ...mod(m, sted) })).filter((q) => q.c > 0.03);
      for (const q of Q) q.v = q.c / (q.r * q.r);
      for (const q of Q.sort((a, b) => b.v - a.v)) {
        if (b && q.v <= b.v) break;
        q.v *= ser(q.m, hoejde(q.m), P);
        if (q.v > (b?.v ?? 0)) b = q;
      }
      return b;
    },
    // lyset på sneen dér fra de lamper, der allerede er sat op
    lys = (sted, P) => {
      let E = 0;
      for (const l of L) {
        const { o, r, c } = mod(l.m, sted);
        const e = c > 0 && r < l.R ? lampeI(l, ...o, r * r) * c : 0;
        if (e > 0.02) E += e * ser(l.m, l.h, P);
      }
      return E;
    };

  // dem, der står ved siden af hinanden, har den samme landing
  for (const k of T.kickers) {
    if (!k.knuckle) continue;
    const p = (u) => [k.x0 + k.n * u, k.s0 + k.c * u],
      [x, s] = p(k.knuckle + 7),
      q = K.find((c) => c.some((a) => Math.abs(a.s - s) < 12 && Math.abs(a.x - x) < 12)),
      e = { k, p, x, s, kant: [p(k.L - 4)[0], p(k.L - 4)[1], 0.06], op: [9, 5, 1.5].map((u) => [...p(k.L - u), 0.06]) };
    q ? q.push(e) : K.push([e]);
  }
  const hop = K.map((q) => {
    const xs = q.map((a) => a.x),
      x = (Math.min(...xs) + Math.max(...xs)) / 2,
      { k, p, s } = q.sort((a, b) => b.k.lipRel - a.k.lipRel)[0],
      ned = [3, 7, 11].map((u) => p(k.knuckle + u)[1]),
      M = T.masts.filter((m) => Math.hypot(m.x - x, m.s - s) < 85);
    return { q, k, x, s, ned, M, bred: Math.max(...xs) - Math.min(...xs), bag: null };
  });
  // Først masternes højde, for den bestemmer, hvem der kan se hvad
  for (const h of hop) {
    const { q, k, x, s, ned, M } = h,
      ryg = ned.map((v) => [x, v, 1.1]),
      afst = (m) => Math.hypot(m.x - x, m.s - s),
      oven = M.filter((m) => m.s < s - 3).sort((a, b) => afst(a) - afst(b));
    for (const side of [-1, 1]) {
      const m = oven.find((m) => (m.x - x) * side > 2 && m.s > s - 38);
      if (m && k.lipRel > 4 && ser(m, hoejde(m), ryg) < 0.9 && ser(m, HOEJ, ryg) > 0.6) H.set(m, HOEJ);
    }
    // Kan ingen af dem se ham helt nede på landingen, får han lyset fra den nærmeste alligevel (`ryg` i #kilder). Sneen får det ikke
    h.bag = oven.find((m) => ser(m, hoejde(m), ryg) > 0.6) ?? oven[0];
    // Står den nærmeste mast ud for kanten, strejfer den kun den side, han kører op ad. Er den høj, rammer den
    const kant = bedst(M, q[0].kant, q[0].op);
    if ((!kant || kant.c < 0.16) && k.lipRel > 3) {
      const m = M.filter((m) => Math.abs(m.s - q[0].kant[1]) < 14).sort((a, b) => afst(a) - afst(b))[0];
      if (m) H.set(m, HOEJ);
    }
  }
  L = poeler(T, hoejde);
  for (const { q, k, x, s, ned, bred, M, bag } of hop) {
    const f = clamp(k.lipRel / 4, 0.55, 1), // de små hop skal ikke lyse op som de store
      P = ned.map((v) => [x, v, 0.06]),
      midt = [x, s, 0.06],
      to = [-1, 1].map((side) => bedst(M.filter((m) => (m.x - x) * side > 2), midt, P)).filter(Boolean); // prettier-ignore
    if (to.length === 2 && Math.min(to[0].v, to[1].v) < 0.1 * Math.max(to[0].v, to[1].v))
      to.splice(to[0].v < to[1].v ? 0 : 1, 1);
    if (to.length === 1) {
      const b = bedst(M.filter((m) => m !== to[0].m), midt, P); // prettier-ignore
      if (b) to.push(b);
    }
    const E = Math.max(LANDING * f - lys(midt, P), 0.2) / to.length;
    // er landingen bred, tager de hver sin halvdel
    for (const { m } of to) ret(m, bred > 10 ? [x + (Math.sign(m.x - x) * bred) / 4, s, 0.06] : midt, E, bred > 10 ? bred / 4 + 8 : 8, true); // prettier-ignore
    if (bag) {
      ret(bag, [x, ned[1], 1.2], RYG * f, bred / 2 + 6, false);
      L.at(-1).ryg = true;
    }
    // hver kant får sin lampe, hvis den ikke allerede står i lyset fra naboens eller fra en pøl
    for (const { k, kant, op } of q) {
      const mangler = KANT * f - lys(kant, op),
        b = mangler > 0.15 && bedst(M, kant, op);
      if (b) ret(b.m, kant, mangler, k.halfW + 3, true);
    }
  }
  return L;
}

const husk = new WeakMap();
/** Alle lamper på banen og masternes højde. Regnes én gang pr. bane: både masternes hoveder (world.js), glimtene i sneen (snow.js) og lyset her skal bruge dem. */
function anlaeg(T) {
  let q = husk.get(T);
  if (q?.master !== T.masts) {
    const H = new Map();
    husk.set(T, (q = { master: T.masts, H, L: hoplamper(T, H) }));
  }
  return q;
}
export const lamper = (T) => anlaeg(T).L;
export const mastehoejde = (T, m) => anlaeg(T).H.get(m) ?? HOEJDE;

/**
 * En lampes styrke divideret med afstanden i anden. o = retningen op mod lampen, r2 = afstanden i anden, R og A som i `lampe()`.
 * Pølerne har brede kegler (under 0,5). Skal en af dem lyse langt ud, er den skærmet for neden, så der ikke bliver hvidt lige under masten.
 * Den samme står i JavaScript nedenfor.
 */
export const LAMPE_GLSL = `
float lampeI(highp vec3 o, highp float r2, highp float R, highp vec4 A){
  highp float k = r2 / (R * R); if (k >= 1.0) return 0.0;
  float c = length(A.xyz), v = 1.0 - k * k; vec3 x = A.xyz / c; bool bred = c < 0.5;
  float ned = bred ? pow(min(1.0, x.y / max(o.y, 0.02)), clamp((0.62 - x.y) * 6.7, 0.0, 2.0)) : 1.0;
  return (smoothstep(c, mix(c, 1.0, 0.954), dot(o, x)) + (bred ? 0.02 : 0.0)) * ned * A.w * v * v / max(r2, 1.5);
}`;
function lampeI({ R, A }, x, y, z, r2) {
  const k = r2 / (R * R);
  if (k >= 1) return 0;
  const c = Math.hypot(A.x, A.y, A.z),
    t = clamp(((x * A.x + y * A.y + z * A.z) / c - c) / ((1 - c) * 0.954), 0, 1),
    v = 1 - k * k,
    bred = c < 0.5,
    ned = bred ? Math.min(1, A.y / c / Math.max(y, 0.02)) ** clamp((0.62 - A.y / c) * 6.7, 0, 2) : 1;
  return ((t * t * (3 - 2 * t) + (bred ? 0.02 : 0)) * ned * A.w * v * v) / Math.max(r2, 1.5);
}

/** Rytterens skygge fra lamperne. Bruges sammen med SKYGGE_GLSL, for den ligger i samme kort som hans skygge fra solen. */
export const LAMPESKYGGE_GLSL = `
uniform float uLaT; uniform vec3 uLaF; uniform highp mat4 uLaM[${SKYGGER}]; uniform highp vec4 uLaS[${SKYGGER}]; uniform highp vec2 uLaK[${SKYGGER}];
// 1 = fri. Kanten er skarp ved skiene og bliver blødere, jo længere væk fra ham skyggen falder
float laSkygge(int i, highp vec3 P){
  if (uLaK[i].x <= 0.0) return 1.0;
  highp vec4 q = uLaM[i] * vec4(P, 1.0); if (q.w <= 0.0) return 1.0;
  q.xyz /= q.w; vec2 e = abs(q.xy - 0.5); if (max(e.x, e.y) >= 0.49 || q.z <= 0.0) return 1.0;
  float w; if (uLaS[i].w == 0.0) w = (q.z - 0.5) * 0.02; else { float r = distance(P, uLaS[i].xyz); w = 0.06 * (r - uLaK[i].y) / r; }
  w = clamp(w, 0.0022, 0.05); highp float z = min(q.z - 0.0024, 0.9999); float s = 0.0; mat2 R = skDrej(); highp vec2 u = q.xy * 0.5 + vec2(i & 1, i >> 1) * 0.5;
  // først fire prøver. Er de enige, er der ingen kant her, og så er det nok: det gælder næsten hele feltet omkring ham
  for (int k = 1; k < 8; k += 2) s += step(z, textureLod(uSkR, u + R * SKP[k] * (w * 0.5), 0.0).r);
  if (s > 3.5) return 1.0; if (s < 0.5) return 1.0 - uLaK[i].x;
  for (int k = 0; k < 8; k += 2) s += step(z, textureLod(uSkR, u + R * SKP[k] * (w * 0.5), 0.0).r);
  return 1.0 - uLaK[i].x * (1.0 - s * 0.125);
}`;

/** Til sneen: lampernes lys fra kortet, minus det, rytteren står i vejen for. Giver tallet for månen tilbage. */
export const LAMPESNE_GLSL = `
uniform highp vec4 uLaA[${SKYGGER}]; uniform highp vec3 uLaFod[8];
vec3 gLampe = vec3(0.0); // retningen op mod lamperne gange styrken
// Klos op ad ski og støvler er der mørkt, hvor mange lamper der end er. Uden det svæver han, når de lyser hinandens skygger væk. Løfter han sig fra sneen, er det væk af sig selv
float taetPaa(highp vec3 P){
  highp vec3 v = P - uLaFod[4]; if (dot(v, v) > 4.0) return 1.0; float k = 1.0;
  for (int i = 0; i < 8; i += 2) { highp vec3 q = P - uLaFod[i], d = uLaFod[i + 1] - uLaFod[i]; float r = length(q - d * clamp(dot(q, d) / max(dot(d, d), 1e-4), 0.0, 1.0)); k *= 1.0 - (i < 4 ? 0.5 * exp(-max(r - 0.05, 0.0) * 14.0) : 0.4 * exp(-max(r - 0.06, 0.0) * 5.0)); }
  return k;
}
float natSkygge(highp vec3 P, vec3 N, vec4 kort){
  float m = kort.r; gLampe = kort.gba; highp vec3 A = P + N * 0.011;
  for (int i = 0; i < ${SKYGGER}; i++) {
    float s = 1.0 - laSkygge(i, A); if (s <= 0.0) continue;
    if (uLaS[i].w == 0.0) { m = min(m, 1.0 - s); continue; }
    highp vec3 o = uLaS[i].xyz - P; highp float r2 = dot(o, o); o /= sqrt(r2); gLampe -= o * min(lampeI(o, r2, uLaS[i].w, uLaA[i]) * s, max(dot(gLampe, o), 0.0)); // aldrig mere, end der er: ligger der et hop i vejen, er lampen allerede væk
  }
  float t = taetPaa(P); gLampe *= t; return m * t;
}
// Månens lys på sneen om natten. Månen er så svag, at dens skygger godt må være lidt slørede, og så skal de store kort ikke slås op
float sneNat(highp vec3 P, vec3 N){
  highp vec2 u = (P.xz - uSkFastO.xy) * uSkFastO.zw; bool inde = u.x > 0.0 && u.y > 0.0 && u.x < 1.0 && u.y < 1.0;
  vec4 k = inde ? textureLod(uSkFast, u, 0.0) : vec4(0.0); if (!inde || N.y < 0.45) k.r = solSkygge(P, N);
  return natSkygge(P, N, k);
}`;

/** Lyset i luften ét sted: retningen op mod lamperne gange styrken, med hoppenes skygger. Til sne, der flyver (render/spray-lys.js), og til alt det, der ikke er sne på jorden og ikke er rytteren: træer, master, rails, folk. */
export const LAMPEFELT_U = Object.fromEntries(
  ['tLaRum', 'uLaRum', 'tLaFelt', 'uLaFelt', 'uLaPlan', 'uLaT', 'uLaF'].map((k) => [k, LAMPER[k]]),
);
export const LAMPEFELT_GLSL = `
uniform highp sampler3D tLaRum; uniform highp sampler2D tLaFelt; uniform highp vec4 uLaRum, uLaFelt; uniform highp vec2 uLaPlan; uniform float uLaT;
// h = højden over sneen. Et træ ved selv, hvor dets rod er, så det behøver ikke slå jordens højde op i hvert hjørne
vec3 lampefelt(highp vec3 p, highp float h){
  if (uLaT < 0.5 || h > 16.0) return vec3(0.0);
  highp vec2 g = (p.xz - uLaRum.xy) / uLaRum.zw; if (g.x < 0.0 || g.y < 0.0 || g.x > 1.0 || g.y > 1.0) return vec3(0.0);
  return textureLod(tLaRum, vec3(g, h / 16.0), 0.0).rgb * smoothstep(16.0, 11.0, h);
}
vec3 lampefelt(highp vec3 p){ return uLaT < 0.5 ? vec3(0.0) : lampefelt(p, p.y - textureLod(tLaFelt, (p.xz - uLaFelt.xy) * uLaFelt.zw, 0.0).r - uLaPlan.x - uLaPlan.y * p.z); }`;

/**
 * Masternes stænger er tyndere end et billedpunkt på afstand, og nu er de lyst op foran en mørk skov. Så faldt de fra hinanden og blinkede. Her er de altid mindst 1,3 punkt brede, og lyset på dem er svagere i samme forhold.
 * aTynd = stangens radius (tynd() nedenfor), og 0 på alt andet. Bruges af de materialer, der har TYND i `defines` (luft() i himmel.js).
 */
export const TYND_GLSL = `
#ifdef USE_INSTANCING
if (aTynd > 0.0 && uLaT > 0.5) {
  gTynd = min(1.0, aTynd * uLaPix * projectionMatrix[1][1] / (1.3 * distance((modelMatrix * instanceMatrix * vec4(0.0, position.y, 0.0, 1.0)).xyz, cameraPosition)));
  transformed.xz /= gTynd;
}
#endif`;
/** Finder stangen i lysmastens klump: det er de punkter, der ligger i afstanden 6,5 cm (øverst) eller 11,5 cm (nederst) fra midten. */
export function tynd(geo) {
  const P = geo.attributes.position,
    A = new Float32Array(P.count);
  for (let i = 0; i < P.count; i++) {
    const r = Math.hypot(P.getX(i), P.getZ(i)),
      y = P.getY(i);
    if ((y > 9 && Math.abs(r - 0.065) < 0.001) || (y < 0 && Math.abs(r - 0.115) < 0.001)) A[i] = r;
  }
  geo.setAttribute('aTynd', new BufferAttribute(A, 1));
  return geo;
}

/** Deler lysmasten i stangen og hovedet, så en mast kan have flere hoveder uden at have flere stænger. De to deler hjørner. */
export function delMast(geo) {
  const y = geo.attributes.position,
    I = geo.index.array,
    D = [[], []];
  for (let i = 0; i < I.length; i += 3) {
    const t = [I[i], I[i + 1], I[i + 2]];
    D[+t.every((q) => y.getY(q) > 8.6)].push(...t);
  }
  return D.map((d) => {
    const g = new BufferGeometry();
    for (const n in geo.attributes) g.setAttribute(n, geo.attributes[n]);
    g.setIndex(d);
    return g;
  });
}

/** Tegner én lampes lys på sneen, set lige oppefra. Hvert punkt følger linjen op mod lampen hen over snehøjden, også hoppenes og træernes, uden at springe et punkt over. */
const KORT = `${LAMPE_GLSL}
uniform highp sampler2D uSneH, uSol; uniform highp vec4 uSneHO, uMastP, uMastA; uniform highp vec2 uPlan; uniform float uPunkt;
void main(){
  highp vec2 g = uSneHO.xy + uv / uSneHO.zw;
  if (uMastP.w == 0.0) { vec2 e = 0.3 * uPunkt * uSneHO.zw; ud = vec4(0.25 * (textureLod(uSol, uv + e, 0.0).r + textureLod(uSol, uv - e, 0.0).r + textureLod(uSol, uv + e * vec2(1.0, -1.0), 0.0).r + textureLod(uSol, uv + e * vec2(-1.0, 1.0), 0.0).r), 0.0, 0.0, 0.0); return; }
  highp float y = textureLod(uSneH, uv, 0.0).r + 0.05, yl = uMastP.y - uPlan.x - uPlan.y * uMastP.z;
  highp vec3 d = vec3(uMastP.x - g.x, uMastP.y - y - uPlan.x - uPlan.y * g.y, uMastP.z - g.y); highp float r2 = dot(d, d), r = sqrt(r2);
  vec3 o = d / r; float I = lampeI(o, r2, uMastP.w, uMastA); if (I <= 0.0) discard;
  float vand = length(d.xz), fri = 1.0, n = min(ceil(vand / uPunkt), 260.0), st = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (float i = 0.5; i < n; i++) {
    highp float k = (i + st * 0.5) / n; if ((1.0 - k) * vand < 2.5) break; // det sidste stykke er masten selv
    // lampen er et halvt hundrede centimeter bred: tæt bag en kant er skyggen skarp, og længere væk bliver den blød
    fri = min(fri, 0.5 + 0.5 * (mix(y, yl, k) - textureLod(uSneH, uSneHO_uv(mix(g, uMastP.xz, k)), 0.0).g) / (0.02 + 0.28 * k)); if (fri <= 0.0) discard;
  }
  ud = vec4(0.0, o * (I * fri));
}`.replace('void main(){', 'highp vec2 uSneHO_uv(highp vec2 p){ return (p - uSneHO.xy) * uSneHO.zw; }\nvoid main(){');

export class Lamper {
  /** pas(kode, uniforms) = et materiale, der dækker hele billedet. koer(materiale, mål, lag) tegner det (luftrum.js). rum = shaderen til lyset i luften. */
  constructor(game, { pas, koer, rum, lag, u }) {
    Object.assign(this, { game, koer, lag, u });
    this.lille = game.world.skygger.lille;
    this.master = []; // [{ x, y, z, L: masten lamper, P, A: gløden om dem }], de nærmeste ved kameraet først
    this.L = []; // alle lamper
    this.mRum = pas(rum, { ...u, ...LAMPER });
    this.uKort = {
      ...LAMPER,
      uSneH: { value: null },
      uSneHO: { value: new Vector4() },
      uSol: { value: null },
      uMastP: { value: new Vector4() },
      uMastA: { value: new Vector4() },
      uPlan: u.uPlan,
      uPunkt: { value: 0.25 },
    };
    this.mKort = Object.assign(pas(KORT, this.uKort), {
      transparent: true,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
    });
    this.set = new Map(); // hvor meget af hver lampe rytteren kan se, for hver mast: { fri: lige nu, v: på det seneste }
    this.tur = 0;
    game.world.skygger.nat = (p) => this.#kilder(p);
  }

  /** Ny bane. Kun lampernes plads. Lyset regnes, første gang det er nat. */
  bane(T) {
    const M = new Map();
    this.L = lamper(T);
    for (const l of this.L) {
      if (!M.has(l.m)) M.set(l.m, { x: l.m.x, y: l.y, z: -l.m.s, L: [], P: null, A: new Vector4() });
      M.get(l.m).L.push(l);
    }
    this.master = [...M.values()];
    // gløden er én pr. mast: en middelretning, som er kort, når lamperne peger hver sin vej
    for (const q of this.master) {
      let g = 0;
      for (const { A, glod } of q.L) {
        q.A.addScaledVector(A, glod / Math.hypot(A.x, A.y, A.z));
        g += glod;
      }
      q.A.multiplyScalar(1 / g);
      q.P = new Vector4(q.x, q.y, q.z, Math.min(g, 2.6));
    }
    LAMPER.uLaF.value.set(...FARVE).multiplyScalar(STYRKE);
    this.rum?.dispose();
    this.kort?.dispose();
    this.rum = this.kort = null;
    this.set.clear();
    this.sidst = this.her = null;
    this.gammel = true;
  }
  tid(T) {
    this.nat = !!T.night && !T.lampe; // i byen i Urban film er masterne væk, og gadelygterne har deres eget lys (by.js)
    this.gammel = true;
  }
  /** Lyset kan være valgt, før banen er bygget, og en bane kan være uden master. Derfor spørges der hver gang. */
  get taendt() {
    return !!this.nat && this.master.length > 0;
  }
  #sluk() {
    LAMPER.uLaT.value = 0;
    const fa = this.game.world.skygger.fa;
    if (fa) SKYGGE.uSkFast.value = fa.texture;
  }
  /** Kaldes før hvert billede. Skyggekortet fra månen er tegnet på det tidspunkt. */
  trin() {
    if (!this.gammel) return;
    this.gammel = false;
    if (!this.taendt) return this.#sluk();
    if (!this.rum) this.#iLuften();
    this.#paaSneen();
    LAMPER.tLaRum.value = this.rum.texture;
    LAMPER.uLaRum.value.copy(this.u.uRumO.value);
    LAMPER.tLaFelt.value = this.u.tFelt.value;
    LAMPER.uLaFelt.value.copy(this.u.uFeltO.value);
    LAMPER.uLaPlan.value.copy(this.u.uPlan.value);
    SKYGGE.uSkFast.value = this.kort.texture;
    LAMPER.uLaT.value = 1;
  }

  /** Lyset i luften over hele banen: et rum, der følger bakken. */
  #iLuften() {
    const T = this.game.sim.terrain,
      u = this.mRum.uniforms,
      b = 2 * T.half + 40,
      l = T.len + 90,
      felt = Math.max(2.5, l / 1024),
      n = this.L.length,
      D = new Float32Array(n * 8),
      r = this.game.renderer,
      foer = r.getRenderTarget();
    this.L.forEach(({ x, y, z, R, A }, i) => {
      D.set([x, y, z, R], i * 4);
      A.toArray(D, (n + i) * 4);
    });
    const mast = (u.tMast.value = new DataTexture(D, n, 2, RGBAFormat, FloatType)),
      [sne, sneO] = this.game.world.skygger.sneHoejde(u.uPlan.value),
      t = (this.rum = new WebGL3DRenderTarget(Math.ceil(b / felt), Math.ceil(l / felt), this.lag, {
        type: HalfFloatType,
        format: RGBAFormat,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        depthBuffer: false,
      }));
    mast.minFilter = mast.magFilter = NearestFilter;
    mast.needsUpdate = true;
    u.uSneH.value = sne.texture;
    u.uSneHO.value.copy(sneO);
    u.uRumO.value.set(-b / 2, -(T.len + 60), b, l);
    u.tLamp.value = LAMPER.tLaRum.value = null;
    for (let i = 0; i < this.lag; i++) {
      u.uLag.value = i + 0.5;
      this.koer(this.mRum, t, i);
    }
    r.setRenderTarget(foer);
    u.tLamp.value = t.texture;
    u.tMast.value = u.uSneH.value = null;
    mast.dispose();
    sne.dispose();
  }

  /** Pølerne på sneen. Først månens lys, så lægges masterne til én ad gangen, hver i sit eget felt. */
  #paaSneen() {
    const W = this.game.world,
      S = W.skygger,
      r = this.game.renderer,
      u = this.uKort,
      punkt = (u.uPunkt.value = this.lille ? 0.5 : 0.25),
      foer = r.getRenderTarget(),
      auto = r.autoClear,
      traeer = this.#traeer(W.skov.taet ?? []),
      [sne, O] = S.sneHoejde(u.uPlan.value, punkt, traeer);
    if (!this.kort)
      this.kort = new WebGLRenderTarget(sne.width, sne.height, {
        type: HalfFloatType,
        format: RGBAFormat,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        depthBuffer: false,
        generateMipmaps: false,
      });
    const t = this.kort,
      { width: w, height: h } = t;
    u.uSneH.value = sne.texture;
    u.uSneHO.value.copy(O);
    u.uSol.value = S.fa.texture;
    u.uMastP.value.set(0, 0, 0, 0);
    t.scissorTest = false;
    r.autoClear = false;
    this.mKort.blending = NoBlending; // det første lag skriver oven i det gamle. Ryddede man først, stod der 1 i det fjerde tal
    this.koer(this.mKort, t);
    this.mKort.blending = CustomBlending;
    t.scissorTest = true;
    for (const m of this.L) {
      const R = m.R,
        a = clamp(Math.floor((m.x - R - O.x) * O.z * w), 0, w),
        b = clamp(Math.ceil((m.x + R - O.x) * O.z * w), 0, w),
        c = clamp(Math.floor((m.z - R - O.y) * O.w * h), 0, h),
        d = clamp(Math.ceil((m.z + R - O.y) * O.w * h), 0, h);
      if (b <= a || d <= c) continue;
      t.scissor.set(a, c, b - a, d - c);
      u.uMastP.value.set(m.x, m.y, m.z, R);
      u.uMastA.value.copy(m.A);
      this.koer(this.mKort, t);
    }
    t.scissorTest = false;
    r.autoClear = auto;
    r.setRenderTarget(foer);
    u.uSneH.value = u.uSol.value = null;
    sne.dispose();
    traeer?.geometry.dispose();
    traeer?.material.dispose();
    traeer?.dispose();
  }
  /** Træerne som kegler, der lægges oven på snehøjden. En gran har grene næsten helt ned, så den skygger som en kegle. */
  #traeer(L) {
    if (!L.length) return null;
    const m = new InstancedMesh(
        new ConeGeometry(1, 1, 9, 1, true).translate(0, 0.5, 0),
        new ShaderMaterial({
          uniforms: { uPlan: this.u.uPlan },
          vertexShader:
            'varying vec3 vP; void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
          fragmentShader:
            'varying vec3 vP; uniform vec2 uPlan; void main(){ gl_FragColor = vec4(-1000.0, vP.y - uPlan.x - uPlan.y * vP.z, 0.0, 1.0); }',
          depthTest: false,
          depthWrite: false,
          blending: CustomBlending,
          blendEquation: MaxEquation,
          blendSrc: OneFactor,
          blendDst: OneFactor,
        }),
        L.length,
      ),
      M = new Matrix4();
    L.forEach(([x, y, z, h], i) => m.setMatrixAt(i, M.makeScale(h * 0.17, h, h * 0.17).setPosition(x, y, z)));
    m.frustumCulled = false;
    m.layers.set(LAG.sne);
    return m;
  }

  /** De nærmeste master først. p = kameraet. */
  naermest(p) {
    if (this.sidst && this.sidst.distanceToSquared(p) < 9) return;
    (this.sidst ??= new Vector3()).copy(p);
    const d = (m) => (m.x - p.x) ** 2 + (m.z - p.z + 14) ** 2;
    this.master.sort((a, b) => d(a) - d(b));
  }

  /**
   * Hvem lyser på rytteren lige nu? De to stærkeste lamper har hver sit lys på ham, og resten er samlet i ét. Hans skygge kommer fra de to af lamperne og månen, der lyser mest på sneen under ham.
   * En landing vender ned ad bakken. Blev den regnet for vandret, vandt lampen på hans ryg, som slet ikke rammer sneen dér, og så stod han uden skygge.
   * En skygge beholder sin plads, til en anden er klart stærkere, og så toner den ud og den nye ind. Kun én skifter ad gangen, så han er aldrig helt uden. Kaldes fra skygge.js, som tegner skyggerne.
   */
  #kilder(p) {
    const T = this.game.sim.terrain,
      W = this.game.world,
      n = Math.min(9, this.master.length),
      L = (this.liste ??= []),
      jord = T.height(p.x, p.z) + 0.1;
    if (!this.taendt || !this.rum) return null;
    // hvilken vej vender sneen under ham? Den glider med, så en kant ikke giver et ryk
    const hop = !this.her || this.her.distanceToSquared(p) > 9, // flyttet uden at køre derhen
      flade = (this.flade ??= new Vector3());
    (this.her ??= new Vector3()).copy(p);
    _n.set(T.height(p.x - 0.5, p.z) - T.height(p.x + 0.5, p.z), 1, T.height(p.x, p.z - 0.5) - T.height(p.x, p.z + 0.5));
    flade.lerp(_n.normalize(), hop ? 1 : 0.2).normalize();
    this.naermest(this.game.camera.position);
    this.tur = (this.tur + 1) % 3;
    L.length = 0;
    let op = 0;
    for (let i = 0; i < n; i++) {
      const q = this.master[i],
        x = q.x - p.x,
        y = q.y - p.y,
        z = q.z - p.z,
        r2 = x * x + y * y + z * z,
        r = Math.sqrt(r2),
        fra = L.length;
      for (const m of q.L) {
        const E = lampeI(m, x / r, y / r, z / r, r2);
        if (E > 1e-4) L.push({ m, E, S: 0, r });
      }
      if (L.length === fra) continue;
      const g = this.set.get(q) ?? { fri: -1, v: 0 };
      // ligger der et hop i vejen? Otte steder på linjen, tættest ved ham. Der ses efter ved hver mast i hvert tredje billede
      if (g.fri < 0 || (this.tur + i) % 3 === 0) {
        const ny = g.fri < 0;
        g.fri = 1;
        for (let k = 0, t = 1.2; k < 8 && t < r - 3; k++, t *= 1.45) {
          const a = t / r,
            over = p.y + y * a - T.height(p.x + x * a, p.z + z * a);
          g.fri = Math.min(g.fri, clamp(0.5 + over / 1.4, 0, 1));
        }
        if (ny) {
          g.v = g.fri;
          this.set.set(q, g);
        }
      }
      const v = (g.v += (g.fri - g.v) * 0.25),
        h = q.y - jord,
        q2 = x * x + h * h + z * z,
        d = Math.sqrt(q2);
      for (let j = fra; j < L.length; j++) {
        const l = L[j];
        op += lampeI(l.m, x / d, h / d, z / d, q2) * Math.max(0, (x * flade.x + h * flade.y + z * flade.z) / d) * v;
        l.S = l.E * v * Math.max(0, (x * flade.x + y * flade.y + z * flade.z) / r) * STYRKE;
        l.E *= l.m.ryg ? 1 : v; // lampen på hans ryg når frem til ham, også når knækket tager lyset fra sneen
      }
    }
    L.sort((a, b) => b.E - a.E);
    const { uLaP, uLaV, uLaMaane, uLaOp, uLaS, uLaA, uLaK, uLaF } = LAMPER;
    uLaOp.value.copy(uLaF.value).multiplyScalar((op * 0.85) / Math.PI);
    const K = [...L, { m: null, S: W.T.si * 0.8 * Math.max(0, W.dir.dot(flade)), r: 0 }],
      H = (this.holdt ??= Array.from({ length: SKYGGER }, () => ({ m: undefined, k: 0 }))), // hvem har pladsen, og hvor synlig er skyggen
      har = (m) => H.some((q) => q.m === m),
      vaegt = (k) => k.S * (har(k.m) ? 1.3 : 1);
    K.sort((a, b) => vaegt(b) - vaegt(a));
    // Den tredje får ingen, og det gør heller ikke en, der er meget svagere end den stærkeste: den ses knap, og den koster det samme
    const vil = K.slice(0, SKYGGER).filter((k) => k.S > Math.max(K[0].S * 0.2, 0.004)),
      ny = vil.filter((k) => hop || !har(k.m));
    H.forEach((q, i) => {
      if (hop) q.k = 0;
      else if (vil.some((k) => k.m === q.m)) q.k = Math.min(1, q.k + 0.12);
      else if (!ny.length || H.some((o) => o !== q && o.k > 0.9)) q.k = Math.max(0, q.k - 0.12);
      if (!q.k) {
        q.m = ny.shift()?.m;
        if (q.m !== undefined) q.k = hop ? 1 : 0.01;
      }
      const m = q.m;
      uLaK.value[i].set(q.k, m ? p.distanceTo(_n.set(m.x, m.y, m.z)) : 0);
      if (m) {
        uLaS.value[i].set(m.x, m.y, m.z, m.R);
        uLaA.value[i].copy(m.A);
      } else uLaS.value[i].set(0, 0, 0, 0);
    });
    const plads = (m) => H.findIndex((q) => q.k > 0 && q.m === m);
    // skiene og skinnebenene, som de er tegnet
    const S = this.game.view.op,
      F = LAMPER.uLaFod.value;
    if (S)
      [18, 14, 23, 19, 10, 9, 13, 12].forEach((d, i) =>
        d * 7 < S.length ? F[i].fromArray(S, d * 7) : F[i].set(0, -1e4, 0),
      ); // et bræt er kun én ski
    uLaMaane.value = plads(null);
    for (let i = 0; i < 2; i++) {
      const l = L[i];
      if (l && l.E > L[0].E * 0.03) uLaP.value[i].set(l.m.x, l.m.y, l.m.z, l.E * l.r * l.r);
      else uLaP.value[i].w = 0;
      uLaV.value[i] = l ? plads(l.m) : -1;
    }
    // resten er så svage, at de kan være ét lys med den retning, de har tilsammen
    _rest.set(0, 0, 0);
    for (let i = 2; i < L.length; i++) {
      const { m, E, r } = L[i];
      _rest.x += ((m.x - p.x) * E) / r;
      _rest.y += ((m.y - p.y) * E) / r;
      _rest.z += ((m.z - p.z) * E) / r;
    }
    const styrke = _rest.length();
    if (styrke > 1e-5) _rest.multiplyScalar(1000 / styrke);
    uLaP.value[2].set(
      p.x + _rest.x,
      p.y + _rest.y,
      p.z + _rest.z,
      styrke > 1e-5 && styrke > L[0].E * 0.03 ? styrke * 1e6 : 0,
    );
    return LAMPER;
  }
}
