/** Tøj, farver og mønstre. Alt kan ændres i menuen; et outfit er bare et sæt tal. */
import { GLAS, REM, STEL } from './briller.js';
import { MOTIVER } from './tryk.js';

export { GLAS, MOTIVER, REM, STEL };
export const OVERDELE = { hoodie: 'Hoodie', tee: 'Layered tee', langærmet: 'Long sleeve', jakke: 'Jacket' };
export const BUKSETYPER = {
  cargo: 'Cargo',
  linje: 'Line',
  panel: 'Panel',
  scoop: 'Scoop',
  jeans: 'Jeans',
  jogging: 'Joggers',
  park: 'Park',
};
export const PATTERNS = {
  ren: 'Plain',
  woodland: 'Woodland',
  grunge: 'Grunge',
  oak: 'Oak leaf',
  sten: 'Stone',
  meleret: 'Heather',
  vaffel: 'Waffle',
  vask: 'Washed',
  blok: 'Color block',
  striber: 'Stripes',
  flannel: 'Flannel',
  camo: 'Camo',
  batik: 'Tie-dye',
  halv: 'Half and half',
  side: 'Side stripe',
  zigzag: 'Zigzag',
};
export const FABRICS = { skal: 'Shell', bomuld: 'Cotton', fleece: 'Fleece', denim: 'Denim', puffer: 'Puffer' };
export const HEADS = { helmet: 'Helmet', beanie: 'Beanie', pom: 'Bobble beanie' };
export const BRILLER = { vid: 'Frameless', retro: 'Retro', gammel: 'Slim' };
export const TOPSHEETS = {
  fade: 'Fade',
  lyn: 'Lightning',
  flammer: 'Flames',
  topo: 'Topo',
  splat: 'Splat',
  tern: 'Checks',
  ren: 'Plain',
  striber: 'Stripes',
  kant: 'Outline',
};

/** Farverne i de tegnede mønstre, når man vælger mønstret i menuen: rolige og rigtige, som på stoffet. */
export const MOENSTERFARVER = {
  woodland: { c1: '#a07d60', c2: '#694646', c3: '#858c8e', c4: '#3f3735' },
  grunge: { c1: '#4d463f', c2: '#666055', c3: '#7e7f5e', c4: '#a09f76' },
  oak: { c1: '#3d3a3c', c2: '#82776b', c3: '#625b57', c4: '#686a55' },
  sten: { c1: '#b5b4b1', c2: '#6b6a6a', c3: '#93918d', c4: '#3d3c3e' },
  vaffel: { c1: '#63574c', c2: '#3a312a' },
  meleret: { c1: '#d9d8d5', c2: '#a9a8a6' },
  vask: { c1: '#2e3852', c2: '#76849a' },
};
const M = MOENSTERFARVER;

/**
 * Outfits fra før Crab Park siger intet om snit, tryk og goggles. De betyder jakken og bukserne med de gamle mærker og den smalle brille,
 * og sådan skal de blive ved med at se ud.
 */
export const fuld = (l) => ({
  ...l,
  jacket: { type: 'jakke', bryst: 'lyn', ryg: 'lyn', ...l.jacket },
  pants: { type: 'park', ben: 'nr', ...l.pants },
  goggles: { form: 'gammel', ...l.goggles },
});

const O = (navn, j, p, rest) => ({
  navn,
  jacket: { fit: 0.8, length: 0.08, hood: 1, hem: 0.6, pattern: 'ren', fabric: 'skal', ...j },
  pants: { fit: 0.85, length: 0.02, pattern: 'ren', fabric: 'skal', ...p },
  head: { type: 'helmet', c1: '#14171c', c2: '#2b3038' },
  goggles: { frame: '#0d0f12', lens: '#ff7a1a', strap: '#e8ecf1' },
  mask: { on: true, c1: '#1b1f26' },
  gloves: { c1: '#1c2026', c2: '#3a4048' },
  boots: { c1: '#f2f4f7', c2: '#15181d' },
  gear: { c1: '#0f1319', c2: '#ff5a1f', c3: '#f4f1ea', style: 'lyn', bind: '#15181d' },
  skin: '#d9a07a',
  ...rest,
});
/** Brillen uden stel til hjelmene: glas og rem fra listerne i briller.js, eller egne farver til glasset, dets kant og remmen. */
const vid = (glas, rem, lens = '#8ccaff', kant = lens, strap = '#17181b') => ({
  form: 'vid',
  stel: 'sort',
  glas,
  rem,
  frame: '#17181b',
  lens,
  kant,
  strap,
  strap2: '#f3f1ea',
});
/** Et nyt sæt: brede bukser, retro-goggles og ingen gamle mærker. */
const P = (navn, j, p, g, rest) =>
  O(
    navn,
    { type: 'hoodie', fit: 1.05, length: 0.09, hem: 1, fabric: 'fleece', bryst: 'ingen', ryg: 'ingen', ...j },
    { type: 'cargo', fit: 1.15, length: 0.06, ben: 'ingen', ...p },
    {
      goggles: {
        form: 'retro',
        stel: 'sort',
        glas: 'obsidian',
        rem: 'skraa',
        frame: '#17181b',
        lens: '#e0a63c',
        kant: '#a8661c',
        strap: '#17181b',
        strap2: '#f3f1ea',
        ...g,
      },
      mask: { on: false, c1: '#1b1c1f' },
      gloves: { c1: '#191a1d', c2: '#33353a' },
      boots: { c1: '#ebe8e0', c2: '#17181b' },
      ...rest,
    },
  );

export const OUTFITS = {
  // ---- Crab Park
  havregryn: P(
    'Oatmeal',
    {
      pattern: 'meleret',
      c1: '#d9d8d5',
      c2: '#aaa9a6',
      c3: '#cbcac7',
      traad: '#f1eee6',
      bryst: 'bue',
      ryg: 'krabbe',
      foer: { pattern: 'grunge', ...M.grunge },
      fit: 1.1,
      length: 0.02,
    },
    { c1: '#64574f', c2: '#50453e', c3: '#3c332e', traad: '#e9e4d8', fit: 1.15, length: 0.07 },
    { stel: 'sten', glas: 'guld', rem: 'skraa' },
    {
      head: { type: 'beanie', c1: '#4a4039', c2: '#3c332e' },
      gear: { c1: '#17181b', c2: '#ebe7dc', c3: '#e2502c', style: 'kant', bind: '#17181b' },
    },
  ),
  natskift: P(
    'Night shift',
    {
      c1: '#1e1f22',
      c2: '#2c2e33',
      c3: '#232428',
      traad: '#dcd8cd',
      bryst: 'bue',
      ryg: 'krabbe',
      foer: { pattern: 'grunge', ...M.grunge },
      fit: 1.05,
      length: 0.02,
    },
    { type: 'linje', pattern: 'grunge', ...M.grunge, traad: '#b9b8ae', fit: 1.1 },
    { form: 'vid', stel: 'sort', glas: 'nat', rem: 'ord' },
    {
      head: { type: 'helmet', c1: '#17181b', c2: '#2a2c30' },
      boots: { c1: '#1c1d20', c2: '#646b42' },
      gear: { c1: '#17181b', c2: '#646b42', c3: '#ece8de', style: 'splat', bind: '#17181b' },
    },
  ),
  skolegaard: P(
    'Schoolyard',
    {
      type: 'tee',
      fabric: 'bomuld',
      c1: '#232326',
      c2: '#313135',
      c3: '#28282b',
      traad: '#d8d4c8',
      bryst: 'gotisk',
      ryg: 'ingen',
      under: { pattern: 'vaffel', c1: '#63574c', c2: '#3a312a' },
      fit: 1.1,
      length: 0.05,
      hem: 0,
    },
    { type: 'scoop', c1: '#978c7c', c2: '#7a7062', c3: '#2b2b2e', traad: '#d8d2c2', fit: 1.05 },
    { stel: 'graa', glas: 'soelv', rem: 'marine' },
    {
      head: { type: 'beanie', c1: '#63574c', c2: '#50463d' },
      boots: { c1: '#24252a', c2: '#756a57' },
      gear: { c1: '#756a57', c2: '#1b1b1d', c3: '#ece8de', style: 'striber', bind: '#1b1b1d' },
    },
  ),
  skovbund: P(
    'Forest floor',
    {
      type: 'langærmet',
      pattern: 'oak',
      ...M.oak,
      traad: '#b9cf52',
      fabric: 'bomuld',
      ryg: 'lille',
      tryk: '#b9cf52',
      fit: 1.0,
      length: 0.04,
      hem: 0.2,
    },
    { type: 'linje', c1: '#36373a', c2: '#414347', c3: '#28292c', traad: '#d5d7d6', fit: 1.1 },
    { form: 'vid', stel: 'sort', glas: 'pink', rem: 'ren' },
    {
      head: { type: 'helmet', c1: '#25261f', c2: '#3b3d30' },
      gear: { c1: '#25261f', c2: '#b7d433', c3: '#ece8de', style: 'topo', bind: '#17181b' },
    },
  ),
  hvidvask: P(
    'Whitewash',
    {
      type: 'tee',
      fabric: 'bomuld',
      c1: '#dfdedb',
      c2: '#cfceca',
      c3: '#d7d6d2',
      traad: '#bfbdb7',
      bryst: 'lille',
      tryk: '#28357f',
      under: { pattern: 'ren', c1: '#dddcd8', c2: '#c9c8c3' },
      fit: 1.15,
      length: 0.06,
      hem: 0,
    },
    {
      type: 'jeans',
      pattern: 'vask',
      fabric: 'denim',
      c1: '#2e3852',
      c2: '#76849a',
      c3: '#262f45',
      traad: '#b08a5a',
      fit: 1.15,
      length: 0.07,
    },
    { stel: 'hvid', glas: 'blaa', rem: 'marine' },
    {
      head: { type: 'beanie', c1: '#343c62', c2: '#2a3152' },
      gear: { c1: '#eceae4', c2: '#26326e', c3: '#d5402f', style: 'tern', bind: '#26326e' },
    },
  ),
  projektoer: P(
    'Spotlight',
    {
      type: 'langærmet',
      fabric: 'bomuld',
      c1: '#191a1d',
      c2: '#25272b',
      c3: '#202125',
      traad: '#34373e',
      bryst: 'lys',
      fit: 1.1,
      length: 0.05,
      hem: 0,
    },
    {
      type: 'jeans',
      pattern: 'vask',
      fabric: 'denim',
      c1: '#2a2a2c',
      c2: '#6b6862',
      c3: '#202023',
      traad: '#8a7d62',
      fit: 1.15,
      length: 0.07,
    },
    { form: 'vid', stel: 'sort', glas: 'is', rem: 'marine' },
    {
      head: { type: 'helmet', c1: '#121316', c2: '#1b2b6b' },
      boots: { c1: '#17181b', c2: '#2a55d8' },
      gear: { c1: '#0b1026', c2: '#2a6cf0', c3: '#d8f0ff', style: 'fade', bind: '#121316' },
    },
  ),
  penalhus: P(
    'Pencil case',
    {
      type: 'tee',
      fabric: 'bomuld',
      c1: '#dfdedb',
      c2: '#cfceca',
      c3: '#d7d6d2',
      traad: '#c3c1bb',
      bryst: 'ingen',
      ryg: 'graffiti',
      under: { pattern: 'meleret', c1: '#a9a7a2', c2: '#74726e' },
      fit: 1.2,
      length: 0.1,
      hem: 0,
    },
    { type: 'cargo', pattern: 'woodland', ...M.woodland, traad: '#e9e4d8', fit: 1.1 },
    { stel: 'graa', glas: 'soelv', rem: 'skraa' },
    {
      head: { type: 'beanie', c1: '#5f3f3f', c2: '#4b3232' },
      boots: { c1: '#80563a', c2: '#221c1a' },
      gear: { c1: '#efede7', c2: '#2536a8', c3: '#472526', style: 'splat', bind: '#221c1a' },
    },
  ),
  postkort: P(
    'Postcard',
    {
      type: 'tee',
      fabric: 'bomuld',
      c1: '#dfdedb',
      c2: '#cfceca',
      c3: '#d7d6d2',
      traad: '#c3c1bb',
      bryst: 'lille',
      ryg: 'billede',
      under: { pattern: 'vaffel', c1: '#d9d3c5', c2: '#b9b2a3' },
      fit: 1.15,
      length: 0.07,
      hem: 0,
    },
    {
      type: 'jogging',
      pattern: 'meleret',
      fabric: 'fleece',
      c1: '#b7b8ba',
      c2: '#87888a',
      c3: '#a0a1a3',
      traad: '#ecebe6',
      fit: 1.1,
      length: 0.06,
    },
    { form: 'vid', stel: 'hvid', glas: 'pink', rem: 'egen', strap: '#c4262c', strap2: '#f3f1ea' },
    {
      head: { type: 'helmet', c1: '#ece9e2', c2: '#c4262c' },
      gear: { c1: '#f0eee8', c2: '#c4262c', c3: '#243a74', style: 'striber', bind: '#c4262c' },
    },
  ),
  stenbrud: P(
    'Quarry',
    {
      pattern: 'ren',
      c1: '#7d776a',
      c2: '#676257',
      c3: '#6b665b',
      traad: '#d9d3c3',
      bryst: 'lille',
      ryg: 'krabbe',
      foer: { pattern: 'sten', ...M.sten },
      fit: 1.05,
      length: 0.02,
    },
    { type: 'panel', c1: '#6a5e55', c2: '#544a42', c3: '#39312b', traad: '#d9d3c3', fit: 1.05 },
    { form: 'vid', stel: 'sten', glas: 'pink', rem: 'sten' },
    {
      head: { type: 'helmet', c1: '#463629', c2: '#6f6858' },
      gear: { c1: '#463629', c2: '#8b8780', c3: '#ece8de', style: 'topo', bind: '#2a2018' },
    },
  ),
  drivtoemmer: P(
    'Driftwood',
    {
      type: 'langærmet',
      pattern: 'vaffel',
      fabric: 'bomuld',
      c1: '#d8cfbd',
      c2: '#b3a992',
      c3: '#c5bba6',
      traad: '#c5bba6',
      bryst: 'gotisk',
      tryk: '#472526',
      ryg: 'lille',
      fit: 1.1,
      length: 0.05,
      hem: 0.1,
    },
    { type: 'cargo', pattern: 'grunge', ...M.grunge, traad: '#d9d6c4', fit: 1.15 },
    { stel: 'sten', glas: 'guld', rem: 'sten' },
    {
      head: { type: 'beanie', c1: '#5f3f3f', c2: '#4b3232' },
      boots: { c1: '#d8cfbd', c2: '#23241c' },
      gear: { c1: '#23241c', c2: '#d8cfbd', c3: '#472526', style: 'topo', bind: '#23241c' },
    },
  ),
  // ---- fra før
  steez: O(
    'Steez',
    { fabric: 'fleece', c1: '#b9bcc0', c2: '#a9adb2', c3: '#d6232f', fit: 0.85, length: 0.03, hood: 1, hem: 0.9 },
    { c1: '#3b3c43', c2: '#2c2d33', c3: '#55565f', fit: 1.45, length: 0.08 },
    {
      head: { type: 'helmet', c1: '#17191d', c2: '#2f8fe8' },
      goggles: vid('is', 'ord'),
      mask: { on: false, c1: '#17191d' },
      gloves: { c1: '#17191d', c2: '#2c3038' },
      boots: { c1: '#e5412f', c2: '#17191d' },
      gear: { c1: '#17191d', c2: '#5a74ff', c3: '#f4f1ea', style: 'fade', bind: '#e5412f' },
    },
  ),
  tall: O(
    'Tall tee',
    { fabric: 'fleece', c1: '#efe9dc', c2: '#e2dac8', c3: '#1f6f54', fit: 1.05, length: 0.19, hood: 1, hem: 0.8 },
    { fabric: 'denim', c1: '#5d7fa8', c2: '#3a567c', c3: '#efe9dc', fit: 1.35, length: 0.06 },
    {
      head: { type: 'beanie', c1: '#1f6f54', c2: '#efe9dc' },
      goggles: { frame: '#efe9dc', lens: '#ffb03a', strap: '#1f6f54' },
      mask: { on: false, c1: '#1f6f54' },
      gloves: { c1: '#17191d', c2: '#1f6f54' },
      boots: { c1: '#efe9dc', c2: '#17191d' },
      gear: { c1: '#1f6f54', c2: '#efe9dc', c3: '#ffb03a', style: 'topo', bind: '#17191d' },
    },
  ),
  // nøglen bliver ved med at være torden: gemte valg og prøver bruger den
  torden: O(
    'Boiled crab',
    { pattern: 'blok', c1: '#ff5a1f', c2: '#14171c', c3: '#f1ede4', fit: 0.95, length: 0.12 },
    { c1: '#cbbf9f', c2: '#14171c', c3: '#8d8264', fit: 1 },
    { head: { type: 'helmet', c1: '#101317', c2: '#ff5a1f' }, goggles: vid('egen', 'ord', '#ff7a1a', '#8f2a10') },
  ),
  halvfems: O(
    'Nineties',
    { pattern: 'zigzag', c1: '#16a6a1', c2: '#7a2ea0', c3: '#ffd23f', fit: 1, length: 0.1, hood: 1 },
    { c1: '#231b33', c2: '#ffd23f', c3: '#16a6a1', pattern: 'side', fit: 1 },
    {
      head: { type: 'pom', c1: '#ffd23f', c2: '#7a2ea0' },
      goggles: { frame: '#f2f2f2', lens: '#c03bff', strap: '#ff3d8b' },
      mask: { on: false, c1: '#7a2ea0' },
      gear: { c1: '#ffd23f', c2: '#7a2ea0', c3: '#16a6a1', style: 'flammer', bind: '#f2f2f2' },
      boots: { c1: '#ffd23f', c2: '#231b33' },
    },
  ),
  dyne: O(
    'The puffer',
    { fabric: 'puffer', c1: '#cfe04a', c2: '#cfe04a', c3: '#1a1d22', fit: 0.9, length: 0.02, hem: 1 },
    { c1: '#2a2f37', c2: '#cfe04a', c3: '#15181d', fit: 1 },
    {
      head: { type: 'beanie', c1: '#1a1d22', c2: '#cfe04a' },
      goggles: { frame: '#1a1d22', lens: '#39c2ff', strap: '#cfe04a' },
      gear: { c1: '#f3f3ee', c2: '#cfe04a', c3: '#1a1d22', style: 'splat', bind: '#1a1d22' },
    },
  ),
  skovhugger: O(
    'The lumberjack',
    {
      fabric: 'fleece',
      pattern: 'flannel',
      c1: '#b3202c',
      c2: '#151517',
      c3: '#e8dcc6',
      fit: 0.85,
      length: 0.14,
      hood: 1,
      hem: 0.25,
    },
    { fabric: 'denim', c1: '#33476b', c2: '#1d2a44', c3: '#c98b3f', fit: 1 },
    {
      head: { type: 'beanie', c1: '#c98b3f', c2: '#7d5423' },
      mask: { on: false, c1: '#151517' },
      gloves: { c1: '#b88548', c2: '#6d4a22' },
      boots: { c1: '#6d4a22', c2: '#1a1512' },
      gear: { c1: '#4a2f1c', c2: '#e8dcc6', c3: '#b3202c', style: 'topo', bind: '#1a1512' },
    },
  ),
  camo: O(
    'Hidden',
    { pattern: 'camo', c1: '#5a6245', c2: '#2c3324', c3: '#a59f7c', fit: 0.95, length: 0.12 },
    { c1: '#17191b', c2: '#5a6245', c3: '#2c3324', fit: 1 },
    {
      head: { type: 'helmet', c1: '#2c3324', c2: '#a59f7c' },
      goggles: vid('egen', 'ren', '#30d28b', '#12513a'),
      gear: { c1: '#17191b', c2: '#5a6245', c3: '#ff7a1a', style: 'splat', bind: '#17191b' },
    },
  ),
  nordlys: O(
    'Northern lights',
    { pattern: 'batik', c1: '#0c2340', c2: '#23c99a', c3: '#a45cff', fit: 1, length: 0.12, fabric: 'fleece' },
    { c1: '#e9edf2', c2: '#23c99a', c3: '#0c2340', pattern: 'side', fit: 1 },
    {
      head: { type: 'beanie', c1: '#0c2340', c2: '#23c99a' },
      goggles: { frame: '#e9edf2', lens: '#23c99a', strap: '#a45cff' },
      mask: { on: true, c1: '#23c99a' },
      gear: { c1: '#0c2340', c2: '#23c99a', c3: '#a45cff', style: 'fade', bind: '#e9edf2' },
    },
  ),
  sort: O(
    'Black on black',
    { c1: '#16181b', c2: '#16181b', c3: '#0b0c0e', fit: 0.95, length: 0.1 },
    { c1: '#1c1f23', c2: '#16181b', c3: '#0b0c0e', fit: 0.95 },
    {
      goggles: vid('egen', 'ren', '#e5231b', '#4d0d0b'),
      boots: { c1: '#1c1f23', c2: '#0b0c0e' },
      gear: { c1: '#0b0c0e', c2: '#e5231b', c3: '#d9dde2', style: 'striber', bind: '#0b0c0e' },
    },
  ),
  skolefoto: O(
    'School photo',
    { pattern: 'halv', c1: '#3f7fe0', c2: '#f4f1ea', c3: '#e5412f', fit: 0.85, length: 0.06 },
    { c1: '#e5412f', c2: '#f4f1ea', c3: '#3f7fe0', fit: 0.95 },
    {
      head: { type: 'helmet', c1: '#f4f1ea', c2: '#e5412f' },
      goggles: vid('is', 'egen', '#3f9bff', '#1f5fd0', '#e5412f'),
      gloves: { c1: '#f4f1ea', c2: '#3f7fe0' },
      gear: { c1: '#f4f1ea', c2: '#e5412f', c3: '#3f7fe0', style: 'tern', bind: '#f4f1ea' },
    },
  ),
};
/** Brillerne, som sættene med hjelm havde før udgave 6: stel, glas og rem, eller de tre farver til den smalle. */
const FOER = {
  natskift: ['sort', 'obsidian', 'skraa'],
  skovbund: ['sort', 'pink', 'ren'],
  projektoer: ['sort', 'blaa', 'marine'],
  postkort: ['hvid', 'pink', 'egen'],
  stenbrud: ['sten', 'pink', 'sten'],
  steez: ['#101215', '#5aa9ff', '#2b3038'],
  torden: ['#0d0f12', '#ff7a1a', '#e8ecf1'],
  camo: ['#17191b', '#30d28b', '#5a6245'],
  sort: ['#0b0c0e', '#e5231b', '#0b0c0e'],
  skolefoto: ['#f4f1ea', '#3f9bff', '#e5412f'],
};
/** Et gemt sæt med hjelm får den nye brille, hvis man ikke selv har rettet i den gamle. */
export function nyBrille(l) {
  const g = l.goggles,
    nu = g && (g.form === 'retro' ? [g.stel, g.glas, g.rem] : [g.frame, g.lens, g.strap]).join(),
    k =
      l.head?.type === 'helmet' &&
      Object.keys(FOER).find((q) => FOER[q].join() === nu && OUTFITS[q].head.c1 === l.head.c1);
  return k ? structuredClone(OUTFITS[k].goggles) : g;
}
/** Oatmeal, som det var før udgave 7: skiene gik over i gult mod halen, og bagfra lignede de bare fødder. */
export const foerSyv = () => ({
  ...structuredClone(OUTFITS.havregryn),
  gear: { c1: '#17181b', c2: '#d3cfc6', c3: '#e0a63c', style: 'fade', bind: '#17181b' },
});
/** Stave: længden, og farverne til hvert sæt: [skaft, greb, tryk og trinse]. Et eget sæt får skiens farver. */
export const STAVE = { ingen: 'None', kort: 'Short', barn: 'Kid size' };
const STAVFARVER = {
  Oatmeal: ['#17181b', '#3c332e', '#e0a63c'],
  'Night shift': ['#646b42', '#17181b', '#ece8de'],
  Schoolyard: ['#756a57', '#1b1b1d', '#ece8de'],
  'Forest floor': ['#25261f', '#17181b', '#b7d433'],
  Whitewash: ['#eceae4', '#26326e', '#d5402f'],
  Spotlight: ['#121316', '#1b2b6b', '#2a6cf0'],
  'Pencil case': ['#efede7', '#472526', '#2536a8'],
  Postcard: ['#c4262c', '#f0eee8', '#f0eee8'],
  Quarry: ['#8b8780', '#2a2018', '#ece8de'],
  Driftwood: ['#d8cfbd', '#23241c', '#472526'],
  Steez: ['#17191d', '#e5412f', '#f4f1ea'],
  'Tall tee': ['#1f6f54', '#17191d', '#efe9dc'],
  'Boiled crab': ['#14171c', '#ff5a1f', '#ff5a1f'],
  Nineties: ['#ffd23f', '#7a2ea0', '#ff3d8b'],
  'The puffer': ['#cfe04a', '#1a1d22', '#1a1d22'],
  'The lumberjack': ['#6d4a22', '#1a1512', '#e8dcc6'],
  Hidden: ['#5a6245', '#17191b', '#ff7a1a'],
  'Northern lights': ['#0c2340', '#e9edf2', '#23c99a'],
  'Black on black': ['#0b0c0e', '#16181b', '#e5231b'],
  'School photo': ['#3f7fe0', '#f4f1ea', '#f4f1ea'],
};
/** Stavene i et sæt. Gamle sæt siger intet om dem: de har ingen, men farverne er klar, når man slår dem til. */
export function stave(l) {
  const [c1, c2, c3] = STAVFARVER[l.navn] ?? [l.gear.c1, l.gear.bind ?? '#17181b', l.gear.c2];
  return { type: 'ingen', c1, c2, c3, ...l.poles };
}
export const SKINS = ['#f3cfb3', '#e3b08a', '#d9a07a', '#b9794f', '#8a5433', '#57341f'];
export const defaultLook = () => structuredClone(OUTFITS.havregryn);

/** Farver til «Overrask mig»: [stof, dybere, kant]. Tonerne passer sammen på kryds og tværs. */
const LYSE = [
    ['#d9d8d5', '#aaa9a6', '#cbcac7'],
    ['#dfdedb', '#cfceca', '#d7d6d2'],
    ['#cdbfa6', '#a99a80', '#b8aa91'],
    ['#a0a1a3', '#707173', '#8c8d8f'],
    ['#8b8172', '#665d50', '#70675a'],
  ],
  DYBE = [
    ['#232326', '#36363b', '#28282b'],
    ['#64574f', '#473d37', '#3c332e'],
    ['#7d776a', '#5b564b', '#6b665b'],
    ['#36415c', '#262e42', '#2d374f'],
    ['#5f3f3f', '#432c2c', '#4b3232'],
    ['#4d5a4a', '#353f33', '#3d483b'],
    ['#4d4b42', '#35342f', '#3b3a33'],
    ['#8a4a34', '#633424', '#743d2a'],
  ],
  RAAB = ['#b9cf52', '#cfa353', '#3a50b0', '#c4262c', '#ece8de', '#ff5f8c', '#3f8f93', '#c8683a'];
/** Et tilfældigt sæt i parkens stil. Alt i menuen kan komme, men højst ét stort mønster ad gangen, så det ligner noget, man ville tage på. */
export function tilfaeldigt(R = Math.random) {
  const pluk = (a) => a[Math.floor(R() * a.length)],
    et = (o) => pluk(Object.keys(o)),
    odds = (p) => R() < p,
    tal = (a, b) => Math.round((a + R() * (b - a)) * 100) / 100,
    hat = et(HEADS),
    STORE = ['woodland', 'grunge', 'oak', 'sten'],
    FEST = ['blok', 'striber', 'flannel', 'camo', 'batik', 'halv', 'side', 'zigzag'],
    top = pluk(odds(0.55) ? LYSE : DYBE),
    ned = pluk(LYSE.includes(top) || odds(0.7) ? DYBE : LYSE),
    raab = pluk(RAAB),
    stof = ([c1, c2, c3]) => ({ c1, c2, c3 }),
    med = (m, farver) => ({
      ...stof(farver),
      pattern: m,
      ...(MOENSTERFARVER[m] && !['meleret', 'vaffel'].includes(m) ? MOENSTERFARVER[m] : {}),
    }),
    type = pluk(['hoodie', 'hoodie', 'hoodie', 'tee', 'tee', 'tee', 'langærmet', 'langærmet', 'jakke']),
    ben = pluk(['cargo', 'cargo', 'linje', 'panel', 'scoop', 'jeans', 'jogging', 'park']),
    storNede = odds(0.4),
    storOppe = !storNede && odds(0.45),
    lys = LYSE.includes(top) && !storOppe,
    foer = pluk(STORE),
    under = pluk(['vaffel', 'meleret', 'ren', 'sten', 'oak']),
    egen = () => (odds(0.12) ? 'egen' : null);
  return {
    navn: 'Random',
    jacket: {
      type,
      ...med(
        storOppe
          ? pluk(STORE)
          : odds(type === 'jakke' ? 0.6 : 0.08)
            ? pluk(FEST)
            : odds(0.05)
              ? 'vask'
              : pluk(type === 'hoodie' ? ['ren', 'meleret'] : ['ren', 'ren', 'meleret', 'vaffel']),
        top,
      ),
      fabric: type === 'jakke' ? pluk(['skal', 'puffer', 'fleece', 'denim']) : type === 'hoodie' ? 'fleece' : 'bomuld',
      fit: tal(0.95, 1.25),
      length: tal(0.06, type === 'tee' ? 0.18 : 0.13),
      hem: type === 'hoodie' ? 1 : tal(0, 0.5),
      hood: +odds(0.7),
      traad: odds(0.15) ? raab : lys ? '#f1eee6' : '#d9d3c3',
      bryst: storOppe && odds(0.6) ? 'ingen' : et(MOTIVER),
      ryg: odds(0.35) ? 'ingen' : et(MOTIVER),
      ...(odds(0.3) ? { tryk: raab } : {}),
      foer: { pattern: foer, ...MOENSTERFARVER[foer] },
      under: { pattern: under, ...(under === 'ren' ? { c1: ned[0], c2: ned[1] } : MOENSTERFARVER[under]) },
    },
    pants: {
      type: ben,
      ...med(
        storNede
          ? pluk(STORE)
          : ben === 'jeans' && odds(0.8)
            ? 'vask'
            : ben === 'jogging'
              ? 'meleret'
              : odds(0.1)
                ? pluk(FEST)
                : 'ren',
        ned,
      ),
      fabric: ben === 'jeans' ? 'denim' : ben === 'jogging' ? 'fleece' : 'skal',
      fit: tal(1, 1.35),
      length: tal(0.04, 0.07),
      traad: ben === 'jeans' ? '#b08a5a' : '#e9e4d8',
      ben: odds(0.1) ? 'nr' : 'ingen',
    },
    head: { type: hat, c1: pluk([ned[0], top[1], '#17181b']), c2: pluk([ned[1], '#2a2c30', raab]) },
    goggles: {
      form: hat === 'helmet' ? (odds(0.85) ? 'vid' : 'retro') : odds(0.92) ? 'retro' : 'gammel',
      stel: egen() ?? et(STEL),
      glas: egen() ?? et(GLAS),
      rem: egen() ?? et(REM),
      frame: pluk(['#17181b', '#e9e7e0', ned[0]]),
      lens: raab,
      kant: pluk(RAAB),
      strap: pluk(['#17181b', ned[0], raab]),
      strap2: '#f3f1ea',
    },
    mask: { on: odds(0.35), c1: pluk([ned[1], '#1b1c1f']) },
    gloves: { c1: '#191a1d', c2: pluk(['#33353a', ned[0]]) },
    boots: { c1: pluk(['#ebe8e0', '#1c1d20', ned[0]]), c2: '#17181b' },
    gear: { c1: pluk([ned[0], '#17181b', '#eceae4']), c2: raab, c3: top[0], style: et(TOPSHEETS), bind: '#17181b' },
    skin: pluk(SKINS),
    poles: odds(0.25) ? { type: pluk(['kort', 'barn']) } : {}, // en gang imellem med stave
  };
}
