// Block: common-source amplifier with an active load. NMOS M1 (gate = input) pulls the output node down, PMOS M2
// (gate held at vbias) pushes current in from VDD. The output voltage is where the two currents are equal.
import { Circuit, Mos, complex } from '../circuit.js';

export const DEFAULT = { VDD: 1.8, vin: 0.42, vbias: 1.05, CL: 1e-12,
  M1: { Wu: 1, L: 2, m: 1 }, M2: { Wu: 1, L: 4, m: 1 }, temp: 27, corner: 'tt' };

export async function build(lut, p) {
  const c = new Circuit();
  const c1 = await lut.chunk('nfet', p.M1.Wu, p.corner, p.temp), c2 = await lut.chunk('pfet', p.M2.Wu, p.corner, p.temp);
  c.setV('vdd', p.VDD).setV('gnd', 0).setV('in', p.vin).setV('vb', p.vbias);
  c.addMos(new Mos('M1', c1, { L: p.M1.L, m: p.M1.m, d: 'out', g: 'in', s: 'gnd', b: 'gnd' }));
  c.addMos(new Mos('M2', c2, { L: p.M2.L, m: p.M2.m, d: 'out', g: 'vb', s: 'vdd', b: 'vdd' }));
  c.addC('out', 'gnd', p.CL);
  return c;
}

/** Operating point, small-signal gain and node impedance at the given input. */
export async function solve(lut, p, guess = 0.9) {
  const c = await build(lut, p);
  const op = c.dc({ out: guess });
  const s1 = op.states.M1, s2 = op.states.M2;
  const H = c.ac(op, { in: 1 });
  const gain = -s1.gm / (s1.gds + s2.gds);
  return { c, op, out: op.V.out, I: s1.id, s1, s2, gain, rout: 1 / (s1.gds + s2.gds), H, converged: op.converged, inRange: op.inRange };
}

/** Load-line data: current of M1 (at the present input) and of M2 as functions of the output voltage. */
export function loadLines(c, p, n = 120) {
  const m1 = c.mos[0], m2 = c.mos[1], vout = Array.from({ length: n }, (_, i) => 0.012 + (p.VDD - 0.024) * i / (n - 1));
  const V = { ...c.fixed };
  const i1 = vout.map(v => (V.out = v, Math.abs(m1.eval(V).idrain)));
  const i2 = vout.map(v => (V.out = v, Math.abs(m2.eval(V).idrain)));
  return { vout, i1, i2 };
}

/** DC transfer Vout(Vin) by continuation (each point starts from the previous solution). */
export async function transfer(lut, p, vins) {
  const c = await build(lut, p); let g = p.VDD / 2; const out = [];
  for (const v of vins) { c.fixed.in = v; const op = c.dc({ out: g }); g = op.V.out; out.push(op.converged ? g : NaN); }
  return out;
}

/** Input voltage that puts the output at `target` (bisection; Vout falls monotonically with Vin). */
export async function centerInput(lut, p, target = p.VDD / 2) {
  const c = await build(lut, p);
  const vout = (v) => { c.fixed.in = v; const op = c.dc({ out: target }); return op.converged ? op.V.out : NaN; };
  let lo = 0.05, hi = 1.2;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2, v = vout(mid); if (!(v < target)) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
