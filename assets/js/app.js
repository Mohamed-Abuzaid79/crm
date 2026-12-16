// app.js — shell, routing and events.

import { store, session } from './store.js?v=8';
import { auth } from './api.js?v=8';
import * as ui from './ui.js?v=8';
import * as screens from './screens.js?v=8';

const NAV = [
  { key: 'clients', label: 'Clients', icon: 'clients', title: 'Clients', sub: 'One record per client, with its contacts and projects' },
  { key: 'contacts', label: 'Contacts', icon: 'contacts', title: 'Contacts', sub: 'Many contacts per client' },
  { key: 'projects', label: 'Projects', icon: 'projects', title: 'Projects', sub: 'Project ID: client code / responsible / number — projects are never merged' },
  { key: 'suppliers', label: 'Suppliers', icon: 'suppliers', title: 'Suppliers', sub: 'Manufacturers we buy from — no supplier codes' },
  { key: 'visits', label: 'Visits', icon: 'visits', title: 'Visits', sub: 'Visit report: company and contact details, card photo, what happened' },
  { key: 'reports', label: 'Reports', icon: 'reports', title: 'Reports', sub: 'Same figures as the workbook, plus the daily visit report' },
];

const COUNTS = { clients: 'clients', contacts: 'contacts', projects: 'projects', suppliers: 'suppliers', visits: 'visits' };

const appEl = document.getElementById('app');
const esc = ui.esc;

const ADMIN_HASH = '#/admin';

function isAdminRoute() {
  return (location.hash || '').replace(/\?.*$/, '') === ADMIN_HASH;
}

function isDemoSession() {
  return !!(session.user && session.user.role === 'readonly');
}

function currentKey() {
  const raw = (location.hash || '').replace(/^#\/?/, '').split('?')[0];
  return NAV.some((n) => n.key === raw) ? raw : 'clients';
}

function renderShell() {
  const user = session.user || { name: '—', initials: '—', roleLabel: 'User' };
  appEl.className = '';
  appEl.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand">
          <img src="assets/img/logo-white.svg" alt="MB Engineering — MEPIX">
          <span class="brand-caption">CRM</span>
        </div>
        <nav class="nav" id="nav" aria-label="Screens"></nav>
        <div class="sidebar-foot">
          <div class="user-chip" title="Auto sign-in — permissions deferred">
            <div class="user-avatar">${esc(user.initials || '—')}</div>
            <div class="user-meta">
              <span class="user-name">${esc(user.name)}</span>
              <span class="user-role">${esc(user.roleLabel || '')}</span>
            </div>
            ${isDemoSession()
              ? '<button class="user-lock" type="button" id="admin-link" title="Administrator sign-in">Admin sign-in</button>'
              : '<button class="user-lock" type="button" id="signout-btn" title="Sign out">Sign out</button>'}
          </div>
        </div>
      </aside>
      <div class="main">
        <header class="topbar">
          <div>
            <h1 class="page-title" id="page-title"></h1>
            <p class="page-sub" id="page-sub"></p>
          </div>
          <div class="topbar-actions">
            <button class="btn btn-ghost btn-sm" type="button" id="about-btn">${ui.icon('info')} About</button>
          </div>
        </header>
        <main class="view" id="view"></main>
      </div>
    </div>`;

  document.getElementById('about-btn').addEventListener('click', screens.openAbout);
  document.getElementById('admin-link')?.addEventListener('click', async () => {
    await store.signOut();
    location.hash = ADMIN_HASH;
    renderLogin();
  });
  document.getElementById('signout-btn')?.addEventListener('click', async () => {
    await store.signOut();
    location.hash = ADMIN_HASH;
    renderLogin();
  });
  renderNav();
  document.getElementById('nav').addEventListener('click', (e) => {
    const item = e.target.closest('[data-nav]');
    if (item) location.hash = `#/${item.dataset.nav}`;
  });
  bindView();
}

function renderNav() {
  const nav = document.getElementById('nav');
  if (!nav) return;
  const counts = store.counts();
  const active = currentKey();
  nav.innerHTML = `<div class="nav-label">Screens</div>` + NAV.map((item) => {
    const n = COUNTS[item.key] ? counts[COUNTS[item.key]] : null;
    return `<button class="nav-item${item.key === active ? ' is-active' : ''}" type="button" data-nav="${item.key}">
      ${ui.icon(item.icon)}<span>${esc(item.label)}</span>${n == null ? '' : `<span class="nav-count">${n}</span>`}
    </button>`;
  }).join('');
}

function renderRoute() {
  const key = currentKey();
  const meta = NAV.find((n) => n.key === key);
  const title = document.getElementById('page-title');
  const sub = document.getElementById('page-sub');
  const view = document.getElementById('view');
  if (!view) return;
  title.textContent = meta.title;
  sub.textContent = meta.sub;
  document.title = `${meta.title} — MB Engineering CRM`;
  view.innerHTML = `
    <div class="demo-note">${ui.icon('info')}
      <div>${session.user && session.user.role === 'readonly'
        ? '<strong>Demo access — read-only.</strong> You are viewing the live company data. Every change is refused by the database.'
        : '<strong>Live data.</strong> Records are stored in the company database and are shared by every signed-in user.'}</div>
    </div>` + screens.render(key);
  renderNav();
}

const debouncedSearch = ui.debounce((key, value) => screens.setQuery(key, value), 180);

function bindView() {
  const view = document.getElementById('view');

  view.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const key = currentKey();
    switch (btn.dataset.action) {
      case 'new': screens.openForm(key, null); break;
      case 'row': screens.openDetail(key, btn.dataset.id); break;
      case 'filter': screens.setFilter(key, btn.dataset.value || ''); break;
      case 'report-refresh': {
        const d = document.getElementById('report-date');
        screens.setReportDate(d ? d.value : '');
        ui.toast('Report updated');
        break;
      }
      case 'report-copy': {
        const ok = await ui.copyText(screens.currentReportText());
        ui.toast(ok ? 'Report copied' : 'Copy failed — select the text and copy it manually', ok ? 'ok' : 'error');
        break;
      }
      case 'export': await exportData(); break;
      case 'import': document.getElementById('import-file')?.click(); break;
      default: break;
    }
  });

  view.addEventListener('input', (e) => {
    const key = currentKey();
    if (e.target.id === 'q') debouncedSearch(key, e.target.value);
    if (e.target.id === 'report-date') screens.setReportDate(e.target.value);
  });

  view.addEventListener('change', async (e) => {
    if (e.target.id !== 'import-file') return;
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const payload = JSON.parse(await file.text());
      await store.importData(payload);
      ui.toast('Backup imported');
      renderRoute();
    } catch (err) {
      console.error(err);
      ui.toast(err.message || 'Import failed', 'error');
    } finally { e.target.value = ''; }
  });
}

async function exportData() {
  const payload = await store.exportData();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mb-crm-backup-${ui.todayISO()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  ui.toast('Backup exported');
}



function renderLogin(message) {
  appEl.className = 'boot';
  appEl.innerHTML = `
    <div class="boot-inner login-card">
      <img class="boot-logo" src="assets/img/logo-white.svg" alt="MB Engineering — MEPIX">
      <h1 style="font-size:18px;margin:14px 0 4px;color:#FFFFFF">Administrator sign-in</h1>
      <p class="boot-text" style="margin-bottom:14px">Use your own account. The demo view is read-only.</p>
      <form id="login-form" style="display:grid;gap:10px;text-align:right">
        <label style="font-size:12.5px;color:#BCC0C7">Email
          <input id="login-email" type="email" required autocomplete="username"
                 style="width:100%;margin-top:4px;padding:10px 12px;border:1px solid #D5DCE4;border-radius:8px;font:inherit">
        </label>
        <label style="font-size:12.5px;color:#BCC0C7">Password
          <span style="position:relative;display:block;margin-top:4px">
            <input id="login-password" type="password" required autocomplete="current-password"
                   style="width:100%;padding:10px 44px 10px 12px;border:1px solid #D5DCE4;border-radius:8px;font:inherit;box-sizing:border-box">
            <button id="toggle-password" type="button" aria-label="Show password" aria-pressed="false" title="Show password"
                    style="position:absolute;top:50%;right:4px;transform:translateY(-50%);width:36px;height:36px;display:flex;align-items:center;justify-content:center;border:0;background:transparent;cursor:pointer;color:#5A6674;border-radius:6px;padding:0">
              <svg id="eye-open" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.8"/></svg>
              <svg id="eye-off" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:none"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.8"/><path d="M3 3l18 18"/></svg>
            </button>
          </span>
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:#BCC0C7;cursor:pointer">
          <input id="login-remember" type="checkbox" style="width:16px;height:16px;margin:0;accent-color:#00142D;flex:0 0 auto">
          <span>Remember my login details</span>
        </label>
        <p id="login-error" style="color:#FFB4AB;font-size:12.5px;min-height:18px;margin:0">${esc(message || '')}</p>
        <button class="btn btn-primary" type="submit" style="justify-content:center">Sign in</button>
      </form>
      <div style="margin-top:16px">
        <button id="back-to-demo" type="button" style="background:none;border:0;padding:0;font:inherit;font-size:12px;color:#BCC0C7;cursor:pointer">← Back to the CRM (demo view)</button>
      </div>
    </div>`;

  const pwInput = document.getElementById('login-password');
  const eyeBtn = document.getElementById('toggle-password');
  const eyeOpen = document.getElementById('eye-open');
  const eyeOff = document.getElementById('eye-off');
  eyeBtn.addEventListener('click', () => {
    const show = pwInput.type === 'password';
    pwInput.type = show ? 'text' : 'password';
    eyeBtn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    eyeBtn.setAttribute('title', show ? 'Hide password' : 'Show password');
    eyeBtn.setAttribute('aria-pressed', show ? 'true' : 'false');
    eyeOpen.style.display = show ? 'none' : '';
    eyeOff.style.display = show ? '' : 'none';
    pwInput.focus();
  });

  const rememberBox = document.getElementById('login-remember');
  rememberBox.checked = auth.isRemembered();
  rememberBox.addEventListener('change', () => auth.setRemember(rememberBox.checked));

  document.getElementById('back-to-demo').addEventListener('click', async () => {
    await store.signOut();
    location.hash = '#/projects';
    await enterDemo();
  });

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type=submit]');
    const err = document.getElementById('login-error');
    err.textContent = '';
    auth.sessionOnly = false;
    auth.setRemember(rememberBox.checked);
    btn.disabled = true;
    btn.textContent = 'Signing in…';
    try {
      await store.signIn(document.getElementById('login-email').value.trim(), document.getElementById('login-password').value);
      if (location.hash === ADMIN_HASH) location.hash = '#/projects';
      showApp();
    } catch (ex) {
      err.textContent = ex.message || 'Sign-in failed';
      btn.disabled = false;
      btn.textContent = 'Sign in';
    }
  });
}

function renderNotConfigured() {
  appEl.className = 'boot';
  appEl.innerHTML = `<div class="boot-inner">
    <img class="boot-logo" src="assets/img/logo-white.svg" alt="MB Engineering — MEPIX">
    <p class="boot-text">The database is not configured yet (assets/js/config.js).</p>
  </div>`;
}

function showApp() {
  renderShell();
  renderRoute();
  if (!location.hash || isAdminRoute()) location.hash = '#/projects';
}

async function enterDemo() {
  const cfg = window.CRM_CONFIG || {};
  appEl.className = 'boot';
  appEl.innerHTML = `<div class="boot-inner">
    <img class="boot-logo" src="assets/img/logo-white.svg" alt="MB Engineering — MEPIX">
    <p class="boot-text">Opening the CRM…</p>
  </div>`;
  if (!cfg.demoEmail || !cfg.demoPassword) {
    renderLogin('The demo account is not configured.');
    return;
  }
  try {
    auth.sessionOnly = true;
    await store.signIn(cfg.demoEmail, cfg.demoPassword);
    showApp();
  } catch (ex) {
    renderLogin('Demo access is unavailable right now. ' + (ex.message || ''));
  }
}

function onRouteChange() {
  if (isAdminRoute()) {
    if (session.isAuthenticated && !isDemoSession()) { renderRoute(); return; }
    renderLogin();
    return;
  }
  if (session.isAuthenticated) renderRoute();
}

async function boot() {
  try {
    await store.init();
    if (!store.configured) { renderNotConfigured(); return; }
    document.addEventListener('crm:changed', () => {
      renderNav();
      if (currentKey() === 'reports') screens.setReportDate(document.getElementById('report-date')?.value || '');
    });
    store.onChange(() => renderNav());
    window.addEventListener('hashchange', onRouteChange);

    if (session.isAuthenticated && !(isDemoSession() && isAdminRoute())) {
      showApp();
      return;
    }
    if (isAdminRoute()) { renderLogin(); return; }
    // The public root opens straight into the read-only demo session.
    await enterDemo();
  } catch (err) {
    console.error(err);
    appEl.className = 'boot';
    appEl.innerHTML = `<div class="boot-inner">
      <img class="boot-logo" src="assets/img/logo-white.svg" alt="MB Engineering — MEPIX">
      <p class="boot-text">Could not start: ${esc(err.message || err)}</p>
      <p class="boot-text" style="margin-top:8px">Reload the page or open it in another browser.</p>
    </div>`;
  }
}

boot();
