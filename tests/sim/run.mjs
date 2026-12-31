// Samlet fysikprøve: kører alle kast, grabs og rails med begge redskaber og fejler, hvis noget er blevet dårligere.
import { execFile } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
const dir = dirname(fileURLToPath(import.meta.url)),
  node = (f, ...a) =>
    new Promise((ok) =>
      execFile(process.execPath, [f, ...a], { cwd: dir, maxBuffer: 1e8 }, (e, so, se) =>
        ok(so + (e ? '\nFEJL ' + se : '')),
      ),
    );
const jobs = [],
  res = {},
  T = '{"tau":[0.2,0.3,0.4]}';
// butters på ski: løft, bøjning, poppet fra enden, sidestabilitet, spin på enden, ud over kanten og press på rails (butter.mjs). De længste dele deles op efter form.
for (const d of ['form', 'baglaens', 'skift', 'drej', 'rod', 'spin', 'kant', 'hop', 'pop', 'rail', 'skraa'])
  jobs.push([`butter ${d} ski`, 'butter.mjs', 'ski', d, 'linjer']);
for (const d of ['holder', 'skub'])
  for (const form of ['park', 'pow', 'carve', 'noodle'])
    jobs.push([`butter ${d} ski`, 'butter.mjs', 'ski', d, 'linjer', form]);
for (const form of ['noodle', 'carve'])
  jobs.push(['butter spin blød og hård ski', 'butter.mjs', 'ski', 'spin', 'linjer', form]);
for (const form of ['park', 'noodle', 'carve'])
  jobs.push(['butter smaeld ski', 'butter.mjs', 'ski', 'smaeld', 'linjer', form]);
jobs.push(['bue ski', 'bue.mjs', 'linjer', 'ski']); // den tegnede ski buer jævnt
jobs.push(['hårde sving ski', 'haardesving.mjs', 'ski', 'linjer']); // de bløde ski skal holde sporet på kant
// den nye park: hele bredden uden styring, tricks på hvert hop, knuckle hucks på hvert knæk, rails og de lange rør, og at hældningen passer til sneen
for (const x of [
  '-31,-29,-27,-25,-23,-21',
  '-20,-19,-17,-14.3,-11,-7.4',
  '-4,-2,0,2,4,7.4',
  '11,14.3,17,19,20,21',
  '23,25,27,29,31',
])
  jobs.push(['park uden styring ski', 'parktur.mjs', x, '{"slut":436}']);
for (const k of [
  'Wall XL',
  'Wall Large x -7',
  'Wall Large x 7',
  'Wall Medium x -14',
  'Wall Medium x 14',
  'Tubes Large x 0',
  'Tubes Medium x -14',
  'Tubes Medium x 14',
  'Big Air XXL',
  'Big Air Large x -7',
  'Big Air Large x 7',
  'Big Air Medium x -14',
  'Big Air Medium x 14',
])
  jobs.push(['park hop ski', 'parkhop.mjs', '', k]);
for (const k of ['Tubes Medium x -7', 'Tubes Large x 7']) jobs.push(['park hop til rør ski', 'parkhop.mjs', '', k]);
for (const i of ['0', '1', '2', '3']) jobs.push(['park knuckle huck ski', 'huck.mjs', '', i]);
for (const v of [11.5, 12.3, 12.9])
  for (const dx of [-0.15, 0, 0.15])
    jobs.push(['park rails ski', 'rail.mjs', 'ski', JSON.stringify({ bane: 'claw', v, dx, pop: 0, back: 20 })]);
// tæt forbi de første rails uden pind: han må hverken vælte eller blive trukket op på dem. Og resten af det, spilleren selv skal bestemme på et rail
for (const x of ['-10,-9.5,-9,-8.5,-8', '-6.8,-6.4,-6,-5.5,-5', '5,5.5,6,6.4,6.8', '8,8.5,9,9.5,10'])
  jobs.push(['park tæt forbi rails ski', 'parktur.mjs', x, '{"slut":95}']);
for (const d of ['forbi', 'vaek', 'sigter', 'vinkel', 'pind', 'kast', 'af', 'pop', 'ende', 'luft', 'nul'])
  jobs.push([`park rail ${d} ski`, 'railfri.mjs', 'ski', d]);
jobs.push(['park hældning ski', 'haeld.mjs']);
for (const i of ['3', '4'])
  for (const d of ['spin', 'left']) jobs.push(['park kast ned på rør ski', 'roerkast.mjs', i, d]);
jobs.push(['park railnavne ski', 'railnavn.mjs'], ['park ind i siden af rail ski', 'siderail.mjs']);
// hedder tricket det, han lavede? Først bevægelser, der er regnet ud på forhånd, og så rigtige kast
jobs.push(['park tricknavne ski', 'tricknavne.mjs', 'regnet'], ['park tricknavne i kast ski', 'tricknavne.mjs', 'koert']); // prettier-ignore
// er rails og sne faste? Intet må gå lige igennem, heller ikke i de hårdeste landinger og styrt
for (const d of ['ned', 'side', 'fald', 'loes']) jobs.push(['park faste rails ski', 'fast.mjs', d, 'v', '60']);
for (const d of ['sne', 'mur']) jobs.push(['park fast sne ski', 'fast.mjs', d, 'v', '60']);
// hele turen med to tommelfingre på glasset, der styrer skævt og kaster: har han fart nok til at komme over bordet? Og bremser det ikke at holde højre pind nede?
for (const fro of ['1', '2', '3', '4', '5']) jobs.push(['park med tomlerne ski', 'tommeltur.mjs', '6', fro]);
jobs.push(['glider med vredet krop ski', 'vridfart.mjs']);
// den store park: hver linje fra toppen til huset, hele bredden forbi hver ting, og hvert rail fra ende til anden
for (const l of ['0', '1', '2', '3', '4']) jobs.push(['park bjerg ned ski', 'linjetur.mjs', l, '0', '{"kort":1}']);
for (const l of ['0', '1', '2', '3', '4', '5'])
  jobs.push(['park bjerg bredde ski', 'bredde.mjs', `linje=${l}`, 'dx=2.5', 'v=0']);
for (const d of ['0/4', '1/4', '2/4', '3/4']) jobs.push(['park bjerg rails ski', 'railtur.mjs', `del=${d}`]);
// siderne af hoppene er skåret i ét stykke, uden hak mellem afsæt og bord
for (const b of ['bjerg', 'claw']) jobs.push(['park glatte sider ski', 'vaeg.mjs', `bane=${b}`]);
// mærket: rolig start med præcis den valgte fart, også når tyngden er ændret, og det, der gemmes i browseren. Fra et mærke i switch skal starten være lige så rolig, med halerne forrest
for (const d of ['gemt', '4', '9.81', '15'])
  jobs.push([d === 'gemt' ? 'mærket gemmes ski' : `mærket, tyngde ${d} ski`, 'maerke.mjs', 'ski', d, 'v']);
for (const d of ['4', '9.81', '15'])
  jobs.push([`mærket switch, tyngde ${d} ski`, 'maerke.mjs', 'ski', d, 'switch', 'v']);
for (const g of ['ski', 'board']) {
  // XXXL står kun ved siden af XXL i den første park og prøves kun på ski
  const hop = ['Medium', 'Large', 'XXL', ...(g === 'ski' ? ['XXXL'] : [])];
  for (const s of hop)
    for (const d of ['pop', 'spin', 'left', 'back', 'front', 'cork'])
      jobs.push([`kast ${g}`, 'kort.mjs', g, s, d, '1', T]);
  // bløde og halve kast skal også ende i noget, man kan lande
  for (const s of hop)
    for (const d of ['spin', 'back', 'front', 'cork'])
      for (const a of ['0.3', '0.45', '0.65']) jobs.push([`halve ${g}`, 'kort.mjs', g, s, d, a, '{"tau":[0.28,0.36]}']);
  if (g === 'ski') jobs.push(['pudder', 'pudder.mjs'], ['tøj', 'toj.mjs']);
  // grabs, som et menneske bruger dem, og rails med skæv linje og forskellig fart. 72 kast pr. hop, for med 24 afgør et enkelt kast, om kravet er nået
  for (const s of hop) jobs.push([`hånden når skien ${g}`, 'grabsjusk.mjs', g, s, '72', '{"kun":1}']);
  // Får han det greb, han beder om, og beholder han det? Skæve kast på hop af alle slags, og kan hver stilling overhovedet nås?
  if (g === 'ski') {
    for (const [bane, sted, n] of [
      ['classic', '^Medium$', '21'],
      ['classic', '^Large$', '21'],
      ['classic', '^XXL$', '21'],
      ['classic', '^XXXL$', '21'],
      ['claw', '^Big Air Large', '14'],
      ['claw', '^Tubes', '7'],
      ['bjerg', '^Pro Line (290|685)', '7'],
      ['bjerg', '^Medium Line (150|568)', '7'],
    ])
      jobs.push(['grabs holdes ski', 'grebnet.mjs', bane, sted, n, '{"stille":1}']);
    jobs.push([
      'grabs ved korte tryk ski',
      'grebnet.mjs',
      'classic',
      '^(Medium|Large)$',
      '21',
      '{"stille":1,"kort":1}',
    ]);
    jobs.push(['grabs kan nås ski', 'raek.mjs', 'ski'], ['grabs med begge hænder ski', 'tohaand.mjs']);
    jobs.push(['grabs korte i flips ski', 'kortgreb.mjs']); // et kort greb må ikke koste landingen
  }
  for (const v of [6, 7, 8.5])
    for (const dx of [-0.12, 0.12]) jobs.push([`rails skævt ${g}`, 'rail.mjs', g, JSON.stringify({ v, dx })]);
  jobs.push([`ro i kroppen ${g}`, 'ro.mjs', g]);
  if (g === 'ski') jobs.push(['arme lange og løse ski', 'arme.mjs', g, 'v']); // lange arme, der svinger med højre pind
  if (g === 'ski') jobs.push(['kamera lige bagved ski', 'bagved.mjs']);
  // tuck og strakt i luften. fold.mjs holder selv sine krav, så hver linje her skal være i orden
  if (g === 'ski')
    for (const d of ['flip', 'spin', 'aerlig', 'svar', 'halvt', 'uheld', 'greb', 'sne', 'landing', 'navn', 'brug'])
      jobs.push([`fold ${d} ski`, 'fold.mjs', d, 'linjer']);
  jobs.push(
    [`stance som på fotoet ${g}`, 'stance.mjs', g],
    [`glider frit ${g}`, 'glid.mjs', g],
    [`spins lander lige ${g}`, 'lige.mjs', g],
  );
  jobs.push(
    [`grabs ${g}`, 'grabs.mjs', g],
    [`rails ${g}`, 'rail.mjs', g],
    [`sne ${g}`, 'sne.mjs', g],
    [`flow ${g}`, 'flow.mjs', g],
    [`uden styring ${g}`, 'passiv.mjs', g],
    [`stop og start ${g}`, 'staa.mjs', g],
    [`tasten holdt nede ${g}`, 'hold.mjs', g],
    [`hurtige sving ${g}`, 'vrik.mjs', g],
    [`knapper ${g}`, 'knapper.mjs', g],
  );
}
// --gear=ski kører alle prøver, men kun på ski (og dem, der ikke har noget udstyr)
const gear = process.argv.find((a) => a.startsWith('--gear='))?.slice(7),
  andet = { ski: 'board', board: 'ski' }[gear];
if (gear) jobs.splice(0, jobs.length, ...jobs.filter((j) => andet && !j.includes(andet)));
let i = 0;
const t0 = Date.now();
// --kun=halve,kast kører kun de prøver, hvis navn begynder sådan
const kun = process.argv
  .find((a) => a.startsWith('--kun='))
  ?.slice(6)
  .split(',');
if (kun) jobs.splice(0, jobs.length, ...jobs.filter((j) => kun.some((k) => j[0].startsWith(k))));
// --del=2/4 kører hver fjerde gruppe, så GitHub kan dele prøverne mellem fire maskiner. En gruppe deles aldrig, for kravet gælder hele gruppen
const del = process.argv
  .find((a) => a.startsWith('--del='))
  ?.slice(6)
  .split('/')
  .map(Number);
if (del) {
  const navne = [...new Set(jobs.map((j) => j[0]))];
  jobs.splice(0, jobs.length, ...jobs.filter((j) => navne.indexOf(j[0]) % del[1] === del[0] - 1));
}
await Promise.all(
  Array.from({ length: Math.min(8, availableParallelism()) }, async () => {
    while (i < jobs.length) {
      const [k, ...a] = jobs[i++],
        o = await node(...a);
      const r = (res[k] ??= { ok: 0, n: 0, tekst: [] });
      if (/FEJL/.test(o)) {
        r.n++;
        r.tekst.push((o.match(/\w*Error: .*/) ?? [o.slice(-120)])[0]);
        continue;
      }
      if (/^hånden/.test(k)) {
        const m = o.match(/fat (\d+)\/(\d+) .*landet (\d+)\/(\d+)/),
          q = (res[k.replace('hånden når skien', 'landet med grab')] ??= { ok: 0, n: 0, tekst: [] });
        r.ok += +m[1];
        r.n += +m[2];
        q.ok += +m[3];
        q.n += +m[4];
        r.tekst.push((o.match(/tid til fat.*?tiden/) ?? [''])[0]);
      } else if (/^kast|^halve/.test(k))
        for (const l of o.trim().split('\n')) {
          r.n++;
          if (/LANDET/.test(l)) r.ok++;
          else r.tekst.push(l.slice(0, 60));
        }
      else if (
        /^grabs|^rails|^pudder|^uden|^stop|^tasten|^hurtige|^knapper|^tøj|^ro |^park|^arme|^stance|^glider|^spins/.test(
          k,
        )
      ) {
        const m = /^hurtige/.test(k) ? o.match(/: (\d+)\/(\d+)/) : o.match(/(\d+)\/(\d+)\s*$/);
        r.ok += +m[1];
        r.n += +m[2];
        for (const l of o.split('\n'))
          if (/STYRT|stoppede aldrig|^NEJ|^ +\d+ × /.test(l)) r.tekst.push(l.slice(0, 160));
      } else
        for (const l of o.trim().split('\n')) {
          if (/styrt  /.test(l)) continue;
          r.n++;
          if (!/STYRT/.test(l)) r.ok++;
          else r.tekst.push(l.slice(0, 80));
        }
    }
  }),
);
// park rail luft: lige på røret og ved siden af det skal passe hver gang. Det er kast på 90 og 270 ned på røret, der trækker ned
const krav = {
  'park rail forbi ski': 0.98,
  'park rail vaek ski': 0.98,
  'park rail sigter ski': 0.95,
  'park rail vinkel ski': 0.9,
  'park rail pind ski': 0.9,
  'park rail kast ski': 0.93,
  'park rail af ski': 0.95,
  'park rail pop ski': 0.93,
  'park rail ende ski': 0.9,
  'park rail luft ski': 0.85,
  'park kast ned på rør ski': 0.97,
  'park railnavne ski': 0.95,
  'park tricknavne ski': 1,
  'park tricknavne i kast ski': 0.95,
  'park ind i siden af rail ski': 1,
  'park faste rails ski': 0.99,
  'park fast sne ski': 0.98,
  'park rail nul ski': 0.85,
  'park uden styring ski': 0.95,
  'park hop ski': 0.96,
  'park hop til rør ski': 0.95,
  'park knuckle huck ski': 0.93,
  'park rails ski': 0.95,
  'park hældning ski': 0.994,
  'park bjerg ned ski': 1,
  'park bjerg bredde ski': 0.97,
  'park bjerg rails ski': 0.98,
  'park glatte sider ski': 1,
  'park med tomlerne ski': 0.9,
  'hånden når skien ski': 0.88,
  'hånden når skien board': 0.88,
  'landet med grab ski': 0.88,
  'grabs holdes ski': 0.87,
  'grabs ved korte tryk ski': 0.88,
  'grabs korte i flips ski': 0.9,
  'grabs med begge hænder ski': 0.91, // de to, der mangler, er dobbelte greb i en cork
  'landet med grab board': 0.88,
  'rails skævt ski': 0.95,
  'rails skævt board': 0.95,
  'kast ski': 0.9,
  'kast board': 0.87,
  'halve ski': 0.95,
  'halve board': 0.88,
  'grabs ski': 0.92,
  'grabs board': 0.92,
  'rails ski': 1,
  'rails board': 1,
  'sne ski': 1,
  pudder: 0.87,
  'sne board': 1,
  'flow ski': 1,
  'flow board': 1,
  'uden styring ski': 0.9,
  'uden styring board': 0.9,
  'stop og start ski': 0.85,
  'stop og start board': 0.85,
  'tasten holdt nede ski': 0.9,
  'tasten holdt nede board': 0.9,
  'hurtige sving ski': 0.85,
  'hårde sving ski': 31 / 32,
  'hurtige sving board': 0.93,
  'knapper ski': 0.9,
  'knapper board': 0.85,
};
// butters: 50 af 52 spins på parkski og 85 % på de andre, 75 % ud over kanten, press på mindst 6 af 7 rails og 90 % holder. Sidestabiliteten i `skub`, halerne op ad hoppet i `hop` og luften efter et slip i `pop` skal være 100 %. Poppet fra enden (`smaeld`) skal lykkes i 92 %
for (const [d, k] of Object.entries({
  form: 1,
  holder: 0.9,
  skub: 1,
  baglaens: 0.9,
  skift: 0.9,
  drej: 0.9,
  rod: 1,
  spin: 50 / 52,
  smaeld: 0.92,
  'spin blød og hård': 0.85,
  kant: 0.75,
  hop: 1,
  pop: 1,
  rail: 0.857,
  skraa: 1,
}))
  krav[`butter ${d} ski`] = k;
// Blev ingen prøver kørt, er intet målt. Det må aldrig ligne et grønt svar
const tom = !Object.keys(res).length;
if (tom)
  console.log(
    `FEJL ingen prøver passer til ${process.argv.slice(2).join(' ') || 'kaldet'}. --kun= er begyndelsen af prøvens navn (fx --kun=butter,kast), og --gear= er ski eller board`,
  );
// Kendte fejl: så mange starter fra mærket går galt i dag, når tyngden er skruet langt ned eller op. De vises som KENDT, og går der flere galt, er prøven rød.
// Tyngde 4: 120 km/t 15 m før XXXL letter han et øjeblik, og det gør én, der kommer kørende, også (trykket når 0 for begge)
// Switch ved tyngde 4: helt på tværs fra stilstand afgør 0,1 grader i retningen, om trykket når 1,4 eller 2,6 g, så den består på en Mac og fejler på GitHub.
// Han falder ikke altid til ro på løbebåndet i rolig.js inden loftet på 1 s, når højre side vender ned ad bakken. Forlæns er det det samme med retningen -90 grader, som ingen prøve har
// Switch ved tyngde 15: på tværs af bakken vipper han 0,8 rad/s mod kravet 0,8 (forlæns 0,5-0,6). Switch vipper ca. 1,5 gange så meget også i en almindelig start, og mærkets start fordobler det i begge stillinger
// Spin med Safety ned på det store rør i den lille park ligger på vippen: han når 426 og 581 grader, hvor røret kræver 450 og 540 eller 630, og om han vælter bagefter, skifter med de kast,
// der er kørt før i samme proces. På 120 skæve spins med greb ned på rørene lander 104 (107, før grebene blev holdt hele vejen)
const kendt = {
  'park hop til rør ski': 2,
  'mærket, tyngde 4 ski': 2,
  'mærket, tyngde 15 ski': 3,
  'mærket switch, tyngde 4 ski': 2,
  'mærket switch, tyngde 15 ski': 4,
};
let bad = tom ? 1 : 0;
for (const [k, r] of Object.entries(res)) {
  const ok = r.ok / r.n >= (krav[k] ?? 1),
    gl = !ok && r.n - r.ok <= (kendt[k] ?? 0);
  if (!ok && !gl) bad++;
  console.log(
    `${ok ? 'OK  ' : gl ? 'KENDT' : 'FEJL'} ${k.padEnd(24)} ${r.ok}/${r.n}${process.argv.includes('-v') ? '\n     ' + r.tekst.join('\n     ') : ''}`,
  );
}
console.log(`${bad ? bad + ' under kravet' : 'alt over kravet'} på ${((Date.now() - t0) / 1000).toFixed(0)} s`);
process.exitCode = bad ? 1 : 0;
