// Minimal SVG plotting for the app: linear / log axes, lines, markers, bands, hover readout. No dependencies.
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};

export const fmt = (v, unit = '', digits = 3) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return '–';
  const a = Math.abs(v);
  const P = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f'], [1e-18, 'a']];
  if (a === 0) return `0 ${unit}`.trim();
  for (const [f, p] of P) if (a >= f * 0.9995) return `${(v / f).toPrecision(digits).replace(/\.?0+$/, m => (m.includes('.') ? '' : m))} ${p}${unit}`.trim();
  return `${v.toExponential(2)} ${unit}`;
};

function ticksLin(lo, hi, n = 5) {
  const span = hi - lo, step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map(s => s * mag).find(s => span / s <= n + 0.5);
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-12 * span; v += step) out.push(+v.toPrecision(12));
  return out;
}
function ticksLog(lo, hi, maxN = 7) {
  const out = [], a = Math.floor(Math.log10(lo)), b = Math.ceil(Math.log10(hi)), every = Math.max(1, Math.ceil((b - a) / maxN));
  for (let e = a; e <= b; e += every) { const v = 10 ** e; if (v >= lo * 0.999 && v <= hi * 1.001) out.push(v); }
  return out;
}

/** Plot in a container. opts: {x: {label, log, min, max, unit}, y: {...}, height, title} */
export class Plot {
  constructor(container, opts) {
    this.c = typeof container === 'string' ? document.querySelector(container) : container;
    this.o = { height: 260, pad: { l: 58, r: 14, t: 28, b: 40 }, ...opts };
    this.series = []; this.marks = []; this.bands = []; this.vlines = []; this.hlines = []; this.texts = [];
    this.svg = el('svg', { class: 'plot', role: 'img', 'aria-label': opts.title ?? 'plot' });
    this.c.innerHTML = ''; this.c.appendChild(this.svg);
    this.tip = document.createElement('div'); this.tip.className = 'plot-tip'; this.c.appendChild(this.tip);
    this.c.style.position = 'relative';
    new ResizeObserver(() => this.draw()).observe(this.c);
    this.svg.addEventListener('pointermove', e => this.hover(e));
    this.svg.addEventListener('pointerleave', () => { this.tip.style.display = 'none'; this.cursor?.setAttribute('visibility', 'hidden'); });
  }
  set(series, { marks = [], bands = [], vlines = [], hlines = [], texts = [] } = {}) {
    Object.assign(this, { series, marks, bands, vlines, hlines, texts }); this.draw();
  }
  _range(ax, vals) {
    const a = this.o[ax];
    let lo = a.min ?? Math.min(...vals), hi = a.max ?? Math.max(...vals);
    if (a.log) { lo = Math.max(lo, a.floor ?? 1e-30); if (a.min === undefined) lo = 10 ** Math.floor(Math.log10(lo)); if (a.max === undefined) hi = 10 ** Math.ceil(Math.log10(hi)); }
    else if (a.min === undefined || a.max === undefined) { const p = (hi - lo) * 0.06 || Math.abs(hi) * 0.1 || 1; if (a.min === undefined) lo -= p; if (a.max === undefined) hi += p; }
    return [lo, hi];
  }
  draw() {
    const W = this.c.clientWidth || 400, H = this.o.height, p = this.o.pad;
    const svg = this.svg; svg.innerHTML = ''; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H);
    const xs = this.series.flatMap(s => s.x).filter(Number.isFinite), ys = this.series.flatMap(s => s.y).filter(Number.isFinite);
    if (!xs.length) return;
    const [x0, x1] = this._range('x', xs.filter(v => !this.o.x.log || v > 0)), [y0, y1] = this._range('y', ys.filter(v => !this.o.y.log || v > 0));
    const tx = this.o.x.log ? (v => p.l + (Math.log10(v) - Math.log10(x0)) / (Math.log10(x1) - Math.log10(x0)) * (W - p.l - p.r)) : (v => p.l + (v - x0) / (x1 - x0) * (W - p.l - p.r));
    const ty = this.o.y.log ? (v => H - p.b - (Math.log10(v) - Math.log10(y0)) / (Math.log10(y1) - Math.log10(y0)) * (H - p.t - p.b)) : (v => H - p.b - (v - y0) / (y1 - y0) * (H - p.t - p.b));
    Object.assign(this, { tx, ty, x0, x1, y0, y1, W, H });
    const clip = `c${Math.random().toString(36).slice(2)}`;
    const defs = el('defs', {}, svg); el('rect', { x: p.l, y: p.t, width: W - p.l - p.r, height: H - p.t - p.b }, el('clipPath', { id: clip }, defs));
    // bands (e.g. inversion regions)
    for (const b of this.bands) {
      const a = b.axis === 'y' ? [ty(Math.min(b.to, y1)), ty(Math.max(b.from, y0))] : [tx(Math.max(b.from, x0)), tx(Math.min(b.to, x1))];
      if (b.axis === 'y') el('rect', { x: p.l, y: a[0], width: W - p.l - p.r, height: Math.max(0, a[1] - a[0]), class: 'band', style: `opacity:${b.opacity ?? 0.08}` }, svg);
      else el('rect', { x: a[0], y: p.t, width: Math.max(0, a[1] - a[0]), height: H - p.t - p.b, class: 'band', style: `opacity:${b.opacity ?? 0.08}` }, svg);
      if (b.label) el('text', { x: b.axis === 'y' ? W - p.r - 4 : a[0] + 4, y: b.axis === 'y' ? a[0] + 12 : p.t + 12, class: 'band-label', 'text-anchor': b.axis === 'y' ? 'end' : 'start' }, svg).textContent = b.label;
    }
    // grid and axes
    const gx = this.o.x.log ? ticksLog(x0, x1, Math.max(3, Math.floor((W - p.l - p.r) / 48))) : ticksLin(x0, x1, Math.max(3, Math.floor((W - p.l - p.r) / 90)));
    const gy = this.o.y.log ? ticksLog(y0, y1) : ticksLin(y0, y1, Math.max(3, Math.floor((H - p.t - p.b) / 45)));
    for (const v of gx) { el('line', { x1: tx(v), x2: tx(v), y1: p.t, y2: H - p.b, class: 'grid' }, svg); el('text', { x: tx(v), y: H - p.b + 14, class: 'tick', 'text-anchor': 'middle' }, svg).textContent = fmt(v, '', 3); }
    for (const v of gy) { el('line', { x1: p.l, x2: W - p.r, y1: ty(v), y2: ty(v), class: 'grid' }, svg); el('text', { x: p.l - 6, y: ty(v) + 3.5, class: 'tick', 'text-anchor': 'end' }, svg).textContent = fmt(v, '', 3); }
    el('rect', { x: p.l, y: p.t, width: W - p.l - p.r, height: H - p.t - p.b, class: 'frame' }, svg);
    el('text', { x: (p.l + W - p.r) / 2, y: H - 6, class: 'axis-label', 'text-anchor': 'middle' }, svg).textContent = this.o.x.label ?? '';
    el('text', { x: 12, y: (p.t + H - p.b) / 2, class: 'axis-label', 'text-anchor': 'middle', transform: `rotate(-90 12 ${(p.t + H - p.b) / 2})` }, svg).textContent = this.o.y.label ?? '';
    if (this.o.title) el('text', { x: p.l, y: 16, class: 'plot-title' }, svg).textContent = this.o.title;
    const g = el('g', { 'clip-path': `url(#${clip})` }, svg);
    this.vlines.forEach((l, k) => { if (l.x >= x0 && l.x <= x1) { el('line', { x1: tx(l.x), x2: tx(l.x), y1: p.t, y2: H - p.b, class: 'refline', style: `stroke:${l.color ?? 'var(--muted)'}` }, g); if (l.label) el('text', { x: tx(l.x) + 4, y: p.t + 24 + 13 * k, class: 'ref-label' }, g).textContent = l.label; } });
    for (const l of this.hlines) if (l.y >= y0 && l.y <= y1) { el('line', { x1: p.l, x2: W - p.r, y1: ty(l.y), y2: ty(l.y), class: 'refline', style: `stroke:${l.color ?? 'var(--muted)'}` }, g); if (l.label) el('text', { x: W - p.r - 4, y: ty(l.y) - 4, class: 'ref-label', 'text-anchor': 'end' }, g).textContent = l.label; }
    for (const s of this.series) {
      const pts = s.x.map((x, i) => [x, s.y[i]]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && (!this.o.x.log || x > 0) && (!this.o.y.log || y > 0));
      if (s.dots) for (const [x, y] of pts) el('circle', { cx: tx(x), cy: ty(y), r: s.r ?? 2.4, class: 'dot', style: `fill:${s.color};${s.opacity ? `opacity:${s.opacity}` : ''}` }, g);
      else el('path', { d: pts.map(([x, y], i) => `${i ? 'L' : 'M'}${tx(x).toFixed(1)},${ty(y).toFixed(1)}`).join(''), class: 'line', 'stroke-width': s.width ?? 2, 'stroke-dasharray': s.dash, style: `stroke:${s.color};${s.opacity ? `opacity:${s.opacity}` : ''}` }, g);
    }
    for (const m of this.marks) if (Number.isFinite(m.x) && Number.isFinite(m.y)) {
      el('circle', { cx: tx(m.x), cy: ty(m.y), r: m.r ?? 5.5, class: 'mark', style: `fill:${m.color}` }, g);
      if (m.label) el('text', { x: tx(m.x) + 9, y: ty(m.y) - 7, class: 'mark-label' }, g).textContent = m.label;
    }
    for (const t of this.texts) el('text', { x: tx(t.x), y: ty(t.y), class: 'mark-label', 'text-anchor': t.anchor ?? 'start' }, g).textContent = t.text;
    this.cursor = el('line', { y1: p.t, y2: H - p.b, class: 'cursor', visibility: 'hidden' }, svg);
  }
  hover(e) {
    if (!this.tx || !this.series.length) return;
    const r = this.svg.getBoundingClientRect(), px = e.clientX - r.left, p = this.o.pad;
    if (px < p.l || px > this.W - p.r) return;
    const xv = this.o.x.log ? 10 ** (Math.log10(this.x0) + (px - p.l) / (this.W - p.l - p.r) * (Math.log10(this.x1) - Math.log10(this.x0))) : this.x0 + (px - p.l) / (this.W - p.l - p.r) * (this.x1 - this.x0);
    const rows = [];
    for (const s of this.series) {
      if (s.dots || s.nohover || !s.x.length) continue;
      let k = 0, best = Infinity; s.x.forEach((x, i) => { const d = Math.abs((this.o.x.log ? Math.log10(x) : x) - (this.o.x.log ? Math.log10(xv) : xv)); if (d < best) { best = d; k = i; } });
      rows.push(`<span style="color:${s.color}">●</span> ${s.name ?? ''} ${fmt(s.y[k], this.o.y.unit ?? '', 4)}`);
    }
    this.cursor.setAttribute('x1', px); this.cursor.setAttribute('x2', px); this.cursor.setAttribute('visibility', 'visible');
    this.tip.innerHTML = `<b>${fmt(xv, this.o.x.unit ?? '', 4)}</b><br>${rows.join('<br>')}`;
    this.tip.style.display = rows.length ? 'block' : 'none';
    this.tip.style.left = `${Math.min(px + 12, this.W - 170)}px`; this.tip.style.top = `${p.t + 4}px`;
  }
}
