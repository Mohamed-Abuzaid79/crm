// screens/crm.js — clients and contacts.
import { db, rpc } from '../api.js?v=11';
import { t } from '../i18n.js?v=11';
import * as ui from '../ui.js?v=11';
import { toCSV, toExcel } from '../export.js?v=11';
import { state, canWrite, clientName, userName, userOptions, cityOptions, isSuperAdmin } from '../store.js?v=11';
import { pageHead } from './dashboard.js?v=11';

const PAGE = 25;

/* ============================== CLIENTS ============================== */
export async function renderClients(el, params) {
  const view = params.view || 'all';
  let page = 1;
  let search = params.q || '';
  let country = params.country || '';

  const draw = async () => {
    const filter = {};
    if (view === 'prospects') filter.is_prospect = 'eq.true';
    if (view === 'inactive') filter.is_active = 'eq.false';
    if (country) filter.country = `eq.${country}`;
    if (search) {
      // handled with or= filter below
    }
    const opts = { columns: 'id,code,name,city,country,phone,email,industry,status,is_prospect,is_active,created_at', order: 'name.asc', limit: PAGE, offset: (page - 1) * PAGE, count: true };
    if (Object.keys(filter).length) opts.filter = filter;
    if (search) opts.or = `(name.ilike.*${search}*,code.ilike.*${search}*,city.ilike.*${search}*,phone.ilike.*${search}*,email.ilike.*${search}*)`;
    const { rows, count } = await db.select('customers', opts);
    const projectCounts = await projectCountsByClient(rows.map((r) => r.id));

    el.innerHTML = `${pageHead(t('clients_title'), `${count || 0} ${t('rows')}`,
      `${canWrite() ? `<button class="btn primary" id="newClient">＋ ${ui.esc(t('clients_new'))}</button>` : ''}
       <button class="btn" id="expCsv">${ui.esc(t('csv'))}</button><button class="btn" id="expXls">${ui.esc(t('excel'))}</button>`)}
      ${ui.tabs([
        { key: 'all', label: t('all') },
        { key: 'prospects', label: t('prospects') },
        { key: 'inactive', label: t('inactive') },
      ], view, 'clients')}
      <section class="card">
        <div class="toolbar">
          <input type="search" id="q" placeholder="${ui.esc(t('search'))}…" value="${ui.esc(search)}">
          <select id="country"><option value="">${ui.esc(t('country'))}: ${ui.esc(t('all'))}</option>${[...new Set([...state.clients.values()].map((c) => c.country).filter(Boolean))].sort().map((c) => `<option ${c === country ? 'selected' : ''}>${ui.esc(c)}</option>`).join('')}</select>
          <span class="spacer"></span>
          <span class="muted small">${view === 'prospects' ? ui.esc(t('prospects_hint')) : ''}</span>
        </div>
        ${ui.table({
          columns: [
            { label: t('client_code'), render: (r) => r.code ? `<span class="mono">${ui.esc(r.code)}</span>` : `<span class="badge badge-amber">${ui.esc(t('prospect'))}</span>` },
            { label: t('name'), render: (r) => `<div class="cell-main">${ui.esc(r.name)}</div><div class="cell-sub">${ui.esc([r.city, r.country].filter(Boolean).join(' · ') || '—')}</div>` },
            { label: t('phone'), hideSm: true, render: (r) => ui.esc(r.phone || r.email || '—') },
            { label: t('industry'), hideSm: true, render: (r) => ui.esc(r.industry || '—') },
            { label: t('projects_count'), align: 'num', render: (r) => projectCounts[r.id] || 0 },
            { label: t('status'), render: (r) => ui.badge(r.is_prospect ? t('prospect') : (r.is_active ? t('active') : t('inactive')), r.is_prospect ? 'amber' : (r.is_active ? 'green' : 'neutral')) },
          ],
          rows,
        })}
        ${ui.pager({ page, pageSize: PAGE, count })}
      </section>`;

    el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { location.hash = `#/clients?view=${b.dataset.tab}`; }));
    el.querySelector('#q').addEventListener('input', ui.debounce((e) => { search = e.target.value.trim(); page = 1; draw(); }, 350));
    el.querySelector('#country').addEventListener('change', (e) => { country = e.target.value; page = 1; draw(); });
    el.querySelectorAll('.pager [data-page]').forEach((b) => b.addEventListener('click', () => { page = Number(b.dataset.page); draw(); }));
    ui.bindTable(el, (i) => { location.hash = `#/clients/${rows[i].id}`; });
    el.querySelector('#newClient')?.addEventListener('click', () => clientForm(null, draw));
    const cols = [
      { key: 'code', label: 'Code' }, { key: 'name', label: 'Client' }, { key: 'city', label: 'City' },
      { key: 'country', label: 'Country' }, { key: 'phone', label: 'Phone' }, { key: 'email', label: 'Email' },
      { key: 'industry', label: 'Industry' }, { key: 'status', label: 'Status' },
    ];
    el.querySelector('#expCsv')?.addEventListener('click', async () => {
      const all = await db.select('customers', { order: 'name.asc' });
      toCSV(all, cols, 'clients.csv');
    });
    el.querySelector('#expXls')?.addEventListener('click', async () => {
      const all = await db.select('customers', { order: 'name.asc' });
      toExcel(all, cols, 'clients.xls', 'Clients');
    });
    if (params.new === '1' && canWrite()) { history.replaceState(null, '', '#/clients'); clientForm(null, draw); }
  };
  await draw();
}

async function projectCountsByClient(ids) {
  if (!ids.length) return {};
  const rows = await db.select('projects', { columns: 'customer_id', filter: { archived_at: 'is.null' } });
  const out = {};
  rows.forEach((r) => { out[r.customer_id] = (out[r.customer_id] || 0) + 1; });
  return out;
}

export async function clientForm(client, onSaved) {
  const isNew = !client;
  const cities = cityOptions();
  const fields = [
    { name: 'name', label: t('name'), required: true },
    { name: 'code', label: t('client_code'), hint: t('prospects_hint') },
    { name: 'city_code', label: t('city'), type: 'select', options: [{ value: '', label: '—' }, ...cities] },
    { name: 'country', label: t('country') },
    { name: 'address', label: t('address') },
    { name: 'phone', label: t('phone') },
    { name: 'email', label: t('email'), type: 'email' },
    { name: 'website', label: t('website') },
    { name: 'industry', label: t('industry') },
    { name: 'business_type', label: t('business_type') },
    { name: 'assigned_to', label: t('assigned_to'), type: 'select', options: [{ value: '', label: '—' }, ...userOptions()] },
    { name: 'description', label: t('company_description'), type: 'textarea' },
    { name: 'notes', label: t('notes'), type: 'textarea' },
  ];
  const values = client ? { ...client } : { country: 'Egypt', city_code: 'C' };
  const m = ui.formDialog({
    title: isNew ? t('clients_new') : t('edit') + ' · ' + client.name,
    fields, values, size: 'lg',
    extraHtml: `<div class="field wide"><small class="hint">${ui.esc(t('prospects_hint'))}</small>
      <div class="btn-row" style="margin-top:6px">${isNew && canWrite() ? `<button type="button" class="btn sm" id="genCode">${ui.esc(t('client_code'))}: ${ui.esc(t('generate') || 'auto')}</button>` : ''}</div></div>`,
    onSubmit: async (data) => {
      const patch = { ...data };
      if (!patch.city_code) patch.city_code = null;
      if (!patch.assigned_to) patch.assigned_to = null;
      if (!patch.code) { patch.code = null; patch.is_prospect = true; patch.status = 'Prospect'; }
      else { patch.is_prospect = false; if (patch.status === 'Prospect') patch.status = 'Active'; }
      if (isNew) {
        const dup = await db.select('customers', { filter: { name: `ilike.${patch.name}` }, limit: 1 });
        if (dup.length && !confirm(`${t('duplicate_name')}: ${dup[0].name}. ${t('confirm_delete')}`)) return;
        const row = await db.insert('customers', patch);
        ui.toast(t('created'), 'ok');
        onSaved && onSaved(row);
      } else {
        const row = await db.update('customers', client.id, patch);
        ui.toast(t('saved'), 'ok');
        onSaved && onSaved(row);
      }
    },
  });
  const gen = m.root.querySelector('#genCode');
  if (gen) gen.addEventListener('click', async () => {
    const citySel = m.root.querySelector('[name="city_code"]');
    if (!citySel.value) { ui.toast(t('required') + ': ' + t('city'), 'err'); return; }
    try {
      const code = await rpc('next_client_code', { p_city_code: citySel.value });
      m.root.querySelector('[name="code"]').value = code;
      ui.toast(`${t('client_code')}: ${code}`, 'ok');
    } catch (e) { ui.toast(e.message, 'err'); }
  });
}

export async function renderClientDetail(el, { id }) {
  const client = await db.one('customers', id);
  if (!client) { el.innerHTML = ui.emptyState(t('no_results')); return; }
  const [contacts, projects, visits, quotes, files, acts] = await Promise.all([
    db.select('contacts', { filter: { customer_id: `eq.${id}` }, order: 'name.asc' }),
    db.select('projects', { filter: { customer_id: `eq.${id}` }, order: 'created_at.desc' }),
    db.select('visits', { filter: { customer_id: `eq.${id}` }, order: 'visit_date.desc' }),
    db.select('quotations', { columns: 'id,number,status,value,currency,issue_date,expiry_date,project_id', order: 'created_at.desc' }),
    db.select('attachments', { filter: { entity_type: 'eq.customer', entity_id: `eq.${id}` }, order: 'created_at.desc' }),
    db.select('activities', { filter: { customer_id: `eq.${id}` }, order: 'occurred_at.desc', limit: 20 }),
  ]);
  const openProjects = projects.filter((p) => !p.archived_at);
  const totalBusiness = projects.reduce((s, p) => s + Number(p.final_value || 0), 0);
  const myQuotes = quotes.filter((q) => projects.some((p) => p.id === q.project_id));

  el.innerHTML = `
    ${pageHead(client.name, `${client.code ? `<span class="mono">${ui.esc(client.code)}</span> · ` : ''}${ui.esc([client.city, client.country].filter(Boolean).join(' · '))}`,
      `${canWrite() ? `<button class="btn" id="editClient">${ui.esc(t('edit'))}</button>` : ''}
       ${canWrite() ? `<button class="btn primary" id="newProject">＋ ${ui.esc(t('projects_new'))}</button>` : ''}`,
      `<a href="#/clients">${ui.esc(t('clients_title'))}</a>`)}
    <div class="grid side">
      <div>
        <div class="kpis" style="margin-bottom:16px">
          ${ui.kpi(t('open_projects'), ui.fmtNum(openProjects.filter((p) => !['Closed – Won', 'Closed – Lost'].includes(p.stage)).length))}
          ${ui.kpi(t('contacts_count'), ui.fmtNum(contacts.length))}
          ${ui.kpi(t('visits_count'), ui.fmtNum(visits.length))}
          ${ui.kpi(t('total_business'), ui.fmtNum(totalBusiness), '', 'green')}
        </div>
        ${ui.card(t('projects_count'), projects.length ? ui.table({
          columns: [
            { label: t('project_code'), render: (r) => `<a class="mono" href="#/projects/${r.id}">${ui.esc(r.project_code)}</a>` },
            { label: t('project'), render: (r) => ui.esc(r.name || '—') },
            { label: t('stage'), render: (r) => ui.badge(r.stage, ui.stageTone(r.stage)) },
            { label: t('expected_value'), align: 'num', render: (r) => ui.fmtMoney(r.expected_value, r.currency) },
          ], rows: projects,
        }) : ui.emptyState(t('no_results')))}
        <div style="height:16px"></div>
        ${ui.card(t('contacts_count'), contacts.length ? ui.table({
          columns: [
            { label: t('name'), render: (r) => `<div class="cell-main">${ui.esc(r.name)}</div><div class="cell-sub">${ui.esc(r.job_title || '')}</div>` },
            { label: t('mobile'), render: (r) => ui.esc(r.mobile || '—') },
            { label: t('email'), hideSm: true, render: (r) => ui.esc(r.email || '—') },
            { label: t('whatsapp'), render: (r) => r.whatsapp || r.mobile ? `<a target="_blank" rel="noopener" href="https://wa.me/${ui.esc(String(r.whatsapp || r.mobile).replace(/[^0-9]/g, ''))}">WhatsApp</a>` : '—' },
          ], rows: contacts,
        }) : ui.emptyState(t('no_results')), canWrite() ? `<button class="btn sm" id="addContact">＋</button>` : '')}
        <div style="height:16px"></div>
        ${ui.card(t('timeline'), acts.length ? `<div class="timeline">${acts.map((a) => `<div class="tl-item"><div class="tl-head"><b>${ui.esc(a.type)}</b><time>${ui.fmtDateTime(a.occurred_at)}</time></div><p>${ui.esc(a.subject || '')}</p><div class="tl-meta">${ui.esc(userName(a.user_id))} · ${ui.esc(a.source === 'manual' ? t('manual_note') : t('system_recorded'))}</div></div>`).join('')}</div>` : ui.emptyState(t('no_results')))}
      </div>
      <div>
        ${ui.card(t('overview'), `<div class="kv-list">
          <div><span>${ui.esc(t('client_code'))}</span><b>${ui.esc(client.code || '—')}</b></div>
          <div><span>${ui.esc(t('status'))}</span><b>${ui.badge(client.is_prospect ? t('prospect') : (client.is_active ? t('active') : t('inactive')), client.is_prospect ? 'amber' : 'green')}</b></div>
          <div><span>${ui.esc(t('industry'))}</span><b>${ui.esc(client.industry || '—')}</b></div>
          <div><span>${ui.esc(t('phone'))}</span><b>${ui.esc(client.phone || '—')}</b></div>
          <div><span>${ui.esc(t('email'))}</span><b>${ui.esc(client.email || '—')}</b></div>
          <div><span>${ui.esc(t('website'))}</span><b>${client.website ? `<a href="${ui.esc(client.website)}" target="_blank" rel="noopener">${ui.esc(client.website.replace(/^https?:\/\//, ''))}</a>` : '—'}</b></div>
          <div><span>${ui.esc(t('address'))}</span><b>${ui.esc(client.address || '—')}</b></div>
          <div><span>${ui.esc(t('assigned_to'))}</span><b>${ui.esc(client.assigned_to ? userName(client.assigned_to) : '—')}</b></div>
        </div>`)}
        <div style="height:16px"></div>
        ${ui.card(t('attachments'), files.length ? files.map((f) => `<div class="file-row"><span class="ficon">▣</span><div><div>${ui.esc(f.file_name)}</div><div class="fmeta">${ui.fmtDate(f.created_at)}</div></div></div>`).join('') : ui.emptyState(t('no_results')), canWrite() ? `<button class="btn sm" id="upFile">＋</button>` : '')}
        <div style="height:16px"></div>
        ${ui.card(t('quotations_title'), myQuotes.length ? `<ul class="plain-list">${myQuotes.slice(0, 8).map((q) => `<li><a href="#/quotations/${q.id}">${ui.esc(q.number)}</a> · ${ui.badge(q.status, q.status === 'Accepted' ? 'green' : q.status === 'Rejected' ? 'red' : 'neutral')} · ${ui.fmtMoney(q.value, q.currency)}</li>`).join('')}</ul>` : ui.emptyState(t('no_results')))}
      </div>
    </div>`;

  el.querySelector('#editClient')?.addEventListener('click', () => clientForm(client, () => renderClientDetail(el, { id })));
  el.querySelector('#newProject')?.addEventListener('click', () => { location.hash = `#/projects/new?client=${id}`; });
  el.querySelector('#addContact')?.addEventListener('click', () => contactForm(null, id, () => renderClientDetail(el, { id })));
  el.querySelector('#upFile')?.addEventListener('click', () => ui.attachFiles({
    entityType: 'customer', entityId: id,
    onDone: async (files) => { await uploadFiles('customer', id, files); renderClientDetail(el, { id }); },
  }));
}

/* ============================== CONTACTS ============================== */
export async function renderContacts(el, params) {
  let page = 1; let search = params.q || ''; let clientFilter = '';
  const draw = async () => {
    const opts = { columns: 'id,customer_id,name,job_title,department,mobile,phone,email,whatsapp,is_active', order: 'name.asc', limit: PAGE, offset: (page - 1) * PAGE, count: true };
    if (clientFilter) opts.filter = { customer_id: `eq.${clientFilter}` };
    if (search) opts.or = `(name.ilike.*${search}*,mobile.ilike.*${search}*,email.ilike.*${search}*,job_title.ilike.*${search}*)`;
    const { rows, count } = await db.select('contacts', opts);
    el.innerHTML = `${pageHead(t('contacts_title'), `${count || 0} ${t('rows')}`,
      `${canWrite() ? `<button class="btn primary" id="newContact">＋ ${ui.esc(t('contacts_new'))}</button>` : ''}`)}
      <section class="card">
        <div class="toolbar">
          <input type="search" id="q" placeholder="${ui.esc(t('search'))}…" value="${ui.esc(search)}">
          <select id="cf"><option value="">${ui.esc(t('client'))}: ${ui.esc(t('all'))}</option>${[...state.clients.values()].sort((a, b) => a.name.localeCompare(b.name)).map((c) => `<option value="${c.id}" ${c.id === clientFilter ? 'selected' : ''}>${ui.esc(c.name)}</option>`).join('')}</select>
        </div>
        ${ui.table({
          columns: [
            { label: t('name'), render: (r) => `<div class="cell-main">${ui.esc(r.name)}</div><div class="cell-sub">${ui.esc(r.job_title || '')}</div>` },
            { label: t('client'), render: (r) => r.customer_id ? `<a href="#/clients/${r.customer_id}">${ui.esc(clientName(r.customer_id))}</a>` : `<span class="badge badge-amber">${ui.esc(t('unlinked'))}</span>` },
            { label: t('mobile'), render: (r) => ui.esc(r.mobile || r.phone || '—') },
            { label: t('email'), hideSm: true, render: (r) => ui.esc(r.email || '—') },
            { label: t('whatsapp'), render: (r) => (r.whatsapp || r.mobile) ? `<a target="_blank" rel="noopener" href="https://wa.me/${ui.esc(String(r.whatsapp || r.mobile).replace(/[^0-9]/g, ''))}">↗</a>` : '—' },
            { label: '', align: 'num', render: (r) => canWrite() ? `<button class="btn sm ghost" data-edit="${r.id}">${ui.esc(t('edit'))}</button>` : '' },
          ], rows,
        })}
        ${ui.pager({ page, pageSize: PAGE, count })}
      </section>`;
    el.querySelector('#q').addEventListener('input', ui.debounce((e) => { search = e.target.value.trim(); page = 1; draw(); }, 350));
    el.querySelector('#cf').addEventListener('change', (e) => { clientFilter = e.target.value; page = 1; draw(); });
    el.querySelectorAll('.pager [data-page]').forEach((b) => b.addEventListener('click', () => { page = Number(b.dataset.page); draw(); }));
    el.querySelector('#newContact')?.addEventListener('click', () => contactForm(null, clientFilter || null, draw));
    el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const c = await db.one('contacts', b.dataset.edit);
      contactForm(c, c.customer_id, draw);
    }));
    if (params.new === '1' && canWrite()) { history.replaceState(null, '', '#/contacts'); contactForm(null, null, draw); }
  };
  await draw();
}

export async function contactForm(contact, clientId, onSaved) {
  const isNew = !contact;
  const fields = [
    { name: 'name', label: t('name'), required: true },
    { name: 'customer_id', label: t('client'), type: 'select', options: [{ value: '', label: '—' }, ...[...state.clients.values()].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ value: c.id, label: c.name }))] },
    { name: 'job_title', label: t('job_title') },
    { name: 'department', label: t('department') },
    { name: 'mobile', label: t('mobile') },
    { name: 'phone', label: t('phone') },
    { name: 'email', label: t('email'), type: 'email' },
    { name: 'whatsapp', label: t('whatsapp') },
    { name: 'preferred_channel', label: t('preferred_channel'), type: 'select', options: ['', 'Phone', 'Mobile', 'WhatsApp', 'Email', 'Meeting'] },
    { name: 'notes', label: t('notes'), type: 'textarea' },
  ];
  ui.formDialog({
    title: isNew ? t('contacts_new') : t('edit') + ' · ' + contact.name,
    fields, values: contact || { customer_id: clientId || '' }, size: 'lg',
    onSubmit: async (data) => {
      if (!data.customer_id) data.customer_id = null;
      if (isNew) await db.insert('contacts', data); else await db.update('contacts', contact.id, data);
      ui.toast(t('saved'), 'ok');
      onSaved && onSaved();
    },
  });
}

export async function uploadFiles(entityType, entityId, files, category) {
  const { storage } = await import('../api.js');
  for (const file of files) {
    if (file.size > 50 * 1024 * 1024) { ui.toast(`${file.name}: 50MB limit`, 'err'); continue; }
    const path = storage.path(entityType, entityId, file);
    await storage.upload(path, file);
    await db.insert('attachments', {
      entity_type: entityType, entity_id: entityId, file_name: file.name,
      mime_type: file.type, byte_size: file.size, storage_path: path, category: category || null,
    });
  }
  ui.toast(t('saved'), 'ok');
}
