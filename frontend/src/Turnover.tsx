import { useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  KeyRound,
  ListChecks,
  Plus,
  Send,
  Wrench,
} from 'lucide-react';
import {
  members,
  photoUrl,
  timeLabel,
  deskPath,
  type Board,
  type Mutate,
  type Role,
  type Room,
  type TurnoverCheck,
} from './model';
import { type DraftListener, useDraftGuard } from './DraftGuard';
import { PhotoPicker } from './PhotoPicker';
import { Panel, StageBadge, Status } from './ui';

type Actions = { role: Role; busy: boolean; mutate: Mutate; onDirty: DraftListener; error: string };

export function ChecklistRows({
  checks,
  select,
  current,
  disabled,
}: {
  checks: TurnoverCheck[];
  select: (id: string) => void;
  current?: string;
  disabled?: boolean;
}) {
  return (
    <ol className="ordered-checks">
      {checks.map((c, i) => (
        <li key={c.id}>
          <button
            disabled={disabled}
            aria-current={c.id === current ? 'step' : undefined}
            onClick={() => select(c.id)}
          >
            <span className={'check-index' + (c.done ? ' done' : '')}>
              {c.done ? <Check size={15} /> : i + 1}
            </span>
            <span className="row-copy">
              <strong>{c.label}</strong>
              {c.note || c.photos?.length ? (
                <small>
                  {[
                    c.note ? 'Note saved' : '',
                    c.photos?.length ? c.photos.length + (c.photos.length === 1 ? ' photo' : ' photos') : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              ) : null}
            </span>
            <ChevronRight size={16} className="dim" />
          </button>
        </li>
      ))}
    </ol>
  );
}

function TurnoverReview({
  room,
  busy,
  error,
  mutate,
  keepReviewing,
  onSubmit,
}: Pick<Actions, 'busy' | 'error' | 'mutate'> & {
  room: Room;
  keepReviewing: () => void;
  onSubmit: () => void;
}) {
  const completed = room.checks.filter((c) => c.done).length;
  return (
    <Panel
      title="Review and submit"
      onClose={() => {
        if (!busy) keepReviewing();
      }}
    >
      <p className="kicker">Housekeeping · Room {room.number}</p>
      <h1 className="ticket-title">{room.turnoverName}</h1>
      <p className="subtitle">
        {completed} of {room.checks.length} checks complete. Front desk will receive these notes and photos.
      </p>
      <ol className="preview-checks">
        {room.checks.map((item) => (
          <li key={item.id}>
            <strong>{item.label}</strong>
            {item.note && <p className="muted">{item.note}</p>}
            {Boolean(item.photos?.length) && (
              <div className="evidence-grid">
                {item.photos?.map((p, i) => (
                  <a key={p.ref + i} href={photoUrl(p.ref)} target="_blank" rel="noreferrer">
                    <img src={photoUrl(p.ref)} alt={item.label + ' evidence'} />
                  </a>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}
      <div className="button-row action-bottom">
        <button
          className="primary"
          disabled={busy || completed !== room.checks.length}
          onClick={async () => {
            if (await mutate('/rooms/' + room.number + '/submit', {}, 'Turnover submitted to front desk'))
              onSubmit();
          }}
        >
          <Send size={15} />
          Confirm submission
        </button>
        <button className="soft-btn" disabled={busy} onClick={keepReviewing}>
          Keep reviewing
        </button>
      </div>
    </Panel>
  );
}

export function Turnover({
  room,
  board,
  role,
  busy,
  error,
  mutate,
  openCheck,
  openTicket,
  newTicket,
  onDirty,
}: Actions & {
  room: Room;
  board: Board;
  openCheck: (id: string) => void;
  openTicket: (id: string) => void;
  newTicket: () => void;
}) {
  const [returning, setReturning] = useState(false),
    [note, setNote] = useState(''),
    [review, setReview] = useState(false);
  useDraftGuard(Boolean(note.trim()), onDirty);
  const completed = room.checks.filter((c) => c.done).length,
    allDone = completed === room.checks.length;
  const scopedTickets = board.tickets.filter(
    (t) => t.room === room.number && (role === 'desk' || t.team === role || t.reportedBy === role),
  );
  const roomPath = '/rooms/' + room.number;
  return (
    <>
      <p className="kicker">
        {room.category} · Floor {room.number[0]}
      </p>
      <div className="drawer-title">
        <h1>Room {room.number}</h1>
        <Status value={room.status} />
      </div>
      <p className="subtitle">
        Arrival {timeLabel(room.arrival)} · {members.housekeeping.name}
      </p>
      {room.reworkNote && (
        <div className="notice">
          <strong>Returned by front desk</strong>
          <p>{room.reworkNote}</p>
        </div>
      )}
      <section className="detail-section">
        <div className="detail-head">
          <h2>
            <ListChecks size={18} />
            {room.turnoverName}
          </h2>
          <span className="count">
            {completed}/{room.checks.length}
          </span>
        </div>
        <ChecklistRows checks={room.checks} select={openCheck} />
        <a className="text-btn" href={deskPath + roomPath + '/report'} download>
          <Download size={15} />
          Download checklist PDF
        </a>
        {role === 'housekeeping' && !room.turnoverSubmitted && !review && (
          <div className="action-bottom">
            <button className="primary" disabled={!allDone || busy} onClick={() => setReview(true)}>
              <ClipboardList size={15} />
              Review &amp; submit
            </button>
          </div>
        )}
        {role === 'housekeeping' && !room.turnoverSubmitted && review && (
          <TurnoverReview
            room={room}
            busy={busy}
            error={error}
            mutate={mutate}
            keepReviewing={() => setReview(false)}
            onSubmit={() => setReview(false)}
          />
        )}
        {room.turnoverSubmitted && (
          <p className="read-only">
            <CheckCheck size={15} />
            Submitted to front desk
          </p>
        )}
      </section>
      <section className="detail-section">
        <div className="detail-head">
          <h2>
            <Wrench size={17} />
            Work tickets
          </h2>
          <button className="text-btn" onClick={newTicket}>
            <Plus size={14} />
            Report issue
          </button>
        </div>
        {scopedTickets.length ? (
          scopedTickets.map((t) => (
            <button key={t.id} className="mini-ticket" onClick={() => openTicket(t.id)}>
              <span className="row-copy">
                <small>
                  {t.id} · {members[t.team].team}
                </small>
                <strong>{t.title}</strong>
              </span>
              <StageBadge value={t.stage} />
              <ChevronRight size={15} />
            </button>
          ))
        ) : (
          <p className="muted">No work tickets in this view.</p>
        )}
      </section>
      {role === 'desk' && (
        <section className="detail-section">
          <h2>
            <KeyRound size={17} />
            Front desk review
          </h2>
          <p className="subtitle">
            {
              {
                ready: 'Released for check-in.',
                hold: 'Close the open tickets before releasing this room.',
                progress: 'Waiting for housekeeping to submit the turnover.',
                review: 'Turnover submitted. All work tickets are closed.',
              }[room.status]
            }
          </p>
          <div className="button-row">
            {room.status === 'review' && (
              <button
                className="primary"
                disabled={busy}
                onClick={() => void mutate(roomPath + '/release', {}, 'Room ' + room.number + ' released')}
              >
                <CheckCheck size={16} />
                Release room
              </button>
            )}
            {room.turnoverSubmitted && !returning && (
              <button className="soft-btn" onClick={() => setReturning(true)}>
                Reopen turnover
              </button>
            )}
          </div>
          {returning && room.turnoverSubmitted && (
            <div className="review-box">
              <label className="field">
                Rework instructions
                <textarea value={note} maxLength={1200} onChange={(e) => setNote(e.target.value)} />
              </label>
              <div className="button-row">
                <button
                  className="primary"
                  disabled={busy || !note.trim()}
                  onClick={async () => {
                    if (await mutate(roomPath + '/reopen', { note }, 'Returned to housekeeping')) {
                      setNote('');
                      setReturning(false);
                    }
                  }}
                >
                  Return to housekeeping
                </button>
                <button
                  className="soft-btn"
                  onClick={() => {
                    setNote('');
                    setReturning(false);
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}

export function CheckItem({
  room,
  check,
  role,
  busy,
  error,
  mutate,
  onDirty,
  navigate,
}: Actions & {
  room: Room;
  check: TurnoverCheck;
  navigate: (id?: string) => void;
}) {
  const [draft, setDraft] = useState<{ original: string; value: string } | null>(null),
    [photo, setPhoto] = useState(''),
    [editing, setEditing] = useState(false),
    [review, setReview] = useState(false);
  const savedNote = check.note || '';
  const note = draft?.value ?? savedNote;
  const dirty = note !== savedNote || Boolean(photo) || editing;
  useDraftGuard(dirty, onDirty);
  const index = room.checks.findIndex((c) => c.id === check.id);
  const editable = role === 'housekeeping' && !room.turnoverSubmitted;
  async function save(done: boolean) {
    const updated = await mutate(
      '/rooms/' + room.number + '/checks/' + check.id,
      { done, note, photo: photo || null },
      'Checklist item saved',
    );
    if (updated) {
      setDraft(null);
      setPhoto('');
      onDirty(false);
      if (
        done &&
        !check.done &&
        updated.rooms.find((r) => r.number === room.number)?.checks.every((c) => c.done)
      ) {
        setReview(true);
      }
    }
    return Boolean(updated);
  }
  async function goToItem(id?: string) {
    if (busy || editing) return;
    if (editable && dirty && !(await save(check.done))) return;
    navigate(id);
  }
  return (
    <>
      <button className="text-btn room-back" disabled={busy || editing} onClick={() => void goToItem()}>
        <ArrowLeft size={15} />
        Room {room.number} · Item list
      </button>
      <p className="kicker">
        Item {index + 1} of {room.checks.length} · {room.turnoverName}
      </p>
      <h1 className="ticket-title">{check.label}</h1>
      <span className={'badge ' + (check.done ? 'ready' : 'neutral')}>
        {check.done ? 'Complete' : 'Outstanding'}
      </span>
      <section className="detail-section">
        <h2>
          <Camera size={17} />
          Evidence and notes
        </h2>
        {Boolean(check.photos?.length) && (
          <div className="evidence-grid">
            {check.photos?.map((p, i) => (
              <a key={p.ref + i} href={photoUrl(p.ref)} target="_blank" rel="noreferrer">
                <img src={photoUrl(p.ref)} alt={'Room ' + room.number + ' checklist evidence'} />
              </a>
            ))}
          </div>
        )}
        {editable ? (
          <>
            <label className="field">
              Item note <small>Optional</small>
              <textarea
                maxLength={1200}
                value={note}
                onChange={(e) => {
                  const value = e.target.value;
                  setDraft(value === savedNote ? null : { original: draft?.original ?? savedNote, value });
                }}
              />
            </label>
            {draft && draft.original !== savedNote && note !== savedNote && (
              <div className="notice">
                <strong>Latest saved note</strong>
                <p>{savedNote || 'The saved note was cleared.'}</p>
              </div>
            )}
            <div className="field">
              Item photo <small>Optional</small>
            </div>
            <PhotoPicker
              kind="after"
              value={photo}
              onChange={setPhoto}
              onEditing={setEditing}
              sample={false}
            />
            <div className="button-row action-bottom">
              <button className="primary" disabled={busy || editing} onClick={() => void save(!check.done)}>
                {check.done ? 'Mark incomplete' : 'Mark complete'}
              </button>
              {dirty && (
                <button className="soft-btn" disabled={busy || editing} onClick={() => void save(check.done)}>
                  Save notes &amp; photo
                </button>
              )}
            </div>
          </>
        ) : (
          <p className="muted">{check.note || 'No note recorded.'}</p>
        )}
      </section>
      <div className="item-pager">
        <button
          className="soft-btn"
          disabled={index === 0 || busy || editing}
          onClick={() => void goToItem(room.checks[index - 1].id)}
        >
          <ChevronLeft size={15} />
          Previous
        </button>
        <button
          className="soft-btn"
          disabled={index === room.checks.length - 1 || busy || editing}
          onClick={() => void goToItem(room.checks[index + 1].id)}
        >
          Next
          <ChevronRight size={15} />
        </button>
      </div>
      {review && !room.turnoverSubmitted && (
        <TurnoverReview
          room={room}
          busy={busy}
          error={error}
          mutate={mutate}
          keepReviewing={() => setReview(false)}
          onSubmit={() => {
            setReview(false);
            navigate();
          }}
        />
      )}
    </>
  );
}
