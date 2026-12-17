// screens/admin.js — users, system settings, audit log, import/export, backup.
import { db, rpc, auth, config } from '../api.js?v=13';
import { t, lang } from '../i18n.js?v=13';
import * as ui from '../ui.js?v=13';
import { toCSV, toExcel, toJSON } from '../export.js?v=13';
import { state, canWrite, isSuperAdmin, me, loadRefs, userName } from '../store.js?v=13';
import { pageHead } from './dashboard.js?v=13';

function inviteUrl(token) { return `${location.origin}${location.pathname}#/invite/${token}`; }

/* ============================== USERS ============================== */

function relTime(ts) {
  if (!ts) return '—';
  const mins = Math.round((Date.now() - new Date(ts).getTime()) / 60000);
  if (mins < 1) return t('just_now');
  const rtf = new Intl.RelativeTimeFormat(lang() === 'ar' ? 'ar' : 'en', { numeric: 'auto' });
  if (mins < 60) return rtf.format(-mins, 'minute');
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return rtf.format(-hrs, 'hour');
  return rtf.format(-Math.round(hrs / 24), 'day');
}

function sessionsCard(sessions) {
  const ONLINE_MS = 6 * 60 * 1000;
  const isOn = (s) => s.last_seen && (Date.now() - new Date(s.last_seen).getTime()) < ONLINE_MS;
  const rows = (sessions || []).map((s) => {
    const on = isOn(s);
    const status = on
      ? `<span class="badge green">${ui.esc(t('online_now'))}</span>`
      : (s.last_seen
        ? `<span class="badge neutral">${ui.esc(t('last_seen'))}: ${ui.esc(relTime(s.last_seen))}</span>`
        : (s.last_sign_in_at ? `<span class="badge neutral">${ui.esc(t('last_seen'))}: ${ui.esc(relTime(s.last_sign_in_at))}</span>` : `<span class="badge neutral">${ui.esc(t('never_signed_in'))}</span>`));
    const since = on && s.last_started ? `<div class="cell-sub">${ui.esc(t('open_since'))} ${ui.esc(relTime(s.last_started))}</div>` : '';
    const count = `<div class="cell-sub">${ui.esc(t('sign_in_count'))}: ${s.sign_in_count || 0}</div>`;
    return `<li style="display:flex;justify-content:space-between;align-items:flex-start;gap:14px;padding:9px 0;border-bottom:1px solid #eef1f5">
      <div><div class="cell-main">${ui.esc(s.display_name)}</div><div class="cell-sub">${ui.esc(s.email || '')} · ${ui.esc(t(s.role))}</div></div>
      <div style="text-align:end">${status}${since}${count}</div>
    </li>`;
  }).join('');
  return ui.card(t('sessions_title'), `<p class="muted small" style="margin:0 0 6px">${ui.esc(t('sessions_note'))}</p>
    ${rows ? `<ul class="plain-list" style="margin:0;padding:0;list-style:none">${rows}</ul>` : `<p class="muted small">${ui.esc(t('no_sessions'))}</p>`}`);
}

function historyModal(u) {
  ui.modal({
    title: `${t('sign_in_history')} — ${u.display_name}`, size: 'md',
    body: `<div id="histBox"><p class="muted small">${ui.esc(t('loading'))}</p></div>`,
    actions: [{ label: t('close'), kind: 'ghost' }],
  });
  rpc('admin_user_session_history', { p_user: u.id }).then((rows) => {
    const box = document.getElementById('histBox');
    if (!box) return;
    if (!rows || !rows.length) { box.innerHTML = `<p class="muted small">${ui.esc(t('no_sessions'))}</p>`; return; }
    box.innerHTML = `<p class="muted small">${ui.esc(t('history_note'))}</p>
      <table class="table"><thead><tr>
        <th>${ui.esc(t('started_at'))}</th><th>${ui.esc(t('ended_at'))}</th><th>${ui.esc(t('duration'))}</th><th>${ui.esc(t('device'))}</th>
      </tr></thead><tbody>${rows.map((r) => `<tr>
        <td>${ui.esc(ui.fmtDateTime(r.started_at))}</td>
        <td>${r.ended_at ? ui.esc(ui.fmtDateTime(r.ended_at)) : `<span class="muted">${ui.esc(t('not_closed'))}</span>`}</td>
        <td>${r.minutes >= 60 ? Math.floor(r.minutes / 60) + 'h ' + (r.minutes % 60) + 'm' : r.minutes + 'm'}</td>
        <td class="small">${ui.esc(String(r.user_agent || '').slice(0, 34))}</td>
      </tr>`).join('')}</tbody></table>`;
  }).catch((e) => {
    const box = document.getElementById('histBox');
    if (box) box.innerHTML = `<p class="muted small">${ui.esc(e.message || '')}</p>`;
  });
}

export async function renderUsers(el) {
  if (!isSuperAdmin()) { el.innerHTML = ui.emptyState(t('permission_denied')); return; }
  const users = await db.select('app_users', { order: 'display_name.asc' });
  let sessions = [];
  try { sessions = await rpc('admin_user_sessions'); } catch (e) { sessions = []; }
  const roleOpts = [{ value: 'full_access', label: t('full_access') }, { value: 'super_admin', label: t('super_admin') }, { value: 'readonly', label: t('readonly') }];
  el.innerHTML = `${pageHead(t('users_title'), `${users.length}`, `<button class="btn primary" id="newUser">＋ ${ui.esc(t('user_new'))}</button>`)}
    <div style="margin-bottom:16px">${sessionsCard(sessions)}</div>
    <section class="card">${ui.table({
      columns: [
        { label: t('name'), render: (r) => `<div class="cell-main">${ui.esc(r.display_name)}</div><div class="cell-sub">${ui.esc(r.email || '')}</div>` },
        { label: t('initials'), render: (r) => `<span class="mono">${ui.esc(r.initials)}</span>` },
        { label: t('role'), render: (r) => ui.badge(t(r.role), r.role === 'super_admin' ? 'gold' : r.role === 'full_access' ? 'blue' : 'neutral') },
        { label: t('status'), render: (r) => ui.badge(r.is_active ? t('active') : t('inactive'), r.is_active ? 'green' : 'neutral') },
        { label: '', align: 'num', render: (r) => `<div class="btn-row" style="justify-content:flex-end">
            <button class="btn sm ghost" data-hist="${r.id}">${ui.esc(t('sign_in_history'))}</button>
            <button class="btn sm ghost" data-edit="${r.id}">${ui.esc(t('edit'))}</button>
            <button class="btn sm ghost" data-reset="${r.id}">${ui.esc(t('reset_password'))}</button>
            <button class="btn sm ghost" data-toggle="${r.id}">${ui.esc(r.is_active ? t('deactivate') : t('activate'))}</button>
            <button class="btn sm ghost" data-del="${r.id}">${ui.esc(t('delete'))}</button>
          </div>` },
      ], rows: users,
    })}</section>`;

  const accountForm = (u) => {
    ui.formDialog({
      title: u ? `${t('edit')} — ${u.display_name}` : t('user_new'),
      fields: [
        { name: 'display_name', label: t('name'), required: true },
        { name: 'initials', label: t('initials'), required: true, hint: 'e.g. MA — used inside project codes' },
        { name: 'email', label: t('email_address'), type: 'email', required: true },
        { name: 'job_title', label: t('job_title') },
        { name: 'role', label: t('role'), type: 'select', options: roleOpts },
        { name: 'password', label: t('password'), type: 'password', required: !u, hint: u ? 'Leave empty to keep the current password' : 'At least 8 characters. He signs in with it directly.' },
      ],
      values: u
        ? { display_name: u.display_name, initials: u.initials, email: u.email, job_title: u.job_title || '', role: u.role, password: '' }
        : { role: 'full_access' },
      onSubmit: async (d) => {
        if (u) {
          await rpc('admin_update_user', {
            p_user_id: u.id, p_email: d.email, p_display_name: d.display_name, p_initials: d.initials,
            p_role: d.role, p_job_title: d.job_title || null, p_password: d.password || null,
          });
        } else {
          await rpc('admin_create_user', {
            p_email: d.email, p_display_name: d.display_name, p_initials: d.initials,
            p_role: d.role, p_job_title: d.job_title || null, p_password: d.password,
          });
        }
        await loadRefs(true);
        ui.toast(t('saved'), 'ok');
        renderUsers(el);
      },
    });
  };

  el.querySelector('#newUser')?.addEventListener('click', () => accountForm(null));
  el.querySelectorAll('[data-hist]').forEach((b) => b.addEventListener('click', () => {
    const u = users.find((x) => x.id === b.dataset.hist);
    if (u) historyModal(u);
  }));
  el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
    const u = users.find((x) => x.id === b.dataset.edit);
    if (u) accountForm(u);
  }));
  el.querySelectorAll('[data-reset]').forEach((b) => b.addEventListener('click', () => {
    const u = users.find((x) => x.id === b.dataset.reset);
    if (!u) return;
    ui.formDialog({
      title: t('reset_password'),
      fields: [{ name: 'password', label: t('new_password'), type: 'password', required: true, hint: u.email }],
      onSubmit: async (d) => {
        await rpc('admin_set_password', { p_user_id: u.id, p_password: d.password });
        ui.toast(t('saved'), 'ok');
      },
    });
  }));
  el.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', async () => {
    const u = users.find((x) => x.id === b.dataset.toggle);
    if (u.id === me().id) { ui.toast(t('permission_denied'), 'err'); return; }
    await db.update('app_users', u.id, { is_active: !u.is_active });
    await loadRefs(true);
    renderUsers(el);
  }));
  el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
    const u = users.find((x) => x.id === b.dataset.del);
    if (!u) return;
    if (u.id === me().id) { ui.toast(t('permission_denied'), 'err'); return; }
    ui.modal({
      title: t('delete'),
      body: `<p>${ui.esc(t('confirm_delete'))}</p>
        <p class="muted"><b>${ui.esc(u.display_name)}</b> · ${ui.esc(u.email || '')} · ${ui.esc(t(u.role))}</p>
        <p class="hint">This removes the CRM account and its sign-in completely. The person can no longer sign in. This cannot be undone.</p>`,
      actions: [
        { label: t('cancel'), kind: 'ghost' },
        { label: t('delete'), kind: 'primary', onClick: async ({ close }) => {
          try {
            await rpc('admin_delete_user', { p_user_id: u.id });
            close();
            await loadRefs(true);
            ui.toast(t('deleted'), 'ok');
            renderUsers(el);
          } catch (e) { ui.toast(e.message || t('something_wrong'), 'err'); }
        } },
      ],
    });
  }));
}

function showInvite(token, email) {
  const url = inviteUrl(token);
  ui.modal({
    title: t('invite_link'), size: 'md',
    body: `<p class="muted">${ui.esc(email)}</p>
      <div class="field"><input id="inviteUrl" value="${ui.esc(url)}" readonly></div>
      <p class="hint">${ui.esc(t('set_password'))} — ${ui.esc(t('password_hint'))}</p>`,
    actions: [
      { label: t('close'), kind: 'ghost' },
      { label: t('copy_link'), kind: 'primary', onClick: async ({ root, close }) => {
        const input = root.querySelector('#inviteUrl');
        try { await navigator.clipboard.writeText(input.value); ui.toast(t('saved'), 'ok'); }
        catch (e) { input.select(); }
        close();
      } },
    ],
  });
}

/* ============================== SETTINGS ============================== */
export async function renderSettings(el) {
  if (!isSuperAdmin()) { el.innerHTML = ui.emptyState(t('permission_denied')); return; }
  const [cities, seq] = await Promise.all([
    db.select('cities', { order: 'sort_order.asc' }),
    db.select('city_serials'),
  ]);
  const company = state.refs.settings.company || {};
  const demo = state.refs.settings.demo || {};
  const serials = Object.fromEntries(seq.map((s) => [s.city_code, s.last_serial]));
  el.innerHTML = `${pageHead(t('settings_title'), '', canWrite() ? `<button class="btn primary" id="saveCompany">${ui.esc(t('save_changes'))}</button>` : '')}
    <div class="grid c2">
      ${ui.card(t('company_info'), `<div class="form-grid">
        ${ui.field({ name: 'name', label: t('name'), value: company.name || '' })}
        ${ui.field({ name: 'brand', label: 'Brand', value: company.brand || '' })}
        ${ui.field({ name: 'address', label: t('address'), value: company.address || '' })}
        ${ui.field({ name: 'phone', label: t('phone'), value: company.phone || '' })}
        ${ui.field({ name: 'email', label: t('email'), value: company.email || '' })}
        ${ui.field({ name: 'tax_no', label: 'Tax registration', value: company.tax_no || '' })}
      </div>`)}
      ${ui.card(t('cities_title'), `${ui.table({
        columns: [
          { label: t('city'), render: (r) => ui.esc(r.name) },
          { label: t('client_code'), render: (r) => `<span class="mono">${ui.esc(r.code)}</span>` },
          { label: t('next_serial'), align: 'num', render: (r) => (serials[r.code] || 0) + 1 },
        ], rows: cities,
      })}<p class="muted small" style="margin-top:10px">${ui.esc(t('next_serial'))}: ${ui.esc(state.refs.settings.project_id_format?.pattern || 'CLIENT/RESPONSIBLE/SERIAL')}</p>`)}
      ${ui.card(t('stages_title'), `<ul class="plain-list">${state.refs.stages.map((s) => `<li>${ui.badge(s.name, ui.stageTone(s.name))} <span class="muted small">${ui.esc(s.bucket)} · ${s.is_open ? t('open') : t('done')}</span></li>`).join('')}</ul>`)}
      ${ui.card(t('demo_mode'), `<p>${ui.badge(demo.enabled ? t('active') : t('inactive'), demo.enabled ? 'amber' : 'green')}</p>
        <p class="muted small">${ui.esc(demo.note || '')}</p>
        ${canWrite() ? `<button class="btn ${demo.enabled ? 'danger' : ''}" id="toggleDemo">${ui.esc(demo.enabled ? t('deactivate') : t('activate'))}</button>` : ''}`)}
    </div>`;
  el.querySelector('#saveCompany')?.addEventListener('click', async () => {
    const data = {};
    ['name', 'brand', 'address', 'phone', 'email', 'tax_no'].forEach((k) => { data[k] = el.querySelector(`[name="${k}"]`).value; });
    await db.update('settings', 'company', { value: data, updated_at: new Date().toISOString() });
    await loadRefs(true);
    ui.toast(t('saved'), 'ok');
    renderSettings(el);
  });
  el.querySelector('#toggleDemo')?.addEventListener('click', async () => {
    const value = { ...demo, enabled: !demo.enabled };
    await db.update('settings', 'demo', { value, updated_at: new Date().toISOString() });
    await loadRefs(true);
    ui.toast(t('saved'), 'ok');
    renderSettings(el);
  });
}

/* ============================== AUDIT ============================== */
export async function renderAudit(el) {
  if (!isSuperAdmin()) { el.innerHTML = ui.emptyState(t('permission_denied')); return; }
  let entity = '';
  const draw = async () => {
    const opts = { order: 'at.desc', limit: 200 };
    if (entity) opts.filter = { entity_type: `eq.${entity}` };
    const rows = await db.select('audit_log', opts);
    el.innerHTML = `${pageHead(t('audit_title'), `${rows.length}`, `<button class="btn" id="expXls">${ui.esc(t('excel'))}</button>`)}
      <section class="card">
        <div class="toolbar"><select id="ent"><option value="">${ui.esc(t('type'))}: ${ui.esc(t('all'))}</option>${[...new Set(rows.map((r) => r.entity_type))].sort().map((e) => `<option ${e === entity ? 'selected' : ''}>${ui.esc(e)}</option>`).join('')}</select></div>
        ${ui.table({
          columns: [
            { label: t('date'), render: (r) => `<div class="cell-main">${ui.fmtDate(r.at)}</div><div class="cell-sub">${new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>` },
            { label: t('employee'), render: (r) => ui.esc(r.user_id ? userName(r.user_id) : 'system') },
            { label: t('type'), render: (r) => `<span class="mono">${ui.esc(r.entity_type)}</span>` },
            { label: t('actions'), render: (r) => ui.badge(r.action, r.action === 'create' ? 'green' : r.action === 'delete' ? 'red' : 'blue') },
            { label: 'ID', hideSm: true, render: (r) => `<span class="mono small">${ui.esc((r.entity_id || '').slice(0, 8))}</span>` },
          ], rows,
        })}
      </section>`;
    el.querySelector('#ent').onchange = (e) => { entity = e.target.value; draw(); };
    el.querySelector('#expXls').onclick = () => toExcel(rows, [{ key: 'at', label: 'When' }, { key: 'entity_type', label: 'Entity' }, { key: 'action', label: 'Action' }, { key: 'entity_id', label: 'Record' }], 'audit.xls', 'Audit');
  };
  await draw();
}

/* ============================== IMPORT / EXPORT ============================== */
export async function renderData(el) {
  el.innerHTML = `${pageHead(t('data_title'), '')}
    <div class="grid c2">
      ${ui.card(t('export'), `<p class="muted">${ui.esc(t('export_all'))}</p>
        <div class="btn-row"><button class="btn" id="expClients">${ui.esc(t('clients_title'))} · CSV</button>
        <button class="btn" id="expProjects">${ui.esc(t('projects_title'))} · Excel</button>
        <button class="btn" id="expContacts">${ui.esc(t('contacts_title'))} · CSV</button>
        <button class="btn" id="expQuotes">${ui.esc(t('quotations_title'))} · Excel</button></div>`)}
      ${ui.card(t('import_preview'), `<p class="muted">${ui.esc(t('import_summary'))}</p>
        <div class="field"><label>${ui.esc(t('type'))}</label><select id="impType"><option value="customers">${ui.esc(t('clients_title'))}</option><option value="contacts">${ui.esc(t('contacts_title'))}</option></select></div>
        <div class="field"><label>${ui.esc(t('file_name'))}</label><input type="file" id="impFile" accept=".csv"></div>
        <button class="btn" id="tpl">${ui.esc(t('download_template'))}</button>
        <div id="impResult" style="margin-top:12px"></div>`)}
    </div>`;
  el.querySelector('#expClients').onclick = async () => toCSV(await db.select('customers', { order: 'name.asc' }), [{ key: 'code', label: 'Code' }, { key: 'name', label: 'Client' }, { key: 'city', label: 'City' }, { key: 'country', label: 'Country' }, { key: 'phone', label: 'Phone' }, { key: 'email', label: 'Email' }], 'clients.csv');
  el.querySelector('#expContacts').onclick = async () => toCSV(await db.select('contacts', { order: 'name.asc' }), [{ key: 'name', label: 'Name' }, { key: 'job_title', label: 'Title' }, { key: 'mobile', label: 'Mobile' }, { key: 'email', label: 'Email' }], 'contacts.csv');
  el.querySelector('#expProjects').onclick = async () => toExcel(await db.select('projects', { order: 'project_code.asc' }), [{ key: 'project_code', label: 'Project code' }, { key: 'name', label: 'Project' }, { key: 'stage', label: 'Stage' }, { key: 'expected_value', label: 'Value' }, { key: 'currency', label: 'Currency' }], 'projects.xls', 'Projects');
  el.querySelector('#expQuotes').onclick = async () => toExcel(await db.select('quotations', { order: 'created_at.desc' }), [{ key: 'number', label: 'Number' }, { key: 'status', label: 'Status' }, { key: 'value', label: 'Value' }, { key: 'currency', label: 'Currency' }], 'quotations.xls', 'Quotations');
  el.querySelector('#tpl').onclick = () => {
    const type = el.querySelector('#impType').value;
    const cols = type === 'customers'
      ? [{ key: 'name', label: 'name' }, { key: 'city', label: 'city' }, { key: 'country', label: 'country' }, { key: 'phone', label: 'phone' }, { key: 'email', label: 'email' }]
      : [{ key: 'name', label: 'name' }, { key: 'job_title', label: 'job_title' }, { key: 'mobile', label: 'mobile' }, { key: 'email', label: 'email' }, { key: 'client_name', label: 'client_name' }];
    toCSV([], cols, `${type}_template.csv`);
  };
  el.querySelector('#impFile').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    const head = lines[0].split(',').map((h) => h.replace(/^"|"$/g, '').trim().toLowerCase());
    const rows = lines.slice(1).map((l) => {
      const cells = l.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"'));
      return Object.fromEntries(head.map((h, i) => [h, (cells[i] || '').trim()]));
    });
    const type = el.querySelector('#impType').value;
    const errors = []; const valid = [];
    for (const [i, r] of rows.entries()) {
      if (!r.name) { errors.push(`Row ${i + 2}: name is required`); continue; }
      if (type === 'customers') {
        const dup = [...state.clients.values()].find((c) => c.name.trim().toLowerCase() === r.name.trim().toLowerCase());
        if (dup) { errors.push(`Row ${i + 2}: duplicate client "${r.name}"`); continue; }
        valid.push({ name: r.name, city: r.city || null, country: r.country || null, phone: r.phone || null, email: r.email || null, is_prospect: true, status: 'Prospect' });
      } else {
        const client = r.client_name ? [...state.clients.values()].find((c) => c.name.trim().toLowerCase() === r.client_name.trim().toLowerCase()) : null;
        valid.push({ name: r.name, job_title: r.job_title || null, mobile: r.mobile || null, email: r.email || null, customer_id: client ? client.id : null });
      }
    }
    el.querySelector('#impResult').innerHTML = `<div class="panel">
      <p><b>${valid.length}</b> ${t('rows')} · <b>${errors.length}</b> errors</p>
      ${errors.length ? `<ul class="plain-list small">${errors.slice(0, 12).map((x) => `<li class="muted">${ui.esc(x)}</li>`).join('')}</ul>` : ''}
      <button class="btn primary" id="commitImp" ${valid.length ? '' : 'disabled'}>${ui.esc(t('import_summary'))} (${valid.length})</button></div>`;
    el.querySelector('#commitImp')?.addEventListener('click', async () => {
      let ok = 0;
      for (const row of valid) { try { await db.insert(type, row); ok += 1; } catch (err) { errors.push(err.message); } }
      await loadRefs(true);
      ui.toast(`${ok} / ${valid.length}`, 'ok');
      el.querySelector('#impResult').innerHTML = `<div class="panel"><p>${ok} / ${valid.length}</p>${errors.length ? `<ul class="plain-list small">${errors.map((x) => `<li class="muted">${ui.esc(x)}</li>`).join('')}</ul>` : ''}</div>`;
    });
  };
}

/* ============================== BACKUP ============================== */
export async function renderBackup(el) {
  el.innerHTML = `${pageHead(t('backup_title'), '')}
    <div class="grid c2">
      ${ui.card(t('export_json'), `<p class="muted">${ui.esc(t('backup_note'))}</p>
        <button class="btn primary" id="expJson">${ui.esc(t('export_json'))}</button>
        <div id="bkResult" class="muted small" style="margin-top:10px"></div>`)}
      ${ui.card(t('nav_backup'), `<ul class="plain-list">
        <li>Database: Supabase managed Postgres, daily automated backups on the paid plan.</li>
        <li>Attachments: Supabase Storage bucket <span class="mono">${ui.esc(config.storageBucket)}</span> (private).</li>
        <li>Restore test: run an export, import it into a staging project, compare row counts.</li>
        <li>Never claim a backup exists until it has been created and verified.</li>
      </ul>`)}
    </div>`;
  el.querySelector('#expJson').onclick = async () => {
    const tables = ['customers', 'contacts', 'projects', 'suppliers', 'quotations', 'quotation_revisions', 'follow_ups', 'visits', 'activities', 'tasks', 'sales_targets', 'settings', 'stages', 'currencies', 'attachments'];
    const out = { exported_at: new Date().toISOString(), schema: config.schema, tables: {} };
    for (const tb of tables) { try { out.tables[tb] = await db.select(tb); } catch (e) { out.tables[tb] = { error: e.message }; } }
    const counts = Object.fromEntries(Object.entries(out.tables).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0]));
    toJSON(out, `mepix-backup-${new Date().toISOString().slice(0, 10)}.json`);
    el.querySelector('#bkResult').textContent = JSON.stringify(counts);
  };
}
