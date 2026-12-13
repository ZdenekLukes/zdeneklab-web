// Lookup tables: loading and interpolation. One implementation for the browser, the Node CLI and the validation.
//
// A chunk holds one (corner, temperature, device, unit width Wu). Axes: L (discrete), VSB, VDS, VGS, all magnitudes.
// Interpolation is trilinear in (VSB, VDS, VGS) on: log10 ID, gm/ID, log10 gds/ID, gmbs/ID (so ID, gm, gds stay mutually
// consistent and positive), on log10 of the drain- and source-side leakage to the bulk, and on the capacitance matrix
// (coarser grid). L is never interpolated: SKY130 models are
// binned in L, so L is a design choice from the grid. Outside the characterized box the call fails; nothing extrapolates.

export class OutOfRange extends Error {
  constructor(what, value, lo, hi) {
    super(`${what} = ${value} outside the characterized range [${lo}, ${hi}]`);
    this.what = what; this.value = value; this.lo = lo; this.hi = hi;
  }
}

function bracket(axis, x, name) {
  const n = axis.length;
  if (!(x >= axis[0] - 1e-12 && x <= axis[n - 1] + 1e-12)) throw new OutOfRange(name, x, axis[0], axis[n - 1]);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (axis[mid] <= x) lo = mid; else hi = mid; }
  const t = axis[hi] === axis[lo] ? 0 : Math.min(1, Math.max(0, (x - axis[lo]) / (axis[hi] - axis[lo])));
  return [lo, hi, t];
}

export class Chunk {
  constructor(header, buffer) {
    this.h = header;
    this.ax = header.axes; this.cax = header.cap_axes;
    const n = this.ax.L.length * this.ax.VSB.length * this.ax.VDS.length * this.ax.VGS.length;
    const nc = this.cax.L.length * this.cax.VSB.length * this.cax.VDS.length * this.cax.VGS.length;
    const f = new Float32Array(buffer);
    if (f.length !== n * header.params.length + nc * header.cap_params.length) throw new Error('LUT chunk size does not match its header');
    this.p = {}; let off = 0;
    for (const k of header.params) { this.p[k] = f.subarray(off, off + n); off += n; }
    for (const k of header.cap_params) { this.p[k] = f.subarray(off, off + nc); off += nc; }
    this.Lindex = new Map(this.ax.L.map((l, i) => [l, i]));
  }

  get Wu() { return this.h.Wu; }
  get dev() { return this.h.dev; }

  _tri(keys, axes, iL, vsb, vds, vgs) {
    const [a0, a1, ta] = bracket(axes.VSB, vsb, 'VSB');
    const [b0, b1, tb] = bracket(axes.VDS, vds, 'VDS');
    const [c0, c1, tc] = bracket(axes.VGS, vgs, 'VGS');
    const nB = axes.VDS.length, nC = axes.VGS.length, nA = axes.VSB.length;
    const idx = (a, b, c) => ((iL * nA + a) * nB + b) * nC + c;
    const w = [[a0, 1 - ta], [a1, ta]], u = [[b0, 1 - tb], [b1, tb]], v = [[c0, 1 - tc], [c1, tc]];
    const out = {};
    for (const k of keys) {
      const arr = this.p[k]; let s = 0;
      for (const [a, wa] of w) if (wa) for (const [b, wb] of u) if (wb) for (const [c, wc] of v) if (wc) s += wa * wb * wc * arr[idx(a, b, c)];
      out[k] = s;
    }
    return out;
  }

  /** Per-unit values at |VGS|, |VDS|, |VSB| for channel length L (must be on the grid). Currents in A, conductances in S,
   *  capacitances in F for ONE unit of width Wu. */
  unit(L, vgs, vds, vsb) {
    const iL = this.Lindex.get(L);
    if (iL === undefined) throw new OutOfRange('L', L, this.ax.L[0], this.ax.L[this.ax.L.length - 1] + ' (grid values only)');
    const keys = ['lid', 'gm_id', 'lgds_id', 'gmbs_id', 'vth', 'vdsat', ...(this.p.lld ? ['lld', 'lls'] : [])];
    const r = this._tri(keys, this.ax, iL, vsb, vds, vgs);
    const id = 10 ** r.lid;
    r.gds_id = 10 ** r.lgds_id;
    // junction leakage (+ GIDL, impact ionization) from drain and from source to the bulk
    const ld = this.p.lld ? 10 ** r.lld : 0, ls = this.p.lls ? 10 ** r.lls : 0;
    // below the lowest capacitance VDS point (0.02 V) the capacitances of that point are used (documented limit)
    const c = this._tri(this.h.cap_params, this.cax, iL, Math.min(vsb, this.cax.VSB.at(-1)), Math.min(Math.max(vds, this.cax.VDS[0]), this.cax.VDS.at(-1)), vgs);
    const caps = {};
    for (const k of this.h.cap_params) caps[k] = c[k] * this.h.Wu * 1e-15;   // fF/um -> F per unit
    return { id, ld, ls, it: id + ld, gm: r.gm_id * id, gds: r.gds_id * id, gmbs: r.gmbs_id * id, gm_id: r.gm_id, gds_id: r.gds_id,
             vth: r.vth, vdsat: r.vdsat, caps };
  }
}

/** Loads chunks on demand. `fetchBinary(path)` / `fetchJson(path)` are injected (browser fetch or Node fs). */
export class LUT {
  constructor({ base, fetchBinary, fetchJson }) {
    this.base = base; this.fb = fetchBinary; this.fj = fetchJson; this.cache = new Map();
  }
  static key(corner, temp, dev, Wu) { return `${corner}_${temp}/${dev}_W${Wu}`; }
  async chunk(dev, Wu, corner = 'tt', temp = 27) {
    const k = LUT.key(corner, temp, dev, Wu);
    if (!this.cache.has(k)) this.cache.set(k, (async () => {
      const [h, b] = await Promise.all([this.fj(`${this.base}/${k}.json`), this.fb(`${this.base}/${k}.bin`)]);
      return new Chunk(h, b);
    })());
    return this.cache.get(k);
  }
}

/** Node helper: a LUT backed by the local lut/ folder. */
export async function nodeLUT(base) {
  const fs = await import('node:fs/promises');
  return new LUT({
    base,
    fetchBinary: async (p) => { const b = await fs.readFile(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); },
    fetchJson: async (p) => JSON.parse(await fs.readFile(p, 'utf8')),
  });
}
