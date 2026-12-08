import { useEffect, useRef, type ReactNode } from 'react';
import {
  Check,
  CheckCheck,
  CircleAlert,
  ClipboardCheck,
  Clock3,
  Search,
  Sparkles,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import { relative, stageLabels, statusLabels, type Entry, type RoomStatus, type Stage } from './model';

export function Status({ value }: { value: RoomStatus }) {
  return (
    <span className={'badge ' + value}>
      <i />
      {statusLabels[value]}
    </span>
  );
}
export function StageBadge({ value }: { value: Stage }) {
  const color = { open: 'hold', in_progress: 'progress', review: 'review', closed: 'ready' }[value];
  return (
    <span className={'badge ' + color}>
      <i />
      {stageLabels[value]}
    </span>
  );
}
export function Feed({ entries, onRoom }: { entries: Entry[]; onRoom: (n: string) => void }) {
  const icons = {
    ready: Check,
    issue: CircleAlert,
    work: Wrench,
    cleaning: Sparkles,
    review: ClipboardCheck,
  };
  return (
    <ol className="feed">
      {entries.map((e) => {
        const Icon = icons[e.kind as keyof typeof icons] || CheckCheck;
        return (
          <li key={e.id}>
            <span className={'feed-icon ' + e.kind}>
              <Icon size={15} />
            </span>
            <div>
              <button className="feed-room" onClick={() => onRoom(e.room)}>
                Room {e.room}
              </button>
              <p>{e.message}</p>
              <small>
                {e.actor} <span>·</span> {relative(e.at)}
              </small>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
export function SearchField({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      className="search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        input.current?.blur();
      }}
    >
      <Search size={18} aria-hidden="true" />
      <input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        autoComplete="off"
        enterKeyHint="search"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button
          className="search-clear"
          type="button"
          aria-label="Clear search"
          onClick={() => {
            onChange('');
            input.current?.focus();
          }}
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </form>
  );
}

export function Empty({ children, icon: Icon = Clock3 }: { children: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="empty">
      <Icon size={21} aria-hidden="true" />
      <p>{children}</p>
    </div>
  );
}
export function Panel({
  title,
  children,
  onClose,
  wide,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    const focus = document.activeElement as HTMLElement | null;
    el?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      el?.close();
      document.body.style.overflow = previous;
      focus?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={'panel-dialog' + (wide ? ' wide' : '')}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const box = e.currentTarget.getBoundingClientRect();
          if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
            onClose();
        }
      }}
    >
      <header className="drawer-top">
        <span>{title}</span>
        <button aria-label="Close panel" className="icon-btn" onClick={onClose}>
          <X size={20} />
        </button>
      </header>
      <div className="drawer-content">{children}</div>
    </dialog>
  );
}
