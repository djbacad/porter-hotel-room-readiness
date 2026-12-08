import { useState } from 'react';
import { ChevronLeft, ChevronRight, ClipboardList, ListChecks, Pencil, Plus, Send } from 'lucide-react';
import { Panel } from './ui';
import { useDraftGuard, type DraftListener } from './DraftGuard';
import type { Board, Mutate, TurnoverCheck, TurnoverTemplate } from './model';
import { ChecklistRows } from './Turnover';
import { PhotoPicker } from './PhotoPicker';

type Editor = { kind: 'edit' | 'assign'; template: TurnoverTemplate };
const blank: TurnoverTemplate = { id: '', name: '', items: [] };

function FieldPreview({ name, items }: { name: string; items: string[] }) {
  const [checks, setChecks] = useState<TurnoverCheck[]>(() =>
    items.map((label, index) => ({ id: String(index), label, done: false })),
  );
  const [index, setIndex] = useState(0);
  const [editingPhoto, setEditingPhoto] = useState(false);
  const check = checks[index];
  const update = (values: Partial<TurnoverCheck>) =>
    setChecks((current) => current.map((item, i) => (i === index ? { ...item, ...values } : item)));
  return (
    <>
      <p className="kicker spaced">Housekeeping · Field preview</p>
      <h1 className="ticket-title">{name || 'Untitled checklist'}</h1>
      <p className="subtitle">
        Sample room · {checks.filter((c) => c.done).length} of {checks.length} checks complete. Changes stay
        in this preview.
      </p>
      {check ? (
        <div className="template-preview-layout">
          <ChecklistRows
            checks={checks}
            current={check.id}
            disabled={editingPhoto}
            select={(id) => setIndex(Number(id))}
          />
          <section className="card section-pad">
            <p className="kicker">
              Item {index + 1} of {checks.length}
            </p>
            <h2>{check.label}</h2>
            <label className="field">
              Item note <small>Optional</small>
              <textarea
                maxLength={1200}
                value={check.note || ''}
                onChange={(e) => update({ note: e.target.value })}
              />
            </label>
            <div className="field">
              Item photo <small>Optional</small>
            </div>
            <PhotoPicker
              key={check.id}
              kind="after"
              value={check.photos?.[0]?.ref || ''}
              sample={false}
              onEditing={setEditingPhoto}
              onChange={(ref) =>
                update({ photos: ref ? [{ ref, kind: 'after', caption: check.label }] : [] })
              }
            />
            <button
              className="primary action-bottom"
              disabled={editingPhoto}
              onClick={() => update({ done: !check.done })}
            >
              {check.done ? 'Mark incomplete' : 'Mark complete'}
            </button>
            <div className="item-pager">
              <button
                className="soft-btn"
                disabled={editingPhoto || index === 0}
                onClick={() => setIndex(index - 1)}
              >
                <ChevronLeft size={15} />
                Previous
              </button>
              <button
                className="soft-btn"
                disabled={editingPhoto || index === checks.length - 1}
                onClick={() => setIndex(index + 1)}
              >
                Next
                <ChevronRight size={15} />
              </button>
            </div>
          </section>
        </div>
      ) : (
        <p className="muted">Add checklist items to preview this template.</p>
      )}
    </>
  );
}

export function Templates({
  board,
  mutate,
  busy,
  onDirty,
  canLeave,
  error,
}: {
  board: Board;
  mutate: Mutate;
  busy: boolean;
  onDirty: DraftListener;
  canLeave: () => boolean;
  error: string;
}) {
  const [dialog, setDialog] = useState<Editor | null>(null);
  const [name, setName] = useState(''),
    [lines, setLines] = useState(''),
    [room, setRoom] = useState('');
  const [preview, setPreview] = useState(false);
  const items = lines
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  const dirty =
    dialog?.kind === 'edit' && (name !== dialog.template.name || lines !== dialog.template.items.join('\n'));
  useDraftGuard(Boolean(dirty), onDirty);
  function eligible(t: TurnoverTemplate) {
    return board.rooms.filter(
      (r) =>
        !r.turnoverSubmitted &&
        !r.reworkNote &&
        !r.checks.some((c) => c.done || c.note || c.photos?.length) &&
        !(
          r.turnoverName === t.name &&
          JSON.stringify(r.checks.map((c) => c.label)) === JSON.stringify(t.items)
        ),
    );
  }
  function show(kind: Editor['kind'], t: TurnoverTemplate) {
    setDialog({ kind, template: t });
    setName(t.name);
    setLines(t.items.join('\n'));
    setPreview(false);
    setRoom(eligible(t)[0]?.number || '');
  }
  async function save() {
    if (!dialog) return;
    const id = dialog.template.id;
    const result =
      dialog.kind === 'assign'
        ? await mutate('/templates/' + id + '/assign', { room }, 'Checklist assigned to housekeeping')
        : await mutate(
            '/templates' + (id ? '/' + id : ''),
            { name: name.trim(), items },
            'Template saved',
            id ? 'PUT' : 'POST',
          );
    if (result) {
      onDirty(false);
      setDialog(null);
    }
  }
  const valid = name.trim() && items.length > 0 && items.length <= 30 && items.every((i) => i.length <= 160);
  return (
    <section className="subpage">
      <div className="page-title">
        <div>
          <p className="kicker">Front desk</p>
          <h1>Templates</h1>
          <p className="subtitle">Reusable checklists for room turnovers.</p>
        </div>
        <button className="primary" onClick={() => show('edit', blank)}>
          <Plus size={16} />
          New template
        </button>
      </div>
      <div className="card">
        {board.templates.map((t) => (
          <div className="template-row" key={t.id}>
            <span className="row-icon">
              <ListChecks size={19} />
            </span>
            <span className="row-copy">
              <strong>{t.name}</strong>
              <small>{t.items.length} checklist items · Housekeeping</small>
            </span>
            <div className="button-row">
              <button className="soft-btn" onClick={() => show('edit', t)}>
                <Pencil size={14} />
                Edit
              </button>
              <button className="soft-btn" onClick={() => show('assign', t)}>
                <Send size={14} />
                Assign
              </button>
            </div>
          </div>
        ))}
      </div>
      {dialog && (
        <Panel
          wide={dialog.kind === 'edit' && preview}
          title={
            dialog.kind === 'assign'
              ? 'Assign checklist'
              : dialog.template.id
                ? 'Edit template'
                : 'New template'
          }
          onClose={() => {
            if (!busy && canLeave()) setDialog(null);
          }}
        >
          {error && (
            <p role="alert" className="error-banner">
              {error}
            </p>
          )}
          {dialog.kind === 'assign' ? (
            <>
              <p className="kicker">Housekeeping</p>
              <h1 className="ticket-title">{dialog.template.name}</h1>
              <p className="subtitle">Assign a copy to a room whose turnover has not started.</p>
              <label className="field">
                Room
                <select aria-label="Room" value={room} onChange={(e) => setRoom(e.target.value)}>
                  {eligible(dialog.template).map((r) => (
                    <option key={r.number} value={r.number}>
                      Room {r.number} · {r.category}
                    </option>
                  ))}
                </select>
              </label>
              {!eligible(dialog.template).length && (
                <p className="muted">No unstarted rooms are eligible for this template.</p>
              )}
              <button
                className="primary action-bottom"
                disabled={busy || !eligible(dialog.template).some((r) => r.number === room)}
                onClick={() => void save()}
              >
                <Send size={15} />
                Assign to housekeeping
              </button>
            </>
          ) : (
            <>
              <div className="tabs">
                <button className={preview ? '' : 'active'} onClick={() => setPreview(false)}>
                  Edit checklist
                </button>
                <button className={preview ? 'active' : ''} onClick={() => setPreview(true)}>
                  Field preview
                </button>
              </div>
              {preview ? (
                <FieldPreview name={name} items={items} />
              ) : (
                <>
                  <label className="field">
                    Template name
                    <input maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
                  </label>
                  <label className="field">
                    Checklist items
                    <textarea rows={7} value={lines} onChange={(e) => setLines(e.target.value)} />
                  </label>
                  <p className="muted">
                    One item per line, in the order housekeeping should complete them. Up to 30 items of 160
                    characters.
                  </p>
                </>
              )}
              <button className="primary action-bottom" disabled={!valid || busy} onClick={() => void save()}>
                <ClipboardList size={16} />
                Save template
              </button>
            </>
          )}
        </Panel>
      )}
    </section>
  );
}
