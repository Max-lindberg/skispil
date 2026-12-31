/**
 * Et rigtigt fiskeøje. Et almindeligt kamera kan højst se ca. 120 grader, før kanterne bliver trukket i stykker. Et fiskeøje bukker billedet i stedet:
 * afstanden fra midten følger vinklen, r = F · sin(k·v) / k, så 170 grader kan være på et billede, midten buler ud, og alt langs kanten krummer.
 *
 * Grafikkortet kan kun tegne lige linjer. Derfor tegnes scenen to gange (post.js): ét skarpt billede af midten, hvor rytteren er, og ét meget bredt af resten.
 * Her regnes ud, hvor meget hvert af dem skal dække, og hvor et punkt i verden ender på skærmen. Længder er i halve billedhøjder.
 */
const RAD = Math.PI / 180;

/**
 * hjoerne = grader fra midten og ud i billedets hjørne. k = 0,5 er et almindeligt fiskeøje, og tættere på 0 buler det mindre. graense = så mange grader ude bliver glasset sort.
 * midt = hvor mange grader det skarpe billede dækker til hver side. staa = så mange grader mindre i hjørnet af et helt højt og smalt billede. Ellers bliver halvdelen af en lodret video sort.
 */
export const LINSER = {
  // På ski lige bagved: midten buler, og hjørnerne går lige i sort
  fiske: { hjoerne: 88, k: 0.5, graense: 79, midt: 44, sort: [0.9, 1.0], rand: 0.5 },
  // Den lille videokamera-linse fra gadefilm: rundt billede med sort kant hele vejen rundt om hjørnerne
  doed: { hjoerne: 101, k: 0.5, graense: 80, midt: 45, sort: [0.94, 1.0], rand: 1, staa: 9 },
};

/** Linsen regnet ud til et billede med den form (asp = bredde / højde). styrke 0-1 går fra en almindelig vidvinkel til det fulde fiskeøje. */
export function linse(navn, asp, styrke = 1) {
  const L = LINSER[navn],
    hj = Math.hypot(1, asp),
    k = L.k,
    vh = (52 + (L.hjoerne - (L.staa ?? 0) * Math.max(0, Math.min(1, (1 - asp) / 0.44)) - 52) * styrke) * RAD,
    gr = Math.min(L.graense, vh / RAD + 4) * RAD,
    F = (hj * k) / Math.sin(k * vh),
    R = (F * Math.sin(k * gr)) / k, // glassets kant
    vinkel = (r) => (r * k < F ? Math.asin((r * k) / F) / k : 9);
  // hvor bredt skal det brede billede være? Det afgøres af punkterne langs rammen
  let X = 0,
    Y = 0;
  for (let i = 0; i <= 60; i++)
    for (const [x, y] of [
      [asp, i / 60],
      [(asp * i) / 60, 1],
    ]) {
      const r = Math.hypot(x, y),
        q = Math.min(1, R / r), // uden for glasset er der sort, så dér er det kanten af glasset, der tæller
        t = Math.tan(Math.min(gr, vinkel(r * q)));
      X = Math.max(X, (t * x) / r);
      Y = Math.max(Y, (t * y) / r);
    }
  const m = Math.tan(L.midt * RAD);
  return {
    navn,
    asp,
    F,
    k,
    R,
    graense: gr,
    sort: [R * L.sort[0], R * L.sort[1]],
    rand: L.rand * styrke,
    vid: [X * 1.01, Y * 1.01],
    midt: [Math.min(X, m), Math.min(Y, m)],
  };
}

/** Retning set fra kameraet (x til højre, y op, -z frem) til sted på skærmen fra 0 til 1. Null, når det ligger uden for glasset. */
export function paaSkaerm(L, x, y, z) {
  const l = Math.hypot(x, y),
    v = Math.atan2(l, -z);
  if (v > L.graense) return null;
  const r = l > 1e-6 ? (L.F * Math.sin(v * L.k)) / L.k / l : 0;
  return [((x * r) / L.asp) * 0.5 + 0.5, y * r * 0.5 + 0.5];
}
/** Hvor stor er en ting på r meter i afstanden d, målt i billedhøjder? Lige ud for midten. */
export const stoerrelse = (L, r, d) => (L.F * Math.sin(Math.asin(Math.min(0.95, r / d)) * L.k)) / L.k / 2;

/** De samme regnestykker i shaderne. uLi = F, k, grænsen, billedets form. */
export const LINSE_GLSL = `uniform vec4 uLi;
vec2 liM(vec2 p){ return (p - 0.5) * 2.0 * vec2(uLi.w, 1.0); }
float liV(float r){ float q = r * uLi.y / uLi.x; return q < 1.0 ? asin(q) / uLi.y : 9.0; }
vec2 paaFisk(vec3 d){ float l = length(d.xy), v = min(atan(l, -d.z), 2.6); return d.xy / max(l, 1e-6) * (uLi.x * sin(v * uLi.y) / uLi.y) / vec2(uLi.w, 1.0) * 0.5 + 0.5; }
`;
