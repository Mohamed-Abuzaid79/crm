// screens/commercial.js — quotations with revisions, suppliers, machine catalog, document center.
import { db, rpc, storage } from '../api.js?v=11';
import { t } from '../i18n.js?v=11';
import * as ui from '../ui.js?v=11';
import { toCSV, toExcel } from '../export.js?v=11';
import { state, canWrite, me, clientName, supplierName, userName, userOptions, supplierOptions, currencyOptions } from '../store.js?v=11';
import { pageHead } from './dashboard.js?v=11';
import { uploadFiles } from './crm.js?v=11';

const PAGE = 25;
const Q_STATUS = ['Draft', 'Received from Supplier', 'Under Review', 'Sent to Customer', 'Revised', 'Negotiation', 'Accepted', 'Rejected', 'Expired'];

/* ============================== QUOTATIONS ============================== */
export async function renderQuotations(el, params) {
  let page = 1; let search = ''; let status = '';
  const draw = async () => {
    const opts = { columns: 'id,number,project_id,supplier_id,status,issue_date,expiry_date,value,currency,created_at', order: 'created_at.desc', limit: PAGE, offset: (page - 1) * PAGE, count: true };
    if (status) opts.filter = { status: `eq.${status}` };
    if (search) opts.or = `(number.ilike.*${search}*)`;
    const { rows, count } = await db.select('quotations', opts);
    const projects = await db.select('projects', { columns: 'id,project_code,name,customer_id' });
    const pmap = Object.fromEntries(projects.map((p) => [p.id, p]));
    el.innerHTML = `${pageHead(t('quotations_title'), `${count || 0} ${t('rows')}`,
      `${canWrite() ? `<button class="btn primary" id="newQ">＋ ${ui.esc(t('quotation_new'))}</button>` : ''}
       <button class="btn" id="expXls">${ui.esc(t('excel'))}</button>`)}
      <section class="card">
        <div class="toolbar">
          <input type="search" id="q" placeholder="${ui.esc(t('quotation_number'))}…" value="${ui.esc(search)}">
          <select id="st"><option value="">${ui.esc(t('status'))}: ${ui.esc(t('all'))}</option>${Q_STATUS.map((s) => `<option ${s === status ? 'selected' : ''}>${s}</option>`).join('')}</select>
        </div>
        ${ui.table({
          columns: [
            { label: t('quotation_number'), render: (r) => `<span class="mono">${ui.esc(r.number)}</span>` },
            { label: t('project'), render: (r) => { const p = pmap[r.project_id]; return p ? `<div class="cell-main">${ui.esc(p.project_code)}</div><div class="cell-sub">${ui.esc(clientName(p.customer_id))}</div>` : '—'; } },
            { label: t('supplier'), hideSm: true, render: (r) => ui.esc(r.supplier_id ? supplierName(r.supplier_id) : '—') },
            { label: t('issue_date'), render: (r) => ui.fmtDate(r.issue_date) },
            { label: t('expiry_date'), render: (r) => { const exp = r.expiry_date && r.expiry_date < ui.today(); return exp ? `<span class="badge badge-red">${ui.fmtDate(r.expiry_date)}</span>` : ui.fmtDate(r.expiry_date); } },
            { label: t('value'), align: 'num', render: (r) => ui.fmtMoney(r.value, r.currency) },
            { label: t('status'), render: (r) => ui.badge(r.status, r.status === 'Accepted' ? 'green' : r.status === 'Rejected' ? 'red' : r.status === 'Expired' ? 'neutral' : 'blue') },
          ], rows,
        })}
        ${ui.pager({ page, pageSize: PAGE, count })}
      </section>`;
    el.querySelector('#q').addEventListener('input', ui.debounce((e) => { search = e.target.value.trim(); page = 1; draw(); }, 350));
    el.querySelector('#st').addEventListener('change', (e) => { status = e.target.value; page = 1; draw(); });
    el.querySelectorAll('.pager [data-page]').forEach((b) => b.addEventListener('click', () => { page = Number(b.dataset.page); draw(); }));
    ui.bindTable(el, (i) => { location.hash = `#/quotations/${rows[i].id}`; });
    el.querySelector('#newQ')?.addEventListener('click', () => quotationForm(params.project || null, draw));
    el.querySelector('#expXls')?.addEventListener('click', async () => {
      const all = await db.select('quotations', { order: 'created_at.desc' });
      toExcel(all, [{ key: 'number', label: 'Number' }, { key: 'status', label: 'Status' }, { key: 'issue_date', label: 'Issued' }, { key: 'expiry_date', label: 'Expires' }, { key: 'value', label: 'Value' }, { key: 'currency', label: 'Currency' }], 'quotations.xls', 'Quotations');
    });
    if (params.new === '1' && canWrite()) { history.replaceState(null, '', '#/quotations'); quotationForm(params.project || null, draw); }
  };
  await draw();
}

async function nextQuoteNumber() {
  const year = new Date().getFullYear();
  const rows = await db.select('quotations', { columns: 'number', filter: { number: `like.Q-${year}-%` } });
  const seq = rows.reduce((m, r) => Math.max(m, Number((r.number.split('-')[2] || '0')) || 0), 0) + 1;
  return `Q-${year}-${String(seq).padStart(3, '0')}`;
}

export async function quotationForm(projectId, onSaved) {
  const projects = await db.select('projects', { columns: 'id,project_code,name,customer_id,supplier_id', filter: { archived_at: 'is.null' }, order: 'project_code.desc', limit: 300 });
  const number = await nextQuoteNumber();
  ui.formDialog({
    title: t('quotation_new'), size: 'lg',
    fields: [
      { name: 'project_id', label: t('project'), type: 'select', required: true, options: projects.map((p) => ({ value: p.id, label: `${p.project_code} · ${p.name || ''}` })), value: projectId || '' },
      { name: 'number', label: t('quotation_number'), required: true, value: number },
      { name: 'supplier_id', label: t('supplier'), type: 'select', options: supplierOptions() },
      { name: 'status', label: t('status'), type: 'select', options: Q_STATUS },
      { name: 'issue_date', label: t('issue_date'), type: 'date', value: ui.today() },
      { name: 'expiry_date', label: t('expiry_date'), type: 'date', value: ui.addDays(ui.today(), 30) },
      { name: 'value', label: t('value'), type: 'number', step: '0.01' },
      { name: 'currency', label: t('currency'), type: 'select', options: currencyOptions() },
      { name: 'machine_text', label: t('machine') },
      { name: 'delivery_time', label: t('delivery_time') },
      { name: 'payment_terms', label: t('payment_terms') },
      { name: 'warranty', label: t('warranty') },
      { name: 'installation', label: t('installation') },
      { name: 'commissioning', label: t('commissioning') },
      { name: 'technical_notes', label: t('technical_notes'), type: 'textarea' },
      { name: 'commercial_notes', label: t('commercial_notes'), type: 'textarea' },
    ],
    onSubmit: async (d) => {
      if (!d.supplier_id) d.supplier_id = null;
      const row = await db.insert('quotations', { ...d, created_by: me().id });
      ui.toast(t('created'), 'ok');
      onSaved && onSaved();
      location.hash = `#/quotations/${row.id}`;
    },
  });
}

export async function renderQuotationDetail(el, { id }) {
  const q = await db.one('quotations', id);
  if (!q) { el.innerHTML = ui.emptyState(t('no_results')); return; }
  const [proj, revs, files] = await Promise.all([
    db.one('projects', q.project_id),
    db.select('quotation_revisions', { filter: { quotation_id: `eq.${id}` }, order: 'revision_no.desc' }),
    db.select('attachments', { filter: { entity_type: 'eq.quotation', entity_id: `eq.${id}` }, order: 'created_at.desc' }),
  ]);
  el.innerHTML = `${pageHead(q.number, `${proj ? `<a href="#/projects/${proj.id}">${ui.esc(proj.project_code)}</a> · ${ui.esc(clientName(proj.customer_id))}` : ''}`,
    `${ui.badge(q.status, q.status === 'Accepted' ? 'green' : q.status === 'Rejected' ? 'red' : 'blue')}
     ${canWrite() ? `<button class="btn" id="editQ">${ui.esc(t('edit'))}</button>` : ''}
     ${canWrite() ? `<button class="btn gold" id="addRev">＋ ${ui.esc(t('add_revision'))}</button>` : ''}`,
    `<a href="#/quotations">${ui.esc(t('quotations_title'))}</a>`)}
    <div class="grid side">
      <div>
        ${ui.card(t('details'), `<div class="kv-list">
          <div><span>${ui.esc(t('value'))}</span><b>${ui.fmtMoney(q.value, q.currency)}</b></div>
          <div><span>${ui.esc(t('supplier'))}</span><b>${ui.esc(q.supplier_id ? supplierName(q.supplier_id) : '—')}</b></div>
          <div><span>${ui.esc(t('issue_date'))}</span><b>${ui.fmtDate(q.issue_date)}</b></div>
          <div><span>${ui.esc(t('expiry_date'))}</span><b>${ui.fmtDate(q.expiry_date)}</b></div>
          <div><span>${ui.esc(t('delivery_time'))}</span><b>${ui.esc(q.delivery_time || '—')}</b></div>
          <div><span>${ui.esc(t('payment_terms'))}</span><b>${ui.esc(q.payment_terms || '—')}</b></div>
          <div><span>${ui.esc(t('warranty'))}</span><b>${ui.esc(q.warranty || '—')}</b></div>
          <div><span>${ui.esc(t('installation'))}</span><b>${ui.esc(q.installation || '—')}</b></div>
          <div><span>${ui.esc(t('commissioning'))}</span><b>${ui.esc(q.commissioning || '—')}</b></div>
        </div>`)}
        ${ui.card(t('revisions'), revs.length ? ui.table({
          columns: [
            { label: t('revision_no'), render: (r) => `R${r.revision_no}` },
            { label: t('date'), render: (r) => ui.fmtDate(r.issue_date) },
            { label: t('value'), align: 'num', render: (r) => ui.fmtMoney(r.value, r.currency) },
            { label: t('changes'), render: (r) => ui.esc(r.changes || r.notes || '—') },
          ], rows: revs,
        }) : ui.emptyState(t('no_results')))}
      </div>
      <div>
        ${ui.card(t('notes'), `<h4 class="mini-head">${ui.esc(t('technical_notes'))}</h4><p>${ui.esc(q.technical_notes || '—')}</p>
          <h4 class="mini-head">${ui.esc(t('commercial_notes'))}</h4><p>${ui.esc(q.commercial_notes || '—')}</p>
          <h4 class="mini-head">${ui.esc(t('customer_response'))}</h4><p>${ui.esc(q.customer_response || '—')}</p>`)}
        ${ui.card(t('attachments'), files.length ? files.map((f) => `<div class="file-row"><span class="ficon">▣</span><div>${ui.esc(f.file_name)}<div class="fmeta">${Math.round((f.byte_size || 0) / 1024)} KB</div></div><div class="factions"><button class="btn sm ghost" data-dl="${f.id}">↓</button></div></div>`).join('') : ui.emptyState(t('no_results')), canWrite() ? `<button class="btn sm" id="upQ">＋</button>` : '')}
      </div>
    </div>`;
  el.querySelector('#editQ')?.addEventListener('click', () => {
    ui.formDialog({
      title: t('edit'), size: 'lg',
      fields: [
        { name: 'status', label: t('status'), type: 'select', options: Q_STATUS },
        { name: 'value', label: t('value'), type: 'number', step: '0.01' },
        { name: 'currency', label: t('currency'), type: 'select', options: currencyOptions() },
        { name: 'issue_date', label: t('issue_date'), type: 'date' },
        { name: 'expiry_date', label: t('expiry_date'), type: 'date' },
        { name: 'customer_response', label: t('customer_response') },
        { name: 'technical_notes', label: t('technical_notes'), type: 'textarea' },
        { name: 'commercial_notes', label: t('commercial_notes'), type: 'textarea' },
      ], values: q,
      onSubmit: async (d) => { await db.update('quotations', id, d); ui.toast(t('saved'), 'ok'); renderQuotationDetail(el, { id }); },
    });
  });
  el.querySelector('#addRev')?.addEventListener('click', () => {
    const next = (revs[0]?.revision_no || 0) + 1;
    ui.formDialog({
      title: t('add_revision'), size: 'sm',
      fields: [
        { name: 'revision_no', label: t('revision_no'), type: 'number', value: next },
        { name: 'issue_date', label: t('issue_date'), type: 'date', value: ui.today() },
        { name: 'value', label: t('value'), type: 'number', step: '0.01', value: q.value ?? '' },
        { name: 'currency', label: t('currency'), type: 'select', options: currencyOptions(), value: q.currency },
        { name: 'changes', label: t('changes'), type: 'textarea' },
      ],
      onSubmit: async (d) => {
        await db.insert('quotation_revisions', { ...d, quotation_id: id, created_by: me().id });
        await db.update('quotations', id, { value: d.value, currency: d.currency, status: 'Revised' }).catch(() => {});
        ui.toast(t('saved'), 'ok');
        renderQuotationDetail(el, { id });
      },
    });
  });
  el.querySelector('#upQ')?.addEventListener('click', () => ui.attachFiles({
    entityType: 'quotation', entityId: id,
    onDone: async (filesToUpload) => { await uploadFiles('quotation', id, filesToUpload); renderQuotationDetail(el, { id }); },
  }));
  el.querySelectorAll('[data-dl]').forEach((b) => b.addEventListener('click', async () => {
    const f = files.find((x) => x.id === b.dataset.dl);
    try { await storage.download(f.storage_path, f.file_name); } catch (e) { ui.toast(e.message, 'err'); }
  }));
}

/* ============================== SUPPLIERS ============================== */
export async function renderSuppliers(el, params) {
  let search = '';
  const draw = async () => {
    const opts = { columns: 'id,name,country,email,website,phone,status,is_active', order: 'name.asc' };
    if (search) opts.or = `(name.ilike.*${search}*,country.ilike.*${search}*,email.ilike.*${search}*)`;
    const rows = await db.select('suppliers', opts);
    const projects = await db.select('projects', { columns: 'supplier_id', filter: { archived_at: 'is.null' } });
    const counts = {};
    projects.forEach((p) => { if (p.supplier_id) counts[p.supplier_id] = (counts[p.supplier_id] || 0) + 1; });
    el.innerHTML = `${pageHead(t('suppliers_title'), `${rows.length}`, canWrite() ? `<button class="btn primary" id="newS">＋ ${ui.esc(t('supplier_new'))}</button>` : '')}
      <section class="card">
        <div class="toolbar"><input type="search" id="q" placeholder="${ui.esc(t('search'))}…" value="${ui.esc(search)}"></div>
        ${ui.table({
          columns: [
            { label: t('name'), render: (r) => `<div class="cell-main">${ui.esc(r.name)}</div><div class="cell-sub">${ui.esc(r.website || '')}</div>` },
            { label: t('country'), render: (r) => ui.esc(r.country || '—') },
            { label: t('email'), hideSm: true, render: (r) => ui.esc(r.email || '—') },
            { label: t('projects_linked'), align: 'num', render: (r) => counts[r.id] || 0 },
          ], rows,
        })}
      </section>`;
    el.querySelector('#q').addEventListener('input', ui.debounce((e) => { search = e.target.value.trim(); draw(); }, 350));
    ui.bindTable(el, (i) => { location.hash = `#/suppliers/${rows[i].id}`; });
    el.querySelector('#newS')?.addEventListener('click', () => supplierForm(null, draw));
  };
  await draw();
}

export async function supplierForm(supplier, onSaved) {
  const isNew = !supplier;
  ui.formDialog({
    title: isNew ? t('supplier_new') : `${t('edit')} · ${supplier.name}`,
    fields: [
      { name: 'name', label: t('name'), required: true },
      { name: 'country', label: t('country') },
      { name: 'website', label: t('website') },
      { name: 'email', label: t('email') },
      { name: 'phone', label: t('phone') },
      { name: 'brands', label: t('brands') },
      { name: 'machines', label: t('machine_category') },
      { name: 'address1', label: t('address') },
      { name: 'commercial_notes', label: t('commercial_notes'), type: 'textarea' },
      { name: 'technical_notes', label: t('technical_notes'), type: 'textarea' },
      { name: 'notes', label: t('notes'), type: 'textarea' },
    ], values: supplier || {}, size: 'lg',
    onSubmit: async (d) => {
      if (isNew) await db.insert('suppliers', d); else await db.update('suppliers', supplier.id, d);
      ui.toast(t('saved'), 'ok');
      onSaved && onSaved();
    },
  });
}

export async function renderSupplierDetail(el, { id }) {
  const s = await db.one('suppliers', id);
  if (!s) { el.innerHTML = ui.emptyState(t('no_results')); return; }
  const [contacts, projects, quotes] = await Promise.all([
    db.select('supplier_contacts', { filter: { supplier_id: `eq.${id}` } }),
    db.select('projects', { filter: { supplier_id: `eq.${id}` }, order: 'created_at.desc' }),
    db.select('quotations', { filter: { supplier_id: `eq.${id}` }, order: 'created_at.desc' }),
  ]);
  const won = projects.filter((p) => ['Closed – Won', 'Order Won', 'Under Execution', 'Delivered'].includes(p.stage));
  el.innerHTML = `${pageHead(s.name, ui.esc([s.country, s.website].filter(Boolean).join(' · ')),
    `${canWrite() ? `<button class="btn" id="editS">${ui.esc(t('edit'))}</button>` : ''}`,
    `<a href="#/suppliers">${ui.esc(t('suppliers_title'))}</a>`)}
    <div class="kpis" style="margin-bottom:16px">
      ${ui.kpi(t('projects_linked'), ui.fmtNum(projects.length))}
      ${ui.kpi(t('kpi_won'), ui.fmtNum(won.length), '', 'green')}
      ${ui.kpi(t('quotations_title'), ui.fmtNum(quotes.length))}
      ${ui.kpi(t('supplier_contacts'), ui.fmtNum(contacts.length))}
    </div>
    <div class="grid side">
      <div>${ui.card(t('projects_linked'), projects.length ? ui.table({
        columns: [
          { label: t('project_code'), render: (r) => `<a class="mono" href="#/projects/${r.id}">${ui.esc(r.project_code)}</a>` },
          { label: t('client'), render: (r) => ui.esc(clientName(r.customer_id)) },
          { label: t('stage'), render: (r) => ui.badge(r.stage, ui.stageTone(r.stage)) },
          { label: t('value'), align: 'num', render: (r) => ui.fmtMoney(r.expected_value, r.currency) },
        ], rows: projects,
      }) : ui.emptyState(t('no_results')))}</div>
      <div>
        ${ui.card(t('overview'), `<div class="kv-list">
          <div><span>${ui.esc(t('country'))}</span><b>${ui.esc(s.country || '—')}</b></div>
          <div><span>${ui.esc(t('email'))}</span><b>${ui.esc(s.email || '—')}</b></div>
          <div><span>${ui.esc(t('phone'))}</span><b>${ui.esc(s.phone || '—')}</b></div>
          <div><span>${ui.esc(t('website'))}</span><b>${s.website ? `<a href="${ui.esc(s.website)}" target="_blank" rel="noopener">↗</a>` : '—'}</b></div>
          <div><span>${ui.esc(t('brands'))}</span><b>${ui.esc(s.brands || '—')}</b></div>
          <div><span>${ui.esc(t('machine_category'))}</span><b>${ui.esc(s.machines || '—')}</b></div>
        </div>`)}
        ${ui.card(t('supplier_contacts'), contacts.length ? contacts.map((c) => `<div class="file-row"><span class="ficon">☺</span><div>${ui.esc(c.name)}<div class="fmeta">${ui.esc(c.job_title || '')} · ${ui.esc(c.email || c.phone || '')}</div></div></div>`).join('') : ui.emptyState(t('no_results')))}
      </div>
    </div>`;
  el.querySelector('#editS')?.addEventListener('click', () => supplierForm(s, () => renderSupplierDetail(el, { id })));
}

/* ============================== MACHINES ============================== */
export async function renderMachines(el) {
  const rows = await db.select('machines', { order: 'name.asc' });
  const cats = state.refs.categories;
  el.innerHTML = `${pageHead(t('machines_title'), `${rows.length}`, canWrite() ? `<button class="btn primary" id="newM">＋ ${ui.esc(t('machine_new'))}</button>` : '')}
    <div class="grid c2">
      ${cats.map((c) => {
        const items = rows.filter((m) => m.category_id === c.id);
        return ui.card(c.name, items.length ? `<ul class="plain-list">${items.map((m) => `<li><b>${ui.esc(m.name)}</b>${m.model ? ' · ' + ui.esc(m.model) : ''}${m.manufacturer ? ' · ' + ui.esc(m.manufacturer) : ''}${m.supplier_id ? ' · ' + ui.esc(supplierName(m.supplier_id)) : ''}</li>`).join('')}</ul>` : `<p class="muted small">—</p>`);
      }).join('')}
    </div>`;
  el.querySelector('#newM')?.addEventListener('click', () => {
    ui.formDialog({
      title: t('machine_new'), size: 'lg',
      fields: [
        { name: 'name', label: t('name'), required: true },
        { name: 'category_id', label: t('machine_category'), type: 'select', options: [{ value: '', label: '—' }, ...cats.map((c) => ({ value: c.id, label: c.name }))] },
        { name: 'manufacturer', label: t('manufacturer') },
        { name: 'model', label: t('model') },
        { name: 'supplier_id', label: t('supplier'), type: 'select', options: supplierOptions() },
        { name: 'application', label: t('application') },
        { name: 'capacity', label: t('capacity') },
        { name: 'specs', label: t('specs'), type: 'textarea' },
      ],
      onSubmit: async (d) => {
        if (!d.category_id) d.category_id = null;
        if (!d.supplier_id) d.supplier_id = null;
        await db.insert('machines', d);
        ui.toast(t('saved'), 'ok');
        renderMachines(el);
      },
    });
  });
}

/* ============================== DOCUMENTS ============================== */
export async function renderDocuments(el) {
  const files = await db.select('attachments', { order: 'created_at.desc', limit: 200 });
  const entityLabel = { customer: t('client'), project: t('project'), visit: t('nav_visits'), quotation: t('quotation_new'), supplier: t('supplier') };
  el.innerHTML = `${pageHead(t('documents_title'), `${files.length}`,
    canWrite() ? `<button class="btn primary" id="upDoc">＋ ${ui.esc(t('upload'))}</button>` : '')}
    <section class="card">${files.length ? `<div class="card-body">${files.map((f) => `<div class="file-row"><span class="ficon">▣</span>
      <div><div>${ui.esc(f.file_name)}</div><div class="fmeta">${ui.esc(entityLabel[f.entity_type] || f.entity_type)} · ${Math.round((f.byte_size || 0) / 1024)} KB · ${ui.fmtDate(f.created_at)}</div></div>
      <div class="factions"><button class="btn sm ghost" data-dl="${f.id}">↓</button></div></div>`).join('')}</div>` : ui.emptyState(t('no_results'))}</section>`;
  el.querySelector('#upDoc')?.addEventListener('click', () => {
    ui.modal({
      title: t('upload'), size: 'sm',
      body: `<div class="field"><label>${ui.esc(t('project'))}</label><input id="docProj" placeholder="project UUID"></div>
        <p class="muted small">${ui.esc(t('attachments'))} → ${ui.esc(t('project'))}</p>`,
      actions: [{ label: t('close'), kind: 'ghost' }],
    });
  });
  el.querySelectorAll('[data-dl]').forEach((b) => b.addEventListener('click', async () => {
    const f = files.find((x) => x.id === b.dataset.dl);
    try { await storage.download(f.storage_path, f.file_name); } catch (e) { ui.toast(e.message, 'err'); }
  }));
}
