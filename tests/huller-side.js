// Kører i browseren for huller.mjs: tegner figuren med én ren farve pr. del og måler det, der stikker gennem tøjet, i kvadratcentimeter.
import { MeshBasicMaterial, NearestFilter, PerspectiveCamera, Vector3, WebGLRenderTarget } from 'three';

const N = 420,
  FOV = 30,
  AFSTAND = 3.7,
  NAVN = [
    'luft',
    'overdel',
    'ærme',
    'underærme',
    'hætte',
    'bukser',
    'fyld',
    'støvle',
    'hoved',
    'hud',
    'ski',
    'undertrøje',
  ],
  VIS = [
    '#10131a',
    '#f2f2f2',
    '#b9c4d8',
    '#7f6bd6',
    '#d8d2c2',
    '#4a8f4f',
    '#ff2d2d',
    '#ff8a00',
    '#222',
    '#ffd84a',
    '#555',
    '#8a2be2',
  ];
/**
 * [navn, dele der ikke må ses, dele der omringer dem, har åbning]. En plet tæller kun, når den er lukket inde: ellers er det bare bukserne under kanten.
 * Et bukseben og et kort ærme er åbne forneden. Er mindst en femtedel af randen om pletten vrang, kigger man ind i åbningen, og så er støvlen eller
 * den lange trøje dér, hvor den skal være. Det tælles for sig.
 */
const SLAGS = [
  ['gennem overdel', [5, 6, 7, 9, 11], [1, 4]],
  ['gennem ærme', [3, 5, 6, 7, 9, 11], [2], true], // kroppen af overdelen er samme stykke stof som ærmet, så den tæller ikke
  ['gennem underærme', [2, 5, 6, 7, 9], [3]],
  ['gennem bukser', [1, 2, 4, 6, 7, 9, 11], [5], true],
];

export function maaler(g) {
  const r = g.renderer,
    rt = new WebGLRenderTarget(N, N, { minFilter: NearestFilter, magFilter: NearestFilter }),
    cam = new PerspectiveCamera(FOV, 1, 0.3, 30),
    buf = new Uint8Array(N * N * 4),
    A = new Uint8Array(N * N),
    F = new Uint8Array(N * N),
    Y = new Uint8Array(N * N), // hvor langt nede på snittet stoffet sidder, i cm under hoften
    set = new Int32Array(N * N),
    ko = new Int32Array(N * N),
    midt = new Vector3(),
    prik = ((2 * AFSTAND * Math.tan((FOV * Math.PI) / 360)) / N) * 100; // cm pr. prik
  const maerk = new WeakSet();
  /** Beholder materialets egen vertexkode (den lægger lagene bag hinanden) og skriver kun delens nummer ud. */
  const nummer = (m, kode, ned = '0.0') => {
    if (maerk.has(m)) return;
    maerk.add(m);
    const foer = m.onBeforeCompile,
      key = m.customProgramCacheKey;
    m.onBeforeCompile = (s, x) => {
      foer.call(m, s, x);
      const i = s.fragmentShader.lastIndexOf('}');
      s.fragmentShader = `${s.fragmentShader.slice(0, i)} gl_FragColor = vec4((${kode}) / 16.0, gl_FrontFacing ? 1.0 : 0.0, clamp(${ned}, 0.0, 1.0) * 100.0 / 255.0, 1.0); }`;
    };
    m.customProgramCacheKey = () => `${key.call(m)}nr${kode}`;
    m.needsUpdate = true;
  };
  /** Kaldes, når rytteren er bygget om. */
  const klar = () => {
    const v = g.view;
    nummer(v.mpants, '5.0', '-vR.y');
    nummer(v.mjacket, 'vI.x > 5.5 ? 4.0 : vI.x > 3.5 ? 3.0 : vI.x > 0.5 ? 2.0 : 1.0', '-vR.y');
    const del = new Map();
    for (const { part, obj } of v.parts) obj.traverse((o) => del.set(o, part));
    v.root.traverse((o) => {
      if (!o.isMesh || o.material === v.mpants || o.material === v.mjacket) return;
      const p = del.get(o) ?? 14,
        m = [].concat(o.material)[0];
      if (m.customProgramCacheKey().includes('fyld')) return nummer(m, g.look.jacket.type === 'tee' ? '11.0' : '6.0'); // under en T-shirt er fyldet den langærmede trøje
      if (m.customProgramCacheKey().includes('bagved')) return nummer(m, '7.0');
      const id = p >= 14 ? 10 : [9, 10, 12, 13].includes(p) ? 7 : [3, 5, 7].includes(p) ? 8 : 9, // hoved og luffer må gerne ligge foran tøjet
        b = new MeshBasicMaterial({ side: m.side });
      o.material = b;
      nummer(b, id.toFixed(1));
    });
  };
  const tag = (yaw, pitch, S) => {
    midt.set((S[0] + S[14]) / 2, (S[1] + S[15]) / 2 - 0.3, (S[2] + S[16]) / 2);
    cam.position.set(
      midt.x + Math.sin(yaw) * Math.cos(pitch) * AFSTAND,
      midt.y + Math.sin(pitch) * AFSTAND,
      midt.z + Math.cos(yaw) * Math.cos(pitch) * AFSTAND,
    );
    cam.lookAt(midt);
    cam.updateMatrixWorld();
    const c = r.getClearColor(new MeshBasicMaterial().color),
      a = r.getClearAlpha();
    r.setRenderTarget(rt);
    r.setClearColor(0, 0);
    r.clear();
    r.render(g.view.root, cam);
    r.readRenderTargetPixels(rt, 0, 0, N, N, buf);
    r.setRenderTarget(null);
    r.setClearColor(c, a);
    for (let i = 0; i < A.length; i++) {
      A[i] = Math.round((buf[i * 4] * 16) / 255);
      F[i] = buf[i * 4 + 1] > 127 ? 1 : 0;
      Y[i] = buf[i * 4 + 2];
    }
  };
  /** Sammenhængende pletter, hvor ind(i) gælder, og hvor mindst 97 % af naboerne opfylder om(i). */
  const pletter = (ind, om) => {
    const ud = [];
    set.fill(0);
    for (let q = N + 1; q < A.length - N - 1; q++) {
      if (set[q] || !ind(q)) continue;
      let h = 0,
        t = 0,
        nabo = 0,
        ring = 0,
        vrang = 0,
        omY = 0;
      ko[t++] = q;
      set[q] = 1;
      while (h < t) {
        const p = ko[h++];
        for (const d of [1, -1, N, -N]) {
          const u = p + d;
          if (u % N === 0 || u % N === N - 1 || u < N || u >= A.length - N) {
            nabo += 99; // rører billedkanten: vi ved ikke, om pletten er lukket inde
            continue;
          }
          if (ind(u)) {
            if (!set[u]) {
              set[u] = 1;
              ko[t++] = u;
            }
          } else {
            nabo++;
            if (om(u)) ring++;
            if (!F[u]) vrang++;
            omY += Y[u];
          }
        }
      }
      if (nabo && ring / nabo >= 0.97)
        ud.push({
          cm2: t * prik * prik,
          vrang: vrang / nabo,
          sted: `${Math.round(ko.subarray(0, t).reduce((a, p) => a + Y[p], 0) / t)} cm nede, omkring ${Math.round(omY / nabo)}${F[ko[0]] ? '' : ', vrang'}`,
          x: q % N,
          y: Math.floor(q / N),
          id: A[q],
          dele: [...ko.subarray(0, t)],
        });
    }
    return ud;
  };
  const maal = () => {
    const ud = [];
    for (const [navn, inde, ude, aaben] of SLAGS)
      for (const p of pletter(
        (i) => inde.includes(A[i]),
        (i) => ude.includes(A[i]),
      ))
        ud.push(
          aaben && p.vrang >= 0.2
            ? { ...p, fold: true, slags: `${NAVN[p.id]} i åbningen (${navn.slice(7)})` }
            : { ...p, slags: `${NAVN[p.id]} ${navn}` },
        );
    // En fold: vrangen omringet af retten. Den har samme farve som resten af stoffet og er kun en oplysning
    for (const p of pletter(
      (i) => A[i] && A[i] < 3 && !F[i],
      (i) => A[i] && A[i] < 3 && F[i],
    ))
      ud.push({ ...p, fold: true, slags: 'fold i overdel' });
    for (const p of pletter(
      (i) => A[i] === 5 && !F[i],
      (i) => A[i] === 5 && F[i],
    ))
      ud.push({ ...p, fold: true, slags: 'fold i bukser' });
    return ud;
  };
  const billede = (P) => {
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const k = c.getContext('2d'),
      I = k.createImageData(N, N),
      rgb = VIS.map((v) =>
        v.length === 4
          ? [1, 2, 3].map((i) => parseInt(v[i] + v[i], 16))
          : [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)),
      );
    for (let i = 0; i < A.length; i++) {
      const o = ((N - 1 - Math.floor(i / N)) * N + (i % N)) * 4,
        q = rgb[A[i]] ?? [255, 0, 255],
        s = F[i] ? 1 : 0.55;
      I.data.set([q[0] * s, q[1] * s, q[2] * s, 255], o);
    }
    k.putImageData(I, 0, 0);
    k.strokeStyle = '#f0f';
    k.lineWidth = 2;
    for (const p of P) k.strokeRect(p.x - 16, N - 1 - p.y - 26, 40, 40);
    return c.toDataURL('image/png');
  };
  return { klar, tag, maal, billede, buf };
}
