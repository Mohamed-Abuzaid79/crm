// app.js — application shell: session, navigation, router, global search, notifications.
import { auth, db, config, remember } from './api.js?v=22';
import { t, setLang, lang, dir, LANGS } from './i18n.js?v=22';
import * as ui from './ui.js?v=22';

const SESS_KEY = 'crm_session_row';
function startOrTouchSession() {
  const u = me();
  if (!u || !u.id) return;
  const nowIso = () => new Date().toISOString();
  const id = localStorage.getItem(SESS_KEY);
  if (!id) {
    db.insert('user_sessions', { user_id: u.id, user_agent: (navigator.userAgent || '').slice(0, 180), source: 'app' })
      .then((r) => { const row = Array.isArray(r) ? r[0] : r; if (row && row.id) localStorage.setItem(SESS_KEY, row.id); })
      .catch(() => {});
  } else {
    db.update('user_sessions', id, { last_seen_at: nowIso() }).catch(() => {});
  }
  if (!window.__sessTimer) {
    window.__sessTimer = setInterval(() => {
      const sid = localStorage.getItem(SESS_KEY);
      if (!sid) return;
      db.update('user_sessions', sid, { last_seen_at: nowIso() }).catch(() => {});
    }, 5 * 60 * 1000);
  }
}
function endSession() {
  const sid = localStorage.getItem(SESS_KEY);
  localStorage.removeItem(SESS_KEY);
  if (!sid) return Promise.resolve();
  return db.update('user_sessions', sid, { ended_at: new Date().toISOString() }).catch(() => {});
}
import { state, loadSession, loadRefs, canWrite, isSuperAdmin, me, setting } from './store.js?v=22';
import * as authScreen from './screens/auth.js?v=22';
import * as dashboard from './screens/dashboard.js?v=22';
import * as crm from './screens/crm.js?v=22';
import * as projects from './screens/projects.js?v=22';
import * as ops from './screens/ops.js?v=22';
import * as commercial from './screens/commercial.js?v=22';
import * as management from './screens/management.js?v=22';
import * as admin from './screens/admin.js?v=22';

const NAV = [
  { group: 'nav_main', items: [
    { key: 'dashboard', label: 'nav_dashboard', icon: '◧' },
    { key: 'my', label: 'nav_my', icon: '◉' },
    { key: 'needs', label: 'nav_needs', icon: '★' },
  ] },
  { group: 'nav_sales', items: [
    { key: 'clients', label: 'nav_clients', icon: '▤' },
    { key: 'contacts', label: 'nav_contacts', icon: '☏' },
    { key: 'projects', label: 'nav_projects', icon: '◆' },
    { key: 'pipeline', label: 'nav_pipeline', icon: '⤢' },
    { key: 'followups', label: 'nav_followups', icon: '↻' },
    { key: 'visits', label: 'nav_visits', icon: '⌖' },
    { key: 'activities', label: 'nav_activities', icon: '≡' },
    { key: 'calendar', label: 'nav_calendar', icon: '▦' },
  ] },
  { group: 'nav_commercial', items: [
    { key: 'quotations', label: 'nav_quotations', icon: '❑' },
    { key: 'suppliers', label: 'nav_suppliers', icon: '⌂' },
    { key: 'machines', label: 'nav_machines', icon: '⚙' },
  ] },
  { group: 'nav_mgmt', items: [
    { key: 'daily', label: 'nav_daily', icon: '✎' },
    { key: 'targets', label: 'nav_targets', icon: '◎' },
    { key: 'reports', label: 'nav_reports', icon: '▥' },
  ] },
  { group: 'nav_docs', items: [{ key: 'documents', label: 'nav_documents', icon: '🗀' }] },
  { group: 'nav_admin', items: [
    { key: 'admin/users', label: 'nav_users', icon: '☗' },
    { key: 'admin/settings', label: 'nav_settings', icon: '⚒' },
    { key: 'admin/audit', label: 'nav_audit', icon: '⧉' },
    { key: 'admin/signins', label: 'nav_signins', icon: '⏱' },
    { key: 'admin/data', label: 'nav_data', icon: '⇅' },
    { key: 'admin/backup', label: 'nav_backup', icon: '⛁' },
  ] },
];

const ROUTES = [
  ['dashboard', () => dashboard.renderDashboard],
  ['my', () => dashboard.renderMyWorkspace],
  ['needs', () => dashboard.renderNeeds],
  ['clients', () => crm.renderClients],
  ['clients/:id', () => crm.renderClientDetail],
  ['contacts', () => crm.renderContacts],
  ['projects', () => projects.renderProjects],
  ['projects/new', () => projects.renderProjectWizard],
  ['projects/:id', () => projects.renderProjectDetail],
  ['pipeline', () => management.renderPipeline],
  ['followups', () => ops.renderFollowUps],
  ['visits', () => ops.renderVisits],
  ['visits/new', () => ops.renderVisitForm],
  ['visits/:id', () => ops.renderVisitForm],
  ['activities', () => ops.renderActivities],
  ['calendar', () => ops.renderCalendar],
  ['quotations', () => commercial.renderQuotations],
  ['quotations/:id', () => commercial.renderQuotationDetail],
  ['suppliers', () => commercial.renderSuppliers],
  ['suppliers/:id', () => commercial.renderSupplierDetail],
  ['machines', () => commercial.renderMachines],
  ['documents', () => commercial.renderDocuments],
  ['daily', () => management.renderDailyReports],
  ['targets', () => management.renderTargets],
  ['reports', () => management.renderReports],
  ['admin/users', () => admin.renderUsers],
  ['admin/settings', () => admin.renderSettings],
  ['admin/audit', () => admin.renderAudit],
  ['admin/signins', () => admin.renderSignins],
  ['admin/data', () => admin.renderData],
  ['admin/backup', () => admin.renderBackup],
  ['search', () => dashboard.renderSearchResults],
];

let unread = 0;

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [pathPart, queryPart] = raw.split('?');
  const parts = pathPart.split('/').filter(Boolean);
  const params = Object.fromEntries(new URLSearchParams(queryPart || ''));
  for (const [pattern, load] of ROUTES) {
    const segs = pattern.split('/');
    if (segs.length !== parts.length) continue;
    const captured = {};
    let ok = true;
    segs.forEach((s, i) => {
      if (s.startsWith(':')) captured[s.slice(1)] = decodeURIComponent(parts[i]);
      else if (s !== parts[i]) ok = false;
    });
    if (ok) return { route: pattern, key: parts[0], params: { ...captured, ...params }, load };
  }
  return { route: '', key: '', params: {}, load: null };
}

function navHtml() {
  return NAV.map((g) => {
    if (g.group === 'nav_admin' && !isSuperAdmin()) return '';
    const items = g.items.map((it) => `<a class="nav-item" href="#/${it.key}" data-nav="${it.key}"><span class="nav-ico">${it.icon}</span><span class="nav-txt">${ui.esc(t(it.label))}</span></a>`).join('');
    return `<div class="nav-group"><div class="nav-title">${ui.esc(t(g.group))}</div>${items}</div>`;
  }).join('');
}

function shellHtml() {
  const u = me();
  return `
  <div class="shell">
    <aside class="sidebar" id="sidebar">
      <a class="brand" href="#/dashboard">
        <span class="brand-stack">
          <span class="bs-co">MP ENGINEERING</span>
          <img class="bs-mark" src="assets/img/mepix-word-white.svg" alt="MEPiX">
          <span class="bs-cat"><span class="bs-word">CRM</span><span class="bs-by">by M.Abuzaid</span></span>
        </span>
      </a>
      <nav class="nav">${navHtml()}</nav>
      <div class="sidebar-foot">
        <button class="lang-btn" id="langBtn">${lang() === 'en' ? 'العربية' : 'English'}</button>
        <span class="ver">v${config.version}</span>
      </div>
    </aside>
    <div class="main">
      <header class="topbar">
        <button class="icon-btn menu-btn" id="menuBtn" aria-label="Menu">☰</button>
        <div class="search-box">
          <input id="globalSearch" type="search" placeholder="${ui.esc(t('search_all'))}" autocomplete="off">
          <div class="search-results" id="searchResults"></div>
        </div>
        <div class="top-actions">
          <button class="icon-btn" id="notifBtn" aria-label="${ui.esc(t('notifications'))}">🔔<span class="notif-dot" id="notifDot" hidden></span></button>
          <div class="user-chip" id="userChip">
            <span class="avatar">${ui.esc(u?.initials || '—')}</span>
            <span class="user-meta"><b>${ui.esc(u?.display_name || '')}</b><small>${ui.esc(t(u?.role || 'readonly'))}</small></span>
          </div>
          <div class="menu-pop" id="userMenu" hidden>
            <div class="menu-head">${ui.esc(u?.email || '')}</div>
            <button data-act="profile">${ui.esc(t('profile'))}</button>
            <button data-act="logout">${ui.esc(t('sign_out'))}</button>
          </div>
        </div>
      </header>
      <main class="content" id="content"></main>
    </div>
    <div class="scrim" id="scrim"></div>
  </div>
  <div class="notif-panel" id="notifPanel" hidden>
    <header><h3>${ui.esc(t('notifications'))}</h3><button class="btn sm ghost" id="markAllRead">${ui.esc(t('mark_all_read'))}</button></header>
    <div class="notif-list" id="notifList"></div>
  </div>`;
}

function wireShell() {
  const menuBtn = document.getElementById('menuBtn');
  const sidebar = document.getElementById('sidebar');
  const scrim = document.getElementById('scrim');
  const closeNav = () => { sidebar.classList.remove('open'); scrim.classList.remove('show'); };
  menuBtn?.addEventListener('click', () => { sidebar.classList.toggle('open'); scrim.classList.toggle('show'); });
  scrim?.addEventListener('click', closeNav);
  document.querySelectorAll('.nav-item').forEach((a) => a.addEventListener('click', closeNav));

  document.getElementById('langBtn')?.addEventListener('click', () => {
    setLang(lang() === 'en' ? 'ar' : 'en');
    render();
  });

  const chip = document.getElementById('userChip');
  const menu = document.getElementById('userMenu');
  chip?.addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; });
  document.addEventListener('click', () => { if (menu) menu.hidden = true; });
  menu?.querySelector('[data-act="logout"]')?.addEventListener('click', async () => {
    await endSession();
    await auth.signOut();
    location.hash = '';
    render();
  });
  menu?.querySelector('[data-act="profile"]')?.addEventListener('click', () => {
    const u = me();
    ui.modal({
      title: t('profile'), size: 'sm',
      body: `<div class="kv-list">
        <div><span>${ui.esc(t('name'))}</span><b>${ui.esc(u.display_name)}</b></div>
        <div><span>${ui.esc(t('email_address'))}</span><b>${ui.esc(u.email)}</b></div>
        <div><span>${ui.esc(t('role'))}</span><b>${ui.esc(t(u.role))}</b></div>
        <div><span>${ui.esc(t('initials'))}</span><b>${ui.esc(u.initials)}</b></div>
        <div><span>${ui.esc(t('remember'))}</span><b>${remember.get() ? t('yes') : t('no')}</b></div>
      </div>`,
      actions: [{ label: t('close'), kind: 'ghost' }],
    });
  });

  wireSearch();
  wireNotifications();
}

function wireSearch() {
  const input = document.getElementById('globalSearch');
  const box = document.getElementById('searchResults');
  if (!input) return;
  const run = ui.debounce(async () => {
    const q = input.value.trim();
    if (q.length < 2) { box.classList.remove('show'); box.innerHTML = ''; return; }
    try {
      const rows = await db.select('rpc/global_search', {}).catch(() => null); // not used
      const res = await (await import('./api.js')).rpc('global_search', { p_q: q });
      if (!res || !res.length) { box.innerHTML = `<div class="sr-empty">${ui.esc(t('no_results'))}</div>`; box.classList.add('show'); return; }
      box.innerHTML = res.map((r) => `<a class="sr-item" href="#/${r.screen}${r.kind === 'client' ? '/' + r.id : r.kind === 'project' ? '/' + r.id : ''}">
        <span class="sr-kind">${ui.esc(r.kind)}</span>
        <span class="sr-label">${ui.esc(r.label)}</span>
        <span class="sr-sub">${ui.esc(r.sub || '')}</span></a>`).join('');
      box.classList.add('show');
    } catch (e) { box.classList.remove('show'); }
  }, 280);
  input.addEventListener('input', run);
  input.addEventListener('focus', () => { if (box.innerHTML) box.classList.add('show'); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.search-box')) box.classList.remove('show'); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const first = box.querySelector('a'); if (first) { location.hash = first.getAttribute('href'); box.classList.remove('show'); input.value = ''; } }
  });
}

async function wireNotifications() {
  const btn = document.getElementById('notifBtn');
  const panel = document.getElementById('notifPanel');
  const list = document.getElementById('notifList');
  const dot = document.getElementById('notifDot');
  const load = async () => {
    try {
      const rows = await db.select('notifications', { filter: { user_id: `eq.${me().id}` }, order: 'created_at.desc', limit: 30 });
      unread = rows.filter((r) => !r.read_at).length;
      if (dot) dot.hidden = unread === 0;
      list.innerHTML = rows.length ? rows.map((n) => `<div class="notif ${n.read_at ? '' : 'unread'}" data-id="${n.id}" data-entity="${n.entity_type || ''}" data-eid="${n.entity_id || ''}">
          <b>${ui.esc(n.title)}</b><p>${ui.esc(n.body || '')}</p><small>${ui.fmtDateTime(n.created_at)}</small></div>`).join('')
        : `<p class="muted small pad">${ui.esc(t('no_notifications'))}</p>`;
      list.querySelectorAll('.notif').forEach((n) => n.addEventListener('click', async () => {
        if (n.classList.contains('unread')) { await db.update('notifications', n.dataset.id, { read_at: new Date().toISOString() }).catch(() => {}); n.classList.remove('unread'); }
        const map = { project: 'projects', visit: 'visits', quotation: 'quotations', customer: 'clients' };
        if (map[n.dataset.entity] && n.dataset.eid) location.hash = `#/${map[n.dataset.entity]}/${n.dataset.eid}`;
        panel.hidden = true;
      }));
    } catch (e) { /* notifications are optional */ }
  };
  btn?.addEventListener('click', async (e) => {
    e.stopPropagation();
    panel.hidden = !panel.hidden;
    if (!panel.hidden) await load();
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('#notifPanel') && !e.target.closest('#notifBtn')) panel.hidden = true; });
  document.getElementById('markAllRead')?.addEventListener('click', async () => {
    const rows = await db.select('notifications', { filter: { user_id: `eq.${me().id}`, read_at: 'is.null' } });
    await Promise.all(rows.map((r) => db.update('notifications', r.id, { read_at: new Date().toISOString() }).catch(() => {})));
    await load();
  });
  await load();
}

function setActiveNav(key) {
  document.querySelectorAll('.nav-item').forEach((a) => {
    const k = a.dataset.nav;
    a.classList.toggle('active', k === key || (key.startsWith('admin') && k === key));
  });
}

async function render() {
  const app = document.getElementById('app');
  if (!auth.isAuthenticated) {
    const inv = location.hash.match(/^#\/invite\/(.+)$/);
    const wantsLogin = /login/.test(location.hash) || /login/.test(location.search);
    if (!auth.isAuthenticated) {
      app.className = '';
      app.innerHTML = '';
      if (inv) await authScreen.renderInvite(app, inv[1]);
      else authScreen.renderLogin(app);
      return;
    }
  }
  if (!state.user) {
    app.className = 'boot';
    app.innerHTML = `<div class="boot-inner"><img class="boot-logo" src="assets/img/logo-white.svg" alt=""><p class="boot-text">${ui.esc(t('loading'))}</p></div>`;
    try { await loadSession(); } catch (e) { /* handled below */ }
    if (!state.user) {
      const tried = auth.email || '';
      app.innerHTML = `<div class="boot-inner">
        <img class="boot-logo" src="assets/img/logo-white.svg" alt="">
        <p class="boot-msg">${ui.esc(t('no_account'))}</p>
        ${tried ? `<p class="boot-sub">${ui.esc(tried)}</p>` : ''}
        <div class="boot-actions">
          <button class="btn" id="bootOut">${ui.esc(t('sign_out'))}</button>
          <button class="btn gold" id="bootRetry">${ui.esc(t('retry'))}</button>
        </div>
      </div>`;
      app.querySelector('#bootOut')?.addEventListener('click', async () => { try { await auth.signOut(); } catch (e) {} location.hash = '#/login'; location.reload(); });
      app.querySelector('#bootRetry')?.addEventListener('click', () => location.reload());
      return;
    }
    await loadRefs();
  }
  document.documentElement.dir = dir();
  startOrTouchSession();
  const current = parseHash();
  const isFirst = !document.querySelector('.shell');
  if (isFirst) {
    app.className = '';
    app.innerHTML = shellHtml();
    wireShell();
  } else {
    document.querySelector('.nav')?.replaceChildren();
    document.querySelector('.nav')?.insertAdjacentHTML('beforeend', navHtml());
  }
  setActiveNav(current.key);
  const content = document.getElementById('content');
  content.innerHTML = `<div class="page-loading">${ui.esc(t('loading'))}</div>`;
  const target = current.load ? current.load() : dashboard.renderDashboard;
  try {
    await target(content, current.params);
  } catch (e) {
    console.error(e);
    content.innerHTML = `<div class="panel"><h2>${ui.esc(t('something_wrong'))}</h2><p class="muted">${ui.esc(e.message || '')}</p>
      <button class="btn primary" onclick="location.reload()">${ui.esc(t('retry'))}</button></div>`;
  }
  window.scrollTo({ top: 0 });
}

window.addEventListener('hashchange', render);
window.addEventListener('DOMContentLoaded', async () => {
  const qLang = new URLSearchParams(location.search).get('lang');
  if (qLang && LANGS[qLang]) setLang(qLang);
  else setLang(lang());
  auth.load();
  const inviteMatch = location.hash.match(/^#\/invite\/(.+)$/);
  if (inviteMatch) {
    await authScreen.renderInvite(document.getElementById('app'), inviteMatch[1]);
    return;
  }
  await render();
});

export { render };
