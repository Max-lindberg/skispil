import {
  BRILLER,
  BUKSETYPER,
  FABRICS,
  GLAS,
  HEADS,
  MOENSTERFARVER,
  MOTIVER,
  OUTFITS,
  OVERDELE,
  PATTERNS,
  REM,
  STAVE,
  STEL,
  fuld,
  stave,
  tilfaeldigt,
} from '../render/looks.js';
import { h, hex, nf, slider, slug } from './dom.js';

/**
 * Menuen «Tøj». Hvert valg står på én linje: krydset op og ned skifter linje, venstre og højre skifter valget, og figuren ændrer sig med det samme.
 * Farver vælges i en palet i stedet for styresystemets farvevindue, for det kan en controller ikke betjene.
 */

/** Rolige farver, som passer sammen, og nogle få, der råber. */
const PALET = [
  '#f0eee9',
  '#d9d8d5',
  '#a0a1a3',
  '#5e6063',
  '#2c2d30',
  '#17181b',
  '#cdbfa6',
  '#8b8172',
  '#64574f',
  '#3a312a',
  '#7d776a',
  '#4d4b42',
  '#5f3f3f',
  '#b3202c',
  '#c8683a',
  '#d8a445',
  '#b9cf52',
  '#3f5f4a',
  '#36415c',
  '#3a50b0',
  '#5d86b8',
  '#3f8f93',
  '#7a5c86',
  '#ff5f8c',
];

/** Et valg på én linje. Klik på pilene går hver sin vej, og klik eller ✕ på resten går til det næste. */
function vaelger(navn, valg, get, set) {
  const K = Object.keys(valg),
    vis = h('b'),
    tegn = () => {
      const v = valg[get()] ?? valg.egen ?? Object.values(valg)[0];
      vis.textContent = v.navn ?? v;
    },
    b = h(
      'button.vaelg',
      {
        'aria-label': navn,
        onclick: (e) => b.trin(e.target.dataset?.d === '-1' ? -1 : 1),
        onkeydown: (e) => {
          const d = { ArrowLeft: -1, ArrowRight: 1 }[e.code];
          if (!d) return;
          e.preventDefault();
          b.trin(d);
        },
      },
      h('span', null, navn),
      h('i', { 'data-d': '-1' }, '‹'),
      vis,
      h('i', { 'data-d': '1' }, '›'),
    );
  // ui.pad kalder trin, når krydset trykkes til siden
  b.trin = (d) => {
    const i = K.indexOf(String(get()));
    set(K[i < 0 ? 0 : (i + d + K.length) % K.length]);
    tegn();
  };
  b.tegn = tegn;
  tegn();
  return b;
}

/** Et lille billede af sættet: overdel med tryk, bukser og glassets farve. */
function figur(l) {
  const o = fuld(l),
    j = o.jacket,
    p = o.pants,
    g = o.goggles,
    G = GLAS[g.glas] ?? {},
    S = STEL[g.stel] ?? {},
    c = (x) => hex(x ?? '#888888'),
    pletter = (q, P) =>
      ['ren', 'meleret', 'vaffel', 'vask', undefined].includes(q.pattern)
        ? ''
        : P.map(
            ([x, y, rx, ry], i) =>
              `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c([q.c2, q.c3, q.c4 ?? q.c2][i % 3])}"/>`,
          ).join(''),
    tryk =
      {
        bue: '<path d="M43 25q11-6 22 0" stroke-width="5"/>',
        gotisk: '<path d="M60 21v8" stroke-width="5"/>',
        lys: '<path d="M46 26h16" stroke="#2a7cf0" stroke-width="15"/>',
        krabbe: '<path d="M48 26h12" stroke-width="7"/>',
        graffiti: '<path d="M45 28l6-6 4 6 7-6" stroke-width="3"/>',
        billede: '<path d="M54 21v10" stroke="#c4262c" stroke-width="7"/>',
        lille: '<path d="M52.500 20h3" stroke-width="3"/>',
        lyn: '<path d="M48 22h3" stroke-width="3"/>',
      }[j.bryst] ?? '',
    lys = parseInt(c(j.c1).slice(1, 3), 16) > 120,
    aerme = (ud, x) =>
      `<path d="M${54 - x * 11} 13L${54 - x * 24} 20L${54 - x * 28} ${ud ? 46 : 31}L${54 - x * 20} ${ud ? 48 : 34}L${54 - x * 13} 26Z"/>`,
    tee = j.type === 'tee',
    langs = [1, -1].map((x) => aerme(true, x)).join('');
  return `<svg viewBox="0 0 108 84" aria-hidden="true"><g fill="${c(p.c1)}"><path d="M41 42H67L71 82H55.500L54 56L52.500 82H37Z"/></g>${pletter(
    p,
    [
      [45, 58, 4, 3],
      [63, 64, 5, 3],
      [44, 72, 5, 3],
      [64, 76, 4, 3],
      [49, 50, 3, 2],
      [60, 52, 4, 2],
    ],
  )}
  <g fill="${c(tee ? (j.under?.c1 ?? j.c2) : j.c1)}">${langs}</g><g fill="${c(j.c1)}" stroke="rgba(0,0,0,.28)" stroke-width=".7">${tee ? [1, -1].map((x) => aerme(false, x)).join('') : ''}<path d="M43 12Q54 ${tee || j.type === 'langærmet' ? 17 : 8} 65 12L68 46H40Z"/></g>${pletter(
    j,
    [
      [46, 22, 4, 3],
      [61, 34, 5, 3],
      [47, 39, 4, 3],
      [62, 19, 3, 2],
    ],
  )}
  <g fill="none" stroke="${c(j.tryk ?? (lys ? '#1b1c20' : '#ece8de'))}">${tryk}</g>
  <path d="M43 3Q54-1 65 3Q67 9 61 11Q57 11.500 54 8Q51 11.500 47 11Q41 9 43 3Z" fill="${c(G.midt ?? g.lens)}" stroke="${c(S.c ?? g.frame)}" stroke-width="2.200"/></svg>`;
}

/** Bygger hele siden. ui er menuen (UI i ui.js). */
export function toejmenu(ui) {
  const g = ui.g,
    gem = () => ui.store.save(),
    mine = ui.store.data.outfits ?? (ui.store.data.outfits = {}),
    friske = [], // alt, der skal tegnes igen, når noget andet har ændret sig
    frisk = () => friske.forEach((f) => f()),
    // hele rytteren bygges om: snit, stof og hoved
    byg = () => {
      clearTimeout(ui.rt);
      ui.rt = setTimeout(() => {
        g.view.set(g.cfg[g.gear], g.look);
        gem();
      }, 60);
    },
    // farver, mønstre og tryk skiftes, uden at stoffet falder på ny
    mal = () => {
      g.view.recolor(g.look);
      gem();
    },
    /** De gamle sæt mangler de nye felter. Her får de dem skrevet ind, så hvert valg har en værdi. Udseendet er det samme. */
    klar = (l) => {
      const o = fuld(structuredClone(l));
      o.jacket.under ??= { pattern: 'vaffel', ...MOENSTERFARVER.vaffel };
      o.jacket.foer ??= { pattern: 'grunge', ...MOENSTERFARVER.grunge };
      o.poles = stave(o);
      return o;
    };
  g.look = klar(g.look);
  // Står løberen stille, kan farten ikke fortælle, hvor han vender, og så så man ham bagfra. Tryk og goggles sidder foran, så tag retningen fra bækkenet.
  if (Math.hypot(g.fx[22], g.fx[24]) < 1) {
    const [x, y, z, w] = g.S.slice(3, 7);
    g.orbitBase = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
  }
  const J = () => g.look.jacket,
    P = () => g.look.pants,
    B = () => g.look.goggles,
    T = () => g.look.poles,
    vaelg = (navn, valg, get, set) => {
      const b = vaelger(navn, valg, get, (v) => (set(v), frisk()));
      friske.push(b.tegn);
      return b;
    },
    /** Vises kun, når det giver mening: hætten på en hoodie, egne farver når «Egen farve» er valgt. */
    kun = (test, ...e) => {
      const d = h('div', null, ...e),
        f = () => (d.hidden = !test());
      friske.push(f);
      f();
      return d;
    },
    skyd = (...a) => {
      const s = slider(...a);
      friske.push(s.sync);
      return s;
    };

  // ---- farver
  let aaben = null; // {knap, get, set}
  const palet = h('div.palet', { hidden: true }),
    luk = () => {
      aaben?.knap.classList.remove('sel');
      aaben = null;
      palet.hidden = true;
    },
    tegnPalet = () => {
      const nu = aaben.get();
      palet.replaceChildren(
        ...PALET.map((c) =>
          h('button', {
            style: `background:${c}`,
            className: c === nu ? 'sel' : '',
            'aria-label': `Color ${c}`,
            onclick: () => saet(c),
          }),
        ),
        h(
          'label',
          { title: 'Pick any other color with the mouse' },
          h('input', { type: 'color', value: hex(nu), tabIndex: -1, oninput: (e) => saet(e.target.value, true) }),
          'Other',
        ),
      );
    },
    saet = (c, mus) => {
      aaben.set(c);
      frisk();
      if (mus) return;
      const i = PALET.indexOf(c);
      tegnPalet();
      palet.children[i]?.focus({ preventScroll: true });
    },
    farve = (navn, get, set) => {
      const i = h('i'),
        vis = () => (i.style.background = hex(get() ?? '#888888')),
        b = h(
          'button.farve',
          {
            'aria-label': navn,
            onclick: () => {
              const samme = aaben?.knap === b;
              luk();
              if (samme) return;
              aaben = { knap: b, get, set };
              b.classList.add('sel');
              b.parentElement.after(palet);
              palet.hidden = false;
              tegnPalet();
              (palet.querySelector('.sel') ?? palet.firstChild).focus({ preventScroll: true });
              palet.scrollIntoView({ block: 'nearest' });
            },
          },
          i,
          navn,
        );
      friske.push(vis);
      vis();
      return b;
    },
    farver = (...f) => h('div.farver', null, ...f);

  // ---- færdige sæt
  let slet = null;
  const kort = [],
    nu = (o) => o.navn === g.look.navn,
    card = (id, o, egen) => {
      const b = h(
        'button.fit',
        {
          onclick: () => {
            const { skin, poles } = g.look; // huden er ens egen og følger ikke med tøjet
            g.look = { ...klar(o), skin };
            if (!egen) g.look.poles.type = poles.type; // går man med stave, beholder man dem, og de får sættets farver
            luk();
            byg();
            frisk();
          },
        },
        h('div.figur', { html: figur(o) }),
        o.navn,
      );
      kort.push([b, o, egen && id]);
      return b;
    },
    navn = () => {
      let n = 1;
      while (Object.values(mine).some((o) => o.navn === `My outfit ${n}`)) n++;
      return `My outfit ${n}`;
    };
  friske.push(() => {
    for (const [b, o] of kort) b.classList.toggle('sel', nu(o));
  });
  const fraFoer = ['steez', 'tall', 'torden', 'halvfems', 'dyne', 'skovhugger', 'camo', 'nordlys', 'sort', 'skolefoto'],
    nye = Object.keys(OUTFITS).filter((k) => !fraFoer.includes(k)),
    mitKort = () => kort.find(([, o, id]) => id && nu(o)),
    sletKnap = h('button', {
      onclick: () => {
        const k = mitKort();
        if (!k) return;
        // to tryk i stedet for et vindue, som controlleren ikke kan svare på
        if (slet !== k[2]) {
          slet = k[2];
          sletKnap.textContent = 'Press again to delete';
          return;
        }
        delete mine[k[2]];
        gem();
        ui.again();
      },
    });
  friske.push(() => {
    slet = null;
    const k = mitKort();
    sletKnap.hidden = !k;
    if (k) sletKnap.textContent = `Delete “${k[1].navn}”`;
  });

  const uldent = (v) => (v < 0.3 ? 'Tight' : v < 0.7 ? 'Regular' : v < 1.05 ? 'Baggy' : 'Huge'),
    cm = (v) => `${v > 0 ? '+' : ''}${nf(v * 100)} cm`,
    /** Et tegnet mønster har sine egne rigtige farver. De følger med, når det vælges, og kan ændres bagefter. */
    moenster = (o) => (v) => {
      o().pattern = v;
      if (MOENSTERFARVER[v]) Object.assign(o(), structuredClone(MOENSTERFARVER[v]));
      mal();
    },
    type = (o) => (v) => {
      o().type = v;
      byg();
    },
    f = (navnet, o, k) =>
      farve(
        navnet,
        () => o()[k],
        (v) => ((o()[k] = v), mal()),
      ),
    tung = (navnet, o, k) =>
      farve(
        navnet,
        () => o()[k],
        (v) => ((o()[k] = v), byg()),
      ),
    fire = (o) => () => ['woodland', 'grunge', 'oak', 'sten'].includes(o().pattern),
    ny = () => J().type !== 'jakke';

  const ud = [
    h(
      'p',
      null,
      `${g.input.last === 'touch' ? '' : 'D-pad left and right changes the choice. '}Drag the picture to spin around yourself.`,
    ),
    h('h3', null, 'Crab Park'),
    h(
      'div.fits',
      null,
      nye.map((k) => card(k, OUTFITS[k])),
    ),
    Object.keys(mine).length > 0 && h('h3', null, 'Your own'),
    Object.keys(mine).length > 0 &&
      h(
        'div.fits',
        null,
        Object.entries(mine).map(([k, o]) => card(k, o, true)),
      ),
    h(
      'div.row',
      { style: 'margin-top:12px' },
      h(
        'button.hot',
        { onclick: () => ((g.look = klar({ ...tilfaeldigt(), skin: g.look.skin })), luk(), byg(), frisk()) },
        'Surprise me',
      ),
      h(
        'button',
        {
          onclick: () => {
            // på controlleren kan man ikke skrive, så dér får sættet et navn af sig selv
            const n = g.input.last === 'pad' ? navn() : prompt('What should the outfit be called?', navn());
            if (!n) return;
            g.look.navn = n.slice(0, 24);
            mine[slug(n) + Date.now().toString(36)] = structuredClone(g.look);
            gem();
            ui.again();
          },
        },
        'Save as outfit',
      ),
      sletKnap,
    ),
    h('h3', null, 'From before'),
    h(
      'div.fits',
      null,
      fraFoer.map((k) => card(k, OUTFITS[k])),
    ),

    h('h3', null, 'Top'),
    vaelg('Cut', OVERDELE, () => J().type, type(J)),
    vaelg('Pattern', PATTERNS, () => J().pattern, moenster(J)),
    vaelg(
      'Chest print',
      MOTIVER,
      () => J().bryst,
      (v) => ((J().bryst = v), mal()),
    ),
    vaelg(
      'Back print',
      MOTIVER,
      () => J().ryg,
      (v) => ((J().ryg = v), mal()),
    ),
    vaelg(
      'Fabric',
      FABRICS,
      () => J().fabric,
      (v) => ((J().fabric = v), byg()),
    ),
    farver(
      f('Color', J, 'c1'),
      f('Color 2', J, 'c2'),
      f('Trim', J, 'c3'),
      kun(fire(J), f('Color 4', J, 'c4')),
      kun(ny, f('Seams', J, 'traad')),
      f('Print', J, 'tryk'),
    ),
    kun(
      () => J().type === 'tee',
      vaelg(
        'Sleeves underneath',
        { vaffel: 'Waffle', meleret: 'Heather', ren: 'Plain', sten: 'Stone', oak: 'Oak leaf' },
        () => J().under.pattern,
        (v) => ((J().under = { pattern: v, ...(MOENSTERFARVER[v] ?? { c1: J().under.c1, c2: J().under.c2 }) }), mal()),
      ),
      farver(
        farve(
          'Sleeves',
          () => J().under.c1,
          (v) => ((J().under.c1 = v), mal()),
        ),
        farve(
          'Sleeves 2',
          () => J().under.c2,
          (v) => ((J().under.c2 = v), mal()),
        ),
      ),
    ),
    kun(
      () => J().type === 'hoodie',
      vaelg(
        'Hood lining',
        { grunge: 'Grunge', woodland: 'Woodland', sten: 'Stone', oak: 'Oak leaf', ren: 'Plain' },
        () => J().foer.pattern,
        (v) => ((J().foer = { pattern: v, ...(MOENSTERFARVER[v] ?? { c1: J().c2 }) }), mal()),
      ),
    ),
    skyd(
      'Looseness',
      () => J().fit,
      (v) => ((J().fit = v), byg()),
      { min: 0, max: 1.4, step: 0.05, fmt: uldent },
    ),
    skyd(
      'Length',
      () => J().length,
      (v) => ((J().length = v), byg()),
      { min: -0.02, max: 0.3, step: 0.01, fmt: cm },
    ),
    kun(
      () => J().type !== 'tee',
      skyd(
        'Hem',
        () => J().hem ?? 0.6,
        (v) => ((J().hem = v), byg()),
        {
          min: 0,
          max: 1,
          step: 0.05,
          fmt: (v) => (v < 0.3 ? 'Hangs loose' : v < 0.75 ? 'Slightly gathered' : 'Elastic'),
        },
      ),
    ),
    kun(
      () => !ny(),
      vaelg(
        'Hood',
        { 1: 'Yes', 0: 'No' },
        () => (J().hood ? 1 : 0),
        (v) => ((J().hood = +v), byg()),
      ),
    ),

    h('h3', null, 'Pants'),
    vaelg('Cut', BUKSETYPER, () => P().type, type(P)),
    vaelg('Pattern', PATTERNS, () => P().pattern, moenster(P)),
    vaelg(
      'Fabric',
      FABRICS,
      () => P().fabric,
      (v) => ((P().fabric = v), byg()),
    ),
    vaelg(
      'Number on the thigh',
      { nr: 'Yes', ingen: 'No' },
      () => P().ben,
      (v) => ((P().ben = v), mal()),
    ),
    farver(
      f('Color', P, 'c1'),
      f('Color 2', P, 'c2'),
      f('Trim', P, 'c3'),
      kun(fire(P), f('Color 4', P, 'c4')),
      kun(() => P().type !== 'park', f('Seams', P, 'traad')),
    ),
    skyd(
      'Looseness',
      () => P().fit,
      (v) => ((P().fit = v), byg()),
      { min: 0, max: 1.4, step: 0.05, fmt: uldent },
    ),
    skyd(
      'Length',
      () => P().length,
      (v) => ((P().length = v), byg()),
      { min: -0.05, max: 0.08, step: 0.01, fmt: cm },
    ),

    h('h3', null, 'Goggles'),
    vaelg(
      'Shape',
      BRILLER,
      () => B().form,
      (v) => ((B().form = v), byg()),
    ),
    kun(
      () => B().form !== 'gammel',
      vaelg(
        'Frame',
        STEL,
        () => B().stel ?? 'egen',
        (v) => ((B().stel = v), byg()),
      ),
      vaelg(
        'Lens',
        GLAS,
        () => B().glas ?? 'egen',
        (v) => ((B().glas = v), byg()),
      ),
      vaelg(
        'Strap',
        REM,
        () => B().rem ?? 'egen',
        (v) => ((B().rem = v), byg()),
      ),
    ),
    farver(
      kun(() => B().form === 'gammel' || (B().stel ?? 'egen') === 'egen', tung('Frame', B, 'frame')),
      kun(() => B().form === 'gammel' || (B().glas ?? 'egen') === 'egen', tung('Lens', B, 'lens')),
      kun(
        () => B().form !== 'gammel' && (B().glas ?? 'egen') === 'egen',
        farve(
          'Lens edge',
          () => B().kant ?? B().lens,
          (v) => ((B().kant = v), byg()),
        ),
      ),
      kun(() => B().form === 'gammel' || (B().rem ?? 'egen') === 'egen', tung('Strap', B, 'strap')),
      kun(
        () => B().form !== 'gammel' && (B().rem ?? 'egen') === 'egen',
        farve(
          'Strap stripes',
          () => B().strap2 ?? '#f3f1ea',
          (v) => ((B().strap2 = v), byg()),
        ),
      ),
    ),

    h('h3', null, 'Head, hands and boots'),
    vaelg(
      'Head',
      HEADS,
      () => g.look.head.type,
      (v) => ((g.look.head.type = v), byg()),
    ),
    vaelg(
      'Neck warmer',
      { true: 'Yes', false: 'No' },
      () => !!g.look.mask.on,
      (v) => ((g.look.mask.on = v === 'true'), byg()),
    ),
    farver(
      tung('Helmet/beanie', () => g.look.head, 'c1'),
      tung('Details', () => g.look.head, 'c2'),
      kun(
        () => g.look.mask.on,
        tung('Neck warmer', () => g.look.mask, 'c1'),
      ),
      tung('Mittens', () => g.look.gloves, 'c1'),
      tung('Palm', () => g.look.gloves, 'c2'),
      tung('Boots', () => g.look.boots, 'c1'),
      tung('Sole and cuff', () => g.look.boots, 'c2'),
    ),

    g.gear === 'ski' && h('h3', null, 'Poles'),
    g.gear === 'ski' &&
      vaelg(
        'Poles',
        STAVE,
        () => T().type,
        (v) => ((T().type = v), byg()),
      ),
    g.gear === 'ski' &&
      kun(() => T().type !== 'ingen', farver(f('Shaft', T, 'c1'), f('Grip', T, 'c2'), f('Print and basket', T, 'c3'))),
  ];
  frisk();
  return ud;
}
