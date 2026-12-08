import { useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronRight,
  ClipboardCheck,
  Download,
  Flag,
  KeyRound,
  Plus,
  Send,
  Wrench,
} from 'lucide-react';
import {
  members,
  photoUrl,
  relative,
  reportUrl,
  type Board,
  type Mutate,
  type Role,
  type Team,
  type Ticket,
} from './model';
import { useDraftGuard, type DraftListener } from './DraftGuard';
import { PhotoPicker } from './PhotoPicker';
import { StageBadge } from './ui';
type Actions = {
  role: Role;
  switchRole: (r: Role) => void;
  busy: boolean;
  mutate: Mutate;
  onDirty: DraftListener;
};
export function TicketDetails({
  ticket,
  role,
  switchRole,
  busy,
  mutate,
  openRoom,
  onDirty,
}: Actions & { ticket: Ticket; openRoom?: () => void }) {
  const [note, setNote] = useState(''),
    [photo, setPhoto] = useState(''),
    [editing, setEditing] = useState(false);
  const [rework, setRework] = useState(false),
    [confirmSubmit, setConfirmSubmit] = useState(false);
  useDraftGuard(Boolean(note.trim() || photo || editing), onDirty);
  const expected: Role = ticket.stage === 'open' || ticket.stage === 'in_progress' ? ticket.team : 'desk';
  async function act(action: string) {
    const result = await mutate(
      '/tickets/' + ticket.id,
      { action, note, ...(action === 'submit' ? { photo } : {}) },
      {
        start: 'Work started',
        submit: 'Verification sent to front desk',
        approve: 'Ticket approved',
        reopen: 'Ticket reopened',
      }[action],
    );
    if (result) {
      setNote('');
      setPhoto('');
      setRework(false);
      setConfirmSubmit(false);
      setEditing(false);
      onDirty(false);
    }
  }
  return (
    <>
      {openRoom ? (
        <button className="text-btn room-back" onClick={openRoom}>
          <ArrowLeft size={15} />
          Room {ticket.room}
        </button>
      ) : (
        <p className="kicker">Room {ticket.room}</p>
      )}
      <div className="drawer-kicker">
        {ticket.id}
        {ticket.priority === 'high' && (
          <span className="priority-label">
            <Flag size={12} />
            High priority
          </span>
        )}
      </div>
      <h1 className="ticket-title">{ticket.title}</h1>
      <div className="inline-meta">
        <StageBadge value={ticket.stage} />
        <span>·</span>
        {members[ticket.team].team}
      </div>
      <p className="issue-note">{ticket.note || 'No additional notes.'}</p>
      <p className="read-only">
        Assigned to {members[ticket.team].name} · Reported by {members[ticket.reportedBy].name}
      </p>
      {ticket.photos.length > 0 && (
        <section className="detail-section">
          <div className="detail-head">
            <h2>
              <Camera size={18} />
              Photo evidence
            </h2>
          </div>
          <div className="evidence-grid">
            {ticket.photos.map((p, i) => (
              <figure key={p.ref + i}>
                <a href={photoUrl(p.ref)} target="_blank" rel="noreferrer">
                  <img src={photoUrl(p.ref)} alt={p.caption} />
                </a>
                <figcaption>
                  {p.kind === 'before' ? 'Before' : 'Verification'} <span>·</span> {p.caption}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
      <section className="detail-section">
        <div className="detail-head">
          <h2>
            <ClipboardCheck size={18} />
            {ticket.stage === 'closed' ? 'Completed work' : 'Next action'}
          </h2>
        </div>
        {ticket.stage === 'closed' && (
          <p className="muted">The repair has been approved. Open the room to check its release status.</p>
        )}
        {role !== expected ? (
          <div>
            <p className="muted">
              {expected === 'desk'
                ? ticket.stage === 'closed'
                  ? 'Front desk approved this ticket.'
                  : 'Submitted to front desk for review.'
                : 'Assigned to ' + members[expected].team + '.'}
            </p>
            {role === 'desk' && (
              <button className="text-btn" onClick={() => switchRole(expected)}>
                Open {members[expected].team.toLowerCase()} workspace <ChevronRight size={14} />
              </button>
            )}
          </div>
        ) : (
          <>
            {ticket.stage === 'open' && (
              <button className="primary" disabled={busy} onClick={() => void act('start')}>
                <Wrench size={16} />
                Start work
              </button>
            )}
            {ticket.stage === 'in_progress' && (
              <>
                <label className="field">
                  Work note <small>Optional</small>
                  <textarea
                    maxLength={1200}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="What did you fix?"
                  />
                </label>
                <div className="field">Verification photo</div>
                <PhotoPicker
                  value={photo}
                  onChange={setPhoto}
                  kind="after"
                  sample={ticket.title.toLowerCase().includes('curtain')}
                  onEditing={setEditing}
                />
                <button
                  className="primary action-bottom"
                  disabled={!photo || editing || busy}
                  onClick={() => setConfirmSubmit(true)}
                >
                  <Send size={15} />
                  Review &amp; submit
                </button>
                {confirmSubmit && (
                  <div className="review-box">
                    <strong>Submit this repair to front desk?</strong>
                    <p>Your verification photo and work note will be available for review.</p>
                    <div className="button-row">
                      <button
                        className="primary"
                        disabled={!photo || editing || busy}
                        onClick={() => void act('submit')}
                      >
                        Confirm submission
                      </button>
                      <button className="soft-btn" onClick={() => setConfirmSubmit(false)}>
                        Keep editing
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
            {ticket.stage === 'review' && !rework && (
              <button className="primary" disabled={busy} onClick={() => void act('approve')}>
                <Check size={16} />
                Approve repair
              </button>
            )}
            {(ticket.stage === 'closed' || ticket.stage === 'review') && !rework && (
              <button className="text-btn rework" onClick={() => setRework(true)}>
                Request rework
              </button>
            )}
            {rework && (
              <>
                <label className="field">
                  Rework instructions
                  <textarea maxLength={1200} value={note} onChange={(e) => setNote(e.target.value)} />
                </label>
                <div className="button-row">
                  <button
                    className="primary"
                    disabled={!note.trim() || busy}
                    onClick={() => void act('reopen')}
                  >
                    Reopen ticket
                  </button>
                  <button className="soft-btn" onClick={() => setRework(false)}>
                    Cancel
                  </button>
                </div>
              </>
            )}
          </>
        )}
        {ticket.stage === 'closed' && role === 'desk' && openRoom && (
          <div className="action-bottom">
            <button className="soft-btn" onClick={openRoom}>
              <KeyRound size={15} />
              View room release
            </button>
          </div>
        )}
      </section>
      {ticket.updates.length > 0 && (
        <section className="detail-section">
          <h2>Work history</h2>
          <ul className="history">
            {ticket.updates.map((u, i) => (
              <li key={i}>
                <strong>{u.actor}</strong> ·{' '}
                {
                  (
                    {
                      start: 'Started work',
                      submit: 'Submitted evidence',
                      approve: 'Approved repair',
                      reopen: 'Requested rework',
                    } as Record<string, string>
                  )[u.action]
                }
                <small>{relative(u.at)}</small>
                {u.note && <p>{u.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <a className="soft-btn download" href={reportUrl(ticket.id)} download>
        <Download size={15} />
        Download ticket PDF
      </a>
    </>
  );
}
export function NewTicket({
  board,
  number,
  role,
  onDirty,
  busy,
  mutate,
  onCreated,
}: Actions & {
  board: Board;
  number?: string;
  onCreated: (id: string) => void;
}) {
  const [room, setRoom] = useState(number || board.rooms[0].number),
    [title, setTitle] = useState('');
  const [team, setTeam] = useState<Team>('maintenance'),
    [priority, setPriority] = useState('normal');
  const [note, setNote] = useState(''),
    [photo, setPhoto] = useState(''),
    [editing, setEditing] = useState(false);
  useDraftGuard(
    Boolean(
      title ||
        note ||
        photo ||
        editing ||
        room !== (number || board.rooms[0].number) ||
        team !== 'maintenance' ||
        priority !== 'normal',
    ),
    onDirty,
  );
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const result = await mutate(
          '/tickets',
          { room, title: title.trim(), team, priority, note, photo: photo || null },
          'Work ticket created',
        );
        if (result) {
          onDirty(false);
          onCreated(result.tickets[0].id);
        }
      }}
    >
      <div className="drawer-kicker">
        <Wrench size={16} />
        Service desk
      </div>
      <h1 className="ticket-title">New work ticket</h1>
      <p className="muted">Report an issue and assign the team responsible for getting the room ready.</p>
      <p className="read-only">
        Reporting as {members[role].name} · {members[role].team}
      </p>
      <label className="field">
        Room
        <select aria-label="Room" value={room} onChange={(e) => setRoom(e.target.value)}>
          {board.rooms.map((r) => (
            <option key={r.number} value={r.number}>
              Room {r.number} · {r.category}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Issue title
        <input
          required
          maxLength={100}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Replace torn curtain"
        />
      </label>
      <div className="form-grid">
        <label className="field">
          Assign to
          <select value={team} onChange={(e) => setTeam(e.target.value as Team)}>
            <option value="maintenance">Maintenance</option>
            <option value="housekeeping">Housekeeping</option>
          </select>
        </label>
        <label className="field">
          Priority
          <select value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="normal">Normal</option>
            <option value="high">High</option>
          </select>
        </label>
      </div>
      <label className="field">
        Issue details <small>Optional</small>
        <textarea
          maxLength={1200}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="What should the team know?"
        />
      </label>
      <div className="field">
        Issue photo <small>Optional</small>
      </div>
      <PhotoPicker
        value={photo}
        onChange={setPhoto}
        kind="before"
        sample={title.toLowerCase().includes('curtain')}
        onEditing={setEditing}
      />
      <button className="primary action-bottom" disabled={busy || editing || !title.trim()} type="submit">
        <Plus size={16} />
        Create ticket
      </button>
    </form>
  );
}
