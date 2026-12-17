// screens/management.js — pipeline, targets, reports centre and daily team reports.
import { db, rpc } from '../api.js?v=13';
import { t } from '../i18n.js?v=13';
import * as ui from '../ui.js?v=13';
import * as ch from '../charts.js?v=13';
import { toCSV, toExcel, tableColumnsForPrint } from '../export.js?v=13';
import { state, canWrite, isSuperAdmin, me, clientName, supplierName, userName, userOptions, activeUsers, stageInfo, company, currencyOptions } from '../store.js?v=13';
import { pageHead, ccyLines } from './dashboard.js?v=13';

const OPEN = (p) => stageInfo(p.stage).is_open;
const WON = (p) => ['Closed – Won', 'Order Won', 'Under Execution', 'Delivered'].includes(p.stage);

/* ============================== PIPELINE ============================== */
export async function renderPipeline(el) {
  const [projects, quotes] = await Promise.all([
    db.select('projects', { filter: { archived_at: 'is.null' } }),
    db.select('quotations', { columns: 'id,status,value,currency,project_id' }),
  ]);
  const open = projects.filter(OPEN);
  const won = projects.filter(WON);
  const lost = projects.filter((p) => p.stage === 'Closed – Lost');
  const byCcy = {};
  open.forEach((p) => {
    const c = p.currency || 'USD';
    byCcy[c] = byCcy[c] || { count: 0, value: 0, weighted: 0 };
    byCcy[c].count += 1;
    byCcy[c].value += Number(p.expected_value || 0);
    byCcy[c].weighted += Number(p.expected_value || 0) * ((p.probability ?? 50) / 100);
  });
  const now = new Date();
  const month = ui.today().slice(0, 7);
  const quarter = `${now.getFullYear()}-Q${Math.floor(now.getMonth() / 3) + 1}`;
  const qMonths = [0, 1, 2].map((i) => `${now.getFullYear()}-${String(Math.floor(now.getMonth() / 3) * 3 + i + 1).padStart(2, '0')}`);
  const forecast = (months) => {
    const out = {};
    open.filter((p) => p.expected_close && months.includes(p.expected_close.slice(0, 7))).forEach((p) => {
      const c = p.currency || 'USD';
      out[c] = (out[c] || 0) + Number(p.expected_value || 0);
    });
    return out;
  };
  const cycleDays = won.filter((p) => p.created_date && p.actual_close)
    .map((p) => (new Date(p.actual_close) - new Date(p.created_date)) / 86400000);
  const avgCycle = cycleDays.length ? Math.round(cycleDays.reduce((a, b) => a + b, 0) / cycleDays.length) : null;
  const conversion = (won.length + lost.length) ? Math.round((won.length / (won.length + lost.length)) * 100) : null;

  el.innerHTML = `${pageHead(t('pipeline_title'), `${open.length} ${t('opportunities')}`)}
    <div class="kpis">
      ${Object.entries(byCcy).map(([c, v]) => `<div class="kpi gold"><div class="kpi-label">${ui.esc(t('unweighted'))} · ${ui.esc(c)}</div><div class="kpi-value" style="font-size:19px">${ui.fmtMoney(v.value, c)}</div><div class="kpi-sub">${v.count} ${ui.esc(t('projects_count'))} · ${ui.esc(t('weighted'))} ${ui.fmtMoney(Math.round(v.weighted), c)}</div></div>`).join('')}
      ${ui.kpi(t('conversion'), conversion === null ? t('insufficient') : conversion + '%', '', 'green')}
      ${ui.kpi(t('avg_cycle'), avgCycle === null ? t('insufficient') : avgCycle + ' d')}
    </div>
    <div class="grid c2" style="margin-top:16px">
      ${ui.card(t('forecast_month'), ccyLines(forecast([month])))}
      ${ui.card(t('forecast_quarter'), ccyLines(forecast(qMonths)))}
    </div>
    <div class="grid c2" style="margin-top:16px">
      ${ui.card(t('chart_by_stage'), ch.barList(state.refs.stages.filter((s) => s.is_open).map((s) => ({ label: s.name, value: open.filter((p) => p.stage === s.name).length }))))}
      ${ui.card(t('chart_by_owner'), ch.barList(Object.entries(open.reduce((a, p) => { const k = userName(p.responsible_id); a[k] = (a[k] || 0) + Number(p.expected_value || 0); return a; }, {})).map(([label, value]) => ({ label, value })), { valueFmt: (v) => ui.fmtNum(v) }))}
    </div>
    <div style="margin-top:16px">${ui.card(t('opportunities'), ui.table({
      columns: [
        { label: t('project_code'), render: (r) => `<a class="mono" href="#/projects/${r.id}">${ui.esc(r.project_code)}</a>` },
        { label: t('client'), render: (r) => ui.esc(clientName(r.customer_id)) },
        { label: t('stage'), render: (r) => ui.badge(r.stage, ui.stageTone(r.stage)) },
        { label: t('owner'), hideSm: true, render: (r) => ui.esc(userName(r.responsible_id)) },
        { label: t('probability'), align: 'num', render: (r) => (r.probability ?? '—') + '%' },
        { label: t('expected_value'), align: 'num', render: (r) => ui.fmtMoney(r.expected_value, r.currency) },
        { label: t('expected_close'), render: (r) => ui.fmtDate(r.expected_close) },
      ], rows: open.slice(0, 40),
    }))}</div>`;
}

/* ============================== TARGETS ============================== */
export async function renderTargets(el) {
  const year = new Date().getFullYear();
  const [targets, projects] = await Promise.all([
    db.select('sales_targets', { filter: { year: `eq.${year}` }, order: 'created_at.desc' }),
    db.select('projects', { filter: { archived_at: 'is.null' } }),
  ]);
  const won = projects.filter(WON);
  const actualFor = (tg) => won.filter((p) => {
    const close = (p.actual_close || '').slice(0, 7);
    if (!close) return false;
    const [y, m] = close.split('-').map(Number);
    if (y !== tg.year) return false;
    if (tg.quarter && Math.floor((m - 1) / 3) + 1 !== tg.quarter) return false;
    if (tg.month && m !== tg.month) return false;
    if (tg.user_id && p.responsible_id !== tg.user_id) return false;
    if (tg.supplier_id && p.supplier_id !== tg.supplier_id) return false;
    return (p.final_currency || p.currency) === tg.currency;
  }).reduce((s, p) => s + Number(p.final_value || p.expected_value || 0), 0);

  el.innerHTML = `${pageHead(t('targets_title'), `${year}`, canWrite() ? `<button class="btn primary" id="addT">＋ ${ui.esc(t('add_target'))}</button>` : '')}
    ${targets.length ? `<section class="card">${ui.table({
      columns: [
        { label: t('employee'), render: (r) => ui.esc(r.user_id ? userName(r.user_id) : t('all_employees')) },
        { label: t('period'), render: (r) => `${r.year}${r.quarter ? ' Q' + r.quarter : ''}${r.month ? ' M' + r.month : ''}` },
        { label: t('supplier'), hideSm: true, render: (r) => ui.esc(r.supplier_id ? supplierName(r.supplier_id) : t('all')) },
        { label: t('target_value'), align: 'num', render: (r) => ui.fmtMoney(r.target_value, r.currency) },
        { label: t('actual_value'), align: 'num', render: (r) => ui.fmtMoney(actualFor(r), r.currency) },
        { label: t('remaining'), align: 'num', render: (r) => ui.fmtMoney(Math.max(0, r.target_value - actualFor(r)), r.currency) },
        { label: t('achievement'), render: (r) => { const pct = Math.round((actualFor(r) / r.target_value) * 100); return ui.badge(pct + '%', pct >= 100 ? 'green' : pct >= 50 ? 'amber' : 'red'); } },
      ], rows: targets,
    })}</section>` : ui.emptyState(t('insufficient'))}`;

  el.querySelector('#addT')?.addEventListener('click', () => {
    ui.formDialog({
      title: t('add_target'), size: 'md',
      fields: [
        { name: 'year', label: t('year'), type: 'number', value: year, required: true },
        { name: 'quarter', label: 'Quarter', type: 'select', options: [{ value: '', label: '—' }, '1', '2', '3', '4'] },
        { name: 'month', label: t('month'), type: 'select', options: [{ value: '', label: '—' }, ...Array.from({ length: 12 }, (_, i) => String(i + 1))] },
        { name: 'user_id', label: t('employee'), type: 'select', options: [{ value: '', label: t('all_employees') }, ...userOptions()] },
        { name: 'currency', label: t('currency'), type: 'select', options: currencyOptions() },
        { name: 'target_value', label: t('target_value'), type: 'number', step: '0.01', required: true },
      ],
      onSubmit: async (d) => {
        await db.insert('sales_targets', { ...d, quarter: d.quarter || null, month: d.month || null, user_id: d.user_id || null });
        ui.toast(t('saved'), 'ok');
        renderTargets(el);
      },
    });
  });
}

/* ============================== REPORTS ============================== */
export async function renderReports(el) {
  const [projects, customers, quotes, visits, followups, activities] = await Promise.all([
    db.select('projects', { filter: { archived_at: 'is.null' } }),
    db.select('customers'),
    db.select('quotations'),
    db.select('visits'),
    db.select('follow_ups'),
    db.select('activities', { order: 'occurred_at.desc', limit: 2000 }),
  ]);
  const state2 = { from: '', to: '', employee: '', client: '', supplier: '', stage: '', priority: '', currency: '', report: 'projects_all' };

  const reports = {
    customers_all: { group: 'report_customers', label: 'Complete customer list' },
    customers_country: { group: 'report_customers', label: 'Customers by country' },
    customers_no_projects: { group: 'report_customers', label: 'Customers without active projects' },
    projects_all: { group: 'report_projects', label: 'All projects' },
    projects_stage: { group: 'report_projects', label: 'Projects by stage' },
    projects_owner: { group: 'report_projects', label: 'Projects by responsible person' },
    projects_no_followup: { group: 'report_projects', label: 'Projects without follow-up' },
    fin_expected: { group: 'report_financial', label: 'Expected sales by currency' },
    fin_won: { group: 'report_financial', label: 'Won orders by currency' },
    fin_month: { group: 'report_financial', label: 'Sales by month' },
    fin_employee: { group: 'report_financial', label: 'Sales by employee' },
    ops_visits: { group: 'report_operations', label: 'Daily visits' },
    ops_followups: { group: 'report_operations', label: 'Follow-up performance' },
    ops_quotes: { group: 'report_operations', label: 'Quotation status' },
    ops_activity: { group: 'report_operations', label: 'Daily activity' },
  };

  const build = () => {
    const inRange = (d) => (!state2.from || (d || '') >= state2.from) && (!state2.to || (d || '') <= state2.to);
    const projFiltered = projects.filter((p) => inRange(p.created_date || p.created_at)
      && (!state2.employee || p.responsible_id === state2.employee)
      && (!state2.client || p.customer_id === state2.client)
      && (!state2.supplier || p.supplier_id === state2.supplier)
      && (!state2.stage || p.stage === state2.stage)
      && (!state2.priority || p.priority === state2.priority)
      && (!state2.currency || p.currency === state2.currency));
    const rep = state2.report;
    let columns = []; let rows = []; let title = reports[rep].label;
    const P = [
      { key: 'project_code', label: 'Project code' }, { key: 'name', label: 'Project' },
      { key: 'customer', label: 'Client', value: (r) => clientName(r.customer_id) },
      { key: 'stage', label: 'Stage' }, { key: 'priority', label: 'Priority' },
      { key: 'owner', label: 'Responsible', value: (r) => userName(r.responsible_id) },
      { key: 'expected_value', label: 'Value' }, { key: 'currency', label: 'Currency' },
      { key: 'expected_close', label: 'Expected close' },
    ];
    if (rep === 'customers_all') {
      columns = [{ key: 'code', label: 'Code' }, { key: 'name', label: 'Client' }, { key: 'city', label: 'City' }, { key: 'country', label: 'Country' }, { key: 'phone', label: 'Phone' }, { key: 'email', label: 'Email' }];
      rows = customers.filter((c) => !state2.client || c.id === state2.client);
    } else if (rep === 'customers_country') {
      const g = {}; customers.forEach((c) => { g[c.country || '—'] = (g[c.country || '—'] || 0) + 1; });
      columns = [{ key: 'country', label: 'Country' }, { key: 'count', label: 'Clients' }];
      rows = Object.entries(g).map(([country, count]) => ({ country, count })).sort((a, b) => b.count - a.count);
    } else if (rep === 'customers_no_projects') {
      const withOpen = new Set(projects.filter(OPEN).map((p) => p.customer_id));
      columns = [{ key: 'code', label: 'Code' }, { key: 'name', label: 'Client' }, { key: 'country', label: 'Country' }];
      rows = customers.filter((c) => !withOpen.has(c.id));
    } else if (rep === 'projects_all') { columns = P; rows = projFiltered; }
    else if (rep === 'projects_stage') {
      const g = {}; projFiltered.forEach((p) => { g[p.stage] = (g[p.stage] || 0) + 1; });
      columns = [{ key: 'stage', label: 'Stage' }, { key: 'count', label: 'Projects' }];
      rows = Object.entries(g).map(([stage, count]) => ({ stage, count }));
    } else if (rep === 'projects_owner') {
      const g = {}; projFiltered.forEach((p) => { const k = userName(p.responsible_id); g[k] = (g[k] || 0) + 1; });
      columns = [{ key: 'owner', label: 'Responsible' }, { key: 'count', label: 'Projects' }];
      rows = Object.entries(g).map(([owner, count]) => ({ owner, count }));
    } else if (rep === 'projects_no_followup') {
      columns = P; rows = projFiltered.filter((p) => OPEN(p) && !p.next_follow_up_date);
    } else if (rep === 'fin_expected') {
      const g = {}; projFiltered.filter(OPEN).forEach((p) => { g[p.currency] = (g[p.currency] || 0) + Number(p.expected_value || 0); });
      columns = [{ key: 'currency', label: 'Currency' }, { key: 'value', label: 'Expected value' }];
      rows = Object.entries(g).map(([currency, value]) => ({ currency, value }));
    } else if (rep === 'fin_won') {
      const g = {}; projFiltered.filter(WON).forEach((p) => { const c = p.final_currency || p.currency; g[c] = (g[c] || 0) + Number(p.final_value || p.expected_value || 0); });
      columns = [{ key: 'currency', label: 'Currency' }, { key: 'value', label: 'Won value' }];
      rows = Object.entries(g).map(([currency, value]) => ({ currency, value }));
    } else if (rep === 'fin_month') {
      const g = {}; projFiltered.filter(WON).forEach((p) => { const k = (p.actual_close || '').slice(0, 7) || '—'; g[k] = (g[k] || 0) + Number(p.final_value || p.expected_value || 0); });
      columns = [{ key: 'month', label: 'Month' }, { key: 'value', label: 'Won value' }];
      rows = Object.entries(g).sort().map(([month, value]) => ({ month, value }));
    } else if (rep === 'fin_employee') {
      const g = {}; projFiltered.filter(WON).forEach((p) => { const k = userName(p.responsible_id); g[k] = (g[k] || 0) + Number(p.final_value || p.expected_value || 0); });
      columns = [{ key: 'employee', label: 'Employee' }, { key: 'value', label: 'Won value' }];
      rows = Object.entries(g).map(([employee, value]) => ({ employee, value }));
    } else if (rep === 'ops_visits') {
      columns = [{ key: 'visit_date', label: 'Date' }, { key: 'client', label: 'Client', value: (r) => clientName(r.customer_id) }, { key: 'purpose', label: 'Purpose' }, { key: 'owner', label: 'Responsible', value: (r) => userName(r.responsible_id) }, { key: 'visit_status', label: 'Status' }];
      rows = visits.filter((v) => inRange(v.visit_date) && (!state2.employee || v.responsible_id === state2.employee));
    } else if (rep === 'ops_followups') {
      columns = [{ key: 'due_date', label: 'Due' }, { key: 'type', label: 'Type' }, { key: 'subject', label: 'Subject' }, { key: 'status', label: 'Status' }, { key: 'result', label: 'Result' }];
      rows = followups.filter((f) => inRange(f.due_date) && (!state2.employee || f.responsible_id === state2.employee));
    } else if (rep === 'ops_quotes') {
      columns = [{ key: 'number', label: 'Number' }, { key: 'status', label: 'Status' }, { key: 'issue_date', label: 'Issued' }, { key: 'expiry_date', label: 'Expires' }, { key: 'value', label: 'Value' }, { key: 'currency', label: 'Currency' }];
      rows = quotes.filter((q) => inRange(q.issue_date));
    } else if (rep === 'ops_activity') {
      columns = [{ key: 'occurred_at', label: 'When' }, { key: 'type', label: 'Type' }, { key: 'subject', label: 'Subject' }, { key: 'employee', label: 'Employee', value: (r) => userName(r.user_id) }];
      rows = activities.filter((a) => inRange(a.occurred_at.slice(0, 10)) && (!state2.employee || a.user_id === state2.employee));
    }
    return { columns, rows, title };
  };

  const draw = () => {
    const { columns, rows, title } = build();
    const groups = ['report_customers', 'report_projects', 'report_financial', 'report_operations'];
    el.innerHTML = `${pageHead(t('reports_title'), `${rows.length} ${t('rows')}`,
      `<button class="btn" id="expCsv">${ui.esc(t('csv'))}</button><button class="btn" id="expXls">${ui.esc(t('excel'))}</button>
       <button class="btn gold" id="printRep">${ui.esc(t('print_pdf'))}</button>`)}
      <section class="card"><div class="toolbar">
        <select id="rep">${groups.map((g) => `<optgroup label="${ui.esc(t(g))}">${Object.entries(reports).filter(([, v]) => v.group === g).map(([k, v]) => `<option value="${k}" ${k === state2.report ? 'selected' : ''}>${ui.esc(v.label)}</option>`).join('')}</optgroup>`).join('')}</select>
        <input type="date" id="from" value="${state2.from}"><input type="date" id="to" value="${state2.to}">
        <select id="emp"><option value="">${ui.esc(t('all_employees'))}</option>${userOptions().map((o) => `<option value="${o.value}" ${o.value === state2.employee ? 'selected' : ''}>${ui.esc(o.label)}</option>`).join('')}</select>
        <select id="cli"><option value="">${ui.esc(t('all_clients'))}</option>${[...state.clients.values()].sort((a, b) => a.name.localeCompare(b.name)).map((c) => `<option value="${c.id}" ${c.id === state2.client ? 'selected' : ''}>${ui.esc(c.name)}</option>`).join('')}</select>
        <select id="stage"><option value="">${ui.esc(t('stage'))}: ${ui.esc(t('all'))}</option>${state.refs.stages.map((s) => `<option ${s.name === state2.stage ? 'selected' : ''}>${ui.esc(s.name)}</option>`).join('')}</select>
      </div>
      <div class="card-body"><h3 style="margin-bottom:10px">${ui.esc(title)}</h3>
        ${rows.length ? ui.table({ columns, rows: rows.slice(0, 300) }) : ui.emptyState(t('no_results'))}
        ${rows.length > 300 ? `<p class="muted small">${rows.length} ${t('rows')} — ${t('excel')} ${t('export')}</p>` : ''}
      </div></section>`;
    el.querySelector('#rep').onchange = (e) => { state2.report = e.target.value; draw(); };
    el.querySelector('#from').onchange = (e) => { state2.from = e.target.value; draw(); };
    el.querySelector('#to').onchange = (e) => { state2.to = e.target.value; draw(); };
    el.querySelector('#emp').onchange = (e) => { state2.employee = e.target.value; draw(); };
    el.querySelector('#cli').onchange = (e) => { state2.client = e.target.value; draw(); };
    el.querySelector('#stage').onchange = (e) => { state2.stage = e.target.value; draw(); };
    el.querySelector('#expCsv').onclick = () => toCSV(rows, columns, `${state2.report}.csv`);
    el.querySelector('#expXls').onclick = () => toExcel(rows, columns, `${state2.report}.xls`, 'Report');
    el.querySelector('#printRep').onclick = () => {
      const co = company();
      ui.printHtml(`<div class="doc-head"><div><div class="doc-brand">MB ENGINEERING <span>– MEPiX</span></div>
        <div style="font-size:10px;color:#5a6a7a">${ui.esc(co.address || '')}</div></div>
        <div class="doc-meta"><b>${ui.esc(title)}</b><br>${state2.from || '—'} → ${state2.to || '—'}<br>${ui.fmtDate(ui.today())}</div></div>
        ${tableColumnsForPrint(columns, rows)}`, title);
    };
  };
  draw();
}

/* ============================== DAILY REPORTS ============================== */
export async function renderDailyReports(el) {
  const tab = location.hash.includes('team') ? 'team' : (isSuperAdmin() ? 'team' : 'mine');
  const users = activeUsers();
  let selUser = me().id;
  let selDate = ui.today();

  const drawMine = async () => {
    const auto = await rpc('daily_report_auto', { p_user: me().id, p_date: selDate });
    const existing = await db.select('daily_reports', { filter: { user_id: `eq.${me().id}`, report_date: `eq.${selDate}` }, limit: 1 });
    const rep = existing[0];
    const counts = auto.counts || {};
    el.innerHTML = `${pageHead(t('daily_my'), `${ui.fmtDate(selDate)} · ${ui.esc(me().display_name)}`,
      `${canWrite() ? `<button class="btn" id="regen">↻ ${ui.esc(t('daily_generate'))}</button>` : ''}
       ${canWrite() ? `<button class="btn primary" id="saveRep">${ui.esc(t('save'))}</button>` : ''}
       ${canWrite() ? `<button class="btn gold" id="submitRep">${ui.esc(t('daily_submit'))}</button>` : ''}`)}
      <div class="grid side">
        <div>
          ${ui.card(t('daily_generate'), `<div class="toolbar" style="padding:0 0 10px">
            <input type="date" id="dDate" value="${selDate}">
            <span class="badge ${rep ? (rep.status === 'Submitted' ? 'badge-green' : 'badge-neutral') : 'badge-amber'}">${ui.esc(t('daily_' + (rep ? rep.status.toLowerCase() : 'draft')))}</span>
          </div>
          <div class="kpis">${Object.entries(counts).map(([k, v]) => ui.kpi(k.replace(/_/g, ' '), ui.fmtNum(v))).join('')}</div>
          <h4 class="mini-head">${ui.esc(t('system_recorded'))}</h4>
          ${auto.items && auto.items.length ? `<div class="timeline">${auto.items.map((a) => `<div class="tl-item"><div class="tl-head"><b>${ui.esc(a.type)}</b><time>${new Date(a.occurred_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></div>
            <p>${ui.esc(a.subject || '')}${a.customer_name ? ' · ' + ui.esc(a.customer_name) : ''}${a.project_code ? ' · ' + ui.esc(a.project_code) : ''}</p></div>`).join('')}</div>` : `<p class="muted small">—</p>`}`)}
        </div>
        <div>
          ${ui.card(t('daily_narrative'), `<div class="form-grid one">
            ${ui.field({ name: 'narrative', label: t('daily_narrative'), type: 'textarea', rows: 8, value: rep?.narrative || '' })}
            ${ui.field({ name: 'obstacles', label: t('obstacles'), type: 'textarea', rows: 3, value: rep?.obstacles || '' })}
            ${ui.field({ name: 'tomorrow_plan', label: t('tomorrow'), type: 'textarea', rows: 3, value: rep?.tomorrow_plan || '' })}
            ${ui.field({ name: 'notes_management', label: t('notes_to_mgmt'), type: 'textarea', rows: 3, value: rep?.notes_management || '' })}
          </div>`)}
        </div>
      </div>`;
    el.querySelector('#dDate').onchange = (e) => { selDate = e.target.value; drawMine(); };
    el.querySelector('#regen').onclick = () => drawMine();
    const collect = () => {
      const g = (n) => el.querySelector(`[name="${n}"]`)?.value || null;
      return { narrative: g('narrative'), obstacles: g('obstacles'), tomorrow_plan: g('tomorrow_plan'), notes_management: g('notes_management') };
    };
    const save = async (submit) => {
      const auto = await rpc('daily_report_auto', { p_user: me().id, p_date: selDate });
      const data = { ...collect(), user_id: me().id, report_date: selDate, auto_body: auto, status: submit ? 'Submitted' : 'Draft' };
      if (submit) data.submitted_at = new Date().toISOString();
      const existing2 = await db.select('daily_reports', { filter: { user_id: `eq.${me().id}`, report_date: `eq.${selDate}` }, limit: 1 });
      let row;
      if (existing2.length) row = await db.update('daily_reports', existing2[0].id, data);
      else row = await db.insert('daily_reports', data);
      const versions = await db.select('daily_report_versions', { filter: { report_id: `eq.${row.id}` } });
      await db.insert('daily_report_versions', { report_id: row.id, version: versions.length + 1, narrative: data.narrative, auto_body: auto, saved_by: me().id });
      ui.toast(t('saved'), 'ok');
      drawMine();
    };
    el.querySelector('#saveRep').onclick = () => save(false);
    el.querySelector('#submitRep').onclick = () => save(true);
  };

  const drawTeam = async () => {
    const reports = await db.select('daily_reports', { order: 'report_date.desc', limit: 60 });
    const auto = selUser ? await rpc('daily_report_auto', { p_user: selUser, p_date: selDate }) : null;
    el.innerHTML = `${pageHead(t('daily_team'), `${reports.length}`)}
      <div class="grid side">
        <div>${ui.card(t('daily_title'), reports.length ? ui.table({
          columns: [
            { label: t('date'), render: (r) => ui.fmtDate(r.report_date) },
            { label: t('employee'), render: (r) => ui.esc(userName(r.user_id)) },
            { label: t('status'), render: (r) => ui.badge(t('daily_' + r.status.toLowerCase()), r.status === 'Submitted' ? 'green' : 'neutral') },
            { label: t('daily_narrative'), render: (r) => ui.esc((r.narrative || '').slice(0, 90)) },
          ], rows: reports,
        }) : ui.emptyState(t('no_results')))}</div>
        <div>${ui.card(t('daily_generate'), `<div class="toolbar" style="padding:0 0 10px">
            <select id="empSel">${users.map((u) => `<option value="${u.id}" ${u.id === selUser ? 'selected' : ''}>${ui.esc(u.display_name)}</option>`).join('')}</select>
            <input type="date" id="teamDate" value="${selDate}">
          </div>
          ${auto ? `<div class="kpis">${Object.entries(auto.counts || {}).map(([k, v]) => ui.kpi(k.replace(/_/g, ' '), ui.fmtNum(v))).join('')}</div>
            <h4 class="mini-head">${ui.esc(t('system_recorded'))}</h4>
            ${auto.items && auto.items.length ? `<div class="timeline">${auto.items.map((a) => `<div class="tl-item"><div class="tl-head"><b>${ui.esc(a.type)}</b><time>${new Date(a.occurred_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></div><p>${ui.esc(a.subject || '')}${a.customer_name ? ' · ' + ui.esc(a.customer_name) : ''}</p></div>`).join('')}</div>` : `<p class="muted small">—</p>`}
            <div class="toolbar" style="margin-top:10px;gap:8px">
              <button class="btn gold" id="printDaily">${ui.esc(t('print_pdf'))}</button>
              <button class="btn" id="openDaily">Open report</button>
              ${canWrite() ? `<button class="btn primary" id="saveDaily">Save report</button>` : ''}
            </div>` : ''}`)}</div>
      </div>`;
    el.querySelector('#empSel').onchange = (e) => { selUser = e.target.value; drawTeam(); };
    el.querySelector('#teamDate').onchange = (e) => { selDate = e.target.value; drawTeam(); };
    const dailyDoc = () => {
      const co = company();
      const c = auto.counts || {};
      return `<div class="doc-head"><div><div class="doc-brand">MB ENGINEERING <span>– MEPiX</span></div>
        <div style="font-size:10px;color:#5a6a7a">${ui.esc(co.address || '')}</div></div>
        <div class="doc-meta"><b>DAILY SALES ACTIVITY REPORT</b><br>${ui.fmtDate(selDate)}<br>${ui.esc(userName(selUser))}</div></div>
        <table><tbody>${Object.entries(c).map(([k, v]) => `<tr><th style="width:60%">${ui.esc(k.replace(/_/g, ' '))}</th><td>${v}</td></tr>`).join('')}</tbody></table>
        <h2>Recorded activity</h2>
        <ul>${(auto.items || []).map((a) => `<li>${ui.esc(a.type)} — ${ui.esc(a.subject || '')}${a.customer_name ? ' (' + ui.esc(a.customer_name) + ')' : ''}</li>`).join('') || '<li>—</li>'}</ul>
        <div class="doc-foot"><span>${ui.esc(t('system_recorded'))}</span><span>${ui.fmtDate(ui.today())}</span></div>`;
    };
    el.querySelector('#printDaily')?.addEventListener('click', () => ui.printHtml(dailyDoc(), 'Daily report'));
    el.querySelector('#openDaily')?.addEventListener('click', () => ui.openHtml(dailyDoc(), 'Daily report'));
    el.querySelector('#saveDaily')?.addEventListener('click', async () => {
      const btn = el.querySelector('#saveDaily');
      btn.disabled = true;
      try {
        const c = auto.counts || {};
        const lines = Object.entries(c).filter(([, v]) => v).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`);
        const items = (auto.items || []).map((a) => `${a.type} — ${a.subject || ''}${a.customer_name ? ' (' + a.customer_name + ')' : ''}`);
        const narrative = [...lines, ...(items.length ? ['Recorded activity:', ...items] : [])].join('\n') || 'No activity recorded for this day.';
        const existing = await db.select('daily_reports', { filter: { user_id: `eq.${selUser}`, report_date: `eq.${selDate}` }, limit: 1 });
        if (existing[0]) await db.update('daily_reports', existing[0].id, { narrative });
        else await db.insert('daily_reports', { user_id: selUser, report_date: selDate, status: 'Draft', narrative });
        ui.toast(t('saved') || 'Report saved', 'ok');
        await drawTeam();
      } catch (e) { ui.toast(e.message, 'err'); }
      btn.disabled = false;
    });
  };

  if (tab === 'team') await drawTeam(); else await drawMine();
}
