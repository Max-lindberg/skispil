import { BufferAttribute, BufferGeometry, DoubleSide, MeshDepthMaterial } from 'three';
import { lerp } from '../core/math.js';
import { mulberry } from './traeer.js';

/**
 * Nettene i svingene: et orange plastnet i ruder på 6 cm, bundet til et tov øverst. Det hænger i en bue mellem pælene, buler i vinden, har revner,
 * og sneen har pakket sig fast i maskerne forneden.
 */
export function tegnNet(g) {
  const N = 1024,
    rng = mulberry(404),
    M = 24; // ruder på tværs
  g.clearRect(0, 0, N, N);
  g.lineCap = 'round';
  const d = N / M;
  for (const [farve, w, skub] of [
    ['#7c2408', 9, 2],
    ['#ff5418', 7, 0],
  ]) {
    g.strokeStyle = farve;
    g.lineWidth = w;
    for (let i = -M; i <= M * 2; i++)
      for (const s of [1, -1]) {
        g.beginPath();
        for (let y = 0; y <= N; y += d / 2) {
          const x = i * d + (s > 0 ? y : N - y) + Math.sin(y * 0.02 + i) * 3 + skub;
          y ? g.lineTo(x, y) : g.moveTo(x, y);
        }
        g.stroke();
      }
  }
  // et par masker er revet op
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 5; i++) {
    const x = 80 + rng() * (N - 160),
      y = N * (0.3 + rng() * 0.6);
    g.beginPath();
    g.ellipse(x, y, 14 + rng() * 34, 10 + rng() * 18, rng() * 3, 0, 6.3);
    g.fill();
  }
  // solen har bleget det i felter
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 26; i++) {
    const r = 60 + rng() * 170,
      x = rng() * N,
      y = rng() * N,
      q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, `rgba(255,${190 + rng() * 40},${150 + rng() * 60},${0.1 + rng() * 0.28})`);
    q.addColorStop(1, 'rgba(255,200,160,0)');
    g.fillStyle = q;
    g.fillRect(0, 0, N, N);
  }
  // sne i maskerne: tæt forneden, klatter højere oppe
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 520; i++) {
    const h = rng() ** 2.6,
      r = (1 - h * 0.6) * (4 + rng() * 15);
    g.fillStyle = `rgba(${238 + rng() * 10},${243 + rng() * 8},250,${0.75 + rng() * 0.25})`;
    g.beginPath();
    g.ellipse(rng() * N, N - 14 - h * N * 0.8, r * 1.4, r, 0, 0, 6.3);
    g.fill();
  }
  // tovet øverst og båndet forneden
  g.fillStyle = '#20242b';
  g.fillRect(0, 0, N, 20);
  g.fillStyle = '#c9ced6';
  for (let x = 0; x < N; x += 34) g.fillRect(x, 4, 15, 10);
  g.fillStyle = '#d8dee6';
  g.fillRect(0, N - 16, N, 16);
}

/** Maskerne er tyndere end et billedpunkt på afstand. Så falder de ikke ud, men bliver til et gennemsigtigt slør: hvert punkt er der en del af tiden, og udjævningen over tid samler det. */
export function netstof(m) {
  if (m.userData.dybde) return m;
  m.side = DoubleSide;
  m.alphaTest = 0;
  m.map.anisotropy = 8;
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <map_fragment>',
      '#include <map_fragment>\nif (diffuseColor.a < 0.04 + 0.92 * fract(52.9829189 * fract(dot(gl_FragCoord.xy + 13.0 * uSkDyb.w, vec2(0.06711056, 0.00583715))))) discard; diffuseColor.a = 1.0;',
    );
  };
  m.customProgramCacheKey = () => 'net';
  // skyggen er også et net og ikke en mur
  m.userData.dybde = new MeshDepthMaterial({ map: m.map, alphaHash: true, side: DoubleSide });
  m.userData.dybde.allowOverride = false;
  m.userData.dybde.colorWrite = false;
  return m;
}

/**
 * Nettet mellem pælene L = [[x, y, z], …] med højden h. Otte stykker mellem hver pæl: tovet hænger, midten buler i vinden, og bunden er trukket ned.
 * Giver geometrien. u løber videre fra stykke til stykke, så mønsteret ikke gentager sig ved hver pæl.
 */
export function netform(L, h, fro = 1) {
  const p = [],
    n = [],
    uv = [],
    rng = mulberry(Math.round(fro * 97) + 11),
    m = 8,
    R = [0, 0.33, 0.67, 1];
  let u = rng();
  for (let i = 1; i < L.length; i++) {
    const [ax, ay, az] = L[i - 1],
      [bx, by, bz] = L[i],
      l = Math.hypot(bx - ax, bz - az),
      nx = (az - bz) / l,
      nz = (bx - ax) / l,
      haeng = 0.05 + rng() * 0.09,
      bul = (rng() - 0.35) * 0.28,
      punkt = (t, r) => {
        const s = 4 * t * (1 - t),
          b = bul * s * Math.sin(Math.PI * (0.25 + r * 0.6));
        return [
          lerp(ax, bx, t) + nx * b,
          lerp(ay, by, t) + 0.02 + r * (h - 0.02) - haeng * s * (0.25 + 0.75 * r),
          lerp(az, bz, t) + nz * b,
          u + (t * l) / h,
          r,
        ];
      };
    for (let q = 0; q < m; q++)
      for (let r = 0; r < 3; r++) {
        const K = [punkt(q / m, R[r]), punkt((q + 1) / m, R[r]), punkt((q + 1) / m, R[r + 1]), punkt(q / m, R[r + 1])];
        for (const e of [0, 1, 2, 0, 2, 3]) {
          p.push(K[e][0], K[e][1], K[e][2]);
          n.push(nx, 0, nz);
          uv.push(K[e][3], K[e][4]);
        }
      }
    u += l / h;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
  g.setAttribute('normal', new BufferAttribute(Float32Array.from(n), 3));
  g.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2));
  return g;
}
