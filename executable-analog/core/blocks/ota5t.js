// Block: single-stage 5-transistor OTA. NMOS input pair M1/M2, PMOS mirror load M3 (diode, on the M1 side)/M4,
// NMOS tail M5 mirrored from the bias diode M6 with ratio m5 = k * m6, ideal reference current Iref into M6.
// Supply current = Iref + Itail (the reference source itself is ideal and is listed as such in every result).
import { Circuit, Mos, complex } from '../circuit.js';
import { realize } from '../gmid.js';

export const DEFAULT_SPEC = {
  VDD: 1.8, VCM: 0.9, CL: 1e-12, Itail: 20e-9, Iref: 10e-9,
  A0_dB: 30, fu: 10e3, PM: 60, Icc_max: 30e-9, temp: 27, corner: 'tt',
};

// design: gm/ID target, L and unit width per device group
export const DEFAULT_DESIGN = {
  in: { gmid: 22, L: 2, Wu: 1 }, load: { gmid: 14, L: 4, Wu: 1 }, tail: { gmid: 16, L: 4, Wu: 1 },
};

export const NODES = ['vdd', 'inp', 'inn', 'x', 'out', 's', 'nb'];

// Pelgrom coefficients (sigma of one device, V um) measured on the PDK mismatch models by characterization/mismatch.py
// (results/mismatch.json): diode-connected pairs at 10 nA, tt, 27 C
export const AVT = { nfet: 7.25e-3, pfet: 7.68e-3 };

/** input-referred offset sigma: pair mismatch plus load-mirror mismatch referred through gm3/gm1 (sqrt 2: two devices each) */
export function offsetSigma(devices) {
  const d = devices, a1 = d.M1.m * d.M1.Wu * d.M1.L, a3 = d.M3.m * d.M3.Wu * d.M3.L;
  return Math.SQRT2 * Math.hypot(AVT.nfet / Math.sqrt(a1), AVT.pfet / Math.sqrt(a3) * d.M3.gm / d.M1.gm);
}

/** Size the devices from the tables (requested gm/ID, L -> unit width Wu and integer units m), before the circuit
 *  operating point is solved. Bias estimates for the sizing are refined by the operating point afterwards. */
export async function size(lut, spec, design, corner = 'tt', temp = 27) {
  const I1 = spec.Itail / 2, ratio = Math.round(spec.Itail / spec.Iref);
  const o = { corner, temp };
  const s1 = await realize(lut, 'nfet', design.in.L, design.in.gmid, I1, 0.5, 0.35, o);
  const s3 = await realize(lut, 'pfet', design.load.L, design.load.gmid, I1, 0.9, 0, o);    // diode: VDS = VSG, about 0.9 V
  const s6 = await realize(lut, 'nfet', design.tail.L, design.tail.gmid, spec.Iref, 0.5, 0, o);
  const notes = [];
  for (const [k, r] of [['input pair', s1], ['load', s3], ['tail', s6]]) {
    if (!r.ok) notes.push(`${k}: ${r.reason}`); else if (!r.feasible) notes.push(`${k}: ${r.reason}`);
  }
  if ([s1, s3, s6].some(r => !r.ok)) return { ok: false, notes };
  if (Math.abs(spec.Itail / spec.Iref - ratio) > 1e-9) notes.push('Itail / Iref is not an integer: tail mirror ratio rounded');
  return {
    ok: true, notes, feasible: [s1, s3, s6].every(r => r.feasible),
    Wu: { in: s1.Wu, load: s3.Wu, tail: s6.Wu },
    m: { M1: s1.m, M3: s3.m, M6: s6.m, M5: s6.m * ratio },
    mExact: { M1: s1.mExact, M3: s3.mExact, M6: s6.mExact },
  };
}

/** Build the circuit in unity-gain configuration (in- tied to out) for a sized design. */
export async function build(lut, spec, design, m, { corner = 'tt', temp = 27, follower = true } = {}) {
  const ch = async (dev, Wu) => lut.chunk(dev, Wu, corner, temp);
  const cIn = await ch('nfet', design.in.Wu), cLd = await ch('pfet', design.load.Wu), cT = await ch('nfet', design.tail.Wu);
  const c = new Circuit();
  const inn = follower ? 'out' : 'inn';
  c.setV('vdd', spec.VDD).setV('gnd', 0).setV('inp', spec.VCM);
  if (!follower) c.setV('inn', spec.VCM);
  c.addMos(new Mos('M1', cIn, { L: design.in.L, m: m.M1, d: 'x', g: 'inp', s: 's', b: 'gnd' }));
  c.addMos(new Mos('M2', cIn, { L: design.in.L, m: m.M1, d: 'out', g: inn, s: 's', b: 'gnd' }));
  c.addMos(new Mos('M3', cLd, { L: design.load.L, m: m.M3, d: 'x', g: 'x', s: 'vdd', b: 'vdd' }));
  c.addMos(new Mos('M4', cLd, { L: design.load.L, m: m.M3, d: 'out', g: 'x', s: 'vdd', b: 'vdd' }));
  c.addMos(new Mos('M5', cT, { L: design.tail.L, m: m.M5, d: 's', g: 'nb', s: 'gnd', b: 'gnd' }));
  c.addMos(new Mos('M6', cT, { L: design.tail.L, m: m.M6, d: 'nb', g: 'nb', s: 'gnd', b: 'gnd' }));
  c.addI('vdd', 'nb', spec.Iref);
  c.addC('out', 'gnd', spec.CL);
  return c;
}

/** Full evaluation: operating point (unity gain, inputs at VCM), open-loop AC (loop opened at in-, held at its DC value),
 *  metrics against the spec. */
export async function evaluate(lut, spec = DEFAULT_SPEC, design = DEFAULT_DESIGN, { corner = spec.corner ?? 'tt', temp = spec.temp ?? 27, m: mGiven } = {}) {
  const sz = mGiven ? { ok: true, m: mGiven, notes: [], feasible: true } : await size(lut, spec, design, corner, temp);
  if (!sz.ok) return { ok: false, notes: sz.notes };
  if (sz.Wu) design = { in: { ...design.in, Wu: sz.Wu.in }, load: { ...design.load, Wu: sz.Wu.load }, tail: { ...design.tail, Wu: sz.Wu.tail } };
  const fol = await build(lut, spec, design, sz.m, { corner, temp, follower: true });
  const guess = { x: spec.VDD - 0.8, out: spec.VCM, s: spec.VCM - 0.5, nb: 0.45 };
  const op = fol.dc(guess);
  if (!op.converged) return { ok: false, notes: ['operating point did not converge'], m: sz.m };
  // open loop: in- becomes a fixed node at the DC value the follower settled to (the SPICE testbench does the same with a
  // 1e13 H inductor that is a short at DC and open at AC)
  const ol = await build(lut, spec, design, sz.m, { corner, temp, follower: false });
  ol.setV('inn', op.V.out);
  const opOL = ol.dc(op.V);
  const H = ol.ac(opOL, { inp: 1 });
  const freqs = logspace(-2, 7, 361);
  const resp = freqs.map(f => H(f).out);
  const mag = resp.map(complex.abs), ph = unwrap(resp.map(complex.arg)).map(p => p * 180 / Math.PI);
  const A0 = 20 * Math.log10(mag[0]);
  let fu = NaN, PM = NaN;
  for (let i = 1; i < freqs.length; i++) if (mag[i - 1] >= 1 && mag[i] < 1) {
    const t = Math.log(mag[i - 1]) / (Math.log(mag[i - 1]) - Math.log(mag[i]));
    fu = Math.exp(Math.log(freqs[i - 1]) + t * (Math.log(freqs[i]) - Math.log(freqs[i - 1])));
    PM = 180 + (ph[i - 1] + t * (ph[i] - ph[i - 1]));
    break;
  }
  const st = op.states;
  const Icc = fol.nodeCurrent(op.V, 'vdd');   // current drawn from the supply: Iref + both branches + junction leakage
  const devices = Object.fromEntries(Object.entries(st).map(([k, s]) => [k, {
    type: fol.mos.find(x => x.name === k).type, m: fol.mos.find(x => x.name === k).m, Wu: fol.mos.find(x => x.name === k).chunk.Wu,
    L: fol.mos.find(x => x.name === k).L, id: s.id, gm: s.gm, gds: s.gds, gmbs: s.gmbs, gm_id: s.gm / s.id, vgs: s.vgs, vds: s.vds,
    vsb: s.vsb, vth: s.vth, vdsat: s.vdsat, margin: s.vds - s.vdsat, inRange: s.inRange, flags: s.flags, cgg: s.caps.cgg }]));
  const req = { M1: design.in.gmid, M2: design.in.gmid, M3: design.load.gmid, M4: design.load.gmid, M5: null, M6: design.tail.gmid };
  const checks = {
    A0: A0 >= spec.A0_dB, fu: fu >= spec.fu, PM: PM >= spec.PM, Icc: Icc <= spec.Icc_max * (1 + 1e-9),
    saturation: Object.values(devices).every(d => d.vds > d.vdsat), inRange: op.inRange, realizable: sz.feasible !== false,
  };
  return {
    ok: true, block: 'ota5t', corner, temp, spec, design, m: sz.m, mExact: sz.mExact, feasible: sz.feasible, notes: sz.notes,
    op: { V: op.V, iterations: op.iterations, inRange: op.inRange }, devices, gmidRequested: req,
    metrics: { A0_dB: A0, fu, PM, Icc, offset_sys: op.V.out - spec.VCM, offset_sigma: offsetSigma(devices), area_WL: Object.values(devices).reduce((a, d) => a + d.m * d.Wu * d.L, 0) },
    bode: { f: freqs, mag_dB: mag.map(x => 20 * Math.log10(x)), phase: ph },
    checks, pass: Object.values(checks).every(Boolean),
    assumptions: ['Iref is an ideal current source (its 10 nA are counted in Icc)', 'bulks on the rails', 'tt models unless stated',
                  'small-signal AC from the LUT conductances and capacitance matrices at the solved operating point'],
  };
}

/** ngspice netlist of the same design (instances and testbench share one source of truth: this function). */
export function spiceNetlist(spec, design, m, { corner = 'tt', temp = 27, lib, analysis = 'op' } = {}) {
  // mult scales the PDK mismatch model (sqrt(l*w*mult)); m alone would give every parallel unit the same mismatch sample
  const geo = (Wu, L, mm) => `L=${L} W=${Wu} nf=1 m=${mm} mult=${mm} ad=${(Wu * 0.29).toPrecision(6)} as=${(Wu * 0.29).toPrecision(6)} pd=${(2 * (Wu + 0.29)).toPrecision(6)} ps=${(2 * (Wu + 0.29)).toPrecision(6)}`;
  const N = 'sky130_fd_pr__nfet_01v8', P = 'sky130_fd_pr__pfet_01v8';
  return [
    `* ota5t ${corner} ${temp}C, generated by core/blocks/ota5t.js`,
    lib, '.option gmin=1e-15 abstol=1e-16 reltol=1e-6 vntol=1e-9', `.temp ${temp}`,
    `XM1 x inp s 0 ${N} ${geo(design.in.Wu, design.in.L, m.M1)}`,
    `XM2 out inn s 0 ${N} ${geo(design.in.Wu, design.in.L, m.M1)}`,
    `XM3 x x vdd vdd ${P} ${geo(design.load.Wu, design.load.L, m.M3)}`,
    `XM4 out x vdd vdd ${P} ${geo(design.load.Wu, design.load.L, m.M3)}`,
    `XM5 s nb 0 0 ${N} ${geo(design.tail.Wu, design.tail.L, m.M5)}`,
    `XM6 nb nb 0 0 ${N} ${geo(design.tail.Wu, design.tail.L, m.M6)}`,
    `Iref vdd nb ${spec.Iref}`, `Vdd vdd 0 ${spec.VDD}`, `CL out 0 ${spec.CL}`,
  ].join('\n') + '\n';
}

export function logspace(a, b, n) { return Array.from({ length: n }, (_, i) => 10 ** (a + (b - a) * i / (n - 1))); }
export function unwrap(p) {
  const out = [p[0]];
  for (let i = 1; i < p.length; i++) { let d = p[i] - p[i - 1]; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; out.push(out[i - 1] + d); }
  return out;
}
