// app.js — shell, routing and events.

import { store, session } from './store.js';
import * as ui from './ui.js';
import * as screens from './screens.js';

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
            <span class="user-lock">Admin</span>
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
      <div><strong>Demo version.</strong> Every record here is sample data — no company data is on any server.</div>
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
      case 'reset': await resetData(); break;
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

async function resetData() {
  const ok = await ui.confirmDialog({
    title: 'Restore demo data',
    message: 'Everything you added or edited will be removed and the original demo data restored. Continue?',
    confirmLabel: 'Restore', danger: true,
  });
  if (!ok) return;
  await store.resetDemo();
  ui.toast('Demo data restored');
  renderRoute();
}

async function boot() {
  try {
    await store.init();
    renderShell();
    renderRoute();
    if (!location.hash) location.hash = '#/projects';
    window.addEventListener('hashchange', renderRoute);
    document.addEventListener('crm:changed', () => {
      renderNav();
      if (currentKey() === 'reports') screens.setReportDate(document.getElementById('report-date')?.value || '');
    });
    store.onChange(() => renderNav());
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
