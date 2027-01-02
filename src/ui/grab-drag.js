import { Quaternion, Raycaster, Vector2, Vector3 } from 'three';
import { clamp } from '../core/math.js';
import { PoseSolver } from '../core/pose.js';
import { grabKrop } from '../core/reach.js';
import { h } from './dom.js';

// Brug de samme kapsler som tegneren. Den forreste overflade vinder, når
// fx et knæ dækker brystet. En lille margen uden på tøjet gør fingre lettere at ramme.
function pick(game, e) {
  const { camera, canvas, S, view, grebVis } = game,
    rect = canvas.getBoundingClientRect(),
    caster = new Raycaster(),
    xy = new Vector2((2 * (e.clientX - rect.left)) / rect.width - 1, 1 - (2 * (e.clientY - rect.top)) / rect.height);
  caster.setFromCamera(xy, camera);
  const ray = caster.ray,
    a = new Vector3(),
    b = new Vector3(),
    pt = new Vector3(),
    q = new Quaternion(),
    margin = ((e.pointerType === 'touch' ? 10 : 4) * game.orbit.dist) / rect.height;
  let nearest = Infinity,
    hit = null;
  for (const [k, start, end, radius] of view.former) {
    if (k < 0 || k >= 14) continue;
    q.fromArray(S, 7 * k + 3);
    pt.fromArray(S, 7 * k);
    a.copy(start).applyQuaternion(q).add(pt);
    b.copy(end).applyQuaternion(q).add(pt);
    const r = radius + margin + (k === 3 ? 0.015 : 0.026),
      d2 = ray.distanceSqToSegment(a, b, null, pt);
    if (d2 > r * r) continue;
    const depth = pt.distanceTo(ray.origin) - Math.sqrt(r * r - d2);
    if (depth >= nearest) continue;
    nearest = depth;
    hit = k;
    // En fri handske flytter hånden, mens underarmen styrer albuen.
    if (k === 5 + 2 * (1 - grebVis.i) && pt.distanceTo(b) < 0.095) hit = k - 1;
  }
  return hit;
}

// Det punkt, der føres med musen. Ved et fast led griber man i den
// bevægelige ende, fx skinnebenet over en fast snowboardstøvle.
function handle(id, spec, r) {
  const sk = r.sk,
    o = sk.off;
  if (id >= 4 && id <= 7) {
    const arm = id < 6 ? 0 : 1;
    if (id % 2 === 0 && arm !== spec.i) return [id + 1, o.grip];
    return [4 + arm * 2, o.upBot];
  }
  if (id === 8 || id === 11) return [id, o.thBot];
  if (id === 9 || id === 12) return [id, o.shTop];
  if (id === 10 || id === 13) return r.gear === 'board' ? [id - 1, o.shTop] : [id, new Vector3(0, -0.06, -0.14)];
  return [id, [new Vector3(), o.abdTop, o.chestNeck, new Vector3(0, 0.04, -0.09)][id]];
}

/** To skærmretninger, op til seks skydere. Mål hver skyder i den aktuelle
 * kameravinkel gennem den rigtige IK. Løs et dæmpet mindste-kvadraters skridt,
 * så en akse, der peger direkte ind i billedet, ikke giver et voldsomt udslag. */
function startDrag(game, editor, e) {
  const { spec, id } = editor,
    { i, G, si, side } = spec,
    r = game.sim.rider,
    solver = new PoseSolver(r.sk),
    [part, local] = handle(id, spec, r),
    fields = editor.options[id].filter((f) => id !== 0 || ['shiftX', 'shiftZ', 'height'].includes(f.key)),
    values = fields.map((f) => G.krop?.[f.group]?.[f.key] ?? f.initial),
    krop = structuredClone(G.krop ?? {}),
    rect = game.canvas.getBoundingClientRect(),
    origin = game.sim.placeAt.clone();
  origin.y += 1.18;
  const sample = () => {
    fields.forEach((f, j) => ((krop[f.group] ??= {})[f.key] = values[j]));
    const pose = grabKrop(r, i, { ...G, krop }, si, side, 0, 0, solver),
      p = local
        .clone()
        .applyQuaternion(pose.rot[part])
        .add(pose.pos[part])
        .applyQuaternion(game.sim.placeQ)
        .add(origin)
        .project(game.camera);
    return new Vector2((p.x * rect.width) / 2, (-p.y * rect.height) / 2);
  };
  const initial = sample(),
    x = e.clientX,
    y = e.clientY;
  let moved = false;
  return (event) => {
    const dx = event.clientX - x,
      dy = event.clientY - y;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    moved = true;
    const target = initial.clone().add(new Vector2(dx, dy));
    for (let iteration = 0; iteration < 2; iteration++) {
      const pos = sample(),
        err = target.clone().sub(pos);
      if (err.lengthSq() < 1) break;
      const scale = fields.map((f) => (f.max - f.min) * 0.12);
      let xx = 16,
        yy = 16,
        xy = 0;
      const cols = fields.map((f, j) => {
        const v = values[j],
          h = f.step * (v + f.step <= f.max ? 1 : -1);
        values[j] = v + h;
        const c = sample()
          .sub(pos)
          .multiplyScalar(scale[j] / h);
        values[j] = v;
        xx += c.x * c.x;
        yy += c.y * c.y;
        xy += c.x * c.y;
        return c;
      });
      const det = xx * yy - xy * xy,
        step = new Vector2(yy * err.x - xy * err.y, xx * err.y - xy * err.x).divideScalar(det);
      fields.forEach((f, j) => {
        const v = values[j] + scale[j] * clamp(cols[j].dot(step), -1, 1);
        values[j] = clamp(Math.round(v / f.step) * f.step, f.min, f.max);
      });
    }
    editor.apply(fields.map((f, j) => [f, values[j]]));
    for (const input of editor.inputs) input.sync();
  };
}

export class GrabDrag {
  constructor(game, editor, names) {
    this.game = game;
    this.editor = editor;
    this.names = names;
    const { canvas } = game,
      abort = (this.abort = new AbortController()),
      listen = (key, fn) => canvas.addEventListener(key, fn, { capture: true, signal: abort.signal });
    this.marker = h('div.pose-marker', { 'aria-hidden': 'true', hidden: true }, h('span'));
    canvas.after(this.marker);
    let active = null;
    const hover = (id) => {
      this.hover = id;
      canvas.style.cursor = id == null ? 'grab' : 'move';
    };
    listen('pointerdown', (e) => {
      if (!e.isPrimary) {
        active = null;
        return;
      } // to fingre zoomer stadig
      if (e.button !== 0 || !game.grebVis || game.mode !== 'wardrobe') return;
      const id = pick(game, e);
      if (id === null) return;
      canvas.setPointerCapture(e.pointerId);
      editor.select(id, true);
      hover(id);
      active = { pointer: e.pointerId, move: startDrag(game, editor, e) };
    });
    listen('pointermove', (e) => {
      if (game.mode !== 'wardrobe' || !game.grebVis) return;
      if (active?.pointer === e.pointerId) {
        e.preventDefault();
        active.move(e);
      } else if (!e.buttons && e.pointerType !== 'touch') hover(pick(game, e));
      else if (!active) hover(null);
    });
    const end = (e) => {
      if (active?.pointer !== e.pointerId) return;
      active = null;
      hover(null);
    };
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(k, end);
    listen('pointerleave', () => {
      if (!active) hover(null);
    });
  }
  draw() {
    const { game, marker, editor } = this,
      id = this.hover ?? editor.id,
      p = new Vector3().fromArray(game.S, 7 * id).project(game.camera),
      rect = game.canvas.getBoundingClientRect();
    marker.hidden = p.z > 1 || p.z < -1;
    marker.style.transform = `translate(${rect.left + ((p.x + 1) * rect.width) / 2}px,${rect.top + ((1 - p.y) * rect.height) / 2}px)`;
    const label = this.hover == null ? '' : this.names[id];
    if (marker.firstChild.textContent !== label) marker.firstChild.textContent = label;
  }
  destroy() {
    this.abort.abort();
    this.game.canvas.style.cursor = '';
    this.marker.remove();
  }
}
