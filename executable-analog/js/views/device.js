// View 1: one transistor. One operating point, shown at the same time on every characteristic it lives on.
import { Plot, fmt } from '../plot.js';
import { WI, SI, inversion, controls, slider, segmented, select, panel, eqBlock } from '../ui.js';

export async function mount(host, ctx) {
  const st = { dev: 'nfet', Wu: 1, L: 1, m: 1, vgs: 0.45, vds: 0.9, vsb: 0 };
  host.innerHTML = `
    <div class="view-head"><h1>One transistor</h1>
      <p>Every number below comes from SKY130A lookup tables characterized with ngspice and validated against direct simulation.
      Move the bias: the same operating point moves on all four characteristics at once.</p></div>
    <div class="grid g-side">
      <div class="grid">
        <div class="panel" id="ctl"></div>
        <div class="panel"><h3>Operating point <span class="tag lut">LUT</span></h3><div class="kv" id="kv"></div>
          <p class="hint" id="regime"></p></div>
        ${eqBlock('The relations behind the numbers', `
          <p><b>gm/ID</b> is transconductance per ampere. It depends on the inversion level, not on W, which makes it the design knob:</p>
          <div class="eqn">gm = (gm/ID) · ID        W = ID / (ID/W)</div>
          <p>In weak inversion ID grows exponentially with VGS, so gm/ID reaches its maximum ≈ 1/(n·U<sub>T</sub>), 25–30 S/A at 27 °C.
          Strong inversion gives less gm per ampere but a much higher speed per area (fT).</p>
          <div class="eqn">fT = gm / (2π · Cgg)        intrinsic gain = gm / gds = gm · rout</div>
          <p>There is no single VDS where the device "enters saturation". The output curve shows how ID and rout = 1/gds change with VDS;
          the knee sits a few U<sub>T</sub> in weak inversion and near VGS − Vth in strong inversion.</p>
          <p class="eng">Tables: one unit of width Wu at each grid L; ID interpolated in log10, gm/ID and gmb/ID linearly, gds/ID in log10,
          capacitances from the AC admittance (overlap and junction included). A device of m units scales exactly by m.</p>`)}
      </div>
      <div class="grid g2">
        <div class="panel"><div id="p1"></div></div><div class="panel"><div id="p2"></div></div>
        <div class="panel"><div id="p3"></div></div><div class="panel"><div id="p4"></div><div id="p5"></div></div>
      </div>
    </div>`;
  const c = host.querySelector('#ctl');
  const colorOf = () => (st.dev === 'nfet' ? 'var(--m12)' : 'var(--m34)');
  const p1 = new Plot(host.querySelector('#p1'), { title: 'gm/ID vs current density', x: { label: 'ID/W (A/µm)', log: true, unit: 'A/µm' }, y: { label: 'gm/ID (S/A)', min: 0 } });
  const p2 = new Plot(host.querySelector('#p2'), { title: 'Transfer: ID vs VGS', x: { label: '|VGS| (V)', unit: 'V', min: 0, max: 1.8 }, y: { label: '|ID| (A)', log: true, unit: 'A', floor: 1e-14 } });
  const p3 = new Plot(host.querySelector('#p3'), { title: 'Output: ID vs VDS (rout = 1/gds)', x: { label: '|VDS| (V)', unit: 'V', min: 0, max: 1.8 }, y: { label: '|ID| (A)', unit: 'A', min: 0 } });
  const p4 = new Plot(host.querySelector('#p4'), { title: 'Speed: fT vs gm/ID', height: 150, x: { label: '', min: 0 }, y: { label: 'fT (Hz)', log: true, unit: 'Hz' } });
  const p5 = new Plot(host.querySelector('#p5'), { title: 'Intrinsic gain: gm/gds vs gm/ID', height: 150, x: { label: 'gm/ID (S/A)', min: 0 }, y: { label: 'gm/gds', min: 0 } });

  let chunk;
  async function load() { chunk = await ctx.lut.chunk(st.dev, st.Wu); }
  function draw() {
    const ax = chunk.ax, L = st.L, W = st.m * st.Wu, col = getComputedStyle(document.body).getPropertyValue(st.dev === 'nfet' ? '--m12' : '--m34').trim();
    const u = chunk.unit(L, st.vgs, st.vds, st.vsb), M = st.m;
    const op = { id: u.id * M, gm: u.gm * M, gds: u.gds * M, cgg: u.caps.cgg * M };
    const gmid = u.gm_id, ft = op.gm / (2 * Math.PI * op.cgg);
    host.querySelector('#kv').innerHTML = [
      ['ID', fmt(op.id, 'A')], ['gm', fmt(op.gm, 'S')], ['gm/ID', `${gmid.toFixed(1)} S/A`], ['ID/W', fmt(op.id / W, 'A/µm')],
      ['rout = 1/gds', fmt(1 / op.gds, 'Ω')], ['gm/gds', gmid && (op.gm / op.gds).toFixed(0)], ['fT', fmt(ft, 'Hz')],
      ['Vth', `${u.vth.toFixed(3)} V`], ['VGS − Vth', `${(st.vgs - u.vth >= 0 ? '+' : '')}${(st.vgs - u.vth).toFixed(3)} V`], ['Cgg', fmt(op.cgg, 'F')],
    ].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
    host.querySelector('#regime').innerHTML = `<b style="color:${col}">${inversion(gmid)} inversion</b> · ${W} µm / ${L} µm (${st.m} × ${st.Wu} µm) · ${st.dev === 'nfet' ? 'nfet_01v8' : 'pfet_01v8'}, tt, 27 °C`;
    // sweeps along VGS at the present VDS, VSB
    const vg = ax.VGS.filter(v => v >= 0.05), sw = vg.map(v => chunk.unit(L, v, st.vds, st.vsb));
    const g = sw.map(s => s.gm_id), idw = sw.map(s => s.id / st.Wu);
    const bands = [{ axis: 'y', from: 0, to: SI, label: 'strong', opacity: .09 }, { axis: 'y', from: SI, to: WI, label: 'moderate', opacity: .05 }, { axis: 'y', from: WI, to: 40, label: 'weak', opacity: .02 }];
    p1.set([{ x: idw, y: g, color: col, name: 'gm/ID' }], { bands, marks: [{ x: u.id / st.Wu, y: gmid, color: col }] });
    p2.set([{ x: vg, y: sw.map(s => s.id * M), color: col, name: 'ID' }], { marks: [{ x: st.vgs, y: op.id, color: col }], vlines: [{ x: u.vth, label: 'Vth', color: 'var(--muted)' }] });
    // output family around the present VGS
    const vds = ax.VDS, fam = [-0.04, -0.02, 0, 0.02, 0.04].map(d => st.vgs + d).filter(v => v > 0.02 && v < 1.8);
    p3.set(fam.map(v => ({ x: [0, ...vds], y: [0, ...vds.map(d => chunk.unit(L, v, d, st.vsb).id * M)], color: col, width: Math.abs(v - st.vgs) < 1e-9 ? 2.4 : 1, opacity: Math.abs(v - st.vgs) < 1e-9 ? 1 : .35, name: `VGS ${v.toFixed(2)}` })),
      { marks: [{ x: st.vds, y: op.id, color: col, label: `rout ${fmt(1 / op.gds, 'Ω')}` }] });
    const m4 = g.map((x, i) => x > 1);
    const bx = [{ axis: 'x', from: 0, to: SI, opacity: .09 }, { axis: 'x', from: SI, to: WI, opacity: .05 }];
    p4.set([{ x: g.filter((_, i) => m4[i]), y: sw.filter((_, i) => m4[i]).map(s => s.gm / (2 * Math.PI * s.caps.cgg)), color: col, name: 'fT' }],
      { marks: [{ x: gmid, y: ft, color: col }], bands: bx });
    p5.set([{ x: g.filter((_, i) => m4[i]), y: sw.filter((_, i) => m4[i]).map(s => s.gm / s.gds), color: col, name: 'gm/gds' }],
      { marks: [{ x: gmid, y: op.gm / op.gds, color: col }], bands: bx });
  }
  async function rebuild() {
    await load();
    c.innerHTML = '<h3>Device</h3>';
    c.append(segmented('Type', ['nfet', 'pfet'], st.dev, async v => { st.dev = v; await rebuild(); }),
      select('Unit width Wu (µm)', [0.5, 1, 2, 5], st.Wu, async v => { st.Wu = +v; await rebuild(); }),
      select('Length L (µm) — grid values only', chunk.ax.L, st.L, v => { st.L = +v; draw(); }),
      slider('Units m in parallel', 1, 16, 1, st.m, v => { st.m = v; draw(); }, v => `${v} → W = ${(v * st.Wu).toFixed(1)} µm`),
      slider('|VGS|', 0.05, 1.8, 0.005, st.vgs, v => { st.vgs = v; draw(); }, v => `${v.toFixed(3)} V`),
      slider('|VDS|', 0.01, 1.8, 0.005, st.vds, v => { st.vds = v; draw(); }, v => `${v.toFixed(3)} V`),
      slider('|VSB| (body effect)', 0, 0.6, 0.01, st.vsb, v => { st.vsb = v; draw(); }, v => `${v.toFixed(2)} V`));
    draw();
  }
  await rebuild();
  return {};
}
