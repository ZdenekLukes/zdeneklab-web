// Small UI helpers shared by the views.
export const WI = 20, SI = 10;   // rule-of-thumb inversion bands in gm/ID (S/A)
export const inversion = (g) => (g > WI ? 'weak' : g > SI ? 'moderate' : 'strong');

export function slider(label, min, max, step, value, onInput, show = (v) => String(v)) {
  const d = document.createElement('div'); d.className = 'ctl';
  const id = `s${Math.random().toString(36).slice(2)}`;
  d.innerHTML = `<label for="${id}">${label}</label><output>${show(value)}</output><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}">`;
  const inp = d.querySelector('input'), out = d.querySelector('output');
  inp.addEventListener('input', () => { const v = Number(inp.value); out.textContent = show(v); onInput(v); });
  d.set = (v) => { inp.value = v; out.textContent = show(Number(v)); };
  return d;
}

export function segmented(label, options, value, onChange) {
  const d = document.createElement('div'); d.className = 'ctl';
  d.innerHTML = `<label>${label}</label><span class="seg">${options.map(o => `<button data-v="${o}" class="${o === value ? 'on' : ''}">${o}</button>`).join('')}</span>`;
  d.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    d.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); onChange(b.dataset.v);
  }));
  return d;
}

export function select(label, options, value, onChange) {
  const d = document.createElement('div'); d.className = 'ctl';
  d.innerHTML = `<label>${label}</label><select>${options.map(o => `<option ${Number(o) === Number(value) ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
  d.querySelector('select').addEventListener('change', e => onChange(e.target.value));
  return d;
}

export const eqBlock = (title, html) => `<details class="eq"><summary>${title}</summary>${html}</details>`;
export const panel = (title, tag, body) => `<div class="panel"><h3>${title}${tag ? ` <span class="tag ${tag[0]}">${tag[1]}</span>` : ''}</h3>${body}</div>`;
export const controls = (...els) => { const d = document.createElement('div'); d.append(...els); return d; };
export const passBadge = (ok) => `<span class="badge ${ok ? 'pass' : 'fail'}">${ok ? '✓ pass' : '✗ fail'}</span>`;
