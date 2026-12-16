// api.js — Supabase access layer (auth, PostgREST, storage, RPC) for the dev schema.
const CFG = window.CRM_CONFIG;
const SESSION_KEY = 'mepix.session.v1';
const REMEMBER_KEY = 'mepix.remember.v1';

function safeGet(box, key) { try { return box.getItem(key); } catch (e) { return null; } }
function safeSet(box, key, value) {
  try { if (value === null) box.removeItem(key); else box.setItem(key, value); } catch (e) { /* private mode */ }
}

export const config = CFG;

export const remember = {
  get() { return safeGet(localStorage, REMEMBER_KEY) !== '0'; },
  set(on) {
    const raw = safeGet(localStorage, SESSION_KEY) ?? safeGet(sessionStorage, SESSION_KEY);
    safeSet(localStorage, REMEMBER_KEY, on ? '1' : '0');
    safeSet(localStorage, SESSION_KEY, null);
    safeSet(sessionStorage, SESSION_KEY, null);
    if (raw) safeSet(on ? localStorage : sessionStorage, SESSION_KEY, raw);
  },
  box() { return this.get() ? localStorage : sessionStorage; },
};

export const auth = {
  session: null,
  sessionOnly: false,

  load() {
    const primary = remember.box();
    const secondary = primary === localStorage ? sessionStorage : localStorage;
    let raw = null; let fromSecondary = false;
    try {
      raw = primary.getItem(SESSION_KEY);
      if (!raw) { raw = secondary.getItem(SESSION_KEY); fromSecondary = !!raw; }
      this.session = raw ? JSON.parse(raw) : null;
    } catch (e) { this.session = null; }
    this.sessionOnly = fromSecondary;
    return this.session;
  },

  save(session) {
    this.session = session;
    if (!session) { safeSet(localStorage, SESSION_KEY, null); safeSet(sessionStorage, SESSION_KEY, null); return; }
    const box = this.sessionOnly ? sessionStorage : remember.box();
    safeSet(box, SESSION_KEY, JSON.stringify(session));
    safeSet(box === localStorage ? sessionStorage : localStorage, SESSION_KEY, null);
  },

  get accessToken() { return this.session?.access_token || ''; },
  get userId() { return this.session?.user?.id || ''; },
  get email() { return this.session?.user?.email || ''; },
  get isAuthenticated() { return !!this.session?.access_token; },

  async signIn(email, password) {
    const res = await fetch(`${CFG.supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: CFG.supabaseAnonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = body.error_description || body.msg || body.error || 'Sign-in failed';
      throw new Error(msg === 'Invalid login credentials' ? 'E_CREDENTIALS' : msg);
    }
    this.save(body);
    return body;
  },

  async refresh() {
    if (!this.session?.refresh_token) return null;
    const res = await fetch(`${CFG.supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: CFG.supabaseAnonKey, 'Content-Type': 'application/json' },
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
      await fetch(`${CFG.supabaseUrl}/auth/v1/logout`, {
        method: 'POST', headers: { apikey: CFG.supabaseAnonKey, Authorization: `Bearer ${token}` },
      });
    } catch (e) { /* offline logout is fine */ }
  },
};

function headers(extra = {}) {
  return {
    apikey: CFG.supabaseAnonKey,
    Authorization: `Bearer ${auth.accessToken || CFG.supabaseAnonKey}`,
    'Accept-Profile': CFG.schema,
    'Content-Profile': CFG.schema,
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function request(path, options = {}, retry = true) {
  const res = await fetch(`${CFG.supabaseUrl}/rest/v1/${path}`, { ...options, headers: headers(options.headers) });
  if (res.status === 401 && retry && auth.session?.refresh_token) {
    const refreshed = await auth.refresh();
    if (refreshed) return request(path, options, false);
  }
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (e) { body = text; }
  if (!res.ok) {
    let message = body?.message || body?.hint || body?.details || `Request failed (${res.status})`;
    if (res.status === 403 || /row-level security|permission denied/i.test(message)) message = 'E_READONLY';
    const err = new Error(message);
    err.status = res.status; err.body = body;
    throw err;
  }
  return { body, count: parseCount(res.headers.get('content-range')) };
}

function parseCount(range) {
  if (!range) return null;
  const total = range.split('/')[1];
  return total && total !== '*' ? Number(total) : null;
}

function qs(params) {
  return Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
}

export const db = {
  /** select rows. opts: {columns, filter:{col:'eq.x'}, or, order, limit, offset, count} */
  async select(table, opts = {}) {
    const parts = [`select=${encodeURIComponent(opts.columns || '*')}`];
    Object.entries(opts.filter || {}).forEach(([k, v]) => parts.push(`${k}=${encodeURIComponent(v)}`));
    if (opts.or) parts.push(`or=${encodeURIComponent(opts.or)}`);
    if (opts.order) parts.push(`order=${encodeURIComponent(opts.order)}`);
    if (opts.limit) parts.push(`limit=${opts.limit}`);
    if (opts.offset) parts.push(`offset=${opts.offset}`);
    const head = opts.count ? { Prefer: 'count=exact' } : {};
    const { body, count } = await request(`${table}?${parts.join('&')}`, { headers: head });
    return opts.count ? { rows: body, count } : body;
  },

  async one(table, id, columns = '*') {
    const rows = await request(`${table}?select=${encodeURIComponent(columns)}&id=eq.${encodeURIComponent(id)}`);
    return (rows.body && rows.body[0]) || null;
  },

  async insert(table, rows) {
    const { body } = await request(table, {
      method: 'POST', headers: { Prefer: 'return=representation' },
      body: JSON.stringify(Array.isArray(rows) ? rows : [rows]),
    });
    return Array.isArray(body) ? body[0] : body;
  },

  async update(table, id, patch) {
    const { body } = await request(`${table}?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(patch),
    });
    return Array.isArray(body) ? body[0] : body;
  },

  async remove(table, id) {
    await request(`${table}?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    return true;
  },

  async count(table, filter = {}) {
    const parts = ['select=id'];
    Object.entries(filter).forEach(([k, v]) => parts.push(`${k}=${encodeURIComponent(v)}`));
    const { count } = await request(`${table}?${parts.join('&')}`, { headers: { Prefer: 'count=exact' }, method: 'HEAD' });
    return count || 0;
  },
};

export async function rpc(fn, args = {}) {
  const { body } = await request(`rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) });
  return body;
}

export const storage = {
  path(entity, id, file) {
    const safe = file.name.replace(/[^\w.\-]+/g, '_').slice(-80);
    return `${entity}/${id}/${Date.now()}-${safe}`;
  },
  async upload(path, file, onProgress) {
    // Supabase storage does not expose progress without XHR; use XHR for progress.
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${CFG.supabaseUrl}/storage/v1/object/${CFG.storageBucket}/${path}`);
      xhr.setRequestHeader('apikey', CFG.supabaseAnonKey);
      xhr.setRequestHeader('Authorization', `Bearer ${auth.accessToken}`);
      xhr.setRequestHeader('x-upsert', 'true');
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.upload.onprogress = (e) => { if (onProgress && e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300)
        ? resolve(true)
        : reject(new Error(`Upload failed (${xhr.status}) ${xhr.responseText || ''}`));
      xhr.onerror = () => reject(new Error('Upload failed'));
      xhr.send(file);
    });
  },
  async signedUrl(path, seconds = 600) {
    const res = await fetch(`${CFG.supabaseUrl}/storage/v1/object/sign/${CFG.storageBucket}/${path}`, {
      method: 'POST', headers: headers(), body: JSON.stringify({ expiresIn: seconds }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.message || 'Could not create a link');
    return `${CFG.supabaseUrl}/storage/v1${body.signedURL}`;
  },
  async download(path, fileName) {
    const url = await storage.signedUrl(path, 300);
    const res = await fetch(url);
    if (!res.ok) throw new Error('Download failed');
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName || path.split('/').pop();
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  },
  async remove(path) {
    await fetch(`${CFG.supabaseUrl}/storage/v1/object/${CFG.storageBucket}/${path}`, { method: 'DELETE', headers: headers() });
  },
};
