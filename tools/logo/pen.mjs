// Pennen: hver form skrives som punkter og buer. Y peger ned som i SVG.
//   sti([x,y], bue, [x,y], bue, ...)   den sidste bue lukker formen
// En bue er:
//   0            lige
//   0.12         jævn bue. Går man med uret, buler plus udad og minus indad (andel af korden)
//   [0.12, 0.5]  bue med fylde forskudt: plus = fyldest i starten (en klo), minus = fyldest i slutningen
//   {s:[a,b]}    S-kurve: første halvdel buler a, anden b
//   {u:60, i:20} retning ud af punktet og ind i det næste i grader (0 = højre, 90 = op). Hobbys regel giver længden
//   {c:[x1,y1,x2,y2]} håndsatte kontrolpunkter
import paper from 'paper/dist/paper-core.js';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
paper.setup(new paper.Size(1000, 1000));

const R = (v) => +v.toFixed(2);
const D = Math.PI / 180;

function hobby(a, b, u, i) {
  const dx = b[0] - a[0],
    dy = -(b[1] - a[1]),
    L = Math.hypot(dx, dy),
    k = Math.atan2(dy, dx);
  const norm = (v) => Math.atan2(Math.sin(v), Math.cos(v));
  let th = u === undefined ? undefined : norm(u * D - k),
    ph = i === undefined ? undefined : norm(k - i * D);
  if (th === undefined) th = ph;
  if (ph === undefined) ph = th;
  const st = Math.sin(th),
    ct = Math.cos(th),
    sp = Math.sin(ph),
    cp = Math.cos(ph);
  const f = (s1, c1, s2, c2) =>
    (2 + Math.SQRT2 * (s1 - s2 / 16) * (s2 - s1 / 16) * (c1 - c2)) /
    (3 * (1 + 0.5 * (Math.sqrt(5) - 1) * c1 + 0.5 * (3 - Math.sqrt(5)) * c2));
  const r = Math.min(f(st, ct, sp, cp), 4 / 3) * L,
    s = Math.min(f(sp, cp, st, ct), 4 / 3) * L;
  const A = k + th,
    B = k - ph;
  return [a[0] + Math.cos(A) * r, a[1] - Math.sin(A) * r, b[0] - Math.cos(B) * s, b[1] + Math.sin(B) * s];
}

export function sti(...n) {
  if (n.length % 2) throw new Error('sti: skriv punkt, bue, punkt, bue ... (fik ' + n.length + ' led)');
  let d = `M${R(n[0][0])} ${R(n[0][1])}`;
  const m = n.length / 2;
  for (let k = 0; k < m; k++) {
    const a = n[2 * k],
      q = n[2 * k + 1],
      b = n[(2 * k + 2) % n.length];
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      nx = uy,
      ny = -ux; // venstre side i gangretningen (op, når man går mod højre)
    const at = (t, h) => [a[0] + ux * t + nx * h, a[1] + uy * t + ny * h];
    if (q === 0 || q === undefined) {
      d += k === m - 1 ? '' : `L${R(b[0])} ${R(b[1])}`;
      continue;
    }
    let c;
    if (typeof q === 'number' || Array.isArray(q)) {
      const [bu, sk] = Array.isArray(q) ? q : [q, 0],
        t = (1 / 3) * Math.max(0, 1 - (2 * bu) ** 2),
        h = bu / 0.75;
      const p1 = at(t * (1 - sk * 0.55), h * (1 + sk * 0.75)),
        p2 = at(1 - t * (1 + sk * 0.55), h * (1 - sk * 0.75));
      c = [...p1, ...p2];
    } else if (q.s) c = [...at(1 / 3, q.s[0] / 0.75), ...at(2 / 3, q.s[1] / 0.75)];
    else if (q.c) c = q.c;
    else c = hobby(a, b, q.u, q.i);
    d += `C${c.map(R).join(' ')} ${R(b[0])} ${R(b[1])}`;
  }
  return d + 'Z';
}

/** Regner en sti om punkt for punkt. Virker på M, L, C og Z med store bogstaver. */
export const flyt = (d, f) =>
  d.replace(/(-?[\d.]+(?:e-?\d+)?)[ ,]+(-?[\d.]+(?:e-?\d+)?)/g, (_, x, y) => {
    const [a, b] = f(+x, +y);
    return `${R(a)} ${R(b)}`;
  });
export const spejl = (d) => flyt(d, (x, y) => [-x, y]);
/** Drej (grader, med uret på skærmen), skalér om (cx, cy), og flyt. */
export const tf = (d, { drej = 0, sk = 1, sx = sk, sy = sk, cx = 0, cy = 0, x = 0, y = 0 }) => {
  const c = Math.cos(drej * D),
    s = Math.sin(drej * D);
  return flyt(d, (a, b) => {
    const p = (a - cx) * sx,
      q = (b - cy) * sy;
    return [cx + p * c - q * s + x, cy + p * s + q * c + y];
  });
};

// ---- lægge sammen og skære (som pathfinder i et tegneprogram)
const inn = (d) => {
  const p = new paper.CompoundPath({ pathData: Array.isArray(d) ? d.join('') : d, fillRule: 'nonzero' });
  return p;
};
/** Skriver en paper-sti med store bogstaver og én decimal, så den kan læses og rettes i hånden. */
export function ud(p, dec = 1) {
  const r = (v) => String(+v.toFixed(dec)),
    P = p.children?.length ? p.children : [p];
  let d = '';
  for (const q of P) {
    if (!q.segments?.length) continue;
    const S = q.segments,
      n = S.length;
    d += `M${r(S[0].point.x)} ${r(S[0].point.y)}`;
    for (let i = 1; i <= n; i++) {
      const a = S[i - 1],
        b = S[i % n];
      if (a.handleOut.isZero() && b.handleIn.isZero()) {
        if (i < n) d += `L${r(b.point.x)} ${r(b.point.y)}`;
      } else
        d += `C${r(a.point.x + a.handleOut.x)} ${r(a.point.y + a.handleOut.y)} ${r(b.point.x + b.handleIn.x)} ${r(b.point.y + b.handleIn.y)} ${r(b.point.x)} ${r(b.point.y)}`;
    }
    d += 'Z';
  }
  return d;
}
const op =
  (n) =>
  (a, ...L) => {
    let p = inn(a);
    for (const b of L.flat()) {
      const q = inn(b),
        r = p[n](q, { insert: false });
      p = r;
    }
    return ud(p, 2);
  };
export const saml = op('unite');
export const minus = op('subtract');
export const faelles = op('intersect');
/** Fjerner småstykker, som et snit efterlader (areal under a). */
export const rens = (d, a = 40) => {
  const p = inn(d);
  const L = (p.children?.length ? [...p.children] : [p]).filter((q) => Math.abs(q.area) >= a);
  return L.map((q) => ud(q, 2)).join('');
};
export const omrids = (d) => {
  const p = inn(d);
  let r = null;
  for (const q of p.children?.length ? [...p.children] : [p]) {
    if (Math.abs(q.area) < 1) continue;
    const c = new paper.Path({ segments: q.segments, closed: true });
    if (!c.clockwise) c.reverse();
    r = r ? r.unite(c, { insert: false }) : c;
  }
  return ud(r, 2);
};
/** Finder de skarpe spidser på et omrids: [x, y, ud-x * m, ud-y * m, ...]. m er, hvor langt en skarp kant rager ud (højst 2.5 kantbredder). */
export function spidser(d, mindst = 48, maks = 2.5) {
  const p = inn(d),
    O = [];
  for (const q of p.children?.length ? [...p.children] : [p]) {
    const S = q.segments,
      n = S.length;
    for (let i = 0; i < n; i++) {
      const a = S[(i + n - 1) % n],
        b = S[i],
        c = S[(i + 1) % n];
      const ind = (
          b.handleIn.isZero()
            ? b.point.subtract(a.handleOut.isZero() ? a.point : a.point.add(a.handleOut))
            : b.handleIn.multiply(-1)
        ).normalize(),
        u = (
          b.handleOut.isZero()
            ? (c.handleIn.isZero() ? c.point : c.point.add(c.handleIn)).subtract(b.point)
            : b.handleOut
        ).normalize();
      const kryds = ind.x * u.y - ind.y * u.x,
        drej = Math.atan2(kryds, ind.x * u.x + ind.y * u.y) * (q.clockwise ? 1 : -1);
      if (drej < mindst * D) continue; // indadgående hjørne eller næsten lige
      const m = Math.min(maks, 1 / Math.max(0.01, Math.sin((Math.PI - drej) / 2))),
        r = ind.subtract(u).normalize();
      O.push(+b.point.x.toFixed(1), +b.point.y.toFixed(1), +(r.x * m).toFixed(2), +(r.y * m).toFixed(2));
    }
  }
  return O;
}
export const kasse = (d) => {
  const b = inn(d).bounds;
  return [R(b.x), R(b.y), R(b.width), R(b.height)];
};
export const areal = (d) => Math.abs(inn(d).area);

/** Gør en form tykkere med r hele vejen rundt (til mellemrum omkring noget, der ligger foran). */
export function tyk(d, r, spids = 1.6) {
  const p = inn(d);
  let acc = null;
  for (const q of p.children?.length ? [...p.children] : [p]) {
    const c = new paper.Path({ segments: q.segments, closed: true });
    if (!c.clockwise) c.reverse();
    c.flatten(0.35);
    const P = c.segments.map((s) => s.point),
      n = P.length,
      O = [];
    for (let i = 0; i < n; i++) {
      const a = P[(i + n - 1) % n],
        b = P[i],
        e = P[(i + 1) % n],
        u = b.subtract(a).normalize(),
        v = e.subtract(b).normalize(),
        n1 = [u.y, -u.x],
        n2 = [v.y, -v.x],
        cr = u.x * v.y - u.y * v.x,
        dt = u.x * v.x + u.y * v.y;
      if (!Number.isFinite(cr)) continue;
      const mx = n1[0] + n2[0],
        my = n1[1] + n2[1],
        ml = Math.hypot(mx, my) || 1,
        l = r / Math.max(1e-3, ml / 2);
      if (cr > 0.02 && l > r * spids) {
        // skarp spids: skær den af i to punkter
        O.push(
          [b.x + n1[0] * r + u.x * r * (spids - 1), b.y + n1[1] * r + u.y * r * (spids - 1)],
          [b.x + n2[0] * r - v.x * r * (spids - 1), b.y + n2[1] * r - v.y * r * (spids - 1)],
        );
      } else O.push([b.x + (mx / ml) * Math.min(l, r * 4), b.y + (my / ml) * Math.min(l, r * 4)]);
      void dt;
    }
    let o = new paper.Path({ segments: O, closed: true });
    o.fillRule = 'nonzero';
    o = o.unite(undefined, { insert: false }) ?? o;
    acc = acc ? acc.unite(o, { insert: false }) : o;
  }
  return ud(acc, 2);
}

/** Småhuller, som en kant på r lader stå tilbage: [{ d, areal }]. De ligner snavs på tryk, så de skal fyldes ud. */
export function smaahuller(d, r, under) {
  const p = inn(tyk(d, r, 1.2)),
    O = [];
  for (const q of p.children?.length ? [...p.children] : [p])
    if (!q.clockwise && Math.abs(q.area) < under)
      O.push({
        d: ud(q, 1),
        areal: Math.round(Math.abs(q.area)),
        x: Math.round(q.bounds.center.x),
        y: Math.round(q.bounds.center.y),
      });
  return O;
}

// ---- se på det
export const g = (d, fyld = '#000', x = '') =>
  `<path d="${Array.isArray(d) ? d.join('') : d}" fill="${fyld}" fill-rule="evenodd" ${x}/>`;
export const svg = (vb, ind, w) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}"${w ? ` width="${w}" height="${R((w * vb[3]) / vb[2])}"` : ''}>${ind}</svg>`;
export function png(fil, s, w = 1200, bg) {
  mkdirSync(fil.split('/').slice(0, -1).join('/'), { recursive: true });
  const f = fil.replace(/\.png$/, '.svg');
  writeFileSync(f, s);
  execFileSync('rsvg-convert', ['-w', String(w), ...(bg ? ['-b', bg] : []), f, '-o', fil]);
  return fil;
}
export const UD = (process.env.TMPDIR ?? '/tmp') + '/crabpark-logo/'; // prøvebilleder
