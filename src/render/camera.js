import { Quaternion, Vector3 } from 'three';
import { clamp, lerp } from '../core/math.js';

const V = (x, y, z) => new Vector3(x, y, z),
  UP = V(0, 1, 0);
export const VIEWS = {
  follow: 'Behind the rider',
  film: 'Fisheye filmer',
  close: 'Close-up',
  side: 'From the side',
  low: 'Low',
  front: 'From the front',
  head: 'Helmet cam',
  krop: 'Body cam',
};

/** Kritisk dæmpet fjeder: bevæger sig blødt mod målet uden ryk i starten og uden at svinge over. Regnet eksakt, så den er ens ved alle billedhastigheder. */
class Blød {
  constructor(w) {
    this.w = w;
    this.x = null;
    this.v = 0;
  }
  til(m, dt, w = this.w) {
    if (this.x === null) return (this.x = m);
    const e = Math.exp(-w * dt),
      d = this.x - m,
      q = (this.v + w * d) * dt;
    this.x = m + (d + q) * e;
    this.v = (this.v - w * q) * e;
    return this.x;
  }
}
const wrap = (a) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

/**
 * Kamera, der følger med som en god filmer: det flytter sig med farten, men lader kroppen arbejde i billedet i stedet for at hoppe med.
 * Det læner sig ind i svingene, trækker sig ud i luften og glider lidt tættere på, når grebet sidder.
 */
export class FollowCam {
  constructor(cam) {
    this.cam = cam;
    this.view = 'follow';
    this.pos = V(0, 0, 0);
    this.p = V(0, 0, 0); // det punkt, kameraet følger
    this.vs = V(0, 0, 0);
    this.cs = V(0, 0, 0);
    this.fresh = true;
    this.shake = 0;
    this.st = 0;
    this.paa = new Quaternion(); // hvor kameraet på kroppen peger hen
    this.vip = 0.0; // så meget er det vippet op i forhold til brystet
    this.reset();
  }
  reset() {
    this.fresh = true;
    this.op?.nulstil();
    const B = (w) => new Blød(w);
    Object.assign(this, {
      yaw: B(4.2),
      pit: B(3),
      ox: B(6),
      oy: B(6),
      oz: B(6),
      lx: B(8),
      ly: B(8),
      lz: B(8),
      fv: B(3.5),
      rul: B(3.2),
      lift: B(9),
      luft: B(2.6),
      greb: B(2.4),
      hoej: B(5),
      slag: B(16),
      dirX: B(30),
      dirY: B(30),
    });
  }
  /** c = krop, v = fart, S = kroppene, height(x,z) = synlig sne, air = tid i luften, grab = holder han fast? */
  update(dt, c, v, S, height, air, zoom = 1, grab = 0) {
    if (this.op?.film(this, dt, c, v, S, height, air, zoom, grab)) return; // en filmer på ski (operatoer.js) har de udsnit, der er filmet af nogen. «Behind the rider» og «Close-up» bliver her: lige bagved
    const sp = Math.hypot(v.x, v.z),
      ny = this.fresh,
      { view } = this;
    if (ny) {
      this.p.copy(c);
      this.vs.copy(v);
    } else {
      this.vs.lerp(v, 1 - Math.exp(-6 * dt));
      this.p.addScaledVector(this.vs, dt).lerp(c, 1 - Math.exp(-5 * dt));
      if (this.p.distanceTo(c) > 2.5) this.p.copy(c); // flyttet, ikke kørt
    }
    const P = this.p;
    // retning: vandret fart, med hældning fra bakken
    if (sp > 0.8 || ny) {
      const hx = sp > 0.8 ? v.x / sp : 0,
        hz = sp > 0.8 ? v.z / sp : -1,
        ahead = 9,
        slope = (height(P.x + hx * ahead, P.z + hz * ahead) - height(P.x - hx * 2, P.z - hz * 2)) / (ahead + 2),
        y = Math.atan2(hx, -hz);
      this.yawM = this.yaw.x === null ? y : this.yaw.x + wrap(y - this.yaw.x);
      this.pitM = clamp(slope * 0.86, -0.62, 0.12);
    }
    const y0 = this.yaw.til(this.yawM, dt, air ? 2.2 : 4.2),
      pit = this.pit.til(this.pitM, dt, air ? 1.8 : 3),
      d = _a.set(Math.sin(y0), pit, -Math.cos(y0)).normalize(),
      right = _c.crossVectors(d, UP).normalize(),
      over = Math.max(0, c.y - height(c.x, c.z) - 1.0),
      hi = this.luft.til(air > 0.12 ? Math.min(1.9, air * 0.9) : 0, dt),
      g1 = this.greb.til(grab ? 1 : 0, dt);
    let dist = 3.55,
      up = 1.0,
      side = 0,
      ahead = 2.3,
      lookUp = 0.1,
      fov = 53 + Math.min(12, sp * 0.45);
    if (view === 'close') {
      dist = 2.9;
      up = 0.6;
      ahead = 1.1;
      lookUp = 0.05;
      fov -= 4;
    } else if (view === 'side') {
      dist = 1.0;
      side = 5.4;
      up = 0.6;
      ahead = 0.6;
      fov = 50;
    } else if (view === 'low') {
      dist = 3.7;
      up = 0.02;
      side = 0.9;
      ahead = 1.4;
      lookUp = 0.35;
      fov += 9;
    } else if (view === 'front') {
      // en filmer, der kører baglæns foran ham og ser op ad bjerget: her kan man se det, der kommer bag ham
      dist = -5.4;
      side = 1.7;
      up = 0;
      ahead = -1.5;
      lookUp = 0.75;
      fov = 66;
    } else if (view === 'film') {
      // en ven på ski lige bagved, lavt og tæt på. I luften bliver han nede på sneen og filmer opad.
      dist = 2.5;
      side = 1.5;
      up = 0;
      ahead = 0.15;
      lookUp = 0.12;
      fov = 92;
    }
    zoom *= 1 - 0.13 * g1;
    dist *= zoom;
    side *= zoom;
    up *= up > 0 ? lerp(1, zoom, 0.7) : 1;
    const film = view === 'film' || view === 'front';
    _o.copy(d)
      .multiplyScalar(-(dist + 0.2 * hi))
      .addScaledVector(UP, up + (film ? 0 : hi * 0.22))
      .addScaledVector(right, side);
    this.pos.set(P.x + this.ox.til(_o.x, dt), P.y + this.oy.til(_o.y, dt), P.z + this.oz.til(_o.z, dt));
    if (film) {
      // Filmeren står selv på ski: højden følger sneen under ham, udjævnet i forhold til bakkens egen hældning, så hop og kanter ikke giver ryk.
      const { x, z } = this.pos,
        b = height.base?.(x, z) ?? 0,
        h = Math.max(...[0, 1.2, 2.4, 3.6, 4.8].map((q) => height(x + d.x * q, z + d.z * q) - b));
      this.pos.y = Math.max(
        b + this.lift.til(h, dt, h > (this.lift.x ?? h) ? 16 : 3) + 0.55 + this.hoej.til(0.3 * over, dt, 3),
        height(x, z) + 0.16,
      );
    } else {
      const g =
        Math.max(height(this.pos.x, this.pos.z), height(this.pos.x + d.x * 1.2, this.pos.z + d.z * 1.2)) +
        (view === 'low' ? 0.42 : 0.75);
      this.pos.y = Math.max(
        this.pos.y + this.lift.til(Math.max(0, g - this.pos.y), dt, g - this.pos.y > (this.lift.x ?? 0) ? 10 : 3.2),
        g - 0.22,
      );
    }
    _l.copy(d)
      .multiplyScalar(ahead)
      .addScaledVector(UP, lookUp - (film ? 0 : hi * 0.12));
    const f = this.fv.til(fov, dt),
      rul = this.rul.til(air ? 0 : clamp(-this.yaw.v * sp * 0.0075, -0.085, 0.085), dt);
    this.st += dt;
    if ((view === 'head' || view === 'krop') && S) {
      // Kameraet sidder på kroppen: på hjelmen, eller på brystet, hvor hænder, knæ og skispidser er med i billedet
      const krop = view === 'krop',
        e = krop ? 14 : 21,
        t = this.st;
      _q.set(S[e + 3], S[e + 4], S[e + 5], S[e + 6]);
      this.pos
        .set(0, 0.1, krop ? -0.27 : -0.13)
        .applyQuaternion(_q)
        .add(_b.set(S[e], S[e + 1], S[e + 2]));
      if (krop) _q.multiply(_r.setFromAxisAngle(_b.set(1, 0, 0), this.vip)); // brystet læner sig frem, så kameraet er vippet op i selen
      this.paa.slerp(_q, ny ? 1 : 1 - Math.exp(-(krop ? 12 : 14) * dt));
      this.cam.position.copy(this.pos);
      this.cam.quaternion.copy(this.paa);
      // sneen kan mærkes: små rystelser, der vokser med farten, og et slag ved landing
      const ry = (air ? 0.1 : Math.min(1, sp / 18)) * 0.0042 + this.shake * 0.02;
      this.cam.rotateX((Math.sin(t * 53) * 0.6 + Math.sin(t * 87 + 1) * 0.4) * ry);
      this.cam.rotateY(Math.sin(t * 41 + 2) * ry * 0.7);
      this.cam.rotateZ(Math.sin(t * 34 + 4) * ry * 0.8);
      this.shake *= Math.exp(-6 * dt);
      this.cam.fov = krop ? 88 : 92;
    } else {
      const t = this.st,
        rolig = this.op?.rolig, // «Steady camera»: hverken hånd eller rystelser
        hd = rolig ? 0 : film ? 1 : 0.22, // lidt hånd på kameraet
        midt = view === 'front' ? 0.25 : 0.6;
      _l.set(P.x + this.lx.til(_l.x, dt), P.y + this.ly.til(_l.y, dt), P.z + this.lz.til(_l.z, dt));
      if (film) {
        // fiskeøjet holder rytteren i midten, men uden at ryste med hans krop
        if (ny) this.cs.copy(c);
        else this.cs.addScaledVector(v, dt).lerp(c, 1 - Math.exp(-9 * dt));
        _l.lerp(_b.set(this.cs.x, this.cs.y + 0.1, this.cs.z), midt);
      }
      this.cam.position
        .copy(this.pos)
        .addScaledVector(right, (Math.sin(t * 1.9) * 0.6 + Math.sin(t * 3.7 + 1) * 0.4) * 0.018 * hd)
        .addScaledVector(UP, (Math.sin(t * 2.3 + 2) * 0.6 + Math.sin(t * 5.1) * 0.25) * 0.018 * hd);
      // Et slag i landingen: kameraet har masse, så det dykker blødt og dirrer lidt. Rystes selve pladsen, kan man ikke se, hvor man kører hen
      const ry = rolig ? 0 : this.shake;
      this.cam.position.y += this.slag.til(-0.07 * ry, dt);
      this.shake *= Math.exp(-6 * dt);
      this.cam.up.copy(UP);
      this.cam.lookAt(_l);
      this.cam.rotateX(this.dirX.til(0.011 * ry * (Math.sin(t * 47) * 0.6 + Math.sin(t * 31 + 1) * 0.5), dt));
      this.cam.rotateY(this.dirY.til(0.009 * ry * (Math.sin(t * 39 + 2) * 0.6 + Math.sin(t * 26) * 0.5), dt));
      this.cam.rotateZ(rul + Math.sin(t * 1.3 + 0.5) * 0.006 * hd);
      this.cam.fov = f;
    }
    this.cam.updateProjectionMatrix();
    this.fresh = false;
  }
  bump(x) {
    this.shake = Math.min(1.4, this.shake + x);
  }
}
const _a = V(0, 0, 0),
  _b = V(0, 0, 0),
  _c = V(0, 0, 0),
  _o = V(0, 0, 0),
  _l = V(0, 0, 0),
  _q = new Quaternion(),
  _r = new Quaternion();

/** Kredser om et punkt: garderobe og redigering. */
export class OrbitCam {
  constructor(cam) {
    this.cam = cam;
    this.yaw = 0.5;
    this.pitch = 0.12;
    this.dist = 3.6;
    this.t = V(0, 0, 0);
    this.shift = 0;
  }
  drag(dx, dy) {
    this.yaw -= dx * 0.008;
    this.pitch = clamp(this.pitch + dy * 0.006, -0.2, 1.35);
  }
  zoom(d) {
    this.dist = clamp(this.dist * Math.exp(d * 0.0012), 1.1, 14);
  }
  update(c, height, base = 0) {
    const a = this.yaw + base,
      p = this.pitch,
      o = _a.set(Math.sin(a) * Math.cos(p), Math.sin(p), Math.cos(a) * Math.cos(p));
    this.cam.position.copy(c).addScaledVector(o, this.dist);
    const g = height(this.cam.position.x, this.cam.position.z) + 0.2;
    if (this.cam.position.y < g) this.cam.position.y = g;
    this.cam.up.copy(UP);
    this.cam.lookAt(c);
    this.cam.fov = 38;
    this.cam.updateProjectionMatrix();
    if (this.shift) {
      // flyt billedet til siden, så menuen ikke dækker rytteren
      const r = _b.setFromMatrixColumn(this.cam.matrixWorld.makeRotationFromQuaternion(this.cam.quaternion), 0);
      this.cam.position.addScaledVector(r, this.shift * this.dist);
    }
  }
}
