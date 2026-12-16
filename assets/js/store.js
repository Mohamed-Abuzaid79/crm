// store.js — the single access layer for every read and write.

import { idb, COLLECTIONS } from './db.js';
import { DEMO } from './seed.js';

export const session = {
  user: null,
  get isAuthenticated() { return !!this.user; },
};

const PERMISSIONS = { admin: null };

export class AccessError extends Error {}

export const access = {
  can(action, entity) {
    const user = session.user;
    if (!user || !user.active) return false;
    if (user.role === 'admin') return true;
    const matrix = PERMISSIONS[user.role];
    if (!matrix) return false;
    const allowed = matrix[entity];
    return Array.isArray(allowed) && allowed.includes(action);
  },
  require(action, entity) {
    if (!this.can(action, entity)) throw new AccessError(`No permission (${action}) on ${entity}`);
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
export const PRIORITIES = ['High', 'Medium', 'Low'];
export const LOST_REASONS = ['Price', 'Technical Reasons', 'Competitor Selected', 'Project Cancelled', 'Budget Not Approved', 'No Customer Feedback', 'Other'];
export const NEXT_ACTIONS = ['Follow Up with Client', 'Send Technical Offer', 'Request Supplier Feedback', 'Arrange Meeting', 'Submit Revised Quotation'];
export const RESPONSIBLE = ['MA', 'HA', 'MP', 'MY', 'RS', 'AA'];

export function stageInfo(name) {
  return STAGES.find((s) => s.name === name) || { name, type: '', open: 1, order: 0 };
}

/* ---------------- storage ---------------- */

const cache = { clients: [], contacts: [], suppliers: [], projects: [], visits: [], users: [] };
const listeners = new Set();
let ready = false;

function emit() { for (const fn of listeners) { try { fn(); } catch (err) { console.error(err); } } }

async function loadCache() {
  for (const name of COLLECTIONS) cache[name] = await idb.getAll(name);
}

async function seedAll() {
  await idb.bulkPut('users', DEMO.users);
  await idb.bulkPut('clients', DEMO.clients);
  await idb.bulkPut('contacts', DEMO.contacts);
  await idb.bulkPut('suppliers', DEMO.suppliers);
  await idb.bulkPut('projects', DEMO.projects);
  await idb.bulkPut('visits', DEMO.visits);
  await idb.metaSet('seeded', true);
  await idb.metaSet('seededAt', new Date().toISOString());
}

export const store = {
  get ready() { return ready; },

  async init() {
    const users = await idb.getAll('users');
    if (users.length === 0) await idb.bulkPut('users', DEMO.users);
    const admin = (await idb.getAll('users')).find((u) => u.role === 'admin') || DEMO.users[0];
    session.user = admin;

    const seeded = await idb.metaGet('seeded', false);
    const clientCount = await idb.count('clients');
    if (!seeded && clientCount === 0) await seedAll();

    await loadCache();
    ready = true;
    emit();
  },

  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },

  all(entity) { access.require('read', entity); return cache[entity] || []; },
  get(entity, id) { access.require('read', entity); return (cache[entity] || []).find((r) => r.id === id) || null; },
  counts() { const out = {}; for (const n of COLLECTIONS) out[n] = (cache[n] || []).length; return out; },

  async save(entity, record) {
    access.require('write', entity);
    const now = new Date().toISOString();
    const row = { ...record };
    if (!row.id) row.id = `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    row.updatedAt = now;
    if (!row.createdAt) row.createdAt = now;
    await idb.put(entity, row);
    const list = cache[entity];
    const idx = list.findIndex((r) => r.id === row.id);
    if (idx >= 0) list[idx] = row; else list.push(row);
    emit();
    return row;
  },

  async remove(entity, id) {
    access.require('write', entity);
    await idb.del(entity, id);
    cache[entity] = cache[entity].filter((r) => r.id !== id);
    emit();
  },

  async resetDemo() {
    access.require('write', 'clients');
    for (const name of COLLECTIONS) await idb.clear(name);
    await seedAll();
    await loadCache();
    emit();
  },

  async exportData() {
    access.require('read', 'clients');
    return {
      app: 'MB Engineering CRM',
      version: 2,
      exportedAt: new Date().toISOString(),
      data: {
        clients: cache.clients, contacts: cache.contacts, suppliers: cache.suppliers,
        projects: cache.projects, visits: cache.visits,
      },
    };
  },

  async importData(payload) {
    access.require('write', 'clients');
    if (!payload || typeof payload !== 'object' || !payload.data) {
      throw new Error('Invalid file — expected a CRM backup (JSON)');
    }
    for (const entity of ['clients', 'contacts', 'suppliers', 'projects', 'visits']) {
      const rows = payload.data[entity];
      if (!Array.isArray(rows)) continue;
      await idb.clear(entity);
      if (rows.length) await idb.bulkPut(entity, rows);
    }
    await loadCache();
    emit();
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
    let max = 900;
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
