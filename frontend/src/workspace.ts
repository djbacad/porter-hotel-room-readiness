import type { Role } from './model';

export type Page = 'tracker' | 'tickets' | 'templates' | 'handover' | 'settings' | 'assigned';
export type Detail =
  | { kind: 'room'; id: string; check?: string }
  | { kind: 'ticket'; id: string }
  | { kind: 'new'; room?: string };
export type Workspace = { role: Role; page: Page; detail?: Detail };

export const pageNames: Record<Page, string> = {
  tracker: 'Tracker',
  tickets: 'Work tickets',
  templates: 'Templates',
  handover: 'Shift handover',
  settings: 'Demo settings',
  assigned: 'Assigned to me',
};
export const roleSlug = (role: Role) => (role === 'desk' ? 'front-desk' : role);
export const home = (role: Role): Workspace => ({ role, page: role === 'desk' ? 'tracker' : 'assigned' });

function readRole(value: string | null): Role | undefined {
  if (value === 'front-desk' || value === 'desk') return 'desk';
  return value === 'housekeeping' || value === 'maintenance' ? value : undefined;
}
export function readWorkspace(): Workspace {
  const url = new URL(location.href);
  const parts = url.hash.slice(1).split('/');
  const hashRole = readRole(parts[0]);
  const role =
    hashRole ||
    readRole(url.searchParams.get('workspace')) ||
    readRole(sessionStorage.getItem('porter-role')) ||
    'desk';
  const base = home(role);
  const page = hashRole ? parts[1] : parts[0];
  const allowed =
    role === 'desk' ? ['tracker', 'tickets', 'templates', 'handover', 'settings'] : ['assigned'];
  if (allowed.includes(page)) base.page = page as Page;
  if (!hashRole || !['tracker', 'tickets', 'assigned', 'handover'].includes(base.page)) return base;
  const [, , kind, id, action, item] = parts;
  if (kind === 'new') base.detail = { kind, room: /^\d{3}$/.test(id || '') ? id : undefined };
  if (kind === 'ticket' && /^WO-\d+$/.test(id || '')) base.detail = { kind, id };
  if (kind === 'room' && /^\d{3}$/.test(id || '')) {
    base.detail = {
      kind,
      id,
      check: action === 'item' && /^[a-zA-Z0-9_-]+$/.test(item || '') ? item : undefined,
    };
  }
  return base;
}
export function workspaceUrl(state: Workspace) {
  const url = new URL(location.href);
  const slug = roleSlug(state.role);
  url.searchParams.set('workspace', slug);
  const parts: string[] = [slug, state.page];
  const d = state.detail;
  if (d) {
    parts.push(d.kind);
    if (d.kind === 'new') {
      if (d.room) parts.push(d.room);
    } else {
      parts.push(d.id);
      if (d.kind === 'room' && d.check) parts.push('item', d.check);
    }
  }
  url.hash = parts.join('/');
  return url.pathname + url.search + url.hash;
}
