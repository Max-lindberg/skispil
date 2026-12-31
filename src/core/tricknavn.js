import { DEG } from './math.js';

/**
 * Hvad et trick hedder. Reglerne er de samme, som kommentatorer og ordlister for freeski bruger:
 *
 * I luften
 *   Switch                skiene pegede baglæns ved afsættet. Landingen tæller ikke med
 *   graderne              så langt skiene er drejet fra afsæt til landing, i halve omgange. Hvert flip er 360 af dem: en rodeo 540 er ét flip og en halv skrue
 *   Double, Triple        så mange gange hovedet har været nede
 *   Backflip, Frontflip   flip uden skrue. Bagud og forud er set fra rytteren selv, så i switch går et frontflip op ad bakken
 *   Cork, Bio             mere skrue end flip, bagud og forud
 *   Rodeo, Misty          mere flip end skrue, bagud og forud
 *   Flatspin              kroppen lå vandret, men hovedet kom aldrig under fødderne
 *   Zero spin             switch fra start til slut uden at dreje
 *
 * På rails
 *   50-50, Railslide      skiene peger langs railet eller på tværs af det
 *   270 on                drejet i luften, til han står på railet. En kvart omgang hører med til ethvert slide og siges ikke
 *   Front swap            en halv omgang på railet, hvor brystet vender ned ad bakken undervejs. Blind swap: ryggen gør det
 *   270 out               drejet fra den sidste stilling på railet til landingen. Pretzel er modsat vejen på
 *   K-Fed                 front swap og blind 270 out i samme drejning
 */
const GANGE = ['', '', 'Double ', 'Triple ', 'Quad ', 'Quint '],
  SWAPS = ['', '', 'double swap', 'triple swap', 'quad swap'],
  FED = { 270: 'K-Fed', 450: 'Super-Fed', 630: 'Super-Duper-Fed', 810: 'Future-Fed' };
export const stort = (s) => s && s[0].toUpperCase() + s.slice(1);
/** Enden følger skien, også når han kører baglæns. */
export const ende = (e) => (e > 0 ? 'Nose' : 'Tail');

/**
 * Rotationen alene, fx «Double Cork 1080», «Backflip» eller «540». Tom, når han ikke drejede.
 * k = flips, vend = gange med hovedet nede, skrue = grader ud over flippene, i kvarte omgange, frem = 1 forud, -1 bagud, 0 sidelæns,
 * vaelt = så langt kroppen højst var væltet, i grader, lang = strakt krop
 */
export function rotation({ k, vend, skrue, frem, vaelt, lang }) {
  const tal = 360 * k + skrue;
  if (!k) return skrue < 180 ? '' : String(tal);
  if (!vend) return `Flatspin ${tal}`;
  const g = GANGE[Math.min(vend, GANGE.length - 1)];
  if (skrue < 180 && vaelt > 135)
    return stort(g + (lang ? 'layout ' : '') + (frem ? (frem > 0 ? 'frontflip' : 'backflip') : 'side flip'));
  // Kroppen kører rundt om en skrå akse, så den vælter det dobbelte af aksens vinkel. På tværs af den er det flip, langs den er det skrue
  const akse = (vaelt / 2) * DEG,
    mestFlip = skrue >= 180 && (vaelt > 150 || 360 * k * (Math.sin(akse) - Math.cos(akse)) >= skrue);
  return `${g}${frem > 0 ? (mestFlip ? 'Misty' : 'Bio') : mestFlip ? 'Rodeo' : 'Cork'} ${tal}`;
}

/** Er den første halve omgang fra et slide den med brystet ned ad bakken? q = stillingen i kvarte omgange, v = vejen rundt. */
const front = (q, v) => (q + v) % 4 === 0;
const paaTvaers = (q) => q % 2 !== 0;

/** Halve omgange mellem stillingerne på railet: { n, front }. Stillingerne er i kvarte omgange, 0 = lige frem og 2 = baglæns. */
export function swaps(stillinger) {
  const ud = [];
  let slide = null; // det seneste slide
  stillinger.forEach((q, i) => {
    const p = stillinger[i - 1];
    if (p === undefined) {
      if (paaTvaers(q)) slide = q;
      return;
    }
    const v = Math.sign(q - p);
    if (paaTvaers(q)) {
      const a = slide ?? p + v, // fra en 50-50 går de første 90 grader kun til slidet
        n = Math.abs(q - a) / 2;
      if (n >= 1) ud.push({ n, front: front(a, Math.sign(q - a)) });
      slide = q;
    } else if (Math.abs(q - p) >= 2) {
      ud.push({ n: Math.floor(Math.abs(q - p) / 2), ...(paaTvaers(p) ? { front: front(p, v) } : {}) });
      slide = null;
    }
  });
  return ud;
}
/** Hvad de navne dækker over, der ikke siger det selv. */
export const forklaret = (navn) => {
  const f = Object.entries(FED).find(([, n]) => navn.includes(n));
  return f ? `front swap, blind ${f[0]} out` : '';
};
const swapnavn = (S) => {
  if (S.length > 2) return SWAPS[S.length] ?? `${S.length} swaps`;
  return S.map((s) =>
    [s.front === undefined ? '' : s.front ? 'front' : 'blind', s.n > 1 ? s.n * 180 : '', 'swap']
      .filter(Boolean)
      .join(' '),
  ).join(', ');
};

/**
 * Hele turen over et rail. paa og ud: { tekst, tal, vej, flip } fra svævene før og efter (vej = 1 mod højre, -1 mod venstre, 0 = drejede ikke),
 * S = swaps, slut = den sidste stilling, tryk = 1 nose, -1 tail, slide = stod han på tværs?
 */
export function railnavn({ paa, S, slut, ud, tryk, slide }) {
  const dele = [];
  if (paa?.tekst) dele.push(`${paa.tekst} on`);
  if (S.length) dele.push(swapnavn(S));
  if (tryk) dele.push(`${ende(tryk).toLowerCase()} press`);
  if (ud?.tekst) {
    let side = '';
    if (ud.vej && !ud.flip) {
      if (paa?.vej && !S.length) side = paa.vej === ud.vej ? '' : 'pretzel ';
      else if (paaTvaers(slut)) side = front(slut, ud.vej) ? 'front ' : 'blind ';
    }
    const fed = side === 'blind ' && dele.length === 1 && S.length === 1 && S[0].n === 1 && S[0].front && FED[ud.tal];
    if (fed) return ud.tekst.replace(ud.tal, fed);
    dele.push(`${side}${ud.tekst} out`);
  }
  return stort(dele.join(', ')) || (slide ? 'Railslide' : '50-50');
}
