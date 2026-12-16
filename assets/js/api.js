// api.js — Supabase access layer (auth + PostgREST). No external libraries.
// The anon key is public by design; row-level security on the server decides what a user may read or write.

const SESSION_KEY = 'mbcrm.session.v1';

export const config = {
  url: window.CRM_CONFIG?.supabaseUrl || '',
  anonKey: window.CRM_CONFIG?.supabaseAnonKey || '',
};

export const auth = {
  session: null,

  load() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      this.session = raw ? JSON.parse(raw) : null;
    } catch (e) {
      this.session = null;
    }
    return this.session;
  },

  save(session) {
    this.session = session;
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  },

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
    const message = body?.message || body?.hint || body?.details || `Request failed (${res.status})`;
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
