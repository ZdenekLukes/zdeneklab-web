// Design space: every grid point of the exploration (same core), Pareto fronts and the three selected variants.
import { Plot, fmt } from '../plot.js';
import { segmented } from '../ui.js';

const css = (v) => getComputedStyle(document.body).getPropertyValue(v).trim();

function front(pts, kx, sx, ky, sy) {   // non-dominated set, sx/sy = +1 maximize, -1 minimize
  const f = pts.filter(a => !pts.some(b => b !== a && sx * b[kx] >= sx * a[kx] && sy * b[ky] >= sy * a[ky] && (sx * b[kx] > sx * a[kx] || sy * b[ky] > sy * a[ky])));
  return f.sort((a, b) => a[kx] - b[kx]);
}

export async function mount(host, ctx) {
  const ds = await ctx.data('design_space');
  const ver = await ctx.data('ota_verified');
  if (!ds) { host.innerHTML = '<p class="hint">design_space.json not built.</p>'; return {}; }
  const S = ds.summary;
  host.innerHTML = `
    <div class="view-head"><h1>Design space</h1>
      <p>${S.n.toLocaleString('en')} realizable geometries (L and width per device group) at three current budgets. At nanoamperes most requested
      (gm/ID, L) pairs would need widths below the smallest unit, so the grid is over what can be built and gm/ID is a result. Each point is
      solved and evaluated by the same core as the app (${(S.ms / 1000).toFixed(0)} s on one CPU core). ${S.passing.toLocaleString('en')} meet the
      specification: at 30 nA the brief's gain and bandwidth targets leave a lot of room, and the real trade-offs are offset, area and robustness. Grey points fail at least one requirement; the line is the Pareto front of the passing ones.</p></div>
    <div class="row" id="flt" style="margin-bottom:10px"></div>
    <div class="grid g3"><div class="panel"><div id="a"></div></div><div class="panel"><div id="b"></div></div><div class="panel"><div id="c"></div></div></div>
    <div class="panel" style="margin-top:14px"><h3>Selected variants <span class="tag spice">verified in ngspice</span></h3><div id="vt"></div>
      <p class="hint">Area is the sum of W·L of the transistors, not a layout area. Offset is the Pelgrom estimate from coefficients measured on the
      PDK mismatch models; the ngspice Monte Carlo of the variants checks it (Verification).</p></div>`;
  const Pa = new Plot(host.querySelector('#a'), { title: 'Gain vs transistor area', height: 300, x: { label: 'ΣW·L (µm²)', log: true, unit: 'µm²' }, y: { label: 'A0 (dB)', unit: 'dB' } });
  const Pb = new Plot(host.querySelector('#b'), { title: 'Offset vs supply current', height: 300, x: { label: 'Icc (A)', unit: 'A' }, y: { label: 'σ offset (V)', log: true, unit: 'V' } });
  const Pc = new Plot(host.querySelector('#c'), { title: 'Gain vs bandwidth', height: 300, x: { label: 'fu (Hz)', log: true, unit: 'Hz' }, y: { label: 'A0 (dB)', unit: 'dB' } });
  let I = 'all';
  const draw = () => {
    const pts = ds.points.filter(p => I === 'all' || Math.abs(p.Itail - parseFloat(I) * 1e-9) < 1e-12);
    const ok = pts.filter(p => p.pass), bad = pts.filter(p => !p.pass);
    const col = css('--accent'), grey = '#4b5560';
    const V = Object.values(ds.variants).filter(v => I === 'all' || Math.abs(v.Itail - parseFloat(I) * 1e-9) < 1e-12);
    const marks = (kx, ky) => V.map(v => ({ x: v[kx], y: v[ky], color: css('--sig-out'), r: 6 }));
    const fa = front(ok, 'area', -1, 'A0', 1), fb = front(ok, 'Icc', -1, 'offset', -1), fc = front(ok, 'fu', 1, 'A0', 1);
    Pa.set([{ x: bad.map(p => p.area), y: bad.map(p => p.A0), dots: true, color: grey, r: 1.6, opacity: .5 }, { x: ok.map(p => p.area), y: ok.map(p => p.A0), dots: true, color: col, r: 2, opacity: .6 },
            { x: fa.map(p => p.area), y: fa.map(p => p.A0), color: col, width: 1.6, name: 'Pareto' }], { marks: marks('area', 'A0'), hlines: [{ y: 30, label: 'spec 30 dB' }] });
    Pb.set([{ x: bad.map(p => p.Icc), y: bad.map(p => p.offset), dots: true, color: grey, r: 1.6, opacity: .5 }, { x: ok.map(p => p.Icc), y: ok.map(p => p.offset), dots: true, color: col, r: 2, opacity: .6 },
            { x: fb.map(p => p.Icc), y: fb.map(p => p.offset), color: col, width: 1.6, name: 'Pareto' }], { marks: marks('Icc', 'offset'), vlines: [{ x: 30e-9, label: '30 nA' }] });
    Pc.set([{ x: bad.map(p => p.fu), y: bad.map(p => p.A0), dots: true, color: grey, r: 1.6, opacity: .5 }, { x: ok.map(p => p.fu), y: ok.map(p => p.A0), dots: true, color: col, r: 2, opacity: .6 },
            { x: fc.map(p => p.fu), y: fc.map(p => p.A0), color: col, width: 1.6, name: 'Pareto' }], { marks: marks('fu', 'A0'), vlines: [{ x: 10e3, label: 'spec 10 kHz' }] });
  };
  host.querySelector('#flt').append(segmented('Tail current', ['all', '10 nA', '15 nA', '20 nA'], 'all', v => { I = v; draw(); }));
  const names = { min_power: 'Minimum power', max_gain_20nA: 'Maximum gain at 20 nA tail', balanced_20nA: 'Balanced at 20 nA tail' };
  host.querySelector('#vt').innerHTML = `<table class="t"><tr><th>Variant</th><th>achieved gm/ID · L (µm) · W (µm), in / load / tail</th><th>Icc</th><th>A0</th><th>fu</th><th>PM</th><th>ΣW·L</th><th>σ offset</th><th></th></tr>
    ${Object.entries(ds.variants).map(([k, v]) => `<tr><td>${names[k] ?? k}</td><td>${['in', 'load', 'tail'].map(g => `${(+v.design[g].gmid).toFixed(1)} · ${v.design[g].L} · ${v.m[{ in: 'M1', load: 'M3', tail: 'M6' }[g]] * v.design[g].Wu}`).join(' / ')}</td>
    <td>${fmt(v.Icc, 'A')}</td><td>${v.A0.toFixed(1)} dB</td><td>${fmt(v.fu, 'Hz')}</td><td>${v.PM.toFixed(1)}°</td><td>${v.area.toFixed(1)} µm²</td><td>${fmt(v.offset, 'V')}</td>
    <td>${ver?.[k] ? `<a href="#ota?variant=${k}">open</a>` : ''}</td></tr>`).join('')}</table>`;
  draw();
  return {};
}
