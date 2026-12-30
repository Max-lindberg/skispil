import { Matrix4, Quaternion, Vector2, Vector3 } from 'three';

/**
 * Hvor var hvert punkt på rytteren i forrige billede? Udjævningen over tid (post.js) skal vide det for at lægge billederne oven i hinanden.
 *
 * Kroppen er delt i kapsler, og hver følger sin egen del: arme, ski og stave drejer hver sin vej i et trick. Regnes han som ét stift stykke, rammer udjævningen
 * hænderne 10-20 billedpunkter forkert i et afsæt. Så smides de gamle billeder væk, og hele hans omrids bliver til en trappe.
 * Stoffet blafrer for sig selv og flytter sig op til 8 punkter mere end kroppen under det. Det husker sine egne punkter (fin.js) og skriver flytningen i hjælpebilledet.
 */
export const DELE = 32;

/** Det, stoffet skal bruge for selv at skrive, hvor langt det har flyttet sig på skærmen: fra verden til forrige billede, prøvepunktets rystelse og billedets størrelse. Sættes i post.js. */
export const BEV = {
  uBevP: { value: new Matrix4() },
  uBevJ: { value: new Vector2() },
  uBevSz: { value: new Vector2(1, 1) },
};
/** Så mange billedpunkter kan flytningen højst være. Den gemmes som en kvadratrod i to gange 8 bit, så de små er de mest nøjagtige. */
const LANGT = '32.0';
export const BEV_SKRIV = `
  #ifdef BEV_STOF
  { vec2 m = gl_FragCoord.xy - uBevJ - (vFoer.xy / vFoer.w * 0.5 + 0.5) * uBevSz; m = sign(m) * sqrt(min(abs(m) / ${LANGT}, 1.0)); gAux = vec4(gAux.r, 0.55 + 0.4 * gAux.a, m * 0.5 + 0.5); }
  #endif`;
export const BEV_LAES = `
bool erStof(vec4 a){ return a.g > 0.5 && a.g < 0.97; }
vec2 stofBev(vec4 a){ vec2 m = a.ba * 2.0 - 1.0; return sign(m) * m * m * ${LANGT}; }
`;

/**
 * Kapslerne ligger i forhold til kameraet, så tallene holder langt nede ad bakken. a = begyndelsen og radius, b = vejen til den anden ende og 1 / længden², c = delens midte,
 * q = drejningen tilbage til forrige billede, v = flytningen siden da, og hvor langt væk delen må bestemme.
 * Den nærmeste del bestemmer, og mellem to dele glider det over, som tøjet gør.
 */
export const KROP_GLSL = `
#define DELE ${DELE}
uniform vec4 uDa[DELE], uDb[DELE], uDc[DELE], uDq[DELE], uDv[DELE]; uniform int uDn;
vec3 foerPaaRytter(vec3 w){
  vec3 s = vec3(0.0); float W = 1e-6;
  for (int i = 0; i < uDn; i++) {
    vec3 p = w - uDa[i].xyz, q = uDq[i].xyz, r = w - uDc[i].xyz; float d = max(length(p - uDb[i].xyz * clamp(dot(p, uDb[i].xyz) * uDb[i].w, 0.0, 1.0)) - uDa[i].w, 0.004);
    if (d > uDv[i].w) continue;
    float k = 1.0 / (d * d * d * d); s += k * (2.0 * cross(q, cross(q, r) + uDq[i].w * r) - uDv[i].xyz); W += k;
  }
  return w + s / W;
}
`;

const _a = new Vector3(),
  _b = new Vector3(),
  _q = new Quaternion(),
  _p = new Quaternion();

export class Krop {
  constructor() {
    this.foer = null; // delenes sted og drejning i forrige billede
    this.nu = null;
    this.uniforms = { uDn: { value: 0 } };
    for (const k of ['uDa', 'uDb', 'uDc', 'uDq', 'uDv']) this.uniforms[k] = { value: new Float32Array(DELE * 4) };
  }
  /**
   * S = [x, y, z, qx, qy, qz, qw] pr. del. stave = det samme for de to stave, eller null. kam = kameraets sted.
   * former = [del, a, b, radius, hvor langt væk den må bestemme]: kapslerne i delenes egne retninger. Del -1 og -2 er stavene.
   */
  nyt(S, stave, former, kam) {
    const n = Math.floor(S.length / 7),
      N = (n + 2) * 7;
    if (this.nu?.length !== N) {
      this.nu = new Float64Array(N);
      this.foer = null;
    }
    const nu = this.nu;
    nu.set(S.length === n * 7 ? S : S.subarray(0, n * 7));
    if (stave) nu.set(stave, n * 7);
    // er han flyttet uden at bevæge sig derhen, eller er det første gang, har intet flyttet sig
    const f = this.foer,
      hop = !f || Math.hypot(nu[0] - f[0], nu[1] - f[1], nu[2] - f[2]) > 4,
      U = this.uniforms,
      [A, B, C, Q, F] = [U.uDa.value, U.uDb.value, U.uDc.value, U.uDq.value, U.uDv.value],
      antal = Math.min(DELE, former.length);
    U.uDn.value = antal;
    for (let i = 0; i < antal; i++) {
      const [del, a, b, r, naar = 1e3] = former[i],
        e = (del < 0 ? n - 1 - del : del) * 7,
        k = i * 4;
      _q.set(nu[e + 3], nu[e + 4], nu[e + 5], nu[e + 6]);
      _a.copy(a).applyQuaternion(_q);
      _b.copy(b).applyQuaternion(_q).sub(_a);
      C[k] = nu[e] - kam.x;
      C[k + 1] = nu[e + 1] - kam.y;
      C[k + 2] = nu[e + 2] - kam.z;
      A[k] = C[k] + _a.x;
      A[k + 1] = C[k + 1] + _a.y;
      A[k + 2] = C[k + 2] + _a.z;
      A[k + 3] = r;
      _b.toArray(B, k);
      B[k + 3] = 1 / Math.max(_b.lengthSq(), 1e-9);
      F[k + 3] = naar;
      const ny = hop || !(f[e + 3] || f[e + 4] || f[e + 5] || f[e + 6]); // staven var der ikke sidst
      if (ny) _q.identity();
      else _q.conjugate().premultiply(_p.set(f[e + 3], f[e + 4], f[e + 5], f[e + 6]));
      _q.toArray(Q, k);
      for (let j = 0; j < 3; j++) F[k + j] = ny ? 0 : nu[e + j] - f[e + j];
    }
    if (!stave) nu.fill(0, n * 7);
    this.nu = f ?? new Float64Array(N);
    this.foer = nu;
  }
}
