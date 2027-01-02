import { grabPose } from '../core/reach.js';
import { h, nf, slider } from './dom.js';
import { GrabDrag } from './grab-drag.js';

// Samme rækkefølge som PART i pose.js. Figuren ses forfra.
const names = [
  'Pelvis',
  'Belly',
  'Chest',
  'Head',
  'Left shoulder',
  'Left elbow',
  'Right shoulder',
  'Right elbow',
  'Left thigh',
  'Left knee',
  'Left ankle',
  'Right thigh',
  'Right knee',
  'Right ankle',
];

function mannequin(select) {
  const root = h(
    'div.mannequin',
    { role: 'group', 'aria-label': 'Rider body parts' },
    h('span', { 'aria-hidden': 'true' }, 'R'),
    h('span', { 'aria-hidden': 'true' }, 'L'),
  );
  // Hver flade er en rigtig knap, også for tastatur og controller.
  const part = (id, x, y, w, height, path, detail = '', flip = false) => {
    const left = flip ? 152 - x - w : x;
    root.append(
      h('button', {
        'data-part': id,
        'aria-label': names[id],
        title: names[id],
        style: `left:${(100 * left) / 152}%;top:${(100 * y) / 278}%;width:${(100 * w) / 152}%;height:${(100 * height) / 278}%`,
        html: `<svg viewBox="0 0 ${w} ${height}" aria-hidden="true" fill="currentColor">
        <g${flip ? ` transform="translate(${w} 0) scale(-1 1)"` : ''}>
        <path d="${path}"/><g fill="#10161e" fill-opacity=".36">${detail}</g></g></svg>`,
        onclick: () => select(id),
      }),
    );
  };
  part(
    3,
    55,
    2,
    42,
    41,
    'M3 22Q1 2 21 2T39 22L36 31 29 38Q21 42 13 38L6 31Z',
    '<path fill-opacity=".88" d="M4 16Q21 12 38 16L35 26Q31 30 24 26Q21 23 18 26Q11 30 7 26Z"/><path fill="white" fill-opacity=".72" d="M9 18L19 17 13 24H9Z"/>',
  );
  part(
    2,
    48,
    44,
    56,
    40,
    'M3 6L14 1 28 5 42 1 53 6Q55 20 49 38H7Q1 20 3 6Z',
    '<path d="M27 5H29V38H27ZM5 17L23 25 6 21ZM51 17L33 25 50 21Z"/>',
  );
  part(
    1,
    51,
    84,
    50,
    25,
    'M4 1H46L48 20Q48 23 45 23H5Q2 23 2 20Z',
    '<path d="M24 1H26V23H24ZM4 17L16 10V13L4 20ZM46 17L34 10V13L46 20Z"/>',
  );
  part(0, 48, 109, 56, 28, 'M5 1H51L54 20 34 26 28 22 22 26 2 20Z', '<path d="M5 5H51L52 9H4ZM25 14H31L28 22Z"/>');
  for (const left of [false, true]) {
    const arm = left ? 4 : 6,
      leg = left ? 8 : 11;
    part(arm, 19, 49, 30, 47, 'M2 40L10 10Q14 0 26 2Q31 7 28 17L20 45Z', '<path d="M8 17L28 22 27 26 7 21Z"/>', left);
    part(
      arm + 1,
      3,
      95,
      37,
      59,
      'M17 1L35 6 23 37 19 46Q18 49 15 46L14 51Q9 61 2 54Q0 50 5 38L7 34Z',
      '<path d="M6 36L22 41 24 36 8 31Z"/>',
      left,
    );
    part(leg, 39, 134, 37, 56, 'M11 1L35 7 34 30 28 54 3 50 4 28Z', '<path d="M8 20L19 22 17 33 6 31Z"/>', left);
    part(
      leg + 1,
      35,
      187,
      34,
      57,
      'M7 1L32 5 26 54 3 52 1 37Z',
      '<path d="M6 10L26 13 24 20 5 17ZM4 41L27 44 26 47 4 44Z"/>',
      left,
    );
    part(
      leg + 2,
      24,
      242,
      40,
      32,
      'M13 1L37 3 38 27Q38 30 35 30H3Q0 26 3 20L12 15Z',
      '<path d="M13 8L33 10 33 13 13 11ZM2 24H38V27H2Z"/>',
      left,
    );
  }
  return root;
}

const deg = (v) => `${nf(v)}°`,
  cm = (v) => `${nf(v * 100)} cm`;

// Skyder og træk i billedet bruger samme grænser, enheder og nulstilling.
function controls(id, hand, board, base, sk) {
  const side = [4, 5, 8, 9, 10].includes(id) ? 'left' : 'right',
    arm = id < 6 ? 0 : 1,
    field = (group, key, name, min, max, step = 1, fmt = deg, initial = 0) => ({
      group,
      key,
      name,
      min,
      max,
      step,
      fmt,
      initial,
    }),
    leg = (...args) => field(side, ...args);
  if (id === 0)
    return [
      field('pelvis', 'lean', 'Lean forward', -55, 55),
      field('pelvis', 'side', 'Lean sideways', -40, 40),
      field('pelvis', 'twist', 'Twist', -45, 45),
      field('pelvis', 'shiftX', 'Shift sideways', -0.2, 0.2, 0.005, cm),
      field('pelvis', 'shiftZ', 'Shift forward', -0.2, 0.2, 0.005, cm),
      field('pelvis', 'height', 'Height', -0.25, 0.25, 0.01, (v) => cm(v * (sk.thigh + sk.shin))),
    ];
  if (id <= 3) {
    const group = ['', 'belly', 'chest', 'head'][id],
      head = id === 3;
    return [
      field(group, head ? 'nod' : 'lean', head ? 'Nod' : 'Bend forward', -50, 50),
      field(group, head ? 'tilt' : 'side', head ? 'Tilt' : 'Bend sideways', -40, 40),
      field(group, head ? 'turn' : 'twist', head ? 'Turn' : 'Twist', -50, 50),
    ];
  }
  if (id <= 7) {
    if (id % 2 === 0 && arm !== hand)
      return [
        field('free', 'x', 'Hand sideways', -0.7, 0.7, 0.01, cm, base.free.x),
        field('free', 'y', 'Hand up', -0.55, 0.7, 0.01, cm, base.free.y),
        field('free', 'z', 'Hand back', -0.6, 0.6, 0.01, cm, base.free.z),
      ];
    return ['out', 'up', 'back'].map((name, j) =>
      leg('elbow' + 'XYZ'[j], 'Elbow ' + name, -1, 1, 0.02, (v) => nf(v, 2), base.pole[arm].getComponent(j)),
    );
  }
  if (id === 8 || id === 11) return [leg('out', 'Swing out', -35, 45), leg('swing', 'Swing forward', -30, 40)];
  if (id === 9 || id === 12) return [leg('knee', 'Bend', -25, 55)];
  const ankle = [
    leg('ankle', board ? 'Flex ankle' : 'Point the toes', -35, 35),
    leg('edge', board ? 'Lean shin sideways' : 'Tilt the edge', -25, 25),
  ];
  if (!board)
    ankle.push(
      leg('turn', 'Turn the foot', -30, 30),
      leg('skiX', 'Ski out', -0.18, 0.18, 0.005, cm),
      leg('skiZ', 'Ski forward', -0.16, 0.16, 0.005, cm),
      leg('raise', 'Raise the ski', 0, 0.28, 0.005, cm),
    );
  return ankle;
}

export class GrabEditor {
  constructor(game, selected, change, remember) {
    this.game = game;
    this.id = selected;
    this.change = change;
    this.remember = remember;
    this.figure = mannequin((id) => this.select(id));
    this.fields = h('div.pose-fields');
    this.heading = h('strong', { 'aria-live': 'polite' });
    this.info = h('p');
    this.root = h(
      'div.pose-editor',
      null,
      h('p', null, 'Pick a part here or drag it on the rider. Drag the background to turn.'),
      h('div.pose-grid', null, this.figure, h('div', null, this.heading, this.fields, this.info)),
      h(
        'div.row',
        null,
        h('button', { onclick: () => this.reset(false) }, 'Reset this part'),
        h('button', { onclick: () => this.reset(true) }, 'Reset body'),
      ),
    );
    this.drag = new GrabDrag(game, this, names);
  }
  // Nyt greb eller ny stance. Hvilken arm der er fri kan være skiftet.
  refresh(spec) {
    this.spec = spec;
    const { i, G, si, side } = spec,
      r = this.game.sim.rider;
    const base = grabPose(r, i, { ...G, krop: null }, si, side);
    this.options = names.map((_, id) => controls(id, i, r.gear === 'board', base, r.sk));
    this.select(this.id);
  }
  select(id, reveal = false) {
    this.id = id;
    this.remember(id);
    const { G, i } = this.spec;
    this.heading.textContent = names[id];
    this.info.textContent =
      id === 4 + 2 * i
        ? 'The hand stays on the edge. Move the elbow to rotate the upper arm.'
        : [10, 13].includes(id) && this.game.gear === 'board'
          ? 'The shin moves over the boot. Both soles stay in the bindings.'
          : '';
    this.inputs = this.options[id].map((f) =>
      slider(
        f.name,
        () => G.krop?.[f.group]?.[f.key] ?? f.initial,
        (v) => this.apply([[f, v]]),
        f,
      ),
    );
    this.fields.replaceChildren(...this.inputs);
    this.mark();
    if (reveal) this.root.querySelector('.pose-grid').scrollIntoView({ block: 'nearest' });
  }
  mark() {
    const { G } = this.spec;
    for (const button of this.figure.querySelectorAll('button')) {
      const id = +button.dataset.part;
      button.setAttribute('aria-pressed', String(this.id === id));
      button.classList.toggle(
        'edited',
        this.options[id].some((f) => G.krop?.[f.group]?.[f.key] != null),
      );
    }
  }
  apply(values) {
    const K = (this.spec.G.krop ??= {});
    for (const [f, v] of values) (K[f.group] ??= {})[f.key] = v;
    this.mark();
    this.change();
  }
  reset(all) {
    const { G } = this.spec;
    if (G.krop && !all)
      for (const { group, key } of this.options[this.id]) {
        if (!G.krop[group]) continue;
        delete G.krop[group][key];
        if (!Object.keys(G.krop[group]).length) delete G.krop[group];
      }
    if (all || !Object.keys(G.krop ?? {}).length) delete G.krop;
    this.change();
    this.select(this.id);
  }
  destroy() {
    this.drag.destroy();
  }
}
