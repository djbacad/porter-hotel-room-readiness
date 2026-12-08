import { useState, type ReactNode } from 'react';
import {
  BedDouble,
  CalendarDays,
  CheckCheck,
  ClipboardList,
  Clock3,
  Flag,
  SearchX,
  Wrench,
} from 'lucide-react';
import { dateLabel, members, stageLabels, timeLabel, type Board, type Team } from './model';
import { Empty, SearchField } from './ui';
import type { Detail } from './workspace';

type Assignment = {
  key: string;
  room: string;
  title: string;
  type: 'Turnover' | 'Work ticket';
  stage: string;
  tone: string;
  arrival: string;
  progress: string;
  checks?: { done: number; total: number };
  highPriority?: boolean;
  done: boolean;
  submittedAt?: string;
  detail: Detail;
};

export function Assigned({
  board,
  role,
  open,
  action,
}: {
  board: Board;
  role: Team;
  open: (d: Detail) => void;
  action: ReactNode;
}) {
  const [query, setQuery] = useState('');
  const [list, setList] = useState<'outstanding' | 'completed'>('outstanding');
  const items: Assignment[] = [];
  if (role === 'housekeeping') {
    for (const r of board.rooms) {
      const completed = r.checks.filter((c) => c.done).length;
      items.push({
        key: 'r' + r.number,
        room: r.number,
        title: r.turnoverName,
        type: 'Turnover',
        arrival: r.arrival,
        stage: r.turnoverSubmitted
          ? r.released
            ? 'Released'
            : 'Submitted'
          : r.reworkNote
            ? 'Reopened'
            : completed
              ? 'In progress'
              : 'Assigned',
        tone: r.turnoverSubmitted ? 'ready' : r.reworkNote ? 'hold' : completed ? 'progress' : 'neutral',
        progress: completed + ' of ' + r.checks.length + ' checks',
        checks: { done: completed, total: r.checks.length },
        done: r.turnoverSubmitted,
        submittedAt: r.turnoverSubmittedAt,
        detail: { kind: 'room', id: r.number },
      });
    }
  }
  for (const t of board.tickets.filter((t) => t.team === role)) {
    const room = board.rooms.find((r) => r.number === t.room);
    items.push({
      key: t.id,
      room: t.room,
      title: t.title,
      type: 'Work ticket',
      arrival: room?.arrival || '15:00',
      stage: stageLabels[t.stage],
      tone: { open: 'neutral', in_progress: 'progress', review: 'review', closed: 'ready' }[t.stage],
      progress: t.id,
      highPriority: t.priority === 'high',
      done: t.stage === 'closed' || t.stage === 'review',
      submittedAt: t.updates.filter((u) => u.action === 'submit').at(-1)?.at,
      detail: { kind: 'ticket', id: t.id },
    });
  }
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const searching = terms.length > 0;
  const filtered = items
    .filter((a) => {
      const label = [
        'Room',
        a.room,
        a.title,
        a.type,
        a.stage,
        a.progress,
        a.highPriority ? 'high priority' : '',
      ]
        .join(' ')
        .toLowerCase();
      return terms.every((term) => label.includes(term));
    })
    .sort((a, b) => a.arrival.localeCompare(b.arrival) || a.room.localeCompare(b.room));
  const pending = filtered.filter((a) => !a.done);
  const submitted = filtered
    .filter((a) => a.done)
    .sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));

  function card(a: Assignment) {
    const Icon = a.type === 'Turnover' ? ClipboardList : Wrench;
    return (
      <button key={a.key} className="field-assignment" onClick={() => open(a.detail)}>
        <span className="work-room">
          <BedDouble size={16} aria-hidden="true" />
          Room {a.room}
        </span>
        <span className={'badge work-state ' + a.tone}>{a.stage}</span>
        <strong className="work-title">{a.title}</strong>
        <span className="work-meta">
          <span>
            <Icon size={14} aria-hidden="true" />
            {a.progress}
          </span>
          {a.highPriority && !a.done && (
            <span className="work-priority">
              <Flag size={13} aria-hidden="true" />
              High priority
            </span>
          )}
          {a.checks && a.checks.total > 0 && (
            <progress aria-hidden="true" max={a.checks.total} value={a.checks.done} />
          )}
        </span>
      </button>
    );
  }
  return (
    <section className="subpage assigned-page">
      <div className="page-title">
        <div>
          <p className="kicker shift-date">
            <CalendarDays size={15} aria-hidden="true" />
            {dateLabel(board.day)}
          </p>
          <h1>Assigned to me</h1>
          <p className="subtitle">
            {members[role].name} · {board.hotel}
          </p>
        </div>
        <div className="field-desktop-action">{action}</div>
      </div>
      <SearchField
        label="Search assignments"
        placeholder="Search rooms or assignments"
        value={query}
        onChange={setQuery}
      />
      {!searching && (
        <div className="queue-switch" role="group" aria-label="Assignment status">
          <button aria-pressed={list === 'outstanding'} onClick={() => setList('outstanding')}>
            Outstanding <span>{pending.length}</span>
          </button>
          <button aria-pressed={list === 'completed'} onClick={() => setList('completed')}>
            Completed <span>{submitted.length}</span>
          </button>
        </div>
      )}
      {(searching ? pending.length > 0 : list === 'outstanding') && (
        <section className="queue-list" aria-label="Outstanding assignments">
          {searching && (
            <h2 className="result-heading">
              Outstanding <span>{pending.length}</span>
            </h2>
          )}
          {!pending.length && <Empty icon={CheckCheck}>Your outstanding work is complete.</Empty>}
          {[...new Set(pending.map((a) => a.arrival))].map((time) => (
            <section key={time} className="due-group">
              <h3>
                <Clock3 size={15} aria-hidden="true" />
                Due by {timeLabel(time)}
              </h3>
              <div className="work-list">{pending.filter((a) => a.arrival === time).map(card)}</div>
            </section>
          ))}
        </section>
      )}
      {(searching ? submitted.length > 0 : list === 'completed') && (
        <section className="queue-list completed-group" aria-label="Completed assignments">
          {searching && (
            <h2 className="result-heading">
              Completed <span>{submitted.length}</span>
            </h2>
          )}
          {submitted.length ? (
            <div className="work-list">{submitted.map(card)}</div>
          ) : (
            <Empty icon={CheckCheck}>Submitted work will appear here.</Empty>
          )}
        </section>
      )}
      {searching && !filtered.length && <Empty icon={SearchX}>No assignments match your search.</Empty>}
    </section>
  );
}
