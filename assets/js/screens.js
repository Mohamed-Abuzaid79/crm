// screens.js — list / form / detail for clients, contacts, suppliers, projects and visits.

import { store, sel, session, STAGE_NAMES, CURRENCIES, PRIORITIES, LOST_REASONS, NEXT_ACTIONS, RESPONSIBLE, projectIdIssues, followUpStatus, stageInfo } from './store.js?v=8';
import * as ui from './ui.js?v=8';
import { renderReports, dailyReportText, latestVisitDate } from './reports.js?v=8';

const esc = ui.esc;

// Read-only sessions (the public demo) get no write controls at all.
export function canWrite() {
  return !!(session.user && session.user.role !== 'readonly');
}

/* ------------------------------------------------------------------ *
 * Screen definitions
 * ------------------------------------------------------------------ */

export const CFG = {
  clients: {
    label: 'Clients', singular: 'client', icon: 'clients', entity: 'clients',
    title: 'Clients', sub: 'One record per client, with its contacts and projects',
    listTitle: 'Client list', searchPlaceholder: 'Search code, name, city, phone…',
    searchFields: ['code', 'name', 'country', 'city', 'address', 'phone', 'email', 'website'],
    filterField: 'country',
    sort: (a, b) => String(a.code || a.name).localeCompare(String(b.code || b.name)),
    headers: ['Code', 'Client', 'Country', 'Phone', 'Projects', 'Contacts'],
    columns: [
      { render: (r) => `<span class="cell-code">${esc(r.code || '—')}</span>` },
      { render: (r) => `<div class="cell-main">${esc(r.name)}</div><span class="cell-sub">${esc(r.city || '')}</span>` },
      { hideSm: true, render: (r) => esc(r.country || '—') },
      { hideSm: true, render: (r) => `<span dir="ltr">${esc(r.phone || '—')}</span>` },
      { render: (r) => `<span class="cell-num">${sel.projectsOf(r.id).length}</span>` },
      { hideSm: true, render: (r) => `<span class="cell-num">${sel.contactsOf(r.id).length}</span>` },
    ],
    fields: [
      { key: 'code', label: 'Client Code', type: 'text', dir: 'ltr', placeholder: '1C', help: 'Used in the Project ID: CODE/RESPONSIBLE/NUMBER' },
      { key: 'name', label: 'Client Name', type: 'text', required: true },
      { key: 'country', label: 'Country', type: 'text', placeholder: 'Egypt' },
      { key: 'city', label: 'City / Area', type: 'text' },
      { key: 'phone', label: 'Phone', type: 'text', dir: 'ltr' },
      { key: 'email', label: 'Email', type: 'text', dir: 'ltr' },
      { key: 'website', label: 'Website', type: 'text', dir: 'ltr' },
      { key: 'webSource', label: 'Web source', type: 'text' },
      { key: 'address', label: 'Address', type: 'text', full: true },
      { key: 'notes', label: 'Notes', type: 'textarea', full: true },
    ],
    related: (rec) => [
      {
        title: 'Contacts', empty: 'No contacts for this client',
        headers: ['Name', 'Job title', 'Mobile', 'Email'],
        rows: sel.contactsOf(rec.id).map((c) => [esc(c.name), esc(c.jobTitle || '—'), `<span dir="ltr">${esc(c.mobile || '—')}</span>`, esc(c.email || '—')]),
      },
      {
        title: 'Projects', empty: 'No projects for this client',
        headers: ['Project ID', 'Project', 'Stage', 'Value'],
        rows: sel.projectsOf(rec.id).map((p) => [`<span class="cell-code">${esc(p.code)}</span>`, esc(p.name), ui.badge(p.stage), `<span class="cell-num">${ui.fmtMoney(p.expectedValue, p.currency)}</span>`]),
      },
    ],
  },

  contacts: {
    label: 'Contacts', singular: 'contact', icon: 'contacts', entity: 'contacts',
    title: 'Contacts', sub: 'Many contacts per client',
    listTitle: 'Contact list', searchPlaceholder: 'Search name, job title, mobile…',
    searchFields: ['name', 'jobTitle', 'mobile', 'email', 'notes'],
    extraSearch: (r) => sel.clientName(r.clientId),
    filterField: 'clientId', filterLabel: (id) => sel.clientCode(id),
    sort: (a, b) => String(a.name).localeCompare(String(b.name)),
    headers: ['Contact', 'Client', 'Mobile', 'Email'],
    columns: [
      { render: (r) => `<div class="cell-main">${esc(r.name)}</div><span class="cell-sub">${esc(r.jobTitle || '')}</span>` },
      { render: (r) => `<div>${esc(sel.clientName(r.clientId))}</div><span class="cell-sub">${esc(sel.clientCode(r.clientId))}</span>` },
      { render: (r) => `<span dir="ltr">${esc(r.mobile || '—')}</span>` },
      { hideSm: true, render: (r) => `<span class="cell-trunc" dir="ltr">${esc(r.email || '—')}</span>` },
    ],
    fields: [
      { key: 'clientId', label: 'Client', type: 'ref', ref: 'clients', required: true },
      { key: 'name', label: 'Contact Name', type: 'text', required: true },
      { key: 'jobTitle', label: 'Job Title', type: 'text' },
      { key: 'mobile', label: 'Mobile', type: 'text', dir: 'ltr' },
      { key: 'email', label: 'Email', type: 'text', dir: 'ltr' },
      { key: 'notes', label: 'Notes', type: 'textarea', full: true },
    ],
  },

  suppliers: {
    label: 'Suppliers', singular: 'supplier', icon: 'suppliers', entity: 'suppliers',
    title: 'Suppliers', sub: 'Manufacturers we buy from — no supplier codes',
    listTitle: 'Supplier list', searchPlaceholder: 'Search name, country, machines…',
    searchFields: ['name', 'country', 'contactPerson', 'email', 'phone', 'machines', 'notes'],
    filterField: 'country',
    sort: (a, b) => String(a.name).localeCompare(String(b.name)),
    headers: ['Supplier', 'Country', 'Contact', 'Phone', 'Machines'],
    columns: [
      { render: (r) => `<div class="cell-main">${esc(r.name)}</div><span class="cell-sub">${esc(r.website || '')}</span>` },
      { render: (r) => esc(r.country || '—') },
      { hideSm: true, render: (r) => esc(r.contactPerson || '—') },
      { hideSm: true, render: (r) => `<span dir="ltr">${esc(r.phone || '—')}</span>` },
      { hideSm: true, render: (r) => `<span class="cell-trunc">${esc(r.machines || '—')}</span>` },
    ],
    fields: [
      { key: 'name', label: 'Supplier Name', type: 'text', required: true },
      { key: 'country', label: 'Country', type: 'text' },
      { key: 'contactPerson', label: 'Contact Person', type: 'text' },
      { key: 'phone', label: 'Phone', type: 'text', dir: 'ltr' },
      { key: 'email', label: 'Email', type: 'text', dir: 'ltr' },
      { key: 'website', label: 'Website', type: 'text', dir: 'ltr' },
      { key: 'address1', label: 'Address 1 (main)', type: 'text', full: true },
      { key: 'address2', label: 'Address 2', type: 'text' },
      { key: 'address3', label: 'Address 3', type: 'text' },
      { key: 'machines', label: 'Machines (what they make)', type: 'textarea', full: true },
      { key: 'notes', label: 'Notes', type: 'textarea', full: true },
    ],
  },

  projects: {
    label: 'Projects', singular: 'project', icon: 'projects', entity: 'projects',
    title: 'Projects', sub: 'Project ID: client code / responsible / number — projects are never merged',
    listTitle: 'Project list', searchPlaceholder: 'Search project ID, name, client, supplier…',
    searchFields: ['code', 'name', 'supplier', 'responsible', 'quotationNo', 'competitor', 'notes'],
    extraSearch: (r) => `${sel.clientName(r.clientId)} ${sel.clientCode(r.clientId)}`,
    filterField: 'stage',
    sort: (a, b) => {
      const na = Number(String(a.code || '').match(/(\d+)\s*$/)?.[1] || 0);
      const nb = Number(String(b.code || '').match(/(\d+)\s*$/)?.[1] || 0);
      return nb - na;
    },
    headers: ['Project ID', 'Project', 'Client', 'Stage', 'Priority', 'Expected value', 'Next follow-up'],
    columns: [
      {
        render: (r) => {
          const issues = projectIdIssues(r);
          const flag = issues.length ? ` <span class="flag" title="${esc(issues.join(' · '))}">${ui.icon('alert')}</span>` : '';
          return `<span class="cell-code">${esc(r.code || '—')}</span>${flag}`;
        },
      },
      { render: (r) => `<div class="cell-main">${esc(r.name)}</div><span class="cell-sub">${esc(r.supplier || '')}</span>` },
      { hideSm: true, render: (r) => `<div>${esc(sel.clientName(r.clientId))}</div><span class="cell-sub">${esc(sel.clientCode(r.clientId))}</span>` },
      { render: (r) => ui.badge(r.stage) },
      { hideSm: true, render: (r) => ui.badge(r.priority) },
      { render: (r) => `<span class="cell-num">${ui.fmtMoney(r.expectedValue, r.currency)}</span>` },
      {
        hideSm: true,
        render: (r) => {
          const s = followUpStatus(r);
          if (s.label === 'No follow-up set') return '<span style="color:#8794A3">—</span>';
          if (s.label === 'Closed') return '<span style="color:#8794A3">—</span>';
          return `<span>${ui.fmtShort(r.nextFollowUpDate)}</span> ${ui.badge(s.label, s.tone)}`;
        },
      },
    ],
    fields: [
      { key: 'code', label: 'Project ID', type: 'text', required: true, dir: 'ltr', group: 'Project', help: 'Suggested as CLIENT/RESPONSIBLE/NUMBER' },
      { key: 'name', label: 'Project Name', type: 'text', required: true, group: 'Project' },
      { key: 'clientId', label: 'Client', type: 'ref', ref: 'clients', required: true, group: 'Project' },
      { key: 'supplier', label: 'Supplier / Manufacturer', type: 'supplier', group: 'Project' },
      { key: 'responsible', label: 'Responsible', type: 'select', options: RESPONSIBLE, group: 'Project' },
      { key: 'stage', label: 'Project Stage', type: 'select', options: STAGE_NAMES, required: true, group: 'Project' },
      { key: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, group: 'Project' },
      { key: 'creationDate', label: 'Creation Date', type: 'date', group: 'Project' },
      { key: 'expectedCloseDate', label: 'Expected Closing Date', type: 'date', group: 'Project' },
      { key: 'quotationNo', label: 'Quotation No.', type: 'text', dir: 'ltr', group: 'Offer & value' },
      { key: 'quotationValidUntil', label: 'Quotation Valid Until', type: 'date', group: 'Offer & value' },
      { key: 'expectedValue', label: 'Expected Value', type: 'number', dir: 'ltr', group: 'Offer & value' },
      { key: 'currency', label: 'Currency', type: 'select', options: CURRENCIES, group: 'Offer & value' },
      { key: 'finalOrderValue', label: 'Final Order Value', type: 'number', dir: 'ltr', group: 'Offer & value' },
      { key: 'lastFollowUpDate', label: 'Last Follow-up Date', type: 'date', group: 'Follow-up' },
      { key: 'lastFollowUpDetails', label: 'Last Follow-up Details', type: 'text', group: 'Follow-up' },
      { key: 'nextFollowUpDate', label: 'Next Follow-up Date', type: 'date', group: 'Follow-up' },
      { key: 'nextAction', label: 'Next Action', type: 'select', options: NEXT_ACTIONS, group: 'Follow-up' },
      { key: 'competitor', label: 'Competitor / Alternative Supplier', type: 'text', group: 'Follow-up' },
      { key: 'competitorNotes', label: 'Competitor Notes', type: 'text', group: 'Follow-up' },
      { key: 'lostReason', label: 'Lost Reason', type: 'select', options: LOST_REASONS, group: 'Closing', help: 'Only used for Closed – Lost' },
      { key: 'notes', label: 'Notes', type: 'textarea', full: true, group: 'Closing' },
    ],
    related: (rec) => [
      {
        title: 'Visits for this client', empty: 'No visits recorded for this client',
        headers: ['Date', 'Contact', 'Purpose'],
        rows: sel.visitsOf(rec.clientId).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 6)
          .map((v) => [ui.fmtShort(v.date), esc(v.contactPerson || '—'), esc(v.purpose || '—')]),
      },
    ],
  },

  visits: {
    label: 'Visits', singular: 'visit', icon: 'visits', entity: 'visits',
    title: 'Visits', sub: 'Visit report: company and contact details, card photo, what happened',
    listTitle: 'Visit reports', searchPlaceholder: 'Search company, contact, purpose, notes…',
    searchFields: ['purpose', 'whatHappened', 'contactPerson', 'jobTitle', 'address', 'nextAction'],
    extraSearch: (r) => sel.clientName(r.clientId),
    filterField: 'clientId', filterLabel: (id) => sel.clientCode(id),
    sort: (a, b) => String(b.date).localeCompare(String(a.date)),
    headers: ['Date', 'Company', 'Contact', 'Purpose', 'Card'],
    columns: [
      { render: (r) => ui.fmtShort(r.date) },
      { render: (r) => `<div class="cell-main">${esc(sel.clientName(r.clientId))}</div><span class="cell-sub">${esc(sel.clientCode(r.clientId))}</span>` },
      { render: (r) => `<div>${esc(r.contactPerson || '—')}</div><span class="cell-sub">${esc(r.jobTitle || '')}</span>` },
      { hideSm: true, render: (r) => `<span class="cell-trunc">${esc(r.purpose || '—')}</span>` },
      { render: (r) => r.cardPhoto ? `<img class="thumb" src="${r.cardPhoto}" alt="Business card">` : `<span class="thumb-empty">${ui.icon('card')}</span>` },
    ],
  },
};

const state = {
  clients: { q: '', filter: '' }, contacts: { q: '', filter: '' }, suppliers: { q: '', filter: '' },
  projects: { q: '', filter: '' }, visits: { q: '', filter: '' }, reportDate: '',
};

/* ------------------------------------------------------------------ *
 * List rendering
 * ------------------------------------------------------------------ */

function rowsOf(key) {
  const cfg = CFG[key]; const st = state[key];
  const q = st.q.trim().toLowerCase();
  let rows = store.all(cfg.entity).slice();
  if (st.filter) rows = rows.filter((r) => String(r[cfg.filterField]) === String(st.filter));
  if (q) {
    rows = rows.filter((r) => {
      const hay = cfg.searchFields.map((f) => r[f] || '').join(' ');
      const extra = cfg.extraSearch ? cfg.extraSearch(r) : '';
      return `${hay} ${extra}`.toLowerCase().includes(q);
    });
  }
  return rows.sort(cfg.sort);
}

function filterChips(key) {
  const cfg = CFG[key]; const st = state[key];
  const all = store.all(cfg.entity);
  const counts = new Map();
  for (const r of all) { const v = r[cfg.filterField]; if (!v) continue; counts.set(v, (counts.get(v) || 0) + 1); }
  if (counts.size === 0) return '';
  const label = cfg.filterLabel || ((v) => v);
  const entries = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 9);
  const chips = [`<button class="chip${st.filter === '' ? ' is-on' : ''}" type="button" data-action="filter" data-value="">All <span class="chip-n">${all.length}</span></button>`];
  for (const [value, n] of entries) {
    chips.push(`<button class="chip${st.filter === value ? ' is-on' : ''}" type="button" data-action="filter" data-value="${esc(value)}">${esc(label(value))} <span class="chip-n">${n}</span></button>`);
  }
  return chips.join('');
}

function listHTML(key) {
  const cfg = CFG[key];
  const rows = rowsOf(key);
  if (rows.length === 0) {
    const hasAny = store.all(cfg.entity).length > 0;
    return `<div class="empty">
      <div class="empty-icon">${ui.icon('inbox')}</div>
      <div class="empty-title">${hasAny ? 'No matching records' : `No ${cfg.singular} yet`}</div>
      <div class="empty-text">${hasAny ? 'Try another search or clear the filter.' : `Use “New ${cfg.singular}” to add the first one.`}</div>
    </div>`;
  }
  const head = cfg.headers.map((h, i) => `<th${cfg.columns[i] && cfg.columns[i].hideSm ? ' class="hide-sm"' : ''}>${esc(h)}</th>`).join('');
  const body = rows.map((r) => {
    const cells = cfg.columns.map((c) => `<td${c.hideSm ? ' class="hide-sm"' : ''}>${c.render(r)}</td>`).join('');
    return `<tr data-action="row" data-id="${esc(r.id)}">${cells}</tr>`;
  }).join('');
  return `<div class="table-wrap"><table class="tbl"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function countLabel(key) {
  const rows = rowsOf(key); const total = store.all(CFG[key].entity).length;
  return rows.length === total ? `${total} records` : `${rows.length} of ${total}`;
}

export function render(key) {
  if (key === 'reports') return renderReports();
  const cfg = CFG[key]; const st = state[key];
  const label = key === 'visits' ? 'New visit report' : `New ${cfg.singular}`;
  return `
    <div class="toolbar">
      <div class="search">${ui.icon('search')}<input id="q" type="search" autocomplete="off" placeholder="${esc(cfg.searchPlaceholder)}" value="${esc(st.q)}"></div>
      ${canWrite() ? `<button class="btn btn-primary" type="button" data-action="new">${ui.icon('plus')} ${esc(label)}</button>` : ''}
      <div class="chips" id="chips">${filterChips(key)}</div>
    </div>
    <div class="card">
      <div class="card-head"><div class="card-title">${esc(cfg.listTitle)}</div><div class="card-hint" id="list-count">${esc(countLabel(key))}</div></div>
      <div id="list-region">${listHTML(key)}</div>
    </div>`;
}

export function refreshList(key) {
  if (key === 'reports') return;
  const region = document.getElementById('list-region');
  if (region) region.innerHTML = listHTML(key);
  const chips = document.getElementById('chips');
  if (chips) chips.innerHTML = filterChips(key);
  const count = document.getElementById('list-count');
  if (count) count.textContent = countLabel(key);
}

export function setQuery(key, value) { state[key].q = value; refreshList(key); }
export function setFilter(key, value) { state[key].filter = value; refreshList(key); }

/* ------------------------------------------------------------------ *
 * Detail
 * ------------------------------------------------------------------ */

function detailValue(field, rec) {
  const raw = rec[field.key];
  if (field.type === 'ref') {
    if (!raw) return '—';
    if (field.ref === 'clients') return `${sel.clientCode(raw)} — ${sel.clientName(raw)}`;
    return raw;
  }
  if (field.type === 'date') return ui.fmtDate(raw);
  if (field.type === 'number') return ui.fmtNum(raw);
  return raw ? String(raw) : '—';
}

export function openDetail(key, id) {
  if (key === 'visits') { openVisitDetail(id); return; }
  const cfg = CFG[key];
  const rec = store.get(cfg.entity, id);
  if (!rec) return;

  const items = cfg.fields.map((f) => {
    const val = detailValue(f, rec);
    const cls = f.type === 'number' ? ' num' : (f.dir === 'ltr' ? ' mono' : '');
    const isPre = f.type === 'textarea';
    return `<div class="detail-item${f.full || isPre ? ' full' : ''}">
      <div class="detail-key">${esc(f.label)}</div>
      <div class="detail-val${cls}${isPre ? ' pre' : ''}">${esc(val)}</div>
    </div>`;
  }).join('');

  let warnings = '';
  if (key === 'projects') {
    const issues = projectIdIssues(rec);
    const st = followUpStatus(rec);
    if (issues.length) {
      warnings = `<div class="warn-box">${ui.icon('alert')}<div><strong>Check this record</strong><ul>${issues.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div></div>`;
    }
    warnings += `<div class="detail-grid" style="margin-top:14px">
      <div class="detail-item"><div class="detail-key">Follow-up status</div><div class="detail-val">${ui.badge(st.label, st.tone)}</div></div>
      <div class="detail-item"><div class="detail-key">Stage type</div><div class="detail-val">${esc(stageInfo(rec.stage).type || '—')}</div></div>
    </div>`;
  }

  const related = (cfg.related ? cfg.related(rec) : []).map((block) => {
    if (!block.rows || block.rows.length === 0) {
      return `<div class="section-title">${esc(block.title)}</div><p style="font-size:12.5px;color:#8794A3">${esc(block.empty || 'No data')}</p>`;
    }
    const head = block.headers.map((h) => `<th>${esc(h)}</th>`).join('');
    const body = block.rows.map((cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('');
    return `<div class="section-title">${esc(block.title)}</div><table class="mini-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  }).join('');

  const title = key === 'clients' ? `${rec.code || ''} ${rec.name}`.trim()
    : key === 'projects' ? rec.code : rec.name;

  const { root, close } = ui.openModal({
    title, sub: cfg.label, wide: true,
    body: `${warnings}<div class="detail-grid">${items}</div>${related}`,
    footer: `${canWrite() ? `<button class="btn btn-primary" type="button" data-edit>${ui.icon('edit')} Edit</button>
             <button class="btn btn-ghost" type="button" data-close>Close</button>
             <span class="spacer"></span>
             <button class="btn btn-danger" type="button" data-del>${ui.icon('trash')} Delete</button>` : '<button class="btn btn-ghost" type="button" data-close>Close</button>'}`,
  });
  root.querySelector('[data-edit]')?.addEventListener('click', () => { close(); openForm(key, rec); });
  root.querySelector('[data-del]')?.addEventListener('click', async () => { close(); await deleteRecord(key, rec); });
}

/* ------------------------------------------------------------------ *
 * Generic form
 * ------------------------------------------------------------------ */

function fieldHTML(field, rec) {
  const value = rec ? rec[field.key] : '';
  const common = `id="f-${field.key}" name="${field.key}"${field.dir ? ` dir="${field.dir}"` : ''}`;
  let control = '';
  if (field.type === 'textarea') control = `<textarea ${common} rows="3">${esc(value || '')}</textarea>`;
  else if (field.type === 'select') {
    const opts = (field.options || []).map((o) => `<option value="${esc(o)}"${String(value) === String(o) ? ' selected' : ''}>${esc(o)}</option>`).join('');
    control = `<select ${common}>${field.required ? '' : '<option value="">—</option>'}${opts}</select>`;
  } else if (field.type === 'supplier') {
    const names = sel.supplierNames();
    const extra = value && !names.includes(value) ? `<option value="${esc(value)}" selected>${esc(value)}</option>` : '';
    const opts = names.map((n) => `<option value="${esc(n)}"${String(value) === n ? ' selected' : ''}>${esc(n)}</option>`).join('');
    control = `<select ${common}><option value="">—</option>${extra}${opts}</select>`;
  } else if (field.type === 'ref') {
    const list = store.all(field.ref).slice();
    if (field.ref === 'clients') list.sort((a, b) => String(a.code).localeCompare(String(b.code)));
    const opts = list.map((r) => {
      const label = field.ref === 'clients' ? `${r.code || '—'} — ${r.name}` : r.name;
      return `<option value="${esc(r.id)}"${String(value) === String(r.id) ? ' selected' : ''}>${esc(label)}</option>`;
    }).join('');
    control = `<select ${common}><option value="">— select —</option>${opts}</select>`;
  } else {
    const type = field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text';
    control = `<input ${common} type="${type}" value="${esc(value || '')}" placeholder="${esc(field.placeholder || '')}">`;
  }
  return `<div class="field${field.full ? ' full' : ''}" data-field="${field.key}">
    <label for="f-${field.key}">${esc(field.label)}${field.required ? '<span class="req">*</span>' : ''}</label>
    ${control}
    ${field.help ? `<span class="help">${esc(field.help)}</span>` : ''}
    <span class="err">This field is required</span>
  </div>`;
}

export function openForm(key, rec) {
  if (!canWrite()) { ui.toast('Read-only demo: changes are not allowed.', 'error'); return; }
  if (key === 'visits') { openVisitForm(rec); return; }
  const cfg = CFG[key];
  const isNew = !rec;
  const draft = rec ? { ...rec } : {};
  if (isNew) {
    for (const f of cfg.fields) {
      if (f.type === 'date' && (f.key === 'creationDate' || f.key === 'date')) draft[f.key] = ui.todayISO();
      if (f.key === 'stage' && f.options) draft[f.key] = 'New Project';
      if (f.key === 'currency') draft[f.key] = 'USD';
      if (f.key === 'priority') draft[f.key] = 'Medium';
      if (f.key === 'responsible') draft[f.key] = session.user ? session.user.initials : 'MA';
    }
  }

  const groups = [];
  for (const f of cfg.fields) {
    const g = f.group || '';
    if (!groups.length || groups[groups.length - 1].name !== g) groups.push({ name: g, fields: [] });
    groups[groups.length - 1].fields.push(f);
  }
  const body = groups.map((g) => `${g.name ? `<div class="form-group-title">${esc(g.name)}</div>` : ''}<div class="form-grid">${g.fields.map((f) => fieldHTML(f, draft)).join('')}</div>`).join('');

  const { root, close } = ui.openModal({
    title: isNew ? `New ${cfg.singular}` : `Edit ${cfg.singular}`, sub: cfg.label, wide: true,
    body: `<form id="entity-form" autocomplete="off">${body}<div id="form-warnings"></div></form>`,
    footer: `<button class="btn btn-primary" type="button" data-save>${ui.icon('check')} Save</button>
             <button class="btn btn-ghost" type="button" data-close>Cancel</button>`,
  });

  const form = root.querySelector('#entity-form');
  const warnBox = root.querySelector('#form-warnings');

  const validateCode = () => {
    if (key !== 'projects') return;
    const codeInput = form.querySelector('[name="code"]');
    const code = codeInput.value.trim();
    if (!code) { warnBox.innerHTML = ''; return; }
    const msgs = [];
    if (!/^[A-Z0-9]{2,6}\/[A-Z]{1,3}\/\d{1,4}$/.test(code)) msgs.push('Project ID does not match CLIENT/RESPONSIBLE/NUMBER');
    if (store.all('projects').some((p) => p.id !== draft.id && String(p.code).trim() === code)) msgs.push('This Project ID is already used');
    warnBox.innerHTML = msgs.length ? `<div class="warn-box">${ui.icon('alert')}<div><strong>Check the Project ID</strong><ul>${msgs.map((m) => `<li>${esc(m)}</li>`).join('')}</ul></div></div>` : '';
  };

  if (key === 'projects') {
    const clientSelect = form.querySelector('[name="clientId"]');
    const codeInput = form.querySelector('[name="code"]');
    const respSelect = form.querySelector('[name="responsible"]');
    const suggest = () => {
      const code = sel.clientCode(clientSelect.value);
      const current = (codeInput.value || '').trim();
      const isAuto = current === '' || /^[A-Z0-9]{2,6}\/[A-Z]{1,3}\/\d{1,4}$/.test(current);
      if (code && code !== '—' && isAuto) codeInput.value = `${code}/${respSelect.value || 'MA'}/${sel.nextProjectSerial()}`;
    };
    clientSelect.addEventListener('change', suggest);
    respSelect.addEventListener('change', suggest);
    codeInput.addEventListener('input', validateCode);
    if (isNew && !codeInput.value) {
      const first = store.all('clients')[0];
      if (first) { clientSelect.value = first.id; suggest(); }
    }
    validateCode();
  }

  const save = async () => {
    const values = {}; let ok = true;
    for (const f of cfg.fields) {
      const wrap = form.querySelector(`[data-field="${f.key}"]`);
      const input = form.querySelector(`[name="${f.key}"]`);
      const v = input ? input.value.trim() : '';
      if (f.required && !v) { wrap.classList.add('has-error'); ok = false; } else wrap.classList.remove('has-error');
      values[f.key] = f.type === 'number' && v !== '' ? Number(v) : v;
    }
    if (!ok) { form.querySelector('.has-error input, .has-error select, .has-error textarea')?.focus(); return; }
    await store.save(cfg.entity, { ...draft, ...values });
    close(); refreshList(key);
    document.dispatchEvent(new CustomEvent('crm:changed'));
    ui.toast(isNew ? `${cfg.singular} added` : 'Changes saved');
  };

  root.querySelector('[data-save]').addEventListener('click', save);
  form.addEventListener('submit', (e) => { e.preventDefault(); save(); });
  form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); save(); } });
  setTimeout(() => form.querySelector('input, select, textarea')?.focus(), 60);
}

/* ------------------------------------------------------------------ *
 * Visits — template with business-card photo
 * ------------------------------------------------------------------ */

function visitFormHTML(draft) {
  return `<form id="visit-form" autocomplete="off">
    <div class="form-group-title">Visit</div>
    <div class="form-grid">
      <div class="field" data-field="date"><label for="v-date">Visit date<span class="req">*</span></label>
        <input id="v-date" name="date" type="date" value="${esc(draft.date || '')}"><span class="err">This field is required</span></div>
      <div class="field" data-field="clientId"><label for="v-client">Company<span class="req">*</span></label>
        <select id="v-client" name="clientId"><option value="">— select —</option>
        ${store.all('clients').slice().sort((a, b) => String(a.code).localeCompare(String(b.code))).map((c) => `<option value="${esc(c.id)}"${draft.clientId === c.id ? ' selected' : ''}>${esc(`${c.code || '—'} — ${c.name}`)}</option>`).join('')}
        </select><span class="err">This field is required</span></div>
      <div class="field full" data-field="address"><label for="v-address">Company address</label>
        <input id="v-address" name="address" type="text" value="${esc(draft.address || '')}" placeholder="Filled from the client record"></div>
    </div>

    <div class="form-group-title">Contact person</div>
    <div class="form-grid">
      <div class="field"><label for="v-contact">Name</label><input id="v-contact" name="contactPerson" type="text" value="${esc(draft.contactPerson || '')}"></div>
      <div class="field"><label for="v-job">Job title</label><input id="v-job" name="jobTitle" type="text" value="${esc(draft.jobTitle || '')}"></div>
      <div class="field"><label for="v-phone">Phone</label><input id="v-phone" name="phone" type="text" dir="ltr" value="${esc(draft.phone || '')}"></div>
      <div class="field" data-field="purpose"><label for="v-purpose">Purpose of the visit<span class="req">*</span></label>
        <input id="v-purpose" name="purpose" type="text" value="${esc(draft.purpose || '')}"><span class="err">This field is required</span></div>
    </div>

    <div class="form-group-title">Business card photo</div>
    <div class="card-upload">
      <label class="card-drop" for="v-card">
        ${ui.icon('camera')}
        <span>Take a photo of the card or choose an image</span>
        <span class="hint">JPG or PNG — stored with this visit report</span>
      </label>
      <input id="v-card" name="cardPhoto" type="file" accept="image/*" capture="environment" hidden>
      <div class="card-preview" id="card-preview">
        ${draft.cardPhoto ? `<img src="${draft.cardPhoto}" alt="Business card"><button class="btn btn-ghost btn-sm" type="button" data-clear-card>Remove photo</button>` : '<span class="card-empty">No photo attached</span>'}
      </div>
    </div>

    <div class="form-group-title">What happened</div>
    <div class="form-grid">
      <div class="field full" data-field="whatHappened"><label for="v-what">Visit notes<span class="req">*</span></label>
        <textarea id="v-what" name="whatHappened" rows="5" placeholder="What was discussed, what the client asked for, next step…">${esc(draft.whatHappened || '')}</textarea><span class="err">This field is required</span></div>
      <div class="field full"><label for="v-next">Next step</label><input id="v-next" name="nextAction" type="text" value="${esc(draft.nextAction || '')}"></div>
    </div>
  </form>`;
}

export function openVisitForm(rec) {
  if (!canWrite()) { ui.toast('Read-only demo: changes are not allowed.', 'error'); return; }
  const isNew = !rec;
  const draft = rec ? { ...rec } : { date: ui.todayISO() };
  const { root, close } = ui.openModal({
    title: isNew ? 'New visit report' : 'Edit visit report', sub: 'Visits', wide: true,
    body: visitFormHTML(draft),
    footer: `<button class="btn btn-primary" type="button" data-save>${ui.icon('check')} Save visit</button>
             <button class="btn btn-ghost" type="button" data-close>Cancel</button>`,
  });

  const form = root.querySelector('#visit-form');
  const clientSelect = form.querySelector('[name="clientId"]');
  const address = form.querySelector('[name="address"]');
  const contact = form.querySelector('[name="contactPerson"]');
  const job = form.querySelector('[name="jobTitle"]');
  const phone = form.querySelector('[name="phone"]');
  const preview = root.querySelector('#card-preview');
  const fileInput = root.querySelector('#v-card');

  const fillFromClient = () => {
    const c = sel.client(rec ? rec.clientId : clientSelect.value) || sel.client(clientSelect.value);
    if (!c) return;
    if (!address.value) address.value = c.address || '';
    const firstContact = sel.contactsOf(c.id)[0];
    if (firstContact) {
      if (!contact.value) contact.value = firstContact.name || '';
      if (!job.value) job.value = firstContact.jobTitle || '';
      if (!phone.value) phone.value = firstContact.mobile || '';
    }
  };
  if (isNew) fillFromClient();
  clientSelect.addEventListener('change', () => { address.value = ''; contact.value = ''; job.value = ''; phone.value = ''; fillFromClient(); });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    try {
      const dataUrl = await ui.readImageFile(file);
      draft.cardPhoto = dataUrl;
      preview.innerHTML = `<img src="${dataUrl}" alt="Business card"><button class="btn btn-ghost btn-sm" type="button" data-clear-card>Remove photo</button>`;
      ui.toast('Card photo attached');
    } catch (err) { ui.toast(err.message || 'Could not read the image', 'error'); }
  });
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-clear-card]')) { draft.cardPhoto = ''; preview.innerHTML = '<span class="card-empty">No photo attached</span>'; fileInput.value = ''; }
  });

  const save = async () => {
    let ok = true;
    const required = ['date', 'clientId', 'purpose', 'whatHappened'];
    for (const key of required) {
      const wrap = form.querySelector(`[data-field="${key}"]`);
      const input = form.querySelector(`[name="${key}"]`);
      const empty = !input || !input.value.trim();
      wrap.classList.toggle('has-error', empty);
      if (empty) ok = false;
    }
    if (!ok) { form.querySelector('.has-error input, .has-error select, .has-error textarea')?.focus(); return; }
    const values = {};
    for (const name of ['date', 'clientId', 'address', 'contactPerson', 'jobTitle', 'phone', 'purpose', 'whatHappened', 'nextAction']) {
      const input = form.querySelector(`[name="${name}"]`);
      values[name] = input ? input.value.trim() : '';
    }
    await store.save('visits', { ...draft, ...values, cardPhoto: draft.cardPhoto || '' });
    close(); refreshList('visits');
    document.dispatchEvent(new CustomEvent('crm:changed'));
    ui.toast(isNew ? 'Visit report added' : 'Visit report saved');
  };
  root.querySelector('[data-save]').addEventListener('click', save);
  form.addEventListener('submit', (e) => { e.preventDefault(); save(); });
}

export function openVisitDetail(id) {
  const rec = store.get('visits', id);
  if (!rec) return;
  const client = sel.client(rec.clientId);
  const { root, close } = ui.openModal({
    title: `Visit — ${ui.fmtDate(rec.date)}`, sub: client ? `${client.code || ''} ${client.name}` : 'Visit', wide: true,
    body: `
      <div class="detail-grid">
        <div class="detail-item"><div class="detail-key">Company</div><div class="detail-val">${esc(client ? client.name : '—')}</div></div>
        <div class="detail-item"><div class="detail-key">Company code</div><div class="detail-val mono">${esc(client ? client.code || '—' : '—')}</div></div>
        <div class="detail-item full"><div class="detail-key">Address</div><div class="detail-val">${esc(rec.address || '—')}</div></div>
        <div class="detail-item"><div class="detail-key">Contact</div><div class="detail-val">${esc(rec.contactPerson || '—')}</div></div>
        <div class="detail-item"><div class="detail-key">Job title</div><div class="detail-val">${esc(rec.jobTitle || '—')}</div></div>
        <div class="detail-item"><div class="detail-key">Phone</div><div class="detail-val mono">${esc(rec.phone || '—')}</div></div>
        <div class="detail-item"><div class="detail-key">Purpose</div><div class="detail-val">${esc(rec.purpose || '—')}</div></div>
      </div>
      <div class="section-title">Business card</div>
      ${rec.cardPhoto ? `<img class="card-photo" src="${rec.cardPhoto}" alt="Business card of ${esc(rec.contactPerson || '')}">` : '<p style="font-size:12.5px;color:#8794A3">No card photo attached.</p>'}
      <div class="section-title">What happened</div>
      <p class="detail-val pre">${esc(rec.whatHappened || '—')}</p>
      ${rec.nextAction ? `<div class="section-title">Next step</div><p class="detail-val">${esc(rec.nextAction)}</p>` : ''}`,
    footer: `${canWrite() ? `<button class="btn btn-primary" type="button" data-edit>${ui.icon('edit')} Edit</button>
             <button class="btn btn-ghost" type="button" data-close>Close</button>
             <span class="spacer"></span>
             <button class="btn btn-danger" type="button" data-del>${ui.icon('trash')} Delete</button>` : '<button class="btn btn-ghost" type="button" data-close>Close</button>'}`,
  });
  root.querySelector('[data-edit]')?.addEventListener('click', () => { close(); openVisitForm(rec); });
  root.querySelector('[data-del]')?.addEventListener('click', async () => { close(); await deleteRecord('visits', rec); });
}

/* ------------------------------------------------------------------ *
 * Delete (with dependency guard)
 * ------------------------------------------------------------------ */

const DEPENDENTS = {
  clients: [{ entity: 'projects', field: 'clientId', label: 'project' }, { entity: 'contacts', field: 'clientId', label: 'contact' }, { entity: 'visits', field: 'clientId', label: 'visit' }],
  projects: [],
  contacts: [],
  suppliers: [],
  visits: [],
};

export async function deleteRecord(key, rec) {
  if (!canWrite()) { ui.toast('Read-only demo: changes are not allowed.', 'error'); return; }
  const cfg = CFG[key];
  const blockers = [];
  for (const dep of (DEPENDENTS[cfg.entity] || [])) {
    const n = store.all(dep.entity).filter((r) => r[dep.field] === rec.id).length;
    if (n > 0) blockers.push(`${n} ${dep.label}${n > 1 ? 's' : ''}`);
  }
  if (blockers.length) { ui.toast(`Cannot delete: linked to ${blockers.join(', ')}`, 'error'); return; }
  const ok = await ui.confirmDialog({ title: `Delete ${cfg.singular}`, message: 'This record will be deleted permanently. Continue?', confirmLabel: 'Delete', danger: true });
  if (!ok) return;
  await store.remove(cfg.entity, rec.id);
  refreshList(key);
  document.dispatchEvent(new CustomEvent('crm:changed'));
  ui.toast('Deleted');
}

/* ------------------------------------------------------------------ *
 * Reports screen wiring
 * ------------------------------------------------------------------ */

export function setReportDate(value) {
  state.reportDate = value;
  const out = document.getElementById('report-out');
  if (out) out.textContent = dailyReportText(value || latestVisitDate());
}

export function currentReportText() {
  return dailyReportText(state.reportDate || latestVisitDate());
}

export function openAbout() {
  const user = session.user;
  ui.openModal({
    title: 'About this version',
    sub: 'MB Engineering · MEPiX — CRM',
    body: `<div style="font-size:13px;line-height:1.9;color:#22303F">
      <p><strong>First working version.</strong> The screens work; every record in it is demo data.</p>
      <p style="margin-top:10px">Storage is real and lives in this browser (IndexedDB): anything you add or edit is saved on this device and survives a reload. Export a JSON backup from the Reports screen.</p>
      <p style="margin-top:10px">Sign-in: one admin user (${esc(user ? user.name : '')}) signed in automatically, all permissions open. Every read and write goes through one access layer, so the lock screen, roles and user list can be added later without rebuilding.</p>
      <p style="margin-top:10px">Fields and lists follow the real CRM workbook (stages, currencies, priorities, lost reasons, next actions). No company data is on any server.</p>
    </div>`,
    footer: '<button class="btn btn-primary" type="button" data-close>OK</button>',
  });
}
