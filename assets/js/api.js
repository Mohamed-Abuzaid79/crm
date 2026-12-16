// api.js — Supabase access layer (auth + PostgREST). No external libraries.
// The anon key is public by design; row-level security on the server decides what a user may read or write.

const SESSION_KEY = 'mbcrm.session.v1';
const REMEMBER_KEY = 'mbcrm.remember.v1';

function safeGet(box, key) {
  try { return box.getItem(key); } catch (e) { return null; }
}

function safeSet(box, key, value) {
  try {
    if (value === null) box.removeItem(key);
    else box.setItem(key, value);
  } catch (e) { /* storage unavailable (private mode, quota) */ }
}

// "Remember my login details": on = the session is kept in localStorage and
// survives closing the browser; off = sessionStorage, so it lives only as long
// as this browser session.
export const remember = {
  get() {
    return safeGet(localStorage, REMEMBER_KEY) !== '0';
  },

  set(on) {
    const raw = safeGet(localStorage, SESSION_KEY) ?? safeGet(sessionStorage, SESSION_KEY);
    safeSet(localStorage, REMEMBER_KEY, on ? '1' : '0');
    safeSet(localStorage, SESSION_KEY, null);
    safeSet(sessionStorage, SESSION_KEY, null);
    if (raw) safeSet(on ? localStorage : sessionStorage, SESSION_KEY, raw);
  },

  box() {
    return this.get() ? localStorage : sessionStorage;
  },
};

export const config = {
  url: window.CRM_CONFIG?.supabaseUrl || '',
  anonKey: window.CRM_CONFIG?.supabaseAnonKey || '',
};

export const auth = {
  session: null,
  sessionOnly: false,

  load() {
    const primary = remember.box();
    const secondary = primary === localStorage ? sessionStorage : localStorage;
    let raw = null;
    let fromSecondary = false;
    try {
      raw = primary.getItem(SESSION_KEY);
      if (!raw) {
        raw = secondary.getItem(SESSION_KEY);
        fromSecondary = !!raw;
      }
      this.session = raw ? JSON.parse(raw) : null;
    } catch (e) {
      this.session = null;
    }
    this.sessionOnly = fromSecondary;
    return this.session;
  },

  save(session) {
    this.session = session;
    if (!session) {
      safeSet(localStorage, SESSION_KEY, null);
      safeSet(sessionStorage, SESSION_KEY, null);
      return;
    }
    const box = this.sessionOnly ? sessionStorage : remember.box();
    safeSet(box, SESSION_KEY, JSON.stringify(session));
    safeSet(box === localStorage ? sessionStorage : localStorage, SESSION_KEY, null);
  },

  isRemembered() { return remember.get(); },

  setRemember(on) { remember.set(!!on); },

  get accessToken() { return this.session?.access_token || ''; },
  get userId() { return this.session?.user?.id || ''; },
  get email() { return this.session?.user?.email || ''; },
  get isAuthenticated() { return !!this.session?.access_token; },

  async signIn(email, password) {
    const res = await fetch(`${config.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: config.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = body.error_description || body.msg || body.error || 'Sign-in failed';
      throw new Error(msg);
    }
    this.save(body);
    return body;
  },

  async refresh() {
    if (!this.session?.refresh_token) return null;
    const res = await fetch(`${config.url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: config.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: this.session.refresh_token }),
    });
    if (!res.ok) { this.save(null); return null; }
    const body = await res.json();
    this.save(body);
    return body;
  },

  async signOut() {
    const token = this.accessToken;
    this.save(null);
    if (!token) return;
    try {
      await fetch(`${config.url}/auth/v1/logout`, {
        method: 'POST',
        headers: { apikey: config.anonKey, Authorization: `Bearer ${token}` },
      });
    } catch (e) { /* offline logout is fine */ }
  },
};

async function request(path, options = {}, retry = true) {
  const headers = {
    apikey: config.anonKey,
    Authorization: `Bearer ${auth.accessToken || config.anonKey}`,
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  const res = await fetch(`${config.url}/rest/v1/${path}`, { ...options, headers });
  if (res.status === 401 && retry && auth.session?.refresh_token) {
    const refreshed = await auth.refresh();
    if (refreshed) return request(path, options, false);
  }
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (e) { body = text; }
  if (!res.ok) {
    let message = body?.message || body?.hint || body?.details || `Request failed (${res.status})`;
    if (res.status === 403 || /row-level security|permission denied/i.test(message)) {
      message = 'Read-only access: this account cannot change data.';
    }
    const err = new Error(message);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}

export const db = {
  async select(table, { columns = '*', filters = '', order = '', limit = '' } = {}) {
    const qs = [columns ? `select=${encodeURIComponent(columns)}` : '', filters, order, limit]
      .filter(Boolean).join('&');
    return request(`${table}?${qs}`);
  },

  async insert(table, rows) {
    return request(table, {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(Array.isArray(rows) ? rows : [rows]),
    });
  },

  async update(table, id, patch) {
    return request(`${table}?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(patch),
    });
  },

  async remove(table, id) {
    return request(`${table}?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async count(table, filters = '') {
    const qs = ['select=id', filters].filter(Boolean).join('&');
    const res = await fetch(`${config.url}/rest/v1/${table}?${qs}`, {
      method: 'HEAD',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${auth.accessToken || config.anonKey}`,
        Prefer: 'count=exact',
      },
    });
    const range = res.headers.get('content-range') || '';
    return Number(range.split('/')[1] || 0);
  },
};
