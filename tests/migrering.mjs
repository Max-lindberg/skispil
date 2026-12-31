// Ser et outfit, der er gemt med en ældre udgave af spillet, ud som før, og er alt andet i gemmestedet urørt?
// Åbner spillet med otte slags gamle gemmer i browseren og ser, hvad der kommer ud. node tests/migrering.mjs
import { open } from './web.mjs';
import { OUTFITS, foerSyv } from '../src/render/looks.js';
const NOEGLE = 'tordenparken-1',
  kopi = (x) => JSON.parse(JSON.stringify(x));
let ok = 0,
  n = 0;
const tjek = (navn, god, t) => {
  n++;
  if (god) ok++;
  console.log(`${god ? 'ok  ' : 'FEJL'} ${navn}: ${t}`);
};
/** Et af de gamle sæt, som det så ud med den smalle brille. */
const smal = (k, frame, lens, strap) => ({ ...kopi(OUTFITS[k]), goggles: { frame, lens, strap } }),
  steez = smal('steez', '#101215', '#5aa9ff', '#2b3038'),
  egen = kopi(steez);
Object.assign(egen, { navn: 'Mit outfit', skin: '#57341f' });
Object.assign(egen.jacket, { c1: '#123456', pattern: 'zigzag', fit: 0.4 });
egen.goggles.lens = '#30d28b';
const gammelTorden = { ...smal('torden', '#0d0f12', '#ff7a1a', '#e8ecf1'), navn: 'Torden' },
  natskift = {
    ...kopi(OUTFITS.natskift),
    goggles: { ...kopi(OUTFITS.natskift.goggles), form: 'retro', glas: 'obsidian', rem: 'skraa' },
  },
  guld = { ...kopi(natskift), goggles: { ...kopi(natskift.goggles), glas: 'guld' } };
const egneSki = foerSyv(),
  egenTroeje = foerSyv();
egneSki.gear.c3 = '#2a6cf0';
egenTroeje.jacket.c1 = '#36415c';
const SAGER = [
  // Udgave 5: Havregryn (Oatmeal) er standard for alle, så den, der aldrig har rettet i Steez, skifter med
  ['udgave 3, urørt Steez bliver til Oatmeal', { v: 3, look: steez, coach: 5 }, OUTFITS.havregryn],
  // Udgave 6: hjelmene har fået en brille uden stel. Den følger kun med, hvis man ikke selv har valgt en anden
  ['udgave 5, urørt hjelmsæt får den nye brille', { v: 5, look: natskift, coach: 5 }, OUTFITS.natskift],
  ['udgave 5, eget glas beholdes', { v: 5, look: guld, coach: 5 }, guld],
  [
    'udgave 4, dansk navn',
    { v: 4, look: { ...kopi(OUTFITS.natskift ?? OUTFITS.projektoer), navn: 'Natskift' }, coach: 5 },
    OUTFITS.natskift ?? OUTFITS.projektoer,
  ],
  [
    'udgave 3, eget outfit',
    { v: 3, look: egen, coach: 5, outfits: { mitabc: egen }, maps: { x: { name: 'Min bane' } }, vol: 0.3 },
    egen,
  ],
  [
    'udgave 3, Torden valgt med vilje',
    { v: 3, look: gammelTorden, coach: 5 },
    { ...kopi(OUTFITS.torden), navn: 'Torden' },
  ],
  // Udgave 7: standardsættet har fået mørke ski. De følger kun med, hvis alt i sættet er urørt. Huden er ens egen
  ['udgave 6, urørt Oatmeal får de mørke ski', { v: 6, look: { ...foerSyv(), skin: '#57341f' }, coach: 5 }, { ...kopi(OUTFITS.havregryn), skin: '#57341f' }], // prettier-ignore
  ['udgave 6, egne ski beholdes', { v: 6, look: egneSki, coach: 5 }, egneSki],
  ['udgave 6, egen trøje: skiene er også urørte', { v: 6, look: egenTroeje, coach: 5 }, egenTroeje],
  ['udgave 1, aldrig rørt', { look: gammelTorden }, OUTFITS.havregryn],
  ['ny spiller', null, OUTFITS.havregryn],
];
/** Alt, der stod i det gemte, skal stå der endnu med samme værdi. */
const mangler = (a, b, sti = '') =>
  Object.entries(a).flatMap(([k, v]) =>
    v && typeof v === 'object'
      ? mangler(v, b?.[k] ?? {}, `${sti}${k}.`)
      : b?.[k] === v
        ? []
        : [`${sti}${k}: ${v} → ${b?.[k]}`],
  );
for (const [navn, gemt, vent] of SAGER) {
  const { page, log, close } = await open({
    w: 640,
    h: 480,
    bane: 'egen',
    init: `if (!sessionStorage.getItem('sat')) { sessionStorage.setItem('sat', '1'); ${gemt ? `localStorage.setItem('${NOEGLE}', ${JSON.stringify(JSON.stringify(gemt))})` : 'localStorage.clear()'}; }`,
  });
  const R = await page
    .evaluate(async (N) => {
      window.manual = true;
      const g = window.game,
        u = g.view.mjacket.userData.u,
        kort = () => ({
          look: g.look,
          v: window.store.data.v,
          outfits: window.store.data.outfits,
          vol: window.store.data.vol,
          maps: window.store.data.maps,
          snit: [u.uSnit.value, g.view.mpants.userData.u.uSnit.value],
          maerker: u.uGl.value.toArray(),
          haette: !!g.view.haette,
          brille: g.view.head.children.length,
        }),
        foer = kort();
      window.ui.open('tøj');
      window.step?.(1 / 60);
      const efter = kort();
      window.store.write();
      return { foer, efter, gemt: JSON.parse(localStorage.getItem(N)) };
    }, NOEGLE)
    .catch((e) => ({ fejl: e.message.slice(0, 300) }));
  if (R.fejl) {
    tjek(navn, false, R.fejl + log.join(' '));
    await close();
    continue;
  }
  const M = mangler(vent, R.foer.look),
    M2 = mangler(vent, R.efter.look),
    gammelt = vent !== OUTFITS.havregryn && gemt.v < 4,
    L = R.foer.look;
  const form = gammelt
    ? R.foer.look.jacket.type === 'jakke' &&
      R.foer.look.pants.type === 'park' &&
      R.foer.look.goggles.form === (vent.goggles.form ?? 'gammel') &&
      R.foer.snit.join() === '0,0' &&
      R.foer.maerker.join() === '1,1,0' &&
      R.foer.haette === !!vent.jacket.hood
    : gemt?.v >= 4
      ? L.jacket.type === vent.jacket.type && L.goggles.form === vent.goggles.form
      : R.foer.look.jacket.type === 'hoodie' &&
        R.foer.look.goggles.form === 'retro' &&
        R.foer.snit.join() === '1,1' &&
        R.foer.haette;
  const rest =
    !gemt?.outfits ||
    (!mangler(gemt.outfits, R.gemt.outfits).length && R.gemt.vol === gemt.vol && R.gemt.maps?.x?.name === 'Min bane');
  tjek(
    navn,
    !M.length && !M2.length && form && rest && R.foer.v === 7 && R.gemt.v === 7 && !log.length,
    `${R.foer.look.navn}, ${R.foer.look.jacket.type} og ${R.foer.look.pants.type}, ${R.foer.look.goggles.form} brille, udgave ${R.foer.v}${M.length || M2.length ? `, ændret: ${[...M, ...M2].join('; ')}` : ', intet ændret'}${gemt?.outfits ? `, egne outfits, baner og lyd ${rest ? 'urørt' : 'ØDELAGT'}` : ''} ${log.join(' ').slice(0, 200)}`,
  );
  await close();
}
console.log(`gemte valg: ${ok}/${n}`);
process.exitCode = ok === n ? 0 : 1;
