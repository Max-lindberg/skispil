import {
  BufferAttribute,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { SKYGGE } from '../../render/skygge.js';

/**
 * Sne i luften, damp og røg: skyen fra snekanonerne, røgen fra skorstenene, sneen bag pistemaskinen og et pust, når de andre svinger og lander.
 * En sky er en flok bløde totter. Grafikkortet regner selv ud, hvor hver tot er, ud fra hvornår den blev født, så de faste kilder koster ikke processoren noget.
 * De tegnes oven på den færdige scene og læser dens dybde, så de toner ud, hvor de rører sneen.
 */
export const TOT = { stoev: 0, kanon: 1, roeg: 2, maskine: 3 };

export class Puffer {
  /** faste = pladser til kilder, der kører i ring, loes = til dem, der fødes undervejs. */
  constructor(stoej, faste = 420, loes = 300) {
    this.faste = faste;
    this.n = faste + loes;
    this.i = faste;
    this.antal = 0;
    this.sidst = -1e9; // hvornår den sidste løse tot er væk
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.felt = ['iA', 'iB', 'iC'].map((k) => {
      const a = new InstancedBufferAttribute(new Float32Array(this.n * 4), 4).setUsage(DynamicDrawUsage);
      g.setAttribute(k, a);
      return a;
    });
    g.instanceCount = this.n;
    this.u = {
      uT: { value: 0 },
      uVind: { value: new Vector3() },
      uSun: { value: new Vector3(0, 1, 0) },
      uC: { value: new Vector3() }, // solens lys på en hvid tot, himlens og lampernes
      uA: { value: new Vector3() },
      uLa: { value: new Vector3() },
      uN: { value: stoej },
      tD: { value: null },
      uNF: { value: new Vector2(0.1, 1000) },
      uKan: { value: 1 }, // kører kanonerne?
      uSkF: SKYGGE.uSkF,
      uSkMF: SKYGGE.uSkMF,
    };
    const m = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false, // dybden læses i stedet
      uniforms: this.u,
      vertexShader: `
        attribute vec4 iA, iB, iC; // sted + født, fart + levetid (minus = kører i ring), størrelse før og efter + tæthed + slags og tilfældighed
        uniform float uT, uKan; uniform vec3 uVind, uSun, uC, uA, uLa; uniform highp sampler2D uSkF; uniform highp mat4 uSkMF;
        varying vec2 q; varying float al, vz, vh, sd, kk; varying vec3 vC, vS; flat varying vec2 vR;
        void main(){
          float liv = abs(iB.w), age = iB.w < 0.0 ? mod(uT - iA.w, liv) : uT - iA.w, k = age / max(liv, 1e-3), sl = floor(iC.w); sd = fract(iC.w); q = position.xy; kk = k;
          float paa = sl == 1.0 ? uKan : 1.0;
          if (liv < 0.01 || k < 0.0 || k >= 1.0 || paa < 0.01) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
          // hver tur i ringen er en ny tot med sin egen retning
          float tur = iB.w < 0.0 ? floor((uT - iA.w) / liv) : 0.0; sd = fract(sd + tur * 0.618); vec3 sv = fract(sd * vec3(17.3, 31.7, 57.1)) - 0.5;
          // luften bremser farten, og så tager vinden over
          float br = sl == 0.0 ? 2.6 : sl == 1.0 ? 0.75 : sl == 2.0 ? 1.4 : 1.8, g = (1.0 - exp(-br * age)) / br;
          vec3 v = iB.xyz * (1.0 + 0.22 * sv.y) + sv * length(iB.xyz) * (sl == 1.0 ? 0.13 : 0.35), p = iA.xyz + v * g + uVind * (age - g) * (sl == 0.0 ? 0.5 : 0.85);
          p.y += sl == 0.0 ? -1.3 * age * age : sl == 1.0 ? -0.30 * age * age : sl == 2.0 ? 0.55 * age : -0.12 * age * age;
          p += vec3(sin(age * 1.3 + sd * 40.0), 0.6 * sin(age * 1.7 + sd * 90.0), cos(age * 1.1 + sd * 70.0)) * 0.09 * age; // hvirvler
          float s = mix(iC.x, iC.y, sl == 1.0 ? pow(k, 0.72) : sqrt(k)); vec4 c = viewMatrix * vec4(p, 1.0); vz = -c.z; vh = s;
          al = iC.z * smoothstep(0.0, sl == 1.0 ? 0.015 : 0.09, k) * pow(1.0 - k, 1.35) * paa * smoothstep(0.4, 1.0, vz / max(s, 0.5)); // helt inde i en tot ser man igennem den
          // ved mundingen farer den så hurtigt, at totterne trækkes ud til én stråle
          vec3 fv = mat3(viewMatrix) * (v * exp(-br * age) + uVind * 0.4); float l = length(fv.xy); vec2 r2 = l > 0.01 ? fv.xy / l : vec2(0.0, 1.0); float st = sl == 2.0 ? 1.0 : 1.0 + min(l * (sl == 1.0 ? 0.19 : 0.05) / s, 5.0);
          c.xy += r2 * position.y * s * st + vec2(r2.y, -r2.x) * position.x * s; vR = r2; gl_Position = projectionMatrix * c;
          vec3 sk = (uSkMF * vec4(p + uSun * 0.6, 1.0)).xyz; vec2 ud = abs(sk.xy - 0.5); float sol = max(ud.x, ud.y) < 0.495 ? step(min(sk.z, 0.9999), textureLod(uSkF, sk.xy, 0.0).r) : 1.0;
          float mod = max(dot(normalize(p - cameraPosition), uSun), 0.0);
          vS = uC * sol * (0.55 + 0.5 * mod * mod + 1.3 * pow(mod, 9.0)); vC = uA; // modlys: skyen gløder, når solen står bag den
          // lampen på maskinen lyser det nærmeste op om natten
          vC += uLa * (sl == 1.0 ? 1.5 * exp(-age * 1.15) + 0.10 * exp(-age * 0.35) : sl == 3.0 ? 0.9 * exp(-age * 1.0) : 0.0);
          if (sl == 2.0) { vC *= 0.72; vS *= 0.6; }
        }`,
      fragmentShader: `
        varying vec2 q; varying float al, vz, vh, sd, kk; varying vec3 vC, vS; flat varying vec2 vR; uniform sampler2D uN; uniform highp sampler2D tD; uniform vec2 uNF;
        void main(){
          float r = dot(q, q); if (r > 1.0) discard;
          float d = sd * 6.2832 + kk * 0.9; mat2 R = mat2(cos(d), sin(d), -sin(d), cos(d)); vec2 w = R * q;
          // lapper i to størrelser spiser sig ind fra kanten, så totten får knolde i stedet for at være en rund plet
          float n = texture2D(uN, w * 0.13 + sd * 7.3).b * 0.6 + texture2D(uN, w * 0.34 + sd * 3.1 + kk * 0.06).b * 0.4, h = 1.0 - r, a = smoothstep(0.0, 0.62, h * 0.95 + (n - 0.55) * 1.35 * (1.0 - 0.45 * h)) * h;
          float z = texelFetch(tD, ivec2(gl_FragCoord.xy), 0).r; z = uNF.x * uNF.y / (uNF.y - z * (uNF.y - uNF.x)); float t = vh * sqrt(h), f = clamp((z - vz + t) / (2.0 * t + 1e-3), 0.0, 1.0);
          a *= al * f * f * (3.0 - 2.0 * f); if (a < 0.002) discard;
          float op = smoothstep(-1.0, 0.8, q.y * vR.y - q.x * vR.x + (n - 0.55) * 1.6); // opad i billedet, også når totten ligger ned
          gl_FragColor = vec4(vC * (0.62 + 0.48 * op) + vS * (0.5 + 0.6 * op) * (0.75 + 0.5 * n), min(a, 1.0));
        }`,
    });
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.scene = new Scene();
    this.scene.add(this.mesh);
  }
  #saet(i, A, B, C) {
    this.felt[0].array.set(A, i * 4);
    this.felt[1].array.set(B, i * 4);
    this.felt[2].array.set(C, i * 4);
  }
  ryd() {
    for (const f of this.felt) {
      f.array.fill(0);
      f.clearUpdateRanges();
      f.needsUpdate = true;
    }
    this.antal = 0;
  }
  /** En kilde, der står fast og kører altid: n totter i ring. */
  kilde(slags, [x, y, z], [vx, vy, vz], liv, s0, s1, taet, n) {
    for (let k = 0; k < n && this.antal < this.faste; k++)
      this.#saet(this.antal++, [x, y, z, (k / n) * liv], [vx, vy, vz, -liv], [s0, s1, taet, slags + ((k * 0.618034) % 1) * 0.998]); // prettier-ignore
    for (const f of this.felt) f.needsUpdate = true;
  }
  /** En enkelt tot, født nu. */
  ny(slags, t, x, y, z, vx, vy, vz, liv, s0, s1, taet, tal) {
    const i = this.i,
      [A, B, C] = this.felt;
    this.i = i + 1 < this.n ? i + 1 : this.faste;
    const o = i * 4,
      a = A.array,
      b = B.array,
      c = C.array;
    a[o] = x;
    a[o + 1] = y;
    a[o + 2] = z;
    a[o + 3] = t;
    b[o] = vx;
    b[o + 1] = vy;
    b[o + 2] = vz;
    b[o + 3] = liv;
    c[o] = s0;
    c[o + 1] = s1;
    c[o + 2] = taet;
    c[o + 3] = slags + tal * 0.998;
    for (const f of this.felt) {
      f.addUpdateRange(o, 4);
      f.needsUpdate = true;
    }
    this.sidst = Math.max(this.sidst, t + liv);
  }
  tegn(r, c, t) {
    const u = this.u;
    if (!this.antal && t > this.sidst && !c.foerste) return;
    u.uT.value = t;
    u.uVind.value.fromArray(c.vind);
    u.tD.value = c.dybde;
    u.uNF.value.set(c.kam.near, c.kam.far);
    r.render(this.scene, c.kam);
    for (const f of this.felt) f.clearUpdateRanges();
  }
}
