import {
  DataArrayTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBAFormat,
  RepeatWrapping,
  UnsignedByteType,
} from 'three';

/**
 * Trykte stoffer: woodland, grunge, egeløv og sten. Hvert mønster er en flise, der kan gentages uden kant og dækker 62 × 62 cm stof.
 * Der gemmes ingen farver, kun hvor meget hvert punkt hører til farve 2, 3 og 4 (r, g, b), og hvor lyst det er (a).
 * Så kan alle farver skiftes i menuen, og på afstand glider mønstret roligt sammen i stedet for at flimre.
 */
export const FLISE = 0.62;
export const LAG = { woodland: 0, grunge: 1, oak: 2, sten: 3 };
const N = 1024,
  M = 512; // støjen regnes i halv størrelse og glattes op

const XI = new Int32Array(M),
  XK = new Int32Array(M),
  XE = new Float32Array(M),
  XT = new Float32Array(M);
const tilfaeldig = (s) => () => ((s = (s * 16807) % 2147483647) & 0xffffff) / 16777216;

/** Støj, der passer sammen med sig selv i alle kanter. fx, fy = antal bølger på tværs og på langs. */
export function stoej(fx, fy, froe, okt = 4, tab = 0.5) {
  const ud = new Float32Array(M * M),
    R = tilfaeldig(froe * 7919 + 13);
  let amp = 1,
    sum = 0;
  for (let o = 0; o < okt; o++, fx *= 2, fy *= 2, amp *= tab) {
    sum += amp;
    const nx = Math.max(1, Math.round(fx)),
      ny = Math.max(1, Math.round(fy)),
      G = new Float32Array(nx * ny * 2);
    for (let i = 0; i < nx * ny; i++) {
      const a = R() * 6.2832;
      G[i * 2] = Math.cos(a);
      G[i * 2 + 1] = Math.sin(a);
    }
    for (let x = 0; x < M; x++) {
      const u = (x / M) * nx,
        i = Math.floor(u),
        f = u - i;
      XI[x] = i * 2;
      XK[x] = ((i + 1) % nx) * 2;
      XE[x] = f;
      XT[x] = f * f * f * (f * (f * 6 - 15) + 10);
    }
    for (let y = 0, n = 0; y < M; y++) {
      const v = (y / M) * ny,
        j = Math.floor(v),
        f = v - j,
        s = f * f * f * (f * (f * 6 - 15) + 10),
        a = j * nx * 2,
        b = ((j + 1) % ny) * nx * 2;
      for (let x = 0; x < M; x++, n++) {
        const i = XI[x],
          k = XK[x],
          e = XE[x],
          t = XT[x],
          n0 = G[a + i] * e + G[a + i + 1] * f,
          n1 = G[a + k] * (e - 1) + G[a + k + 1] * f,
          n2 = G[b + i] * e + G[b + i + 1] * (f - 1),
          n3 = G[b + k] * (e - 1) + G[b + k + 1] * (f - 1),
          m0 = n0 + (n1 - n0) * t;
        ud[n] += amp * (m0 + (n2 + (n3 - n2) * t - m0) * s);
      }
    }
  }
  for (let i = 0; i < ud.length; i++) ud[i] /= sum;
  return ud;
}
/** Skubber et felt rundt med et andet, så kanterne får fingre og hak. */
function vrid(F, A, B, k) {
  const ud = new Float32Array(F.length),
    m = M - 1;
  for (let y = 0; y < M; y++)
    for (let x = 0; x < M; x++) {
      const i = y * M + x;
      ud[i] = F[(((y + B[i] * k * M) | 0) & m) * M + (((x + A[i] * k * M) | 0) & m)];
    }
  return ud;
}
const plus = (A, ka, B, kb) => A.map((a, i) => a * ka + B[i] * kb);
/** Grænsen, så en bestemt del af fladen er over den. */
const graense = (F, del) => {
  const L = [];
  for (let i = 0; i < F.length; i += 37) L.push(F[i]);
  return L.sort((a, b) => b - a)[Math.floor(L.length * del)];
};
/** Et felt som maske med blød kant på nogle få punkter. Shaderen gør kanten skarp igen, så den er lige skarp tæt på og langt væk. */
const maske = (F, del, blød) => {
  const g = graense(F, del);
  return F.map((v) => Math.max(0, Math.min(1, 0.5 + (v - g) * blød)));
};

/** Samler tre masker oven på hinanden (den sidste øverst) og en tone til punkter i N × N. */
function saml(m2, m3, m4, tone) {
  const ud = new Uint8Array(N * N * 4),
    m = M - 1;
  for (let y = 0, k = 0; y < N; y++) {
    // N er det dobbelte af M: hvert punkt ligger en kvart eller tre kvarte felter inde mellem fire kendte
    const j = (y - 1) >> 1,
      b = y & 1 ? 0.25 : 0.75,
      r = (j & m) * M,
      s = ((j + 1) & m) * M;
    for (let x = 0; x < N; x++, k += 4) {
      const i = (x - 1) >> 1,
        a = x & 1 ? 0.25 : 0.75,
        p = r + (i & m),
        q = r + ((i + 1) & m),
        u = s + (i & m),
        v = s + ((i + 1) & m),
        kp = (1 - a) * (1 - b),
        kq = a * (1 - b),
        ku = (1 - a) * b,
        kv = a * b,
        d = m4[p] * kp + m4[q] * kq + m4[u] * ku + m4[v] * kv,
        c = (m3[p] * kp + m3[q] * kq + m3[u] * ku + m3[v] * kv) * (1 - d);
      ud[k] = (m2[p] * kp + m2[q] * kq + m2[u] * ku + m2[v] * kv) * (1 - c - d) * 255;
      ud[k + 1] = c * 255;
      ud[k + 2] = d * 255;
      ud[k + 3] = (tone[p] * kp + tone[q] * kq + tone[u] * ku + tone[v] * kv) * 255;
    }
  }
  return ud;
}

const TEGN = {
  /** Store, liggende pletter med takkede kanter, trykt lag på lag som på en gammel feltjakke. */
  woodland() {
    const a = stoej(6, 9, 31, 3),
      b = stoej(6, 9, 77, 3),
      lag = (fx, fy, s) => vrid(stoej(fx, fy, s, 4, 0.46), a, b, 0.085);
    return saml(
      maske(lag(3, 6, 5), 0.42, 26),
      maske(lag(3, 6, 12), 0.3, 26),
      maske(lag(4, 9, 23), 0.2, 26),
      stoej(60, 60, 3, 2).map((v) => 0.5 + v * 0.09),
    );
  },
  /** Mørkt og slidt som våd bark: lyse, lodrette stænk samlet i klatter på 10-20 cm, og næsten sort jord imellem. */
  grunge() {
    const klat = plus(stoej(4, 3, 41, 4, 0.55), 1, stoej(9, 7, 87, 3), 0.45),
      jord = plus(stoej(44, 17, 9, 3, 0.62), 1, klat, 0.85),
      staenk = plus(stoej(60, 23, 17, 3, 0.62), 1, klat, 1.15),
      glimt = plus(stoej(84, 34, 29, 2, 0.6), 1, klat, 1.15);
    return saml(
      maske(jord, 0.46, 5),
      maske(staenk, 0.2, 6),
      maske(glimt, 0.07, 7),
      stoej(70, 36, 53, 3, 0.62).map((v) => 0.5 + v * 0.55),
    );
  },
  /** Klippe: lag på lag af grå og sandfarvet sten med mørke revner. */
  sten() {
    const a = stoej(5, 7, 61, 3),
      b = stoej(5, 7, 67, 3),
      R = vrid(stoej(5, 11, 71, 5, 0.55), a, b, 0.09),
      revne = R.map((v, i) => -Math.abs(v + a[i] * 0.12));
    return saml(
      maske(vrid(stoej(4, 10, 73, 5, 0.6), a, b, 0.07), 0.34, 11),
      maske(vrid(stoej(4, 9, 79, 5, 0.6), b, a, 0.07), 0.22, 11),
      maske(revne, 0.13, 60),
      stoej(26, 60, 83, 4, 0.6).map((v) => 0.5 + v * 0.42),
    );
  },
  oak,
};

/** Egeløv, grene og bark. Tegnes på to lærreder: hvilken farve (r, g, b) og hvor lyst (grå). */
function oak() {
  const laerred = (bund) => {
      const c = document.createElement('canvas');
      c.width = c.height = N;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.fillStyle = bund;
      g.fillRect(0, 0, N, N);
      return g;
    },
    F = laerred('#000'),
    T = laerred('rgb(112,112,112)'),
    R = tilfaeldig(4711),
    FARVE = ['#000', '#f00', '#0f0', '#00f'],
    graa = (v, a = 1) => `rgba(${v},${v},${v},${a})`;
  /** Tegner det samme over flisens kanter, så den kan gentages. */
  const rundt = (x, y, r, tegn) => {
    for (const dx of [-N, 0, N])
      for (const dy of [-N, 0, N]) {
        if (x + dx < -r || x + dx > N + r || y + dy < -r || y + dy > N + r) continue;
        for (const g of [F, T]) g.setTransform(1, 0, 0, 1, x + dx, y + dy);
        tegn();
      }
  };
  // bark og græs i baggrunden
  for (let i = 0; i < 900; i++) {
    const x = R() * N,
      y = R() * N,
      l = 30 + R() * 130,
      b = 1 + R() * 5,
      s = (R() - 0.5) * 26,
      v = R() < 0.55 ? 40 + R() * 40 : 128 + R() * 50,
      f = R();
    rundt(x, y, l, () => {
      T.strokeStyle = graa(v | 0, 0.55);
      T.lineWidth = b;
      T.beginPath();
      T.moveTo(0, -l / 2);
      T.quadraticCurveTo(s, 0, s * 0.3, l / 2);
      T.stroke();
      if (f > 0.7) {
        F.strokeStyle = f > 0.9 ? FARVE[3] : FARVE[2];
        F.lineWidth = b * 0.9;
        F.beginPath();
        F.moveTo(0, -l / 2);
        F.quadraticCurveTo(s, 0, s * 0.3, l / 2);
        F.stroke();
      }
    });
  }
  /** En gren: tyk forneden, tynd foroven, med lys på den ene side og skygge på den anden. */
  const gren = (x, y, a, l, b, dyb) => {
    const p = [];
    let X = 0,
      Y = 0,
      v = a;
    for (let i = 0; i <= 14; i++) {
      p.push([X, Y, b * (1 - (i / 14) * 0.72)]);
      v += (R() - 0.5) * 0.34;
      X += (Math.cos(v) * l) / 14;
      Y += (Math.sin(v) * l) / 14;
    }
    const form = (g, k, o) => {
      g.beginPath();
      p.forEach(([u, w, q], i) => {
        const [n, m] = p[Math.min(i + 1, 14)],
          [r, s] = p[Math.max(i - 1, 0)],
          e = Math.hypot(n - r, m - s) || 1;
        g.lineTo(u - ((m - s) / e) * q * (o - k), w + ((n - r) / e) * q * (o - k));
      });
      for (let i = 14; i >= 0; i--) {
        const [u, w, q] = p[i],
          [n, m] = p[Math.min(i + 1, 14)],
          [r, s] = p[Math.max(i - 1, 0)],
          e = Math.hypot(n - r, m - s) || 1;
        g.lineTo(u - ((m - s) / e) * q * (o + k), w + ((n - r) / e) * q * (o + k));
      }
      g.closePath();
      g.fill();
    };
    const riller = Array.from({ length: Math.round(l / 9) }, () => [Math.floor(R() * 13), R() - 0.5, R(), R()]);
    rundt(x, y, l + 40, () => {
      T.fillStyle = graa(22, 0.55);
      T.save();
      T.translate(b * 0.55, b * 0.7);
      form(T, 0.62, 0);
      T.restore();
      F.fillStyle = FARVE[2];
      form(F, 0.5, 0);
      T.fillStyle = graa(128);
      form(T, 0.5, 0);
      T.fillStyle = graa(188, 0.8);
      form(T, 0.13, -0.24);
      T.fillStyle = graa(54, 0.75);
      form(T, 0.12, 0.38);
      T.lineWidth = Math.max(1, b * 0.07);
      for (const [i, o, u, w] of riller) {
        const [ax, ay, q] = p[i],
          [bx, by] = p[i + 1];
        T.strokeStyle = graa(w < 0.6 ? 46 : 176, 0.7);
        T.beginPath();
        T.moveTo(ax + o * q * 0.8 + (bx - ax) * u, ay + o * q * 0.8 + (by - ay) * u);
        T.lineTo(ax + o * q * 0.7 + (bx - ax) * (u + 0.9), ay + o * q * 0.7 + (by - ay) * (u + 0.9));
        T.stroke();
      }
    });
    if (dyb > 0)
      for (let i = 0; i < 4; i++) {
        const j = 3 + Math.floor(R() * 10);
        gren(
          x + p[j][0],
          y + p[j][1],
          a + (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.6),
          l * (0.3 + R() * 0.25),
          p[j][2] * 0.5,
          dyb - 1,
        );
      }
  };
  for (const [x, y, a, l, b] of [
    [120, 980, -1.25, 1150, 40],
    [640, 1010, -1.75, 1000, 30],
    [900, 300, -2.5, 700, 24],
    [420, 420, 0.4, 620, 20],
  ])
    gren(x, y, a, l, b, 2);
  /** Et egeblad: bugtet kant, midterribbe, sideribber og en mørk halvdel. */
  const blad = (x, y, a, l, farve, lys) => {
    const n = 34,
      kant = (s) =>
        Array.from({ length: n + 1 }, (_, i) => {
          const t = i / n,
            w =
              0.3 *
              Math.sin(Math.PI * t ** 0.82) ** 0.75 *
              (0.66 + 0.34 * Math.sin(t * 21 + (s > 0 ? 0.6 : 1.5))) *
              (1 - 0.12 * t);
          return [s * w * l, -t * l];
        }),
      H = kant(1),
      V = kant(-1),
      form = (g, S) => {
        g.beginPath();
        for (const q of S) g.lineTo(q[0], q[1]);
        g.closePath();
        g.fill();
      };
    rundt(x, y, l * 1.2, () => {
      for (const g of [F, T]) g.rotate(a);
      T.save();
      T.translate(l * 0.05, l * 0.06);
      T.fillStyle = graa(18, 0.5);
      form(T, [...V, ...H.slice().reverse()]);
      T.restore();
      F.fillStyle = FARVE[farve];
      form(F, [...V, ...H.slice().reverse()]);
      T.fillStyle = graa(lys);
      form(T, [...V, ...H.slice().reverse()]);
      T.fillStyle = graa(Math.round(lys * 0.66), 0.8);
      form(T, H);
      T.strokeStyle = graa(Math.round(lys * 0.45), 0.9);
      T.lineWidth = Math.max(1.2, l * 0.022);
      T.beginPath();
      T.moveTo(0, l * 0.12);
      T.lineTo(0, -l * 0.96);
      for (let i = 1; i < 5; i++)
        for (const s of [-1, 1]) {
          T.moveTo(0, -l * (i * 0.18 - 0.04));
          T.lineTo(s * l * 0.17, -l * (i * 0.18 + 0.08));
        }
      T.stroke();
    });
  };
  for (let i = 0; i < 64; i++) {
    const x = R() * N,
      y = R() * N;
    // løvet sidder i klynger
    for (let k = 0, m = 1 + Math.floor(R() * 3); k < m; k++)
      blad(
        x + (R() - 0.5) * 90,
        y + (R() - 0.5) * 90,
        R() * 6.283,
        60 + R() * 88,
        R() < 0.62 ? 1 : R() < 0.55 ? 3 : 2,
        105 + Math.floor(R() * 70),
      );
  }
  const f = F.getImageData(0, 0, N, N).data,
    t = T.getImageData(0, 0, N, N).data,
    ud = new Uint8Array(N * N * 4);
  for (let i = 0; i < ud.length; i += 4) {
    ud[i] = f[i];
    ud[i + 1] = f[i + 1];
    ud[i + 2] = f[i + 2];
    ud[i + 3] = t[i];
  }
  return ud;
}

let tex = null;
const klar = new Set();
/** Teksturen med alle fire mønstre. Den findes kun én gang og deles af alt tøj og alle goggles. */
export function moenstre() {
  if (!tex) {
    tex = new DataArrayTexture(new Uint8Array(N * N * 4 * 4), N, N, 4);
    Object.assign(tex, {
      format: RGBAFormat,
      type: UnsignedByteType,
      wrapS: RepeatWrapping,
      wrapT: RepeatWrapping,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: true,
      anisotropy: 8,
    });
    tex.needsUpdate = true;
  }
  return tex;
}
/** Et mønster, der allerede er tegnet i en anden tråd. Kun det nye lag sendes til grafikkortet. */
export function laegMoenster(n, punkter) {
  const l = LAG[n];
  if (l === undefined || klar.has(n)) return;
  const t = moenstre();
  t.image.data.set(punkter, l * N * N * 4);
  klar.add(n);
  t.addLayerUpdate(l);
  t.needsUpdate = true;
}
/** Sørger for, at et mønster er tegnet. De tegnes først, når noget bruger dem, så spillet starter hurtigt. */
export function brugMoenster(...navne) {
  const t = moenstre();
  for (const n of navne) {
    const l = LAG[n];
    if (l === undefined || klar.has(n)) continue;
    t.image.data.set(TEGN[n](), l * N * N * 4);
    klar.add(n);
    t.needsUpdate = true;
  }
}
