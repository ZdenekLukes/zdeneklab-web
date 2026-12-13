// View 2: two transistors, one node. Where the output voltage of a common-source stage comes from: the intersection of
// the two device currents, and the impedance of the node deciding how far it moves.
import { Plot, fmt } from '../plot.js';
import { slider, select, eqBlock, inversion } from '../ui.js';
import * as cs from '../../core/blocks/cs.js';
import { complex } from '../../core/circuit.js';

const css = (v) => getComputedStyle(document.body).getPropertyValue(v).trim();

function schematic(r, p) {
  const c1 = css('--m12'), c2 = css('--load'), ci = css('--sig-in'), co = css('--sig-out');
  const I = fmt(r.I, 'A');
  return `<svg class="sch" viewBox="0 0 360 300" role="img" aria-label="common-source stage">
    <line class="w" x1="60" y1="24" x2="300" y2="24"/><text class="lbl" x="304" y="28">VDD ${p.VDD.toFixed(1)} V</text>
    <line class="w" x1="60" y1="282" x2="300" y2="282"/><text class="lbl" x="304" y="286">0 V</text>
    <path class="w" d="M180 24 V52"/><path class="dev" style="stroke:${c2}" d="M180 52 V96 M170 58 V90"/><circle cx="164" cy="74" r="4" fill="none" style="stroke:${c2}" stroke-width="1.6"/>
    <path class="w" d="M160 74 H120"/><text class="lbl" x="58" y="78">vbias</text><text class="val" x="58" y="92" style="fill:${c2}">${p.vbias.toFixed(3)} V</text>
    <text class="lbl" x="196" y="70" style="fill:${c2}">M2 load</text><text class="val" x="196" y="84" style="fill:${c2}">${p.M2.m}×${p.M2.Wu}/${p.M2.L} µm</text>
    <path class="w" d="M180 96 V188"/><circle class="node" cx="180" cy="142" r="3.5"/><path class="w" d="M180 142 H262 V196"/>
    <path class="w" d="M250 196 H274 M250 204 H274" stroke-width="2.4"/><path class="w" d="M262 204 V282"/><text class="lbl" x="280" y="204">CL</text>
    <text class="lbl" x="196" y="137">out</text><text class="val" x="196" y="152" style="fill:${co}">${r.out.toFixed(3)} V</text>
    <path class="dev" style="stroke:${c1}" d="M180 188 V232 M170 194 V226"/><path class="w" d="M170 210 H120"/><text class="lbl" x="58" y="214">in</text>
    <text class="val" x="58" y="228" style="fill:${ci}">${p.vin.toFixed(3)} V</text><path class="w" d="M180 232 V282"/>
    <text class="lbl" x="196" y="206" style="fill:${c1}">M1</text><text class="val" x="196" y="220" style="fill:${c1}">${p.M1.m}×${p.M1.Wu}/${p.M1.L} µm</text>
    <path class="flow" style="stroke:${c1}" d="M186 30 V276"/><text class="val" x="196" y="258" style="fill:${c1}">I = ${I}</text>
  </svg>`;
}

export async function mount(host, ctx) {
  const p = structuredClone(cs.DEFAULT);
  host.innerHTML = `
    <div class="view-head"><h1>Two transistors, one node</h1>
      <p>M1 pulls the output down, M2 pushes current in. The output settles where both currents are equal. Change the input:
      the M1 curve moves, the crossing slides, the output follows. How far it slides depends on how flat the two curves are
      at the crossing, which is the output impedance of the node.</p></div>
    <div class="grid g-side">
      <div class="grid">
        <div class="grid g2"><div class="panel" id="sch"></div><div class="panel" id="ctl"><h3>Controls</h3></div></div>
        <div class="panel"><h3>The node <span class="tag lut">LUT operating point</span></h3><div class="kv" id="kv"></div><p class="hint" id="why"></p></div>
        ${eqBlock('Why the gain is gm · rout', `
          <p>A small input change v<sub>in</sub> changes the M1 current by gm1·v<sub>in</sub>. That current has nowhere to go except
          into the node impedance, the parallel of the two output resistances (and of CL at higher frequencies):</p>
          <div class="eqn">v<sub>out</sub> = −gm1 · (ro1 ∥ ro2) · v<sub>in</sub>        ro = 1/gds</div>
          <div class="eqn">A0 = −(gm/ID)1 · ID · 1/(gds1 + gds2) = −(gm/ID)1 / (gds1/ID + gds2/ID)</div>
          <p>The current cancels: at a given inversion level and length the gain is set by gm/ID and by gds/ID of both devices.
          The pole sits at f = 1 / (2π · rout · C<sub>out</sub>); at nanoamperes rout is GΩ and a pF load gives a pole in the Hz to kHz range.</p>
          <p class="eng">This view solves the node with the same Newton solver and tables as the OTA. The scope trace is a large-signal
          transient with currents from the tables and capacitances held at their operating-point values; it is not a linearized model.</p>`)}
      </div>
      <div class="grid">
        <div class="panel"><div id="pl"></div></div>
        <div class="grid g2"><div class="panel"><div id="pt"></div></div><div class="panel"><div id="pb"></div></div></div>
        <div class="panel"><h3>Oscilloscope <span class="tag qs">large-signal transient · LUT currents, caps at the OP</span></h3>
          <div class="row" id="scopectl"></div><div id="ps"></div></div>
      </div>
    </div>`;
  const pl = new Plot(host.querySelector('#pl'), { title: 'Load lines: the two currents vs the output voltage', height: 280, x: { label: 'Vout (V)', unit: 'V', min: 0, max: 1.8 }, y: { label: 'I (A)', unit: 'A', min: 0 } });
  const pt = new Plot(host.querySelector('#pt'), { title: 'DC transfer Vout(Vin)', height: 230, x: { label: 'Vin (V)', unit: 'V' }, y: { label: 'Vout (V)', unit: 'V', min: 0, max: 1.8 } });
  const pb = new Plot(host.querySelector('#pb'), { title: 'Gain vs frequency', height: 230, x: { label: 'f (Hz)', log: true, unit: 'Hz' }, y: { label: '|vout/vin| (dB)', unit: 'dB' } });
  const ps = new Plot(host.querySelector('#ps'), { height: 230, x: { label: 't (s)', unit: 's', min: 0 }, y: { label: 'V', unit: 'V' } });
  const scope = { amp: 0.005, f: 10 };
  let busy = false, pending = false;

  async function update() {
    if (busy) { pending = true; return; } busy = true;
    try {
      const r = await cs.solve(ctx.lut, p);
      if (!r.converged) { host.querySelector('#why').textContent = 'no operating point found for this bias'; return; }
      host.querySelector('#sch').innerHTML = `<h3>Schematic <span class="tag lut">live</span></h3>${schematic(r, p)}`;
      const g1 = r.s1.gm / r.s1.id, f3 = 1 / (2 * Math.PI * r.rout * (p.CL + r.s1.caps.cdd + r.s2.caps.cdd));
      host.querySelector('#kv').innerHTML = [['Vout', `${r.out.toFixed(3)} V`], ['I', fmt(r.I, 'A')], ['gm1', fmt(r.s1.gm, 'S')],
        ['gm/ID M1', `${g1.toFixed(1)} S/A`], ['ro1', fmt(1 / r.s1.gds, 'Ω')], ['ro2', fmt(1 / r.s2.gds, 'Ω')], ['rout = ro1 ∥ ro2', fmt(r.rout, 'Ω')],
        ['gain', `${r.gain.toFixed(1)} (${(20 * Math.log10(Math.abs(r.gain))).toFixed(1)} dB)`], ['pole', fmt(f3, 'Hz')],
        ['M1 VDS − Vdsat', `${((r.s1.vds - r.s1.vdsat) * 1e3).toFixed(0)} mV`], ['M2 VDS − Vdsat', `${((r.s2.vds - r.s2.vdsat) * 1e3).toFixed(0)} mV`]]
        .map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
      host.querySelector('#why').innerHTML = `M1 is in <b>${inversion(g1)}</b> inversion. ${r.s1.vds - r.s1.vdsat < 0.05 || r.s2.vds - r.s2.vdsat < 0.05
        ? '<span class="warn">One device is near or in triode: its curve is steep at the crossing, rout collapses and so does the gain.</span>'
        : 'Both devices sit on the flat part of their curves, so a tiny current change moves the output far: high gain.'}`;
      const ll = cs.loadLines(r.c, p);
      pl.o.y.max = 1.6 * r.I;   // linear axis around the operating current: the flatness of the two curves is the output resistance
      pl.set([{ x: ll.vout, y: ll.i1, color: css('--m12'), name: 'M1 (pulls down)' }, { x: ll.vout, y: ll.i2, color: css('--load'), name: 'M2 (pushes up)' }],
        { marks: [{ x: r.out, y: r.I, color: css('--sig-out'), label: `Vout ${r.out.toFixed(3)} V` }] });
      const span = Math.min(0.15, Math.max(0.01, 1.5 * p.VDD / Math.max(1, Math.abs(r.gain))));   // the whole output swing fits
      const vins = Array.from({ length: 161 }, (_, i) => Math.max(0.05, p.vin - span) + 2 * span * i / 160);
      const vo = await cs.transfer(ctx.lut, p, vins);
      pt.set([{ x: vins, y: vo, color: css('--sig-out'), name: 'Vout' }], { marks: [{ x: p.vin, y: r.out, color: css('--sig-in') }] });
      const fs = Array.from({ length: 121 }, (_, i) => 10 ** (-1 + 7 * i / 120));
      pb.set([{ x: fs, y: fs.map(f => 20 * Math.log10(complex.abs(r.H(f).out))), color: css('--sig-out'), name: 'gain' }],
        { vlines: [{ x: f3, label: 'pole', color: 'var(--muted)' }, { x: scope.f, label: 'scope f', color: css('--sig-in') }] });
      // scope: input sine around the bias point, large-signal response
      const per = 1 / scope.f, tstop = 3 * per, dt = per / 200;
      const sim = r.c.tran(r.op, { in: t => p.vin + scope.amp * Math.sin(2 * Math.PI * scope.f * t) }, { tstop, dt, record: ['out'] });
      const vin = sim.t.map(t => p.vin + scope.amp * Math.sin(2 * Math.PI * scope.f * t));
      const vout = sim.V.out, mid = vout.reduce((a, b) => a + b) / vout.length;
      // reference: what an ideal linear amplifier with the DC gain A0 would output (inverting); the difference to vout is
      // the nonlinearity (large amplitude) or the pole (high frequency)
      ps.o.y.label = 'V';
      ps.set([{ x: sim.t, y: vin.map(v => mid + (v - p.vin) * r.gain), color: css('--sig-in'), name: 'A0 · vin (ideal linear)', dash: '4 3', width: 1.4 },
              { x: sim.t, y: vout, color: css('--sig-out'), name: 'vout' }]);
    } finally { busy = false; if (pending) { pending = false; update(); } }
  }
  const c = host.querySelector('#ctl');
  const vinCtl = slider('Input Vin (gate of M1)', 0.2, 0.8, 0.0005, p.vin, v => { p.vin = v; update(); }, v => `${v.toFixed(4)} V`);
  const center = document.createElement('div'); center.className = 'row';
  center.innerHTML = '<button class="btn">Center the output (Vout = VDD/2)</button><span class="hint">high gain: the input must sit within millivolts</span>';
  center.querySelector('button').onclick = async () => { p.vin = await cs.centerInput(ctx.lut, p); vinCtl.set(p.vin); update(); };
  c.append(vinCtl, center,
    slider('Load bias (gate of M2)', 0.6, 1.5, 0.001, p.vbias, v => { p.vbias = v; update(); }, v => `${v.toFixed(3)} V`),
    select('M1 length L (µm)', [0.5, 1, 2, 4, 8, 16], p.M1.L, v => { p.M1.L = +v; update(); }),
    select('M2 length L (µm)', [0.5, 1, 2, 4, 8, 16], p.M2.L, v => { p.M2.L = +v; update(); }),
    slider('Load capacitance CL', 0.1, 10, 0.1, p.CL * 1e12, v => { p.CL = v * 1e-12; update(); }, v => `${v.toFixed(1)} pF`));
  const sc = host.querySelector('#scopectl');
  sc.append(slider('Input amplitude', 0.0005, 0.05, 0.0005, scope.amp, v => { scope.amp = v; update(); }, v => `${(v * 1e3).toFixed(1)} mV`),
            slider('Frequency', 0, 5, 0.01, Math.log10(scope.f), v => { scope.f = 10 ** v; update(); }, v => fmt(10 ** v, 'Hz')));
  sc.querySelectorAll('.ctl').forEach(e => { e.style.flex = '1 1 220px'; });
  p.vin = await cs.centerInput(ctx.lut, p); vinCtl.set(p.vin);
  await update();
  return {};
}
