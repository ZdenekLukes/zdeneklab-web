// Agent interface: the same core as the app, driven by JSON. What a person sets with sliders, a program sets with a spec
// and a design; the answer is the same object the app renders, including the checks and the assumptions.
import * as ota from '../../core/blocks/ota5t.js';

export async function mount(host, ctx) {
  const input = { spec: { ...ota.DEFAULT_SPEC }, design: structuredClone(ota.DEFAULT_DESIGN) };
  host.innerHTML = `
    <div class="view-head"><h1>Agent interface</h1>
      <p>An agent gets no shortcut and no other physics: it calls the same core with a specification and a design and receives the solved
      operating point, the metrics, the pass/fail checks and the assumptions. Every claim it makes can be re-run here and in ngspice.
      The intended loop: the agent proposes, the tables predict, SPICE decides.</p></div>
    <div class="grid g2">
      <div class="panel"><h3>Input (JSON)</h3><textarea id="in" spellcheck="false" style="width:100%;height:330px;background:var(--bg);color:var(--fg);border:1px solid var(--line2);border-radius:6px;font:12.5px var(--mono);padding:8px"></textarea>
        <div class="row" style="margin-top:8px"><button id="run" class="btn">Evaluate</button><button id="net" class="btn">ngspice netlist</button><span class="hint" id="ms"></span></div></div>
      <div class="panel"><h3>Output (JSON) <span class="tag lut">core</span></h3><pre id="out" style="height:372px;overflow:auto;margin:0;font:12px var(--mono);color:var(--fg2)"></pre></div>
    </div>
    <div class="panel" style="margin-top:14px"><h3>Command line (Node 20+), same core</h3>
      <pre style="font:12.5px var(--mono);color:var(--fg2);overflow-x:auto;margin:0">node core/cli.mjs schema
node core/cli.mjs point    --dev nfet --Wu 1 --L 2 --vgs 0.45 --vds 0.9 --vsb 0.3
node core/cli.mjs evaluate --spec spec.json --design design.json [--corner ss --temp 125]
node core/cli.mjs netlist  --spec spec.json --design design.json --lib '.lib …/sky130.lib.spice tt'
python testbenches/ota5t_tb.py design.json results/my_design      # the ngspice verdict</pre>
      <p class="hint">Rules for a fair human-versus-agent comparison (future experiment): same specification, same tables, same verification
      testbench, a fixed budget of core evaluations and of SPICE runs, and the result counted only when the ngspice testbench passes.</p></div>`;
  const ta = host.querySelector('#in'), out = host.querySelector('#out');
  ta.value = JSON.stringify(input, null, 1);
  host.querySelector('#run').onclick = async () => {
    try {
      const x = JSON.parse(ta.value), t = performance.now();
      const r = await ota.evaluate(ctx.lut, { ...ota.DEFAULT_SPEC, ...x.spec }, x.design);
      delete r.bode; out.textContent = JSON.stringify(r, (k, v) => (typeof v === 'number' ? +v.toPrecision(5) : v), 1);
      host.querySelector('#ms').textContent = `${(performance.now() - t).toFixed(0)} ms`;
    } catch (e) { out.textContent = String(e.message ?? e); }
  };
  host.querySelector('#net').onclick = async () => {
    try {
      const x = JSON.parse(ta.value), spec = { ...ota.DEFAULT_SPEC, ...x.spec };
      const sz = await ota.size(ctx.lut, spec, x.design);
      const d = Object.fromEntries(['in', 'load', 'tail'].map(k => [k, { ...x.design[k], Wu: sz.Wu[k] }]));
      out.textContent = ota.spiceNetlist(spec, d, sz.m, { lib: '.lib <pdk>/libs.tech/ngspice/sky130.lib.spice tt' }) + '* testbench: testbenches/ota5t_tb.py';
    } catch (e) { out.textContent = String(e.message ?? e); }
  };
  host.querySelector('#run').click();
  return {};
}
