import {
  DepthTexture,
  DoubleSide,
  MeshDepthMaterial,
  NearestFilter,
  OrthographicCamera,
  RedFormat,
  Scene,
  UnsignedShortType,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import { SKYGGE, SKYGGE_GLSL } from './skygge.js';

/**
 * Solens skygger fra de andre spillere. De har hver sit lille felt i ét kort, og skyggen bliver ganget ned på det færdige billede af scenen (post.js).
 * Sneen, rails og ens egen rytter ved derfor ikke, at der er andre: lå opslaget i deres shadere, kostede det 2 ms pr. billede i 2560 x 1440, også når man var alene.
 * Kun de andres eget tøj slår selv op i kortet, for dér skal skyggen følge folderne (anden.js).
 */
const PLADSER = 8, // 4 x 2 felter
  SIDE = 4.2, // meter på hver led
  DYB = 6; // og ind ad solens retning

export const ANDSKYGGE = {
  uSkO: { value: null }, // kortet
  uSkA: { value: Array.from({ length: PLADSER }, () => new Vector4(1e9, 0, 0, 0)) }, // midten set fra solen, i meter. w = hvor synlig han er
  uSkAn: { value: 0 }, // så mange felter skal ses igennem
  uSkHim: { value: new Vector3() },
  uSkSol: { value: new Vector3() },
};
/**
 * Hvad der er tilbage i skyggen. Først himlens farve mod solens (grøn = 1), så hvor mange gange stærkere end himlen solen er. Om dagen er alt det direkte lys solens (ALT).
 * Om natten kommer en del fra lamperne, og månens del svinger fra 17 % lige under en mast til det hele på toppen. Himlen og månen er lige stærke overalt,
 * så månens del kan regnes ud fra himlens del i punktet. Forholdet er målt 12 steder i begge parker og er det samme.
 * Målt på sneen i det rå billede, med og uden ens egen skygge. Ændres lyset i world.js, skal tallene måles igen (tests/andrefalsk.mjs holder øje).
 */
const ALT = [1e4, 1e4, 1e4];
const LYS = {
  formiddag: [0.872, 1, 1.381, ...ALT],
  middag: [0.644, 1, 1.86, ...ALT],
  solnedgang: [0.694, 1, 3.34, ...ALT],
  overskyet: [0.914, 1, 1.071, ...ALT],
  nat: [1, 1, 1, 1.2, 1.59, 2.21], // regnet om fra 3,5 4 4,9, da månen blev svagere og blåere
};
export const ANDSKYGGE_GLSL = `
uniform highp sampler2D uSkO; uniform highp vec4 uSkA[${PLADSER}]; uniform int uSkAn;
float skAndre(vec3 P, vec3 N, float lys){
  vec3 A = P + N * 0.011, L = vec3(dot(A, uSolR), dot(A, uSolU), dot(A, uSolD)); const vec2 felt = vec2(0.25, 0.5);
  for (int i = 0; i < uSkAn; i++) {
    vec3 d = L - uSkA[i].xyz; if (max(abs(d.x), abs(d.y)) > ${(SIDE * 0.44).toFixed(3)} || d.z > ${(DYB / 2).toFixed(1)}) continue;
    float s = skKort(uSkO, vec3((d.xy / ${SIDE.toFixed(1)} + 0.5 + vec2(i & 3, i >> 2)) * felt, 0.5 - d.z / ${DYB.toFixed(1)}), felt / ${SIDE.toFixed(1)}, ${DYB.toFixed(1)}, skHael(N), skDrej(), clamp(-d.z * 0.02, 0.03, 0.3), 0.012, 0.5, 0.014);
    lys = min(lys, 1.0 - uSkA[i].w * (1.0 - s));
  }
  return lys;
}
`;

/** Skyggen ganges på billedet, men kun på den del af lyset, der kommer fra solen (gAux.r fra luft() i himmel.js er resten). */
export const ANDSKYGGE_PAA = `uniform sampler2D tD, tA; uniform mat4 uInv; uniform vec3 uKam, uSkHim, uSkSol;
${SKYGGE_GLSL}${ANDSKYGGE_GLSL}
void main(){
  ivec2 i = ivec2(gl_FragCoord.xy); float z = texelFetch(tD, i, 0).r; vec4 a = texelFetch(tA, i, 0), w = uInv * vec4(vec3(uv, z) * 2.0 - 1.0, 1.0);
  vec3 P = w.xyz / w.w, N = normalize(cross(dFdx(P), dFdy(P))); int nr = int(a.g * 255.0 + 0.5);
  if (z >= 1.0 || a.r > 0.99 || (nr > 0 && nr <= ${PLADSER})) discard; // himlen, det, solen ikke rammer, og de andre selv
  float s = skAndre(P + uKam, dot(N, P) > 0.0 ? -N : N, 1.0); if (s > 0.995) discard;
  vec3 h = a.r / (1.0 - a.r) * uSkHim; ud = vec4((h + 1.0 - min(h * uSkSol, 1.0) * (1.0 - s)) / (h + 1.0), 1.0);
}`;

export class AndenSkygge {
  /** felt = punkter på hver led i et felt */
  constructor(renderer, felt = 512) {
    const d = new DepthTexture(felt * 4, felt * 2, UnsignedShortType);
    d.minFilter = d.magFilter = NearestFilter;
    this.r = renderer;
    this.felt = felt;
    this.kort = new WebGLRenderTarget(felt * 4, felt * 2, {
      format: RedFormat,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
      generateMipmaps: false,
      depthTexture: d,
    });
    this.kort.scissorTest = true;
    this.cam = new OrthographicCamera(-SIDE / 2, SIDE / 2, SIDE / 2, -SIDE / 2, 0, DYB);
    this.mat = new MeshDepthMaterial({ side: DoubleSide });
    this.mat.colorWrite = false;
    this.scene = new Scene();
    this.scene.matrixWorldAutoUpdate = false;
    this.scene.overrideMaterial = this.mat;
    ANDSKYGGE.uSkO.value = d;
  }
  /** L = [{plads, midte, rod, vis}], tid = lysstemningen */
  tegn(L, tid) {
    const { uSkA, uSkAn, uSkHim, uSkSol } = ANDSKYGGE,
      lys = LYS[tid] ?? LYS.formiddag,
      [R, U, D] = [SKYGGE.uSolR.value, SKYGGE.uSolU.value, SKYGGE.uSolD.value],
      { r, cam, felt, kort } = this,
      foer = r.getRenderTarget(),
      hel = (x) => (Math.round((x * felt) / SIDE) * SIDE) / felt; // i hele billedpunkter, så kanterne ikke kravler
    uSkAn.value = 0;
    uSkHim.value.fromArray(lys);
    uSkSol.value.fromArray(lys, 3);
    for (const q of uSkA.value) q.set(1e9, 0, 0, 0);
    for (const { plads, midte, rod, vis } of L) {
      const q = uSkA.value[plads].set(hel(midte.dot(R)), hel(midte.dot(U)), midte.dot(D), vis);
      uSkAn.value = Math.max(uSkAn.value, plads + 1);
      _c.copy(R).multiplyScalar(q.x).addScaledVector(U, q.y).addScaledVector(D, q.z);
      cam.position.copy(_c).addScaledVector(D, DYB / 2);
      cam.up.copy(U);
      cam.lookAt(_c);
      cam.updateMatrixWorld();
      kort.viewport.set((plads & 3) * felt, (plads >> 2) * felt, felt, felt);
      kort.scissor.copy(kort.viewport);
      this.scene.children = [rod]; // han bliver i sin egen scene, og her tegnes kun ham
      r.setRenderTarget(kort);
      r.render(this.scene, cam);
    }
    r.setRenderTarget(foer);
  }
  /** Oversætter shaderen til hans skygge. Løftet holder, når den er klar. */
  klar(rod) {
    const r = this.r,
      foer = r.getRenderTarget(),
      M = rod.children.map((o) => o.material);
    for (const o of rod.children) o.material = this.mat;
    r.setRenderTarget(this.kort);
    const l = r.compileAsync(rod, this.cam, this.scene);
    r.setRenderTarget(foer);
    rod.children.forEach((o, i) => (o.material = M[i]));
    return l;
  }
  /** Tegner hans skygge i et enkelt punkt, så grafikkortet har gjort alt klar til den, før han kommer til syne. */
  varm(rod) {
    const { r, kort } = this,
      foer = r.getRenderTarget();
    kort.viewport.set(0, 0, 1, 1);
    kort.scissor.copy(kort.viewport);
    this.scene.children = [rod];
    rod.visible = true;
    for (const o of rod.children) o.frustumCulled = false;
    r.setRenderTarget(kort);
    r.render(this.scene, this.cam);
    r.setRenderTarget(foer);
    rod.visible = false;
    for (const o of rod.children) o.frustumCulled = true;
  }
}
const _c = new Vector3();
