import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp } from '../core/math.js';
import { krabbe } from './logo.js';
import { Driver } from './ting-sne.js';
import { mulberry } from './traeer.js';

/**
 * Det, der gør parkens ting brugte: driver om hver fod, klistermærker på ben og plader, numre på liftmasterne og wirer, der hænger.
 * Alt regnes ud fra banen (master, rails, lift), så det passer til enhver bane. `W.foedder` = [x, z, radius] for det, park.js selv har stillet op.
 */
const SAENK = 0.62; // så meget hænger wiren midt mellem to liftmaster, i meter

/** Hvor meget hænger wiren (og stolen på den) ved t fra 0 til 1 mellem to master? */
export const haeng = (t) => SAENK * 4 * t * (1 - t);

/** Liftens wirer. tw = masternes [x, y, z]. Giver én geometri. */
export function wirer(tw) {
  const L = [],
    a = new Vector3(),
    b = new Vector3(),
    op = new Vector3(0, 1, 0),
    n = 6;
  for (let i = 0; i < tw.length - 1; i++)
    for (const o of [-2.4, 2.4])
      for (let k = 0; k < n; k++) {
        const P = (v, t) =>
          v.set(
            lerp(tw[i][0], tw[i + 1][0], t) + o,
            lerp(tw[i][1], tw[i + 1][1], t) + 10.4 - haeng(t),
            lerp(tw[i][2], tw[i + 1][2], t),
          );
        P(a, k / n);
        P(b, (k + 1) / n);
        const l = a.distanceTo(b),
          g = new CylinderGeometry(0.022, 0.022, l + 0.02, 5, 1, true);
        g.applyQuaternion(new Quaternion().setFromUnitVectors(op, b.clone().sub(a).normalize()));
        L.push(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2));
      }
  return mergeGeometries(L);
}

/** Et ark med 32 numre øverst og 32 klistermærker nederst. */
function ark() {
  const c = document.createElement('canvas'),
    S = 128,
    rng = mulberry(909);
  c.width = c.height = 1024;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < 32; i++) {
    const x = (i % 8) * S,
      y = Math.floor(i / 8) * S;
    g.fillStyle = '#e9e6dc';
    g.fillRect(x + 6, y + 4, S - 12, S - 8);
    g.fillStyle = '#15181c';
    g.font = '900 78px "Archivo Black", "Arial Black", sans-serif';
    g.fillText(String(i + 1), x + S / 2, y + S / 2 + 5, S - 26);
    // skruer med rust under
    for (const [a, b] of [
      [14, 12],
      [S - 14, 12],
      [14, S - 12],
      [S - 14, S - 12],
    ]) {
      g.fillStyle = 'rgba(120,58,20,.55)';
      g.fillRect(x + a - 2, y + b, 4, 10 + rng() * 22);
      g.fillStyle = '#6d7278';
      g.beginPath();
      g.arc(x + a, y + b, 4, 0, 6.3);
      g.fill();
    }
  }
  const FA = ['#ff4d14', '#12161c', '#f4f1ea', '#1f6feb', '#f4a300', '#18a558', '#e23b7a', '#7ad3f0'],
    TX = [
      'SEND IT',
      'CRAB',
      'PARK',
      'LOW KEY',
      'SLUSH',
      'KNUCKLE',
      'SWITCH',
      'SHRED',
      'PRESS',
      'BUTTER',
      'POW',
      'CLAW',
    ];
  for (let i = 0; i < 32; i++) {
    const x = (i % 8) * S + S / 2,
      y = 512 + Math.floor(i / 8) * S + S / 2,
      f = FA[i % 8],
      m = FA[(i * 3 + 1) % 8] === f ? '#f4f1ea' : FA[(i * 3 + 1) % 8];
    g.save();
    g.translate(x, y);
    g.fillStyle = f;
    g.beginPath();
    if (i % 4 === 0) g.arc(0, 0, 56, 0, 6.3);
    else if (i % 4 === 1) g.roundRect(-60, -28, 120, 56, 8);
    else if (i % 4 === 2) g.roundRect(-60, -22, 120, 44, 22);
    else g.roundRect(-44, -44, 88, 88, 10);
    g.fill();
    g.strokeStyle = '#f4f1ea';
    g.lineWidth = 4;
    g.stroke();
    if (i % 4 === 0 || i % 4 === 3) krabbe(g, 0, 0, i % 4 ? 74 : 92, m);
    else {
      g.fillStyle = m;
      g.font = '900 30px "Archivo Black", "Arial Black", sans-serif';
      g.fillText(TX[(i * 5) % TX.length], 0, 2, 104);
    }
    g.restore();
  }
  // slid: ridser og afrevne hjørner
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 150; i++) {
    g.lineWidth = 0.8 + rng() * 2;
    g.beginPath();
    const x = rng() * 1024,
      y = 512 + rng() * 512;
    g.moveTo(x, y);
    g.lineTo(x + (rng() - 0.5) * 70, y + (rng() - 0.5) * 40);
    g.stroke();
  }
  for (let i = 0; i < 32; i++) {
    g.beginPath();
    g.arc(
      (i % 8) * S + (rng() < 0.5 ? 14 : 114),
      512 + Math.floor(i / 8) * S + (rng() < 0.5 ? 40 : 90),
      rng() * 26,
      0,
      6.3,
    );
    g.fill();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return new MeshStandardMaterial({
    map: t,
    alphaTest: 0.5,
    roughness: 0.62,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
}

/** Firkanter fra arket. */
class Maerker {
  constructor() {
    this.p = [];
    this.n = [];
    this.uv = [];
  }
  /** c = midten, n = den vej, det vender (vandret), b/h = størrelse, nr = plads i arket (0-31 numre, 32-63 mærker), v = drejet på fladen */
  put(c, n, b, h, nr, v = 0) {
    const l = Math.hypot(n[0], n[2]) || 1,
      N = [n[0] / l, 0, n[2] / l],
      X = [N[2], 0, -N[0]],
      cs = Math.cos(v),
      sn = Math.sin(v),
      K = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([a, q]) => {
        const e = (a * cs * b - q * sn * h) / 2,
          y = (a * sn * b + q * cs * h) / 2;
        return [
          c[0] + X[0] * e,
          c[1] + y,
          c[2] + X[2] * e,
          ((nr % 8) + 0.5 + a * 0.49) / 8,
          1 - (Math.floor(nr / 8) + 0.5 - q * 0.49) / 8,
        ];
      });
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.p.push(K[i][0], K[i][1], K[i][2]);
      this.n.push(...N);
      this.uv.push(K[i][3], K[i][4]);
    }
  }
  tegn(til, mat) {
    if (!this.p.length) return;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(this.p), 3));
    g.setAttribute('normal', new BufferAttribute(Float32Array.from(this.n), 3));
    g.setAttribute('uv', new BufferAttribute(Float32Array.from(this.uv), 2));
    const m = new Mesh(g, mat);
    m.receiveShadow = true;
    til.add(m);
  }
}

/** Kaldes af world.js, når banen og tingene står der. */
export function pynt(W) {
  const T = W.terrain,
    lille = W.skygger.lille,
    D = new Driver(W),
    M = new Maerker(),
    rng = mulberry(3131),
    G = W.course,
    maerke = () => 32 + Math.floor(rng() * 32);
  // lysmaster: en drive om foden og et par mærker i øjenhøjde
  for (const { x, s } of T.masts) {
    D.fod(x, -s, 0.12, 1.1 + rng() * 0.9, 0.16 + rng() * 0.2);
    const y = T.base(x, s);
    for (let k = Math.floor(rng() * 3); k > 0; k--) {
      const a = rng() * 6.2832,
        h = 0.9 + rng() * 1.1,
        r = lerp(0.115, 0.065, (h + 0.05) / 9.1) + 0.004;
      M.put(
        [x + Math.sin(a) * r, y + h, -s + Math.cos(a) * r],
        [Math.sin(a), 0, Math.cos(a)],
        0.13,
        0.13,
        maerke(),
        (rng() - 0.5) * 0.7,
      );
    }
  }
  // liften: drive om betonen, nummer til begge sider
  W.liftLine.forEach(([x, y, z], i) => {
    D.fod(x, z, 0.5, 2.5 + rng() * 1.3, 0.42 + rng() * 0.25, 17);
    for (const d of [-1, 1]) M.put([x, y + 3.05, z + d * 0.335], [0, 0, d], 0.46, 0.46, i % 32);
    for (let k = 0; k < 4; k++) {
      const a = rng() * 6.2832;
      M.put(
        [x + Math.sin(a) * 0.32, y + 2.3 + rng() * 0.4, z + Math.cos(a) * 0.32],
        [Math.sin(a), 0, Math.cos(a)],
        0.15,
        0.15,
        maerke(),
        (rng() - 0.5) * 0.8,
      );
    }
  });
  // det, park.js selv har stillet op
  for (const [x, z, r, R = r * 6 + 0.5, h = 0.2] of W.foedder ?? []) D.fod(x, z, r, R, h, R > 0.7 ? 13 : 8);
  // sneen ligger op ad pladerne under railene, og siderne er fulde af mærker
  for (const r of T.rails) {
    // på stolper står hvert ben i sin egen lille drive
    if (!r.plade) for (const q of r.stolper) D.fod(q.x, q.z, 0.05, 0.5, 0.08, 8);
    if (r.o.trappe || !r.plade) continue;
    const Q = r.pts,
      n = Math.max(3, Math.round(r.len / 0.9)),
      P = Array.from({ length: n + 1 }, (_, i) => {
        const p = Q[Math.min(Q.length - 1, Math.round((i / n) * (Q.length - 1)))];
        return [p.x, p.z];
      });
    for (const d of [-1, 1]) D.vold(P, d, r.plade.b, 0.34 + rng() * 0.3, 0.085);
    for (let k = Math.floor(rng() * 4); k > 0; k--) {
      const i = 1 + Math.floor(rng() * (Q.length - 2)),
        c = Q[i],
        a = Q[i - 1],
        b = Q[i + 1],
        l = Math.hypot(b.x - a.x, b.z - a.z),
        d = rng() < 0.5 ? -1 : 1,
        N = [((a.z - b.z) / l) * d, 0, ((b.x - a.x) / l) * d],
        y1 = c.y - r.plade.top,
        fri = y1 - T.height(c.x, c.z, true);
      if (fri < 0.24) continue;
      const h = Math.min(0.17, fri * 0.6);
      M.put(
        [c.x + N[0] * (r.plade.b + 0.004), y1 - h * 0.62, c.z + N[2] * (r.plade.b + 0.004)],
        N,
        h,
        h,
        maerke(),
        (rng() - 0.5) * 0.6,
      );
    }
  }
  // brønden om træerne: i læ af grenene falder der mindre sne, og det, der falder af dem, ligger i en ring
  if (!lille)
    for (const t of W.skov.taet) {
      if (t[3] < 3 || Math.abs(t[0]) > T.half + 34) continue;
      D.fod(t[0], t[2], 0.03 * t[3], 0.2 * t[3] + 0.5, 0.035 * t[3] + 0.06, 9, true);
    }
  W.foedder = null; // den næste bane har måske ingen
  W.skov.naerved = D.tegn(G);
  const foer = G.children.length;
  M.tegn(G, (W.mMaerker ??= ark()));
  W.parkting.push(...G.children.slice(foer)); // uden master og lift ville mærkerne hænge i luften (by.js)
}
