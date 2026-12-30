// Viser den byggede mappe for simulatoren, med målefilen sat ind, og skriver det ud, siden melder. Kun på denne Mac.
// node server.mjs <port> <mappe> <målefil>     RUM=navn foran giver et prøverum med andre spillere. Uden er man alene, så prøven aldrig kommer ind i det rigtige
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
const [, , port, mappe, maal] = process.argv,
  rum = `<script>history.replaceState(null, '', '?rum=${encodeURIComponent(process.env.RUM ?? '')}');</script>`,
  TYPE = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
createServer((q, r) => {
  const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (q.method === 'POST' && p === '/log') {
    let b = '';
    q.on('data', (d) => (b += d)).on('end', () => (console.log(b), r.writeHead(204).end()));
    return;
  }
  const f = join(mappe, p === '/' ? 'index.html' : p);
  if (p.includes('..') || !existsSync(f) || !statSync(f).isFile()) return void r.writeHead(404).end();
  let d = readFileSync(f);
  if (f.endsWith('index.html'))
    d = String(d).replace('<head>', () => `<head>${rum}<script>${readFileSync(maal, 'utf8')}</script>`);
  r.writeHead(200, { 'content-type': TYPE[extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(
    d,
  );
}).listen(+port, '127.0.0.1');
