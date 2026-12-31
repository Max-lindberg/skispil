import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshStandardMaterial, Vector3 } from 'three'; // prettier-ignore
import { clamp, smooth } from '../../core/math.js';
import { mastehoejde } from '../luftrum-lamper.js';
import { Klump, STOFFER, stof } from './klump.js';

/**
 * Alliker fra fjeldet (sorte med gult næb). De svæver i store buer over kanten af pisten, slår et par slag og glider igen. Er der ingen i nærheden, sætter de sig på en lysmast,
 * og kommer rytteren forbi, letter de. Vingerne bøjes af grafikkortet: jo længere ude, jo mere.
 */
const V = (x, y, z) => new Vector3(x, y, z),
  SORT = stof('#0d0e12', 0.55),
  FJER = stof('#15161b', 0.7),
  NAEB = stof('#d9a01e', 0.5);

function krop() {
  const K = new Klump();
  K.roer([V(0, 0.01, -0.2), V(0, 0.015, -0.15), V(0, 0, -0.04), V(0, -0.005, 0.08), V(0, 0.005, 0.17)], [0.012, 0.034, 0.055, 0.045, 0.014], SORT, 7); // prettier-ignore
  K.roer([V(0, 0.028, -0.17), V(0, 0.032, -0.215), V(0, 0.028, -0.245)], [0.024, 0.031, 0.012], SORT, 7);
  K.roer([V(0, 0.026, -0.24), V(0, 0.018, -0.285)], [0.0095, 0.002], NAEB, 5);
  const to = (a, b, c, s) => (K.tri(a, b, c, s), K.tri(a, c, b, s));
  // halen breder sig ud
  to(V(-0.02, 0.005, 0.13), V(0.02, 0.005, 0.13), V(0.055, 0, 0.31), FJER);
  to(V(-0.02, 0.005, 0.13), V(0.055, 0, 0.31), V(-0.055, 0, 0.31), FJER);
  for (const s of [-1, 1]) {
    // vingen: bred ved kroppen og med spredte fingre yderst
    const f = [[0.03, -0.09], [0.16, -0.12], [0.29, -0.105], [0.4, -0.06]], // prettier-ignore
      b = [[0.03, 0.08], [0.16, 0.085], [0.28, 0.07], [0.36, 0.05]]; // prettier-ignore
    for (let i = 0; i < 3; i++) {
      const [A, B, C, D] = [f[i], f[i + 1], b[i + 1], b[i]].map(([x, z]) => V(s * x, 0.012, z));
      to(A, B, C, FJER);
      to(A, C, D, FJER);
    }
    for (let i = 0; i < 5; i++) {
      const q = i / 4,
        r = V(s * (0.4 - q * 0.05), 0.012, -0.06 + q * 0.11),
        l = 0.15 - q * 0.05,
        a = -0.25 + q * 0.75;
      to(
        r,
        V(r.x, 0.012, r.z + 0.03),
        V(s * (Math.abs(r.x) + Math.cos(a) * l), 0.012, r.z + 0.012 + Math.sin(a) * l),
        FJER,
      );
    }
  }
  for (const s of [-1, 1]) K.roer([V(s * 0.018, -0.04, 0.02), V(s * 0.02, -0.085, 0.01)], 0.004, STOFFER.roed, 4);
  return K.geometri();
}

export class Fugle {
  constructor(luft, n = 3) {
    const k = krop(),
      g = new InstancedBufferGeometry();
    for (const [navn, a] of Object.entries(k.attributes)) g.setAttribute(navn, a);
    this.felt = ['iP', 'iR'].map((navn) => {
      const a = new InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(DynamicDrawUsage);
      g.setAttribute(navn, a);
      return a;
    });
    g.instanceCount = n;
    const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec4 iP, iR; // sted + slag (-1 til 1), drejning, krængning, næsen op, foldet
          vec3 fugl(vec3 p, bool ret){
            float x = abs(p.x), s = sign(p.x), v = smoothstep(0.03, 0.10, x);
            if (v > 0.0) { // skulderen og håndleddet slår hver for sig, og spidsen kommer bagefter
              float a = iP.w * 0.85 * v + iP.w * 0.5 * smoothstep(0.18, 0.5, x), c = cos(a), d = sin(a); if (!ret) { p = mix(p, vec3(s * (0.045 + 0.02 * smoothstep(0.1, 0.5, x)), 0.02 - 0.03 * x, p.z * 0.35 + x * 0.55), iR.w); } if (iR.w < 0.5) p = vec3(s * (ret ? p.x * s * c - p.y * d : 0.03 + (x - 0.03) * c), ret ? p.x * s * d + p.y * c : p.y + (x - 0.03) * d, p.z);
            }
            float cr = cos(iR.y), sr = sin(iR.y), cp = cos(iR.z), sp = sin(iR.z), cy = cos(iR.x), sy = sin(iR.x);
            p = vec3(p.x * cr + p.y * sr, -p.x * sr + p.y * cr, p.z); p = vec3(p.x, p.y * cp - p.z * sp, p.y * sp + p.z * cp); return vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
          }`,
        )
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = fugl(normal, true);')
        .replace('#include <begin_vertex>', 'vec3 transformed = fugl(position, false) * 1.12 + iP.xyz;');
    };
    m.customProgramCacheKey = () => 'fugl';
    this.mesh = new Mesh(g, luft(m));
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.L = Array.from({ length: n }, (_, i) => ({ i, oppe: 1, fase: i * 2.1, slag: 0, mast: null, x: 0, y: 0, z: 0, yaw: 0 })); // prettier-ignore
  }
  /** Hver fugl har sin mast. */
  bane(T) {
    const M = T.masts.filter((m) => m.s > 40 && m.s < T.len - 60 && mastehoejde(T, m) < 9); // de høje sidder de ikke på
    this.L.forEach((f, i) => {
      f.mast = M.length ? M[Math.floor(((i + 0.45) / this.L.length) * M.length)] : null;
      if (!f.mast) return;
      const { x, s, d } = f.mast;
      f.oppe = i % 2 ? 0 : 1;
      // oven på den ene af mastens lygter (lysmast() i lift.js)
      f.sx = x + 0.22 * Math.cos(d * 1.95);
      f.sy = T.base(x, s) + 9.33;
      f.sz = -s + 0.22 * Math.sin(d * 1.95);
    });
    this.mesh.visible = M.length > 0;
  }
  trin(t, dt, com) {
    const [A, B] = this.felt.map((f) => f.array);
    for (const f of this.L) {
      const m = f.mast;
      if (!m) continue;
      const d = Math.hypot(com.x - f.sx, com.z - f.sz),
        // han kommer: op. Ellers sidder den et stykke tid og flyver et stykke tid
        op = d < 34 || Math.sin(t * 0.045 + f.i * 2.3) > -0.25;
      f.oppe = clamp(f.oppe + (op ? dt / 3.2 : -dt / 5), 0, 1);
      const w = 0.36 - f.i * 0.03,
        a = t * w + f.fase,
        r = 25 + 6 * Math.sin(t * 0.11 + f.fase),
        k = smooth(0, 1, f.oppe),
        x = f.sx + (Math.cos(a) * r + 6 * Math.sin(a * 0.37) + m.d * 12) * k,
        z = f.sz + Math.sin(a) * r * 1.35 * k,
        y = f.sy + k * (11 + 3.5 * Math.sin(a * 0.7 + f.i) + f.i * 2),
        vx = (x - f.x) / Math.max(dt, 1e-3),
        vy = (y - f.y) / Math.max(dt, 1e-3),
        vz = (z - f.z) / Math.max(dt, 1e-3),
        v = Math.hypot(vx, vz);
      f.x = x;
      f.y = y;
      f.z = z;
      if (v > 0.6 && v < 60) {
        let dy = Math.atan2(-vx, -vz) - f.yaw;
        dy -= Math.round(dy / 6.2832) * 6.2832;
        f.yaw += dy * (1 - Math.exp(-5 * dt));
      }
      // slag i små serier, og hårdt, når den letter eller lander
      const serie = smooth(0.35, 0.6, Math.sin(t * 0.9 + f.fase * 3) * 0.5 + 0.5) * 0.55,
        styrke = f.oppe < 0.02 ? 0 : Math.max(serie, f.oppe < 0.97 ? 1 : 0);
      f.slag += dt * (3.4 + 2.4 * styrke) * 6.2832;
      const o = f.i * 4;
      A[o] = x;
      A[o + 1] = y;
      A[o + 2] = z;
      A[o + 3] = 0.16 + (0.9 * Math.sin(f.slag) - 0.1) * styrke;
      B[o] = f.yaw;
      B[o + 1] = k * 0.42; // den ligger på siden i svinget
      B[o + 2] = clamp(vy * 0.06, -0.4, 0.5) + (1 - k) * 0.35;
      B[o + 3] = f.oppe < 0.02 ? 1 : 0;
    }
    for (const f of this.felt) f.needsUpdate = true;
  }
}
