#!/usr/bin/env node
// Machine interface to the design core (for scripts and agents). All output is JSON on stdout.
//
//   node core/cli.mjs point    --dev nfet --Wu 1 --L 2 --vgs 0.45 --vds 0.9 [--vsb 0] [--corner tt --temp 27]
//   node core/cli.mjs evaluate [--spec spec.json] [--design design.json] [--corner tt --temp 27]
//   node core/cli.mjs netlist  [--spec ...] [--design ...] [--m '{"M1":..}'] [--corner tt --temp 27] --lib '<.include line>'
//   node core/cli.mjs schema   (inputs and outputs of the commands above)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { nodeLUT } from './lut.js';
import * as ota from './blocks/ota5t.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(3).reduce((a, x, i, arr) => (x.startsWith('--') ? [...a, [x.slice(2), arr[i + 1]]] : a), []));
const num = (k, d) => (args[k] !== undefined ? Number(args[k]) : d);
const json = (k, d) => (args[k] ? (args[k].trim().startsWith('{') ? JSON.parse(args[k]) : JSON.parse(readFileSync(args[k], 'utf8'))) : d);
const out = (o) => process.stdout.write(JSON.stringify(o, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? null : v), 1) + '\n');

const lut = await nodeLUT(args.lut ?? join(ROOT, 'lut'));
const corner = args.corner ?? 'tt', temp = num('temp', 27);

switch (process.argv[2]) {
  case 'point': {
    const c = await lut.chunk(args.dev, num('Wu', 1), corner, temp);
    const u = c.unit(num('L', 1), num('vgs'), num('vds'), num('vsb', 0));
    out({ dev: args.dev, Wu: c.Wu, L: num('L'), corner, temp, per_unit: u });
    break;
  }
  case 'evaluate': {
    const spec = { ...ota.DEFAULT_SPEC, ...json('spec', {}) }, design = { ...ota.DEFAULT_DESIGN, ...json('design', {}) };
    const r = await ota.evaluate(lut, spec, design, { corner, temp, m: json('m', undefined) });
    if (!args.bode) delete r.bode;
    out(r);
    break;
  }
  case 'netlist': {
    const spec = { ...ota.DEFAULT_SPEC, ...json('spec', {}) }, design = { ...ota.DEFAULT_DESIGN, ...json('design', {}) };
    let m = json('m', undefined);
    if (!m) { const sz = await ota.size(lut, spec, design, corner, temp); m = sz.m; Object.keys(sz.Wu).forEach(k => { design[k] = { ...design[k], Wu: sz.Wu[k] }; }); }
    process.stdout.write(ota.spiceNetlist(spec, design, m, { corner, temp, lib: args.lib ?? '' }));
    break;
  }
  case 'schema':
    out({
      point: { in: 'dev nfet|pfet, Wu um, L um (grid), vgs vds vsb magnitudes in V, corner, temp', out: 'per_unit: id, it, gm, gds, gmbs (A, S), vth, vdsat (V), caps C_ij (F)' },
      evaluate: { in: { spec: ota.DEFAULT_SPEC, design: ota.DEFAULT_DESIGN, m: 'optional fixed unit counts {M1,M3,M5,M6}' },
                  out: 'm, op.V, devices (bias, gm/ID achieved vs requested, margins), metrics (A0_dB, fu, PM, Icc, area_WL), checks, pass, assumptions' },
      netlist: 'ngspice instance lines of the same design (testbench added by testbenches/)',
      errors: 'out-of-range bias or L off the grid raise OutOfRange; nothing is extrapolated',
    });
    break;
  default:
    process.stderr.write('commands: point | evaluate | netlist | schema\n'); process.exit(2);
}
