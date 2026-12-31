import {
  BoxGeometry,
  BufferAttribute,
  CanvasTexture,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { krabbe } from './logo.js';

/**
 * Liftkortet, der dingler i en snor fra bukselommen. Det svinger med i spins, blafrer lidt i farten og lægger sig op ad låret igen.
 * Kortet er ét pendul, regnet i samme faldende system som tøjet (cloth.js), og det hænger i et punkt på selve buksestoffet. Det koster under 0,01 ms pr. billede.
 */
const SNOR = 0.085,
  B = 0.054,
  H = 0.086,
  R = SNOR + H / 2,
  UDE = 0.017, // så langt uden for det grove net ligger kortet: folderne på det fine net når 24 mm ud, men sjældent netop dér
  _x = new Vector3(),
  _y = new Vector3(),
  _z = new Vector3(),
  _n = new Vector3();

let form = null,
  billede = null;
function tegning() {
  if (billede) return billede;
  const c = document.createElement('canvas');
  c.width = 216;
  c.height = 344;
  const g = c.getContext('2d');
  g.fillStyle = '#eceae4';
  g.fillRect(0, 0, 216, 344);
  g.fillStyle = '#d8452b';
  g.fillRect(0, 0, 216, 128);
  g.fillStyle = '#23262b';
  g.beginPath();
  g.roundRect(82, 12, 52, 13, 6);
  g.fill();
  krabbe(g, 108, 76, 84, '#f4efe6');
  g.fillStyle = '#23262b';
  g.textAlign = 'center';
  g.font = '900 25px "Archivo Black","Arial Black",sans-serif';
  g.fillText('CRAB PARK', 108, 164);
  g.font = '700 19px Arial,sans-serif';
  g.fillText('SEASON PASS', 108, 190);
  let s = 9;
  for (let x = 26; x < 190;) {
    s = (s * 16807) % 2147483647;
    const b = 2 + (s % 3) * 2;
    g.fillRect(x, 214, b, 74);
    x += b + 3 + (s % 5);
  }
  g.fillStyle = '#8a8d90';
  g.fillRect(26, 304, 118, 7);
  billede = new CanvasTexture(c);
  billede.colorSpace = SRGBColorSpace;
  billede.anisotropy = 8;
  return billede;
}
function geometri() {
  if (form) return form;
  const lys = (g, v, uv) => {
      const n = g.attributes.position.count;
      g.setAttribute('color', new BufferAttribute(new Float32Array(n * 3).fill(v), 3));
      if (uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(n * 2).fill(uv), 2));
      return g;
    },
    kort = lys(new BoxGeometry(B, H, 0.0014).translate(0, -R, 0), 1),
    snor = lys(new BoxGeometry(0.0022, SNOR + 0.006, 0.0022).translate(0, -SNOR / 2, 0), 0.035, 0.05),
    klemme = lys(new BoxGeometry(0.012, 0.016, 0.006).translate(0, -SNOR + 0.002, 0), 0.05, 0.05);
  return (form = mergeGeometries([kort, snor, klemme]));
}

export class Liftkort {
  /** bukser = buksernes Garment, k = kroppens størrelse i forhold til en på 1,75 m. */
  constructor(bukser, k = 1) {
    this.G = bukser;
    this.net = new Mesh(
      geometri(),
      (this.mat = new MeshStandardMaterial({ map: tegning(), vertexColors: true, roughness: 0.32 })),
    );
    this.net.castShadow = this.net.receiveShadow = true;
    this.net.matrixAutoUpdate = false;
    this.net.frustumCulled = false;
    // hvor det sidder fast, og de punkter på låret, kortet kan røre
    const P = bukser.rest,
      her = [0.17 * k, -0.075 * k, 0.075 * k];
    let bedst = 1e9;
    this.fast = 0;
    const lår = [];
    for (let i = 0; i < bukser.n; i++) {
      const [x, y, z] = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]],
        d = (x - her[0]) ** 2 + (y - her[1]) ** 2 + (z - her[2]) ** 2;
      if (d < bedst) [bedst, this.fast] = [d, i];
      if (x > 0.05 * k && y > -0.4 * k && y < 0 && z > -0.12 * k) lår.push(i);
    }
    this.lår = Int32Array.from(lår);
    this.p = new Vector3(0, -R, 0); // kortets midte set fra det punkt, det hænger i
    this.v = new Vector3();
    this.ud = new Vector3(1, 0, 0);
    this.m = new Matrix4();
    this.frisk = true;
  }
  /** env som i Garment.step. */
  step(dt, { g, air, com }) {
    const X = this.G.x,
      N = this.G.K.un,
      { p, v, lår } = this,
      f = this.fast * 3,
      n = this.frisk ? 60 : dt > 0 ? 2 : 0,
      h = this.frisk ? 1 / 60 : dt / 2;
    if (this.frisk) {
      p.set(0, -R, 0);
      v.set(0, 0, 0);
    }
    this.frisk = false;
    // det nærmeste punkt på låret, og hvilken vej stoffet vender dér
    let b = 1e9,
      j = f;
    for (const i of lår) {
      const a = i * 3,
        d = (X[a] - X[f] - p.x) ** 2 + (X[a + 1] - X[f + 1] - p.y) ** 2 + (X[a + 2] - X[f + 2] - p.z) ** 2;
      if (d < b) [b, j] = [d, a];
    }
    _n.set(N[j], N[j + 1], N[j + 2]).normalize();
    for (let i = 0; i < n; i++) {
      v.x += (g[0] + (air[0] - v.x) * 0.9) * h;
      v.y += (g[1] + (air[1] - v.y) * 0.9) * h;
      v.z += (g[2] + (air[2] - v.z) * 0.9) * h;
      _x.copy(p);
      p.addScaledVector(v, h);
      const ind =
        UDE - ((p.x + X[f] - X[j]) * _n.x + (p.y + X[f + 1] - X[j + 1]) * _n.y + (p.z + X[f + 2] - X[j + 2]) * _n.z);
      if (ind > 0) p.addScaledVector(_n, Math.min(ind, 0.05));
      p.setLength(R);
      v.copy(p)
        .sub(_x)
        .divideScalar(h)
        .multiplyScalar(ind > 0 ? 0.9 : 0.985); // stoffet bremser
    }
    this.ud.lerp(_n, this.ud.dot(_n) > -0.5 ? 1 - Math.exp(-dt * 9) : 1).normalize();
    // fladen vender ud fra låret, og snoren peger op mod lommen
    _y.copy(p).multiplyScalar(-1 / R);
    _z.copy(this.ud).addScaledVector(_y, -this.ud.dot(_y));
    if (_z.lengthSq() < 1e-4) _z.set(_y.y, -_y.x, 0);
    _z.normalize();
    _x.crossVectors(_y, _z);
    this.net.matrix
      .makeBasis(_x, _y, _z)
      .setPosition(
        com[0] + X[f] + N[f] * 0.012,
        com[1] + X[f + 1] + N[f + 1] * 0.012,
        com[2] + X[f + 2] + N[f + 2] * 0.012,
      );
    this.net.matrixWorldNeedsUpdate = true;
  }
}
