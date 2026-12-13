// Verification: (1) lookup tables vs direct ngspice at random off-grid points, (2) circuit predictions vs ngspice for the
// verified variants, nominal and over PVT, (3) mismatch Monte Carlo vs the Pelgrom estimate.
import { Plot, fmt } from '../plot.js';

const css = (v) => getComputedStyle(document.body).getPropertyValue(v).trim();
const pct = (x) => (x * 100 < 0.1 ? (x * 100).toFixed(3) : (x * 100).toFixed(2)) + ' %';

export async function mount(host, ctx) {
  const val = await ctx.data('validation'), cmp = await ctx.data('comparison'), mm = await ctx.data('mismatch');
  const cur = val?.summary_tt_27, r1 = val?.summary_round1_tt_27;
  const pvt = Object.entries(val ?? {}).filter(([k]) => k.startsWith('summary_') && !['summary_tt_27', 'summary_round1_tt_27'].includes(k));
  host.innerHTML = `
    <div class="view-head"><h1>Verification</h1>
      <p>Three independent checks. The tables against direct simulation of the same models; the circuit predictions against ngspice
      on the netlist generated from the same design data; the mismatch estimate against the PDK's statistical models.
      None of this says how close the PDK models are to silicon: that needs measured data.</p></div>
    <div class="grid g2">
      <div class="panel"><h3>1 · Tables vs ngspice <span class="tag spice">random off-grid points</span></h3><div id="v1"></div></div>
      <div class="panel"><h3>Adaptive refinement <span class="tag">round 1 → round 2</span></h3><div id="v1b"></div></div>
    </div>
    <div class="panel" style="margin-top:14px"><h3>2 · Circuit: LUT core vs ngspice <span class="tag spice">same netlist data</span></h3><div id="v2"></div></div>
    <div class="grid g2" style="margin-top:14px">
      <div class="panel"><h3>3 · Offset: Pelgrom estimate vs PDK Monte Carlo</h3><div id="v3"></div><div id="v3p"></div></div>
      <div class="panel"><h3>Mismatch coefficients measured on the PDK models</h3><div id="v4"></div></div>
    </div>`;
  const keys = [['id', 'ID'], ['gm', 'gm'], ['gds', 'gds'], ['gmbs', 'gmb'], ['caps', 'capacitance matrix']];
  const tbl = (S) => `<table class="t"><tr><th>quantity</th><th>n</th><th>median</th><th>p95</th><th>max</th><th>within target</th></tr>${keys.map(([k, n]) => S?.[k] ?
    `<tr><td>${n}</td><td>${S[k].n}</td><td>${pct(S[k].median)}</td><td>${pct(S[k].p95)}</td><td>${pct(S[k].max)}</td><td class="${S[k].within_target > 0.99 ? 'pass' : 'warn'}">${(S[k].within_target * 100).toFixed(1)} % ≤ ${S[k].target * 100} %</td></tr>` : '').join('')}</table>`;
  host.querySelector('#v1').innerHTML = cur ? tbl(cur) + (cur.caps_abs_vs_cgg ? `<p class="hint">Capacitances: every matrix entry within
    ${pct(cur.caps_abs_vs_cgg.max)} of Cgg; in saturation ${(cur.caps_saturated.within_target * 100).toFixed(1)} % of points within 10 % per entry. Larger relative
    errors are confined to small entries (Cgd, Csd) at the triode–saturation transition, where the charge partition changes abruptly.</p>` : '') + `<p class="hint">tt, 27 °C, all four unit widths, nfet and pfet. ${pvt.length ? `Also checked at ${pvt.map(([k]) => k.replace('summary_', '')).join(', ')}.` : ''}</p>
    <img src="img/validation_tt_27.png" alt="validation errors" style="width:100%;margin-top:8px;border-radius:6px">` : '<p class="hint">not built</p>';
  host.querySelector('#v1b').innerHTML = r1 ? `<p class="hint">The first grid (15 VDS points, gds/ID interpolated linearly, 6 capacitance VDS points) missed the targets
    for gds and capacitances at low VDS. The grid was refined there and gds/ID moved to log interpolation; the same test was rerun on new random points.</p>
    <table class="t"><tr><th></th><th>gds p95</th><th>gds within 10 %</th><th>caps p95</th><th>caps within 10 %</th></tr>
    <tr><td>round 1</td><td>${pct(r1.gds.p95)}</td><td>${(r1.gds.within_target * 100).toFixed(1)} %</td><td>${pct(r1.caps.p95)}</td><td>${(r1.caps.within_target * 100).toFixed(1)} %</td></tr>
    ${cur ? `<tr><td>round 2</td><td>${pct(cur.gds.p95)}</td><td>${(cur.gds.within_target * 100).toFixed(1)} %</td><td>${pct(cur.caps.p95)}</td><td>${(cur.caps.within_target * 100).toFixed(1)} %</td></tr>` : ''}</table>
    ${pvt.length ? `<h3 style="margin-top:12px">PVT tables</h3><table class="t"><tr><th>corner</th><th>ID max</th><th>gm max</th><th>gds max</th><th>caps max |ΔC|/Cgg</th></tr>${pvt.map(([k, S]) =>
      `<tr><td>${k.replace('summary_', '')}</td><td>${pct(S.id.max)}</td><td>${pct(S.gm.max)}</td><td>${pct(S.gds.max)}</td><td class="warn">${S.caps_abs_vs_cgg ? pct(S.caps_abs_vs_cgg.max) : '–'}</td></tr>`).join('')}</table>
      <p class="hint">The 14 PVT tables use a coarser capacitance grid (cost of the AC runs); their capacitance entries are off by up to ~16 % of Cgg.
      At circuit level this stays invisible: the dominant pole is set by gm and the 1 pF load, and the PVT comparison below agrees within 0.8 % in fu.</p>` : ''}` : '';
  if (cmp) {
    const rows = cmp.rows;
    host.querySelector('#v2').innerHTML = `<p>Worst deviation over all ${rows.length} runs (${new Set(rows.map(r => r.variant)).size} variants × ${new Set(rows.map(r => r.corner + r.temp)).size} PVT points):
      <b class="num">ΔA0 ${cmp.worst.A0.toFixed(2)} dB · Δfu ${pct(cmp.worst.fu)} · ΔPM ${cmp.worst.PM.toFixed(2)}° · ΔIcc ${pct(cmp.worst.Icc)}</b>
      <span class="${cmp.accept ? 'pass' : 'fail'}">${cmp.accept ? '✓ within the acceptance criteria' : '✗ outside the acceptance criteria'}</span>.
      ${rows.filter(r => !r.spice_pass).length ? `<br><span class="warn">${rows.filter(r => !r.spice_pass).length} runs fail the specification in ngspice: ${[...new Set(rows.filter(r => !r.spice_pass).map(r => `${r.label} at ${r.corner} ${r.temp} °C`))].join(', ')} (supply current above 30 nA at 125 °C: the short tail mirror drifts with temperature and junction leakage adds to it).</span>` : ''}</p>
      <details class="eq"><summary>All ${rows.length} runs</summary><table class="t"><tr><th>variant</th><th>corner</th><th>A0 LUT / SPICE</th><th>fu LUT / SPICE</th><th>PM LUT / SPICE</th><th>Icc LUT / SPICE</th><th>Vout LUT / SPICE</th><th>spec (SPICE)</th></tr>
      ${rows.map(r => `<tr><td>${r.label}</td><td>${r.corner} ${r.temp} °C</td><td>${r.lut.A0.toFixed(2)} / ${r.spice.A0.toFixed(2)} dB</td>
      <td>${fmt(r.lut.fu, 'Hz')} / ${fmt(r.spice.fu, 'Hz')}</td><td>${r.lut.PM.toFixed(1)} / ${r.spice.PM.toFixed(1)}°</td><td>${fmt(r.lut.Icc, 'A')} / ${fmt(r.spice.Icc, 'A')}</td>
      <td>${r.lut.vout.toFixed(4)} / ${r.spice.vout.toFixed(4)} V</td><td class="${r.spice_pass ? 'pass' : 'fail'}">${r.spice_pass ? '✓' : '✗'}</td></tr>`).join('')}</table></details>
      <p class="hint">Acceptance set before the comparison (docs/method.md): |ΔA0| ≤ 0.5 dB, |Δfu| ≤ 3 %, |ΔPM| ≤ 2°, |ΔIcc| ≤ 2 %. Worst deviations over all rows:
      ΔA0 ${cmp.worst.A0.toFixed(2)} dB, Δfu ${pct(cmp.worst.fu)}, ΔPM ${cmp.worst.PM.toFixed(2)}°, ΔIcc ${pct(cmp.worst.Icc)}.
      <b class="${cmp.accept ? 'pass' : 'fail'}">${cmp.accept ? 'All within tolerance.' : 'Some rows outside tolerance.'}</b></p>`;
    host.querySelector('#v3').innerHTML = `<table class="t"><tr><th>variant</th><th>Pelgrom estimate</th><th>PDK Monte Carlo (n)</th></tr>${cmp.mc.map(m =>
      `<tr><td>${m.label}</td><td>${(m.pred * 1e3).toFixed(2)} mV</td><td>${m.sigma_mV.toFixed(2)} mV (${m.n})</td></tr>`).join('')}</table>`;
    const m0 = cmp.mc.find(m => m.variant === 'max_gain_20nA') ?? cmp.mc[0];
    if (m0?.offsets_mV) {
      const P = new Plot(host.querySelector('#v3p'), { title: `${m0.label}: follower offset, ${m0.n} Monte Carlo runs`, height: 220, x: { label: 'offset (mV)', unit: 'mV' }, y: { label: 'runs', min: 0 } });
      const lo = Math.min(...m0.offsets_mV), hi = Math.max(...m0.offsets_mV), nb = 24, w = (hi - lo) / nb, h = new Array(nb).fill(0);
      m0.offsets_mV.forEach(v => { h[Math.min(nb - 1, Math.floor((v - lo) / w))]++; });
      const xs = [], ys = []; h.forEach((c, i) => { xs.push(lo + i * w, lo + (i + 1) * w); ys.push(c, c); });
      P.set([{ x: xs, y: ys, color: css('--accent'), name: 'runs' }], { vlines: [{ x: -3 * m0.sigma_mV, label: '−3σ' }, { x: 3 * m0.sigma_mV, label: '+3σ' }] });
    }
  } else host.querySelector('#v2').innerHTML = '<p class="hint">comparison.json not built</p>';
  if (mm) host.querySelector('#v4').innerHTML = `<table class="t"><tr><th>device</th><th>W/L (µm)</th><th>σ(ΔVGS) pair</th><th>σ one device</th></tr>${['nfet', 'pfet'].flatMap(d =>
    mm[d].points.map(p => `<tr><td>${d}</td><td>${p.W}/${p.L}</td><td>${p.sigma_dvgs_pair_mV.toFixed(2)} mV</td><td>${p.sigma_device_mV.toFixed(2)} mV</td></tr>`)).join('')}</table>
    <p class="hint">Pelgrom fit: AVT = ${mm.nfet.AVT_mV_um.toFixed(2)} mV·µm (nfet), ${mm.pfet.AVT_mV_um.toFixed(2)} mV·µm (pfet), diode-connected pairs at 10 nA, tt, 27 °C.
    Weak inversion includes more than threshold mismatch, so these are about twice the threshold-only coefficients of the model files.</p>`;
  return {};
}
