// Hvem bruger grafikkortet? Læser macOS' egen optælling pr. program, uden adgangskode. node tests/gpubrug.mjs [sekunder]
import { execFileSync } from 'node:child_process';
/** Brugt tid på grafikkortet indtil nu: Map(pid -> {navn, ns}). Tom på andre maskiner end Mac'er med Apple-chip. */
export function gpuTid() {
  const M = new Map();
  let t = '';
  try {
    t = execFileSync('/usr/sbin/ioreg', ['-r', '-w', '0', '-c', 'AGXDeviceUserClient'], {
      encoding: 'utf8',
      maxBuffer: 1 << 26,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {}
  for (const b of t.split('+-o ')) {
    const m = b.match(/"IOUserClientCreator" = "pid (\d+), ([^"]*)"/);
    if (!m) continue;
    let ns = 0;
    for (const a of b.matchAll(/"accumulatedGPUTime"=(\d+)/g)) ns += +a[1];
    const e = M.get(+m[1]) ?? { navn: m[2], ns: 0 };
    e.ns += ns;
    M.set(+m[1], e);
  }
  return M;
}
/** Andel af grafikkortets tid pr. program mellem to optællinger, største først: [{pid, navn, andel}]. */
export const andele = (a, b, sek) =>
  [...b]
    .map(([pid, e]) => ({ pid, navn: e.navn, andel: Math.max(0, e.ns - (a.get(pid)?.ns ?? 0)) / 1e9 / sek }))
    .filter((e) => e.andel > 0.005)
    .sort((x, y) => y.andel - x.andel);
export const vent = (sek) => new Promise((d) => setTimeout(d, sek * 1000));
/** Måler i nogle sekunder, hvem der bruger grafikkortet. */
export async function brug(sek = 3) {
  const a = gpuTid(),
    t = performance.now();
  await vent(sek);
  return andele(a, gpuTid(), (performance.now() - t) / 1000);
}
if (process.argv[1]?.endsWith('gpubrug.mjs'))
  for (const e of await brug(+(process.argv[2] ?? 4)))
    console.log(`${(e.andel * 100).toFixed(1).padStart(5)} %  ${e.navn} (${e.pid})`);
