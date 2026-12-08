import { useState } from 'react';
import {
  BedDouble,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock3,
  Flag,
  ListFilter,
  Plus,
  Wrench,
} from 'lucide-react';
import { dateLabel, members, timeLabel, type Board, type Role, type Room } from './model';
import { Empty, SearchField, StageBadge, Status } from './ui';

type Props = {
  board: Board;
  openRoom: (n: string) => void;
  openTicket: (id: string) => void;
  newTicket: () => void;
};
const metrics = [
  ['all', 'Arrivals today'],
  ['ready', 'Ready for check-in'],
  ['progress', 'In progress'],
  ['hold', 'Rooms on hold'],
] as const;
type Filter = (typeof metrics)[number][0];
function matches(room: Room, filter: Filter) {
  return filter === 'all' || room.status === filter || (filter === 'progress' && room.status === 'review');
}
function owner(board: Board, room: Room): Role {
  const ticket = board.tickets.find((t) => t.room === room.number && t.stage !== 'closed');
  if (ticket) return ticket.stage === 'review' ? 'desk' : ticket.team;
  return room.turnoverSubmitted ? 'desk' : 'housekeeping';
}
export function BoardPage({ board, openRoom, openTicket, newTicket }: Props) {
  const [filter, setFilter] = useState<Filter>('all'),
    [query, setQuery] = useState(''),
    [floor, setFloor] = useState('all');
  const [page, setPage] = useState(0);
  const filtered = board.rooms
    .filter(
      (r) =>
        matches(r, filter) &&
        (floor === 'all' || r.number[0] === floor) &&
        (r.number + ' ' + r.category).toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => Number(a.released) - Number(b.released) || a.arrival.localeCompare(b.arrival));
  const size = 6,
    pages = Math.ceil(filtered.length / size),
    current = Math.min(page, Math.max(0, pages - 1));
  const rows = filtered.slice(current * size, (current + 1) * size);
  const priority = board.tickets.find((t) => t.priority === 'high' && t.stage !== 'closed');
  return (
    <section className="subpage">
      <div className="page-title">
        <div>
          <p className="kicker">
            <BedDouble size={15} />
            {board.hotel}
          </p>
          <h1>Room readiness</h1>
          <p className="subtitle">{dateLabel(board.day)} · Check-in at 3:00 PM</p>
        </div>
        <button className="primary" onClick={newTicket}>
          <Plus size={16} />
          New ticket
        </button>
      </div>
      <div className="metrics" aria-label="Filter by readiness">
        {metrics.map(([value, name]) => (
          <button
            key={value}
            className={'metric' + (filter === value ? ' selected' : '')}
            aria-pressed={filter === value}
            onClick={() => {
              setFilter(value);
              setPage(0);
            }}
          >
            <small>{name}</small>
            <strong>{board.rooms.filter((r) => matches(r, value)).length}</strong>
          </button>
        ))}
      </div>
      {priority && (
        <button className="priority-strip" onClick={() => openTicket(priority.id)}>
          <Flag size={16} />
          <span>
            <b>Priority ticket</b> · Room {priority.room} · {priority.title}
          </span>
          <ChevronRight size={16} />
        </button>
      )}
      <div className="section-title tracker-heading">
        <h2>
          Arrival tracker{' '}
          <span className="count" aria-label={filtered.length + ' rooms'}>
            {filtered.length}
          </span>
        </h2>
        <label className="filter-select">
          <ListFilter size={15} />
          <select
            aria-label="Filter rooms by floor"
            value={floor}
            onChange={(e) => {
              setFloor(e.target.value);
              setPage(0);
            }}
          >
            <option value="all">All floors</option>
            {[...new Set(board.rooms.map((r) => r.number[0]))].sort().map((f) => (
              <option key={f} value={f}>
                Floor {f}
              </option>
            ))}
          </select>
        </label>
      </div>
      <section className="card tracker-card">
        <div className="table-controls">
          <SearchField
            label="Search rooms"
            placeholder="Search rooms"
            value={query}
            onChange={(value) => {
              setQuery(value);
              setPage(0);
            }}
          />
        </div>
        <table className="room-table">
          <thead>
            <tr>
              <th>Room</th>
              <th>Status</th>
              <th>Arrival</th>
              <th className="checks-col">Turnover</th>
              <th className="owner-col">Assignee</th>
              <th aria-label="Details" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.number} onClick={() => openRoom(r.number)}>
                <td>
                  <button
                    className="room-link"
                    onClick={(e) => {
                      e.stopPropagation();
                      openRoom(r.number);
                    }}
                  >
                    <strong>Room {r.number}</strong>
                    <small>{r.category}</small>
                  </button>
                </td>
                <td>
                  <Status value={r.status} />
                </td>
                <td className="arrival-time">{timeLabel(r.arrival)}</td>
                <td className="checks-col">
                  {r.checks.filter((c) => c.done).length}/{r.checks.length}
                </td>
                <td className="owner-col">{members[owner(board, r)].name}</td>
                <td className="chev">
                  <ChevronRight size={14} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="phone-rooms" aria-label="Rooms by arrival">
          {rows.map((r) => (
            <li key={r.number}>
              <button className="tracker-room" onClick={() => openRoom(r.number)}>
                <span className="row-copy">
                  <strong>Room {r.number}</strong>
                  <small>{r.category}</small>
                </span>
                <Status value={r.status} />
                <span className="room-facts">
                  <span>
                    <Clock3 size={14} aria-hidden="true" />
                    {timeLabel(r.arrival)} arrival
                  </span>
                  <span>
                    <ClipboardList size={14} aria-hidden="true" />
                    {r.checks.filter((c) => c.done).length}/{r.checks.length} checks
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {!rows.length && <Empty>No rooms match these filters.</Empty>}
        <footer className="table-footer">
          <span>
            {filtered.length
              ? current * size +
                1 +
                '–' +
                Math.min(filtered.length, (current + 1) * size) +
                ' of ' +
                filtered.length +
                ' rooms'
              : '0 rooms'}
          </span>
          <div className="button-row">
            <button
              className="icon-btn"
              aria-label="Previous page"
              disabled={!current}
              onClick={() => setPage(current - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              className="icon-btn"
              aria-label="Next page"
              disabled={current + 1 >= pages}
              onClick={() => setPage(current + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </footer>
      </section>
    </section>
  );
}

export function TicketsPage({
  board,
  openTicket,
  newTicket,
}: Pick<Props, 'board' | 'openTicket' | 'newTicket'>) {
  const [scope, setScope] = useState('active'),
    [term, setTerm] = useState('');
  const scopes = [
    ['active', 'Active'],
    ['review', 'Awaiting review'],
    ['closed', 'Closed'],
    ['all', 'All tickets'],
  ];
  const tickets = board.tickets
    .filter(
      (t) =>
        (scope === 'all' || (scope === 'active' ? t.stage !== 'closed' : t.stage === scope)) &&
        (t.room + ' ' + t.id + ' ' + t.title).toLowerCase().includes(term.trim().toLowerCase()),
    )
    .sort((a, b) => Number(a.stage === 'closed') - Number(b.stage === 'closed'));
  return (
    <section className="subpage">
      <div className="page-title">
        <div>
          <p className="kicker">Front desk</p>
          <h1>Work tickets</h1>
          <p className="subtitle">Assignments and repairs across the shift.</p>
        </div>
        <button className="primary" onClick={newTicket}>
          <Plus size={16} />
          New ticket
        </button>
      </div>
      <section className="card">
        <div className="tabs">
          {scopes.map(([value, label]) => (
            <button
              key={value}
              className={scope === value ? 'active' : ''}
              aria-pressed={scope === value}
              onClick={() => setScope(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="table-controls">
          <SearchField
            label="Search tickets"
            placeholder="Search tickets or rooms"
            value={term}
            onChange={setTerm}
          />
        </div>
        {tickets.map((t) => (
          <button className="assignment-row" key={t.id} onClick={() => openTicket(t.id)}>
            <span className="row-icon">
              {t.stage === 'closed' ? <Check size={17} /> : <Wrench size={17} />}
            </span>
            <span className="row-copy">
              <small>
                {t.id} · Room {t.room}
              </small>
              <strong>{t.title}</strong>
              <small>
                {members[t.team].team}
                {t.priority === 'high' ? ' · High priority' : ''}
              </small>
            </span>
            <StageBadge value={t.stage} />
            <ChevronRight size={16} />
          </button>
        ))}
        {!tickets.length && <Empty>No tickets match this view.</Empty>}
      </section>
    </section>
  );
}
