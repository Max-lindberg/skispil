import { emptyInput } from './core/controller.js';
import { FINGRE } from './enhed.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** Dødzone og en blød start: et lille skub til pinden giver et lille sving, og fuldt udslag giver stadig alt. */
export const pind = (x, y, blød = 1, d = 0.1) => {
  const l = Math.hypot(x, y);
  if (l < d) return [0, 0];
  const k = Math.min(1, (l - d) / (0.95 - d)) ** blød / l;
  return [x * k, y * k];
};
/** Kun den lodrette vej: lidt skæv pind tæller ikke, og halvt udslag er halvt så meget. */
export const lodret = (v) => Math.sign(v) * clamp((Math.abs(v) - 0.1) / 0.8, 0, 1);
/**
 * Fold i luften: pindene lodret hver sin vej, op er plus. Venstre op og højre ned = strakt (1), venstre ned og højre op = tuck (-1).
 * Den pind, der er mindst ude, bestemmer hvor meget. Så skal begge være med, og én pind alene gør, som den plejer.
 */
export const foldAf = (v, h) => (v * h < 0 ? Math.sign(v) * Math.min(Math.abs(v), Math.abs(h)) : 0);

/** Knapperne i den rækkefølge, browseren giver dem ("standard mapping"). Den er ens for PS4, PS5 og Xbox. */
export const PAD = {
  cross: 0,
  circle: 1,
  square: 2,
  triangle: 3,
  l1: 4,
  r1: 5,
  l2: 6,
  r2: 7,
  create: 8,
  options: 9,
  l3: 10,
  r3: 11,
  up: 12,
  down: 13,
  left: 14,
  right: 15,
  ps: 16,
  touch: 17,
};
const PS = {
  cross: '✕',
  circle: '○',
  square: '□',
  triangle: '△',
  l1: 'L1',
  r1: 'R1',
  l2: 'L2',
  r2: 'R2',
  create: 'Share',
  options: 'Options',
  l3: 'L3',
  r3: 'R3',
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
  touch: 'Touchpad',
};
/** Det, der står på den controller, man har i hånden. */
export const PADS = {
  ps4: { navn: 'PS4-controller', k: PS },
  ps5: { navn: 'PS5-controller', k: { ...PS, create: 'Create' } },
  xbox: {
    navn: 'Xbox-controller',
    k: {
      ...PS,
      cross: 'A',
      circle: 'B',
      square: 'X',
      triangle: 'Y',
      l1: 'LB',
      r1: 'RB',
      l2: 'LT',
      r2: 'RT',
      create: 'View',
      options: 'Menu',
      l3: 'LS',
      r3: 'RS',
    },
  },
  andet: { navn: 'Controller', k: PS },
};
export const padType = (id = '') =>
  /05c4|09cc|0ba0|dualshock/i.test(id)
    ? 'ps4'
    : /0ce6|0df2|dualsense/i.test(id)
      ? 'ps5'
      : /045e|xbox|xinput/i.test(id)
        ? 'xbox'
        : 'andet';

const NUL = { value: 0, pressed: false },
  RAA = [1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11, 14, 15, 16, 17, 12, 13];
/** Kender browseren ikke PS4-controlleren, kommer knapperne i controllerens egen rækkefølge. Her lægges de på plads. */
function paaPlads(p) {
  if (p.mapping === 'standard' || !/054c/i.test(p.id)) return p;
  const buttons = RAA.map((i) => p.buttons[i] ?? NUL),
    h = Math.round(((p.axes[9] ?? 9) + 1) * 3.5); // krydset kommer som én akse: 0 = op, 2 = højre, 4 = ned, 6 = venstre, og de ulige er på skrå
  if (h >= 0 && h < 8)
    for (const [i, r] of [
      [12, 0],
      [15, 2],
      [13, 4],
      [14, 6],
    ])
      if (Math.min((h - r + 8) % 8, (r - h + 8) % 8) < 2) buttons[i] = { value: 1, pressed: true };
  return {
    id: p.id,
    index: p.index,
    vibrationActuator: p.vibrationActuator,
    axes: [p.axes[0], p.axes[1], p.axes[2], p.axes[5] ?? p.axes[3]],
    buttons,
  };
}

/**
 * Samler controller, tastatur og fingre (touch.js) til spillets felter. Der er ingen trick-knapper: højre pind (eller piletasterne) ER overkroppen.
 * Musen bruges kun i menuerne.
 */
export class Input {
  constructor() {
    this.keys = new Set();
    this.out = emptyInput();
    this.last = this.uden = FINGRE ? 'touch' : 'tast'; // det, man sidst brugte: tast, touch eller pad. uden = når der ingen controller er
    this.type = 'ps4';
    this.prev = [];
    this.on = {};
    this.invertY = false;
    this.ryst = 1;
    this.enabled = true;
    this.skriver = false; // chatten er åben (ui/chat.js)
    addEventListener('keydown', (e) => {
      // Et felt beholder sine egne taster. Kun Esc går videre fra en skyder, for flere faner i menuen åbner med fokus på en, og Esc skal stadig lukke
      if (e.target.closest?.('input,select,textarea') && !(e.code === 'Escape' && e.target.type === 'range')) return;
      if (
        e.code === 'Escape' ||
        (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) && this.enabled)
      )
        e.preventDefault();
      if (!e.repeat) this.fire('key:' + e.code, e);
      this.keys.add(e.code);
      this.last = 'tast';
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('gamepadconnected', (e) => {
      this.type = padType(e.gamepad.id);
      this.last = 'pad';
      this.fire('klar', this.type);
    });
    addEventListener('gamepaddisconnected', () => {
      if (this.pad()) return;
      this.last = this.uden;
      this.fire('væk');
    });
  }
  fire(n, e) {
    this.on[n]?.(e);
    this.on.any?.(n, e);
  }
  /** Den controller, der sidst blev trykket på. */
  pad() {
    let b = null;
    for (const p of navigator.getGamepads?.() ?? []) {
      if (!p || p.connected === false || p.axes.length < 4) continue;
      if (p.buttons.some((q) => (q.value ?? q) > 0.5)) this.padI = p.index;
      if (!b || p.index === this.padI) b = p;
    }
    if (b) this.type = padType(b.id);
    return b && paaPlads(b);
  }
  /** Navnene på knapperne lige nu, fx {l2: 'L2'} på PlayStation og {l2: 'LT'} på Xbox. */
  get navne() {
    return PADS[this.type].k;
  }

  /** Læses én gang pr. billede. */
  read(dt) {
    const o = this.out,
      d = (...c) => c.some((k) => this.keys.has(k)),
      p = this.pad();
    // tastaturets læn kommer blødt ind, som en pind
    this.kl = (this.kl ?? 0) + clamp((d('KeyD') ? 1 : 0) - (d('KeyA') ? 1 : 0) - (this.kl ?? 0), -dt * 5.5, dt * 5.5);
    this.kf = (this.kf ?? 0) + clamp((d('KeyW') ? 1 : 0) - (d('KeyS') ? 1 : 0) - (this.kf ?? 0), -dt * 6, dt * 6);
    let tx = (d('ArrowRight') ? 1 : 0) - (d('ArrowLeft') ? 1 : 0),
      ty = (d('ArrowUp') ? 1 : 0) - (d('ArrowDown') ? 1 : 0);
    const l = Math.max(1, Math.hypot(tx, ty));
    o.lean = this.kl;
    o.fore = this.kf;
    o.tx = tx / l;
    o.ty = ty / l;
    o.fold = foldAf(this.kf, ty);
    o.crouch = d('Space') ? 1 : 0;
    o.handL = d('KeyQ') ? 1 : 0;
    o.handR = d('KeyE') ? 1 : 0;
    o.brake = d('ShiftLeft', 'ShiftRight') ? 1 : 0;
    if (this.last === 'touch' && this.touch) Object.assign(o, this.touch(dt));
    if (this.skriver) o.brake = 1; // hænderne er optaget, så han holder ind. En controller styrer videre herunder
    if (!p) return o;
    const b = (i) => p.buttons[i]?.value ?? p.buttons[i] ?? 0,
      [lx, ly] = pind(p.axes[0], p.axes[1], 1.3),
      [rx, ry] = pind(p.axes[2], p.axes[3]);
    if (Math.abs(lx) + Math.abs(ly) + Math.abs(rx) + Math.abs(ry) > 0.05 || p.buttons.some((q) => (q.value ?? q) > 0.3))
      this.last = 'pad';
    if (this.last === 'pad') {
      o.lean = lx;
      o.fore = -ly;
      o.tx = rx;
      o.ty = -ry * (this.invertY ? -1 : 1);
      o.fold = foldAf(lodret(-p.axes[1]), lodret(-p.axes[3])); // pindenes rigtige stilling, også når højre pind er vendt
      o.crouch = Math.max(b(PAD.l1), b(PAD.cross));
      o.handL = b(PAD.l2);
      o.handR = b(PAD.r2);
      o.brake = Math.max(b(PAD.circle), b(PAD.r1));
    }
    for (const [n, i] of Object.entries(PAD)) {
      const v = b(i) > 0.5;
      if (v && !this.prev[i]) this.fire('pad:' + n);
      this.prev[i] = v;
    }
    return o;
  }
  /** Rystelser i controlleren, eller i telefonen, hvis den kan (Android). */
  rumble(strong, weak, ms) {
    strong *= this.ryst;
    weak *= this.ryst;
    if (strong + weak < 0.02) return;
    if (this.last === 'touch') return void navigator.vibrate?.(Math.round(ms * clamp(strong + weak, 0, 1) * 0.4));
    this.pad()
      ?.vibrationActuator?.playEffect?.('dual-rumble', {
        startDelay: 0,
        duration: ms,
        strongMagnitude: clamp(strong, 0, 1),
        weakMagnitude: clamp(weak, 0, 1),
      })
      ?.catch?.(() => {});
  }
}
