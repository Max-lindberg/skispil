import {
  DataUtils,
  HalfFloatType,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import { LAMPEFELT_GLSL, LAMPEFELT_U } from '../natur/luftrum-lamper.js';
import { SKYGGE } from './skygge.js';

/**
 * Lyset på sne, der hænger i luften. Et korn sender det meste af lyset lige videre fremad: ser man ind mod solen, brænder sneen, og fra den anden side er den
 * blød og hvid. Derfor er solens styrke her den fulde (uE), og ikke den, der er tilbage på en flad bakke. Ved solnedgang er forskellen 16 gange.
 * Deles af snerøgen (spray-taage.js), kornene (spray-korn.js), fnuggene (spray.js) og fygesneen (natur/fygesne.js).
 */
export const SNELYS = {
  uSun: { value: new Vector3(0, 1, 0) },
  uE: { value: new Vector3(1, 1, 1) }, // solens lys på en flade, der vender lige mod den
  uHim: { value: new Vector3(0.6, 0.7, 0.85) }, // himlens lys, kastet tilbage fra sne, der også får sol
  uHimS: { value: new Vector3(0.6, 0.7, 0.85) }, // og fra sne i skygge: det er mere blåt
  uBund: { value: new Vector3(0.3, 0.3, 0.3) }, // lyset op fra sneen
  uSpids: { value: 1 }, // hvor meget af lyset der går lige fremad. Under skyer er der ingen sol at se ind i
  uLamp: { value: Array.from({ length: 4 }, () => new Vector4()) }, // de nærmeste lamper: sted og styrke
  uLampN: { value: 0 },
};

let proeve = null;
/**
 * Hvor lys er sne, der ligger i skygge? En stump sne lægges i et tomt billede på ét punkt med himlen omkring sig, og svaret læses. Så passer sneen i luften
 * med sneen under den i alt slags lys, og en klump i skygge bliver aldrig en mørk plet. Kaldes kun, når lyset skifter.
 */
function skyggesne(r, scene, ud) {
  if (!proeve) {
    const s = new Scene(),
      m = new Mesh(new PlaneGeometry(2, 2), new MeshStandardMaterial({ roughness: 0.6 })),
      k = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
    m.material.color.setRGB(0.9, 0.915, 0.935);
    m.rotation.x = -Math.PI / 2; // den vender op mod himlen, og kameraet ser ned på den
    k.position.y = 1;
    k.rotation.x = -Math.PI / 2;
    s.add(m);
    proeve = {
      s,
      k,
      t: new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }),
      b: new Uint16Array(4),
    };
  }
  const { s, k, t, b } = proeve,
    foer = r.getRenderTarget();
  s.environment = scene.environment;
  s.environmentIntensity = scene.environmentIntensity;
  r.setRenderTarget(t);
  r.render(s, k);
  r.readRenderTargetPixels(t, 0, 0, 1, 1, b);
  r.setRenderTarget(foer);
  ud.set(...[0, 1, 2].map((i) => DataUtils.fromHalfFloat(b[i])));
}

/** Sætter farverne efter lysstemningen (TIMES i world.js). r = renderer, scene = den, sneen ligger i. */
export function saetSnelys(T, sol, r, scene) {
  const { uSun, uE, uHim, uHimS, uBund, uSpids, uLampN } = SNELYS,
    kold = new Vector3(...(T.kold ?? [1, 1, 1]));
  uSun.value.copy(sol);
  uE.value.set(...T.sun).multiplyScalar(T.si);
  skyggesne(r, scene, uHim.value);
  // Sneen på jorden gør himlens lys blåt, og dobbelt så meget i skygge (uKold i snow.js). Himlen ved solnedgang er varm, så uden det samme her glødede sneen i luften som i sol, mens alt omkring den lå i blå skygge
  uHim.value.multiply(kold);
  uHimS.value.copy(uHim.value).multiply(kold);
  // Sneen i luften ser også den solbeskinnede bakke under sig
  uBund.value.copy(uE.value).multiplyScalar(0.27 * Math.max(0, Math.sin((T.el * Math.PI) / 180)));
  uSpids.value = T.snow ? 0.06 : 1;
  if (!T.night) uLampN.value = 0;
}

export const SNELYS_U = {
  ...SNELYS,
  uSkN: SKYGGE.uSkN,
  uSkF: SKYGGE.uSkF,
  uSkR: SKYGGE.uSkR,
  uSkMN: SKYGGE.uSkMN,
  uSkMF: SKYGGE.uSkMF,
  uSkMR: SKYGGE.uSkMR,
  uSkFast: SKYGGE.uSkFast,
  uSkFastO: SKYGGE.uSkFastO,
  ...LAMPEFELT_U,
};

/** Hvor rytteren er, så sneen kan holde sig væk fra det, man skal se. */
export const FRI_U = {
  uFri: { value: 0 },
  uRyt: { value: new Vector3() },
  uBred: { value: new Vector3(0.55, 1.15, 0) },
};
/**
 * Sneen tynder ud på vej fra rytteren (uFri væk) mod kameraet, men kun dér, hvor den er foran ham. Ellers er han væk, netop når landingen skal ses.
 * Det, der flyver ud til siden i et sving, bliver stående og forsvinder først helt tæt på linsen. a og b: her begynder og slutter udtyndingen, taet = så tæt på linsen må det komme ude til siden.
 * uBred = hvor bredt der ryddes: [indre og ydre radius, 1 = en kegle, der er smal ved linsen]. I en landing er den smal, for tungerne til siderne og bagud er netop det, man skal se.
 */
export const FRI = `uniform vec3 uBred; float fri(vec3 P, float a, float b, float taet){
  vec3 v = P - cameraPosition, r = normalize(uRyt - cameraPosition); float l = length(v), ved = length(cross(v, r));
  return mix(smoothstep(max(0.4, uFri * a), max(1.2, uFri * b), l), smoothstep(taet * 0.45, taet, l), smoothstep(uBred.x, uBred.y, ved / mix(1.0, clamp(l / uFri, 0.2, 1.0), uBred.z)));
}`;

/**
 * Er bakken under sneen i solen? Nede ved jorden rammer skyggekortene ikke altid rigtigt, når solen står lavt, og så glødede et kast i bjergets skygge, som var der sol på det.
 * Derfor får lav sne højst så meget sol som bakken under den (det bagte kort i skygge.js), og det slipper, når den er to meter oppe. Uden for kortet er det skyggekortene alene, der bestemmer. h = højden over bakken. Ét opslag pr. hjørne.
 */
export const JORDSOL = `uniform sampler2D uSkFast; uniform highp vec4 uSkFastO;
float jordSol(vec3 P, float h){ vec2 u = (P.xz - uSkFastO.xy) * uSkFastO.zw; return u.x > 0.0 && u.y > 0.0 && u.x < 1.0 && u.y < 1.0 ? mix(textureLod(uSkFast, u, 0.0).r, 1.0, smoothstep(0.7, 2.2, h)) : 1.0; }`;

export const SNELYS_GLSL = `
uniform vec3 uSun, uE, uHim, uHimS, uBund; uniform float uSpids; uniform vec4 uLamp[4]; uniform int uLampN;
uniform highp sampler2D uSkN, uSkF, uSkR; uniform highp mat4 uSkMN, uSkMF, uSkMR;
// Når solen frem til dette sted i luften? x = forbi hop og træer, y = og forbi rytteren. Ét opslag pr. kort: der spørges i hjørnerne, og imellem dem bliver kanten blød af sig selv
vec2 solTil(vec3 P){
  float l = 1.0, h = 1.0; vec3 q = (uSkMN * vec4(P, 1.0)).xyz; vec2 k = abs(q.xy - 0.5);
  if (max(k.x, k.y) < 0.49) l = step(min(q.z, 0.9999), textureLod(uSkN, q.xy, 0.0).r);
  else { q = (uSkMF * vec4(P, 1.0)).xyz; k = abs(q.xy - 0.5); if (max(k.x, k.y) < 0.495) l = step(min(q.z, 0.9999), textureLod(uSkF, q.xy, 0.0).r); }
  q = (uSkMR * vec4(P, 1.0)).xyz; k = abs(q.xy - 0.5); if (max(k.x, k.y) < 0.5 && q.z > 0.0) h = step(min(q.z, 0.9999), textureLod(uSkR, q.xy, 0.0).r);
  return vec2(l, l * h);
}
float solEn(vec3 P){ return solTil(P).y; }
// himlens lys på sneen her. sol = hvor meget sol den får (solTil)
vec3 himlen(float sol){ return mix(uHimS, uHim, sol); }
float hg(float c, float g){ float a = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (a * sqrt(a)); }
// hvor stor en del af lyset der spredes mod øjet, når det går næsten lige igennem. c = 1: man ser lige ind i lampen
float fremad(float c){ return 0.05 * hg(c, 0.78) + 0.03 * hg(c, 0.35); }
uniform vec3 uLaF;${LAMPEFELT_GLSL}
// Lysmasterne om natten: det samme lys, som sneen på jorden får (natur/luftrum-lamper.js), så sne i luften ikke lyser op, hvor der er mørkt. d = retningen fra øjet. Giver lyset i alt (x: jævnt, y: fremad)
vec2 lampelys(vec3 P, vec3 d){ vec3 v = lampefelt(P); float l = length(v); return l < 1e-5 ? vec2(0.0) : l / (1.0 + 0.35 * l) * uLaF.x * vec2(1.0, fremad(dot(d, v / l))); }`; // hvor flere lamper mødes på en landing, må føget ikke blive hvidere end sneen
