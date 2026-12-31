import { CanvasTexture, LinearFilter, NoColorSpace } from 'three';
import { krabbe } from './logo.js';

/**
 * Teksten i Urban film. Den tegnes på et lærred og lægges oven i det færdige billede (post.js), så den også er med i videoen.
 * Hver tekst har sit eget lærred og tegnes på forhånd (klar), for det tager op til 0,3 s. Den tegnes kun om, når skærmens størrelse skifter.
 */
export class Tekst {
  constructor(renderer) {
    this.r = renderer;
    this.L = new Map();
    this.t = null; // den, der vises nu
    this.k = 0; // så tydelig er den, 0-1
  }
  /** hvad = 'firma', 'titel' eller 'slut'. s = sekunder inde i klippet, l = klippets længde. fin = video, hvor hvert punkt skal med. */
  vis(hvad, s, l, fin = false) {
    this.k = hvad ? Math.min(1, Math.max(0, (s - 0.25) / 0.12)) * Math.min(1, Math.max(0, (l - 0.12 - s) / 0.1)) : 0;
    this.s = s;
    if (this.k) this.t = this.#laerred(hvad, fin);
  }
  klar(navne) {
    for (const n of navne) this.r.initTexture(this.#laerred(n, false));
  }
  ryd() {
    for (const { t } of this.L.values()) t.dispose();
    this.L.clear();
    this.t = null;
    this.k = 0;
  }
  #laerred(hvad, fin) {
    const gl = this.r.getContext(),
      f = fin ? 1 : Math.min(1, 1440 / gl.drawingBufferHeight), // på skærmen er 1440 linjer skarpt nok
      w = Math.round(gl.drawingBufferWidth * f),
      h = Math.round(gl.drawingBufferHeight * f),
      navn = hvad + (fin ? ' fin' : ''),
      foer = this.L.get(navn);
    if (foer?.c.width === w && foer.c.height === h) return foer.t;
    foer?.t.dispose();
    const c = document.createElement('canvas'),
      g = c.getContext('2d');
    c.width = w;
    c.height = h;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    this[hvad](g, w, h, Math.min(h, w * (w < h ? 0.95 : 0.62)) / 1080); // i en lodret video fylder den bredden
    // farverne er allerede, som de skal stå på skærmen, så grafikkortet må ikke regne dem om
    const t = Object.assign(new CanvasTexture(c), {
      colorSpace: NoColorSpace,
      premultiplyAlpha: true,
      minFilter: LinearFilter,
      generateMipmaps: false,
    });
    this.L.set(navn, { c, t });
    return t;
  }
  /** Ord med luft mellem bogstaverne. */
  #spredt(g, t, x, y, luft) {
    const b = [...t].map((c) => g.measureText(c).width),
      l = b.reduce((a, q) => a + q, 0) + luft * (t.length - 1);
    let u = x - l / 2;
    [...t].forEach((c, i) => {
      g.fillText(c, u + b[i] / 2, y);
      u += b[i] + luft;
    });
    return l;
  }
  firma(g, w, h, k) {
    g.fillStyle = '#f4f1ea';
    g.font = `600 ${34 * k}px "Archivo Variable", sans-serif`;
    this.#spredt(g, 'CRAB PARK FILMS', w / 2, h * 0.84 - 14 * k, 15 * k);
    g.fillStyle = 'rgba(244,241,234,.72)';
    g.font = `500 ${21 * k}px "Archivo Variable", sans-serif`;
    this.#spredt(g, 'PRESENTS', w / 2, h * 0.84 + 34 * k, 10 * k);
  }
  /** Titlen med tre mærker af en klo revet gennem bogstaverne. */
  titel(g, w, h, k) {
    this.#titel(g, w / 2, h * 0.5, 250 * k, w * 0.9);
  }
  #titel(g, x, y, s, maks) {
    const [A, B] = TITEL.split(' ');
    g.save();
    g.translate(x, y);
    g.transform(1, -0.035, -0.09, 1, 0, 0);
    g.fillStyle = '#f4f1ea';
    g.font = `900 ${s}px "Archivo Black", "Arial Black", sans-serif`;
    g.fillText(A, 0, -s * 0.44, maks);
    g.fillStyle = '#ff5a1f';
    g.fillText(B, 0, s * 0.44, maks);
    // kloen: tre buede snit, tykkest på midten
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 3; i++) {
      const u = (i - 1) * s * 0.34 + s * 0.42,
        t = s * (0.034 - Math.abs(i - 1) * 0.008);
      g.beginPath();
      g.moveTo(u + s * 0.62, -s * (1.0 - i * 0.06));
      g.quadraticCurveTo(u + s * 0.1 - t, -s * 0.06, u - s * 0.66, s * (0.98 - (2 - i) * 0.07));
      g.quadraticCurveTo(u + s * 0.1 + t * 2.4, s * 0.02, u + s * 0.62, -s * (1.0 - i * 0.06));
      g.fill();
    }
    g.restore();
  }
  slut(g, w, h, k) {
    krabbe(g, w / 2, h * 0.5 - 190 * k, 250 * k, { krop: '#ff5a1f', bag: '#000', oeje: '#f4f1ea' });
    this.#titel(g, w / 2, h * 0.5 + 75 * k, 108 * k, w * 0.9);
    g.fillStyle = 'rgba(244,241,234,.8)';
    g.font = `500 ${23 * k}px "Archivo Variable", sans-serif`;
    this.#spredt(g, 'A CRAB PARK FILM', w / 2, h * 0.5 + 250 * k, 7 * k);
    g.fillStyle = 'rgba(244,241,234,.5)';
    g.font = `500 ${19 * k}px "Archivo Variable", sans-serif`;
    this.#spredt(
      g,
      new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).toUpperCase(),
      w / 2,
      h * 0.5 + 292 * k,
      4 * k,
    );
  }
}
/** Filmens navn: sporene i sneen efter en krabbe. */
const TITEL = 'CLAW MARKS';

/** Oven på det færdige billede: først det mørke, så teksten med lidt farve, der løber, som på et gammelt bånd. */
export const TEKST = `uniform sampler2D tT; uniform float uK, uM, uT; uniform vec2 uRes;
float hs(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){
  vec2 p = uv; float ln = floor(p.y * 300.0), f = floor(uT * 24.0); p.x += (hs(vec2(ln, f)) - 0.5) * 0.0012 + 0.05 * (1.0 - uK) * (hs(vec2(floor(p.y * 26.0), f)) - 0.5);
  vec2 d = vec2(1.6 / 1080.0 * uRes.y / uRes.x, 0.0); vec4 a = texture(tT, p + d), b = texture(tT, p), c = texture(tT, p - d); vec3 A = vec3(a.a, b.a, c.a) * uK, C = vec3(a.r, b.g, c.b) * uK; float s = texture(tT, p + vec2(0.0, 0.004)).a * uK * 0.45;
  C *= 0.93 + 0.07 * hs(gl_FragCoord.xy + f); float k = max(max(max(A.r, max(A.g, A.b)), s), uM); ud = vec4(C, k);
}`;
