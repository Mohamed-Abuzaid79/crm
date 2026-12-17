// screens/dashboard.js — control room, personal workspace and search results.
import { db } from '../api.js?v=22';
import { t } from '../i18n.js?v=22';
import * as ui from '../ui.js?v=22';
import * as ch from '../charts.js?v=22';
import { state, me, isSuperAdmin, canWrite, stageInfo, userName, clientName, supplierName, setting } from '../store.js?v=22';

export const PROJECT_COLS = 'id,project_code,name,customer_id,supplier_id,responsible_id,stage,priority,currency,expected_value,final_value,final_currency,probability,created_date,created_year,expected_close,actual_close,next_follow_up_date,health,archived_at,category,updated_at';

export function pageHead(title, sub, actions = '', crumbs = '') {
  return `<div class="page-head">
    <div>${crumbs ? `<div class="crumbs">${crumbs}</div>` : ''}<h1>${ui.esc(title)}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>
    ${actions ? `<div class="page-actions">${actions}</div>` : ''}
  </div>`;
}

export function ccyLines(byCcy) {
  const keys = Object.keys(byCcy).filter((k) => byCcy[k]);
  if (!keys.length) return `<span class="muted">—</span>`;
  return `<div class="kpi-ccy">${keys.sort().map((c) => `<span><span>${ui.esc(c)}</span><b>${ui.fmtNum(byCcy[c])}</b></span>`).join('')}</div>`;
}

function groupSum(rows, keyFn, valFn = () => 1) {
  const out = {};
  rows.forEach((r) => { const k = keyFn(r) || '—'; out[k] = (out[k] || 0) + (valFn(r) || 0); });
  return out;
}
function toSeries(obj) {
  return Object.entries(obj).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

export async function renderDashboard(el) {
  const meId = me().id;
  const [projects, quotes, followups, visits, customers, activities, reports] = await Promise.all([
    db.select('projects', { columns: PROJECT_COLS, filter: { archived_at: 'is.null' } }),
    db.select('quotations', { columns: 'id,number,status,expiry_date,value,currency,project_id,created_at' }),
    db.select('follow_ups', { columns: 'id,status,due_date,responsible_id,project_id,subject,type' }),
    db.select('visits', { columns: 'id,visit_date,visit_status,customer_id,responsible_id,purpose' }),
    db.select('customers', { columns: 'id,country,is_prospect,status,created_at' }),
    db.select('activities', { columns: 'id,type,subject,occurred_at,user_id,project_id', order: 'occurred_at.desc', limit: 8 }),
    db.select('daily_reports', { filter: { user_id: `eq.${meId}`, report_date: `eq.${ui.today()}` }, limit: 1 }),
  ]);

  const open = projects.filter((p) => stageInfo(p.stage).is_open);
  const won = projects.filter((p) => p.stage === 'Closed – Won' || p.stage === 'Order Won' || p.stage === 'Under Execution' || p.stage === 'Delivered');
  const lost = projects.filter((p) => p.stage === 'Closed – Lost');
  const hold = projects.filter((p) => p.stage === 'On Hold');
  const monthKey = ui.today().slice(0, 7);
  const newThisMonth = projects.filter((p) => (p.created_date || p.created_at || '').slice(0, 7) === monthKey);
  const activeQuotes = quotes.filter((q) => ['Sent', 'Under Review', 'Revised', 'Under Preparation', 'Draft'].includes(q.status));
  const pendingFu = followups.filter((f) => f.status !== 'Completed' && f.status !== 'Cancelled' && f.due_date);
  const overdueFu = pendingFu.filter((f) => f.due_date < ui.today());
  const upcomingVisits = visits.filter((v) => v.visit_date >= ui.today() && v.visit_status !== 'Cancelled');

  const pipeline = groupSum(open.filter((p) => p.expected_value), (p) => p.currency, (p) => Number(p.expected_value));
  const wonByCcy = groupSum(won.filter((p) => p.final_value || p.expected_value), (p) => p.final_currency || p.currency, (p) => Number(p.final_value || p.expected_value));
  const monthSales = groupSum(won.filter((p) => (p.actual_close || '').slice(0, 7) === monthKey), (p) => p.final_currency || p.currency, (p) => Number(p.final_value || p.expected_value));
  const targets = await db.select('sales_targets', { filter: { year: `eq.${new Date().getFullYear()}` } });
  const targetByCcy = groupSum(targets.filter((x) => !x.user_id && !x.month && !x.quarter), (x) => x.currency, (x) => Number(x.target_value));
  const achieve = Object.keys(targetByCcy).length
    ? Object.keys(targetByCcy).map((c) => `${c} ${Math.round(((wonByCcy[c] || 0) / targetByCcy[c]) * 100)}%`).join(' · ') : t('insufficient');

  const overdueProjects = open.filter((p) => p.health === 'Overdue' || p.health === 'At Risk');
  const noFollowUp = open.filter((p) => !p.next_follow_up_date);
  const expiringQuotes = activeQuotes.filter((q) => q.expiry_date && q.expiry_date >= ui.today() && q.expiry_date <= ui.addDays(ui.today(), 14));
  const criticalProjects = open.filter((p) => p.priority === 'Critical');

  const kpis = `<div class="kpis">
    ${ui.kpi(t('kpi_clients'), ui.fmtNum(customers.length), `${customers.filter((c) => c.is_prospect).length} ${ui.esc(t('prospect'))}`)}
    ${ui.kpi(t('kpi_active_clients'), ui.fmtNum(customers.filter((c) => !c.is_prospect).length), '', 'gold')}
    ${ui.kpi(t('kpi_contacts'), ui.fmtNum(state.refs.users.length ? await db.count('contacts') : 0))}
    ${ui.kpi(t('kpi_projects'), ui.fmtNum(projects.length))}
    ${ui.kpi(t('kpi_open'), ui.fmtNum(open.length), '', 'blue')}
    ${ui.kpi(t('kpi_new_month'), ui.fmtNum(newThisMonth.length), '', 'blue')}
    ${ui.kpi(t('kpi_won'), ui.fmtNum(won.length), '', 'green')}
    ${ui.kpi(t('kpi_lost'), ui.fmtNum(lost.length), '', 'red')}
    ${ui.kpi(t('kpi_hold'), ui.fmtNum(hold.length), '', 'gold')}
    ${ui.kpi(t('kpi_quotes'), ui.fmtNum(activeQuotes.length))}
    ${ui.kpi(t('kpi_followups'), ui.fmtNum(pendingFu.length))}
    ${ui.kpi(t('kpi_overdue'), ui.fmtNum(overdueFu.length), '', overdueFu.length ? 'red' : '')}
    ${ui.kpi(t('kpi_visits'), ui.fmtNum(upcomingVisits.length))}
  </div>
  <div class="kpis" style="margin-top:12px">
    <div class="kpi gold"><div class="kpi-label">${ui.esc(t('kpi_pipeline'))}</div>${ccyLines(pipeline)}</div>
    <div class="kpi green"><div class="kpi-label">${ui.esc(t('kpi_expected'))} / ${ui.esc(t('kpi_won'))}</div>${ccyLines(wonByCcy)}</div>
    <div class="kpi"><div class="kpi-label">${ui.esc(t('kpi_month_sales'))}</div>${ccyLines(monthSales)}</div>
    <div class="kpi"><div class="kpi-label">${ui.esc(t('kpi_target'))}</div>${Object.keys(targetByCcy).length ? ccyLines(targetByCcy) : `<div class="kpi-value" style="font-size:15px">${ui.esc(t('insufficient'))}</div>`}</div>
    <div class="kpi"><div class="kpi-label">${ui.esc(t('kpi_achievement'))}</div><div class="kpi-value" style="font-size:16px">${ui.esc(achieve)}</div></div>
  </div>`;

  const quick = `<div class="qa">
    ${canWrite() ? `<a href="#/projects/new"><span class="qico">＋</span>${ui.esc(t('projects_new'))}</a>` : ''}
    ${canWrite() ? `<a href="#/clients?new=1"><span class="qico">＋</span>${ui.esc(t('clients_new'))}</a>` : ''}
    ${canWrite() ? `<a href="#/contacts?new=1"><span class="qico">＋</span>${ui.esc(t('contacts_new'))}</a>` : ''}
    ${canWrite() ? `<a href="#/visits/new"><span class="qico">＋</span>${ui.esc(t('visit_new'))}</a>` : ''}
    ${canWrite() ? `<a href="#/followups?new=1"><span class="qico">＋</span>${ui.esc(t('followup_new'))}</a>` : ''}
    ${canWrite() ? `<a href="#/quotations?new=1"><span class="qico">＋</span>${ui.esc(t('quotation_new'))}</a>` : ''}
    ${canWrite() ? `<a href="#/activities?new=1"><span class="qico">＋</span>${ui.esc(t('activity_new'))}</a>` : ''}
    <a href="#/daily"><span class="qico">✎</span>${ui.esc(t('daily_my'))}</a>
  </div>`;

  const months = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i);
    months.push(d.toISOString().slice(0, 7));
  }
  const createdSeries = months.map((m) => projects.filter((p) => (p.created_date || p.created_at || '').slice(0, 7) === m).length);
  const wonSeries = months.map((m) => won.filter((p) => (p.actual_close || '').slice(0, 7) === m).length);

  const myProjects = open.filter((p) => p.responsible_id === meId);
  const myFuToday = pendingFu.filter((f) => f.responsible_id === meId && f.due_date === ui.today());
  const myOverdue = pendingFu.filter((f) => f.responsible_id === meId && f.due_date < ui.today());
  const myVisits = upcomingVisits.filter((v) => v.responsible_id === meId).slice(0, 5);

  const chartsRow = `<div class="grid c2">
    ${ui.card(t('chart_by_stage'), ch.donut(toSeries(groupSum(open, (p) => p.stage)), { centerLabel: t('kpi_open') }))}
    ${ui.card(t('chart_by_owner'), ch.barList(toSeries(groupSum(open, (p) => userName(p.responsible_id)))) )}
  </div>
  <div class="grid c2" style="margin-top:16px">
    ${ui.card(t('chart_pipeline_ccy'), ch.barList(toSeries(pipeline), { valueFmt: (v) => ui.fmtNum(v) }))}
    ${ui.card(t('chart_monthly'), ch.lineChart([
      { values: createdSeries, color: '#0A2E52', label: 'created' },
      { values: wonSeries, color: '#C99F4C', label: 'won' },
    ], { labels: months }))}
  </div>`;

  const personal = ui.card(t('my_projects') + ` (${myProjects.length})`, myProjects.length ? ui.table({
    columns: [
      { label: t('project_code'), render: (r) => `<span class="mono">${ui.esc(r.project_code)}</span>` },
      { label: t('project'), render: (r) => `<div class="cell-main">${ui.esc(r.name || '—')}</div><div class="cell-sub">${ui.esc(clientName(r.customer_id))}</div>` },
      { label: t('stage'), render: (r) => ui.badge(r.stage, ui.stageTone(r.stage)) },
      { label: t('next_followup'), render: (r) => r.next_follow_up_date ? ui.fmtDate(r.next_follow_up_date) : `<span class="badge badge-amber">${ui.esc(t('no_followup'))}</span>` },
    ], rows: myProjects.slice(0, 6),
  }) : ui.emptyState(t('no_results')), `<a class="link" href="#/projects">${ui.esc(t('all'))}</a>`);

  const teamBlock = isSuperAdmin() ? ui.card(t('management'), `<div class="grid c2">
      <div>
        <h4 class="mini-head">${ui.esc(t('team_activity'))}</h4>
        ${ch.barList(toSeries(groupSum(activities.filter((a) => a.occurred_at.slice(0, 10) === ui.today()), (a) => userName(a.user_id))), { valueFmt: (v) => ui.fmtNum(v) })}
        <h4 class="mini-head">${ui.esc(t('critical_projects'))}</h4>
        ${criticalProjects.length ? `<ul class="plain-list">${criticalProjects.slice(0, 6).map((p) => `<li><a href="#/projects/${p.id}"><span class="mono">${ui.esc(p.project_code)}</span> ${ui.esc(p.name || '')}</a></li>`).join('')}</ul>` : `<p class="muted small">—</p>`}
      </div>
      <div>
        <h4 class="mini-head">${ui.esc(t('no_followup'))} (${noFollowUp.length})</h4>
        ${noFollowUp.length ? `<ul class="plain-list">${noFollowUp.slice(0, 6).map((p) => `<li><a href="#/projects/${p.id}"><span class="mono">${ui.esc(p.project_code)}</span> ${ui.esc(clientName(p.customer_id))}</a></li>`).join('')}</ul>` : `<p class="muted small">—</p>`}
        <h4 class="mini-head">${ui.esc(t('expiring_quotes'))} (${expiringQuotes.length})</h4>
        ${expiringQuotes.length ? `<ul class="plain-list">${expiringQuotes.slice(0, 6).map((q) => `<li><a href="#/quotations/${q.id}">${ui.esc(q.number)} · ${ui.fmtDate(q.expiry_date)}</a></li>`).join('')}</ul>` : `<p class="muted small">—</p>`}
      </div>
    </div>`) : '';

  el.innerHTML = `
    ${pageHead(t('nav_dashboard'), `${ui.fmtDate(ui.today())} · ${ui.esc(me().display_name)}`)}
    ${kpis}
    <div class="section" style="margin-top:18px">${ui.card(t('quick_actions'), quick)}</div>
    ${chartsRow}
    <div class="grid side" style="margin-top:16px">
      ${personal}
      <div>
        ${ui.card(t('my_followups_today') + ` (${myFuToday.length})`, myFuToday.length ? `<ul class="plain-list">${myFuToday.map((f) => `<li>${ui.esc(f.subject || f.type)}${f.project_id ? '' : ''}</li>`).join('')}</ul>` : `<p class="muted small">—</p>`)}
        <div style="height:16px"></div>
        ${ui.card(t('my_overdue') + ` (${myOverdue.length})`, myOverdue.length ? `<ul class="plain-list">${myOverdue.map((f) => `<li>${ui.esc(f.subject || f.type)} · ${ui.fmtDate(f.due_date)}</li>`).join('')}</ul>` : `<p class="muted small">—</p>`)}
        <div style="height:16px"></div>
        ${ui.card(t('my_daily_status'), reports.length ? `<p>${ui.badge(t('daily_' + reports[0].status.toLowerCase()), reports[0].status === 'Submitted' ? 'green' : 'neutral')}</p>` : `<p class="muted small">${ui.esc(t('daily_draft'))}</p><a class="btn sm primary" href="#/daily">${ui.esc(t('daily_generate'))}</a>`)}
      </div>
    </div>
    ${teamBlock ? `<div style="margin-top:16px">${teamBlock}</div>` : ''}
  `;
}

export async function renderMyWorkspace(el) {
  const meId = me().id;
  const [projects, followups, visits, activities, quotes] = await Promise.all([
    db.select('projects', { columns: PROJECT_COLS, filter: { responsible_id: `eq.${meId}`, archived_at: 'is.null' }, order: 'next_follow_up_date.asc' }),
    db.select('follow_ups', { filter: { responsible_id: `eq.${meId}` }, order: 'due_date.asc' }),
    db.select('visits', { filter: { responsible_id: `eq.${meId}` }, order: 'visit_date.desc' }),
    db.select('activities', { filter: { user_id: `eq.${meId}` }, order: 'occurred_at.desc', limit: 15 }),
    db.select('quotations', { filter: { created_by: `eq.${meId}` }, order: 'created_at.desc', limit: 10 }),
  ]);
  const open = projects.filter((p) => stageInfo(p.stage).is_open);
  const pending = followups.filter((f) => f.status !== 'Completed' && f.status !== 'Cancelled');
  el.innerHTML = `${pageHead(t('nav_my'), ui.esc(me().display_name))}
    <div class="kpis">
      ${ui.kpi(t('my_projects'), ui.fmtNum(open.length), '', 'blue')}
      ${ui.kpi(t('my_followups_today'), ui.fmtNum(pending.filter((f) => f.due_date === ui.today()).length))}
      ${ui.kpi(t('my_overdue'), ui.fmtNum(pending.filter((f) => f.due_date && f.due_date < ui.today()).length), '', 'red')}
      ${ui.kpi(t('my_visits'), ui.fmtNum(visits.filter((v) => v.visit_date >= ui.today()).length))}
      ${ui.kpi(t('my_quotes'), ui.fmtNum(quotes.length))}
    </div>
    <div class="grid side" style="margin-top:16px">
      ${ui.card(t('my_projects'), ui.table({
        columns: [
          { label: t('project_code'), render: (r) => `<span class="mono">${ui.esc(r.project_code)}</span>` },
          { label: t('client'), render: (r) => ui.esc(clientName(r.customer_id)) },
          { label: t('stage'), render: (r) => ui.badge(r.stage, ui.stageTone(r.stage)) },
          { label: t('health'), render: (r) => ui.badge(r.health || '—', ui.healthTone(r.health)) },
        ], rows: projects,
      }))}
      <div>
        ${ui.card(t('my_followups_today'), pending.filter((f) => f.due_date <= ui.today()).length
          ? `<ul class="plain-list">${pending.filter((f) => f.due_date <= ui.today()).map((f) => `<li>${ui.esc(f.subject || f.type)} <span class="muted">· ${ui.fmtDate(f.due_date)}</span></li>`).join('')}</ul>`
          : `<p class="muted small">—</p>`)}
        <div style="height:16px"></div>
        ${ui.card(t('my_activity'), activities.length ? `<div class="timeline">${activities.map((a) => `<div class="tl-item"><div class="tl-head"><b>${ui.esc(a.type)}</b><time>${ui.fmtDateTime(a.occurred_at)}</time></div><p>${ui.esc(a.subject || '')}</p></div>`).join('')}</div>` : `<p class="muted small">—</p>`)}
      </div>
    </div>`;
}

export async function renderSearchResults(el, params) {
  const q = params.q || '';
  const rows = q ? await (await import('../api.js')).rpc('global_search', { p_q: q }) : [];
  el.innerHTML = `${pageHead(t('nav_search'), `${ui.esc(q)} · ${rows.length}`)}
    ${ui.card(t('search'), rows.length ? `<ul class="plain-list">${rows.map((r) => `<li><span class="badge badge-neutral">${ui.esc(r.kind)}</span> <a href="#/${r.screen}${r.kind === 'client' || r.kind === 'project' ? '/' + r.id : ''}">${ui.esc(r.label)}</a> <span class="muted small">${ui.esc(r.sub || '')}</span></li>`).join('')}</ul>` : ui.emptyState(t('no_results')))}`;
}

/* ============================== NEEDS ME ============================== */
export async function renderNeeds(el) {
  const today = ui.today();
  const [fus, projects] = await Promise.all([
    db.select('follow_ups', { order: 'due_date.asc', limit: 1000 }),
    db.select('projects', { columns: PROJECT_COLS, filter: { archived_at: 'is.null' }, order: 'updated_at.desc', limit: 1000 }),
  ]);
  const lateFu = (fus || []).filter((f) => f.status !== 'Completed' && f.status !== 'Cancelled' && f.due_date && f.due_date <= today);
  const fuProj = new Set(lateFu.map((f) => f.project_id).filter(Boolean));
  const active = (projects || []).filter((p) => { const s = stageInfo(p.stage); return s.is_open && !s.is_won; });
  const overdueProj = active.filter((p) => p.next_follow_up_date && p.next_follow_up_date <= today && !fuProj.has(p.id));
  const stalled = active.filter((p) => !p.next_follow_up_date && !p.next_action);
  const noValue = active.filter((p) => p.expected_value === null || p.expected_value === undefined || p.expected_value === '');
  const projIds = new Set([...overdueProj.map((p) => p.id), ...stalled.map((p) => p.id), ...noValue.map((p) => p.id)]);
  const total = lateFu.length + projIds.size;
  const daysLate = (d) => Math.max(0, Math.round((new Date(today) - new Date(d)) / 86400000));

  overdueProj.sort((a, b) => String(a.next_follow_up_date).localeCompare(String(b.next_follow_up_date)));
  stalled.sort((a, b) => (Number(b.expected_value) || 0) - (Number(a.expected_value) || 0));
  noValue.sort((a, b) => String(a.created_date || '9999').localeCompare(String(b.created_date || '9999')));

  const fuTable = ui.table({
    empty: t('needs_empty'),
    columns: [
      { label: t('due_date'), render: (r) => `<span class="badge ${r.due_date < today ? 'badge-red' : ''}">${ui.fmtDate(r.due_date)}</span>` },
      { label: t('type'), hideSm: true, render: (r) => ui.esc(r.type || '—') },
      { label: t('meeting_summary'), render: (r) => `<div class="cell-main">${ui.esc(r.subject || '—')}</div><div class="cell-sub">${ui.esc(r.customer_id ? clientName(r.customer_id) : '')}</div>` },
      { label: t('owner'), hideSm: true, render: (r) => ui.esc(r.responsible_id ? userName(r.responsible_id) : '—') },
      { label: '', align: 'num', render: (r) => (r.due_date < today ? `<span class="muted small">${daysLate(r.due_date)} ${ui.esc(t('needs_days_late'))}</span>` : `<span class="muted small">${ui.esc(t('due_today'))}</span>`) },
    ],
    rows: lateFu,
  });

  const projTable = (rows, mode) => ui.table({
    empty: t('needs_empty'),
    columns: [
      { label: t('project_code'), render: (r) => `<a class="mono" href="#/projects/${r.id}">${ui.esc(r.project_code)}</a>` },
      { label: t('project'), render: (r) => `<div class="cell-main">${ui.esc(r.name || '—')}</div><div class="cell-sub">${ui.esc(clientName(r.customer_id))}</div>` },
      { label: t('stage'), hideSm: true, render: (r) => ui.badge(r.stage, ui.stageTone(r.stage)) },
      { label: t('owner'), hideSm: true, render: (r) => ui.esc(r.responsible_id ? userName(r.responsible_id) : (r.responsible_text || '—')) },
      { label: t('expected_value'), align: 'num', render: (r) => (r.expected_value === null || r.expected_value === undefined || r.expected_value === '' ? `<span class="muted">—</span>` : ui.fmtMoney(r.expected_value, r.currency)) },
      { label: t('next_followup'), hideSm: true, render: (r) => (mode === 'overdue' && r.next_follow_up_date ? `<span class="badge badge-red">${ui.fmtDate(r.next_follow_up_date)}</span><div class="cell-sub">${daysLate(r.next_follow_up_date)} ${ui.esc(t('needs_days_late'))}</div>` : `<span class="muted">—</span>`) },
      { label: t('health'), render: (r) => ui.badge(r.health || '—', ui.healthTone(r.health)) },
    ],
    rows,
  });

  el.innerHTML = `${pageHead(t('needs_title'), `${total} ${ui.esc(t('needs_items'))}`)}
    <div class="stack">
      ${ui.card(`${t('needs_fu')} · ${lateFu.length}`, fuTable)}
      ${ui.card(`${t('needs_overdue_proj')} · ${overdueProj.length}`, projTable(overdueProj, 'overdue'))}
      ${ui.card(`${t('needs_stalled')} · ${stalled.length}`, projTable(stalled, 'stalled'))}
      ${ui.card(`${t('needs_novalue')} · ${noValue.length}`, projTable(noValue, 'novalue'))}
    </div>`;
}
