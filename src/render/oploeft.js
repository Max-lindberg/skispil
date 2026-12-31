/**
 * Skiene ligger oven på sneen, når man ser dem.
 * Fysikkens sne er en fjeder: under sin egen vægt synker en ski 1-3 cm ned i den, og en ski er kun 2 cm tyk. På hård sne ser det ud, som om han kører rundt inde i den.
 * Her løftes den tegnede ski netop så meget, at sålen ligger på overfladen, og støvlen følger med. Skinnebenet og låret tager forskellen.
 * En kant må stadig skære sig ned, og i pudder synker han, som han skal. Fysikken mærker intet til det.
 */
const SAAL = 0.012, // fra midten af kroppen ned til sålen, m (skiMesh i riderview.js)
  LUFT = 0.008, // afsættene er tegnet 6-7 mm over fysikkens sne (world.js), og sålen skal ligge oven på dem, m
  KANT = 0.012, // så dybt må en kant skære sig ned på hård sne, m
  HALV = 0.045, // skiens halve bredde, m
  HOEJST = 0.07;
const L = [0, 0, 0, 0, 0];

/** S = [x,y,z,qx,qy,qz,qw] pr. krop. jord = den synlige snes højde, pudder = hvor meget af den der er løs. Svarer med en kopi, der er løftet (den samme hver gang). */
export function oploeft(S, jord, pudder, ud) {
  const n = S.length / 7;
  if (ud?.length !== S.length) ud = new Float32Array(S.length);
  ud.set(S);
  for (let i = 0; 14 + i * 5 + 4 < n; i++) {
    const a = 14 + i * 5;
    for (let j = 0; j < 5; j++) {
      const e = (a + j) * 7,
        [x, y, z, qx, qy, qz, qw] = [S[e], S[e + 1], S[e + 2], S[e + 3], S[e + 4], S[e + 5], S[e + 6]],
        op = 1 - 2 * (qx * qx + qz * qz), // oversiden op ad = 1
        skraa = Math.abs(2 * (qx * qy + qz * qw)) * HALV, // så meget lavere er den ene kant
        h = jord(x, z) - (y - SAAL * op); // så dybt ligger midten af sålen
      L[j] =
        op < 0.2 || h > 0.4
          ? 0
          : Math.max(0, Math.min(HOEJST, Math.max(h + LUFT, h + skraa - KANT) - (pudder?.(x, z) ?? 0)));
    }
    // blødt fra stykke til stykke, så skien ikke får et knæk
    for (let j = 0; j < 5; j++) ud[(a + j) * 7 + 1] += Math.max(L[j], 0.5 * Math.max(L[j - 1] ?? 0, L[j + 1] ?? 0));
    if (n < 20) return ud; // på et bræt står begge støvler på det samme
    // støvlen står på skien, så længe den sidder i bindingen
    const s = 10 + i * 3,
      m = ud[(a + 2) * 7 + 1] - S[(a + 2) * 7 + 1],
      fast =
        Math.hypot(S[s * 7] - S[(a + 2) * 7], S[s * 7 + 1] - S[(a + 2) * 7 + 1], S[s * 7 + 2] - S[(a + 2) * 7 + 2]) <
        0.22;
    if (fast) {
      ud[s * 7 + 1] += m;
      ud[(s - 1) * 7 + 1] += m * 0.7;
      ud[(s - 2) * 7 + 1] += m * 0.3;
    }
  }
  return ud;
}
