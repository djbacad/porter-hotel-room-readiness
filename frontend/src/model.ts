export type Role = 'desk' | 'housekeeping' | 'maintenance';
export type Team = Exclude<Role, 'desk'>;
export type RoomStatus = 'hold' | 'ready' | 'review' | 'progress';
export type Stage = 'open' | 'in_progress' | 'review' | 'closed';
export type TurnoverTemplate = { id: string; name: string; items: string[] };
export type TurnoverCheck = {
  id: string;
  label: string;
  done: boolean;
  note?: string;
  photos?: Ticket['photos'];
};
export type Room = {
  number: string;
  category: string;
  arrival: string;
  released: boolean;
  status: RoomStatus;
  checks: TurnoverCheck[];
  turnoverSubmitted: boolean;
  turnoverSubmittedAt?: string;
  turnoverName: string;
  reworkNote?: string;
};
export type Ticket = {
  id: string;
  room: string;
  title: string;
  note: string;
  reportedBy: Role;
  createdAt: string;
  team: Team;
  stage: Stage;
  priority: 'normal' | 'high';
  photos: { ref: string; kind: 'before' | 'after'; caption: string }[];
  updates: { at: string; actor: string; action: string; note: string }[];
};
export type Entry = {
  id: string;
  room: string;
  actor: string;
  role: Role;
  kind: string;
  message: string;
  at: string;
};
export type Board = {
  shiftId: string;
  revision: string;
  day: string;
  hotel: string;
  rooms: Room[];
  tickets: Ticket[];
  activity: Entry[];
  templates: TurnoverTemplate[];
};
export type Services = { storage: { id: string; label: string }; assistant: { id: string; label: string } };
export type Mutate = (
  path: string,
  data?: Record<string, unknown>,
  message?: string,
  method?: 'POST' | 'PUT',
) => Promise<Board | null>;
export const members: Record<Role, { name: string; team: string; initials: string }> = {
  desk: { name: 'Alex Morgan', team: 'Front desk', initials: 'AM' },
  housekeeping: { name: 'Maya Chen', team: 'Housekeeping', initials: 'MC' },
  maintenance: { name: 'Leo Silva', team: 'Maintenance', initials: 'LS' },
};
export const statusLabels = {
  ready: 'Ready',
  hold: 'On hold',
  progress: 'In progress',
  review: 'Awaiting release',
};
export const stageLabels = {
  open: 'Open',
  in_progress: 'In progress',
  review: 'Awaiting review',
  closed: 'Closed',
};

function chooseDesk() {
  const url = new URL(location.href);
  const valid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const param = url.searchParams.get('desk') || '';
  const saved = localStorage.getItem('porter-desk') || '';
  let id = valid.test(param) ? param : saved;
  if (!valid.test(id)) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    id = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  }
  localStorage.setItem('porter-desk', id);
  url.searchParams.set('desk', id);
  history.replaceState(null, '', url);
  return id;
}
export const deskPath = '/api/desks/' + chooseDesk();
export const photoUrl = (ref: string) => deskPath + '/photos/' + encodeURIComponent(ref);
export const reportUrl = (id: string) => deskPath + '/tickets/' + encodeURIComponent(id) + '/report';
export class RequestError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}
export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { cache: 'no-store', ...options });
  } catch {
    throw new RequestError(0, 'The desk is offline. Check your connection and try again.');
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const detail = typeof data.detail === 'string' ? data.detail : 'Check the details and try again.';
    throw new RequestError(
      response.status,
      response.status >= 500 && !data.detail
        ? 'The service is unavailable. Check the backend configuration and try again.'
        : detail,
      data.code,
    );
  }
  return response.json();
}

function sameRecord<T>(before: T | undefined, after: T | undefined) {
  return before !== undefined && after !== undefined && JSON.stringify(before) === JSON.stringify(after);
}

function assignmentUnchanged(before: Board, after: Board, path: string, data: Record<string, unknown>) {
  if (before.shiftId !== after.shiftId) return false;
  const [, resource, id, action] = path.split('/');
  const sameRoom = (number: unknown) =>
    sameRecord(
      before.rooms.find((r) => r.number === number),
      after.rooms.find((r) => r.number === number),
    );
  if (resource === 'rooms') return sameRoom(id);
  if (resource === 'tickets') {
    if (!id) return sameRoom(data.room);
    return sameRecord(
      before.tickets.find((t) => t.id === id),
      after.tickets.find((t) => t.id === id),
    );
  }
  if (resource === 'templates') {
    if (!id) return sameRecord(before.templates, after.templates);
    const sameTemplate = sameRecord(
      before.templates.find((t) => t.id === id),
      after.templates.find((t) => t.id === id),
    );
    return sameTemplate && (action !== 'assign' || sameRoom(data.room));
  }
  return false;
}

export async function saveChange(
  board: Board,
  role: Role,
  path: string,
  data: Record<string, unknown>,
  method: string,
) {
  const write = (revision: string) =>
    request<Board>(deskPath + path, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Porter-Role': role },
      body: JSON.stringify({ ...data, revision }),
    });
  try {
    return await write(board.revision);
  } catch (error) {
    if (!(error instanceof RequestError) || error.code !== 'stale_shift' || path === '/reset') throw error;
    const latest = await request<Board>(deskPath);
    if (!assignmentUnchanged(board, latest, path, data)) throw error;
    return write(latest.revision);
  }
}
export function timeLabel(value: string) {
  const [hour, minute] = value.split(':').map(Number);
  return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour >= 12 ? ' PM' : ' AM');
}
export function relative(iso: string) {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return mins + 'm ago';
  if (mins < 1440) return Math.floor(mins / 60) + 'h ago';
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
export const dateLabel = (iso: string) =>
  new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
