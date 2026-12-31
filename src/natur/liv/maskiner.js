import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  Scene,
  ShaderMaterial,
  SrcColorFactor,
  Vector2,
  Vector3,
  ZeroFactor,
} from 'three';
import { SKYGGE, SKYGGE_GLSL } from '../../render/skygge.js';
import { Klump, STOFFER, stof } from './klump.js';

/**
 * Pistemaskinen, snescooteren og snekanonerne. De er tegnet af rør og kasser ligesom redskaberne (ting.js) og er vores egne: intet mærke, petroleumsblå med en cremefarvet stribe.
 * Akser: næsen peger mod -z, og nul er dér, hvor bælterne rører sneen.
 */
const V = (x, y, z) => new Vector3(x, y, z),
  LAK = stof('#17545c', 0.34, 0.1),
  LAK2 = stof('#123c43', 0.4, 0.1),
  CREME = stof('#ddd3ba', 0.42),
  BAELTE = stof('#1b1c1e', 0.8),
  ALU = stof('#9aa0a6', 0.42, 0.75);

/** Et bælte: gummi rundt om hjulene og en tværrib for hver 14 cm. x = midten, b = bredden, og o = [forrest, bagerst, højde]. */
function baelte(K, x, b, [z0, z1, h], hjul, rib) {
  const r = h / 2,
    l = z1 - z0 - h,
    hele = 2 * l + Math.PI * h,
    at = (d) => {
      // sted og retning d meter rundt om bæltet
      d = ((d % hele) + hele) % hele;
      if (d < l) return [z0 + r + d, 0, 0];
      if (d < l + Math.PI * r) {
        const a = (d - l) / r;
        return [z1 - r + Math.sin(a) * r, r - Math.cos(a) * r, a];
      }
      if (d < 2 * l + Math.PI * r) return [z1 - r - (d - l - Math.PI * r), h, Math.PI];
      const a = (d - 2 * l - Math.PI * r) / r;
      return [z0 + r - Math.sin(a) * r, r + Math.cos(a) * r, Math.PI + a];
    },
    n = Math.round(hele / rib);
  for (let i = 0; i < n; i++) {
    const [z, y, a] = at((i * hele) / n),
      [zz, yy] = at(((i + 1) * hele) / n);
    K.fir(V(x + b / 2, y, z), V(x - b / 2, y, z), V(x - b / 2, yy, zz), V(x + b / 2, yy, zz), BAELTE);
    K.kasse(x, y - Math.cos(a) * 0.03, z + Math.sin(a) * 0.03, b + 0.04, 0.085, 0.035, ALU, {
      f: 0.006,
      drej: [-a, 0, 0],
    });
    for (const s of [-1, 1]) K.fir(V(x + (s * b) / 2, y, z), V(x + (s * b) / 2, yy, zz), V(x + (s * b) / 2, r, zz), V(x + (s * b) / 2, r, z), BAELTE); // prettier-ignore
  }
  for (let i = 0; i < hjul; i++) {
    const z = z0 + r + (l * i) / (hjul - 1);
    for (const s of [-1, 1]) {
      const e = x + s * (b / 2 + 0.012);
      K.roer([V(e - 0.05, r, z), V(e + 0.05, r, z)], r * 0.76, BAELTE, 14);
      K.roer([V(e - 0.06, r, z), V(e + 0.06, r, z)], r * 0.42, ALU, 10);
    }
  }
}
/** En rude eller plade med tykkelse: fire hjørner mod uret set udefra. */
const rude = (K, a, b, c, d, s = STOFFER.glas) => K.fir(V(...a), V(...b), V(...c), V(...d), s);

export function pistemaskine() {
  const K = new Klump();
  for (const s of [-1, 1]) {
    baelte(K, s * 1.42, 1.16, [-2.5, 2.35, 0.94], 6, 0.17);
    K.kasse(s * 1.42, 1.06, 0.1, 1.26, 0.07, 3.6, LAK2, { f: 0.02 }); // skærmene
    K.kasse(s * 1.42, 1.0, -2.05, 1.26, 0.07, 0.75, LAK2, { f: 0.02, drej: [-0.42, 0, 0] });
  }
  K.kasse(0, 0.86, 0, 1.6, 0.62, 4.7, LAK2, { f: 0.06 });
  // motoren bag førerhuset med riste og udstødning
  K.kasse(0, 1.52, 1.05, 2.15, 0.86, 1.95, LAK, { f: 0.09 });
  K.kasse(0, 1.98, 1.05, 1.9, 0.08, 1.7, LAK2, { f: 0.03 });
  K.kasse(0, 1.66, 2.045, 1.6, 0.42, 0.04, STOFFER.sort);
  for (let i = 0; i < 7; i++) K.kasse(0, 1.5 + i * 0.055, 2.07, 1.56, 0.018, 0.03, ALU, { f: 0.004 });
  for (const s of [-1, 1]) {
    K.kasse(s * 1.085, 1.62, 1.05, 0.03, 0.09, 1.9, CREME, { f: 0.01 });
    for (let i = 0; i < 6; i++) K.kasse(s * 1.09, 1.42, 0.5 + i * 0.2, 0.02, 0.22, 0.12, STOFFER.sort, { f: 0.004 });
  }
  K.roer([V(0.78, 1.9, 0.35), V(0.78, 2.72, 0.35), V(0.78, 2.84, 0.46)], 0.065, ALU, 9);
  // førerhuset: skrå forrude, smalle stolper og et tag med lygter
  const B = [-1.02, 1.02],
    y0 = 1.18,
    y1 = 1.55,
    y2 = 2.72;
  K.kasse(0, (y0 + y1) / 2, -1.0, 2.1, y1 - y0 + 0.1, 1.72, LAK, { f: 0.07 });
  rude(K, [0.98, y1, -1.92], [-0.98, y1, -1.92], [-0.86, y2, -1.36], [0.86, y2, -1.36]);
  rude(K, [-0.98, y1, -0.16], [0.98, y1, -0.16], [0.86, y2, -0.26], [-0.86, y2, -0.26]);
  for (const s of [-1, 1]) {
    const h = [[s * 1.0, y1, -1.92], [s * 1.0, y1, -0.16], [s * 0.88, y2, -0.26], [s * 0.88, y2, -1.36]]; // prettier-ignore
    rude(K, ...(s > 0 ? [h[0], h[3], h[2], h[1]].reverse() : [h[0], h[1], h[2], h[3]].reverse()));
    for (const [a, b] of [[h[0], h[3]], [h[1], h[2]]]) K.roer([V(...a), V(...b)], 0.045, LAK, 6); // prettier-ignore
    K.roer([V(s * 0.95, y1, -1.0), V(s * 0.87, y2, -0.85)], 0.03, LAK, 5);
    // spejle og stige
    K.roer([V(s * 0.95, 2.3, -1.6), V(s * 1.32, 2.36, -1.78)], 0.014, STOFFER.sort, 5);
    K.kasse(s * 1.36, 2.3, -1.79, 0.15, 0.3, 0.05, STOFFER.sort);
    for (let i = 0; i < 2; i++) K.kasse(s * 1.62, 1.2 + i * 0.26, -0.55, 0.3, 0.03, 0.34, ALU, { f: 0.006 });
    K.roer([V(s * 1.15, 1.2, -0.1), V(s * 1.15, 2.2, -0.14)], 0.016, ALU, 6);
  }
  // føreren kan anes bag ruden
  K.drejet([[0.2, 0], [0.22, 0.3], [0.1, 0.5], [0.11, 0.6], [0.1, 0.75], [0.03, 0.8]], STOFFER.sort, 9, V(-0.1, 1.55, -0.75)); // prettier-ignore
  K.kasse(0, y2 + 0.05, -0.82, 1.95, 0.12, 1.36, LAK, { f: 0.05 });
  K.kasse(0, y2 + 0.12, -0.82, 1.6, 0.05, 1.0, CREME, { f: 0.02 });
  for (const x of [-0.78, -0.46, 0.46, 0.78]) {
    K.kasse(x, y2 + 0.19, -1.42, 0.22, 0.16, 0.14, STOFFER.sort, { f: 0.02 });
    K.kasse(x, y2 + 0.19, -1.497, 0.18, 0.12, 0.012, STOFFER.lygte, { f: 0 });
  }
  for (const x of [-0.7, 0.7]) {
    K.kasse(x, y2 + 0.19, -0.18, 0.22, 0.16, 0.12, STOFFER.sort, { f: 0.02 });
    K.kasse(x, y2 + 0.19, -0.114, 0.18, 0.12, 0.012, STOFFER.lygte, { f: 0 });
    K.kasse(x * 1.25, 1.36, -1.89, 0.22, 0.13, 0.02, STOFFER.lygte, { f: 0 });
    K.kasse(x * 1.35, 1.32, 2.05, 0.16, 0.1, 0.02, STOFFER.baglygte, { f: 0 });
  }
  K.drejet([[0.07, 0], [0.075, 0.1], [0.05, 0.15], [0.01, 0.16]], STOFFER.advarsel, 10, V(0, y2 + 0.15, -0.55)); // prettier-ignore
  // skjoldet foran: buet, med to vinger, der peger lidt frem
  const S = [[0.02, -3.16], [0.16, -3.03], [0.45, -2.96], [0.78, -2.99], [1.04, -3.1]], // prettier-ignore
    X = [[-2.55, -0.42], [-1.72, 0], [0, 0.0], [1.72, 0], [2.55, -0.42]]; // prettier-ignore
  for (let i = 0; i < X.length - 1; i++)
    for (let j = 0; j < S.length - 1; j++) {
      const p = (a, b, d = 0) => V(X[a][0], S[b][0], S[b][1] + X[a][1] + d);
      K.fir(p(i + 1, j), p(i, j), p(i, j + 1), p(i + 1, j + 1), j ? LAK : ALU);
      K.fir(p(i, j, 0.05), p(i + 1, j, 0.05), p(i + 1, j + 1, 0.05), p(i, j + 1, 0.05), LAK2);
    }
  K.roer(
    X.map(([x, z]) => V(x, 1.05, -3.08 + z)),
    0.035,
    ALU,
    6,
  );
  for (const s of [-1, 1]) {
    K.roer([V(s * 0.62, 0.72, -2.2), V(s * 0.7, 0.55, -2.98)], 0.075, LAK2, 7);
    K.roer([V(s * 0.35, 1.0, -2.2), V(s * 0.45, 0.85, -2.95)], 0.045, ALU, 7);
  }
  // fræseren bagpå med gummimåtten, der trykker riller i sneen
  for (const s of [-1, 1]) K.roer([V(s * 0.5, 0.95, 2.3), V(s * 0.55, 0.62, 3.0)], 0.07, LAK2, 7);
  K.kasse(0, 0.42, 3.22, 4.5, 0.4, 0.62, LAK, { f: 0.09 });
  K.kasse(0, 0.6, 3.22, 4.2, 0.05, 0.3, CREME, { f: 0.01 });
  K.kasse(0, 0.16, 3.82, 4.5, 0.035, 0.75, STOFFER.gummi, { f: 0.01, drej: [0.3, 0, 0] });
  for (const s of [-1, 1]) K.kasse(s * 2.32, 0.36, 3.35, 0.1, 0.5, 0.9, ALU, { f: 0.02 });
  return K.geometri();
}

/**
 * Pistemaskinens skygge. Den kører, så de faste skyggekort kan ikke bruges. I hvert punkt af en strimmel sne væk fra solen spørges der, om vejen mod solen går gennem en af fem kasser.
 * uInv = fra verden til maskinen, uSted = hvor den står, uBak = bakkens hældning og krumning væk fra solen, og længden af strimlen.
 */
export function maskinskygge(uMoerk) {
  const g = new BufferGeometry(),
    P = [],
    I = [],
    N = 18;
  for (let i = 0; i <= N; i++) for (const q of [-1, 1]) P.push(i / N, q, 0);
  for (let i = 0; i < N; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  g.setAttribute('position', new BufferAttribute(Float32Array.from(P), 3));
  g.setIndex(I);
  const u = { ...SKYGGE, uMoerk, uInv: { value: new Matrix4() }, uSted: { value: new Vector3() }, uBak: { value: new Vector3() } }, // prettier-ignore
    m = new ShaderMaterial({
      uniforms: u,
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -8,
      blending: CustomBlending,
      blendSrc: ZeroFactor,
      blendDst: SrcColorFactor,
      vertexShader: `uniform vec3 uSolD, uSted, uBak; varying vec3 vP;
        void main(){ vec2 e = -normalize(uSolD.xz); float d = mix(-5.2, uBak.z, position.x), q = max(d, 0.0); vec3 P = uSted + vec3(0.0, uBak.x * d + uBak.y * q * q + 0.05, 0.0); P.xz += e * d + vec2(-e.y, e.x) * position.y * 5.0; vP = P; gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0); }`,
      fragmentShader: `layout(location = 1) out highp vec4 gAux;
        ${SKYGGE_GLSL}
        uniform mat4 uInv; uniform vec3 uMoerk; varying vec3 vP;
        float kasse(vec3 o, vec3 r, vec3 c, vec3 h){ vec3 a = (c - h - o) / r, b = (c + h - o) / r, n = min(a, b), f = max(a, b); return smoothstep(0.0, 0.2, min(f.x, min(f.y, f.z)) - max(max(n.x, n.y), max(n.z, 0.0))); }
        void main(){
          vec3 o = (uInv * vec4(vP, 1.0)).xyz, r = (uInv * vec4(uSolD, 0.0)).xyz; r += vec3(1e-4);
          float s = max(kasse(o, r, vec3(0.0, 0.5, -0.1), vec3(2.0, 0.55, 2.45)), max(kasse(o, r, vec3(0.0, 1.5, 1.05), vec3(1.08, 0.5, 0.98)), kasse(o, r, vec3(0.0, 2.0, -0.95), vec3(0.98, 0.85, 0.78))));
          s = max(s, max(kasse(o, r, vec3(0.0, 0.5, -3.1), vec3(2.5, 0.52, 0.16)), kasse(o, r, vec3(0.0, 0.32, 3.4), vec3(2.3, 0.3, 0.7))));
          if (s < 0.01) discard; s *= solSkygge(vP + uSolD * 0.05, uSolD); gl_FragColor = vec4(mix(vec3(1.0), uMoerk, s), 1.0); gAux = vec4(1.0);
        }`,
    }),
    k = new Mesh(g, m);
  k.frustumCulled = false;
  k.matrixAutoUpdate = false;
  k.userData.u = u;
  return k;
}

/** Snescooteren, der holder ved skuret. */
export function scooter(K) {
  baelte(K, 0, 0.4, [-0.1, 1.45, 0.34], 4, 0.12);
  K.kasse(0, 0.5, 0.72, 0.56, 0.28, 1.7, LAK2, { f: 0.08 });
  K.kasse(0, 0.75, 0.78, 0.4, 0.24, 1.3, STOFFER.gummi, { f: 0.09 });
  // kåben er en rund form, der bliver lavere og smallere fremefter: [z, højde, halv bredde, halv højde]
  const N = 14,
    F = [[-1.22, 0.36, 0.1, 0.09], [-1.08, 0.42, 0.24, 0.17], [-0.75, 0.52, 0.37, 0.27], [-0.35, 0.6, 0.42, 0.34], [0.02, 0.62, 0.34, 0.33], [0.12, 0.6, 0.24, 0.24]], // prettier-ignore
    p = ([z, y, b, h], j) => {
      const c = Math.cos((j / N) * Math.PI * 2),
        q = Math.sin((j / N) * Math.PI * 2);
      return V(Math.sign(c) * Math.abs(c) ** 0.7 * b, y + Math.sign(q) * Math.abs(q) ** 0.8 * h, z);
    };
  for (let i = 0; i < F.length - 1; i++)
    for (let j = 0; j < N; j++) K.fir(p(F[i], j), p(F[i], j + 1), p(F[i + 1], j + 1), p(F[i + 1], j), j >= N / 2 ? LAK2 : i === 2 ? CREME : LAK); // prettier-ignore
  K.kasse(0, 0.5, -1.15, 0.36, 0.12, 0.05, STOFFER.lygte, { f: 0.02, drej: [0.3, 0, 0] });
  rude(K, [0.3, 0.86, -0.5], [-0.3, 0.86, -0.5], [-0.22, 1.24, -0.2], [0.22, 1.24, -0.2]);
  rude(K, [-0.3, 0.86, -0.495], [0.3, 0.86, -0.495], [0.22, 1.24, -0.195], [-0.22, 1.24, -0.195]);
  K.roer([V(0, 0.9, 0), V(0, 1.06, 0.1)], 0.03, STOFFER.sort, 6);
  K.roer([V(-0.38, 1.05, 0.2), V(-0.12, 1.07, 0.1), V(0.12, 1.07, 0.1), V(0.38, 1.05, 0.2)], 0.018, STOFFER.gummi, 6);
  for (const s of [-1, 1]) {
    K.roer([V(s * 0.46, 0.05, -0.1), V(s * 0.46, 0.05, -1.25), V(s * 0.46, 0.13, -1.5), V(s * 0.46, 0.22, -1.6)], [0.055, 0.06, 0.05, 0.02], STOFFER.sort, 7); // prettier-ignore
    K.roer([V(s * 0.46, 0.08, -0.8), V(s * 0.3, 0.42, -0.6)], 0.026, ALU, 6);
    K.roer([V(s * 0.46, 0.1, -0.95), V(s * 0.2, 0.34, -0.8)], 0.02, STOFFER.sort, 5);
    K.kasse(s * 0.36, 0.3, 0.45, 0.2, 0.03, 1.1, STOFFER.sort, { f: 0.01 });
  }
  K.kasse(0, 0.78, 1.42, 0.3, 0.12, 0.2, LAK2, { f: 0.03 });
  K.kasse(0, 0.6, 1.58, 0.26, 0.06, 0.02, STOFFER.baglygte, { f: 0 });
}

/** En blæser på en slæde. Tønden peger mod -z og opad. Mundingen er i MUND. */
export const MUND = [0, 2.42, -0.72];
export function kanon(K) {
  for (const s of [-1, 1]) {
    K.roer([V(s * 0.62, 0.06, 0.95), V(s * 0.62, 0.06, -0.85), V(s * 0.62, 0.22, -1.1)], 0.05, ALU, 7);
    for (const z of [-0.6, 0.7]) K.roer([V(s * 0.62, 0.08, z), V(0, 0.95, 0.05)], 0.036, STOFFER.galv, 6);
  }
  K.roer([V(0, 0.8, 0.05), V(0, 1.75, 0.05)], 0.075, STOFFER.galv, 9);
  for (const s of [-1, 1]) K.roer([V(0, 1.55, 0.05), V(s * 0.56, 1.75, 0.05), V(s * 0.56, 2.1, 0.0)], 0.035, STOFFER.galv, 6); // prettier-ignore
  // tønden, vippet 30 grader op
  const a = 0.52,
    ret = V(0, Math.sin(a), -Math.cos(a)),
    m = V(0, 2.05, 0),
    p = (d) => m.clone().addScaledVector(ret, d);
  K.roer([p(-0.5), p(-0.46), p(-0.2), p(0.5), p(0.78)], [0.44, 0.5, 0.52, 0.47, 0.42], CREME, 20, false);
  K.roer([p(0.79), p(0.5), p(-0.2)], [0.4, 0.44, 0.47], STOFFER.sort, 20, false); // indersiden er mørk
  for (const d of [-0.42, 0.42]) K.roer([p(d), p(d + 0.07)], 0.53 - (d > 0 ? 0.035 : 0), LAK, 20, false);
  K.roer([p(0.8), p(0.86)], [0.45, 0.43], ALU, 20, false);
  K.roer([p(-0.2), p(0.72)], [0.17, 0.12], STOFFER.sort, 10);
  for (let i = 0; i < 9; i++) {
    const q = (i / 9) * Math.PI * 2,
      u = V(Math.cos(q), Math.sin(q) * Math.cos(a), Math.sin(q) * Math.sin(a));
    K.roer([p(-0.05).addScaledVector(u, 0.12), p(0.05).addScaledVector(u, 0.44)], 0.03, ALU, 4);
  }
  K.kasse(0.5, 1.25, 0.3, 0.42, 0.62, 0.24, LAK, { f: 0.03 });
  K.kasse(0.5, 1.38, 0.425, 0.26, 0.2, 0.012, STOFFER.sort, { f: 0 });
  K.roer([V(-0.1, 0.9, 0.2), V(-0.35, 0.3, 0.7), V(-0.5, 0.05, 1.3), V(-0.3, -0.05, 2.3)], 0.045, STOFFER.sort, 6);
  K.kasse(0, 2.72, 0.02, 0.18, 0.14, 0.12, STOFFER.sort, { f: 0.02 });
  K.kasse(0, 2.72, -0.045, 0.15, 0.11, 0.012, STOFFER.lygte, { f: 0 });
}
/** En lanse: et tyndt rør højt over sneen, som sprøjter fra spidsen. */
export const SPIDS = [0, 8.35, -3.35];
export function lanse(K) {
  K.roer([V(0, -0.3, 0), V(0, 1.9, 0)], 0.07, STOFFER.galv, 9);
  K.roer([V(0, 1.2, 0.55), V(0, 1.9, 0.05), V(...SPIDS)], [0.045, 0.045, 0.026], ALU, 7);
  K.roer([V(0, 0.5, 0), V(0, 3.4, -0.72)], 0.024, STOFFER.sort, 5);
  K.roer([V(SPIDS[0], SPIDS[1] - 0.14, SPIDS[2] + 0.06), V(SPIDS[0], SPIDS[1] + 0.05, SPIDS[2] - 0.02)], 0.06, LAK, 8);
  K.kasse(0, 1.0, 0.16, 0.26, 0.36, 0.16, LAK, { f: 0.02 });
  K.roer([V(0, 0.8, 0.2), V(0.2, 0.2, 0.5), V(0.4, 0, 1.2)], 0.035, STOFFER.sort, 5);
}

/**
 * Lyset fra maskiner, vinduer og pandelamper. En rigtig lampe i scenen ville gøre hvert eneste materiale dyrere, også når den er langt væk.
 * I stedet tegnes en kasse om hver lampe oven på det færdige billede: dybden siger, hvor hvert punkt er, og så lægges lampens lys til. Er kassen ikke i billedet, koster den intet.
 */
export class Lygter {
  constructor(n) {
    const b = new BoxGeometry(2, 2, 2),
      g = new InstancedBufferGeometry();
    g.setAttribute('position', b.attributes.position);
    g.setIndex(b.index);
    this.maks = n;
    this.n = 0;
    this.felt = ['iP', 'iD', 'iF'].map((k) => {
      const a = new InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(DynamicDrawUsage);
      g.setAttribute(k, a);
      return a;
    });
    this.g = g;
    this.u = { tD: { value: null }, tA: { value: null }, uNF: { value: new Vector2(0.1, 1000) } };
    const m = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: BackSide,
      blending: AdditiveBlending,
      uniforms: this.u,
      vertexShader: `
        attribute vec4 iP, iD, iF; // sted + rækkevidde, retning + hvor bred keglen er (cosinus), farve
        varying vec3 vR; varying float vz; flat varying vec4 vP, vD; flat varying vec3 vF;
        void main(){ vec3 p = iP.xyz + position * iP.w; vP = iP; vD = iD; vF = iF.rgb; vR = p - cameraPosition; vec4 c = viewMatrix * vec4(p, 1.0); vz = -c.z; gl_Position = projectionMatrix * c; gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99999); }`,
      fragmentShader: `
        varying vec3 vR; varying float vz; flat varying vec4 vP, vD; flat varying vec3 vF; uniform highp sampler2D tD; uniform sampler2D tA; uniform vec2 uNF;
        void main(){
          ivec2 f = ivec2(gl_FragCoord.xy); float z = texelFetch(tD, f, 0).r; if (z >= 1.0) discard; z = uNF.x * uNF.y / (uNF.y - z * (uNF.y - uNF.x));
          vec3 P = cameraPosition + vR * (z / vz), L = vP.xyz - P; float d = length(L); vec3 N = normalize(cross(dFdx(P), dFdy(P))); if (d > vP.w) discard; L /= d;
          float k = smoothstep(vD.w, mix(vD.w, 1.0, 0.55), dot(-L, vD.xyz)), n = clamp(dot(N, L) * 0.85 + 0.15, 0.0, 1.0), q = d / vP.w; q = 1.0 - q * q;
          gl_FragColor = vec4(vF * k * n * q * q / (1.0 + 0.045 * d * d) * max(texelFetch(tA, f, 0).a, 0.04), 1.0);
        }`,
    });
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.scene = new Scene();
    this.scene.add(this.mesh);
  }
  begynd() {
    this.n = 0;
  }
  /** kegle = cosinus til den halve vinkel; -1 lyser til alle sider. */
  lys(x, y, z, vidde, dx, dy, dz, kegle, r, g, b) {
    if (this.n >= this.maks) return;
    const o = this.n++ * 4,
      [P, D, F] = this.felt,
      p = P.array,
      d = D.array,
      f = F.array,
      l = Math.hypot(dx, dy, dz) || 1;
    p[o] = x;
    p[o + 1] = y;
    p[o + 2] = z;
    p[o + 3] = vidde;
    d[o] = dx / l;
    d[o + 1] = dy / l;
    d[o + 2] = dz / l;
    d[o + 3] = kegle;
    f[o] = r;
    f[o + 1] = g;
    f[o + 2] = b;
  }
  tegn(r, c) {
    if (!this.n && !c.foerste) return;
    this.g.instanceCount = this.n;
    for (const f of this.felt) f.needsUpdate = true;
    this.u.tD.value = c.dybde;
    this.u.tA.value = c.aux;
    this.u.uNF.value.set(c.kam.near, c.kam.far);
    r.render(this.scene, c.kam);
  }
}
