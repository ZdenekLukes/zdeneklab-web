// gm/ID sizing helpers on one LUT chunk: from (gm/ID, L, ID) to a number of units m, and back.

/** VGS (strong-inversion side of the gm/ID peak) at which a unit of (Wu, L) has the requested gm/ID, at given VDS, VSB. */
export function vgsAtGmId(chunk, L, gmid, vds, vsb = 0) {
  const vg = chunk.ax.VGS;
  let prev = null, peak = -Infinity, peakAt = 0;
  const pts = [];
  for (const v of vg) {
    if (v < 0.05) continue;
    const u = chunk.unit(L, v, vds, vsb);
    pts.push([v, u.gm_id]);
    if (u.gm_id > peak) { peak = u.gm_id; peakAt = pts.length - 1; }
  }
  if (gmid > peak) return { ok: false, reason: `gm/ID ${gmid} above the peak ${peak.toFixed(1)} S/A at this L` };
  for (let i = Math.max(peakAt, 1); i < pts.length; i++) {
    const [v0, g0] = pts[i - 1], [v1, g1] = pts[i];
    if ((g0 - gmid) * (g1 - gmid) <= 0 && g0 !== g1) return { ok: true, vgs: v0 + (gmid - g0) / (g1 - g0) * (v1 - v0), peak };
    prev = pts[i];
  }
  return { ok: false, reason: `gm/ID ${gmid} below the table range at this L (strong inversion limit)` };
}

/** Number of parallel units for current I at the requested gm/ID (rounded; at least 1). */
export function unitsFor(chunk, L, gmid, I, vds, vsb = 0) {
  const r = vgsAtGmId(chunk, L, gmid, vds, vsb);
  if (!r.ok) return r;
  const iu = chunk.unit(L, r.vgs, vds, vsb).id;
  const exact = I / iu;
  return { ok: true, m: Math.max(1, Math.round(exact)), mExact: exact, vgs: r.vgs, iUnit: iu, peak: r.peak };
}

/** Realize a requested gm/ID with integer units: try every characterized unit width and pick the (Wu, m) whose total width
 *  m * Wu is closest (relative) to the width the tables ask for. Infeasible when even one unit of the narrowest width is
 *  too wide (the device would sit deeper in weak inversion than requested): the remedy is a longer L. */
export async function realize(lut, dev, L, gmid, I, vds, vsb = 0, { corner = 'tt', temp = 27, widths = [0.5, 1, 2, 5], tol = 0.25 } = {}) {
  let best = null;
  for (const Wu of widths) {
    const c = await lut.chunk(dev, Wu, corner, temp);
    const r = unitsFor(c, L, gmid, I, vds, vsb);
    if (!r.ok) return { ok: false, reason: r.reason };
    const m = Math.max(1, Math.round(r.mExact)), err = Math.abs(m / r.mExact - 1);
    if (!best || err < best.err - 1e-9 || (Math.abs(err - best.err) < 1e-9 && m * Wu < best.m * best.Wu)) best = { Wu, m, mExact: r.mExact, err, Wneeded: r.mExact * Wu };
  }
  best.ok = true;
  best.feasible = best.err <= tol;
  if (!best.feasible) best.reason = best.Wneeded < widths[0]
    ? `needs W = ${best.Wneeded.toFixed(3)} um, below the smallest unit (${widths[0]} um): use a longer L or a higher gm/ID`
    : `closest realizable width is ${(best.err * 100).toFixed(0)} % off the requested one`;
  return best;
}
