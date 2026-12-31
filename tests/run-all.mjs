// Alle prøver: fysikken i Node, så bygges den færdige fil, og så køres det rigtige spil i Chrome fra den fil.
// npm test              kun ski, for snowboardet er sat på pause
// npm test -- --board    også snowboardet
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const bræt = process.argv.includes('--board'),
  ski = bræt ? [] : ['--gear=ski'];
const rod = fileURLToPath(new URL('..', import.meta.url)),
  trin = [
    ['Fysik', ['tests/sim/run.mjs', '-v', ...ski]],
    ['Tilfældige knapper, ski', ['tests/sim/abe.mjs', 'ski', '4', '5']],
    ['Nye spil med vilde knapper', ['tests/sim/frisk.mjs', '6']],
    ['Tomler på glas mod controller', ['tests/sim/tommel.mjs', '6']],
    ['Pakker til de andre spillere', ['tests/sim/pakke.mjs']],
    ...(bræt ? [['Tilfældige knapper, snowboard', ['tests/sim/abe.mjs', 'board', '4', '5']]] : []),
    ['Byg', ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'error']],
    ['Stave', ['tests/stave.mjs']],
    ['Ny spiller', ['tests/ny.mjs']],
    ['Telefon', ['tests/mobil.mjs']],
    ['PS4-controller', ['tests/ps4.mjs', '--bygget']],
    ['Look og egne shaders', ['tests/film.mjs', '--bygget']],
    ['Urban film i replay', ['tests/urban.mjs', '--bygget']],
    ['Navn, mærke og gemte valg', ['tests/crabpark.mjs']],
    ['Tøjmenuen', ['tests/toejmenu.mjs']],
    ['Valg gemt i ældre udgaver', ['tests/migrering.mjs']],
    ['Greb uden hak', ['tests/grebtid.mjs']],
    ['Lyd', ['tests/lyd.mjs']],
    ['Læk ved skift af tøj, udstyr og lys', ['tests/laek.mjs']],
    ['Chatten uden net', ['tests/chat.mjs']],
    ['De andre spillere uden net', ['tests/andrefalsk.mjs']],
    ['To browsere i et prøverum (kræver net)', ['tests/andre.mjs']],
    ['Presset maskine', ['tests/presset.mjs', 'nat']],
    ['Kortet i Chrome', ['tests/kort.mjs']],
    ['Den lille park i Chrome', ['tests/park.mjs', '--bygget']],
    ['Spillet i Chrome', ['tests/spil.mjs', '--bygget', ...ski]],
  ];
let fejl = 0;
for (const [navn, a] of trin) {
  console.log(`\n=== ${navn}`);
  const r = spawnSync(process.execPath, a, { cwd: rod, stdio: 'inherit' });
  if (r.status) {
    fejl++;
    console.log(`--- ${navn}: FEJL`);
  }
}
console.log(fejl ? `\n${fejl} trin fejlede` : '\nAlt er bestået');
process.exitCode = fejl ? 1 : 0;
