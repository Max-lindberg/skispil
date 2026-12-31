/** Så meget holder en binding på en park-skiløbers indstilling (omkring 9 på skalaen). */
const HOLD = {
    vrid: 95, // Nm om skinnebenet: tåstykket slipper til siden
    frem: 340, // Nm forover, bagover og til siden: hælstykket slipper opad
    traek: 1500, // N lige op ad støvlen
  },
  TRAEG = 0.007, // en binding er elastisk: et slag, der er kortere end det her, når den at tage, s
  HUSK = 0.09; // og så længe huskes et hårdt nedslag. Var det dét, der fældede ham, går skien af, når han falder

/**
 * Bindingerne. De måles i støvlen: det led, der overfører kraften mellem skinneben og støvle, siger, hvor hårdt der vrides og trækkes.
 * En ski går kun af, når han er styrtet. Så længe han står, holder de, også i en landing, der er lige ved at gå galt.
 * Skien er sin egen krop hele tiden. Den slippes bare fri, og så glider og snurrer den videre, til bremsen under bindingen standser den (rider.js).
 */
export class Bindinger {
  constructor(sim) {
    this.sim = sim;
    this.nulstil();
  }
  nulstil() {
    this.nu = [0, 0]; // belastningen i forhold til det, bindingen holder
    this.top = [0, 0];
  }

  /** Kaldes i hvert fysikskridt. */
  step(dt) {
    const { rider: r, ctrl: c } = this.sim;
    if (r.gear === 'board' || (!c.crashed && c.landT > 0.4)) return;
    for (const s of r.skis) {
      const i = s.i;
      if (s.released) continue;
      const m = this.#last(r, i, dt);
      this.nu[i] += (m - this.nu[i]) * Math.min(1, dt / TRAEG);
      this.top[i] = Math.max(this.nu[i], this.top[i] * Math.exp(-dt / HUSK));
      if (c.crashed && this.top[i] > 1) this.#slip(s);
    }
  }
  /** Hvor hårdt trækkes der i støvlen lige nu? 1 = bindingen slipper. */
  #last(r, i, dt) {
    const j = r.joints[i ? 'ankleR' : 'ankleL'].c,
      // samme genbrugte Vec3 fra Jolt, så hvert tal læses med det samme
      q = j.GetTotalLambdaMotor(),
      mx = q.GetX(),
      my = q.GetY(),
      mz = q.GetZ(),
      p = j.GetTotalLambdaPosition(),
      a = (9 + i * 3) * 9, // skinnebenets længde i verden
      op = p.GetX() * r.R[a + 1] + p.GetY() * r.R[a + 4] + p.GetZ() * r.R[a + 7];
    return (
      Math.max(
        Math.abs(j.GetTotalLambdaTwist() + mx) / HOLD.vrid,
        Math.hypot(j.GetTotalLambdaSwingY() + my, j.GetTotalLambdaSwingZ() + mz) / HOLD.frem,
        Math.max(0, op) / HOLD.traek,
      ) / dt
    );
  }
  #slip(s) {
    const { sim } = this,
      r = sim.rider,
      a = s.mid * 3;
    if (!r.release(s.i)) return;
    sim.emit('release', { ski: s.i });
    // til lyd og stænk: hvilken side, hvor, hvor hurtigt og hvor hårdt
    sim.emit('binding', {
      ski: s.i,
      side: s.i ? 1 : -1,
      x: r.pos[a],
      y: r.pos[a + 1],
      z: r.pos[a + 2],
      fart: Math.hypot(r.vel[a], r.vel[a + 1], r.vel[a + 2]),
      kraft: this.top[s.i],
    });
  }
}
