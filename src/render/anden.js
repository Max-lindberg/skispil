import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DynamicDrawUsage,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  RGBAFormat,
  SRGBColorSpace,
  Skeleton,
  SkinnedMesh,
  Sphere,
  UnsignedByteType,
  Vector3,
} from 'three';
import { mellem } from '../pakke.js';
import { ANDSKYGGE, ANDSKYGGE_GLSL } from './andenskygge.js';
import { luft } from './himmel.js';
import { hjelmMateriale } from './hjelm.js';
import { BEV } from './krop.js';
import { laegMoenster } from './moenster.js';
import { arkRelief, stofMateriale } from './stof.js';
import { trykRelief } from './tryk.js';
import { laegVaev } from './vaev.js';

/** Et billede fra tråden (anden-traad.js) som tekstur. */
function billede({ w, h, data, ...o }) {
  const t = new DataTexture(new Uint8Array(data), w, h, RGBAFormat, UnsignedByteType),
    std = {
      flipY: false,
      colorSpace: SRGBColorSpace,
      wrapS: ClampToEdgeWrapping,
      wrapT: ClampToEdgeWrapping,
      anisotropy: 4,
      magFilter: LinearFilter,
      minFilter: LinearMipmapLinearFilter,
      generateMipmaps: true,
    };
  Object.assign(t, std, o, { needsUpdate: true });
  t.onUpdate = () => (t.image.data = null); // den ligger på grafikkortet nu, og siden skal ikke også holde på den
  return t;
}

/** Punkter, der aldrig ændrer sig, ligger på grafikkortet efter første gang. Siden skal ikke også holde på dem: det er 5 MB pr. figur. */
const fast = (a, n) =>
  new BufferAttribute(a, n).onUpload(function () {
    this.array = null;
  });

/**
 * Kroppens materiale: farven sidder i punkterne, og det gør ruhed, metal og hvor langt bagved tøjet, delen skal tegnes (bagved() i riderview.js).
 * Hvor to materialer mødes på udstyret, har punkterne begge farver, og grænsen findes her, så den er skarp. Hjelmens luftåbninger og mærker er de samme som i udstyr.js.
 */
let hjelmen = null; // de tal og det billede, alle hjelme deler
function kropMateriale(ark, hoved) {
  const m = new MeshStandardMaterial({ vertexColors: true, map: ark, roughness: 1, metalness: 1 });
  hjelmen ??= hjelmMateriale([['#000000', 'mat']]);
  const { uMk, uLuft, uMrk } = hjelmen.userData.u,
    { MB0, MB1 } = hjelmen.defines,
    u = { uMk, uLuft, uMrk, uTryk: { value: new Color(...hoved.tryk) }, uHj: { value: 1 / hoved.k }, uBevSz: BEV.uBevSz }; // prettier-ignore
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 flade; attribute vec4 farve2; attribute vec2 flade2; varying vec4 vFlade, vFarve2; varying vec3 vHj; uniform float uHj; uniform vec2 uBevSz;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFlade = vec4(flade.xy, flade2); vFarve2 = farve2; vHj = position * uHj;
        // en stav er smallere end et billedpunkt på afstand og ville blive stiplet, så den tegnes aldrig smallere end godt halvandet (stave.js)
        if (skinIndex.x > 23.5 && position.y < -0.11) {
          float r = length(position.xz), mindst = -1.7 * (viewMatrix * boneMatX * vec4(0.0, position.y, 0.0, 1.0)).z / (projectionMatrix[1][1] * uBevSz.y);
          if (r > 1e-4 && r < mindst) transformed.xz *= mindst / r;
        }`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        { vec4 q = projectionMatrix * vec4(mvPosition.xyz * (1.0 + flade.z / length(mvPosition.xyz)), 1.0); gl_Position.z = q.z / q.w * gl_Position.w; }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec4 vFlade, vFarve2; varying vec3 vHj; uniform sampler2D uMk; uniform vec3 uTryk, uLuft[8], uMrk[6]; float gTo = 0.0, gTryk = 0.0;
        float luftHul(vec2 p, vec3 m){ vec2 d = abs(p) - vec2(mix(m.x, m.y, clamp(p.y / m.z * 0.5 + 0.5, 0.0, 1.0)), m.z) + 0.0032; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - 0.0032; }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        { float w = max(fwidth(vFarve2.w), 0.02); gTo = smoothstep(-w, w, vFarve2.w); diffuseColor.rgb = mix(diffuseColor.rgb, vFarve2.rgb, gTo); }
        if (vFarve2.w < -2.5) {
          // huens ribber, som strik() i stof.js
          vec2 q = vec2(vHj.x, vHj.z - 0.008); float r = length(q), n = r > 0.062 ? 62.0 : r > 0.031 ? 31.0 : 15.5, b = 6.28319 * r / n, px = max(length(dFdx(vHj)), length(dFdy(vHj)));
          diffuseColor.rgb *= mix(1.0, 0.64 + 0.46 * (0.5 + 0.5 * cos(atan(q.x, q.y) * n)), smoothstep(b * 1.2, b * 0.3, px) * smoothstep(0.006, 0.016, r));
        } else if (vFarve2.w < -1.5) {
          float hul = 1.0;
          for (int i = 0; i < 8; i += 4) { vec3 r = vec3(abs(vHj.x), vHj.yz) - uLuft[i]; hul = min(hul, abs(dot(r, cross(uLuft[i + 1], uLuft[i + 2]))) < 0.02 ? luftHul(vec2(dot(r, uLuft[i + 1]), dot(r, uLuft[i + 2])), uLuft[i + 3]) : 1.0); }
          if (hul < 0.0) discard;
          diffuseColor.rgb *= 1.0 - 0.25 * (1.0 - clamp(hul / 0.0026, 0.0, 1.0));
          for (int i = 0; i < 6; i += 3) {
            vec3 r = vHj - uMrk[i]; float br = i == 0 ? ${MB0} : ${MB1}; vec2 e = vec2(dot(r, uMrk[i + 1]), dot(r, uMrk[i + 2])) / br;
            vec2 t = i == 0 ? vec2(0.5 + e.x, 0.75 + e.y) : vec2(0.25 + e.x * 0.5, 0.25 + e.y * 0.5);
            gTryk = max(gTryk, texture2D(uMk, t).a * step(abs(e.x), 0.5) * step(abs(e.y), i == 0 ? 0.2 : 0.5) * step(abs(dot(r, cross(uMrk[i + 1], uMrk[i + 2]))), 0.02));
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, uTryk, gTryk);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(vFlade.x, vFlade.z, gTo), 0.38, gTryk * 0.8);',
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor = mix(vFlade.y, vFlade.w, gTo);',
      );
  };
  m.customProgramCacheKey = () => 'krop';
  return m;
}

/**
 * Det, alle en andens materialer har oven i scenens eget lys (luft): hans nummer i filmens maske, så udjævningen over tid ved, hvor langt netop han har flyttet sig (post.js),
 * hvor synlig han er, og skyggerne fra ham selv og de andre. Han toner ind og ud som et fint raster, og udjævningen gør det blødt.
 * stof: tøjet har punkter i to stillinger, og grafikkortet finder selv stedet imellem dem. Navnene position og normal peger derefter på det blandede.
 */
function somAnden(m, faelles, stof) {
  luft(m, 'uNr / 255.0');
  const f = m.onBeforeCompile,
    key = `anden ${stof} ${m.customProgramCacheKey()}`;
  m.onBeforeCompile = function (s, r) {
    f.call(this, s, r);
    Object.assign(s.uniforms, faelles, ANDSKYGGE);
    const egen = 'float skRytter(vec3 P, vec3 N, float lys){';
    if (!s.fragmentShader.includes(egen)) throw new Error('anden.js: skRytter is gone from skygge.js');
    s.fragmentShader = s.fragmentShader
      .replace(egen, `${ANDSKYGGE_GLSL}${egen} if (lys > 0.0) lys = skAndre(P, N, lys);`)
      .replace(
        'void main() {',
        `uniform float uNr, uVis, uFase;
      void main() { if (uVis < 0.99 && fract(52.9829189 * fract(dot(gl_FragCoord.xy + uFase, vec2(0.06711056, 0.00583715)))) >= uVis) discard;`,
      );
    if (stof)
      s.vertexShader = s.vertexShader.replace(
        'void main() {',
        `attribute vec3 stedB, retB; uniform float uMel;
        vec3 stedMel(){ return mix(position, stedB, uMel); }
        vec3 retMel(){ return mix(normal, retB, uMel); }
        #define position stedMel()
        #define normal retMel()
        void main() {`,
      );
  };
  m.customProgramCacheKey = () => key;
}

/**
 * En anden spiller, som han ses på bakken. Alt er bygget i hans egen tråd, og her tegnes han med tre kald: kroppen med ski, bukserne og overdelen.
 * Kroppens dele flyttes af grafikkortet. Tøjets punkter er regnet i tråden for hver stilling, der er kommet over nettet, og grafikkortet lader dem glide fra den ene til den næste.
 * For ens eget spil koster han derfor næsten kun det, han fylder på skærmen.
 */
export class Anden {
  constructor(P) {
    this.segs = P.segs;
    this.rod = new Group();
    this.rod.visible = false;
    this.rod.matrixAutoUpdate = false;
    this.midte = new Vector3(); // mellem bækken og bryst
    this.v = new Vector3(); // så langt har han flyttet sig siden sidste billede
    this.teksturer = [];
    this.trin = [...P.moenstre.map((q) => () => laegMoenster(...q)), ...P.vaev.map((q) => () => laegVaev(...q))]; // små stykker arbejde for grafikkortet, som andre.js tager ét ad gangen
    this.relieffer = [];
    this.led = P.stave ? [new Float32Array(14), new Float32Array(14)] : null; // stavene i de to stillinger
    this.u = { uNr: { value: 0 }, uVis: { value: 0 }, uFase: { value: 0 }, uMel: { value: 0 } };
    this.nu = [-1, -1]; // de to stillinger, tøjets punkter ligger i
    const G = (o, A) => {
        const g = new BufferGeometry();
        for (const [k, a, n] of A) g.setAttribute(k, a.isBufferAttribute ? a : fast(a, n));
        g.setIndex(fast(o.ix, 1));
        return g;
      },
      net = (m) => {
        m.matrixAutoUpdate = false;
        this.rod.add(m);
        return m;
      },
      tek = (b) => {
        const t = billede(b);
        this.teksturer.push(t);
        return t;
      },
      K = P.krop,
      ben = Array.from({ length: 26 }, () => new Bone()); // én pr. kropsdel, og stavene til sidst
    for (const b of ben) b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false;
    // skiens stykker regnes fra skiens midte, så et punkt mellem to stykker kan følge dem begge
    this.skelet = new Skeleton(
      ben,
      ben.map((_, i) => new Matrix4().makeTranslation(0, 0, i < 14 || i > 23 ? 0 : -P.segs[(i - 14) % 5].zc)),
    );
    this.krop = net(
      new SkinnedMesh(
        G(K, [
          ['position', K.pos, 3],
          ['normal', K.nrm, 3],
          ['color', K.farve, 3],
          ['farve2', K.farve2, 4],
          ['uv', K.uv, 2],
          ['flade', K.flade, 3],
          ['flade2', K.flade2, 2],
          ['skinIndex', K.ben, 4],
          ['skinWeight', K.vaegt, 4],
        ]),
        kropMateriale(tek(P.ark), P.hoved),
      ),
    );
    this.krop.bind(this.skelet, new Matrix4());
    this.krop.boundingSphere = new Sphere(this.midte, 1.7); // ellers regner three den ud fra alle punkter
    const dyn = (n) => new BufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage);
    this.stof = ['pants', 'jacket'].map((k) => {
      const o = P.stof[k],
        m = stofMateriale(k),
        u = m.userData.u,
        saet = (til, v) => {
          if (v.a) til.fromArray(v.a);
          else if (v.l) v.l.forEach((x, i) => saet(til[i], x));
        };
      for (const [navn, v] of Object.entries(P.farver[k])) {
        if (!u[navn]) continue;
        if (navn === 'uTrykN') this.#relief(u.uTrykN, tek(v.t), trykRelief);
        else if (v.t) {
          u[navn].value = tek(v.t);
          if (navn === 'uArk') this.#relief(u.uArkN, u.uArk.value, arkRelief);
        } else if ('v' in v) u[navn].value = v.v;
        else saet(u[navn].value, v);
      }
      const L = [0, 1].map(() => ({ sted: dyn(o.n), ret: dyn(o.n) })),
        g = G(o, [
          ['position', L[0].sted],
          ['normal', L[0].ret],
          ['stedB', L[1].sted],
          ['retB', L[1].ret],
          ['rest', o.rest, 3],
          ['info', o.info, 2],
        ]);
      g.boundingSphere = new Sphere(new Vector3(), 1.7);
      return Object.assign(net(new Mesh(g, m)), { n: o.n, L });
    });
    this.alle = [this.krop, ...this.stof];
    for (const m of this.alle) somAnden(m.material, this.u, m !== this.krop);
  }

  /** En tegning med højder bliver til hældninger på grafikkortet, som riderview.js gør det for ens egen rytter. */
  #relief(felt, t, regn) {
    this.trin.push((gl) => {
      const r = regn(gl, t);
      this.relieffer.push(r);
      felt.value = r.texture;
    });
  }
  /** Lægger tøjet i en stilling (fra tråden) ind på plads i = 0 (før) eller 1 (efter). */
  #laeg(i, lager) {
    let v = 0;
    for (const { L, n } of this.stof)
      for (const q of [L[i].sted, L[i].ret]) {
        q.array.set(new Float32Array(lager, v, n * 3));
        q.needsUpdate = true;
        v += n * 12;
      }
    this.led?.[i].set(new Float32Array(lager, v, 14));
  }
  /** a og b = {nr, lager}: tøjet i stillingen før og efter. Mens tiden går, bliver «efter» til «før», og så skal kun den nye sendes til grafikkortet. */
  toej(a, b) {
    if (this.nu[0] !== a.nr && this.nu[1] === a.nr) {
      this.nu.reverse();
      this.led?.reverse();
      for (const m of this.stof) {
        m.L.reverse();
        const g = m.geometry;
        g.setAttribute('position', m.L[0].sted);
        g.setAttribute('normal', m.L[0].ret);
        g.setAttribute('stedB', m.L[1].sted);
        g.setAttribute('retB', m.L[1].ret);
      }
    }
    [a, b].forEach((q, i) => {
      if (this.nu[i] === q.nr) return;
      this.#laeg(i, q.lager);
      this.nu[i] = q.nr;
    });
  }
  /** S = hvor alle hans dele er nu, k = hvor langt vi er fra den ene stilling til den anden, vis = 0-1, oeje = kameraets sted, fase = rasteret skifter for hvert billede. flyt = hans tøj er bagud, og stavene skal flyttes med det (andre.js). */
  tegn(S, k, vis, oeje, fase, flyt = null) {
    const c = _c.set((S[0] + S[14]) / 2, (S[1] + S[15]) / 2, (S[2] + S[16]) / 2);
    this.v.copy(c).sub(this.midte);
    if (!this.rod.visible || this.v.lengthSq() > 16) this.v.set(0, 0, 0); // flyttet uden at bevæge sig derhen
    this.midte.copy(c);
    for (let i = 0, e = 0; e < S.length; i++, e += 7)
      this.skelet.bones[i].matrixWorld.compose(_p.fromArray(S, e), _q.fromArray(S, e + 3), _en);
    if (this.led) {
      mellem(...this.led, k, _s);
      flyt?.(_s);
      for (const i of [0, 1])
        this.skelet.bones[24 + i].matrixWorld.compose(_p.fromArray(_s, i * 7), _q.fromArray(_s, i * 7 + 3), _en);
    }
    // hvilken side af kroppen kameraet ser: så ligger den fjerne side af trøjens kant bagest (stof.js)
    _p.copy(oeje)
      .sub(c)
      .normalize()
      .applyQuaternion(_q.set(-S[3], -S[4], -S[5], S[6]));
    _q.fromArray(S, 3); // tøjets punkter er regnet i bækkenets egne retninger
    for (const m of this.stof) {
      m.matrix.compose(c, _q, _en);
      m.matrixWorld.copy(m.matrix);
      m.material.userData.u.uKam.value.copy(_p);
    }
    this.u.uMel.value = k;
    this.u.uVis.value = vis;
    this.u.uFase.value = (fase % 64) * 5.588238;
    this.rod.visible = true;
  }
  /** Det første billede med noget nyt er langt, for dér gør grafikkortet det sidste klar. Derfor kommer hans tre stykker med ét ad gangen, mens han stadig er usynlig (uVis = 0). Uden m er de med alle sammen, som de skal være. */
  varm(m) {
    this.rod.visible = !!m;
    for (const o of this.alle) {
      o.visible = !m || o === m;
      o.frustumCulled = !m;
    }
  }
  skjul() {
    this.rod.visible = false;
    this.v.set(0, 0, 0);
  }
  fjern() {
    this.rod.removeFromParent();
    // den førstes materialer bliver liggende. Så er shaderne oversat, når den næste kommer
    behold ??= this.alle.map((m) => m.material);
    for (const m of this.alle) {
      m.geometry.dispose();
      if (!behold.includes(m.material)) m.material.dispose();
    }
    for (const t of this.teksturer) {
      t.dispose();
      t.source.data = null;
    }
    for (const r of this.relieffer) r.dispose();
    this.skelet.dispose();
  }
}
let behold;
const _c = new Vector3(),
  _p = new Vector3(),
  _q = new Quaternion(),
  _s = new Float32Array(14),
  _en = new Vector3(1, 1, 1);
