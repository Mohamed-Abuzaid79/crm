// store.js — the single access layer for every read and write.
// Phase 1: real Postgres (Supabase) behind the same API the screens already use.
// Records stay in the app's camelCase shape; this file maps them to the database.

import { db, auth, config } from './api.js?v=7';

export const session = {
  user: null,
  get isAuthenticated() { return !!this.user && !!auth.isAuthenticated; },
};

export class AccessError extends Error {}

export const access = {
  can(action) {
    const user = session.user;
    if (!user || !user.active) return false;
    if (user.role === 'admin') return true;
    if (user.role === 'readonly') return action === 'read';
    return true; // management + sales: the server's row-level policies are the authority
  },
  require(action) {
    if (!this.can(action)) throw new AccessError(`No permission (${action})`);
  },
};

/* ---------------- reference data (matches the workbook's Lists sheet) ---------------- */

export const STAGES = [
  { name: 'New Project', type: 'Sales', open: 1, order: 0 },
  { name: 'Initial Discussion', type: 'Sales', open: 1, order: 0 },
  { name: 'Technical Evaluation', type: 'Sales', open: 1, order: 0 },
  { name: 'Offer Requested', type: 'Sales', open: 1, order: 0 },
  { name: 'Offer Sent', type: 'Sales', open: 1, order: 0 },
  { name: 'Negotiation', type: 'Sales', open: 1, order: 0 },
  { name: 'Order Won', type: 'Order', open: 1, order: 1 },
  { name: 'Under Execution', type: 'Execution', open: 1, order: 1 },
  { name: 'Delivered', type: 'Execution', open: 1, order: 1 },
  { name: 'Closed – Won', type: 'Closed', open: 0, order: 1 },
  { name: 'Closed – Lost', type: 'Closed', open: 0, order: 0 },
  { name: 'On Hold', type: 'Hold', open: 1, order: 0 },
];

export const STAGE_NAMES = STAGES.map((s) => s.name);
export const CURRENCIES = ['USD', 'EUR', 'EGP'];
export const PRIORITIES = ['High', 'Medium', 'Low', 'Critical'];
export const LOST_REASONS = ['Price', 'Technical Reasons', 'Competitor Selected', 'Project Cancelled', 'Budget Not Approved', 'No Customer Feedback', 'Other'];
export const NEXT_ACTIONS = ['Follow Up with Client', 'Send Technical Offer', 'Request Supplier Feedback', 'Arrange Meeting', 'Submit Revised Quotation'];
export const RESPONSIBLE = ['MA', 'HA', 'MP', 'MY', 'RS', 'AA'];

export function stageInfo(name) {
  return STAGES.find((s) => s.name === name) || { name, type: '', open: 1, order: 0 };
}

/* ---------------- row mapping ---------------- */

const map = {
  clients: {
    table: 'customers',
    toRow: (r) => ({
      code: r.code || null, name: r.name, city: r.city || null, address: r.address || null,
      country: r.country || null, phone: r.phone || null, email: r.email || null,
      website: r.website || null, web_source: r.webSource || null, notes: r.notes || null,
    }),
    fromRow: (w) => ({
      id: w.id, code: w.code || '', name: w.name, city: w.city || '', address: w.address || '',
      country: w.country || '', phone: w.phone || '', email: w.email || '', website: w.website || '',
      webSource: w.web_source || '', notes: w.notes || '', archivedAt: w.archived_at || null,
    }),
  },
  contacts: {
    table: 'contacts',
    toRow: (r) => ({
      customer_id: r.clientId, name: r.name, job_title: r.jobTitle || null,
      mobile: r.mobile || null, email: r.email || null, notes: r.notes || null,
    }),
    fromRow: (w) => ({
      id: w.id, clientId: w.customer_id, name: w.name, jobTitle: w.job_title || '',
      mobile: w.mobile || '', email: w.email || '', notes: w.notes || '',
    }),
  },
  suppliers: {
    table: 'suppliers',
    toRow: (r) => ({
      name: r.name, country: r.country || null, address1: r.address1 || null,
      address2: r.address2 || null, address3: r.address3 || null,
      contact_name: r.contactPerson || null, email: r.email || null, phone: r.phone || null,
      website: r.website || null, machines: r.machines || null, notes: r.notes || null,
    }),
    fromRow: (w) => ({
      id: w.id, name: w.name, country: w.country || '', address1: w.address1 || '',
      address2: w.address2 || '', address3: w.address3 || '', contactPerson: w.contact_name || '',
      email: w.email || '', phone: w.phone || '', website: w.website || '',
      machines: w.machines || '', notes: w.notes || '',
    }),
  },
  projects: {
    table: 'projects',
    toRow: (r) => ({
      project_code: r.code, name: r.name, customer_id: r.clientId || null,
      responsible_text: r.responsible || null, stage: r.stage,
      priority: r.priority || null, expected_value: r.expectedValue === '' || r.expectedValue == null ? null : Number(r.expectedValue),
      currency: r.currency || 'USD',
      final_value: r.finalOrderValue === '' || r.finalOrderValue == null ? null : Number(r.finalOrderValue),
      quotation_number: r.quotationNo || null, quotation_valid_until: r.quotationValidUntil || null,
      competitor: r.competitor || null, competitor_notes: r.competitorNotes || null,
      created_date: r.creationDate || null, expected_close: r.expectedCloseDate || null,
      lost_reason: r.lostReason || null,
      last_follow_up_date: r.lastFollowUpDate || null,
      last_follow_up_details: r.lastFollowUpDetails || null,
      next_follow_up_date: r.nextFollowUpDate || null,
      next_action: r.nextAction || null,
      internal_notes: r.notes || null,
    }),
    fromRow: (w) => ({
      id: w.id, code: w.project_code, name: w.name, clientId: w.customer_id,
      supplierId: w.supplier_id, supplier: '', responsible: w.responsible_text || '', stage: w.stage,
      priority: w.priority || '', creationDate: w.created_date || '',
      expectedCloseDate: w.expected_close || '',
      expectedValue: w.expected_value ?? '', currency: w.currency || 'USD',
      finalOrderValue: w.final_value ?? '', quotationNo: w.quotation_number || '',
      quotationValidUntil: w.quotation_valid_until || '',
      lastFollowUpDate: w.last_follow_up_date || '', lastFollowUpDetails: w.last_follow_up_details || '',
      nextFollowUpDate: w.next_follow_up_date || '', nextAction: w.next_action || '',
      competitor: w.competitor || '', competitorNotes: w.competitor_notes || '',
      lostReason: w.lost_reason || '', notes: w.internal_notes || '',
      archivedAt: w.archived_at || null,
    }),
  },
  visits: {
    table: 'visits',
    toRow: (r) => ({
      visit_date: r.date || null, customer_id: r.clientId || null,
      contact_name: r.contactPerson || null, contact_title: r.jobTitle || null,
      contact_phone: r.phone || null, address: r.address || null,
      purpose: r.purpose || null, summary: r.whatHappened || null,
      next_steps: r.nextAction || null, card_photo: r.cardPhoto || null,
    }),
    fromRow: (w) => ({
      id: w.id, date: w.visit_date || '', clientId: w.customer_id,
      contactPerson: w.contact_name || '', jobTitle: w.contact_title || '',
      phone: w.contact_phone || '', address: w.address || '',
      purpose: w.purpose || '', whatHappened: w.summary || '',
      nextAction: w.next_steps || '', cardPhoto: w.card_photo || '',
      createdAt: w.created_at,
    }),
  },
};

/* ---------------- state ---------------- */

const cache = { clients: [], contacts: [], suppliers: [], projects: [], visits: [], users: [] };
const listeners = new Set();
let ready = false;

function emit() { for (const fn of listeners) { try { fn(); } catch (err) { console.error(err); } } }

function roleLabel(role) {
  return { admin: 'Administrator', management: 'Management', sales: 'Sales', readonly: 'Read only' }[role] || role;
}

async function loadSessionUser() {
  const uid = auth.userId;
  if (!uid) return null;
  const rows = await db.select('app_users', { filters: `auth_uid=eq.${uid}`, limit: 'limit=1' });
  if (!rows || !rows.length) return null;
  const u = rows[0];
  return {
    id: u.id, name: u.display_name, initials: u.initials, role: u.role,
    roleLabel: roleLabel(u.role), active: u.is_active, email: u.email,
  };
}

async function loadCache() {
  const [clients, contacts, suppliers, projects, visits] = await Promise.all([
    db.select('customers', { order: 'order=name.asc' }),
    db.select('contacts', { order: 'order=name.asc' }),
    db.select('suppliers', { order: 'order=name.asc' }),
    db.select('projects', { order: 'order=project_code.asc' }),
    db.select('visits', { order: 'order=visit_date.desc' }),
  ]);
  cache.clients = clients.map(map.clients.fromRow);
  cache.contacts = contacts.map(map.contacts.fromRow);
  cache.suppliers = suppliers.map(map.suppliers.fromRow);
  cache.projects = projects.map(map.projects.fromRow);
  cache.visits = visits.map(map.visits.fromRow);

  // the workbook stores the supplier as a name on the project row
  const byId = new Map(cache.suppliers.map((s) => [s.id, s.name]));
  for (const p of cache.projects) p.supplier = byId.get(p.supplierId) || p.supplier || '';
}

export const store = {
  get ready() { return ready; },
  get configured() { return !!config.url && !!config.anonKey; },

  async init() {
    auth.load();
    if (auth.isAuthenticated) {
      try {
        session.user = await loadSessionUser();
        if (session.user) await loadCache();
      } catch (err) {
        console.error(err);
        session.user = null;
      }
    }
    ready = true;
    emit();
  },

  async signIn(email, password) {
    await auth.signIn(email, password);
    session.user = await loadSessionUser();
    if (!session.user) {
      await auth.signOut();
      throw new Error('This account is not registered in the CRM. Ask an administrator to add it.');
    }
    await loadCache();
    emit();
    return session.user;
  },

  async signOut() {
    await auth.signOut();
    session.user = null;
    for (const k of Object.keys(cache)) cache[k] = [];
    emit();
  },

  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },

  all(entity) { access.require('read'); return cache[entity] || []; },
  get(entity, id) { access.require('read'); return (cache[entity] || []).find((r) => r.id === id) || null; },
  counts() { const out = {}; for (const n of Object.keys(cache)) out[n] = (cache[n] || []).length; return out; },

  async save(entity, record) {
    access.require('write');
    const m = map[entity];
    if (!m) throw new Error(`Unknown entity ${entity}`);
    const row = m.toRow(record);
    if (entity === 'projects') {
      const sup = cache.suppliers.find((s) => s.name === (record.supplier || ''));
      row.supplier_id = sup ? sup.id : null;
    }
    let saved;
    if (record.id) {
      const out = await db.update(m.table, record.id, row);
      saved = m.fromRow(out[0]);
    } else {
      const out = await db.insert(m.table, row);
      saved = m.fromRow(out[0]);
    }
    if (entity === 'projects') saved.supplier = record.supplier || saved.supplier || '';
    const list = cache[entity];
    const idx = list.findIndex((r) => r.id === saved.id);
    if (idx >= 0) list[idx] = saved; else list.push(saved);
    emit();
    return saved;
  },

  // commercial records are archived, never deleted (the database refuses hard deletes too)
  async remove(entity, id) {
    access.require('write');
    const m = map[entity];
    if (entity === 'projects' || entity === 'visits') {
      await db.update(m.table, id, { archived_at: new Date().toISOString() });
      cache[entity] = cache[entity].filter((r) => r.id !== id);
    } else {
      await db.remove(m.table, id);
      cache[entity] = cache[entity].filter((r) => r.id !== id);
    }
    emit();
  },

  async refresh() {
    await loadCache();
    emit();
  },

  async exportData() {
    access.require('read');
    return {
      app: 'MB Engineering CRM',
      version: 3,
      exportedAt: new Date().toISOString(),
      data: {
        clients: cache.clients, contacts: cache.contacts, suppliers: cache.suppliers,
        projects: cache.projects, visits: cache.visits,
      },
    };
  },
};

/* ---------------- selectors ---------------- */

export const sel = {
  client(id) { return cache.clients.find((c) => c.id === id) || null; },
  clientName(id) { const c = this.client(id); return c ? c.name : '—'; },
  clientCode(id) { const c = this.client(id); return c ? c.code : '—'; },
  project(id) { return cache.projects.find((p) => p.id === id) || null; },
  contactsOf(clientId) { return cache.contacts.filter((c) => c.clientId === clientId); },
  projectsOf(clientId) { return cache.projects.filter((p) => p.clientId === clientId); },
  visitsOf(clientId) { return cache.visits.filter((v) => v.clientId === clientId); },
  supplierByName(name) { return cache.suppliers.find((s) => s.name === name) || null; },
  supplierNames() { return cache.suppliers.map((s) => s.name).sort(); },
  nextProjectSerial() {
    let max = 0;
    for (const p of cache.projects) {
      const m = String(p.code || '').match(/(\d+)\s*$/);
      if (m) max = Math.max(max, Number(m[1]));
    }
    return max + 1;
  },
};

/* ---------------- derived project facts ---------------- */

const ID_PATTERN = /^[A-Z0-9]{2,6}\/[A-Z]{1,3}\/\d{1,4}$/;

export function projectIdIssues(project) {
  const issues = [];
  const code = String(project.code || '').trim();
  if (!code) {
    issues.push('Project ID is empty');
  } else if (!ID_PATTERN.test(code)) {
    issues.push('Project ID does not match CLIENT/RESPONSIBLE/NUMBER');
  } else {
    const dupes = store.all('projects').filter((p) => p.id !== project.id && String(p.code || '').trim() === code);
    if (dupes.length) issues.push('Project ID is already used by another project');
  }
  const client = sel.client(project.clientId);
  if (!client) issues.push('Client is not in the client list');
  else if (!client.code) issues.push('Client has no client code');
  return issues;
}

export function followUpStatus(project) {
  const stage = stageInfo(project.stage);
  if (!stage.open) return { label: 'Closed', tone: 'gray' };
  if (!project.nextFollowUpDate) return { label: 'No follow-up set', tone: 'gray' };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const next = new Date(project.nextFollowUpDate + 'T00:00:00');
  const days = Math.round((next - today) / 86400000);
  if (days < 0) return { label: 'Overdue', tone: 'red', days };
  if (days <= 7) return { label: 'Due soon', tone: 'gold', days };
  return { label: 'Scheduled', tone: 'green', days };
}
