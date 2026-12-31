import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  CanvasTexture,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoBlending,
  RGBAFormat,
  RawShaderMaterial,
  RedFormat,
  RepeatWrapping,
  Scene,
  UnsignedByteType,
  Vector2,
  WebGLRenderTarget,
} from 'three';

/**
 * Sneens overflade tæt på. Hvert kort gentager sig uden søm: RG = hældning, B = hvor højt punktet ligger, A = hvor højt nabosneen rager op ind mod solen.
 * A er det, der giver ægte relief: ligger solen lavere end den kant, ligger punktet i skygge. Det koster intet ekstra opslag, og det virker også langt væk, hvor en stråle
 * gennem relieffet ville drukne i flimmer. Til gengæld regnes kortene om, når solen flytter sig (sol()).
 *   piste    2,4 m: riller fra maskinen, 27 mm fra kam til kam, med smuldrede og udtværede steder
 *   pudder   3 m: vindblæst, ujævn sne
 *   spor     32 m: andre skiløberes gamle spor
 *   hak      5 m: sne, der er kørt i stykker: klumper, skrid, kanter og huller efter landinger
 *   fod      4 m: fodspor op langs hop og rails
 */
export const FLADE = { piste: 2.4, pudder: 3, spor: 32, hak: 5, fod: 4 };
/** Så stejl en hældning kan kortene gemme. */
export const HAELD = 1.6;
/** B i kortene: 0,5 er sneens gennemsnit, og så mange meter er der fra 0 til 1. */
export const HOEJ = { piste: 0.05, pudder: 0.11, spor: 0.09, hak: 0.13, fod: 0.13 };

const STOEJ = `
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float n2(vec2 p, vec2 n){ vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(h2(mod(i, n)), h2(mod(i + vec2(1, 0), n)), f.x), mix(h2(mod(i + vec2(0, 1), n)), h2(mod(i + vec2(1, 1), n)), f.x), f.y); }
float fb(vec2 u, vec2 n){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n2(u * n + float(i) * 7.0, n); n *= 2.0; a *= 0.5; } return s / 0.97; }
// løse klumper strøet ud i et net: kantede brokker med flad top og hver sin vinkel, ikke kugler. Giver højden i meter
float klump(vec2 u, float n, float rmin, float rmax, float andel, float L){ vec2 p = u * n, i = floor(p), f = fract(p); float h = 0.0, uj = n2(u * n * 5.0, vec2(n * 5.0)) - 0.5;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y), c = mod(i + o, n), r = h22(c + n); if (h2(c + 3.7) > andel) continue;
    float R = mix(rmin, rmax, h2(c + 9.1) * h2(c + 9.1)), a = h2(c + 5.3) * 6.2832; vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * ((o + r - f) / n * L) * vec2(1.0, 1.0 + 0.7 * h2(c + 1.9));
    float d = mix(length(q), max(abs(q.x), abs(q.y)) * 1.12, 0.6) / R * (1.0 + 0.30 * uj); h = max(h, R * (0.50 + 0.38 * h2(c + 7.7)) * (1.0 - smoothstep(0.25, 1.0, d)) * (1.0 + 0.5 * uj)); }
  return h; }`;

/** Rillerne fra maskinens kam. Hver ryg stiger blødt og falder stejlt, som tagspån, og stykker af kammen er brækket af eller tværet ud. */
const PISTE = `
float hoejde(vec2 u){
  const float L = ${FLADE.piste.toFixed(1)}, R = 88.0;
  float x = u.x * R + (fb(u, vec2(2.0, 1.0)) - 0.5) * 0.7 + (n2(u * vec2(22.0, 44.0), vec2(22.0, 44.0)) - 0.5) * 0.12, nr = mod(floor(x), R), f = fract(x);
  float kam = f < 0.60 ? smoothstep(0.0, 1.0, f / 0.60) : smoothstep(0.0, 1.0, (1.0 - f) / 0.40);
  float klynge = smoothstep(0.50, 0.68, fb(u + 0.31, vec2(5.0, 4.0))), br = n2(vec2(nr, (u.y + h2(vec2(nr, 5.0))) * 40.0), vec2(R, 40.0)), brud = smoothstep(0.76, 1.02, br + klynge * 0.16 + (n2(u * vec2(180.0, 260.0), vec2(180.0, 260.0)) - 0.5) * 0.30), ud = smoothstep(0.62, 0.88, fb(u + 0.7, vec2(9.0, 7.0)) + (n2(u * vec2(88.0, 60.0), vec2(88.0, 60.0)) - 0.5) * 0.07);
  float h = kam * 0.0125 * (0.86 + 0.28 * h2(vec2(nr, 3.0))) * (1.0 - 0.6 * brud) * (1.0 + 0.20 * (fb(vec2(nr / R, u.y), vec2(R, 60.0)) - 0.5) + 0.16 * (n2(vec2(nr + 0.0, u.y * 170.0), vec2(R, 170.0)) - 0.5));
  h += brud * kam * (n2(u * vec2(330.0, 330.0), vec2(330.0)) - 0.5) * 0.006;
  h = mix(h, 0.0085 + (fb(u, vec2(60.0, 26.0)) - 0.5) * 0.012, ud * 0.65);
  h += (fb(u, vec2(7.0, 5.0)) - 0.5) * 0.004 + (n2(u * 620.0, vec2(620.0)) - 0.5) * 0.0007;
  return h - 0.006 + max(klump(u, 70.0, 0.003, 0.012, 0.10, L), klump(u + 0.43, 120.0, 0.0022, 0.0075, 0.55, L) * max(klynge, ud));
}`;
const PUDDER = `
float hoejde(vec2 u){
  const float L = ${FLADE.pudder.toFixed(1)}; vec2 v = vec2(fb(u, vec2(4.0)), fb(u + 0.5, vec2(4.0))) - 0.5;
  float a = fb(u + v * 0.10, vec2(4.0, 7.0)), b = fb(u + v * 0.05 + 0.3, vec2(11.0, 19.0)), rib = abs(fract(u.y * 9.0 + v.x * 3.2 + v.y * 1.6) - 0.5) * 2.0;
  // skorpe: vinden har skåret den op i flager med en stejl kant på læsiden
  float s = fb(u + v * 0.16 + 0.61, vec2(3.0, 9.0)), flage = smoothstep(0.50, 0.535, s) * 0.55 + smoothstep(0.60, 0.63, s) * 0.45;
  return (a - 0.5) * 0.070 + (b - 0.5) * 0.020 + flage * 0.014 + smoothstep(0.0, 1.0, rib) * 0.006 * smoothstep(0.40, 0.70, a) + (fb(u + 0.1, vec2(70.0)) - 0.5) * 0.006
    + max(klump(u, 13.0, 0.006, 0.024, 0.05, L), klump(u + 0.21, 70.0, 0.002, 0.007, 0.12, L));
}`;
/** Et tegnet billede med højder i 8 bit. Udglattes, ellers kan trinene mellem tallene ses i lavt lys. */
const TEGNET = `uniform highp sampler2D tS; float tegnet(vec2 u){ float e = 0.8 / float(textureSize(tS, 0).x), s = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += textureLod(tS, u + vec2(x, y) * e, 0.0).r * float((2 - abs(x)) * (2 - abs(y))); return s / 16.0 - 0.5; }`;
const SPOR = `${TEGNET} float hoejde(vec2 u){ return tegnet(u) * ${HOEJ.spor} + (fb(u, vec2(300.0)) - 0.5) * 0.004; }`;
const HAK = `${TEGNET}
float hoejde(vec2 u){ const float L = ${FLADE.hak.toFixed(1)}; vec2 w = vec2(n2(u * 110.0, vec2(110.0)), n2(u * 110.0 + 31.0, vec2(110.0))) - 0.5, v = vec2(n2(u * 34.0, vec2(34.0)), n2(u * 34.0 + 17.0, vec2(34.0))) - 0.5, q = vec2(fb(u + 0.11, vec2(4.0)), fb(u + 0.57, vec2(4.0))) - 0.5; // kanterne er smuldret, og q bøjer støjen, så den ikke ligger i rækker
  float m = fb(u + 0.2, vec2(5.0)), t = tegnet(u + w * 0.010 + v * 0.008) * (0.25 + 1.2 * smoothstep(0.32, 0.68, fb(u + 0.63, vec2(13.0)))), naer = smoothstep(0.02, 0.12, abs(tegnet(u + v * 0.02)));
  return t * 0.125 + (fb(u + q * 0.16 + v * 0.02, vec2(15.0, 9.0)) - 0.5) * 0.046 + (fb(u.yx + q.yx * 0.10 + 0.4, vec2(31.0, 27.0)) - 0.5) * 0.042 + (fb(u + 0.15, vec2(90.0)) - 0.5) * 0.012
    + max(klump(u, 30.0, 0.016, 0.085, 0.62, L) * smoothstep(0.34, 0.52, m), max(klump(u + 0.37, 62.0, 0.009, 0.036, 0.70, L) * (0.45 + 0.55 * naer), max(klump(u + 0.71, 120.0, 0.006, 0.016, 0.70, L), klump(u + 0.13, 210.0, 0.003, 0.009, 0.60, L)))) - 0.016; }`;
const FOD = `${TEGNET}
float hoejde(vec2 u){ const float L = ${FLADE.fod.toFixed(1)}; float t = tegnet(u);
  return t * ${HOEJ.fod} + (fb(u, vec2(6.0)) - 0.5) * 0.014 + (fb(u + 0.3, vec2(60.0)) - 0.5) * 0.007 + max(klump(u, 34.0, 0.006, 0.026, 0.22, L), klump(u + 0.3, 100.0, 0.003, 0.009, 0.40, L)) * (1.0 - smoothstep(0.02, 0.2, -t)); }`;

/** Anden runde: hældning, højde og horisonten mod solen ud fra højderne. uSol = retningen mod solen i kortet, pr. meter. */
const UD = `uniform highp sampler2D tH; uniform vec2 uSol; uniform float uL, uB; void main(){
  float e = 1.0 / float(textureSize(tH, 0).x), h = textureLod(tH, uv, 0.0).r, m = 0.0, t = e * uL * 1.5;
  vec2 g = vec2(textureLod(tH, uv + vec2(e, 0.0), 0.0).r - textureLod(tH, uv - vec2(e, 0.0), 0.0).r, textureLod(tH, uv + vec2(0.0, e), 0.0).r - textureLod(tH, uv - vec2(0.0, e), 0.0).r) / (2.0 * e * uL);
  for (int i = 0; i < 40; i++) { m = max(m, (textureLod(tH, uv + uSol * t, 0.0).r - h) / t); t *= 1.15; }
  ud = vec4(clamp(g / ${(2 * HAELD).toFixed(1)} + 0.5, 0.0, 1.0), clamp(0.5 + h / uB, 0.0, 1.0), m / (1.0 + m)); }`;

/** Tilfældige tal med frø, så banen er den samme hver gang. */
const froe = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const laerred = (N) => {
  const c = Object.assign(document.createElement('canvas'), { width: N, height: N }),
    g = c.getContext('2d');
  g.fillStyle = 'rgb(128,128,128)';
  g.fillRect(0, 0, N, N);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  return [c, g];
};
/** Tegner det samme i de fliser, det når ind i, så kortet gentager sig uden søm. */
const rundt = (g, N, x0, y0, x1, y1, tegn) => {
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++) {
      if (x1 + a * N < 0 || x0 + a * N > N || y1 + b * N < 0 || y0 + b * N > N) continue;
      g.save();
      g.translate(a * N, b * N);
      tegn();
      g.restore();
    }
};

/** Andre skiløberes spor: to smalle furer side om side, som svinger ned ad bakken. Lyse kanter er sne, der er skubbet op. */
function tegnSpor(N) {
  const r = froe(77),
    [c, g] = laerred(N),
    m = N / FLADE.spor;
  for (let i = 0; i < 64; i++) {
    const x0 = r() * N,
      A = (r() < 0.45 ? 0.15 + r() * 0.5 : 0.8 + r() * 2.6) * m,
      n = 1 + Math.floor(r() * 3), // hele sving pr. flise, så sporet passer med sig selv
      f = r() * 6.28,
      skub = Math.round((r() - 0.5) * 2.4), // så mange fliser til siden pr. flise ned: skrå linjer
      styrke = 0.12 + 0.5 * r() ** 2,
      bred = 0.24 + r() * 0.2;
    for (const [w, farve, al] of [
      [0.15, 160, 0.5],
      [0.075, 70, 1],
    ])
      for (const side of [-0.5, 0.5]) {
        g.strokeStyle = `rgba(${farve},${farve},${farve},${(styrke * al).toFixed(3)})`;
        g.lineWidth = w * m;
        for (let k = -3; k <= 3; k++) {
          g.beginPath();
          for (let j = -2; j <= 66; j++) {
            const t = j / 64,
              x = x0 + k * N + A * Math.sin(t * 6.2832 * n + f) + skub * t * N + side * bred * m,
              y = t * N;
            j === -2 ? g.moveTo(x, y) : g.lineTo(x, y);
          }
          g.stroke();
        }
      }
  }
  return c;
}

/** Sne, der er kørt i stykker: korte buer på kryds og tværs, brede skrid med striber fra kanten og huller, hvor nogen er landet hårdt. Kortets y er ned ad bakken. */
function tegnHak(N) {
  const r = froe(311),
    [c, g] = laerred(N),
    m = N / FLADE.hak,
    streg = (P, w, v, al) => {
      g.strokeStyle = `rgba(${v},${v},${v},${al.toFixed(3)})`;
      g.lineWidth = w * m;
      g.beginPath();
      P.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
    },
    /** En bue på l meter fra (x, y) i retning a, der drejer d i alt. */
    bue = (x, y, a, d, l) =>
      Array.from({ length: 15 }, (_, i) => {
        const p = [x, y];
        x += Math.sin(a) * ((l * m) / 14);
        y += Math.cos(a) * ((l * m) / 14);
        a += d / 14;
        return p;
      }),
    kasse = (P, pad, tegn) => {
      const X = P.map((p) => p[0]),
        Y = P.map((p) => p[1]);
      rundt(g, N, Math.min(...X) - pad, Math.min(...Y) - pad, Math.max(...X) + pad, Math.max(...Y) + pad, tegn);
    };
  /** En stribe, der er bredest på midten og løber ud i ingenting. */
  const blad = (P, w, v, al) => {
    const n = P.length - 1,
      kant = (s) =>
        P.map(([x, y], i) => {
          const [ax, ay] = P[Math.max(i - 1, 0)],
            [bx, by] = P[Math.min(i + 1, n)],
            l = Math.hypot(bx - ax, by - ay) || 1,
            h = s * 0.5 * w * m * Math.sqrt(Math.sin((Math.PI * (i + 0.15)) / (n + 0.3)));
          return [x - ((by - ay) / l) * h, y + ((bx - ax) / l) * h];
        });
    g.fillStyle = `rgba(${v},${v},${v},${al.toFixed(3)})`;
    g.beginPath();
    [...kant(1), ...kant(-1).reverse()].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.fill();
  };
  for (let i = 0; i < 11; i++) {
    // hul efter en landing: dybt forneden, og sneen skubbet op i en vold på nedsiden
    const x = r() * N,
      y = r() * N,
      b = (0.1 + 0.34 * r() ** 1.5) * m,
      l = b * (1.2 + 1.6 * r()),
      v0 = (r() - 0.5) * 1.3,
      dyb = 0.45 + 0.55 * r();
    rundt(g, N, x - l * 2, y - l * 2, x + l * 2, y + l * 2, () => {
      g.translate(x, y);
      g.rotate(v0);
      g.scale(b, l);
      for (const [oy, R, v, al] of [
        [0.55, 1.25, 225, 0.55 * dyb],
        [0, 1, 20, 0.75 * dyb],
      ]) {
        const q = g.createRadialGradient(0, oy, R * 0.2, 0, oy, R);
        q.addColorStop(0, `rgba(${v},${v},${v},${al})`);
        q.addColorStop(0.6, `rgba(${v},${v},${v},${al * 0.6})`);
        q.addColorStop(1, `rgba(${v},${v},${v},0)`);
        g.fillStyle = q;
        g.fillRect(-2, -2, 4, 4.4);
      }
    });
  }
  for (let i = 0; i < 52; i++) {
    // et skrid: skien går på tværs og river striber op. Få er brede vifter, de fleste kun et par korte rids, og de vender hver sin vej
    const stor = r() < 0.22,
      n = stor ? 5 + Math.floor(r() * 7) : 2 + Math.floor(r() * 4),
      a = (r() - 0.5) * (r() < 0.4 ? 2.8 : 0.9),
      d = (r() - 0.5) * (stor ? 0.8 : 1.9),
      l = stor ? 0.5 + r() * 1.2 : 0.12 + 0.75 * r() ** 1.6,
      x = r() * N,
      y = r() * N,
      tv = 0.018 + r() * 0.05;
    let o = 0;
    for (let k = 0; k < n; k++) {
      o += tv * (0.4 + 1.5 * r()) * m;
      if (stor && r() < 0.3) continue;
      const P = bue(
          x + Math.cos(a) * o,
          y - Math.sin(a) * o + (r() - 0.5) * 0.6 * l * m,
          a + (r() - 0.5) * 0.3,
          d * (0.4 + 1.1 * r()),
          l * (0.25 + 0.95 * r()),
        ),
        t = 0.2 + 0.8 * r(),
        w = 0.6 + 0.9 * r();
      kasse(P, 0.1 * m, () => {
        blad(P, 0.045 * w, 210, 0.4 * t);
        blad(P, 0.022 * w, 40, 0.75 * t);
      });
    }
  }
  for (let i = 0; i < 34; i++) {
    const a = (r() - 0.5) * (r() < 0.4 ? 2.4 : 0.8),
      d = (r() - 0.5) * 1.1,
      l = 0.5 + 3.2 * r() ** 1.3,
      P = bue(r() * N, r() * N, a, d, l),
      dy = 0.2 + 0.8 * r() ** 1.4,
      w = 0.7 + 0.7 * r(),
      par = r() < 0.55 ? (0.14 + r() * 0.34) * m : 0;
    for (const o of par ? [0, par] : [0]) {
      const Q = P.map(([x, y]) => [x + Math.cos(a) * o, y - Math.sin(a) * o]);
      kasse(Q, 0.15 * m, () => {
        blad(
          Q.map(([x, y]) => [x + Math.sign(d) * 0.045 * m, y]),
          0.065 * w,
          235,
          0.45 * dy,
        );
        blad(Q, 0.07 * w, 40, 0.6 * dy);
        blad(Q, 0.034 * w, 18, 0.55 * dy);
      });
    }
  }
  return c;
}

/** Fodspor fra folk, der går op igen: skostørrelse 43, 38 cm fra skridt til skridt, og sålen har trykket kanten op. */
function tegnFod(N) {
  const r = froe(509),
    [c, g] = laerred(N),
    m = N / FLADE.fod;
  for (let t = 0; t < 7; t++) {
    const x0 = r() * N,
      f = r() * 6.28,
      op = r() < 0.75 ? 1 : -1,
      n = 9 + 2 * Math.floor(r() * 3); // skridt pr. flise, så rækken passer med sig selv
    for (let i = 0; i < n; i++) {
      const ben = i % 2 ? 1 : -1,
        y = ((i + 0.5 + (r() - 0.5) * 0.35) / n) * N,
        x = x0 + Math.sin((y / N) * 6.2832 + f) * 0.25 * m + ben * (0.085 + r() * 0.05) * m,
        v = (r() - 0.5) * 0.35 + ben * 0.12 * op,
        dyb = 0.35 + r() * 0.65,
        stoer = 0.9 + r() * 0.2,
        skred = r() < 0.2 ? 1.2 + r() * 0.5 : 1;
      if (r() < 0.14) continue;
      rundt(g, N, x - 0.3 * m, y - 0.3 * m, x + 0.3 * m, y + 0.3 * m, () => {
        g.translate(x, y);
        g.rotate(v + (op < 0 ? Math.PI : 0));
        g.scale(m * stoer, m * stoer * skred);
        const saal = (k) => {
          g.beginPath();
          g.ellipse(0, -0.07, 0.052 * k, 0.088 * k, 0, 0, 6.2832);
          g.ellipse(0, 0.095, 0.04 * k, 0.056 * k, 0, 0, 6.2832);
          g.rect(-0.036 * k, -0.06, 0.072 * k, 0.15);
          g.fill();
        };
        g.fillStyle = `rgba(200,200,200,${0.3 * dyb})`;
        saal(1.4);
        g.fillStyle = `rgba(70,70,70,${0.6 * dyb})`;
        saal(1.08);
        g.fillStyle = `rgba(18,18,18,${0.75 * dyb})`;
        saal(0.9);
      });
    }
  }
  return c;
}

const KORT = [
  ['piste', PISTE, 2048],
  ['pudder', PUDDER, 1024],
  ['spor', SPOR, 2048, tegnSpor],
  ['hak', HAK, 1024, tegnHak],
  ['fod', FOD, 1024, tegnFod],
];

/** Kortene over sneens overflade. lille = et mindre grafikkort (telefon). */
export class SneFlade {
  constructor(renderer, lille = false) {
    this.r = renderer;
    this.lille = lille;
    const aniso = Math.min(lille ? 2 : 4, renderer.capabilities.getMaxAnisotropy());
    this.kort = {};
    for (const [navn, , n] of KORT) {
      const N = lille ? n / 2 : n,
        t = new WebGLRenderTarget(N, N, {
          type: UnsignedByteType,
          format: RGBAFormat,
          minFilter: LinearMipmapLinearFilter,
          magFilter: LinearFilter,
          generateMipmaps: true,
          depthBuffer: false,
        });
      t.texture.wrapS = t.texture.wrapT = RepeatWrapping;
      t.texture.anisotropy = aniso;
      this.kort[navn] = t;
    }
    this.tegnet = {}; // de tegnede højder. De er de samme for alle retninger af solen
  }
  /** Regner alle kort, set med solen i retning (x, z). */
  bag(x, z) {
    const r = this.r,
      cam = new Camera(),
      s = new Scene(),
      g = new BufferGeometry(),
      foer = r.getRenderTarget(),
      l = Math.hypot(x, z) || 1,
      pas = (fs, uniforms) =>
        new RawShaderMaterial({
          glslVersion: GLSL3,
          vertexShader:
            'in vec3 position; out vec2 uv; void main(){ uv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
          fragmentShader: 'precision highp float; in vec2 uv; out vec4 ud;\n' + fs,
          uniforms,
          depthTest: false,
          depthWrite: false,
          blending: NoBlending,
        });
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const q = new Mesh(g),
      ud = pas(UD, { tH: { value: null }, uSol: { value: new Vector2() }, uL: { value: 1 }, uB: { value: 1 } });
    q.frustumCulled = false;
    s.add(q);
    for (const [navn, fs, n, tegn] of KORT) {
      const N = this.lille ? n / 2 : n,
        L = FLADE[navn],
        h = new WebGLRenderTarget(N, N, {
          type: HalfFloatType,
          format: RedFormat,
          minFilter: LinearFilter,
          magFilter: LinearFilter,
          depthBuffer: false,
        });
      h.texture.wrapS = h.texture.wrapT = RepeatWrapping;
      let kilde = null;
      if (tegn) {
        kilde = new CanvasTexture((this.tegnet[navn] ??= tegn(N)));
        kilde.wrapS = kilde.wrapT = RepeatWrapping;
        kilde.generateMipmaps = false;
        kilde.minFilter = LinearFilter;
      }
      q.material = pas(STOEJ + fs + '\nvoid main(){ ud = vec4(hoejde(uv)); }', { tS: { value: kilde } });
      r.setRenderTarget(h);
      r.render(s, cam);
      q.material.dispose();
      Object.assign(ud.uniforms.tH, { value: h.texture });
      ud.uniforms.uSol.value.set(x / l / L, z / l / L);
      ud.uniforms.uL.value = L;
      ud.uniforms.uB.value = HOEJ[navn];
      q.material = ud;
      r.setRenderTarget(this.kort[navn]);
      r.render(s, cam);
      h.dispose();
      kilde?.dispose();
    }
    r.setRenderTarget(foer);
    ud.dispose();
    g.dispose();
  }
}
