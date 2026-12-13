// App shell: mode switch, routing between views, shared context (lookup tables, verified data). All views compute with
// the same core (core/*.js) and the same tables the SPICE-verified experiment used.
import { LUT } from '../core/lut.js';

const lut = new LUT({
  base: 'lut',
  fetchBinary: async (p) => { const r = await fetch(p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.arrayBuffer(); },
  fetchJson: async (p) => { const r = await fetch(p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); },
});
const cache = {};
const data = async (name) => (cache[name] ??= fetch(`data/${name}.json`).then(r => (r.ok ? r.json() : null)));
const ctx = { lut, data, mode: () => (document.body.classList.contains('engineer') ? 'engineer' : 'explore'), bus: new EventTarget() };

const VIEWS = { device: 'device', stack: 'stack', ota: 'ota', space: 'space', verify: 'verify', agent: 'agent' };
let current = null;

async function route() {
  const [name, query] = (location.hash.slice(1) || 'device').split('?');
  const view = VIEWS[name] ? name : 'device';
  document.querySelectorAll('#side a').forEach(a => a.classList.toggle('on', a.dataset.view === view));
  const host = document.getElementById('view');
  current?.unmount?.();
  host.innerHTML = '<p class="hint">Loading lookup tables…</p>';
  const mod = await import(`./views/${view}.js`);
  host.innerHTML = '';
  current = await mod.mount(host, ctx, new URLSearchParams(query ?? ''));
}

document.querySelectorAll('.modes button').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.modes button').forEach(x => x.classList.toggle('on', x === b));
  document.body.classList.toggle('engineer', b.dataset.mode === 'engineer');
  document.body.classList.toggle('explore', b.dataset.mode === 'explore');
  try { localStorage.setItem('ea-mode', b.dataset.mode); } catch {}
  ctx.bus.dispatchEvent(new Event('mode'));
}));
try { const m = localStorage.getItem('ea-mode'); if (m) document.querySelector(`.modes [data-mode=${m}]`)?.click(); } catch {}
addEventListener('hashchange', route);
route();
