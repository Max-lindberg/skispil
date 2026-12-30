import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp } from '../core/math.js';
import { slidt } from './lift.js';
import { krabbe } from './logo.js';

/**
 * Alt det, der står i den store park: sorte jibs med plader, trappen, portaler til linjerne, net i svingene, liftstationer og huset i dalen.
 * Ting med samme materiale lægges sammen i stykker på 96 m, så over hundrede rails kun koster nogle få tegnekald.
 */
const V = (x, y, z) => new Vector3(x, y, z),
  OP = V(0, 1, 0),
  STYK = 96;

/** Lægger geometri sammen efter materiale og sted. */
class Bunker {
  constructor() {
    this.m = new Map();
  }
  put(mat, g, z) {
    const k = `${mat.uuid} ${Math.floor(z / STYK)}`;
    if (!this.m.has(k)) this.m.set(k, [mat, []]);
    if (g.index) g = g.toNonIndexed();
    this.m.get(k)[1].push(g);
  }
  tegn(til) {
    for (const [mat, L] of this.m.values()) {
      const uv = L.some((g) => mat.map && g.attributes.uv);
      if (!uv) for (const g of L) g.deleteAttribute('uv');
      const o = new Mesh(mergeGeometries(L), mat);
      o.castShadow = !mat.userData.flad;
      o.receiveShadow = true;
      til.add(o);
      for (const g of L) g.dispose();
    }
    this.m.clear();
  }
}

const kasse = (w, h, d, x, y, z, ry = 0) => {
    const g = new BoxGeometry(w, h, d);
    if (ry) g.rotateY(ry);
    return g.translate(x, y, z);
  },
  geo = (p, n, uv) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
    if (n) g.setAttribute('normal', new BufferAttribute(Float32Array.from(n), 3));
    if (uv) g.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2));
    if (!n) g.computeVertexNormals();
    return g;
  };

/** Punkterne langs et rail uden dem, der ligger på en ret linje mellem naboerne. */
function hjoerner(P) {
  const ud = [P[0]];
  let a = 0;
  for (let i = 2; i < P.length; i++) {
    const A = P[a],
      B = P[i],
      d = B.clone().sub(A),
      l = d.length();
    d.divideScalar(l);
    let galt = l > 6;
    for (let k = a + 1; k < i && !galt; k++) {
      const e = P[k].clone().sub(A);
      galt = e.addScaledVector(d, -e.dot(d)).length() > 0.003;
    }
    if (galt) {
      ud.push(P[i - 1]);
      a = i - 1;
    }
  }
  ud.push(P[P.length - 1]);
  return ud;
}

/** W = World, hj = dens hjælpere: tryk (canvas til materiale), rampe (snerampen op til et rail). */
export function bygPark(W, hj) {
  const T = W.terrain,
    P = T.linjer,
    st = W.snow.uniforms.uSnow.value,
    G = new Group(),
    B = new Bunker(),
    mat = (navn, o, s) =>
      ((W.parkMat ??= {})[navn] ??= s ? slidt(new MeshStandardMaterial(o), st, s) : new MeshStandardMaterial(o)),
    M = {
      sort: mat('sort', { color: 0x121317, metalness: 0.15, roughness: 0.55 }, { slid: 0.3, rim: 0.15 }),
      top: mat('top', { color: 0x17191e, metalness: 0.2, roughness: 0.5 }, { slid: 0.5, rim: 0.04 }), // oversiden af en kasse: lange slidstriber og næsten ingen rim, ellers ligner det camouflage
      ror: mat('ror', { color: 0x2b2e34, metalness: 0.85, roughness: 0.3 }, { slid: 0.95, rim: 0.2 }),
      staal: mat('staal', { color: 0xa9b1ba, metalness: 0.95, roughness: 0.34 }, { slid: 0.7, rim: 0.25 }),
      orange: mat('orange', { color: 0xff4d14, metalness: 0.1, roughness: 0.42 }, { slid: 0.6, rim: 0.3 }),
      trae: mat('trae', { color: 0x6a4a31, roughness: 0.85 }, { slid: 0.04, rim: 0.16 }),
      beton: mat('beton', { color: 0x6c7077, roughness: 0.9 }, { slid: 0.1, rim: 0.9 }),
      sne: mat('sne', { color: 0xf2f5fa, roughness: 0.9 }),
      glas: mat('glas', { color: 0x1b2733, metalness: 0.6, roughness: 0.12, emissive: 0xffb36a, emissiveIntensity: 0 }),
    };
  W.mGlas = M.glas;
  M.glas.emissiveIntensity = W.T?.night ? 1.5 : 0.06;

  const maerkat = hj.tryk(
    'jibmaerke',
    512,
    128,
    (g) => {
      g.fillStyle = '#ff4d14';
      g.fillRect(0, 0, 512, 128);
      krabbe(g, 74, 64, 116, { krop: '#12161c', bag: '#ff4d14', oeje: '#f4f1ea' });
      g.fillStyle = '#12161c';
      g.font = '900 62px "Archivo Black", "Arial Black", sans-serif';
      g.textBaseline = 'middle';
      g.fillText('CRAB PARK', 146, 68, 344);
    },
    { roughness: 0.5 },
  );

  // ---------------------------------------------------------------------------------- jibs
  const tvaers = (P, i) => {
    const f = P[Math.min(P.length - 1, i + 1)]
      .clone()
      .sub(P[Math.max(0, i - 1)])
      .normalize();
    return { f, x: f.clone().cross(OP).normalize() };
  };
  /** Trækker et tværsnit [[u, v], …] langs P. v er højden over punktet. */
  const traek = (P, prof, z, m) => {
    const N = prof.length,
      p = [],
      R = P.map((c, i) => {
        const { f, x } = tvaers(P, i),
          y = x.clone().cross(f);
        return prof.map(([u, v]) => c.clone().addScaledVector(x, u).addScaledVector(y, v));
      }),
      t = (a, b, c) => p.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let i = 0; i < P.length - 1; i++)
      for (let j = 0; j < N; j++) {
        const k = (j + 1) % N;
        t(R[i][j], R[i + 1][j], R[i][k]);
        t(R[i][k], R[i + 1][j], R[i + 1][k]);
      }
    for (const [i, v] of [
      [0, 1],
      [P.length - 1, 0],
    ])
      for (let j = 1; j < N - 1; j++) v ? t(R[i][0], R[i][j], R[i][j + 1]) : t(R[i][0], R[i][j + 1], R[i][j]);
    B.put(m, geo(p), z);
  };
  const roer = (P, r, kv, z, m, ned = 0) => {
    const p = [],
      n = [],
      R = P.map((c, i) => {
        const { f, x } = tvaers(P, i),
          y = x.clone().cross(f);
        return Array.from({ length: kv + 1 }, (_, j) => {
          const a = (j / kv) * 6.2832,
            q = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a));
          return [c.clone().addScaledVector(y, -ned).addScaledVector(q, r), q];
        });
      }),
      t = (...L) => L.forEach(([a, b]) => (p.push(a.x, a.y, a.z), n.push(b.x, b.y, b.z)));
    for (let i = 0; i < P.length - 1; i++)
      for (let j = 0; j < kv; j++) {
        t(R[i][j], R[i + 1][j], R[i][j + 1]);
        t(R[i][j + 1], R[i + 1][j], R[i + 1][j + 1]);
      }
    for (const [i, d] of [
      [0, -1],
      [P.length - 1, 1],
    ]) {
      const { f } = tvaers(P, i),
        N = f.clone().multiplyScalar(d),
        c = [P[i].clone().addScaledVector(OP, -ned), N];
      for (let j = 0; j < kv; j++)
        d > 0 ? t(c, [R[i][j][0], N], [R[i][j + 1][0], N]) : t(c, [R[i][j + 1][0], N], [R[i][j][0], N]);
    }
    B.put(m, geo(p, n), z);
  };
  /** En lodret plade under railet, fra top meter under kanten og ned i sneen. */
  const plade = (P, b, top, z, m) => {
    const p = [],
      R = P.map((c, i) => {
        const { x } = tvaers(P, i),
          y0 = T.height(c.x, c.z, true) - 0.3,
          y1 = Math.max(y0 + 0.05, c.y - top);
        return [-1, 1].map((d) => [
          V(c.x + x.x * b * d, y1, c.z + x.z * b * d),
          V(c.x + x.x * b * d, y0, c.z + x.z * b * d),
        ]);
      }),
      t = (a, b, c) => p.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z),
      fir = (a, b, c, d) => (t(a, b, c), t(a, c, d));
    for (let i = 0; i < P.length - 1; i++) {
      const [v0, h0] = R[i],
        [v1, h1] = R[i + 1];
      fir(v0[0], v0[1], v1[1], v1[0]);
      fir(h0[0], h1[0], h1[1], h0[1]);
      fir(v0[0], v1[0], h1[0], h0[0]);
    }
    const [a, b2] = R[0],
      [c, d] = R[R.length - 1];
    fir(a[0], b2[0], b2[1], a[1]);
    fir(c[0], c[1], d[1], d[0]);
    B.put(m, geo(p), z);
  };
  /** Mærket på siden af et jib, dér hvor pladen er høj nok. */
  const maerke = (Q, b, top, z) => {
    let bedst = null;
    for (let i = 1; i < Q.length - 1; i++) {
      const c = Q[i],
        h = c.y - top - T.height(c.x, c.z, true);
      if (!bedst || h > bedst.h) bedst = { h, c, i };
    }
    if (!bedst || bedst.h < 0.26) return;
    const { f, x } = tvaers(Q, bedst.i),
      h = Math.min(0.42, bedst.h * 0.62),
      y = bedst.c.y - top - h * 0.62;
    for (const d of [-1, 1]) {
      const c = V(bedst.c.x + x.x * (b + 0.006) * d, y, bedst.c.z + x.z * (b + 0.006) * d),
        u = f.clone().multiplyScalar((d * h * 4) / 2),
        o = V(0, h / 2, 0),
        A = [
          [c.clone().sub(u).sub(o), 0, 0],
          [c.clone().add(u).sub(o), 1, 0],
          [c.clone().add(u).add(o), 1, 1],
          [c.clone().sub(u).add(o), 0, 1],
        ],
        n = x.clone().multiplyScalar(d),
        p = [],
        nn = [],
        uv = [];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        p.push(A[k][0].x, A[k][0].y, A[k][0].z);
        nn.push(n.x, n.y, n.z);
        uv.push(A[k][1], A[k][2]);
      }
      B.put(maerkat, geo(p, nn, uv), z);
    }
  };
  for (const r of T.rails) {
    if (r.rampK) hj.rampe(r.rampK);
    const Q = r.pts.map((p) => V(p.x, p.y, p.z)),
      K = hjoerner(Q),
      z = Q[0].z;
    if (r.o.trappe) {
      // gelænder: orange rør på stolper med en mørk plade imellem
      const b = r.tube ? 0.03 : r.hw * 0.7;
      if (r.tube) roer(K, r.hw, 16, z, M.orange, r.hw);
      else kassetop(K, r.hw, z);
      plade(K, b, r.tube ? 0.3 : 0.14, z, M.sort);
      for (let i = 0; i < Q.length; i += Math.round(1.5 / (r.len / Q.length))) {
        const c = Q[i],
          y0 = T.height(c.x, c.z, true) - 0.3;
        B.put(r.tube ? M.orange : M.sort, kasse(0.07, c.y - y0 - 0.1, 0.07, c.x, (c.y - 0.1 + y0) / 2, c.z), z);
      }
      maerke(Q, b, 0.3, z);
      continue;
    }
    if (r.tube) {
      roer(K, r.hw, 18, z, M.ror, r.hw);
      plade(K, 0.045, r.hw * 1.5, z, M.sort);
      maerke(Q, 0.045, r.hw * 1.6, z);
    } else {
      kassetop(K, r.hw, z);
      plade(K, r.hw * 0.86, 0.1, z, r.o.shape === 'hus' ? M.trae : M.sort); // huset er af træ
      maerke(Q, r.hw * 0.86, 0.12, z);
    }
  }
  function kassetop(K, w, z) {
    traek(
      K,
      [
        [-w + 0.03, -0.004],
        [-w + 0.03, -0.14],
        [w - 0.03, -0.14],
        [w - 0.03, -0.004],
      ],
      z,
      M.top,
    );
    for (const s of [-1, 1])
      traek(
        K,
        [
          [s * w - 0.015, 0.002],
          [s * w - 0.015, -0.055],
          [s * w + 0.015, -0.055],
          [s * w + 0.015, 0.002],
        ],
        z,
        M.staal,
      );
  }

  // ---------------------------------------------------------------------------------- trappen
  const tr = T.rails.filter((r) => r.o.trappe);
  if (tr.length) {
    const x0 = Math.min(...tr.map((r) => r.o.x)) - 2.6,
      x1 = Math.max(...tr.map((r) => r.o.x)) + 2.6,
      s0 = tr[0].o.s + tr[0].o.trappe,
      n = 17,
      l = 0.52;
    for (let i = 0; i < n; i++) {
      const s = s0 + (i + 0.5) * l,
        y = T.base((x0 + x1) / 2, s - l / 2);
      B.put(M.trae, kasse(x1 - x0, 0.5, l * 0.985, (x0 + x1) / 2, y - 0.25 + 0.012, -s), -s);
    }
    for (const x of [x0 - 0.15, x1 + 0.15]) {
      const p = [];
      for (let i = 0; i <= n; i += 3) p.push(V(x, T.base(x, s0 + i * l) + 0.12, -(s0 + i * l)));
      traek(
        p,
        [
          [-0.12, 0],
          [-0.12, -0.7],
          [0.12, -0.7],
          [0.12, 0],
        ],
        -s0,
        M.beton,
      );
    }
  }

  // ---------------------------------------------------------------------------------- portaler og flag
  const skilt = (txt, under, farve, b, h) =>
    hj.tryk(
      `portal ${txt}`,
      1024,
      Math.round((1024 * h) / b),
      (g) => {
        const H = Math.round((1024 * h) / b);
        g.fillStyle = '#12161c';
        g.fillRect(0, 0, 1024, H);
        g.fillStyle = farve;
        g.fillRect(0, 0, 26, H);
        g.fillRect(998, 0, 26, H);
        krabbe(g, 120, H / 2, H * 0.98, { krop: farve, bag: '#12161c', oeje: '#f4f1ea' });
        g.fillStyle = '#f4f1ea';
        g.font = `900 ${H * 0.5}px "Archivo Black", "Arial Black", sans-serif`;
        g.textBaseline = 'middle';
        g.fillText(txt.toUpperCase(), 224, H * 0.42, 750);
        g.fillStyle = farve;
        g.font = `600 ${H * 0.2}px "Archivo Variable", Arial, sans-serif`;
        g.fillText(under.toUpperCase(), 228, H * 0.8, 740);
      },
      { roughness: 0.65 },
    );
  P.L.forEach((l, k) => {
    const s = 47,
      x = P.midte(k, s),
      y = T.base(x, s),
      b = 9.5;
    for (const d of [-1, 1]) {
      const px = x + d * (b / 2 + 0.2);
      B.put(M.sort, kasse(0.2, 6.6, 0.2, px, T.base(px, s) + 3, -s), -s);
    }
    const m = skilt(l.navn, l.o.niveau ?? '', l.o.farve ?? '#ff4d14', b, 1.55),
      f = new Mesh(new PlaneGeometry(b, 1.55), m),
      bag = new Mesh(new PlaneGeometry(b, 1.55), m);
    f.position.set(x, y + 5.5, -s + 0.06);
    bag.position.set(x, y + 5.5, -s - 0.06);
    bag.rotation.y = Math.PI;
    f.castShadow = true;
    G.add(f, bag);
  });

  // pistepæle langs hver linje, i linjens farve
  const pael = new CylinderGeometry(0.02, 0.02, 1.7, 6).translate(0, 0.85, 0),
    top = new CylinderGeometry(0.03, 0.03, 0.4, 6).translate(0, 1.55, 0),
    Mx = new Matrix4(),
    pl = [];
  P.L.forEach((l, k) => {
    const L = [];
    for (let s = 60; s < T.map.samles; s += 15)
      for (const d of [-1, 1]) {
        const x = P.midte(k, s) + d * (P.bredde(k, s) + 0.5);
        L.push([x, T.base(x, s), -s]);
      }
    pl.push(...L);
    const t = new InstancedMesh(
      top,
      mat(`flag ${l.o.farve}`, { color: l.o.farve ?? '#ff4d14', roughness: 0.55 }),
      L.length,
    );
    L.forEach((q, i) => t.setMatrixAt(i, Mx.makeTranslation(...q)));
    t.castShadow = true;
    t.computeBoundingSphere();
    G.add(t);
  });
  const pi = new InstancedMesh(pael, M.sort, pl.length);
  pl.forEach((q, i) => pi.setMatrixAt(i, Mx.makeTranslation(...q)));
  pi.castShadow = true;
  pi.computeBoundingSphere();
  G.add(pi);

  // ---------------------------------------------------------------------------------- net
  const netMat = hj.tryk(
    'net',
    256,
    256,
    (g) => {
      g.clearRect(0, 0, 256, 256);
      g.strokeStyle = '#ff4a12';
      g.lineWidth = 7;
      for (let i = -8; i <= 16; i++) {
        g.beginPath();
        g.moveTo(i * 32, 0);
        g.lineTo(i * 32 + 128, 256);
        g.moveTo(i * 32 + 128, 0);
        g.lineTo(i * 32, 256);
        g.stroke();
      }
      g.lineWidth = 16;
      g.beginPath();
      g.moveTo(0, 6);
      g.lineTo(256, 6);
      g.moveTo(0, 250);
      g.lineTo(256, 250);
      g.stroke();
    },
    { alphaTest: 0.35, side: DoubleSide, roughness: 0.7 },
  );
  netMat.map.wrapS = 1000;
  /** Et net gennem punkterne [x, s]. */
  const net = (L, h = 1.5) => {
    const p = [],
      n = [],
      uv = [];
    let u = 0;
    for (let i = 0; i < L.length; i++) {
      const [x, s] = L[i],
        y = T.height(x, -s) + T.powder(x, -s) * 0.7;
      B.put(M.sort, kasse(0.05, h + 0.6, 0.05, x, y + h / 2, -s), -s);
      if (!i) continue;
      const [a, b] = L[i - 1],
        ya = T.height(a, -b) + T.powder(a, -b) * 0.7,
        l = Math.hypot(x - a, s - b),
        nx = -(s - b) / l,
        nz = -(x - a) / l,
        k = [
          [a, ya + 0.12, -b, u, 0],
          [x, y + 0.12, -s, u + l / h, 0],
          [x, y + h, -s, u + l / h, 1],
          [a, ya + h, -b, u, 1],
        ];
      for (const q of [0, 1, 2, 0, 2, 3]) {
        p.push(k[q][0], k[q][1], k[q][2]);
        n.push(nx, 0, nz);
        uv.push(k[q][3], k[q][4]);
      }
      u += l / h;
    }
    B.put(netMat, geo(p, n, uv), -L[0][1]);
  };
  // i ydersiden af hvert sving
  P.L.forEach((l, k) => {
    let L = [];
    for (let s = 130; s < T.map.samles - 40; s += 4) {
      const b = l.K[Math.round(s) + 120];
      if (Math.abs(b) > 0.05) L.push([P.midte(k, s) - Math.sign(b) * (P.bredde(k, s) + 1.6), s]);
      else if (L.length) {
        if (L.length > 4) net(L);
        L = [];
      }
      if (L.length > 1 && Math.abs(L[L.length - 1][0] - L[L.length - 2][0]) > 6) {
        const q = L.pop();
        if (L.length > 4) net(L);
        L = [q];
      }
    }
    // og på dækket langs halfpipen
    if (l.pipe) {
      const { s0, s1, top } = l.pipe;
      for (const d of [-1, 1])
        net(
          Array.from({ length: 12 }, (_, i) => [P.midte(k, s0 + 20) + d * (top + 2.6), lerp(s0 + 14, s1 - 4, i / 11)]),
          1.1,
        );
    }
  });
  // målområdet foran huset
  const E = T.len;
  net(
    Array.from({ length: 34 }, (_, i) => [-66 + i * 4, E - 26 + 3 * Math.sin(i * 0.2)]),
    1.3,
  );

  // ---------------------------------------------------------------------------------- bygninger
  const flade = (txt, b, h, farve = '#ff4d14', bund = '#12161c') =>
    hj.tryk(
      `facade ${txt}`,
      2048,
      Math.round((2048 * h) / b),
      (g) => {
        const H = Math.round((2048 * h) / b);
        g.fillStyle = bund;
        g.fillRect(0, 0, 2048, H);
        g.fillStyle = farve;
        g.font = `900 ${H * 0.62}px "Archivo Black", "Arial Black", sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(txt, 1024 + H * 0.4, H * 0.54, 1700);
        const w = Math.min(1700, g.measureText(txt).width);
        krabbe(g, 1024 + H * 0.4 - w / 2 - H * 0.6, H / 2, H * 0.94, farve);
      },
      { roughness: 0.6 },
    );
  /** Et hus. Forsiden vender op ad bakken, mod dem der kommer kørende. */
  const hus = (x, s, b, h, d, txt) => {
    const y = T.base(x, s),
      z = -s;
    B.put(M.sort, kasse(b, h, d, x, y + h / 2 - 0.6, z - d / 2), z);
    B.put(M.sne, kasse(b + 2.2, 0.5, d + 3, x, y + h - 0.1, z - d / 2 + 0.6), z);
    B.put(M.trae, kasse(b + 1.8, 0.34, d + 2.6, x, y + h - 0.52, z - d / 2 + 0.6), z);
    // glas i hele forsiden med sprosser
    B.put(M.glas, kasse(b * 0.7, h * 0.56, 0.1, x + b * 0.1, y + h * 0.36, z + 0.05), z);
    const n = Math.round((b * 0.7) / 1.7);
    for (let i = 0; i <= n; i++)
      B.put(M.sort, kasse(0.09, h * 0.58, 0.16, x + b * 0.1 - b * 0.35 + (b * 0.7 * i) / n, y + h * 0.36, z + 0.09), z);
    B.put(M.sort, kasse(b * 0.7, 0.09, 0.16, x + b * 0.1, y + h * 0.36, z + 0.09), z);
    // terrasse og dør
    B.put(M.trae, kasse(b + 1, 0.3, 5.5, x, y + 0.02, z + 2.6), z);
    B.put(M.orange, kasse(1.5, 2.3, 0.14, x - b * 0.38, y + 1.25, z + 0.06), z);
    const sk = new Mesh(new PlaneGeometry(b * 0.72, 1.5), flade(txt, b * 0.72, 1.5));
    sk.position.set(x, y + h * 0.79, z + 0.1);
    G.add(sk);
    // sækkestole
    for (let i = 0; i < 7; i++)
      B.put(
        i % 2 ? M.orange : M.sort,
        kasse(0.9, 0.5, 0.9, x - b * 0.3 + i * b * 0.1, y + 0.42, z + 3.4 + (i % 3) * 0.6, i),
        z,
      );
  };
  hus(20, E - 12, 30, 8.4, 14, 'CRAB HOUSE');
  // liftstationerne: en sort skal med rund top
  const station = (x, s, txt, ned) => {
    const y = T.base(x, s),
      z = -s,
      q = [];
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI;
      q.push([Math.cos(a) * 5.4, 3.4 + Math.sin(a) * 3]);
    }
    const p = [],
      F = (i, zz) => [x + q[i][0], y + q[i][1], z + zz],
      t = (a, b, c) => p.push(...a, ...b, ...c),
      l = 11;
    for (let i = 0; i < 14; i++) {
      t(F(i, l / 2), F(i + 1, l / 2), F(i, -l / 2));
      t(F(i + 1, l / 2), F(i + 1, -l / 2), F(i, -l / 2));
      for (const e of [1, -1]) {
        const c = [x, y + 3.4, z + (e * l) / 2];
        e > 0 ? t(c, F(i, l / 2), F(i + 1, l / 2)) : t(c, F(i + 1, -l / 2), F(i, -l / 2));
      }
    }
    B.put(M.sort, geo(p), z);
    for (const a of [-1, 1])
      for (const b of [-1, 1]) B.put(M.beton, kasse(0.6, 4.4, 0.6, x + a * 3.2, y + 1.6, z + b * 4), z);
    B.put(M.orange, kasse(11, 0.22, l + 0.3, x, y + 3.36, z), z);
    const sk = new Mesh(new PlaneGeometry(9, 1.3), flade(txt, 9, 1.3));
    sk.position.set(x, y + 4.7, z + (l / 2 + 0.06));
    G.add(sk);
    const sk2 = sk.clone();
    sk2.position.z = z - (l / 2 + 0.06);
    sk2.rotation.y = Math.PI;
    G.add(sk2);
    // vagthytten
    B.put(M.trae, kasse(3.4, 2.8, 3.2, x + 8.6, T.base(x + 8.6, s + ned * 2) + 1.2, z - ned * 2), z);
    B.put(M.sne, kasse(3.9, 0.35, 3.7, x + 8.6, T.base(x + 8.6, s + ned * 2) + 2.75, z - ned * 2), z);
    B.put(M.glas, kasse(2.4, 1, 0.1, x + 8.6, T.base(x + 8.6, s + ned * 2) + 1.7, z - ned * 2 + 1.62), z);
  };
  station(T.liftX, -26, 'CRAB LIFT', 1);
  station(T.liftX, E - 34, 'CRAB LIFT', -1);

  B.tegn(G);
  W.course.add(G);
  return G;
}

/** Samler alle løse sneklumper (ramper, afsæt og linjer) i stykker, så hver kun koster ét tegnekald pr. 96 m. */
export function samlSne(course, mater) {
  const L = new Map();
  for (const o of [...course.children]) {
    if (!o.isMesh || o.isInstancedMesh || !mater.includes(o.material) || o.geometry.index === null) continue;
    o.geometry.computeBoundingBox();
    const b = o.geometry.boundingBox,
      k = `${o.material.uuid} ${Math.floor((b.min.z + b.max.z) / 2 / STYK)} ${Math.floor((b.min.x + b.max.x) / 2 / 60)}`;
    if (!L.has(k)) L.set(k, []);
    L.get(k).push(o);
  }
  for (const M of L.values()) {
    if (M.length < 2) continue;
    const o = new Mesh(mergeGeometries(M.map((q) => q.geometry)), M[0].material);
    o.castShadow = M[0].castShadow;
    o.receiveShadow = true;
    for (const q of M) {
      course.remove(q);
      q.geometry.dispose();
    }
    course.add(o);
  }
}
