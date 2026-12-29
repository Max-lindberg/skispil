// Oversætter tøjets regnekerne (src/render/cloth.c) til WebAssembly og lægger den i src/render/cloth-kernel.js. Skal kun køres, når cloth.c er ændret.
// Kræver Homebrews LLVM (brew install llvm). npm run kerne
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
const rod = new URL('..', import.meta.url).pathname,
  kilde = rod + 'src/render/cloth.c',
  obj = mkdtempSync(tmpdir() + '/kerne-') + '/cloth.o';
execFileSync(
  process.env.CLANG ?? '/opt/homebrew/opt/llvm/bin/clang',
  [
    '--target=wasm32',
    '-O3',
    '-msimd128',
    '-mbulk-memory',
    '-ffast-math',
    '-ffreestanding',
    '-fno-builtin',
    '-nostdlib',
    '-Wall',
    '-Wno-unused-function',
    '-c',
    kilde,
    '-o',
    obj,
  ],
  { stdio: 'inherit' },
);
// En objektfil er allerede et gyldigt modul. Den mangler kun listen over, hvad der kan kaldes udefra. Navnene står i afsnittet "linking".
const o = readFileSync(obj),
  dele = [],
  eks = [];
let p = 8;
const tal = () => {
    let r = 0,
      s = 0,
      b;
    do {
      b = o[p++];
      r |= (b & 127) << s;
      s += 7;
    } while (b & 128);
    return r >>> 0;
  },
  tekst = () => {
    const n = tal();
    p += n;
    return o.toString('utf8', p - n, p);
  },
  leb = (x) => {
    const r = [];
    do {
      r.push((x & 127) | (x > 127 ? 128 : 0));
      x >>>= 7;
    } while (x);
    return r;
  };
while (p < o.length) {
  const id = o[p++],
    n = tal(),
    slut = p + n;
  if (id) dele.push([id, [...o.subarray(p, slut)]]);
  else if (tekst() === 'linking') {
    tal();
    while (p < slut) {
      const type = o[p++],
        n2 = tal(),
        s2 = p + n2;
      if (type === 8)
        for (let i = tal(); i > 0; i--) {
          const slags = o[p++],
            flag = tal();
          if (slags === 1) {
            tekst();
            if (!(flag & 16)) {
              tal();
              tal();
              tal();
            }
            throw new Error('kernen må ikke have faste data: ' + kilde);
          }
          const nr = tal();
          if (slags !== 3 && (!(flag & 16) || flag & 64)) {
            const navn = tekst();
            if (slags === 0 && !(flag & 18)) eks.push([navn, nr]);
          }
        }
      p = s2;
    }
  }
  p = slut;
}
const liste = [
    ...leb(eks.length),
    ...eks.flatMap(([navn, nr]) => [...leb(navn.length), ...Buffer.from(navn), 0, ...leb(nr)]),
  ],
  efter = dele.findIndex(([id]) => id > 7);
dele.splice(efter, 0, [7, liste]);
const ud = Buffer.from([...o.subarray(0, 8), ...dele.flatMap(([id, d]) => [id, ...leb(d.length), ...d])]),
  M = new WebAssembly.Module(ud);
const fremmed = WebAssembly.Module.imports(M).filter(
  (x) => !['__linear_memory', '__indirect_function_table'].includes(x.name),
);
if (fremmed.length) throw new Error('kernen bruger noget, cloth.js ikke giver den: ' + fremmed.map((x) => x.name));
const felt = readFileSync(kilde, 'utf8')
  .match(/typedef struct \{([^}]*)\} K;/)[1]
  .match(/\w+(?=;)/g);
writeFileSync(
  rod + 'src/render/cloth-kernel.js',
  `// Lavet af tools/kerne.mjs ud fra cloth.c. Ret ikke her.\nexport const FELT = '${felt.join(' ')}'.split(' ');\nexport const KERNE = '${ud.toString('base64')}';\n`,
);
console.log(
  `${ud.length} byte, kan kaldes: ${WebAssembly.Module.exports(M)
    .map((x) => x.name)
    .join(', ')}, ${felt.length} felter`,
);
