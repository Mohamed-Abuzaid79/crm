// screens/ops.js — visits (with printable report), follow-ups, daily activities, calendar & tasks.
import { db, rpc } from '../api.js?v=21';
import { t } from '../i18n.js?v=21';
import * as ui from '../ui.js?v=21';
import { toCSV, toExcel } from '../export.js?v=21';
import { state, canWrite, me, clientName, userName, userOptions, clientOptions, stageInfo, company } from '../store.js?v=21';
import { pageHead } from './dashboard.js?v=21';
import { uploadFiles } from './crm.js?v=21';

const PAGE = 25;

/* ============================== VISITS ============================== */
export async function renderVisits(el) {
  let page = 1; let search = ''; let status = '';
  const draw = async () => {
    const opts = { columns: 'id,visit_date,visit_time,customer_id,contact_name,purpose,visit_type,visit_status,responsible_id,next_follow_up,summary', order: 'visit_date.desc', limit: PAGE, offset: (page - 1) * PAGE, count: true };
    if (status) opts.filter = { visit_status: `eq.${status}` };
    if (search) opts.or = `(purpose.ilike.*${search}*,summary.ilike.*${search}*,contact_name.ilike.*${search}*)`;
    const { rows, count } = await db.select('visits', opts);
    el.innerHTML = `${pageHead(t('visits_title'), `${count || 0} ${t('rows')}`,
      `${canWrite() ? `<button class="btn primary" id="newVisit">＋ ${ui.esc(t('visit_new'))}</button>` : ''}
       <button class="btn" id="expXls">${ui.esc(t('excel'))}</button>`)}
      <section class="card">
        <div class="toolbar">
          <input type="search" id="q" placeholder="${ui.esc(t('search'))}…" value="${ui.esc(search)}">
          <select id="st"><option value="">${ui.esc(t('status'))}: ${ui.esc(t('all'))}</option>${['Planned', 'Completed', 'Cancelled'].map((s) => `<option ${s === status ? 'selected' : ''}>${s}</option>`).join('')}</select>
        </div>
        ${ui.table({
          columns: [
            { label: t('visit_date'), render: (r) => `<div class="cell-main">${ui.fmtDate(r.visit_date)}</div><div class="cell-sub">${ui.esc(r.visit_time || '')}</div>` },
            { label: t('client'), render: (r) => `<a href="#/clients/${r.customer_id}">${ui.esc(clientName(r.customer_id))}</a>` },
            { label: t('visit_purpose'), render: (r) => ui.esc(r.purpose || '—') },
            { label: t('owner'), hideSm: true, render: (r) => ui.esc(r.responsible_id ? userName(r.responsible_id) : '—') },
            { label: t('next_followup'), hideSm: true, render: (r) => ui.fmtDate(r.next_follow_up) },
            { label: t('status'), render: (r) => ui.badge(r.visit_status, r.visit_status === 'Completed' ? 'green' : r.visit_status === 'Cancelled' ? 'red' : 'amber') },
          ], rows,
        })}
        ${ui.pager({ page, pageSize: PAGE, count })}
      </section>`;
    el.querySelector('#q').addEventListener('input', ui.debounce((e) => { search = e.target.value.trim(); page = 1; draw(); }, 350));
    el.querySelector('#st').addEventListener('change', (e) => { status = e.target.value; page = 1; draw(); });
    el.querySelectorAll('.pager [data-page]').forEach((b) => b.addEventListener('click', () => { page = Number(b.dataset.page); draw(); }));
    ui.bindTable(el, (i) => { location.hash = `#/visits/${rows[i].id}`; });
    el.querySelector('#newVisit')?.addEventListener('click', () => { location.hash = '#/visits/new'; });
    el.querySelector('#expXls')?.addEventListener('click', async () => {
      const all = await db.select('visits', { order: 'visit_date.desc' });
      toExcel(all, [
        { key: 'visit_date', label: 'Date' }, { key: 'visit_time', label: 'Time' },
        { key: 'contact_name', label: 'Contact' }, { key: 'purpose', label: 'Purpose' },
        { key: 'visit_type', label: 'Type' }, { key: 'visit_status', label: 'Status' },
        { key: 'summary', label: 'Summary' }, { key: 'next_follow_up', label: 'Next follow-up' },
      ], 'visits.xls', 'Visits');
    });
  };
  await draw();
}

export async function renderVisitForm(el, { id }) {
  const isNew = !id;
  const visit = isNew ? { visit_date: ui.today(), visit_status: 'Completed', visit_type: 'Visit', responsible_id: me().id } : await db.one('visits', id);
  if (!visit) { el.innerHTML = ui.emptyState(t('no_results')); return; }
  const [participants, files] = isNew ? [[], []] : await Promise.all([
    db.select('visit_participants', { filter: { visit_id: `eq.${id}` } }),
    db.select('attachments', { filter: { entity_type: 'eq.visit', entity_id: `eq.${id}` }, order: 'created_at.desc' }),
  ]);
  const ro = !canWrite() ? 'disabled' : '';

  el.innerHTML = `${pageHead(isNew ? t('visit_new') : `${t('visit_report')} · ${ui.fmtDate(visit.visit_date)}`,
    isNew ? '' : ui.esc(clientName(visit.customer_id)),
    `${!isNew ? `<button class="btn gold" id="printReport">${ui.esc(t('print_pdf'))}</button>` : ''}
     ${!isNew && canWrite() ? `<button class="btn" id="saveVisit">${ui.esc(t('save_changes'))}</button>` : ''}
     ${isNew && canWrite() ? `<button class="btn primary" id="saveVisit">${ui.esc(t('save'))}</button>` : ''}`,
    `<a href="#/visits">${ui.esc(t('visits_title'))}</a>`)}

    <form id="visitForm" class="grid side">
      <div>
        ${ui.card(t('visit_purpose'), `<div class="form-grid">
          ${ui.field({ name: 'customer_id', label: t('client'), type: 'select', required: true, options: clientOptions(), value: visit.customer_id || '' })}
          ${ui.field({ name: 'contact_name', label: t('contact'), value: visit.contact_name || '' })}
          ${ui.field({ name: 'contact_title', label: t('job_title'), value: visit.contact_title || '' })}
          ${ui.field({ name: 'contact_phone', label: t('mobile'), value: visit.contact_phone || '' })}
          ${ui.field({ name: 'contact_email', label: t('email'), value: visit.contact_email || '' })}
          ${ui.field({ name: 'address', label: t('address'), value: visit.address || '' })}
          ${ui.field({ name: 'location', label: 'Google Maps', value: visit.location || '', placeholder: 'https://maps.google.com/…' })}
          ${ui.field({ name: 'visit_date', label: t('visit_date'), type: 'date', required: true, value: visit.visit_date || '' })}
          ${ui.field({ name: 'visit_time', label: t('visit_time'), type: 'time', value: (visit.visit_time || '').slice(0, 5) })}
          ${ui.field({ name: 'responsible_id', label: t('owner'), type: 'select', options: userOptions(), value: visit.responsible_id || '' })}
          ${ui.field({ name: 'visit_type', label: t('visit_type'), type: 'select', options: ['Visit', 'Meeting', 'Technical discussion', 'Site survey', 'Installation', 'Other'], value: visit.visit_type || 'Visit' })}
          ${ui.field({ name: 'visit_status', label: t('visit_status'), type: 'select', options: ['Planned', 'Completed', 'Cancelled'], value: visit.visit_status || 'Completed' })}
          ${ui.field({ name: 'purpose', label: t('visit_purpose'), value: visit.purpose || '' })}
        </div>`)}
        ${ui.card(t('meeting_summary'), `<div class="form-grid one">
          ${ui.field({ name: 'summary', label: t('meeting_summary'), type: 'textarea', rows: 4, value: visit.summary || '' })}
          ${ui.field({ name: 'requirements', label: t('customer_requirements'), type: 'textarea', rows: 3, value: visit.requirements || '' })}
          ${ui.field({ name: 'technical_notes', label: t('technical_discussion'), type: 'textarea', rows: 3, value: visit.technical_notes || '' })}
          ${ui.field({ name: 'commercial_notes', label: t('commercial_discussion'), type: 'textarea', rows: 3, value: visit.commercial_notes || '' })}
          ${ui.field({ name: 'machines_discussed', label: t('machines_discussed'), value: visit.machines_discussed || '' })}
          ${ui.field({ name: 'production_capacity', label: t('production_capacity'), value: visit.production_capacity || '' })}
          ${ui.field({ name: 'customer_problems', label: t('customer_problems'), type: 'textarea', rows: 2, value: visit.customer_problems || '' })}
          ${ui.field({ name: 'competitor', label: t('competitors_discussed'), value: visit.competitor || '' })}
          ${ui.field({ name: 'feedback', label: t('customer_feedback'), type: 'textarea', rows: 2, value: visit.feedback || '' })}
          ${ui.field({ name: 'agreed_actions', label: t('agreed_actions'), type: 'textarea', rows: 2, value: visit.agreed_actions || '' })}
          ${ui.field({ name: 'next_steps', label: t('next_steps'), type: 'textarea', rows: 2, value: visit.next_steps || '' })}
          ${ui.field({ name: 'next_follow_up', label: t('next_followup'), type: 'date', value: visit.next_follow_up || '' })}
          ${ui.field({ name: 'internal_notes', label: t('internal_notes'), type: 'textarea', rows: 2, value: visit.internal_notes || '' })}
        </div>`)}
      </div>
      <div>
        ${ui.card(t('participants'), `<div id="partList">${participants.length ? participants.map((p) => `<div class="file-row"><span class="ficon">☺</span><div>${ui.esc(p.name)}<div class="fmeta">${ui.esc(p.role || '')} · ${ui.esc(p.side || '')}</div></div></div>`).join('') : `<p class="muted small">—</p>`}</div>
          ${canWrite() ? `<button type="button" class="btn sm" id="addPart">＋ ${ui.esc(t('participants'))}</button>` : ''}`)}
        <div style="height:16px"></div>
        ${ui.card(t('business_card'), `${files.length ? files.map((f) => `<div class="file-row"><span class="ficon">▣</span><div>${ui.esc(f.file_name)}<div class="fmeta">${Math.round((f.byte_size || 0) / 1024)} KB</div></div><div class="factions"><button type="button" class="btn sm ghost" data-dl="${f.id}">${ui.esc(t('export'))}</button></div></div>`).join('') : `<p class="muted small">—</p>`}
          ${canWrite() ? `<div class="btn-row" style="margin-top:8px"><button type="button" class="btn sm" id="addCard">📷 ${ui.esc(t('upload'))}</button></div>` : ''}`)}
        ${!isNew ? ui.card(t('attachments'), files.length ? `${files.length}` : '—') : ''}
      </div>
    </form>`;

  const form = el.querySelector('#visitForm');
  const collect = () => {
    const data = {};
    form.querySelectorAll('[name]').forEach((inp) => { data[inp.name] = inp.value === '' ? null : inp.value; });
    return data;
  };
  const save = async (extraFiles) => {
    const data = collect();
    if (!data.customer_id) { ui.toast(t('required') + ': ' + t('client'), 'err'); return; }
    if (isNew) {
      data.prepared_by = me().id;
      const row = await db.insert('visits', data);
      if (extraFiles && extraFiles.length) await uploadFiles('visit', row.id, extraFiles, 'business card');
      if (data.next_follow_up) {
        await db.insert('follow_ups', { customer_id: data.customer_id, type: 'Site Visit', direction: 'Outbound', subject: data.purpose || 'Visit follow-up', due_date: data.next_follow_up, responsible_id: data.responsible_id, status: 'Open', created_by: me().id });
      }
      ui.toast(t('created'), 'ok');
      location.hash = `#/visits/${row.id}`;
    } else {
      await db.update('visits', id, data);
      if (extraFiles && extraFiles.length) await uploadFiles('visit', id, extraFiles, 'business card');
      ui.toast(t('saved'), 'ok');
      renderVisitForm(el, { id });
    }
  };
  el.querySelector('#saveVisit')?.addEventListener('click', (e) => { e.preventDefault(); save(); });
  let pending = [];
  el.querySelector('#addCard')?.addEventListener('click', () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*,.pdf'; input.capture = 'environment'; input.multiple = true;
    input.onchange = async () => {
      const files = Array.from(input.files);
      if (isNew) { pending = files; ui.toast(files.length + ' · ' + t('upload'), 'ok'); }
      else { await uploadFiles('visit', id, files, 'business card'); renderVisitForm(el, { id }); }
    };
    input.click();
  });
  el.querySelector('#addPart')?.addEventListener('click', async () => {
    ui.formDialog({
      title: t('participants'), size: 'sm',
      fields: [{ name: 'name', label: t('name'), required: true }, { name: 'role', label: t('job_title') },
               { name: 'side', label: t('type'), type: 'select', options: ['us', 'customer', 'supplier', 'other'] }],
      onSubmit: async (d) => {
        if (isNew) { ui.toast(t('save') + ' ' + t('visit_new'), 'warn'); return; }
        await db.insert('visit_participants', { ...d, visit_id: id });
        renderVisitForm(el, { id });
      },
    });
  });
  el.querySelectorAll('[data-dl]').forEach((btn) => btn.addEventListener('click', async () => {
    const f = files.find((x) => x.id === btn.dataset.dl);
    const { storage } = await import('../api.js');
    try { await storage.download(f.storage_path, f.file_name); } catch (e) { ui.toast(e.message, 'err'); }
  }));
  el.querySelector('#printReport')?.addEventListener('click', async () => {
    const data = collect();
    const co = company();
    const rowsPeople = [[data.contact_name, data.contact_title, data.contact_phone, data.contact_email]]
      .concat(participants.filter((p) => p.side === 'customer').map((p) => [p.name, p.role, '', '']))
      .filter((r) => r[0]);
    const html = `
      <div class="doc-head">
        <div><div class="doc-brand">MB ENGINEERING <span>– MEPiX</span></div>
        <div style="font-size:10px;color:#5a6a7a;margin-top:3px">${ui.esc(co.address || '')}<br>${ui.esc(co.phone || '')} · ${ui.esc(co.email || '')}${co.tax_no ? ' · Tax reg. ' + ui.esc(co.tax_no) : ''}</div></div>
        <div class="doc-meta"><b>VISIT REPORT</b><br>${ui.fmtDate(data.visit_date)}${data.visit_time ? ' · ' + data.visit_time : ''}<br>${ui.esc(visit.report_no || '')}</div>
      </div>
      <h1>${ui.esc(clientName(data.customer_id))}</h1>
      <div class="kv">
        <div><b>Site / address:</b> ${ui.esc(data.address || '—')}</div>
        <div><b>Purpose:</b> ${ui.esc(data.purpose || '—')}</div>
        <div><b>Visit type:</b> ${ui.esc(data.visit_type || '—')}</div>
        <div><b>Responsible:</b> ${ui.esc(data.responsible_id ? userName(data.responsible_id) : '—')}</div>
      </div>
      <h2>People met</h2>
      <table><thead><tr><th>Name</th><th>Title</th><th>Mobile</th><th>Email</th></tr></thead>
      <tbody>${rowsPeople.map((r) => `<tr><td>${ui.esc(r[0] || '')}</td><td>${ui.esc(r[1] || '')}</td><td>${ui.esc(r[2] || '')}</td><td>${ui.esc(r[3] || '')}</td></tr>`).join('') || '<tr><td colspan="4">—</td></tr>'}</tbody></table>
      ${[['Meeting summary', data.summary], ['Customer requirements', data.requirements], ['Technical discussion', data.technical_notes],
         ['Commercial discussion', data.commercial_notes], ['Machines discussed', data.machines_discussed], ['Production capacity', data.production_capacity],
         ['Customer problems', data.customer_problems], ['Competitors discussed', data.competitor], ['Customer feedback', data.feedback],
         ['Agreed actions', data.agreed_actions], ['Next steps', data.next_steps]]
        .filter(([, v]) => v).map(([k, v]) => `<h2>${k}</h2><p style="white-space:pre-wrap">${ui.esc(v)}</p>`).join('')}
      ${data.next_follow_up ? `<h2>Next follow-up</h2><p>${ui.fmtDate(data.next_follow_up)}</p>` : ''}
      <div class="doc-foot"><span>Prepared by: ${ui.esc(userName(data.responsible_id || me().id))}</span><span>${ui.fmtDate(ui.today())}</span></div>`;
    ui.printHtml(html, `Visit report ${ui.fmtDate(data.visit_date)}`);
  });
}

/* ============================== FOLLOW-UPS ============================== */
export async function renderFollowUps(el, params) {
  let tab = params.tab || 'today';
  const all = await db.select('follow_ups', { order: 'due_date.asc' });
  const today = ui.today();
  const pending = all.filter((f) => f.status !== 'Completed' && f.status !== 'Cancelled');
  const sets = {
    today: pending.filter((f) => f.due_date === today),
    overdue: pending.filter((f) => f.due_date && f.due_date < today),
    upcoming: pending.filter((f) => f.due_date && f.due_date > today),
    noresult: all.filter((f) => f.status === 'Completed' && !f.result),
    all,
  };
  const rows = sets[tab] || sets.today;
  el.innerHTML = `${pageHead(t('followups_title'), `${pending.length} ${t('open')}`,
    `${canWrite() ? `<button class="btn primary" id="newFu">＋ ${ui.esc(t('followup_new'))}</button>` : ''}`)}
    ${ui.tabs([
      { key: 'today', label: t('due_today'), count: sets.today.length },
      { key: 'overdue', label: t('overdue'), count: sets.overdue.length },
      { key: 'upcoming', label: t('next'), count: sets.upcoming.length },
      { key: 'noresult', label: t('without_result'), count: sets.noresult.length },
      { key: 'all', label: t('all'), count: all.length },
    ], tab, 'fu')}
    <section class="card">${ui.table({
      columns: [
        { label: t('due_date'), render: (r) => `<span class="${r.due_date && r.due_date < today && r.status !== 'Completed' ? 'badge badge-red' : ''}">${ui.fmtDate(r.due_date)}</span>` },
        { label: t('type'), render: (r) => ui.esc(r.type) },
        { label: t('meeting_summary'), render: (r) => `<div class="cell-main">${ui.esc(r.subject || '—')}</div><div class="cell-sub">${ui.esc(r.description || '')}</div>` },
        { label: t('client'), hideSm: true, render: (r) => ui.esc(r.customer_id ? clientName(r.customer_id) : '—') },
        { label: t('owner'), hideSm: true, render: (r) => ui.esc(r.responsible_id ? userName(r.responsible_id) : '—') },
        { label: t('status'), render: (r) => ui.badge(r.status, r.status === 'Completed' ? 'green' : r.status === 'Cancelled' ? 'neutral' : 'amber') },
        { label: '', align: 'num', render: (r) => canWrite() && r.status !== 'Completed' ? `<button class="btn sm ghost" data-done="${r.id}">✓</button>` : '' },
      ], rows,
    })}</section>`;
  el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { location.hash = `#/followups?tab=${b.dataset.tab}`; }));
  el.querySelector('#newFu')?.addEventListener('click', () => followUpForm(params.project || null, () => renderFollowUps(el, { tab })));
  el.querySelectorAll('[data-done]').forEach((b) => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    const fu = all.find((f) => f.id === b.dataset.done);
    ui.formDialog({
      title: t('complete_followup'), size: 'sm',
      fields: [
        { name: 'result', label: t('result'), type: 'textarea', required: true },
        { name: 'next_date', label: t('next_followup'), type: 'date', value: ui.addDays(today, 7) },
        { name: 'next_action', label: t('next_action') },
      ],
      onSubmit: async (d) => {
        await db.update('follow_ups', fu.id, { status: 'Completed', result: d.result, completed_at: new Date().toISOString(), next_date: d.next_date || null, next_action: d.next_action || null });
        if (d.next_date) {
          await db.insert('follow_ups', { project_id: fu.project_id, customer_id: fu.customer_id, type: fu.type, direction: 'Outbound', subject: d.next_action || fu.subject, due_date: d.next_date, responsible_id: fu.responsible_id || me().id, status: 'Open', created_by: me().id });
          if (fu.project_id) await db.update('projects', fu.project_id, { next_follow_up_date: d.next_date, next_action: d.next_action || null }).catch(() => {});
        }
        await rpc('refresh_health', {}).catch(() => {});
        ui.toast(t('saved'), 'ok');
        renderFollowUps(el, { tab });
      },
    });
  }));
  if (params.new === '1' && canWrite()) { history.replaceState(null, '', '#/followups'); followUpForm(params.project || null, () => renderFollowUps(el, { tab })); }
}

export async function followUpForm(projectId, onSaved) {
  const projects = await db.select('projects', { columns: 'id,project_code,name,customer_id', filter: { archived_at: 'is.null' }, order: 'project_code.desc', limit: 300 });
  ui.formDialog({
    title: t('followup_new'), size: 'lg',
    fields: [
      { name: 'project_id', label: t('project'), type: 'select', options: [{ value: '', label: '—' }, ...projects.map((p) => ({ value: p.id, label: `${p.project_code} · ${p.name || ''}` }))], value: projectId || '' },
      { name: 'type', label: t('type'), type: 'select', options: ['Call', 'Email', 'Meeting', 'Site Visit', 'Technical Clarification', 'Quotation Follow-up', 'Negotiation', 'Internal'] },
      { name: 'subject', label: t('meeting_summary'), required: true },
      { name: 'description', label: t('description'), type: 'textarea' },
      { name: 'due_date', label: t('due_date'), type: 'date', required: true, value: ui.today() },
      { name: 'responsible_id', label: t('owner'), type: 'select', options: userOptions(), value: me().id },
      { name: 'expected_response', label: t('expected_response') },
      { name: 'status', label: t('status'), type: 'select', options: ['Open', 'In Progress', 'Waiting Customer', 'Waiting Supplier', 'Waiting Internal'] },
    ],
    onSubmit: async (d) => {
      if (!d.project_id) d.project_id = null;
      const proj = d.project_id ? projects.find((p) => p.id === d.project_id) : null;
      await db.insert('follow_ups', { ...d, customer_id: proj ? proj.customer_id : null, direction: 'Outbound', created_by: me().id });
      if (d.project_id && d.due_date) await db.update('projects', d.project_id, { next_follow_up_date: d.due_date, next_action: d.subject }).catch(() => {});
      ui.toast(t('created'), 'ok');
      onSaved && onSaved();
    },
  });
}

/* ============================== ACTIVITIES ============================== */
export async function renderActivities(el, params) {
  let type = ''; let user = '';
  const draw = async () => {
    const filter = {};
    if (type) filter.type = `eq.${type}`;
    if (user) filter.user_id = `eq.${user}`;
    const rows = await db.select('activities', { filter, order: 'occurred_at.desc', limit: 200 });
    el.innerHTML = `${pageHead(t('activities_title'), `${rows.length}`,
      `${canWrite() ? `<button class="btn primary" id="newAct">＋ ${ui.esc(t('activity_new'))}</button>` : ''}
       <button class="btn" id="expXls">${ui.esc(t('excel'))}</button>`)}
      <section class="card">
        <div class="toolbar">
          <select id="fType"><option value="">${ui.esc(t('activity_type'))}: ${ui.esc(t('all'))}</option>${['New Project Created', 'Project Updated', 'Stage Changed', 'Customer Visit', 'Customer Call', 'Email Communication', 'WhatsApp Communication', 'Quotation Created', 'Quotation Sent', 'Follow-up Logged', 'Follow-up Completed', 'Supplier Communication', 'Meeting', 'Order Won', 'Other Business Activity'].map((s) => `<option ${s === type ? 'selected' : ''}>${s}</option>`).join('')}</select>
          <select id="fUser"><option value="">${ui.esc(t('employee'))}: ${ui.esc(t('all'))}</option>${userOptions().map((o) => `<option value="${o.value}" ${o.value === user ? 'selected' : ''}>${ui.esc(o.label)}</option>`).join('')}</select>
        </div>
        ${ui.table({
          columns: [
            { label: t('date'), render: (r) => `<div class="cell-main">${ui.fmtDate(r.occurred_at)}</div><div class="cell-sub">${new Date(r.occurred_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>` },
            { label: t('activity_type'), render: (r) => ui.badge(r.type, r.source === 'manual' ? 'gold' : 'neutral') },
            { label: t('description'), render: (r) => `<div class="cell-main">${ui.esc(r.subject || '—')}</div><div class="cell-sub">${ui.esc(r.description || '')}</div>` },
            { label: t('employee'), hideSm: true, render: (r) => ui.esc(userName(r.user_id)) },
            { label: t('next_action'), hideSm: true, render: (r) => ui.esc(r.next_action || '—') },
          ], rows,
        })}
      </section>`;
    el.querySelector('#fType').addEventListener('change', (e) => { type = e.target.value; draw(); });
    el.querySelector('#fUser').addEventListener('change', (e) => { user = e.target.value; draw(); });
    el.querySelector('#newAct')?.addEventListener('click', () => activityForm(draw));
    el.querySelector('#expXls')?.addEventListener('click', async () => {
      const all = await db.select('activities', { order: 'occurred_at.desc' });
      toExcel(all, [{ key: 'occurred_at', label: 'When' }, { key: 'type', label: 'Type' }, { key: 'subject', label: 'Subject' }, { key: 'description', label: 'Description' }, { key: 'result', label: 'Result' }, { key: 'next_action', label: 'Next action' }], 'activities.xls', 'Activities');
    });
    if (params.new === '1' && canWrite()) { history.replaceState(null, '', '#/activities'); activityForm(draw); }
  };
  await draw();
}

export async function activityForm(onSaved) {
  const projects = await db.select('projects', { columns: 'id,project_code,name,customer_id', filter: { archived_at: 'is.null' }, order: 'project_code.desc', limit: 300 });
  ui.formDialog({
    title: t('activity_new'), size: 'lg',
    fields: [
      { name: 'type', label: t('activity_type'), type: 'select', options: ['Customer Call', 'Email Communication', 'WhatsApp Communication', 'Meeting', 'Supplier Communication', 'Order Won', 'Other Business Activity'] },
      { name: 'occurred_at', label: t('activity_time'), type: 'datetime-local', value: new Date().toISOString().slice(0, 16) },
      { name: 'project_id', label: t('project'), type: 'select', options: [{ value: '', label: '—' }, ...projects.map((p) => ({ value: p.id, label: `${p.project_code} · ${p.name || ''}` }))] },
      { name: 'subject', label: t('meeting_summary'), required: true },
      { name: 'description', label: t('description'), type: 'textarea' },
      { name: 'result', label: t('result') },
      { name: 'next_action', label: t('next_action') },
      { name: 'next_action_date', label: t('next_followup'), type: 'date' },
    ],
    onSubmit: async (d) => {
      const proj = d.project_id ? projects.find((p) => p.id === d.project_id) : null;
      await db.insert('activities', {
        ...d, project_id: d.project_id || null, customer_id: proj ? proj.customer_id : null,
        source: 'manual', user_id: me().id, occurred_at: d.occurred_at ? new Date(d.occurred_at).toISOString() : new Date().toISOString(),
      });
      ui.toast(t('created'), 'ok');
      onSaved && onSaved();
    },
  });
}

/* ============================== CALENDAR & TASKS ============================== */
export async function renderCalendar(el) {
  const [visits, followups, tasks, quotes] = await Promise.all([
    db.select('visits', { columns: 'id,visit_date,visit_status,customer_id,purpose,responsible_id' }),
    db.select('follow_ups', { columns: 'id,due_date,subject,type,status,responsible_id' }),
    db.select('tasks', { order: 'due_date.asc' }),
    db.select('quotations', { columns: 'id,number,expiry_date,status,project_id' }),
  ]);
  const monthCursor = new Date(); monthCursor.setDate(1);
  let offset = 0;
  const draw = () => {
    const start = new Date(monthCursor); start.setMonth(start.getMonth() + offset);
    const y = start.getFullYear(); const m = start.getMonth();
    const first = new Date(y, m, 1); const last = new Date(y, m + 1, 0);
    const startDow = first.getDay();
    const cells = [];
    for (let i = 0; i < startDow; i++) cells.push(null);
    for (let d = 1; d <= last.getDate(); d++) cells.push(new Date(y, m, d));
    const iso = (d) => d.toISOString().slice(0, 10);
    const eventsFor = (d) => {
      const day = iso(d);
      return [
        ...visits.filter((v) => v.visit_date === day).map((v) => ({ kind: 'visit', label: v.purpose || clientName(v.customer_id), id: v.id })),
        ...followups.filter((f) => f.due_date === day && f.status !== 'Completed').map((f) => ({ kind: 'followup', label: f.subject || f.type, id: f.id })),
        ...tasks.filter((x) => x.due_date === day).map((x) => ({ kind: 'task', label: x.title, id: x.id })),
        ...quotes.filter((q) => q.expiry_date === day).map((q) => ({ kind: 'quote', label: q.number, id: q.id })),
      ];
    };
    el.innerHTML = `${pageHead(t('calendar_title'), start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      `<button class="btn" id="prevM">‹</button><button class="btn" id="nextM">›</button>
       ${canWrite() ? `<button class="btn primary" id="newTask">＋ ${ui.esc(t('task_new'))}</button>` : ''}`)}
      <div class="grid side">
        <section class="card"><div class="card-body">
          <div class="cal-grid">
            ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => `<div class="cal-dow">${d}</div>`).join('')}
            ${cells.map((d) => d ? `<div class="cal-day ${iso(d) === ui.today() ? 'today' : ''}">
              <span class="cal-num">${d.getDate()}</span>
              ${eventsFor(d).slice(0, 4).map((ev) => `<span class="cal-ev ev-${ev.kind}">${ui.esc(ev.label).slice(0, 22)}</span>`).join('')}
            </div>` : '<div class="cal-day empty"></div>').join('')}
          </div>
        </div></section>
        <div>
          ${ui.card(t('tasks'), tasks.length ? `<ul class="plain-list">${tasks.slice(0, 12).map((x) => `<li><label class="task-row"><input type="checkbox" data-task="${x.id}" ${x.status === 'Done' ? 'checked' : ''} ${canWrite() ? '' : 'disabled'}> <span class="${x.status === 'Done' ? 'done' : ''}">${ui.esc(x.title)}</span> <span class="muted small">${ui.fmtDate(x.due_date)}</span></label></li>`).join('')}</ul>` : `<p class="muted small">—</p>`)}
          <div style="height:16px"></div>
          ${ui.card(t('agenda'), `<ul class="plain-list">
            ${visits.filter((v) => v.visit_date >= ui.today()).slice(0, 6).map((v) => `<li>${ui.badge(t('nav_visits'), 'blue')} ${ui.fmtDate(v.visit_date)} · ${ui.esc(v.purpose || '')}</li>`).join('')}
            ${followups.filter((f) => f.due_date >= ui.today() && f.status !== 'Completed').slice(0, 6).map((f) => `<li>${ui.badge(t('nav_followups'), 'amber')} ${ui.fmtDate(f.due_date)} · ${ui.esc(f.subject || '')}</li>`).join('')}
          </ul>`)}
        </div>
      </div>`;
    el.querySelector('#prevM').onclick = () => { offset -= 1; draw(); };
    el.querySelector('#nextM').onclick = () => { offset += 1; draw(); };
    el.querySelector('#newTask')?.addEventListener('click', () => taskForm(draw));
    el.querySelectorAll('[data-task]').forEach((cb) => cb.addEventListener('change', async () => {
      await db.update('tasks', cb.dataset.task, { status: cb.checked ? 'Done' : 'Open', completed_at: cb.checked ? new Date().toISOString() : null });
      draw();
    }));
  };
  draw();
}

export async function taskForm(onSaved) {
  const projects = await db.select('projects', { columns: 'id,project_code,name,customer_id', filter: { archived_at: 'is.null' }, limit: 300 });
  ui.formDialog({
    title: t('task_new'),
    fields: [
      { name: 'title', label: t('name'), required: true },
      { name: 'description', label: t('description'), type: 'textarea' },
      { name: 'assigned_to', label: t('owner'), type: 'select', options: userOptions(), value: me().id },
      { name: 'due_date', label: t('due_date'), type: 'date', required: true, value: ui.addDays(ui.today(), 1) },
      { name: 'priority', label: t('priority'), type: 'select', options: ['Critical', 'High', 'Medium', 'Low'], value: 'Medium' },
      { name: 'project_id', label: t('project'), type: 'select', options: [{ value: '', label: '—' }, ...projects.map((p) => ({ value: p.id, label: `${p.project_code} · ${p.name || ''}` }))] },
    ],
    onSubmit: async (d) => {
      const proj = d.project_id ? projects.find((p) => p.id === d.project_id) : null;
      await db.insert('tasks', { ...d, project_id: d.project_id || null, customer_id: proj ? proj.customer_id : null, created_by: me().id });
      ui.toast(t('created'), 'ok');
      onSaved && onSaved();
    },
  });
}
