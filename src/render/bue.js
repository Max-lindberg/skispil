import { Quaternion, Vector3 } from 'three';

/**
 * Skiens tegnede bue. Fysikken kender fem stive stykker med fjedrende led imellem. Tegnes de direkte, knækker skien ved hvert led.
 * Her lægges en glat kurve gennem dem: den går gennem midten af hvert stykke i stykkets egen retning og krummer jævnt imellem.
 * Kurven er kun til øjet. Den føjer ingen bøjning til, og er stykkerne på linje, er skien lige.
 */
export class Bue {
  /** segs: stykkerne fra halen (+z) til snuden (-z) med midte zc og længde len. del: antal led fra stykke til stykke. */
  constructor(segs, del = 6) {
    const K = (this.K = []), // kurvens faste punkter: hvert stykkes midte, men for og bag støvlen på det midterste, som er længere
      flad = Math.max(0, segs[2].len - segs[1].len) / 2; // så ligger leddet midt mellem to punkter, og krumningen bliver jævn hele vejen
    segs.forEach((s, i) => {
      for (const l of i === 2 && flad ? [flad, -flad] : [0])
        K.push({ s: i, l, z: s.zc + l, p: new Vector3(), d: new Vector3(), q: new Quaternion() });
    });
    this.led = [];
    K.forEach((k, i) => {
      const n = K[i + 1];
      this.led.push({ z: k.z, a: k, b: k, t: 0 });
      if (n && n.s !== k.s)
        for (let j = 1; j < del; j++) this.led.push({ z: k.z + ((n.z - k.z) * j) / del, a: k, b: n, t: j / del });
    });
  }
  /** Punktet z på skien hører til leddene a og b med vægten t på b. Uden for de yderste led følger det enden. */
  led2(z) {
    const L = this.led,
      n = L.length - 1;
    if (z >= L[0].z) return [0, 0, 0];
    if (z <= L[n].z) return [n, n, 0];
    let a = 0;
    while (z < L[a + 1].z) a++;
    const t = (L[a].z - z) / (L[a].z - L[a + 1].z);
    return [a, a + 1, t * t * (3 - 2 * t)];
  }
  /** S = [x,y,z,qx,qy,qz,qw] pr. krop, krop = nummeret på halens stykke. skriv(led, sted, drejning) kaldes for hvert led. */
  regn(S, krop, skriv) {
    for (const k of this.K) {
      const e = (krop + k.s) * 7;
      k.q.set(S[e + 3], S[e + 4], S[e + 5], S[e + 6]);
      k.d.set(0, 0, -1).applyQuaternion(k.q);
      k.p.set(S[e], S[e + 1], S[e + 2]).addScaledVector(k.d, -k.l);
    }
    this.led.forEach(({ a, b, t }, i) => {
      if (!t) return skriv(i, a.p, a.q);
      const D = a.z - b.z,
        t2 = t * t,
        t3 = t2 * t;
      _p.copy(a.p)
        .multiplyScalar(2 * t3 - 3 * t2 + 1)
        .addScaledVector(a.d, D * (t3 - 2 * t2 + t))
        .addScaledVector(b.p, 3 * t2 - 2 * t3)
        .addScaledVector(b.d, D * (t3 - t2));
      // kurvens egen retning i punktet
      _d.copy(a.p)
        .multiplyScalar(6 * t2 - 6 * t)
        .addScaledVector(a.d, D * (3 * t2 - 4 * t + 1))
        .addScaledVector(b.p, 6 * t - 6 * t2)
        .addScaledVector(b.d, D * (3 * t2 - 2 * t))
        .normalize();
      _q.copy(a.q).slerp(b.q, t);
      _r.setFromUnitVectors(_v.set(0, 0, -1).applyQuaternion(_q), _d);
      skriv(i, _p, _q.premultiply(_r));
    });
  }
}
const _p = new Vector3(),
  _d = new Vector3(),
  _v = new Vector3(),
  _q = new Quaternion(),
  _r = new Quaternion();
