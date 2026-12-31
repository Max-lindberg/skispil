// Hedder tricket det, han lavede? Først kendte bevægelser, som regnes ud på forhånd, så facit er givet. Så rigtige kast, hvor skierne og hovedet selv er facit.
// node tests/sim/tricknavne.mjs [regnet|koert] [v]
import { Vector3 } from 'three';
import { TrickTracker } from '../../src/core/tricks.js';
const [, , del = 'alle', vis = ''] = process.argv,
  G = 180 / Math.PI,
  DT = 1 / 120,
  V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z),
  OP = V(0, 1, 0),
  NED = V(0, 0, -1), // ned ad bakken
  TV = V(1, 0, 0), // på tværs af den
  glat = (u) => u * u * (3 - 2 * u);
let ok = 0,
  n = 0;
const tael = (god, tekst) => {
  n++;
  if (god) ok++;
  if (!god || del === 'v' || vis) console.log(`${god ? 'ok   ' : 'NEJ  '} ${tekst}`);
};

/** En rytter af pap: et sæt vinkler til tiden t ind, og det, trackeren læser, ud. */
function pap() {
  const c = {
    crashed: false,
    onRail: false,
    rail: null,
    railT: 9,
    grounded: true,
    groundT: 1,
    skiF: V(),
    skiN: V(0, 1, 0),
  };
  Object.assign(c, { n: V(0, 1, 0), travel: NED.clone(), butter: { w: 0, e: 0 }, hjaelp: { nu: 0 }, beta: 0, err: 0 });
  Object.assign(c, { railNear: null, pred: null, landT: 9, landAir: 0, railAng: 9 });
  const r = { pos: new Float64Array(60), feet: V(), com: V(0, 1, 0), vcom: V(0, 0, -12), L: V(), wb: V(), Fn: 800 };
  Object.assign(r, { grab: [null, null], skis: [], gear: 'ski' });
  r.sk = { shin: 0.4, thigh: 0.4, hipDrop: 0.1, toSpine1: 0.1, abd: 0.1, chest: 0.6 };
  const ev = [],
    sim = { ctrl: c, rider: r, terrain: { height: () => 0 }, time: 0, emit: (type, d) => ev.push({ type, ...d }) },
    T = new TrickTracker(sim),
    rail = { len: 20 };
  let tal = 0; // det højeste, tælleren viste
  /** f = skiernes retning, b = kroppen, n = sneens normal, hvor = 'sne', 'luft' eller 'rail', igen = sekunder til landingen, w = drejningen om kroppen i rad/s */
  const skridt = ({ f, b, n: no = OP, hvor, L, igen = 0, lander = OP, s = 0, w = 0 }) => {
    const foer = c.grounded;
    sim.time += DT;
    c.grounded = hvor !== 'luft';
    c.groundT = c.grounded ? (foer ? c.groundT + DT : 0) : 0;
    c.onRail = hvor === 'rail';
    c.railT = c.onRail ? 0 : c.railT + DT;
    if (c.onRail) c.rail = { rail, s };
    c.pred = hvor === 'luft' ? { t: igen, nx: lander.x, ny: lander.y, nz: lander.z } : null;
    c.n.copy(no);
    c.travel.copy(NED).addScaledVector(no, -NED.dot(no)).normalize();
    r.vcom.copy(c.travel).multiplyScalar(12);
    c.skiF.copy(f);
    c.skiN.copy(b);
    r.pos.set([b.x * 1.2, b.y * 1.2, b.z * 1.2], 6);
    r.L.copy(L ?? OP);
    r.wb.copy(b).multiplyScalar(w);
    r.Fn = c.grounded ? 800 : 0;
    T.tick(DT);
    tal = Math.max(tal, T.nu?.grader ?? 0);
  };
  const retning = (h) => V(Math.sin(h / G), 0, -Math.cos(h / G));
  /** Står på sneen eller railet med skierne i vinklen h i t sekunder. */
  const staa = (h, t, hvor = 'sne', no = OP, til = h, s0 = 0, s1 = 0, kurve = glat) => {
    const m = Math.round(t / DT);
    for (let i = 1; i <= m; i++) {
      const u = i / m,
        f = retning(h + (til - h) * kurve(u));
      f.addScaledVector(no, -f.dot(no)).normalize();
      skridt({ f, b: no, n: no, hvor, s: s0 + (s1 - s0) * u, w: ((til - h) * (kurve(u) - kurve(u - 1 / m))) / G / DT });
    }
  };
  /**
   * Et svæv fra vinklen h: k flip om en akse, der hælder `akse` grader fra kroppen, og `skrue` grader om kroppen selv (+ = mod højre).
   * frem = 1 falder forud og -1 bagud, set fra rytteren. Kanten hælder `op` grader opad, og landingen `ned` grader nedad.
   */
  const flyv = (h, { k = 0, skrue = 0, akse = 90, frem = 1, t = 2, op = 0, ned = 0 }) => {
    const m = Math.round(t / DT),
      f0 = retning(h),
      // vippes der om denne, falder hovedet den vej, skierne peger (frem) eller modsat
      vip = V().crossVectors(OP, f0).multiplyScalar(frem),
      v = Math.sign(skrue) || 1,
      l = OP.clone()
        .multiplyScalar(-v * Math.cos(akse / G))
        .addScaledVector(vip, Math.sin(akse / G))
        .normalize(),
      no = V(),
      lander = OP.clone().applyAxisAngle(TV, -ned / G);
    for (let i = 1; i <= m; i++) {
      const u = i / m,
        hael = (op - (op + ned) * u) / G, // sneen under ham drejer jævnt fra kanten til landingen
        R = (q) =>
          q
            .applyAxisAngle(OP, (-skrue * u) / G)
            .applyAxisAngle(l, 2 * Math.PI * k * u)
            .applyAxisAngle(TV, hael);
      no.copy(OP).applyAxisAngle(TV, hael);
      skridt({ f: R(f0.clone()), b: R(OP.clone()), n: no, hvor: 'luft', L: (k ? l.clone() : OP.clone().multiplyScalar(-v)).applyAxisAngle(TV, op / G), igen: t * (1 - u), lander, w: -skrue / G / t }); // prettier-ignore
    }
    return h + skrue;
  };
  return { T, ev, c, r, staa, flyv, skridt, tal: () => tal, navn: () => ev.filter((e) => e.type === 'trick').map((e) => e.trick.text).join(' + ') }; // prettier-ignore
}

const DEL = {
  /** Bevægelser med kendt facit. Hvert trick prøves til begge sider, og på flade og skrå kanter. */
  regnet() {
    const hop = (vil, X, sw = 0) => {
      for (const side of [1, -1])
        for (const [op, ned] of X.k && X.akse < 90
          ? [[0, 0]]
          : [
              [0, 0],
              [30, 35],
            ]) {
          // prettier-ignore
          const p = pap(),
            h = sw ? 180 : 0,
            skrue = (X.skrue ?? 0) * side,
            kant = OP.clone().applyAxisAngle(TV, op / G),
            lander = OP.clone().applyAxisAngle(TV, -ned / G);
          p.staa(h, 0.5, 'sne', kant);
          const til = p.flyv(h, { ...X, skrue, op, ned });
          p.staa(til, 1, 'sne', lander);
          const har = p.navn(),
            tal = +(vil.match(/\d+/)?.[0] ?? 360 * (X.k ?? 0)),
            skaev = Math.abs(p.tal() - tal);
          tael(
            har === vil && skaev < 25,
            `${vil}${side < 0 ? ' til venstre' : ''}${op ? ' på en skrå kant' : ''}: «${har}», tælleren nåede ${p.tal().toFixed(0)}° af ${tal}°`,
          );
        }
    };
    hop('Straight air', {});
    hop('Zero spin', {}, 1);
    for (const g of [180, 360, 540, 720, 900, 1080, 1260, 1440, 1620]) {
      hop(`${g}`, { skrue: g, t: 2.6 });
      hop(`Switch ${g}`, { skrue: g, t: 2.6 }, 1);
    }
    const gange = ['', '', 'Double ', 'Triple ', 'Quad '];
    for (const sw of [0, 1]) {
      const S = sw ? 'Switch ' : '',
        stort = (s) => s[0].toUpperCase() + s.slice(1);
      for (const k of [1, 2, 3, 4]) {
        hop(S + stort(gange[k] + 'backflip'), { k, frem: -1, t: 3 }, sw);
        hop(S + stort(gange[k] + 'frontflip'), { k, frem: 1, t: 3 }, sw);
      }
      for (const k of [1, 2, 3])
        for (const skrue of [180, 360, 540]) {
          // en flad akse på 50 grader vælter kroppen 100 grader, og en stejl på 80 vælter den 160
          const tal = 360 * k + skrue;
          hop(`${S}${gange[k]}Rodeo ${tal}`, { k, skrue, akse: 80, frem: -1, t: 3 }, sw);
          hop(`${S}${gange[k]}Misty ${tal}`, { k, skrue, akse: 80, frem: 1, t: 3 }, sw);
          hop(`${S}${gange[k]}Cork ${tal}`, { k, skrue, akse: 50, frem: -1, t: 3 }, sw);
          hop(`${S}${gange[k]}Bio ${tal}`, { k, skrue, akse: 50, frem: 1, t: 3 }, sw);
        }
      for (const skrue of [180, 360]) hop(`${S}Flatspin ${360 + skrue}`, { k: 1, skrue, akse: 43, frem: -1 }, sw);
    }
    // en enkelt gang med hovedet nede er en enkelt cork, lige meget hvor langt han drejer bagefter
    hop('Cork 1080', { k: 1, skrue: 720, akse: 50, frem: -1, t: 3 });

    /** tur: [svæv op på railet i grader, stillinger på railet mod det første, svæv af i grader] */
    const rail = (vil, sw, paa, stil, ud, X = {}) => {
      for (const side of [1, -1]) {
        const p = pap();
        let h = sw ? 180 : 0;
        p.staa(h, 0.5);
        if (paa || X.paa) h = p.flyv(h, { skrue: paa * side, t: 0.9, ...X.paa });
        let s = 0;
        p.staa(h, X.foerst ?? 0.5, 'rail', OP, h, s, (s += 5));
        for (const d of stil) {
          const til = h + d * side;
          // korte drejninger sker på railet, og halve omgange i et lille hop
          if (Math.abs(d) >= 180) p.flyv(h, { skrue: d * side, t: 0.35 });
          else p.staa(h, 0.2, 'rail', OP, til, s, s);
          h = til;
          p.staa(h, 0.5, 'rail', OP, h, s, (s += 5));
        }
        h = p.flyv(h, { skrue: ud * side, t: 0.6, ...X.ud });
        p.staa(h, 1);
        const har = p.navn();
        tael(har === vil, `${vil}${side < 0 ? ' til venstre' : ''}: «${har}»`);
      }
    };
    rail('50-50', 0, 0, [], 0);
    rail('Switch 50-50', 1, 0, [], 0);
    rail('Railslide', 0, 0, [90], -90);
    rail('Railslide', 0, 90, [], 90);
    rail('Switch Railslide', 1, 90, [], -90);
    for (const g of [270, 450, 630]) {
      rail(`${g} on`, 0, g, [], 90);
      rail(`${g} on`, 0, g, [], -90);
      rail(`Switch ${g} on`, 1, g, [], 90);
      rail(`${g} on, 270 out`, 0, g, [], 270);
      rail(`${g} on, pretzel 270 out`, 0, g, [], -270);
      rail(`Switch ${g} on, pretzel 450 out`, 1, g, [], -450);
      rail(`Blind ${g} out`, 0, 90, [], g);
      rail(`Front ${g} out`, 0, 90, [], -g);
      rail(`Switch Front ${g} out`, 1, 90, [], g);
      rail(`Switch Blind ${g} out`, 1, 90, [], -g);
    }
    for (const g of [180, 360, 540]) {
      rail(`${g} on`, 0, g, [], 0);
      rail(`${g} out`, 0, 0, [], g);
      rail(`Switch ${g} out`, 1, 0, [], g);
    }
    rail('270 on', 0, 180, [90], 90, { foerst: 0.2 }); // lander på 180 og skubber det sidste rundt på railet
    rail('180 on', 0, 180, [90], 90);
    rail('Front swap', 0, 90, [-180], 90);
    rail('Blind swap', 0, 90, [180], 90);
    rail('Switch Front swap', 1, 90, [180], 90);
    rail('Front 360 swap', 0, 90, [-360], -90);
    rail('Front swap, blind swap', 0, 90, [-180, -180], 90);
    rail('Front swap, front swap', 0, 90, [-180, 180], 90);
    rail('Triple swap', 0, 90, [-180, 180, -180], 90);
    rail('K-Fed', 0, 90, [-180], -270);
    rail('Super-Fed', 0, 90, [-180], -450);
    rail('Super-Duper-Fed', 0, 90, [-180], -630);
    rail('Front swap, front 270 out', 0, 90, [-180], 270);
    rail('Blind swap, front 270 out', 0, 90, [180], 270);
    rail('Blind swap, blind 270 out', 0, 90, [180], -270);
    rail('270 on, blind swap, blind 270 out', 0, 270, [-180], 270);
    rail('Backflip on', 0, 0, [], 0, { paa: { k: 1, frem: -1 } });
    rail('Cork 450 on', 0, 90, [], -90, { paa: { k: 1, frem: -1, akse: 50 } });
    rail('Backflip out', 0, 90, [], -90, { ud: { k: 1, frem: -1 } });
    rail('Backflip on, front 270 out', 0, 0, [90], -270, { paa: { k: 1, frem: -1 } });

    /** En hel tur skrevet ud. f får rytteren, vinklen han kommer med, og siden, og giver vinklen, han kører videre med. */
    const tur = (hvad, vil, sw, f) => {
      for (const side of [1, -1]) {
        const p = pap(),
          h = sw ? 180 : 0;
        p.staa(h, 0.5);
        p.staa(f(p, h, side), 1);
        const har = p.navn(),
          point = p.ev
            .filter((e) => e.type === 'trick')
            .every((e) => e.trick.pts > 0 && (e.trick.rail || e.trick.quality >= 0));
        tael(
          har === vil && point,
          `${hvad}, ${vil}${side < 0 ? ' til venstre' : ''}: «${har}»${point ? '' : ', men uden rigtige point'}`,
        );
      }
    };
    const paa = (p, h, t, til = h, kurve) => p.staa(h, t, 'rail', OP, til, 0, t * 10, kurve);
    tur('springer først, når skierne er på railet', '270 on', 0, (p, h, q) => {
      paa(p, h, 0.12);
      h = p.flyv(h, { skrue: 270 * q, t: 0.2 });
      paa(p, h, 0.8);
      return p.flyv(h, { skrue: 90 * q, t: 0.3 });
    });
    tur('tager et langt tilløb til at dreje af', 'Front 450 out', 0, (p, h, q) => {
      paa(p, h, 0.3);
      paa(p, h, 0.2, 90 * q);
      paa(p, 90 * q, 0.5);
      paa(p, 90 * q, 1.2, -40 * q, (u) => u * u); // forbi lige frem med 180 grader i sekundet, men hele tiden hurtigere
      return p.flyv(-40 * q, { skrue: -320 * q, t: 0.5 });
    });
    tur('rammer enden af railet igen', '360 out', 0, (p, h, q) => {
      paa(p, h, 0.6);
      h = p.flyv(h, { skrue: 360 * q, t: 0.5 });
      paa(p, h, 0.1);
      return h;
    });
    tur('er kort nede ved siden af', '720 on', 0, (p, h, q) => {
      h = p.flyv(h, { skrue: 720 * q, t: 1.5 });
      paa(p, h, 0.15);
      p.staa(h, 0.3);
      paa(p, h, 1);
      return h;
    });
    tur('snitter railet midt i et hop', '180', 0, (p, h, q) => {
      h = p.flyv(h, { skrue: 90 * q, t: 0.5 });
      paa(p, h, 0.05);
      return p.flyv(h, { skrue: 90 * q, t: 0.5 });
    });
    tur('glider af på tværs og retter op i et lille hop', 'Railslide', 0, (p, h, q) => {
      paa(p, h, 0.3);
      paa(p, h, 0.2, 90 * q);
      paa(p, 90 * q, 0.6);
      p.staa(90 * q, 0.2);
      return p.flyv(90 * q, { skrue: 90 * q, t: 0.4 });
    });
    tur('drejer færdig på sneen', 'Blind 270 out', 0, (p, h, q) => {
      paa(p, h, 0.3);
      paa(p, h, 0.2, 90 * q);
      paa(p, 90 * q, 0.6);
      h = p.flyv(90 * q, { skrue: 100 * q, t: 0.1 });
      p.staa(h, 0.4, 'sne', OP, 360 * q);
      return 360 * q;
    });
    tur('holder et greb på vej op på det og af det igen', 'Mute on, blind 270 Mute out', 0, (p, h, q) => {
      p.r.grab[0] = { name: 'Mute' };
      p.flyv(h, { t: 0.8 });
      p.r.grab[0] = null;
      paa(p, h, 0.3);
      paa(p, h, 0.2, 90 * q);
      paa(p, 90 * q, 0.5);
      p.r.grab[0] = { name: 'Mute' };
      h = p.flyv(90 * q, { skrue: 270 * q, t: 0.5 });
      p.r.grab[0] = null;
      return h;
    });
    tur('rører lige railet igen efter en 180 ved siden af det', 'Switch 180', 1, (p, h, q) => {
      paa(p, h, 0.05);
      h = p.flyv(h, { skrue: -170 * q, t: 0.35 });
      paa(p, h, 0.06);
      p.staa(h, 0.45);
      p.flyv(h, { t: 0.07 });
      paa(p, h, 0.04);
      return p.flyv(h, { t: 0.3 });
    });
    tur('vender om, så snart han er landet på railet', 'Switch 180 on, front swap', 1, (p, h, q) => {
      h = p.flyv(h, { skrue: -170 * q, t: 1 });
      paa(p, h, 0.3, h + 80 * q, (u) => u); // drejer den anden vej fra første øjeblik
      h += 80 * q;
      paa(p, h, 0.4);
      h = p.flyv(h, { skrue: -180 * q, t: 0.35 });
      paa(p, h, 0.5);
      return p.flyv(h, { skrue: -90 * q, t: 0.4 });
    });
    tur('lander skævt og glider det sidste stykke på plads', '270 on', 0, (p, h, q) => {
      h = p.flyv(h, { skrue: 218 * q, t: 1 });
      paa(p, h, 0.35);
      paa(p, h, 0.4, 270 * q);
      paa(p, 270 * q, 0.8);
      return p.flyv(270 * q, { skrue: 90 * q, t: 0.4 });
    });
    tur('drejer for langt og falder tilbage på tværs', '270 on', 0, (p, h, q) => {
      h = p.flyv(h, { skrue: 318 * q, t: 1 });
      paa(p, h, 0.03);
      paa(p, h, 0.35, 270 * q);
      paa(p, 270 * q, 0.8);
      return p.flyv(270 * q, { skrue: 90 * q, t: 0.4 });
    });
    tur('hopper igen lige efter en stor landing', '900', 0, (p, h, q) => {
      h = p.flyv(h, { skrue: 900 * q, t: 2 });
      p.staa(h, 0.45);
      p.flyv(h, { t: 0.31 });
      p.staa(h, 0.16);
      return p.flyv(h, { skrue: 20 * q, t: 0.1 }) - 20 * q;
    });
  },

  /** Rigtige kast fra hoppene. Dommeren ser kun på skierne, hovedet og farten: hvilken vej kørte han til og fra, hvor langt drejede skierne, og hvor tit var hovedet nede? */
  async koert() {
    const { newSim, run, spawnOf, thrower } = await import('./lib.mjs'),
      { DEFAULT_MAP } = await import('../../src/core/baner.js'),
      { WIND } = await import('./player.mjs');
    Object.assign(WIND, { corkL: [0.75, 0.7], corkFL: [0.75, -0.7] });
    const sim = newSim({ map: DEFAULT_MAP }),
      r = sim.rider,
      wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)),
      f = V();
    const kurs = () => (r.skiDir(0, f), Math.atan2(f.x, -f.z) - Math.atan2(r.vcom.x, -r.vcom.z));
    for (const [spot, dir, amp] of [
      ['Medium', 'spin', 0.6],
      ['Medium', 'back', 0.6],
      ['Large', 'left', 0.4],
      ['Large', 'spin', 1],
      ['Large', 'front', 0.6],
      ['Large', 'corkF', 1],
      ['Large', 'cork', 1],
      ['XXL', 'pop', 1],
      ['XXL', 'left', 1],
      ['XXL', 'back', 1],
      ['XXL', 'corkFL', 1],
      ['XXL', 'corkL', 1],
    ])
      for (const sw of [false, true]) {
        sim.respawn({ ...spawnOf(sim, spot), sw });
        const kast = thrower(dir, 0.3, amp);
        let H = null, // skiernes vej rundt mod farten, talt videre
          p = 0,
          nede = 0,
          var_nede = false,
          let0 = null,
          front = null; // var det forud, set fra ham selv?
        const ev = run(sim, 20, kast, {
          every: 0,
          each: (s) => {
            const k = kurs();
            if (H === null) H = Math.abs(wrap(k)) > Math.PI / 2 ? Math.PI : 0;
            else if (!var_nede || true) H += wrap(k - p);
            p = k;
            const hoved = r.pos[10] - r.feet.y; // hovedet over fødderne, m
            if (!s.ctrl.grounded && s.ctrl.airT > 0.05) {
              let0 ??= { y: r.L.clone() };
              if (hoved < 0 && !var_nede) {
                nede++;
                // hvor hovedet faldt hen, i forhold til den vej skierne pegede ved afsættet
                front ??= Math.sign((r.pos[9] - r.feet.x) * let0.f.x + (r.pos[11] - r.feet.z) * let0.f.z);
              }
              var_nede = hoved < (var_nede ? 0.3 : 0);
            }
            if (s.ctrl.grounded && s.ctrl.lip?.t < 0.2) let0 = null;
            if (let0 && !let0.f) let0.f = r.skiDir(0, V()).setY(0).normalize();
          },
          stop: (s, t, e) =>
            e.some((x) => x.type === 'crash') || (e.some((x) => x.type === 'trick') && s.ctrl.landT > 1.1),
        });
        const T = ev.find((e) => e.type === 'trick')?.trick,
          cr = ev.find((e) => e.type === 'crash');
        if (cr || !T) continue; // et styrt har intet facit
        const baglaens = Math.cos(kurs()) < 0,
          drejet = Math.abs(Math.round((H - (sw ? Math.PI : 0)) / Math.PI)) * 180,
          t = T.text,
          tal = /Straight|Zero/.test(t) ? 0 : +(t.match(/\d+/)?.[0] ?? 360),
          gange = nede ? ['', '', 'Double', 'Triple', 'Quad'][nede] : '',
          forud = /Frontflip|Misty|Bio/i.test(t);
        const god =
          /^(Switch|Zero)/.test(t) === sw && // sådan kørte han til
          (tal % 360 === 180) === (baglaens !== sw) && // og sådan kører han fra
          (nede ? /flip|Cork|Bio|Rodeo|Misty/i.test(t) && t.includes(gange) : !/flip|Cork|Bio|Rodeo|Misty/i.test(t)) &&
          (nede ? forud === front > 0 : tal === drejet);
        tael(
          god,
          `${spot} ${dir} ${amp}${sw ? ' i switch' : ''}: «${t}». Kørte ${sw ? 'baglæns' : 'forlæns'} til og ${baglaens ? 'baglæns' : 'forlæns'} fra, hovedet nede ${nede} gange${nede ? (front > 0 ? ' forud' : ' bagud') : `, skierne drejede ${drejet}°`}`,
        );
      }
  },
};
for (const [k, fn] of Object.entries(DEL)) if (['alle', 'v', k].includes(del)) await fn();
console.log(`tricknavne: ${ok}/${n}`);
