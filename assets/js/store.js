// store.js — session, reference data and small lookups shared by every screen.
import { db, auth, config } from './api.js?v=22';

export const state = {
  user: null,
  refs: { stages: [], currencies: [], users: [], cities: [], settings: {}, lostReasons: [], nextActions: [], categories: [] },
  clients: new Map(),
  suppliers: new Map(),
  loaded: false,
};

export async function loadSession() {
  if (!auth.isAuthenticated) return null;
  const rows = await db.select('app_users', { filter: { auth_uid: `eq.${auth.userId}` }, limit: 1 });
  state.user = rows[0] || null;
  return state.user;
}

export async function loadRefs(force = false) {
  if (state.loaded && !force) return state.refs;
  const [stages, currencies, users, cities, settings, lostReasons, nextActions, categories, clients, suppliers] = await Promise.all([
    db.select('stages', { order: 'sort_order.asc' }),
    db.select('currencies', { order: 'code.asc' }),
    db.select('app_users', { order: 'display_name.asc' }),
    db.select('cities', { order: 'sort_order.asc' }),
    db.select('settings'),
    db.select('lost_reasons', { order: 'name.asc' }),
    db.select('next_actions', { order: 'name.asc' }),
    db.select('machine_categories', { order: 'sort_order.asc' }),
    db.select('customers', { columns: 'id,code,name,city,city_code,country,is_prospect,status', order: 'name.asc' }),
    db.select('suppliers', { columns: 'id,name,country', order: 'name.asc' }),
  ]);
  state.refs = {
    stages, currencies, users, cities, categories,
    settings: Object.fromEntries(settings.map((s) => [s.key, s.value])),
    lostReasons: lostReasons.map((r) => r.name),
    nextActions: nextActions.map((r) => r.name),
  };
  state.clients = new Map(clients.map((c) => [c.id, c]));
  state.suppliers = new Map(suppliers.map((s) => [s.id, s]));
  state.loaded = true;
  return state.refs;
}

export const role = () => state.user?.role || 'readonly';
export const isSuperAdmin = () => role() === 'super_admin';
export const canWrite = () => role() === 'super_admin' || role() === 'full_access';
export const me = () => state.user;

export function userName(id) {
  const u = state.refs.users.find((x) => x.id === id);
  return u ? u.display_name : '—';
}
export function userInitials(id) {
  const u = state.refs.users.find((x) => x.id === id);
  return u ? u.initials : '—';
}
export function clientName(id) {
  const c = state.clients.get(id);
  return c ? c.name : '—';
}
export function clientOf(id) { return state.clients.get(id) || null; }
export function supplierName(id) {
  const s = state.suppliers.get(id);
  return s ? s.name : '—';
}
export function stageInfo(name) {
  return state.refs.stages.find((s) => s.name === name) || { name, is_open: true, is_won: false, bucket: 'Sales' };
}
export const openStages = () => state.refs.stages.filter((s) => s.is_open);
export const closedStages = () => state.refs.stages.filter((s) => !s.is_open);
export const setting = (k) => state.refs.settings[k] || {};
export const company = () => setting('company');
export const activeUsers = () => state.refs.users.filter((u) => u.is_active);

export function userOptions(includeEmpty = false) {
  const opts = activeUsers().map((u) => ({ value: u.id, label: `${u.display_name} (${u.initials})` }));
  return includeEmpty ? [{ value: '', label: '—' }, ...opts] : opts;
}
export function clientOptions() {
  return [{ value: '', label: '—' }, ...[...state.clients.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({ value: c.id, label: `${c.name}${c.code ? ' · ' + c.code : ' · (no code)'}` }))];
}
export function supplierOptions(includeEmpty = true) {
  const opts = [...state.suppliers.values()].sort((a, b) => a.name.localeCompare(b.name)).map((s) => ({ value: s.id, label: s.name }));
  return includeEmpty ? [{ value: '', label: '—' }, ...opts] : opts;
}
export function cityOptions() { return state.refs.cities.map((c) => ({ value: c.code, label: `${c.name} (${c.code})` })); }
export function stageOptions() { return state.refs.stages.map((s) => s.name); }
export function currencyOptions() { return state.refs.currencies.map((c) => c.code); }
