import { KRABBE, logoSvg, maerke } from '../render/logo.js';

/**
 * Startbilledet: to kæber med savtakker, der bider sammen, mens spillet hentes. Krabben sidder i den øverste og ordet i den nederste,
 * og når pisten er klar, åbner de sig, så bakken kommer til syne imellem dem.
 *
 * Filen er ren tekst uden DOM, fordi vite.config.js skriver den direkte ind i index.html. Så kan startbilledet ses, før de 5 MB kode er læst.
 * Kæberne flyttes kun med transform. Det klarer grafikkortet selv, så bevægelsen er jævn, selv om indlæsningen holder processoren optaget.
 *
 * Tegningen er 1200 x 900 og kan altid ses helt. Savtakken fortsætter ud over begge sider, så den også når kanten på en meget bred skærm.
 */
const W = 1200,
  H = 900,
  MIDT = 498, // højden på savtakken, hvor den ville krydse midten
  V = 0.2; // samme hældning som ordet og vinklerne i skjoldet

/**
 * Kanten fra midten og ud til højre. De første punkter ligger bag krabbens skjold, lår og yderste ben, så der aldrig ses orange mellem benene.
 * Derefter kommer tænderne. De vokser udad, og hver har en stejl og en lang side som på kloen.
 */
function kant() {
  const p = [
    [0, 440],
    [262, 432],
    [290, 480],
  ];
  let x = 374,
    b = 170,
    h = 96;
  p.push([x, MIDT - x * V]);
  while (x < 2100) {
    p.push([x + b * 0.2, MIDT + h - (x + b * 0.2) * V], [x + b, MIDT - (x + b) * V]);
    x += b;
    b *= 1.17;
    h *= 1.12;
  }
  return p;
}
/** Tegner kanten fra venstre til højre. Den lange side af hver tand er en flad bue indad, den stejle en lille bue udad. */
function savtak() {
  const r = (v) => Math.round(v * 10) / 10,
    bue = (a, b, k) =>
      `Q${r((a[0] + b[0]) / 2 - (b[1] - a[1]) * k)} ${r((a[1] + b[1]) / 2 + (b[0] - a[0]) * k)} ${r(b[0])} ${r(b[1])}`,
    krum = (i) => (i < 2 ? 0 : i % 2 ? 0.12 : -0.1), // stykke i går fra punkt i til i + 1
    hoejre = kant().map(([x, y]) => [W / 2 + x, y]),
    venstre = kant().map(([x, y]) => [W / 2 - x, y]);
  let d = `M${r(venstre.at(-1)[0])} ${r(venstre.at(-1)[1])}`;
  for (let i = venstre.length - 2; i >= 0; i--) d += bue(venstre[i + 1], venstre[i], krum(i));
  for (let i = 0; i < hoejre.length - 1; i++) d += bue(hoejre[i], hoejre[i + 1], krum(i));
  return d;
}

const del = (x) => `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${x}</svg>`;

/** Hele startbilledet som HTML. Teksten i <span> er den, main.js skriver en fejl i. */
export function startHtml(tekst = 'Grooming the slope') {
  const [x, y, w, h] = KRABBE.samlet.viewBox,
    flyt = `translate(${W / 2} ${H * 0.468}) scale(${(652 / w).toFixed(4)}) translate(${-x - w / 2} ${-y - h / 2})`,
    d = savtak();
  return (
    `<div class="kaebe ned">${del(`<path d="${d}V3000H-3000V0Z" fill="#12161c"/><path transform="${flyt}" d="${KRABBE.ordV}" fill="#f4f1ea" fill-rule="evenodd"/>`)}<p><span>${tekst}</span><i></i></p></div>` +
    // kanten rundt om krabben stopper, hvor ordet begynder. Dér har bogstaverne allerede deres eget snit rundt om benspidserne
    `<div class="kaebe op">${del(`<clipPath id="over-ordet"><path d="M-2000-2000H2000V-2L0 398L-2000-2Z"/></clipPath><path d="${d}V-3000H-3000Z" fill="#ff5a1f"/><g transform="${flyt}">${maerke('krabbe', { krop: '#f4f1ea', bag: '#12161c', kant: 15, oeje: '#ff5a1f' }, ' clip-path="url(#over-ordet)"')}</g>`)}</div>`
  );
}

/** Ikonet i browserfanen: den lille krabbe på mørk bund. */
export function ikon() {
  const [x, y, w] = KRABBE.lille.viewBox,
    m = Math.round(w * 0.07),
    s = w + 2 * m,
    bund = `<rect x="${x - m}" y="${y - m}" width="${s}" height="${s}" rx="${Math.round(s * 0.2)}" fill="#12161c"/>`;
  return `data:image/svg+xml,${encodeURIComponent(logoSvg({ udgave: 'lille', farver: '#ff5a1f', titel: '' }).replace(/viewBox="[^"]+" aria-hidden="true">/, `viewBox="${x - m} ${y - m} ${s} ${s}">${bund}`))}`;
}
