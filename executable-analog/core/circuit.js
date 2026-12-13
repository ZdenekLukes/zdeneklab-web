// Circuit-level analysis on the lookup tables: DC operating point (Newton) and small-signal AC (complex nodal matrix).
//
// Elements: MOSFETs (m parallel units of a LUT chunk), fixed node voltages (ideal sources), current sources, resistors,
// capacitors. MOSFET bulks must sit on fixed nodes (rails) for AC: the LUT's capacitance matrix covers g, d, s with the
// bulk at AC ground. Every device reports whether its final bias lies inside the characterized box.
import { OutOfRange } from './lut.js';

const VDS_MIN = 0.01;   // lowest characterized |VDS|; below it the current is taken linear in VDS (triode, through 0)

export class Mos {
  constructor(name, chunk, { L, m = 1, d, g, s, b }) {
    Object.assign(this, { name, chunk, L, m, d, g, s, b });
    this.type = chunk.dev; this.sign = chunk.dev === 'nfet' ? 1 : -1;
  }
  get W() { return this.m * this.chunk.Wu; }

  /** Large- and small-signal state at node voltages V. Returns the current INTO the drain terminal and its derivatives
   *  with respect to the four terminal voltages, plus the bias magnitudes and per-device (all m units) parameters. */
  eval(V) {
    const sg = this.sign;
    let d = this.d, s = this.s, swap = false;
    if (sg * (V[d] - V[s]) < 0) { [d, s] = [s, d]; swap = true; }   // symmetric device: the lower terminal is the source
    const vgs = sg * (V[this.g] - V[s]), vds = sg * (V[d] - V[s]), vsb = sg * (V[s] - V[this.b]);
    const flags = [];
    const clampIn = (x, lo, hi, name) => { if (x < lo - 1e-9 || x > hi + 1e-9) flags.push(`${name}=${x.toFixed(3)}`); return Math.min(hi, Math.max(lo, x)); };
    const ax = this.chunk.ax;
    const vgsC = clampIn(vgs, ax.VGS[0], ax.VGS.at(-1), 'VGS');
    const vsbC = clampIn(vsb, ax.VSB[0], ax.VSB.at(-1), 'VSB');
    const vdsC = Math.min(Math.max(vds, VDS_MIN), ax.VDS.at(-1));
    if (vds > ax.VDS.at(-1) + 1e-9) flags.push(`VDS=${vds.toFixed(3)}`);
    const u = this.chunk.unit(this.L, vgsC, vdsC, vsbC);
    let id = u.id, gm = u.gm, gds = u.gds, gmbs = u.gmbs;
    if (vds < VDS_MIN) { const k = Math.max(vds, 0) / VDS_MIN; gds = u.id / VDS_MIN; id = u.id * k; gm *= k; gmbs *= k; }
    const M = this.m;
    id *= M; gm *= M; gds *= M; gmbs *= M;
    // current into drain d: i = sg*id;  d i/d v_g = gm, d/d v_d = gds, d/d v_s = -(gm+gds+gmbs), d/d v_b = gmbs (both polarities)
    const der = {};   // accumulate: terminals may share a node (diode connection, follower), keys must add, not overwrite
    for (const [node, g] of [[this.g, gm], [d, gds], [s, -(gm + gds + gmbs)], [this.b, gmbs]]) der[node] = (der[node] ?? 0) + g;
    // terminal currents (polarity-normalized magnitudes times sign): channel plus junction leakage to the bulk
    const ld = u.ld * M, ls = u.ls * M;
    const res = { idrain: sg * (id + ld), isource: -sg * (id - ls), ibulk: -sg * (ld + ls), ld, ls, d, s, der, swap, vgs, vds, vsb, id, gm, gds, gmbs, vth: u.vth, vdsat: u.vdsat, it: (id + ld),
                  gm_id: u.gm_id, inRange: flags.length === 0 && vds >= VDS_MIN, flags };
    res.caps = Object.fromEntries(Object.entries(u.caps).map(([k, c]) => [k, c * M]));
    return res;
  }
}

export class Circuit {
  /** current drawn from a fixed node (e.g. the supply) at node voltages V: device terminals on it plus current sources */
  nodeCurrent(V, node) {
    let I = 0;
    for (const m of this.mos) {
      const st = m.eval(V);
      if (st.d === node) I += st.idrain; if (st.s === node) I += st.isource; if (m.b === node) I += st.ibulk;
    }
    for (const e of this.isrc) { if (e.from === node) I += e.I; if (e.to === node) I -= e.I; }
    return I;
  }
  constructor() { this.fixed = {}; this.mos = []; this.isrc = []; this.res = []; this.cap = []; }
  setV(node, v) { this.fixed[node] = v; return this; }
  addMos(m) { this.mos.push(m); return m; }
  addI(from, to, I) { this.isrc.push({ from, to, I }); return this; }      // current I flows from node `from` through the source to `to`
  addR(a, b, R) { this.res.push({ a, b, R }); return this; }
  addC(a, b, C) { this.cap.push({ a, b, C }); return this; }

  nodes() {
    const all = new Set();
    for (const m of this.mos) [m.d, m.g, m.s, m.b].forEach(n => all.add(n));
    for (const e of this.isrc) [e.from, e.to].forEach(n => all.add(n));
    for (const e of [...this.res, ...this.cap]) [e.a, e.b].forEach(n => all.add(n));
    return [...all].filter(n => !(n in this.fixed));
  }

  /** KCL residual (sum of currents leaving each unknown node) and its Jacobian */
  _kcl(V, unk, idx) {
    const n = unk.length, F = new Float64Array(n), J = Array.from({ length: n }, () => new Float64Array(n));
    const add = (node, val) => { const i = idx[node]; if (i !== undefined) F[i] += val; };
    const addJ = (node, wrt, val) => { const i = idx[node], j = idx[wrt]; if (i !== undefined && j !== undefined) J[i][j] += val; };
    const states = {};
    for (const m of this.mos) {
      const st = m.eval(V); states[m.name] = st;
      add(st.d, st.idrain); add(st.s, st.isource); add(m.b, st.ibulk);   // leakage leaves through the bulk
      for (const [wrt, g] of Object.entries(st.der)) { addJ(st.d, wrt, g); addJ(st.s, wrt, -g); }
    }
    for (const e of this.isrc) { add(e.from, e.I); add(e.to, -e.I); }
    for (const e of this.res) {
      const i = (V[e.a] - V[e.b]) / e.R; add(e.a, i); add(e.b, -i);
      addJ(e.a, e.a, 1 / e.R); addJ(e.a, e.b, -1 / e.R); addJ(e.b, e.b, 1 / e.R); addJ(e.b, e.a, -1 / e.R);
    }
    return { F, J, states };
  }

  /** DC operating point. guess: initial node voltages. Returns {V, states, iterations, converged}. */
  dc(guess = {}, { maxIter = 200, tolV = 1e-9, tolI = 1e-16 } = {}) {
    const unk = this.nodes(), idx = Object.fromEntries(unk.map((n, i) => [n, i]));
    const tryFrom = (V0, scale) => {
      const fixed = Object.fromEntries(Object.entries(this.fixed).map(([k, v]) => [k, v * scale]));
      let V = { ...fixed };
      for (const n of unk) V[n] = V0[n] ?? 0.5 * Math.max(...Object.values(fixed));
      // damped Newton: the step is limited to 0.1 V and halved until the KCL residual decreases (backtracking line search);
      // subthreshold currents are exponential in the node voltages, so full Newton steps overshoot
      const norm = (F) => Math.hypot(...F);
      let cur = this._kcl(V, unk, idx);
      for (let it = 0; it < maxIter; it++) {
        const { F, J, states } = cur;
        const dv = solveReal(J, Array.from(F, x => -x));
        if (!dv) return { V, states, iterations: it, converged: false };
        const big = Math.max(...dv.map(Math.abs));
        let alpha = Math.min(1, 0.1 / Math.max(big, 1e-30)), trial, Vt;
        const n0 = norm(F);
        for (let k = 0; k < 30; k++) {
          Vt = { ...V }; for (let i = 0; i < unk.length; i++) Vt[unk[i]] += alpha * dv[i];
          trial = this._kcl(Vt, unk, idx);
          if (norm(trial.F) < n0 * (1 - 1e-4 * alpha) || alpha * big < 1e-12) break;
          alpha /= 2;
        }
        V = Vt; cur = trial;
        const scaleI = Math.max(1e-12, ...Object.values(cur.states).map(s => s.id));
        if (alpha * big < tolV && Math.max(...Array.from(cur.F, Math.abs)) < tolI + 1e-7 * scaleI)
          return { V, states: cur.states, iterations: it + 1, converged: true };
      }
      return { V, states: cur.states, iterations: maxIter, converged: false };
    };
    let r = tryFrom(guess, 1);
    if (!r.converged) {                      // supply stepping: bring the rails up gradually, reusing each solution
      let V = { ...guess };
      for (const sc of [0.2, 0.4, 0.6, 0.8, 0.9, 1.0]) { r = tryFrom(V, sc); V = r.V; }
    }
    r.inRange = Object.values(r.states).every(s => s.inRange);
    return r;
  }

  /** Small-signal AC at the operating point `op`. drive: {node: amplitude} applied to fixed nodes (all other fixed nodes
   *  are AC ground). Returns a function f -> {node: complex [re, im]} for every unknown node. */
  ac(op, drive) {
    const unk = this.nodes(), idx = Object.fromEntries(unk.map((n, i) => [n, i])), n = unk.length;
    const G = Array.from({ length: n }, () => new Float64Array(n)), C = Array.from({ length: n }, () => new Float64Array(n));
    const bG = new Float64Array(n), bC = new Float64Array(n);           // contributions of driven fixed nodes (moved to the RHS)
    const stamp = (M, b, row, col, val) => {
      const i = idx[row]; if (i === undefined) return;
      const j = idx[col];
      if (j !== undefined) M[i][j] += val; else if (drive[col]) b[i] -= val * drive[col];
    };
    for (const m of this.mos) {
      const st = op.states[m.name];
      for (const [wrt, g] of Object.entries(st.der)) { stamp(G, bG, st.d, wrt, g); stamp(G, bG, st.s, wrt, -g); }
      // capacitance matrix C_ij = dQ_i/dV_j, i,j in g,d,s; st.d / st.s already follow the orientation the LUT was read in
      const term = { g: m.g, d: st.d, s: st.s };
      for (const i of ['g', 'd', 's']) for (const j of ['g', 'd', 's']) stamp(C, bC, term[i], term[j], st.caps[`c${i}${j}`]);
    }
    for (const e of this.res) for (const [a, b, sgn] of [[e.a, e.a, 1], [e.a, e.b, -1], [e.b, e.b, 1], [e.b, e.a, -1]]) stamp(G, bG, a, b, sgn / e.R);
    for (const e of this.cap) for (const [a, b, sgn] of [[e.a, e.a, 1], [e.a, e.b, -1], [e.b, e.b, 1], [e.b, e.a, -1]]) stamp(C, bC, a, b, sgn * e.C);
    return (f) => {
      const w = 2 * Math.PI * f;
      const A = G.map((row, i) => Array.from(row, (g, j) => [g, w * C[i][j]]));
      const b = Array.from(bG, (g, i) => [g, w * bC[i]]);
      const x = solveComplex(A, b);
      return Object.fromEntries(unk.map((nd, i) => [nd, x[i]]));
    };
  }
}

/** Large-signal transient: device currents from the tables (nonlinear), capacitances linearized at the operating point
 *  `op` (device capacitance matrices + explicit capacitors), backward Euler with a Newton solve per step.
 *  inputs: {fixedNode: t => V}. Returns {t: [], V: {node: []}}. */
Circuit.prototype.tran = function (op, inputs, { tstop, dt, record } = {}) {
  const unk = this.nodes(), idx = Object.fromEntries(unk.map((n, i) => [n, i])), n = unk.length;
  const C = Array.from({ length: n }, () => new Float64Array(n)), Cf = {};          // Cf[node] = {fixedNode: C} coupling to driven nodes
  const add = (row, col, c) => {
    const i = idx[row]; if (i === undefined) return;
    const j = idx[col];
    if (j !== undefined) C[i][j] += c; else if (col in inputs) { (Cf[row] ??= {})[col] = (Cf[row]?.[col] ?? 0) + c; }
  };
  for (const m of this.mos) {
    const st = op.states[m.name], term = { g: m.g, d: st.d, s: st.s };
    for (const i of ['g', 'd', 's']) for (const j of ['g', 'd', 's']) add(term[i], term[j], st.caps[`c${i}${j}`]);
  }
  for (const e of this.cap) for (const [a, b, sg] of [[e.a, e.a, 1], [e.a, e.b, -1], [e.b, e.b, 1], [e.b, e.a, -1]]) add(a, b, sg * e.C);
  let V = { ...op.V }; const out = { t: [0], V: Object.fromEntries((record ?? unk).map(k => [k, [V[k]]])) };
  const steps = Math.round(tstop / dt);
  for (let k = 1; k <= steps; k++) {
    const t = k * dt, Vprev = { ...V };
    for (const [nd, f] of Object.entries(inputs)) V[nd] = f(t);
    for (let it = 0; it < 50; it++) {
      const { F, J } = this._kcl(V, unk, idx);
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) { F[i] += C[i][j] * (V[unk[j]] - Vprev[unk[j]]) / dt; J[i][j] += C[i][j] / dt; }
        for (const [nd, c] of Object.entries(Cf[unk[i]] ?? {})) F[i] += c * (V[nd] - Vprev[nd]) / dt;
      }
      const dv = solveReal(J, Array.from(F, x => -x)); if (!dv) break;
      let big = 0; for (let i = 0; i < n; i++) { const s_ = Math.max(-0.05, Math.min(0.05, dv[i])); V[unk[i]] += s_; big = Math.max(big, Math.abs(s_)); }
      if (big < 1e-7) break;
    }
    out.t.push(t); for (const nd of Object.keys(out.V)) out.V[nd].push(V[nd]);
  }
  return out;
};

export function solveReal(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-300) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
  return x;
}

const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cdiv = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
const cabs = (a) => Math.hypot(a[0], a[1]);

export function solveComplex(A, b) {
  const n = b.length, M = A.map((r, i) => [...r.map(z => [...z]), [...b[i]]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (cabs(M[r][c]) > cabs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = cdiv(M[r][c], M[c][c]);
      for (let k = c; k <= n; k++) { const t = cmul(f, M[c][k]); M[r][k] = [M[r][k][0] - t[0], M[r][k][1] - t[1]]; }
    }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = [...M[r][n]];
    for (let k = r + 1; k < n; k++) { const t = cmul(M[r][k], x[k]); s = [s[0] - t[0], s[1] - t[1]]; }
    x[r] = cdiv(s, M[r][r]);
  }
  return x;
}

export const complex = { mul: cmul, div: cdiv, abs: cabs, arg: (a) => Math.atan2(a[1], a[0]) };
export { OutOfRange };
