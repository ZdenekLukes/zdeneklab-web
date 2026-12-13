// View 3: the nanoampere OTA. Size by geometry (L, unit width, units: always buildable, gm/ID follows) or by a gm/ID
// request (the tables give the width; at nanoamperes the request is often unbuildable and the view says so). The operating
// point of the whole circuit is solved, the response follows from it; verified variants carry their ngspice results.
import { Plot, fmt } from '../plot.js';
import { slider, select, segmented, eqBlock, passBadge, inversion } from '../ui.js';
import * as ota from '../../core/blocks/ota5t.js';

const css = (v) => getComputedStyle(document.body).getPropertyValue(v).trim();
const GROUPS = { in: ['M1', 'Input pair M1/M2', 'nfet'], load: ['M3', 'Mirror load M3/M4', 'pfet'], tail: ['M6', 'Bias M6 (tail M5 = 2 × M6)', 'nfet'] };

export function schematic(r) {
  const V = r.op.V, d = r.devices, c12 = css('--m12'), c34 = css('--m34'), c56 = css('--m56'), co = css('--sig-out'), ci = css('--sig-in');
  const lab = (x, y, k, col, a) => {
    const D = d[k];
    return `<text class="lbl" x="${x}" y="${y}" text-anchor="${a}" style="fill:${col}">${k}</text>
      <text class="val" x="${x}" y="${y + 13}" text-anchor="${a}" style="fill:${col}">${D.m * D.Wu}/${D.L} µm</text>
      <text class="val" x="${x}" y="${y + 25}" text-anchor="${a}" style="fill:${col}">${fmt(D.id, 'A')}</text>
      <text class="val" x="${x}" y="${y + 37}" text-anchor="${a}" style="fill:${col}">gm/ID ${D.gm_id.toFixed(1)}</text>`;
  };
  const fet = (x, y, col, gate, p) => `<path class="dev" style="stroke:${col}" d="M${x} ${y - 20} V${y + 20} M${x + (gate === 'l' ? -10 : 10)} ${y - 15} V${y + 15}"/>` +
    (p ? `<circle cx="${x + (gate === 'l' ? -15 : 15)}" cy="${y}" r="3.6" fill="none" style="stroke:${col}" stroke-width="1.5"/>` : '');
  return `<svg class="sch" viewBox="0 0 640 390" role="img" aria-label="5-transistor OTA with node voltages and branch currents">
    <line class="w" x1="30" y1="22" x2="600" y2="22"/><text class="lbl" x="34" y="16">VDD ${r.spec.VDD} V</text>
    <line class="w" x1="30" y1="372" x2="600" y2="372"/><text class="lbl" x="34" y="386">0 V</text>
    <path class="w" d="M250 22 V52 M430 22 V52"/>${fet(250, 72, c34, 'r', 1)}${fet(430, 72, c34, 'l', 1)}
    <path class="w" d="M269 72 H411 M300 72 V116 H250"/><circle class="node" cx="300" cy="72" r="3"/>
    ${lab(234, 56, 'M3', c34, 'end')}${lab(446, 56, 'M4', c34, 'start')}
    <path class="w" d="M250 92 V172 M430 92 V172"/><circle class="node" cx="250" cy="116" r="3"/>
    <text class="lbl" x="262" y="136">x</text><text class="val" x="262" y="150">${V.x.toFixed(3)} V</text>
    <path class="w" d="M430 128 H560 V250"/><circle class="node" cx="430" cy="128" r="3"/><circle class="node" cx="560" cy="128" r="3"/>
    <text class="lbl" x="568" y="124">out</text><text class="val" x="568" y="138" style="fill:${co}">${V.out.toFixed(4)} V</text>
    <path class="w" d="M546 250 H574 M546 258 H574" stroke-width="2.4"/><path class="w" d="M560 258 V372"/><text class="lbl" x="580" y="258">${fmt(r.spec.CL, 'F')}</text>
    ${fet(250, 192, c12, 'l')}${fet(430, 192, c12, 'r')}
    ${lab(266, 180, 'M1', c12, 'start')}${lab(414, 180, 'M2', c12, 'end')}
    <path class="w" d="M240 192 H190"/><text class="lbl" x="184" y="188" text-anchor="end">in+</text><text class="val" x="184" y="202" text-anchor="end" style="fill:${ci}">${r.spec.VCM} V</text>
    <path class="w" d="M440 192 H480 V156 H560"/><circle class="node" cx="560" cy="156" r="2.5"/><text class="val" x="486" y="208">in− = out</text>
    <path class="w" d="M250 212 V246 H430 V212 M340 246 V280"/><circle class="node" cx="340" cy="246" r="3"/>
    <text class="lbl" x="350" y="264">s</text><text class="val" x="362" y="264">${V.s.toFixed(3)} V</text>
    ${fet(340, 300, c56, 'l')}${lab(356, 296, 'M5', c56, 'start')}<path class="w" d="M340 320 V372"/>
    ${fet(150, 300, c56, 'r')}${lab(134, 296, 'M6', c56, 'end')}<path class="w" d="M150 320 V372 M160 300 H330 M150 280 V258 H182 V300"/>
    <circle class="node" cx="182" cy="300" r="3"/><text class="val" x="190" y="286">nb ${V.nb.toFixed(3)} V</text>
    <path class="w" d="M150 258 V22"/><circle cx="150" cy="140" r="11" class="w"/><path class="w" d="M150 133 V147 M146 143 L150 148 L154 143"/>
    <text class="lbl" x="166" y="136">Iref</text><text class="val" x="166" y="150">${fmt(r.spec.Iref, 'A')} (ideal)</text>
    <path class="flow" style="stroke:${c12}" d="M256 28 V240"/><path class="flow" style="stroke:${c12}" d="M436 28 V240"/><path class="flow" style="stroke:${c56}" d="M346 252 V368"/>
  </svg>`;
}

export async function mount(host, ctx, q) {
  const verified = await ctx.data('ota_verified');
  let spec = { ...ota.DEFAULT_SPEC };
  let geo = { in: { L: 8, Wu: 5, m: 1 }, load: { L: 4, Wu: 5, m: 1 }, tail: { L: 2, Wu: 0.5, m: 1 } };
  let req = structuredClone(ota.DEFAULT_DESIGN), sizeBy = 'geometry';
  const pick = q.get('variant') ?? (verified?.max_gain_20nA ? 'max_gain_20nA' : null);
  if (pick && verified?.[pick]) {
    const v = verified[pick]; spec = { ...spec, ...v.input.spec };
    geo = Object.fromEntries(Object.entries(GROUPS).map(([g, [M]]) => [g, { L: v.input.design[g].L, Wu: v.design?.[g]?.Wu ?? v.input.design[g].Wu, m: v.m[M] }]));
  }
  host.innerHTML = `
    <div class="view-head"><h1>The nanoampere OTA</h1>
      <p>Specification: 30 nA from 1.8 V including the bias branch, 1 pF load, DC gain ≥ 30 dB, unity-gain frequency ≥ 10 kHz,
      phase margin ≥ 60° as a unity-gain follower. Change a length or a width: the tables give each device's behaviour at its own bias,
      the solver finds the operating point of the whole circuit, and the response follows from it.</p></div>
    <div class="grid g-side">
      <div class="grid">
        <div class="panel" id="sch"></div>
        <div class="grid g2"><div class="panel" id="ctl"></div><div class="panel" id="specp"></div></div>
        <div class="panel" id="challenge"></div>
        <div class="panel eng" id="devtab"></div>
        ${eqBlock('How the five transistors make the numbers', `
          <p>M1/M2 turn the input difference into a current difference. M3 mirrors the left current to the right, so both halves reach the
          output. The output node sees the parallel output resistances of M2 and M4 and the load capacitance:</p>
          <div class="eqn">A0 = gm1 / (gds2 + gds4)      fu ≈ gm1 / (2π · CL)      SR = Itail / CL</div>
          <div class="eqn">Icc = Iref + Itail      (M5 = 2 × M6, so Itail = 2 · Iref)</div>
          <p>Longer L lowers gds (more gain) and moves a device toward moderate inversion at the same current; a wider device moves it
          deeper into weak inversion (more gm per nA, more capacitance). The mirror node x adds a pole-zero pair near gm3 / (2π · Cx),
          far above fu here, so the phase margin stays high. The plots are not these formulas: they come from the full small-signal nodal
          matrix of the solved circuit.</p>
          <p class="eng">Two ways to size. <b>Geometry</b>: you pick L and the width in units of a characterized unit; gm/ID is the result.
          <b>gm/ID request</b>: the tables give W = ID/(ID/W) for the requested gm/ID and L, realized with integer units. At 10 nA a request
          for moderate inversion usually needs a width below the narrowest unit; the request is then reported as unbuildable and a longer L is
          the remedy.</p>`)}
      </div>
      <div class="grid">
        <div class="panel"><div id="pb"></div><div id="pp"></div><p class="hint" id="bodehint"></p></div>
        <div class="panel"><h3>Unity-gain step, ±50 mV <span class="tag qs">LUT transient: currents nonlinear, caps at the OP</span></h3><div id="pt"></div><p class="hint" id="trhint"></p></div>
      </div>
    </div>`;
  const pb = new Plot(host.querySelector('#pb'), { title: 'Open-loop gain', height: 230, x: { label: 'f (Hz)', log: true, unit: 'Hz' }, y: { label: 'dB', unit: 'dB' } });
  const pp = new Plot(host.querySelector('#pp'), { title: 'Open-loop phase', height: 190, x: { label: 'f (Hz)', log: true, unit: 'Hz' }, y: { label: 'deg', unit: '°' } });
  const pt = new Plot(host.querySelector('#pt'), { height: 240, x: { label: 't (s)', unit: 's', min: 0 }, y: { label: 'V', unit: 'V' } });
  let busy = false, pending = false;

  const findVerified = (r) => Object.values(verified ?? {}).find(v => Math.abs(v.input.spec.Itail - spec.Itail) < 1e-12 &&
    Object.entries(GROUPS).every(([g, [M]]) => v.input.design[g].L === r.design[g].L && v.m[M] === r.m[M] && (v.design?.[g]?.Wu ?? v.input.design[g].Wu) === r.design[g].Wu));

  async function update() {
    if (busy) { pending = true; return; } busy = true;
    try {
      const ratio = Math.round(spec.Itail / spec.Iref);
      const r = sizeBy === 'geometry'
        ? await ota.evaluate(ctx.lut, spec, { in: { gmid: null, ...geo.in }, load: { gmid: null, ...geo.load }, tail: { gmid: null, ...geo.tail } },
            { m: { M1: geo.in.m, M3: geo.load.m, M6: geo.tail.m, M5: geo.tail.m * ratio } })
        : await ota.evaluate(ctx.lut, spec, req);
      if (!r.ok) { host.querySelector('#specp').innerHTML = `<h3>Specification</h3><p class="fail">${r.notes.join('<br>')}</p>`; return; }
      const ver = findVerified(r);
      host.querySelector('#sch').innerHTML = `<h3>Schematic, operating point <span class="tag lut">LUT, solved</span>${ver ? ' <span class="tag spice">ngspice-verified design</span>' : ''}</h3>${schematic(r)}`;
      const m = r.metrics, s = r.spec;
      const rows = [['DC gain A0', `${m.A0_dB.toFixed(2)} dB`, `≥ ${s.A0_dB} dB`, r.checks.A0, ver && `${ver.spice.A0_dB.toFixed(2)} dB`],
        ['Unity-gain frequency', fmt(m.fu, 'Hz'), `≥ ${fmt(s.fu, 'Hz')}`, r.checks.fu, ver && fmt(ver.spice.fu, 'Hz')],
        ['Phase margin', `${m.PM.toFixed(1)}°`, `≥ ${s.PM}°`, r.checks.PM, ver && `${ver.spice.PM.toFixed(1)}°`],
        ['Supply current', fmt(m.Icc, 'A'), `≤ ${fmt(s.Icc_max, 'A')}`, r.checks.Icc, ver && fmt(ver.spice.Icc, 'A')],
        ['Offset σ (estimate)', fmt(m.offset_sigma, 'V'), '', true, ver?.spice.mc ? fmt(ver.spice.mc * 1e-3, 'V') : ''],
        ['All devices saturated', r.checks.saturation ? 'yes' : 'no', '', r.checks.saturation, ''],
        ['Buildable widths', r.feasible === false ? 'no' : 'yes', '', r.checks.realizable, '']];
      host.querySelector('#specp').innerHTML = `<h3>Specification ${passBadge(r.pass)}</h3>
        <table class="t"><tr><th></th><th>LUT</th><th>spec</th><th></th>${ver ? '<th>ngspice</th>' : ''}</tr>${rows.map(([k, v, t, ok, sv]) =>
        `<tr><td>${k}</td><td>${v}</td><td>${t}</td><td class="${ok ? 'pass' : 'fail'}">${t || k.startsWith('All') || k.startsWith('Build') ? (ok ? '✓' : '✗') : ''}</td>${ver ? `<td>${sv ?? ''}</td>` : ''}</tr>`).join('')}</table>
        ${r.notes.length ? `<p class="hint warn">${r.notes.join('<br>')}</p>` : ''}
        <p class="hint">Iref is an ideal source; its current is counted in the supply current. Area ΣW·L ${m.area_WL.toFixed(1)} µm² (not a layout area).
        ${ver ? 'ngspice column: same design, direct simulation of the PDK models.' : 'Not one of the verified variants: export the netlist (Agent view) and run the testbench to verify.'}</p>`;
      // Challenge 1: the corrected specification of the report, smallest transistor area wins (checked here at tt 27 C with the core)
      const ch = [['A0 ≥ 50 dB', m.A0_dB >= 50], ['fu ≥ 20 kHz', m.fu >= 20e3], ['PM ≥ 60°', m.PM >= 60], ['Icc ≤ 30 nA', m.Icc <= 30e-9],
                  ['offset σ ≤ 4 mV (estimate)', m.offset_sigma <= 4e-3], ['all devices saturated', r.checks.saturation]];
      const won = ch.every(x => x[1]);
      host.querySelector('#challenge').innerHTML = `<h3>Challenge 1 · smallest 30 nA OTA <span class="tag">${won ? 'all constraints met' : 'not yet'}</span></h3>
        <p class="hint">Meet every constraint below with the smallest ΣW·L. The tables check it here at tt 27 °C; the result counts only after the
        ngspice testbench passes in all 15 corners (netlist in the Agent view). Reference: the verified maximum-gain variant, 120 µm².</p>
        <div class="row" style="gap:6px 14px">${ch.map(([k, ok]) => `<span class="${ok ? 'pass' : 'fail'}">${ok ? '✓' : '✗'} ${k}</span>`).join('')}</div>
        <div class="row" style="margin-top:8px"><b class="num">ΣW·L ${m.area_WL.toFixed(1)} µm²</b>${won ? '<button class="btn" id="card">Download result card</button>' : ''}</div>`;
      if (won) host.querySelector('#card').onclick = () => resultCard(r);
      host.querySelector('#devtab').innerHTML = `<h3>Devices <span class="tag lut">${sizeBy === 'geometry' ? 'geometry → gm/ID' : 'gm/ID requested → achieved'}</span></h3><table class="t">
        <tr><th></th><th>W/L (µm)</th><th>ID</th><th>gm/ID</th><th>gm</th><th>rout</th><th>VDS − Vdsat</th></tr>
        ${Object.entries(r.devices).map(([k, d]) => `<tr><td>${k}</td><td>${d.m}×${d.Wu}/${d.L}</td><td>${fmt(d.id, 'A')}</td>
        <td>${sizeBy === 'gmid' && r.gmidRequested[k] ? `${r.gmidRequested[k]} → ` : ''}${d.gm_id.toFixed(1)} (${inversion(d.gm_id)})</td><td>${fmt(d.gm, 'S')}</td><td>${fmt(1 / d.gds, 'Ω')}</td>
        <td class="${d.margin > 0.05 ? '' : 'warn'}">${(d.margin * 1e3).toFixed(0)} mV</td></tr>`).join('')}</table>`;
      const series = [{ x: r.bode.f, y: r.bode.mag_dB, color: css('--sig-out'), name: 'LUT' }], ph = [{ x: r.bode.f, y: r.bode.phase, color: css('--sig-out'), name: 'LUT' }];
      if (ver) { series.push({ x: ver.spice.f, y: ver.spice.mag_dB, color: css('--m34'), name: 'ngspice', dash: '5 4' }); ph.push({ x: ver.spice.f, y: ver.spice.phase, color: css('--m34'), name: 'ngspice', dash: '5 4' }); }
      pb.set(series, { hlines: [{ y: 0, color: 'var(--muted)' }, { y: s.A0_dB, label: 'A0 spec', color: 'var(--muted)' }], vlines: [{ x: s.fu, label: 'fu spec', color: 'var(--muted)' }], marks: [{ x: m.fu, y: 0, color: css('--sig-out'), label: fmt(m.fu, 'Hz') }] });
      pp.set(ph, { hlines: [{ y: -180 + s.PM, label: `PM ${s.PM}°`, color: 'var(--muted)' }] });
      host.querySelector('#bodehint').textContent = `Loop opened at in− with in− held at its DC value (the SPICE testbench does the same with a 1e13 H inductor).${ver ? ' Dashed: ngspice.' : ''}`;
      const fol = await ota.build(ctx.lut, spec, r.design, r.m, { follower: true });
      const T = 8 / m.fu, dt = T / 400, step = (t) => spec.VCM + (t > T * 0.05 ? 0.05 : -0.05);
      fol.fixed.inp = spec.VCM - 0.05; const op0 = fol.dc(r.op.V);
      const tr = fol.tran(op0, { inp: step }, { tstop: T, dt, record: ['out'] });
      const st = [{ x: tr.t, y: tr.t.map(step), color: css('--sig-in'), name: 'in+', dash: '4 3', width: 1.4 }, { x: tr.t, y: tr.V.out, color: css('--sig-out'), name: 'out (LUT)' }];
      if (ver?.spice.tran) {
        const t0 = 20e-6 - T * 0.05, k = ver.spice.tran.t.map((t, i) => [t - t0, ver.spice.tran.vout[i]]).filter(([t]) => t >= 0 && t <= T);
        st.push({ x: k.map(a => a[0]), y: k.map(a => a[1]), color: css('--m34'), name: 'out (ngspice)', dash: '5 4' });
      }
      pt.set(st);
      host.querySelector('#trhint').textContent = `Slew limit Itail/CL = ${fmt(spec.Itail / spec.CL, 'V/s')}. The large-signal step slews first, then settles with the loop bandwidth.${ver ? ' Dashed: ngspice transient.' : ''}`;
    } finally { busy = false; if (pending) { pending = false; update(); } }
  }

  const c = host.querySelector('#ctl');
  function controls() {
    c.innerHTML = '<h3>Design variables</h3>';
    c.append(segmented('Size by', ['geometry', 'gmid'], sizeBy, v => { sizeBy = v; controls(); update(); }));
    for (const [g, [M, title, dev]] of Object.entries(GROUPS)) {
      const h = document.createElement('div'); h.innerHTML = `<p class="hint" style="margin-top:8px"><b>${title}</b> · ${dev}</p>`;
      const Ls = [0.5, 1, 2, 4, 8, 16, 20];
      if (sizeBy === 'geometry') {
        h.append(select('L (µm)', Ls, geo[g].L, v => { geo[g].L = +v; update(); }),
                 select('unit width Wu (µm)', [0.5, 1, 2, 5], geo[g].Wu, v => { geo[g].Wu = +v; update(); }),
                 slider('units m', 1, 8, 1, geo[g].m, v => { geo[g].m = v; update(); }, v => `${v} → W = ${(v * geo[g].Wu).toFixed(1)} µm`));
      } else {
        h.append(slider('requested gm/ID', 6, 27, 0.5, req[g].gmid, v => { req[g].gmid = v; update(); }, v => `${v.toFixed(1)} S/A`),
                 select('L (µm)', Ls, req[g].L, v => { req[g].L = +v; update(); }));
      }
      c.append(h);
    }
    c.append(segmented('Tail current', ['10 nA', '15 nA', '20 nA'], `${Math.round(spec.Itail * 1e9)} nA`, v => { spec.Itail = parseFloat(v) * 1e-9; spec.Iref = spec.Itail / 2; update(); }));
    if (verified) {
      const v = document.createElement('div'); v.className = 'row'; v.style.marginTop = '10px';
      v.innerHTML = '<span class="hint">Verified in ngspice:</span>' + Object.entries(verified).map(([k, x]) => `<a href="#ota?variant=${k}">${x.label}</a>`).join(' · ');
      c.append(v);
    }
  }
  controls();
  await update();
  return {};
}

/** Shareable result card (PNG) with the real numbers of the design and its verification status. */
function resultCard(r) {
  const W = 1200, H = 627, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), m = r.metrics, d = r.devices;
  g.fillStyle = '#07090b'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#9bdfff'; g.font = '700 26px Inter, sans-serif'; g.fillText('EXECUTABLE ANALOG · Challenge 1', 60, 80);
  g.fillStyle = '#e6eaee'; g.font = '650 46px Inter, sans-serif'; g.fillText('Smallest 30 nA OTA', 60, 150);
  g.font = '600 30px JetBrains Mono, monospace';
  [['ΣW·L', `${m.area_WL.toFixed(1)} µm²`], ['A0', `${m.A0_dB.toFixed(1)} dB`], ['fu', `${(m.fu / 1e3).toFixed(1)} kHz`], ['PM', `${m.PM.toFixed(0)}°`],
   ['Icc', `${(m.Icc * 1e9).toFixed(1)} nA`], ['σ offset (est.)', `${(m.offset_sigma * 1e3).toFixed(2)} mV`]].forEach(([k, v], i) => {
    const x = 60 + (i % 3) * 370, y = 240 + Math.floor(i / 3) * 110;
    g.fillStyle = '#7d8791'; g.font = '500 20px Inter, sans-serif'; g.fillText(k, x, y);
    g.fillStyle = '#e6eaee'; g.font = '600 34px JetBrains Mono, monospace'; g.fillText(v, x, y + 44);
  });
  g.fillStyle = '#b5bec7'; g.font = '400 20px JetBrains Mono, monospace';
  g.fillText(['M1', 'M3', 'M6'].map(k => `${k} ${d[k].m}×${d[k].Wu}/${d[k].L}`).join('   '), 60, 500);
  g.fillStyle = '#d9a33a'; g.font = '500 20px Inter, sans-serif';
  g.fillText('Lookup-table prediction, tt 27 °C. Not verified until the ngspice testbench passes in all 15 corners.', 60, 560);
  g.fillStyle = '#7d8791'; g.fillText('zdeneklab.cz/executable-analog · SKY130A', 60, 595);
  const a = document.createElement('a'); a.download = 'executable-analog-challenge1.png'; a.href = c.toDataURL('image/png'); a.click();
}
