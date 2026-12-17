// screens/projects.js — project list, kanban, creation wizard and project workspace.
import { db, rpc } from '../api.js?v=22';
import { t } from '../i18n.js?v=22';
import * as ui from '../ui.js?v=22';
import { toCSV, toExcel } from '../export.js?v=22';
import { state, canWrite, me, clientName, supplierName, userName, userOptions, supplierOptions, clientOptions, stageOptions, currencyOptions, stageInfo, openStages, isSuperAdmin } from '../store.js?v=22';
import { pageHead } from './dashboard.js?v=22';
import { uploadFiles } from './crm.js?v=22';

const PAGE = 25;
const LIST_COLS = 'id,project_code,name,customer_id,supplier_id,responsible_id,stage,priority,currency,expected_value,final_value,final_currency,probability,created_date,created_year,expected_close,actual_close,next_follow_up_date,health,archived_at,category,machine_text,updated_at';

/* ---------------------------- list + kanban ---------------------------- */
export async function renderProjects(el, params) {
  const view = params.view || 'list';
  let page = 1;
  const f = { q: '', stage: '', priority: '', owner: '', supplier: '', health: '' };

  const draw = async () => {
    const filter = { archived_at: 'is.null' };
    if (f.stage) filter.stage = `eq.${f.stage}`;
    if (f.priority) filter.priority = `eq.${f.priority}`;
    if (f.owner) filter.responsible_id = `eq.${f.owner}`;
    if (f.supplier) filter.supplier_id = `eq.${f.supplier}`;
    if (f.health) filter.health = `eq.${f.health}`;
    let rows = []; let count = 0;
    if (view === 'kanban') {
      rows = await db.select('projects', { columns: LIST_COLS, filter, order: 'updated_at.desc', limit: 400 });
      count = rows.length;
    } else {
      const opts = { columns: LIST_COLS, filter, order: 'updated_at.desc', limit: PAGE, offset: (page - 1) * PAGE, count: true };
      if (f.q) opts.or = `(project_code.ilike.*${f.q}*,name.ilike.*${f.q}*)`;
      const res = await db.select('projects', opts);
      rows = res.rows; count = res.count;
    }

    const body = view === 'kanban' ? kanbanHtml(rows) : ui.table({
      columns: [
        { label: t('project_code'), render: (r) => `<span class="mono">${ui.esc(r.project_code)}</span>` },
        { label: t('project'), render: (r) => `<div class="cell-main">${ui.esc(r.name || '—')}</div><div class="cell-sub">${ui.esc(clientName(r.customer_id))}</div>` },
        { label: t('stage'), render: (r) => ui.badge(r.stage, ui.stageTone(r.stage)) },
        { label: t('priority'), hideSm: true, render: (r) => r.priority ? ui.badge(r.priority, ui.priorityTone(r.priority)) : '—' },
        { label: t('owner'), hideSm: true, render: (r) => ui.esc(r.responsible_id ? userName(r.responsible_id) : (r.responsible_text || '—')) },
        { label: t('expected_value'), align: 'num', render: (r) => ui.fmtMoney(r.expected_value, r.currency) },
        { label: t('next_followup'), hideSm: true, render: (r) => r.next_follow_up_date ? ui.fmtDate(r.next_follow_up_date) : `<span class="muted">—</span>` },
        { label: t('health'), render: (r) => ui.badge(r.health || '—', ui.healthTone(r.health)) },
      ],
      rows, rowClass: (r) => (r.priority === 'Critical' ? 'crit' : ''),
    });

    el.innerHTML = `${pageHead(t('projects_title'), `${count || 0} ${t('rows')}`,
      `${canWrite() ? `<button class="btn primary" id="newProject">＋ ${ui.esc(t('projects_new'))}</button>` : ''}
       <button class="btn" id="expCsv">${ui.esc(t('csv'))}</button><button class="btn" id="expXls">${ui.esc(t('excel'))}</button>
       <button class="btn" id="expFull">${ui.esc(t('full_export'))}</button>
       <button class="btn ${view === 'kanban' ? 'gold' : ''}" id="viewToggle">${ui.esc(view === 'kanban' ? t('list') : t('kanban'))}</button>`)}
      <section class="card">
        <div class="toolbar">
          <input type="search" id="q" placeholder="${ui.esc(t('search'))}…" value="${ui.esc(f.q)}">
          <select id="fStage"><option value="">${ui.esc(t('stage'))}: ${ui.esc(t('all'))}</option>${stageOptions().map((s) => `<option ${s === f.stage ? 'selected' : ''}>${ui.esc(s)}</option>`).join('')}</select>
          <select id="fPriority"><option value="">${ui.esc(t('priority'))}: ${ui.esc(t('all'))}</option>${['Critical', 'High', 'Medium', 'Low'].map((s) => `<option ${s === f.priority ? 'selected' : ''}>${s}</option>`).join('')}</select>
          <select id="fOwner"><option value="">${ui.esc(t('owner'))}: ${ui.esc(t('all'))}</option>${userOptions().map((o) => `<option value="${o.value}" ${o.value === f.owner ? 'selected' : ''}>${ui.esc(o.label)}</option>`).join('')}</select>
          <select id="fSupplier" class="hide-sm"><option value="">${ui.esc(t('supplier'))}: ${ui.esc(t('all'))}</option>${supplierOptions(false).map((o) => `<option value="${o.value}" ${o.value === f.supplier ? 'selected' : ''}>${ui.esc(o.label)}</option>`).join('')}</select>
          <select id="fHealth" class="hide-sm"><option value="">${ui.esc(t('health'))}: ${ui.esc(t('all'))}</option>${['Healthy', 'Needs Attention', 'At Risk', 'Overdue'].map((s) => `<option ${s === f.health ? 'selected' : ''}>${s}</option>`).join('')}</select>
        </div>
        ${body}
        ${view === 'list' ? ui.pager({ page, pageSize: PAGE, count }) : ''}
      </section>`;

    el.querySelector('#viewToggle').addEventListener('click', () => { location.hash = `#/projects?view=${view === 'kanban' ? 'list' : 'kanban'}`; });
    el.querySelector('#q').addEventListener('input', ui.debounce((e) => { f.q = e.target.value.trim(); page = 1; draw(); }, 350));
    [['fStage', 'stage'], ['fPriority', 'priority'], ['fOwner', 'owner'], ['fSupplier', 'supplier'], ['fHealth', 'health']].forEach(([id, key]) => {
      el.querySelector('#' + id)?.addEventListener('change', (e) => { f[key] = e.target.value; page = 1; draw(); });
    });
    el.querySelectorAll('.pager [data-page]').forEach((b) => b.addEventListener('click', () => { page = Number(b.dataset.page); draw(); }));
    ui.bindTable(el, (i) => { location.hash = `#/projects/${rows[i].id}`; });
    el.querySelector('#newProject')?.addEventListener('click', () => { location.hash = '#/projects/new'; });
    const cols = [
      { key: 'project_code', label: 'Project code' }, { key: 'name', label: 'Project' },
      { key: 'stage', label: 'Stage' }, { key: 'priority', label: 'Priority' },
      { key: 'expected_value', label: 'Expected value' }, { key: 'currency', label: 'Currency' },
      { key: 'expected_close', label: 'Expected close' }, { key: 'next_follow_up_date', label: 'Next follow-up' },
      { key: 'health', label: 'Health' },
    ];
    el.querySelector('#expCsv')?.addEventListener('click', async () => toCSV(await db.select('projects', { order: 'project_code.asc' }), cols, 'projects.csv'));
    el.querySelector('#expXls')?.addEventListener('click', async () => toExcel(await db.select('projects', { order: 'project_code.asc' }), cols, 'projects.xls', 'Projects'));
    el.querySelector('#expFull')?.addEventListener('click', async () => {
      const all = await db.select('projects', {
        columns: 'project_code,name,customer_id,supplier_id,competitor,expected_value,final_value,currency,final_currency,lost_reason,stage,internal_notes,archived_at',
        order: 'project_code.asc', limit: 2000,
      });
      const out = (all || []).filter((r) => !r.archived_at).map((r) => {
        const hasFinal = r.final_value !== null && r.final_value !== undefined && r.final_value !== '';
        const v = hasFinal ? r.final_value : r.expected_value;
        const c = hasFinal ? (r.final_currency || r.currency) : r.currency;
        return {
          client: clientName(r.customer_id) || '',
          code: r.project_code || '',
          supplier: r.supplier_id ? (supplierName(r.supplier_id) || '') : '',
          competitor: r.competitor || '',
          price: v === null || v === undefined || v === '' ? '' : `${ui.fmtNum(v)} ${c || ''}`.trim(),
          status: r.lost_reason || r.stage || '',
          notes: r.internal_notes || '',
        };
      });
      toExcel(out, [
        { key: 'client', label: t('client') },
        { key: 'code', label: t('project_code') },
        { key: 'supplier', label: t('supplier') },
        { key: 'competitor', label: t('competitor') },
        { key: 'price', label: t('our_price') },
        { key: 'status', label: t('lost_reason_status') },
        { key: 'notes', label: t('notes') },
      ], 'MEPiX-projects.xls', t('projects_title'));
    });
    if (view === 'kanban') wireKanban(el, draw);
  };
  await draw();
}

function kanbanHtml(rows) {
  const cols = state.refs.stages.filter((s) => s.is_open);
  return `<div class="kanban">${cols.map((s) => {
    const items = rows.filter((r) => r.stage === s.name);
    return `<div class="kcol" data-stage="${ui.esc(s.name)}">
      <div class="kcol-head"><span>${ui.esc(s.name)}</span><span>${items.length}</span></div>
      ${items.map((r) => `<div class="kcard" draggable="${canWrite()}" data-id="${r.id}" data-stage="${ui.esc(r.stage)}">
        <div class="kc-code">${ui.esc(r.project_code)}</div>
        <div class="kc-name">${ui.esc(r.name || '—')}</div>
        <div class="kc-client">${ui.esc(clientName(r.customer_id))}</div>
        <div class="kc-meta"><span>${ui.fmtMoney(r.expected_value, r.currency)}</span><span>${r.priority ? ui.badge(r.priority, ui.priorityTone(r.priority)) : ''}</span></div>
      </div>`).join('')}
    </div>`;
  }).join('')}</div>`;
}

function wireKanban(el, redraw) {
  let dragged = null;
  el.querySelectorAll('.kcard').forEach((c) => {
    c.addEventListener('dragstart', () => { dragged = c; c.classList.add('dragging'); });
    c.addEventListener('dragend', () => { c.classList.remove('dragging'); dragged = null; });
    c.addEventListener('click', () => { location.hash = `#/projects/${c.dataset.id}`; });
  });
  el.querySelectorAll('.kcol').forEach((col) => {
    col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('drag-over'); });
    col.addEventListener('dragleave', () => col.classList.remove('drag-over'));
    col.addEventListener('drop', async (e) => {
      e.preventDefault(); col.classList.remove('drag-over');
      if (!dragged || !canWrite()) return;
      const id = dragged.dataset.id;
      const stage = col.dataset.stage;
      if (dragged.dataset.stage === stage) return;
      try {
        await db.update('projects', id, { stage });
        ui.toast(`${t('stage')}: ${stage}`, 'ok');
        redraw();
      } catch (err) { ui.toast(err.message, 'err'); }
    });
  });
}

/* ---------------------------- wizard ---------------------------- */
export async function renderProjectWizard(el, params) {
  if (!canWrite()) { el.innerHTML = ui.emptyState(t('readonly_note')); return; }
  const draft = { currency: 'USD', stage: 'New Project', created_date: ui.today(), responsible_id: me().id, client: params.client || '', files: [] };
  let step = 1;

  const stepNames = [t('step_basic'), t('step_details'), t('step_followup'), t('step_files'), t('step_review')];
  const draw = () => {
    const client = draft.client ? state.clients.get(draft.client) : null;
    const steps = `<div class="wizard-steps">${stepNames.map((s, i) => `<div class="wstep ${step === i + 1 ? 'active' : ''} ${step > i + 1 ? 'done' : ''}"><span class="wn">${i + 1}</span>${ui.esc(s)}</div>`).join('')}</div>`;
    let body = '';
    if (step === 1) {
      body = `<div class="form-grid">
        ${ui.field({ name: 'client', label: t('client'), type: 'select', required: true, options: clientOptions(), value: draft.client })}
        ${ui.field({ name: 'responsible_id', label: t('owner'), type: 'select', required: true, options: userOptions(), value: draft.responsible_id })}
        <div class="field wide"><div class="code-preview" id="codePreview"><span>${ui.esc(t('code_preview'))}: <b id="codeVal">…</b></span><small>${ui.esc(t('code_needs_client'))}</small></div></div>
        ${ui.field({ name: 'name', label: t('project'), value: draft.name || '', placeholder: 'e.g. Tablet press – 1M tablets/hour' })}
        ${ui.field({ name: 'created_date', label: t('created_at'), type: 'date', value: draft.created_date })}
      </div>`;
    } else if (step === 2) {
      body = `<div class="form-grid">
        ${ui.field({ name: 'machine_text', label: t('machine'), value: draft.machine_text || '' })}
        ${ui.field({ name: 'category', label: t('machine_category'), type: 'select', options: ['', ...state.refs.categories.map((c) => c.name)], value: draft.category || '' })}
        ${ui.field({ name: 'supplier_id', label: t('supplier'), type: 'select', options: supplierOptions(), value: draft.supplier_id || '' })}
        ${ui.field({ name: 'competitor', label: t('competitor'), value: draft.competitor || '' })}
        ${ui.field({ name: 'description', label: t('description'), type: 'textarea', value: draft.description || '' })}
        ${ui.field({ name: 'technical_requirements', label: t('technical_requirements'), type: 'textarea', value: draft.technical_requirements || '' })}
        ${ui.field({ name: 'production_capacity', label: t('production_capacity'), value: draft.production_capacity || '' })}
        ${ui.field({ name: 'customer_requirements', label: t('customer_requirements'), type: 'textarea', value: draft.customer_requirements || '' })}
        ${ui.field({ name: 'project_source', label: t('project_source'), type: 'select', options: ['', 'Visit', 'Call', 'Email', 'Referral', 'Exhibition', 'Existing client', 'Other'], value: draft.source || '' })}
        ${ui.field({ name: 'expected_value', label: t('expected_value'), type: 'number', step: '0.01', value: draft.expected_value ?? '' })}
        ${ui.field({ name: 'currency', label: t('currency'), type: 'select', options: currencyOptions(), value: draft.currency })}
        ${ui.field({ name: 'expected_close', label: t('expected_close'), type: 'date', value: draft.expected_close || '' })}
        ${ui.field({ name: 'probability', label: t('probability') + ' %', type: 'number', min: 0, max: 100, value: draft.probability ?? '' })}
        ${ui.field({ name: 'priority', label: t('priority'), type: 'select', options: ['', 'Critical', 'High', 'Medium', 'Low'], value: draft.priority || '' })}
      </div>`;
    } else if (step === 3) {
      body = `<div class="form-grid">
        ${ui.field({ name: 'stage', label: t('stage'), type: 'select', options: stageOptions(), value: draft.stage })}
        ${ui.field({ name: 'last_follow_up_date', label: t('last_followup'), type: 'date', value: draft.last_follow_up_date || '' })}
        ${ui.field({ name: 'last_follow_up_details', label: t('meeting_summary'), type: 'textarea', value: draft.last_follow_up_details || '' })}
        ${ui.field({ name: 'next_action', label: t('next_action'), value: draft.next_action || '' })}
        ${ui.field({ name: 'next_follow_up_date', label: t('next_followup'), type: 'date', value: draft.next_follow_up_date || ui.addDays(ui.today(), 7) })}
        ${ui.field({ name: 'internal_notes', label: t('internal_notes'), type: 'textarea', value: draft.internal_notes || '' })}
      </div>`;
    } else if (step === 4) {
      body = `<p class="muted">${ui.esc(t('attachments'))} · PDF, DOC, XLS, images, MP4 · 50MB max</p>
        <input type="file" id="fileInput" multiple class="field" style="border:1px dashed var(--line);padding:18px;border-radius:10px;width:100%">
        <div id="fileList" style="margin-top:12px">${draft.files.map((f) => `<div class="file-row"><span class="ficon">▣</span><div>${ui.esc(f.name)}<div class="fmeta">${Math.round(f.size / 1024)} KB</div></div></div>`).join('')}</div>`;
    } else {
      body = `<div class="grid c2">
        <div class="kv-list">
          <div><span>${ui.esc(t('client'))}</span><b>${ui.esc(client ? client.name : '—')}</b></div>
          <div><span>${ui.esc(t('project_code'))}</span><b class="mono" id="finalCode">…</b></div>
          <div><span>${ui.esc(t('project'))}</span><b>${ui.esc(draft.name || '—')}</b></div>
          <div><span>${ui.esc(t('owner'))}</span><b>${ui.esc(userName(draft.responsible_id))}</b></div>
          <div><span>${ui.esc(t('stage'))}</span><b>${ui.esc(draft.stage)}</b></div>
          <div><span>${ui.esc(t('priority'))}</span><b>${ui.esc(draft.priority || '—')}</b></div>
        </div>
        <div class="kv-list">
          <div><span>${ui.esc(t('machine'))}</span><b>${ui.esc(draft.machine_text || '—')}</b></div>
          <div><span>${ui.esc(t('supplier'))}</span><b>${ui.esc(draft.supplier_id ? supplierName(draft.supplier_id) : '—')}</b></div>
          <div><span>${ui.esc(t('expected_value'))}</span><b>${ui.fmtMoney(draft.expected_value, draft.currency)}</b></div>
          <div><span>${ui.esc(t('expected_close'))}</span><b>${draft.expected_close ? ui.fmtDate(draft.expected_close) : '—'}</b></div>
          <div><span>${ui.esc(t('next_followup'))}</span><b>${draft.next_follow_up_date ? ui.fmtDate(draft.next_follow_up_date) : '—'}</b></div>
          <div><span>${ui.esc(t('attachments'))}</span><b>${draft.files.length}</b></div>
        </div>
      </div>`;
    }
    el.innerHTML = `${pageHead(t('projects_new'), ui.esc(client ? client.name : ''), '', `<a href="#/projects">${ui.esc(t('projects_title'))}</a>`)}
      ${steps}
      <section class="card"><div class="card-body">${body}</div>
      <div class="modal-foot" style="border-radius:0 0 12px 12px">
        ${step > 1 ? `<button class="btn ghost" id="back">${ui.esc(t('wizard_back'))}</button>` : ''}
        <span style="flex:1"></span>
        ${step < 5 ? `<button class="btn primary" id="next">${ui.esc(t('wizard_next'))}</button>` : `<button class="btn gold" id="save">${ui.esc(t('create_project'))}</button>`}
      </div></section>`;

    const collect = () => {
      el.querySelectorAll('.form-grid [name]').forEach((inp) => { draft[inp.name] = inp.type === 'number' ? (inp.value === '' ? null : Number(inp.value)) : inp.value; });
    };
    el.querySelectorAll('.form-grid [name]').forEach((inp) => inp.addEventListener('change', () => { collect(); updateCode(); }));

    const updateCode = async () => {
      const box = el.querySelector('#codeVal');
      if (!box) return;
      if (!draft.client) { box.textContent = '—'; return; }
      const c = state.clients.get(draft.client);
      if (!c || !c.code) { box.innerHTML = `<span class="badge badge-amber">${ui.esc(t('prospect_blocked'))}</span>`; return; }
      try {
        const code = await rpc('preview_project_code', { p_customer: draft.client, p_responsible: draft.responsible_id });
        box.textContent = code || '—';
      } catch (e) { box.textContent = '—'; }
    };
    updateCode();
    const fc = el.querySelector('#finalCode'); if (fc) fc.textContent = draft._code || '—';

    el.querySelector('#next')?.addEventListener('click', async () => {
      collect();
      if (step === 1) {
        if (!draft.client) { ui.toast(t('required') + ': ' + t('client'), 'err'); return; }
        const c = state.clients.get(draft.client);
        if (!c || !c.code) { ui.toast(t('prospect_blocked'), 'err'); return; }
        if (!draft.responsible_id) { ui.toast(t('required') + ': ' + t('owner'), 'err'); return; }
        draft._code = await rpc('preview_project_code', { p_customer: draft.client, p_responsible: draft.responsible_id });
      }
      step += 1; draw();
    });
    el.querySelector('#back')?.addEventListener('click', () => { collect(); step -= 1; draw(); });
    el.querySelector('#fileInput')?.addEventListener('change', (e) => { draft.files.push(...Array.from(e.target.files)); draw(); });
    el.querySelector('#save')?.addEventListener('click', async () => {
      const btn = el.querySelector('#save'); btn.disabled = true; btn.textContent = t('loading');
      try {
        const code = await rpc('next_project_code', { p_customer: draft.client, p_responsible: draft.responsible_id });
        const payload = {
          project_code: code, name: draft.name || null, customer_id: draft.client, supplier_id: draft.supplier_id || null,
          responsible_id: draft.responsible_id, stage: draft.stage, priority: draft.priority || null, source: draft.source || null,
          category: draft.category || null, machine_text: draft.machine_text || null, description: draft.description || null,
          technical_requirements: draft.technical_requirements || null, production_capacity: draft.production_capacity || null,
          customer_requirements: draft.customer_requirements || null, competitor: draft.competitor || null,
          expected_value: draft.expected_value ?? null, currency: draft.currency || 'USD',
          probability: draft.probability ?? null, created_date: draft.created_date || null,
          expected_close: draft.expected_close || null, last_follow_up_date: draft.last_follow_up_date || null,
          last_follow_up_details: draft.last_follow_up_details || null, next_action: draft.next_action || null,
          next_follow_up_date: draft.next_follow_up_date || null, internal_notes: draft.internal_notes || null,
          created_by: me().id,
        };
        const row = await db.insert('projects', payload);
        if (draft.files.length) await uploadFiles('project', row.id, draft.files);
        if (draft.next_follow_up_date) {
          await db.insert('follow_ups', {
            project_id: row.id, customer_id: draft.client, type: 'Call', direction: 'Outbound',
            subject: draft.next_action || 'Follow-up', due_date: draft.next_follow_up_date, responsible_id: draft.responsible_id,
            status: 'Open', created_by: me().id,
          });
        }
        await rpc('refresh_health', {}).catch(() => {});
        ui.toast(`${t('project_created')}: ${code}`, 'ok');
        location.hash = `#/projects/${row.id}`;
      } catch (e) {
        ui.toast(e.message, 'err');
        btn.disabled = false; btn.textContent = t('create_project');
      }
    });
  };
  draw();
}

/* ---------------------------- detail ---------------------------- */
export async function renderProjectDetail(el, { id }) {
  const p = await db.one('projects', id);
  if (!p) { el.innerHTML = ui.emptyState(t('no_results')); return; }
  const [followups, quotes, visits, files, history, acts] = await Promise.all([
    db.select('follow_ups', { filter: { project_id: `eq.${id}` }, order: 'due_date.desc' }),
    db.select('quotations', { filter: { project_id: `eq.${id}` }, order: 'created_at.desc' }),
    db.select('visits', { filter: { customer_id: `eq.${p.customer_id}` }, order: 'visit_date.desc', limit: 10 }),
    db.select('attachments', { filter: { entity_type: 'eq.project', entity_id: `eq.${id}` }, order: 'created_at.desc' }),
    db.select('project_stage_history', { filter: { project_id: `eq.${id}` }, order: 'changed_at.desc' }),
    db.select('activities', { filter: { project_id: `eq.${id}` }, order: 'occurred_at.desc', limit: 20 }),
  ]);

  const tabsBar = ui.tabs([
    { key: 'overview', label: t('overview') },
    { key: 'timeline', label: t('timeline'), count: acts.length },
    { key: 'followups', label: t('followups_title'), count: followups.length },
    { key: 'quotes', label: t('quotations_title'), count: quotes.length },
    { key: 'visits', label: t('visits_title'), count: visits.length },
    { key: 'files', label: t('attachments'), count: files.length },
    { key: 'history', label: t('stage_history'), count: history.length },
  ], 'overview', 'proj');

  const overview = `<div class="grid c2">
    <div>
      ${ui.card(t('details'), `<div class="kv-list">
        <div><span>${ui.esc(t('client'))}</span><b><a href="#/clients/${p.customer_id}">${ui.esc(clientName(p.customer_id))}</a></b></div>
        <div><span>${ui.esc(t('owner'))}</span><b>${ui.esc(p.responsible_id ? userName(p.responsible_id) : (p.responsible_text || '—'))}</b></div>
        <div><span>${ui.esc(t('supplier'))}</span><b>${ui.esc(p.supplier_id ? supplierName(p.supplier_id) : '—')}</b></div>
        <div><span>${ui.esc(t('machine'))}</span><b>${ui.esc(p.machine_text || '—')}</b></div>
        <div><span>${ui.esc(t('machine_category'))}</span><b>${ui.esc(p.category || '—')}</b></div>
        <div><span>${ui.esc(t('project_source'))}</span><b>${ui.esc(p.source || '—')}</b></div>
        <div><span>${ui.esc(t('competitor'))}</span><b>${ui.esc(p.competitor || '—')}</b></div>
        <div><span>${ui.esc(t('created_at'))}</span><b>${p.created_date ? ui.fmtDate(p.created_date) : (p.created_year ? String(p.created_year) : ui.fmtDate(p.created_at))}</b></div>
      </div>`)}
      ${ui.card(t('description'), `<p>${ui.esc(p.description || '—')}</p>${p.technical_requirements ? `<h4 class="mini-head">${ui.esc(t('technical_requirements'))}</h4><p>${ui.esc(p.technical_requirements)}</p>` : ''}${p.customer_requirements ? `<h4 class="mini-head">${ui.esc(t('customer_requirements'))}</h4><p>${ui.esc(p.customer_requirements)}</p>` : ''}${p.production_capacity ? `<h4 class="mini-head">${ui.esc(t('production_capacity'))}</h4><p>${ui.esc(p.production_capacity)}</p>` : ''}`)}
    </div>
    <div>
      ${ui.card(t('expected_value'), `<div class="kv-list">
        <div><span>${ui.esc(t('expected_value'))}</span><b>${ui.fmtMoney(p.expected_value, p.currency)}</b></div>
        <div><span>${ui.esc(t('probability'))}</span><b>${p.probability ?? '—'}%</b></div>
        <div><span>${ui.esc(t('expected_close'))}</span><b>${ui.fmtDate(p.expected_close)}</b></div>
        <div><span>${ui.esc(t('final_value'))}</span><b>${ui.fmtMoney(p.final_value, p.final_currency || p.currency)}</b></div>
        <div><span>${ui.esc(t('next_followup'))}</span><b>${ui.fmtDate(p.next_follow_up_date)}</b></div>
        <div><span>${ui.esc(t('next_action'))}</span><b>${ui.esc(p.next_action || '—')}</b></div>
        <div><span>${ui.esc(t('health'))}</span><b>${ui.badge(p.health || '—', ui.healthTone(p.health))}</b></div>
        <div><span>${ui.esc(t('health_reason') || 'Why')}</span><b class="small muted">${ui.esc(p.health_reason || '—')}</b></div>
      </div>`)}
      ${ui.card(t('internal_notes'), `<p>${ui.esc(p.internal_notes || '—')}</p>`)}
    </div>
  </div>`;

  const timeline = acts.length ? `<div class="timeline">${acts.map((a) => `<div class="tl-item"><div class="tl-head"><b>${ui.esc(a.type)}</b><time>${ui.fmtDateTime(a.occurred_at)}</time></div><p>${ui.esc(a.subject || '')}</p><div class="tl-meta">${ui.esc(userName(a.user_id))} · ${ui.esc(a.source === 'manual' ? t('manual_note') : t('system_recorded'))}</div></div>`).join('')}</div>` : ui.emptyState(t('no_results'));

  const followupsHtml = followups.length ? ui.table({
    columns: [
      { label: t('date'), render: (r) => ui.fmtDate(r.due_date) },
      { label: t('type'), render: (r) => ui.esc(r.type) },
      { label: t('meeting_summary'), render: (r) => ui.esc(r.subject || r.description || '—') },
      { label: t('status'), render: (r) => ui.badge(r.status, r.status === 'Completed' ? 'green' : 'amber') },
      { label: t('owner'), hideSm: true, render: (r) => ui.esc(r.responsible_id ? userName(r.responsible_id) : '—') },
    ], rows: followups,
  }) : ui.emptyState(t('no_results'));

  const quotesHtml = quotes.length ? ui.table({
    columns: [
      { label: t('quotation_number'), render: (r) => `<a class="mono" href="#/quotations/${r.id}">${ui.esc(r.number)}</a>` },
      { label: t('issue_date'), render: (r) => ui.fmtDate(r.issue_date) },
      { label: t('expiry_date'), render: (r) => ui.fmtDate(r.expiry_date) },
      { label: t('value'), align: 'num', render: (r) => ui.fmtMoney(r.value, r.currency) },
      { label: t('status'), render: (r) => ui.badge(r.status, r.status === 'Accepted' ? 'green' : r.status === 'Rejected' ? 'red' : 'neutral') },
    ], rows: quotes,
  }) : ui.emptyState(t('no_results'));

  const visitsHtml = visits.length ? ui.table({
    columns: [
      { label: t('visit_date'), render: (r) => `<a href="#/visits/${r.id}">${ui.fmtDate(r.visit_date)}</a>` },
      { label: t('visit_purpose'), render: (r) => ui.esc(r.purpose || '—') },
      { label: t('owner'), render: (r) => ui.esc(r.responsible_id ? userName(r.responsible_id) : '—') },
    ], rows: visits,
  }) : ui.emptyState(t('no_results'));

  const filesHtml = files.length ? files.map((f) => `<div class="file-row"><span class="ficon">▣</span><div><div>${ui.esc(f.file_name)}</div><div class="fmeta">${ui.fmtDate(f.created_at)} · ${Math.round((f.byte_size || 0) / 1024)} KB</div></div>
    <div class="factions"><button class="btn sm ghost" data-dl="${f.id}">${ui.esc(t('export'))}</button></div></div>`).join('') : ui.emptyState(t('no_results'));

  const historyHtml = history.length ? `<div class="timeline">${history.map((h) => `<div class="tl-item"><div class="tl-head"><b>${ui.esc(h.from_stage || '—')} → ${ui.esc(h.to_stage)}</b><time>${ui.fmtDateTime(h.changed_at)}</time></div><div class="tl-meta">${ui.esc(h.changed_by ? userName(h.changed_by) : '—')}${h.note ? ' · ' + ui.esc(h.note) : ''}</div></div>`).join('')}</div>` : ui.emptyState(t('no_results'));

  el.innerHTML = `${pageHead(p.name || p.project_code,
    `<span class="mono">${ui.esc(p.project_code)}</span> · ${ui.esc(clientName(p.customer_id))}`,
    `${ui.badge(p.stage, ui.stageTone(p.stage))} ${p.priority ? ui.badge(p.priority, ui.priorityTone(p.priority)) : ''} ${ui.badge(p.health || '—', ui.healthTone(p.health))}
     ${canWrite() ? `<button class="btn" id="changeStage">${ui.esc(t('stage'))}</button>` : ''}
     ${canWrite() ? `<button class="btn" id="editProject">${ui.esc(t('edit'))}</button>` : ''}
     ${canWrite() ? `<button class="btn" id="addFu">＋ ${ui.esc(t('followup_new'))}</button>` : ''}
     ${canWrite() ? `<button class="btn gold" id="addQuote">＋ ${ui.esc(t('quotation_new'))}</button>` : ''}`,
    `<a href="#/projects">${ui.esc(t('projects_title'))}</a>`)}
    ${tabsBar}
    <div id="tabBody">${overview}</div>`;

  const bodies = { overview, timeline, followups: followupsHtml, quotes: quotesHtml, visits: visitsHtml, files: filesHtml, history: historyHtml };
  el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    el.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('active', x === b));
    el.querySelector('#tabBody').innerHTML = bodies[b.dataset.tab];
    if (b.dataset.tab === 'files') wireFiles();
  }));

  function wireFiles() {
    el.querySelectorAll('[data-dl]').forEach((btn) => btn.addEventListener('click', async () => {
      const f = files.find((x) => x.id === btn.dataset.dl);
      const { storage } = await import('../api.js');
      try { await storage.download(f.storage_path, f.file_name); } catch (e) { ui.toast(e.message, 'err'); }
    }));
  }
  wireFiles();

  el.querySelector('#changeStage')?.addEventListener('click', () => {
    ui.formDialog({
      title: t('stage'), size: 'sm',
      fields: [{ name: 'stage', label: t('stage'), type: 'select', options: stageOptions(), value: p.stage },
               { name: 'note', label: t('notes'), type: 'textarea', value: '' }],
      onSubmit: async (data) => {
        await db.update('projects', id, { stage: data.stage });
        if (data.note) await db.insert('project_stage_history', { project_id: id, from_stage: p.stage, to_stage: data.stage, note: data.note, changed_by: me().id }).catch(() => {});
        await rpc('refresh_health', {}).catch(() => {});
        ui.toast(t('saved'), 'ok');
        renderProjectDetail(el, { id });
      },
    });
  });
  el.querySelector('#editProject')?.addEventListener('click', () => editProjectForm(p, () => renderProjectDetail(el, { id })));
  el.querySelector('#addFu')?.addEventListener('click', () => { location.hash = `#/followups?new=1&project=${id}`; });
  el.querySelector('#addQuote')?.addEventListener('click', () => { location.hash = `#/quotations?new=1&project=${id}`; });
}

export async function editProjectForm(p, onSaved) {
  const fields = [
    { name: 'name', label: t('project') },
    { name: 'stage', label: t('stage'), type: 'select', options: stageOptions() },
    { name: 'priority', label: t('priority'), type: 'select', options: ['', 'Critical', 'High', 'Medium', 'Low'] },
    { name: 'responsible_id', label: t('owner'), type: 'select', options: userOptions() },
    { name: 'supplier_id', label: t('supplier'), type: 'select', options: supplierOptions() },
    { name: 'machine_text', label: t('machine') },
    { name: 'category', label: t('machine_category'), type: 'select', options: ['', ...state.refs.categories.map((c) => c.name)] },
    { name: 'competitor', label: t('competitor') },
    { name: 'expected_value', label: t('expected_value'), type: 'number', step: '0.01' },
    { name: 'currency', label: t('currency'), type: 'select', options: currencyOptions() },
    { name: 'probability', label: t('probability'), type: 'number', min: 0, max: 100 },
    { name: 'expected_close', label: t('expected_close'), type: 'date' },
    { name: 'next_follow_up_date', label: t('next_followup'), type: 'date' },
    { name: 'next_action', label: t('next_action') },
    { name: 'final_value', label: t('final_value'), type: 'number', step: '0.01' },
    { name: 'actual_close', label: t('actual_close'), type: 'date' },
    { name: 'lost_reason', label: t('lost_reason'), type: 'select', options: ['', ...state.refs.lostReasons] },
    { name: 'internal_notes', label: t('internal_notes'), type: 'textarea' },
  ];
  ui.formDialog({
    title: `${t('edit')} · ${p.project_code}`, fields, values: p, size: 'lg',
    onSubmit: async (data) => {
      const patch = { ...data };
      ['supplier_id', 'responsible_id', 'lost_reason', 'priority', 'category'].forEach((k) => { if (!patch[k]) patch[k] = null; });
      if (patch.expected_close === '') patch.expected_close = null;
      if (patch.next_follow_up_date === '') patch.next_follow_up_date = null;
      if (patch.actual_close === '') patch.actual_close = null;
      await db.update('projects', p.id, patch);
      await rpc('refresh_health', {}).catch(() => {});
      ui.toast(t('saved'), 'ok');
      onSaved && onSaved();
    },
  });
}
