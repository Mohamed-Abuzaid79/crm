// ui.js — shared interface helpers: formatting, tables, dialogs, forms, toasts.
import { t, locale, dir } from './i18n.js?v=18';

const EYE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 12S5 5.5 12 5.5 22.5 12 22.5 12 19 18.5 12 18.5 1.5 12 1.5 12Z"/><circle cx="12" cy="12" r="3.2"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 6.1A9.7 9.7 0 0 1 12 6c7 0 10.5 6 10.5 6a17 17 0 0 1-3.3 4"/><path d="M6.3 7.8A16.6 16.6 0 0 0 1.5 12S5 18 12 18c1.4 0 2.7-.2 3.8-.6"/></svg>';
document.addEventListener('click', (ev) => {
  const b = ev.target && ev.target.closest ? ev.target.closest('.pw-eye') : null;
  if (!b) return;
  ev.preventDefault();
  const box = b.parentElement; const inp = box && box.querySelector('input');
  if (!inp) return;
  const show = inp.type === 'password';
  inp.type = show ? 'text' : 'password';
  b.innerHTML = show ? EYE_OFF : EYE;
  b.classList.toggle('on', show);
  b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
});

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const fmtDate = (d) => {
  if (!d) return '—';
  const dt = typeof d === 'string' ? new Date(d.length <= 10 ? d + 'T00:00:00' : d) : d;
  if (isNaN(dt)) return '—';
  return dt.toLocaleDateString(locale(), { day: '2-digit', month: 'short', year: 'numeric' });
};
export const fmtDateTime = (d) => {
  if (!d) return '—';
  const dt = new Date(d);
  if (isNaN(dt)) return '—';
  return dt.toLocaleString(locale(), { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
const NUM_LOCALE = 'en-US';
export const fmtNum = (n, digits = 0) => (n === null || n === undefined || n === '' ? '—' : Number(n).toLocaleString(NUM_LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits }));
export const fmtMoney = (v, ccy) => {
  if (v === null || v === undefined || v === '') return '—';
  const n = Number(v);
  const sym = { USD: '$', EUR: '€', EGP: 'E£' }[ccy] || '';
  return `${sym}${n.toLocaleString(NUM_LOCALE, { maximumFractionDigits: 0 })}`;
};
export const today = () => new Date().toISOString().slice(0, 10);
export const monthStart = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10); };
export const addDays = (dateStr, n) => { const d = new Date(dateStr + 'T00:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

export function toast(message, type = 'ok', ms = 3800) {
  let box = document.querySelector('.toast-stack');
  if (!box) { box = document.createElement('div'); box.className = 'toast-stack'; document.body.appendChild(box); }
  const node = document.createElement('div');
  node.className = `toast toast-${type}`;
  node.innerHTML = `<span class="toast-dot"></span><span>${esc(message)}</span>`;
  box.appendChild(node);
  setTimeout(() => { node.classList.add('out'); setTimeout(() => node.remove(), 300); }, ms);
}

export function modal({ title, body, actions = [], size = 'md', onClose }) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `
    <div class="modal modal-${size}" role="dialog" aria-modal="true">
      <header class="modal-head">
        <h2>${esc(title)}</h2>
        <button class="icon-btn" data-close aria-label="${esc(t('close'))}">✕</button>
      </header>
      <div class="modal-body">${body}</div>
      <footer class="modal-foot"></footer>
    </div>`;
  const foot = wrap.querySelector('.modal-foot');
  const close = () => { wrap.classList.add('out'); setTimeout(() => wrap.remove(), 180); onClose && onClose(); };
  actions.forEach((a) => {
    const b = document.createElement('button');
    b.className = `btn ${a.kind || 'ghost'}`;
    b.textContent = a.label;
    b.onclick = () => a.onClick ? a.onClick({ close, root: wrap }) : close();
    foot.appendChild(b);
  });
  if (!actions.length) foot.remove();
  wrap.querySelector('[data-close]').onclick = close;
  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  document.body.appendChild(wrap);
  return { close, root: wrap };
}

export function confirmDialog(message, title) {
  return new Promise((resolve) => {
    const m = modal({
      title: title || t('confirm_delete'), body: `<p class="muted">${esc(message)}</p>`, size: 'sm',
      actions: [
        { label: t('cancel'), kind: 'ghost', onClick: ({ close }) => { close(); resolve(false); } },
        { label: t('save'), kind: 'primary', onClick: ({ close }) => { close(); resolve(true); } },
      ],
      onClose: () => resolve(false),
    });
    return m;
  });
}

export function badge(text, tone = 'neutral') {
  return `<span class="badge badge-${tone}">${esc(text)}</span>`;
}
export function stageTone(stage) {
  const s = (stage || '').toLowerCase();
  if (s.includes('won')) return 'green';
  if (s.includes('lost')) return 'red';
  if (s.includes('hold')) return 'amber';
  if (s.includes('negotiation')) return 'gold';
  if (s.includes('offer') || s.includes('technical') || s.includes('evaluation')) return 'blue';
  return 'neutral';
}
export function priorityTone(p) {
  return { Critical: 'red', High: 'amber', Medium: 'blue', Low: 'neutral' }[p] || 'neutral';
}
export function healthTone(h) {
  return { Healthy: 'green', 'Needs Attention': 'amber', 'At Risk': 'red', Overdue: 'red', Won: 'green', Lost: 'neutral', Archived: 'neutral' }[h] || 'neutral';
}

export function table({ columns, rows, empty, onRow, rowClass }) {
  if (!rows || !rows.length) return emptyState(empty || t('no_results'));
  const head = columns.map((c) => `<th class="${c.align || ''}${c.hideSm ? ' hide-sm' : ''}">${esc(c.label)}</th>`).join('');
  const body = rows.map((r, i) => {
    const tds = columns.map((c) => `<td class="${c.align || ''}${c.hideSm ? ' hide-sm' : ''}">${c.render ? c.render(r, i) : esc(r[c.key] ?? '—')}</td>`).join('');
    return `<tr data-i="${i}" class="${rowClass ? rowClass(r) : ''}">${tds}</tr>`;
  }).join('');
  return `<div class="table-wrap"><table class="data"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

export function bindTable(root, onRow) {
  if (!onRow) return;
  root.querySelectorAll('table.data tbody tr').forEach((tr) => {
    tr.addEventListener('click', (e) => {
      if (e.target.closest('a,button,input,select')) return;
      onRow(Number(tr.dataset.i));
    });
  });
}

export function pager({ page, pageSize, count, id = 'pager' }) {
  const pages = Math.max(1, Math.ceil((count || 0) / pageSize));
  const from = count ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(count || 0, page * pageSize);
  return `<div class="pager" id="${id}">
    <span class="muted">${esc(t('showing'))} ${from}–${to} ${esc(t('of'))} ${count || 0}</span>
    <div class="pager-btns">
      <button class="btn sm ghost" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>${esc(t('prev'))}</button>
      <span class="page-num">${page} / ${pages}</span>
      <button class="btn sm ghost" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>${esc(t('next'))}</button>
    </div>
  </div>`;
}

export function emptyState(text, icon = '▤') {
  return `<div class="empty"><div class="empty-icon">${icon}</div><p>${esc(text)}</p></div>`;
}

export function kpi(label, value, sub, tone = '') {
  return `<div class="kpi ${tone}"><div class="kpi-label">${esc(label)}</div><div class="kpi-value">${value}</div>${sub ? `<div class="kpi-sub">${sub}</div>` : ''}</div>`;
}

export function card(title, bodyHtml, actionsHtml = '', cls = '') {
  return `<section class="card ${cls}"><header class="card-head"><h3>${esc(title)}</h3>${actionsHtml ? `<div class="card-actions">${actionsHtml}</div>` : ''}</header><div class="card-body">${bodyHtml}</div></section>`;
}

export function field({ name, label, type = 'text', value = '', options = [], required = false, placeholder = '', rows = 3, hint = '', step, min, max, disabled }) {
  const id = `f_${name}`;
  const lab = `<label for="${id}">${esc(label)}${required ? ' <span class="req">*</span>' : ''}</label>`;
  let input;
  if (type === 'textarea') input = `<textarea id="${id}" name="${name}" rows="${rows}" placeholder="${esc(placeholder)}" ${disabled ? 'disabled' : ''}>${esc(value ?? '')}</textarea>`;
  else if (type === 'select') {
    const opts = options.map((o) => {
      const v = typeof o === 'string' ? o : o.value;
      const l = typeof o === 'string' ? o : o.label;
      return `<option value="${esc(v)}" ${String(v) === String(value ?? '') ? 'selected' : ''}>${esc(l)}</option>`;
    }).join('');
    input = `<select id="${id}" name="${name}" ${disabled ? 'disabled' : ''}>${opts}</select>`;
  } else if (type === 'checkbox') {
    input = `<label class="switch"><input id="${id}" name="${name}" type="checkbox" ${value ? 'checked' : ''}><span></span></label>`;
  } else if (type === 'password') input = `<div class="pw"><input id="${id}" name="${name}" type="password" value="${esc(value ?? '')}" placeholder="${esc(placeholder)}" autocomplete="new-password" ${disabled ? 'disabled' : ''}><button type="button" class="pw-eye" tabindex="-1" aria-label="Show password" title="Show password">${EYE}</button></div>`;
  else input = `<input id="${id}" name="${name}" type="${type}" value="${esc(value ?? '')}" placeholder="${esc(placeholder)}" ${step ? `step="${step}"` : ''} ${min !== undefined ? `min="${min}"` : ''} ${max !== undefined ? `max="${max}"` : ''} ${disabled ? 'disabled' : ''}>`;
  return `<div class="field ${type === 'textarea' ? 'wide' : ''}">${lab}${input}${hint ? `<small class="hint">${esc(hint)}</small>` : ''}</div>`;
}

export function formDialog({ title, fields, values = {}, onSubmit, submitLabel, size = 'md', extraHtml = '' }) {
  const body = `<form class="form-grid" id="dlgForm">${fields.map((f) => field({ ...f, value: values[f.name] ?? f.value ?? '' })).join('')}${extraHtml}</form>`;
  const m = modal({
    title, body, size,
    actions: [
      { label: t('cancel'), kind: 'ghost' },
      {
        label: submitLabel || t('save'), kind: 'primary', onClick: async ({ close, root }) => {
          const form = root.querySelector('#dlgForm');
          const data = {};
          let bad = null;
          fields.forEach((f) => {
            const el = form.querySelector(`[name="${f.name}"]`);
            let v = f.type === 'checkbox' ? el.checked : el.value;
            if (f.type === 'number') v = v === '' ? null : Number(v);
            if (f.required && (v === '' || v === null)) { bad = bad || f; el.classList.add('invalid'); }
            data[f.name] = v;
          });
          if (bad) { toast(t('required') + ': ' + bad.label, 'err'); return; }
          const btn = root.querySelector('.modal-foot .btn.primary');
          btn.disabled = true; btn.textContent = t('loading');
          try { await onSubmit(data, { close, root }); close(); }
          catch (e) { toast(e.message || t('something_wrong'), 'err'); btn.disabled = false; btn.textContent = submitLabel || t('save'); }
        },
      },
    ],
  });
  return m;
}

export function tabs(items, active, name = 'tabs') {
  return `<div class="tabs" data-tabs="${name}">${items.map((it) => `<button class="tab ${it.key === active ? 'active' : ''}" data-tab="${esc(it.key)}">${esc(it.label)}${it.count !== undefined ? ` <span class="tab-count">${it.count}</span>` : ''}</button>`).join('')}</div>`;
}

function docShell(html, title) {
  return `<!doctype html><html dir="${dir()}"><head><meta charset="utf-8"><title>${esc(title)}</title>
  <style>
    @page { size: A4; margin: 16mm 14mm; }
    *{box-sizing:border-box}
    body{font:12px/1.5 "Inter","Cairo",Arial,sans-serif;color:#10202f;margin:0}
    .doc-head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #00142D;padding-bottom:10px;margin-bottom:14px}
    .doc-brand{font:600 17px "Montserrat",sans-serif;color:#00142D;letter-spacing:.02em}
    .doc-brand span{color:#C99F4C}
    .doc-meta{text-align:${dir() === 'rtl' ? 'left' : 'right'};font-size:10.5px;color:#5a6a7a;line-height:1.45}
    h1{font:600 15px "Montserrat",sans-serif;margin:14px 0 8px;color:#00142D}
    h2{font:600 12.5px "Montserrat",sans-serif;margin:14px 0 6px;color:#00142D;border-bottom:1px solid #e4e8ee;padding-bottom:3px}
    table{width:100%;border-collapse:collapse;margin:6px 0 10px}
    th,td{border:1px solid #dfe4ea;padding:5px 7px;text-align:${dir() === 'rtl' ? 'right' : 'left'};vertical-align:top}
    th{background:#f4f6f9;font-weight:600;font-size:11px}
    .kv{display:grid;grid-template-columns:1fr 1fr;gap:2px 18px}
    .kv div{padding:2px 0;border-bottom:1px dotted #e6eaef}
    .kv b{color:#44546a;font-weight:600}
    .doc-foot{margin-top:18px;border-top:1px solid #dfe4ea;padding-top:6px;font-size:9.5px;color:#7a8899;display:flex;justify-content:space-between}
    .muted{color:#66788a}
    ul{margin:4px 0 8px;padding-${dir() === 'rtl' ? 'right' : 'left'}:18px}
  </style></head><body>${html}</body></html>`;
}

export function printHtml(html, title = 'Document') {
  const markup = docShell(html, title);
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write(markup);
  doc.close();
  setTimeout(() => {
    try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (e) { /* the browser refused; the report can be opened instead */ }
    setTimeout(() => frame.remove(), 60000);
  }, 350);
}

// Open the same document in a new tab, where it can be read, printed or saved as PDF
// even when the browser blocks the print dialog on a hidden frame.
export function openHtml(html, title = 'Document') {
  const markup = docShell(html, title);
  const blob = new Blob([markup], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const w = window.open(url, '_blank');
  if (!w) { printHtml(html, title); return false; }
  setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 120000);
  return true;
}

export function attachFiles({ entityType, entityId, onDone, accept = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.jpg,.jpeg,.png,.webp,.mp4,.txt' }) {
  const input = document.createElement('input');
  input.type = 'file'; input.multiple = true; input.accept = accept;
  input.onchange = () => onDone(Array.from(input.files));
  input.click();
}

export function debounce(fn, ms = 320) {
  let h; return (...a) => { clearTimeout(h); h = setTimeout(() => fn(...a), ms); };
}

export function downloadBlob(content, filename, mime) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
