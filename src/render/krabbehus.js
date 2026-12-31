import { BufferAttribute, CylinderGeometry, IcosahedronGeometry, Mesh, PlaneGeometry, SphereGeometry } from 'three';
import { lerp, rng } from '../core/math.js';
import { istapper, snetag } from './ting-sne.js';

/**
 * Krabbehuset nede i dalen: brædder, der har stået i vejret, ruder med en oplyst stue bag, en dør, der bliver brugt, terrasse, brænde og skorsten.
 * Stuen findes ikke som geometri. Ruden regner ud, hvor blikket rammer væg, gulv, lamper og gæster inde bagved, så rummet flytter sig rigtigt, når man kører forbi.
 */
const STOEJ = `float hh(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float hn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1.0, 0.0)), f.x), mix(hh(i + vec2(0.0, 1.0)), hh(i + vec2(1.0)), f.x), f.y); }`;
const sted = (s, mere = '', saet = '') => {
  s.vertexShader = s.vertexShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vHP, vHN; ${mere}`)
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\nvHP = (modelMatrix * vec4(position, 1.0)).xyz; vHN = mat3(modelMatrix) * normal; ${saet}`,
    );
};

/** Træ i vejr og vind. bred = hvor brede brædderne er (0: ét stykke tømmer), jord = uniform med højden af terrassen: tættest på den er træet gråt og fuldt af rim. */
export function braet(m, bred, jord) {
  m.customProgramCacheKey = () => `braet ${bred}`;
  m.onBeforeCompile = (s) => {
    s.uniforms.uJord = jord;
    sted(s);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vHP, vHN; uniform float uJord; vec3 gBN; ${STOEJ}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 N = normalize(vHN), A = abs(N); bool op = A.y > 0.6;
          vec2 t = op ? vHP.zx : vec2(A.x > A.z ? vHP.z : vHP.x, vHP.y); // x = på tværs af brættet, y = langs med det
          float B = ${(bred || 0.6).toFixed(3)}, nr = floor(t.x / B), u = fract(t.x / B), px = max(length(vec2(dFdx(t.x), dFdy(t.x))), 1e-5), taet = smoothstep(0.012, 0.003, px), ton = hh(vec2(nr, 3.0));
          float aare = mix(0.5, hn(vec2(t.x * 95.0 + nr * 7.0, t.y * 2.4 + nr * 13.0)), taet), bred2 = hn(vec2(t.x * 24.0 + nr * 3.0, t.y * 0.8 + nr * 5.0)), y = vHP.y - uJord;
          vec3 c = diffuseColor.rgb * (0.68 + 0.6 * ton) * (0.74 + 0.52 * aare) * (0.82 + 0.36 * bred2);
          // en knast hist og her
          vec2 k = vec2(u - 0.3 - 0.4 * ton, fract(t.y / 1.7 + ton * 9.0) - 0.5) * vec2(B, 1.7); c *= 1.0 - 0.55 * smoothstep(0.022, 0.008, length(k * vec2(1.0, 0.6))) * taet;
          // solen og regnen har trukket farven ud, mest nederst og i striber ned ad væggen
          float alder = smoothstep(0.34, 0.72, 0.55 * hn(vec2(t.x * 3.1, t.y * 0.32)) + 0.45 * (1.0 - clamp(y / 5.0, 0.0, 1.0))), g = dot(c, vec3(0.3, 0.5, 0.2)); c = mix(c, vec3(g * 1.5 + 0.022) * vec3(1.05, 1.0, 0.94), alder * 0.65);
          float rim = smoothstep(0.50, 0.02, y + 0.5 * hn(t * 2.3)) * step(-0.4, y) * (op ? 0.30 : 1.0); c = mix(c, vec3(0.66, 0.71, 0.78), rim * 0.55 * smoothstep(0.30, 0.80, 0.6 * hn(t * 11.0) + 0.4 * hn(t * 37.0)));
          float fuge = ${bred ? 'smoothstep(0.0, 0.035 + px / B, min(u, 1.0 - u))' : '1.0'}; diffuseColor.rgb = c * mix(0.22, 1.0, fuge);
          float hv = ${bred ? '(smoothstep(0.93, 1.0, u) - smoothstep(0.07, 0.0, u)) * 0.55 + (ton - 0.5) * 0.07' : '0.0'} + (aare - 0.5) * 0.16; gBN = normalize(N + (op ? vec3(0.0, 0.0, 1.0) : A.x > A.z ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)) * hv);
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(gBN, 0.0)).xyz);',
      );
  };
  return m;
}

/** Ruder med et rum bagved. Hver rude har sit gulv og loft med i `rum`. Emissive er lyset i stuen, så det følger dagen. */
export function stue(m) {
  m.customProgramCacheKey = () => 'stue';
  m.onBeforeCompile = (s) => {
    sted(s, 'attribute vec2 rum; varying vec2 vRum;', 'vRum = rum;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vHP, vHN; varying vec2 vRum; ${STOEJ}
        // folk ved bordene, z meter inde: et hoved og en krop pr. plads, nogle står op
        void gaester(inout vec3 c, vec3 P, vec3 D, float z, float t, float lys, float fro){
          float a = z / max(-D.z, 1e-3); if (a > t) return; vec3 Q = P + D * a; float nr = floor(Q.x / 0.82), h = hh(vec2(nr, fro)); vec2 q = vec2((fract(Q.x / 0.82) - 0.5) * 0.82 + (hh(vec2(nr, fro + 2.0)) - 0.5) * 0.22, Q.y - vRum.x);
          if (abs(q.y - 0.74) < 0.028 && fract(Q.x / 2.46 + fro) > 0.10) c = vec3(0.52, 0.34, 0.19) * lys;
          if (h < 0.42) return; q.y -= h > 0.80 ? 0.42 : 0.0;
          float hoved = length((q - vec2(0.0, 1.27)) * vec2(1.0, 0.82)) - 0.10, krop = length(max(abs(q - vec2(0.0, 0.74)) - vec2(0.11 - 0.05 * q.y * 0.6, 0.28), 0.0)) - 0.10, f = 0.012 + fwidth(Q.x);
          vec3 j = mix(vec3(0.10, 0.12, 0.15), mix(vec3(0.55, 0.14, 0.07), vec3(0.14, 0.24, 0.36), hh(vec2(nr, fro + 5.0))), hh(vec2(nr, fro + 9.0)));
          c = mix(c, (hoved < krop ? vec3(0.42, 0.27, 0.19) : j) * (0.30 + 0.55 * lys) * (0.75 + 0.5 * smoothstep(0.4, 1.3, q.y)), smoothstep(f, -f, min(hoved, krop)));
        }
        void lamper(inout vec3 c, vec3 P, vec3 D, float z, float t){
          float a = z / max(-D.z, 1e-3); if (a > t) return; vec3 Q = P + D * a; vec2 q = vec2((fract(Q.x / 2.6) - 0.5) * 2.6, Q.y - vRum.y + 1.5); float r = length(q * vec2(1.0, 1.25)), f = 0.02 + fwidth(Q.x);
          c += vec3(1.0, 0.60, 0.26) * 0.20 * exp(-r * 2.4); if (q.y > 0.1) c *= 1.0 - 0.7 * smoothstep(0.012 + f * 0.5, 0.006, abs(q.x)); c = mix(c, vec3(2.9, 2.2, 1.35), smoothstep(0.17 + f, 0.17 - f, r));
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (vHN.z < 0.5) totalEmissiveRadiance = vec3(0.0);
        else {
          vec3 P = vHP, D = normalize(P - cameraPosition), c; float tb = 6.5 / max(-D.z, 1e-3), tg = D.y < -1e-4 ? (vRum.x - P.y) / D.y : 1e9, tl = D.y > 1e-4 ? (vRum.y - P.y) / D.y : 1e9, t = min(tb, min(tg, tl)); vec3 H = P + D * t; float lys = 0.0;
          for (int i = 0; i < 2; i++) { vec3 d = vec3((floor(H.x / 2.6) + 0.5) * 2.6, vRum.y - 1.5, P.z - 2.0 - 2.8 * float(i)) - H; lys += 1.0 / (0.7 + dot(d, d)); }
          lys = 0.26 + lys * 1.1; float y = H.y - vRum.x;
          if (t == tb) { // bagvæggen: brædder, reoler med flasker og et par billeder
            float nr = floor(H.x / 3.4), u = fract(H.x / 3.4); c = vec3(0.50, 0.31, 0.17) * (0.72 + 0.45 * hh(vec2(floor(H.x / 0.19), 1.0)));
            if (y > 1.15 && y < 2.5 && u > 0.12 && u < 0.84 && hh(vec2(nr, 9.0)) > 0.35) {
              float r = (y - 1.15) / 0.45, e = fract(r); vec2 f = vec2(floor(H.x / 0.11), floor(r)); float q = hh(f); c *= 0.32;
              if (e < 0.32 + 0.36 * q && abs(fract(H.x / 0.11) - 0.5) < 0.34) c = mix(vec3(0.07, 0.17, 0.07), vec3(0.66, 0.28, 0.07), hh(f + 3.0)); if (e < 0.07) c = vec3(0.50, 0.32, 0.18);
            } else if (y > 1.35 && y < 2.15 && abs(u - 0.5) < 0.15) c = y > 1.42 && y < 2.08 && abs(u - 0.5) < 0.135 ? mix(vec3(0.70, 0.72, 0.74), vec3(0.12, 0.22, 0.38), smoothstep(0.3, 0.7, hn(H.xy * 4.0))) : vec3(0.05);
          } else if (t == tg) c = vec3(0.27, 0.17, 0.10) * (0.7 + 0.5 * hh(vec2(floor(H.z / 0.16), floor(H.x / 2.4))));
          else c = vec3(0.58, 0.41, 0.25) * mix(1.0, 0.40, smoothstep(0.42, 0.45, abs(fract(H.x / 1.9) - 0.5)));
          c *= lys; lamper(c, P, D, 4.8, t); gaester(c, P, D, 3.3, t, lys, 5.0); lamper(c, P, D, 2.0, t); gaester(c, P, D, 1.25, t, lys, 31.0);
          totalEmissiveRadiance *= c;
        }`,
      );
  };
  return m;
}

/** Sætter gulv og loft på en rude, se `stue`. */
export const rude = (g, gulv, loft) => {
  const n = g.attributes.position.count,
    a = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) a.set([gulv, loft], i * 2);
  return g.setAttribute('rum', new BufferAttribute(a, 2));
};

/**
 * Bygger huset med forsiden op ad bakken. h_ = { B, M, G, kasse, skilt(b, h) } fra park.js, og B samler efter materiale.
 * Ruden er stadig én kasse på 36 punkter, for borde, folk og røg finder huset ved den (natur/liv.js).
 */
export function krabbehus(W, { B, M, G, kasse, skilt }, x, s, b, h, d) {
  const y = W.terrain.base(x, s),
    z = -s,
    r = rng(77),
    gx = x + b * 0.1, // midten af ruden
    gb = b * 0.35, // og dens halve bredde
    y0 = y + h * 0.08,
    y1 = y + h * 0.64,
    top = y + h - 0.7,
    F = z + 0.32, // forsiden af beklædningen. Ruden sidder inde i væggen
    dx = x - b * 0.38, // døren
    gulv = y + 0.17,
    put = (m, ...a) => B.put(m, kasse(...a), z),
    // en flade af forsiden fra (a, u) til (c, v)
    felt = (m, a, c, u, v, dyb = 0.32, ud = 0) => put(m, c - a, v - u, dyb, (a + c) / 2, (u + v) / 2, F - dyb / 2 + ud);
  W.uJord.value = gulv;
  put(M.facade, b, h, d, x, y + h / 2 - 0.6, z - d / 2);
  B.put(M.glas, rude(kasse(gb * 2, h * 0.56, 0.1, gx, y + h * 0.36, z + 0.05), gulv, y1 + 0.5), z);
  felt(M.facade, x - b / 2, dx - 0.85, y - 0.6, top);
  felt(M.facade, dx + 0.85, gx - gb, y - 0.6, top);
  felt(M.facade, dx - 0.85, dx + 0.85, y + 2.55, top);
  felt(M.facade, gx + gb, x + b / 2, y - 0.6, top);
  felt(M.facade, gx - gb, gx + gb, y1, top);
  felt(M.facade, gx - gb, gx + gb, y - 0.6, y0);
  // karmen og sprosserne stikker ud foran glasset og kaster skygge på det
  for (const e of [-1, 1]) {
    felt(M.toemmer, gx + e * gb - 0.08, gx + e * gb + 0.08, y0 - 0.08, y1 + 0.08, 0.3, 0.04);
    felt(M.toemmer, x + (e * b) / 2 - 0.11, x + (e * b) / 2 + 0.11, y - 0.6, top, 0.2, 0.05);
  }
  felt(M.toemmer, gx - gb, gx + gb, y1 - 0.06, y1 + 0.1, 0.3, 0.05);
  felt(M.toemmer, gx - gb - 0.15, gx + gb + 0.15, y0 - 0.1, y0 + 0.04, 0.36, 0.12);
  const n = Math.round((gb * 2) / 2.1),
    // sne på en smal kant: stykker af hver sin længde og højde, for noget er børstet af
    list = (a, c, yy, zz, dyb, hoej) => {
      for (let u = a; u < c - 0.1;) {
        const l = Math.min(0.4 + r() * 1.3, c - u);
        if (r() < 0.82) B.put(M.sne, new CylinderGeometry(dyb / 2, dyb / 2, l, 10).rotateZ(Math.PI / 2).scale(1, (hoej * (0.7 + 0.8 * r()) * 2) / dyb, 1).translate(u + l / 2, yy, zz), z); // prettier-ignore
        u += l;
      }
    };
  list(gx - gb + 0.1, gx + gb - 0.1, y0 + 0.04, F + 0.03, 0.15, 0.05);
  for (let i = 1; i < n; i++)
    felt(M.sort, lerp(gx - gb, gx + gb, i / n) - 0.04, lerp(gx - gb, gx + gb, i / n) + 0.04, y0, y1, 0.17, -0.05);
  felt(M.sort, gx - gb, gx + gb, lerp(y0, y1, 0.62) - 0.035, lerp(y0, y1, 0.62) + 0.035, 0.15, -0.06);

  // døren: malet for længe siden, slidt ved håndtaget og sparket til hver dag
  felt(M.doer, dx - 0.72, dx + 0.72, y + 0.15, y + 2.4, 0.09, -0.16);
  for (const e of [-1, 1]) felt(M.toemmer, dx + e * 0.79 - 0.08, dx + e * 0.79 + 0.08, y, y + 2.56, 0.34, 0.04);
  felt(M.toemmer, dx - 0.95, dx + 0.95, y + 2.42, y + 2.6, 0.36, 0.07);
  felt(M.sort, dx - 0.32, dx + 0.32, y + 1.45, y + 2.05, 0.03, -0.14);
  felt(M.staal, dx - 0.66, dx + 0.66, y + 0.19, y + 0.44, 0.012, -0.15);
  felt(M.staal, dx + 0.52, dx + 0.57, y + 0.95, y + 1.45, 0.05, -0.08);
  put(M.sort, 1.5, 0.03, 0.8, dx, gulv + 0.015, F + 0.5);
  put(M.sort, 0.3, 0.1, 0.3, dx, y + 2.86, F + 0.16);
  B.put(M.paere, new SphereGeometry(0.075, 10, 6).translate(dx, y + 2.78, F + 0.18), z);

  // taget: spær under udhænget, stern og sneen ovenpå
  put(M.toemmer, b + 1.8, 0.2, d + 2.6, x, y + h - 0.45, z - d / 2 + 0.6);
  for (let i = 0; i <= 24; i++)
    put(M.toemmer, 0.1, 0.2, d + 2.3, lerp(x - b / 2 - 0.7, x + b / 2 + 0.7, i / 24), y + h - 0.64, z - d / 2 + 0.6);
  B.put(M.sne, snetag(b + 2.3, d + 3.1, 0.85, x, y + h - 0.34, z - d / 2 + 0.6), z);
  B.put(M.is, istapper([x - b / 2 - 0.9, y + h - 0.6, z + 2.14], [x + b / 2 + 0.9, y + h - 0.6, z + 2.14], 90, 0.8), z);
  // skiltet med to lamper over
  const sk = new Mesh(new PlaneGeometry(b * 0.5, 1.05), skilt(b * 0.5, 1.05));
  sk.position.set(gx, y + h * 0.775, F + 0.1);
  G.add(sk);
  put(M.toemmer, b * 0.5 + 0.16, 1.21, 0.09, gx, y + h * 0.775, F + 0.045);
  // skorstenen. Røgen kommer herfra (natur/liv/pladser.js)
  const cx = gx + gb * 0.6,
    cz = z - 4.9;
  put(M.beton, 1.15, 2.7, 0.95, cx, y + h + 0.4, cz);
  put(M.beton, 1.35, 0.12, 1.15, cx, y + h + 1.72, cz);
  B.put(M.sort, new CylinderGeometry(0.2, 0.2, 0.5, 12).translate(cx, y + h + 1.98, cz), z);
  list(cx - 0.66, cx + 0.66, y + h + 1.78, cz + 0.36, 0.38, 0.1);

  // terrassen, bræt for bræt. De er ikke lige lange
  for (let i = 0; i < 34; i++)
    put(
      M.toemmer,
      b + 1 - r() * 0.05,
      0.05,
      0.138,
      x + (r() - 0.5) * 0.04,
      gulv - 0.025 - r() * 0.006,
      F + 0.07 + i * 0.149,
    );
  const kant = F + 34 * 0.149;
  put(M.toemmer, b + 1, 0.26, 0.08, x, y - 0.02, kant + 0.03);
  for (const [w, u] of [[3.2, dx], [6, gx]]) put(M.toemmer, w, 0.09, 0.42, u, y + 0.04, kant + 0.28); // prettier-ignore
  // gelænder for enderne og langs kanten, hvor der ikke er trin
  const stolpe = (px, pz) => put(M.toemmer, 0.1, 1.05, 0.1, px, gulv + 0.5, pz),
    raek = (a, c) => {
      const m = Math.max(1, Math.round((c - a) / 1.8));
      for (let i = 0; i <= m; i++) stolpe(lerp(a, c, i / m), kant - 0.1);
      for (const e of [0.5, 0.98])
        put(M.toemmer, c - a + 0.14, e > 0.9 ? 0.05 : 0.1, e > 0.9 ? 0.16 : 0.04, (a + c) / 2, gulv + e, kant - 0.1);
      list(a, c, gulv + 1.005, kant - 0.1, 0.14, 0.045);
    };
  raek(dx + 1.9, gx - 3.4);
  raek(gx + 3.4, x + b / 2 + 0.4);
  for (const e of [-1, 1]) {
    const px = x + e * (b / 2 + 0.4);
    for (let i = 0; i < 3; i++) stolpe(px, lerp(F + 0.3, kant - 0.1, i / 3));
    for (const q of [0.5, 0.98]) put(M.toemmer, 0.08, 0.06, kant - F - 0.2, px, gulv + q, (F + kant) / 2);
  }
  // bænke under ruden og sækkestole, som folk har slæbt rundt med
  for (let i = 0; i < 5; i++) {
    const u = lerp(gx - gb + 1.4, gx + gb - 1.4, i / 4);
    for (const q of [0.2, 0.36, 0.52]) put(M.toemmer, 2.3, 0.045, 0.14, u, gulv + 0.44, F + q);
    for (const e of [-0.9, 0.9]) put(M.toemmer, 0.1, 0.42, 0.42, u + e, gulv + 0.21, F + 0.36);
  }
  for (let i = 0; i < 7; i++) {
    const g = new SphereGeometry(0.52, 14, 9),
      P = g.attributes.position;
    for (let k = 0; k < P.count; k++) {
      // tung forneden og smal foroven, med en lav forkant, hvor nogen har siddet
      const [a, e, c] = [P.getX(k), P.getY(k), P.getZ(k)];
      P.setXYZ(
        k,
        a * (0.92 - e * 0.55),
        Math.max(-0.3, e * (1.15 + 0.5 * Math.max(0, -c))) - (e > 0 && c > 0 ? 0.2 * c : 0),
        c * (0.95 - e * 0.4) - Math.max(0, e) * 0.34,
      );
    }
    g.computeVertexNormals();
    B.put(
      i % 3 ? M.saek : M.orange,
      g.rotateY(i * 2.3).translate(x - b * 0.24 + i * b * 0.095 + r() * 0.8, gulv + 0.3, F + 2.1 + (i % 3) * 0.75),
      z,
    );
  }
  // brænde ved døren
  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 8; j++) {
      const q = 0.075 + r() * 0.025;
      B.put(
        M.braende,
        new CylinderGeometry(q, q * 0.96, 0.36 + r() * 0.05, 7)
          .rotateX(Math.PI / 2)
          .rotateZ(r() * 3)
          .translate(x - b / 2 + 0.4 + i * 0.185 + (j % 2) * 0.09, gulv + 0.09 + j * 0.163, F + 0.22),
        z,
      );
    }
  list(x - b / 2 + 0.3, x - b / 2 + 2.05, gulv + 1.33, F + 0.22, 0.36, 0.08);
  // sneen, der er skovlet væk fra terrassen, og det, der altid ligger tilbage inde ved væggen
  for (const [u, v, w, e, q] of [[x - b / 2 + 1.6, kant - 0.5, 2.8, 0.9, 0.1], [x + b / 2 - 1.3, F + 0.9, 2.2, 1.6, 0.09], [gx - gb + 0.6, kant - 0.7, 3.1, 0.7, 0.07], [gx + gb * 0.5, kant - 0.35, 5, 0.5, 0.08]]) B.put(M.sne, snetag(w, e, q, u, gulv - 0.02, v, Math.round(w * 7)), z); // prettier-ignore
  // en kæde af pærer under udhænget
  const N = 46;
  for (let i = 0; i <= N; i++) {
    const e = (i / N) * 7,
      u = e - Math.floor(e);
    B.put(
      M.paere,
      new IcosahedronGeometry(0.036, 0).translate(
        lerp(x - b / 2, x + b / 2, i / N),
        y + h - 0.86 - 0.5 * 4 * u * (1 - u),
        F + 1.35,
      ),
      z,
    );
  }
}
