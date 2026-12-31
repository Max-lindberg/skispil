/** Små byggeklodser til menuerne. */
export const h = (t, p, ...c) => {
  const [tag, ...cls] = t.split('.'),
    e = document.createElement(tag || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(p ?? {})) {
    if (v === undefined || v === null) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...c.flat(3).filter((x) => x !== null && x !== undefined && x !== false));
  return e;
};
/** Kun ægte farvekoder slipper igennem til SVG og stil. */
export const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#888888');
export const nf = (x, d = 0) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

export function slider(
  navn,
  get,
  set,
  { min, max, step = 0.01, fmt = (v) => nf(v, step >= 1 ? 0 : step >= 0.1 ? 1 : 2), hjælp, std } = {},
) {
  const o = h('output'),
    i = h('input', { type: 'range', min, max, step, value: get(), 'aria-label': navn }),
    w = h('div.sl', null, h('label', null, navn), o, i, hjælp && h('small', null, hjælp)),
    show = () => {
      const v = +i.value;
      o.textContent = fmt(v);
      i.style.setProperty('--f', `${((v - min) / (max - min)) * 100}%`);
      if (std !== undefined) w.classList.toggle('ch', Math.abs(v - std) > step / 2);
    };
  i.addEventListener('input', () => {
    set(+i.value);
    show();
  });
  if (std !== undefined)
    i.addEventListener('dblclick', () => {
      i.value = std;
      set(std);
      show();
    });
  show();
  w.sync = () => {
    i.value = get();
    show();
  };
  return w;
}
export function choice(opts, get, set, label) {
  const w = h('div.row', { role: 'group', 'aria-label': label ?? '' });
  const draw = () => {
    w.replaceChildren(
      ...Object.entries(opts).map(([k, n]) =>
        h('button', { className: String(get()) === k ? 'sel' : '', onclick: () => (set(k), draw()) }, n),
      ),
    );
  };
  draw();
  return label ? h('div', null, h('span.lab', null, label), w) : w;
}
export const color = (navn, get, set) =>
  h('label.col', null, h('input', { type: 'color', value: get(), oninput: (e) => set(e.target.value) }), navn);
export const toggle = (navn, get, set) => {
  const b = h('button', {
    onclick: () => {
      set(!get());
      d();
    },
  });
  const d = () => {
    b.textContent = `${navn}: ${get() ? 'on' : 'off'}`;
    b.className = get() ? 'sel' : '';
  };
  d();
  return b;
};
export function download(navn, data, type = 'application/json') {
  const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })),
    a = h('a', { href: u, download: navn });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 20000);
}
/** Vælg en fil. cb får teksten og navnet, eller filens bytes, når raa er sand. */
export const pickFile = (accept, cb, raa = false) => {
  const i = h('input', { type: 'file', accept, style: 'display:none' });
  i.addEventListener('change', async () => {
    const f = i.files[0];
    i.remove();
    if (f) cb(raa ? await f.arrayBuffer() : await f.text(), f.name);
  });
  document.body.append(i);
  i.click();
};
export const slug = (s) =>
  s
    .toLowerCase()
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'oe')
    .replace(/å/g, 'aa')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'map';
