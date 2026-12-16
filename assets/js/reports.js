// reports.js — dashboard figures (same numbers as the workbook) and the visit report.

import { store, sel, stageInfo, followUpStatus, STAGES } from './store.js';
import * as ui from './ui.js';

const esc = ui.esc;

export function latestVisitDate() {
  const dates = store.all('visits').map((v) => v.date).filter(Boolean).sort();
  return dates.length ? dates[dates.length - 1] : ui.todayISO();
}

export function dailyReportText(dateISO) {
  const date = dateISO || latestVisitDate();
  const visits = store.all('visits').filter((v) => v.date === date);
  const header = `Visit report — ${ui.fmtDate(date)}`;
  if (!visits.length) return `${header}\n\nNo visits recorded on this date.`;
  const lines = visits.map((v, i) => {
    const client = sel.client(v.clientId);
    return [
      `${i + 1}) ${client ? client.name : '—'}${client && client.code ? ` (${client.code})` : ''}`,
      v.address ? `   Address: ${v.address}` : '',
      v.contactPerson ? `   Contact: ${v.contactPerson}${v.jobTitle ? `, ${v.jobTitle}` : ''}${v.phone ? ` — ${v.phone}` : ''}` : '',
      `   Purpose: ${v.purpose || '—'}`,
      `   What happened: ${v.whatHappened || '—'}`,
      v.nextAction ? `   Next step: ${v.nextAction}` : '',
      v.cardPhoto ? '   Business card: attached in the visit report' : '',
    ].filter(Boolean).join('\n');
  }).join('\n\n');
  return `${header}\nVisits: ${visits.length}\n\n${lines}`;
}

export function renderReports() {
  const projects = store.all('projects');
  const visits = store.all('visits');
  const clients = store.all('clients');
  const contacts = store.all('contacts');
  const suppliers = store.all('suppliers');
  const today = ui.todayISO();
  const month = today.slice(0, 7);

  const open = projects.filter((p) => stageInfo(p.stage).open);
  const closed = projects.filter((p) => !stageInfo(p.stage).open);
  const orders = projects.filter((p) => stageInfo(p.stage).order);
  const overdue = projects.filter((p) => followUpStatus(p).label === 'Overdue');
  const dueSoon = projects.filter((p) => followUpStatus(p).label === 'Due soon');
  const highPriority = projects.filter((p) => p.priority === 'High' && stageInfo(p.stage).open);

  // Values are never added across currencies.
  const byCurrency = new Map();
  for (const p of open) {
    const cur = p.currency || 'No currency';
    if (!byCurrency.has(cur)) byCurrency.set(cur, { open: 0, orders: 0 });
    byCurrency.get(cur).open += Number(p.expectedValue) || 0;
  }
  for (const p of orders) {
    const cur = p.currency || 'No currency';
    if (!byCurrency.has(cur)) byCurrency.set(cur, { open: 0, orders: 0 });
    byCurrency.get(cur).orders += Number(p.finalOrderValue) || 0;
  }
  const currencyRows = [...byCurrency.entries()].sort((a, b) => b[1].open - a[1].open);

  const byStage = new Map();
  for (const p of projects) byStage.set(p.stage, (byStage.get(p.stage) || 0) + 1);
  const stageRows = STAGES.map((s) => ({ name: s.name, n: byStage.get(s.name) || 0 })).filter((r) => r.n > 0).sort((a, b) => b.n - a.n);
  const maxStage = Math.max(1, ...stageRows.map((r) => r.n));

  const monthVisits = visits.filter((v) => String(v.date).startsWith(month));

  const months = [];
  const base = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
    months.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: new Intl.DateTimeFormat('en-GB', { month: 'short' }).format(d) });
  }
  const monthCounts = months.map((m) => visits.filter((v) => String(v.date).startsWith(m.key)).length);
  const maxMonth = Math.max(1, ...monthCounts);

  const dateISO = latestVisitDate();
  const reportText = dailyReportText(dateISO);

  const kpi = (label, value, hint) => `<div class="kpi"><div class="kpi-label">${esc(label)}</div><div class="kpi-value">${value}</div><div class="kpi-hint">${esc(hint)}</div></div>`;

  return `
    <div class="kpi-grid">
      ${kpi('Total projects', projects.length, `${clients.length} clients · ${suppliers.length} suppliers`)}
      ${kpi('Open projects', open.length, `${highPriority.length} high priority`)}
      ${kpi('Closed projects', closed.length, 'Closed – Won / Closed – Lost')}
      ${kpi('Orders won', orders.length, 'Order Won and later stages')}
      ${kpi('Overdue follow-ups', overdue.length, overdue.length ? 'Past the next follow-up date' : 'Nothing overdue')}
      ${kpi('Due in 7 days', dueSoon.length, 'Follow-up within a week')}
    </div>

    <div class="report-grid">
      <div class="card">
        <div class="card-head"><div class="card-title">Value by currency</div><div class="card-hint">Currencies are never added together</div></div>
        <div class="table-wrap">
          <table class="tbl"><thead><tr><th>Currency</th><th>Expected value (open)</th><th>Final order value (orders)</th></tr></thead>
          <tbody>${currencyRows.map(([cur, v]) => `<tr><td class="cell-code">${esc(cur)}</td><td class="cell-num">${ui.fmtNum(v.open)}</td><td class="cell-num">${ui.fmtNum(v.orders)}</td></tr>`).join('')}</tbody></table>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div class="card-title">Projects by stage</div><div class="card-hint">${projects.length} projects</div></div>
        <div class="card-body">
          <div class="bars">
            ${stageRows.map((r) => `<div class="bar-row"><div class="bar-label">${esc(r.name)}</div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.round((r.n / maxStage) * 100)}%"></div></div>
              <div class="bar-num">${r.n}</div></div>`).join('')}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div class="card-title">Follow-ups to act on</div><div class="card-hint">${overdue.length} overdue · ${dueSoon.length} due soon</div></div>
        <div class="card-body">
          ${(overdue.length + dueSoon.length) === 0 ? '<p style="font-size:12.5px;color:#8794A3">Nothing to act on.</p>' : `<div class="activity">
            ${[...overdue, ...dueSoon].slice(0, 8).map((p) => {
              const s = followUpStatus(p);
              return `<div class="activity-row"><div class="activity-dot" style="background:${s.label === 'Overdue' ? '#B4342B' : '#C99F4C'}"></div>
                <div class="activity-main"><div class="activity-title">${esc(p.name)}</div>
                <div class="activity-sub">${esc(p.code)} · ${esc(sel.clientName(p.clientId))} — ${esc(s.label)}${s.days != null ? ` (${Math.abs(s.days)} d)` : ''}</div></div></div>`;
            }).join('')}</div>`}
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div class="card-title">Visits — last 6 months</div><div class="card-hint">${monthVisits.length} this month · ${contacts.length} contacts on file</div></div>
        <div class="card-body">
          <div class="month-chart">
            ${months.map((m, i) => `<div class="month-col"><div class="month-val">${monthCounts[i] || ''}</div>
              <div class="month-bar${monthCounts[i] ? '' : ' is-empty'}" style="height:${Math.max(4, Math.round((monthCounts[i] / maxMonth) * 100))}%"></div>
              <div class="month-cap">${esc(m.label)}</div></div>`).join('')}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div class="card-title">Daily visit report</div><div class="card-hint">Ready to copy and send</div></div>
        <div class="card-body">
          <div class="row-actions" style="margin-bottom:10px">
            <input type="date" id="report-date" value="${esc(dateISO)}" class="date-input">
            <button class="btn btn-ghost btn-sm" type="button" data-action="report-refresh">${ui.icon('refresh')} Refresh</button>
            <button class="btn btn-gold btn-sm" type="button" data-action="report-copy">${ui.icon('copy')} Copy report</button>
          </div>
          <div class="report-out" id="report-out">${esc(reportText)}</div>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-head"><div class="card-title">Data</div><div class="card-hint">Storage is real, inside this browser</div></div>
      <div class="card-body">
        <p style="font-size:12.5px;color:#66788A;line-height:1.8;margin-bottom:12px">
          Everything you add or edit is saved in the browser database (IndexedDB) on this device and survives a reload.
          Export a JSON backup any time, import one back, or restore the demo data.
        </p>
        <div class="row-actions">
          <button class="btn btn-ghost btn-sm" type="button" data-action="export">${ui.icon('download')} Export backup (JSON)</button>
          <button class="btn btn-ghost btn-sm" type="button" data-action="import">${ui.icon('upload')} Import backup</button>
          <button class="btn btn-danger btn-sm" type="button" data-action="reset">${ui.icon('refresh')} Restore demo data</button>
          <input type="file" id="import-file" accept="application/json,.json" hidden>
        </div>
      </div>
    </div>`;
}
