// screens/auth.js — sign in, first-time invite and password setup.
import { auth, config, remember, rpc } from '../api.js?v=21';
import { t, lang, setLang } from '../i18n.js?v=21';
import * as ui from '../ui.js?v=21';

function heroSide() {
  return `<div class="auth-hero">
    <div>
      <img src="../assets/img/logo-white.svg" alt="MB Engineering — MEPiX">
      <h1>${lang() === 'ar' ? 'منصة إدارة أعمال المبيعات' : 'The sales and business platform'}</h1>
      <p class="lead">${lang() === 'ar'
        ? 'العملاء والمشاريع والزيارات والعروض والتقارير اليومية في مكان واحد، لأي حد في الفريق وفي أي وقت.'
        : 'Clients, projects, visits, quotations and daily reporting in one place, for the whole team.'}</p>
      <ul>
        <li><b>◆</b><span>${lang() === 'ar' ? 'أكواد مشاريع تلقائية وآمنة' : 'Automatic, safe project codes'}</span></li>
        <li><b>◆</b><span>${lang() === 'ar' ? 'تقارير يومية بتتولد من الشغل الفعلي' : 'Daily reports built from recorded work'}</span></li>
        <li><b>◆</b><span>${lang() === 'ar' ? 'عروض بمراجعات ومرفقات' : 'Quotations with revisions and files'}</span></li>
        <li><b>◆</b><span>${lang() === 'ar' ? 'عربي وإنجليزي' : 'Arabic and English'}</span></li>
      </ul>
    </div>
    <div class="hero-foot">MB Engineering – MEPiX · ${t('dev_badge')} · v${config.version}</div>
  </div>`;
}

export function renderLogin(root) {
  root.className = '';
  const demo = null; // demo sign-in removed: real accounts only
  root.innerHTML = `<div class="auth">
    ${heroSide()}
    <div class="auth-form">
      <h2>${ui.esc(t('sign_in'))}</h2>
      <p class="sub">${ui.esc(t('app_name'))} · ${ui.esc(t('app_sub'))}</p>
      <form id="loginForm" autocomplete="on">
        <div class="field"><label for="email">${ui.esc(t('email_address'))}</label>
          <input id="email" name="email" type="email" required autocomplete="username" placeholder="name@mbmpx.com"></div>
        <div class="field"><label for="password">${ui.esc(t('password'))}</label>
          <div class="pw"><input id="password" name="password" type="password" required autocomplete="current-password"><button type="button" class="pw-eye" tabindex="-1" aria-label="Show password"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 12S5 5.5 12 5.5 22.5 12 22.5 12 19 18.5 12 18.5 1.5 12 1.5 12Z"/><circle cx="12" cy="12" r="3.2"/></svg></button></div></div>
        <label class="check-row"><input type="checkbox" id="rememberMe" ${remember.get() ? 'checked' : ''}> <span>${ui.esc(t('remember'))}</span></label>
        <button class="btn primary" type="submit" id="loginBtn">${ui.esc(t('sign_in'))}</button>
        <div id="loginErr" class="auth-err" hidden></div>
      </form>
      <div class="auth-alt">
        ${demo ? `<button class="btn ghost" id="demoBtn">${ui.esc(t('demo_login'))}</button>` : ''}
        <button class="btn ghost" id="langSwitch">${lang() === 'en' ? 'العربية' : 'English'}</button>
      </div>
      <p class="auth-note">${ui.esc(t('no_account'))}</p>
    </div>
  </div>`;

  const form = root.querySelector('#loginForm');
  const err = root.querySelector('#loginErr');
  const btn = root.querySelector('#loginBtn');
  const submit = async (email, password) => {
    err.hidden = true;
    btn.disabled = true; btn.textContent = t('signing_in');
    try {
      remember.set(root.querySelector('#rememberMe').checked);
      await auth.signIn(email, password);
      location.hash = '#/dashboard';
      location.reload();
    } catch (e) {
      err.textContent = e.message === 'E_CREDENTIALS' ? t('bad_credentials') : (e.message || t('something_wrong'));
      err.hidden = false;
      btn.disabled = false; btn.textContent = t('sign_in');
    }
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submit(form.email.value.trim(), form.password.value);
  });
  root.querySelector('#demoBtn')?.addEventListener('click', () => submit(demo.email, demo.password));
  root.querySelector('#langSwitch')?.addEventListener('click', () => { setLang(lang() === 'en' ? 'ar' : 'en'); renderLogin(root); });
}

export async function renderInvite(root, token) {
  root.className = '';
  root.innerHTML = `<div class="auth">
    ${heroSide()}
    <div class="auth-form">
      <h2>${ui.esc(t('set_password'))}</h2>
      <p class="sub" id="inviteWho">${ui.esc(t('loading'))}</p>
      <form id="inviteForm" class="hidden">
        <div class="field"><label for="pw1">${ui.esc(t('new_password'))}</label>
          <div class="pw"><input id="pw1" type="password" autocomplete="new-password" minlength="10" required><button type="button" class="pw-eye" tabindex="-1" aria-label="Show password"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 12S5 5.5 12 5.5 22.5 12 22.5 12 19 18.5 12 18.5 1.5 12 1.5 12Z"/><circle cx="12" cy="12" r="3.2"/></svg></button></div>
          <small class="hint">${ui.esc(t('password_hint'))}</small></div>
        <div class="field"><label for="pw2">${ui.esc(t('repeat_password'))}</label>
          <div class="pw"><input id="pw2" type="password" autocomplete="new-password" minlength="10" required><button type="button" class="pw-eye" tabindex="-1" aria-label="Show password"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 12S5 5.5 12 5.5 22.5 12 22.5 12 19 18.5 12 18.5 1.5 12 1.5 12Z"/><circle cx="12" cy="12" r="3.2"/></svg></button></div></div>
        <button class="btn primary" type="submit">${ui.esc(t('save'))}</button>
        <div id="inviteErr" class="auth-err" hidden></div>
      </form>
      <div class="auth-alt"><button class="btn ghost" id="toLogin">${ui.esc(t('sign_in'))}</button></div>
    </div>
  </div>`;
  root.querySelector('#toLogin').onclick = () => { location.hash = ''; location.reload(); };

  const info = await rpc('invite_info', { p_token: token }).catch(() => null);
  const who = root.querySelector('#inviteWho');
  if (!info || !info.valid) {
    who.textContent = t('invite_invalid');
    return;
  }
  who.textContent = `${info.name} · ${info.email}`;
  const form = root.querySelector('#inviteForm');
  form.classList.remove('hidden');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const p1 = form.querySelector('#pw1').value;
    const p2 = form.querySelector('#pw2').value;
    const err = root.querySelector('#inviteErr');
    err.hidden = true;
    if (p1 !== p2) { err.textContent = t('password_mismatch'); err.hidden = false; return; }
    try {
      await rpc('redeem_invite', { p_token: token, p_password: p1 });
      ui.toast(t('password_set'), 'ok');
      setTimeout(() => { location.hash = ''; location.reload(); }, 900);
    } catch (e2) {
      err.textContent = e2.message === 'INVITE_INVALID' ? t('invite_invalid') : (e2.message || t('something_wrong'));
      err.hidden = false;
    }
  });
}
