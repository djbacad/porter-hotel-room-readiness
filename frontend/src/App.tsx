import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BedDouble,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  ConciergeBell,
  DoorOpen,
  Hotel,
  Layers,
  LayoutGrid,
  ListChecks,
  LoaderCircle,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Settings2,
  Wrench,
  X,
} from 'lucide-react';
import { Assigned } from './Assigned';
import { BoardPage, TicketsPage } from './Board';
import { NewTicket, TicketDetails } from './Details';
import { Turnover, CheckItem } from './Turnover';
import { Templates } from './Templates';
import { HandoverPage, SettingsPage } from './ShiftTools';
import { Panel } from './ui';
import {
  deskPath,
  members,
  request,
  RequestError,
  saveChange,
  type Board,
  type Mutate,
  type Role,
  type Services,
} from './model';
import {
  home,
  pageNames,
  readWorkspace,
  workspaceUrl,
  type Detail,
  type Page,
  type Workspace,
} from './workspace';

const icons = {
  tracker: LayoutGrid,
  tickets: Wrench,
  templates: ListChecks,
  handover: BookOpen,
  assigned: ClipboardCheck,
  settings: Settings2,
};
const deskPages: Page[] = ['tracker', 'tickets', 'templates', 'handover'];
type Brief = { text: string; provider: string; revision: string };

export default function App() {
  const [route, setRoute] = useState<Workspace>(readWorkspace);
  const { role, page, detail } = route;
  const [board, setBoard] = useState<Board | null>(null),
    [services, setServices] = useState<Services | null>(null);
  const [mobile, setMobile] = useState(false),
    [collapsed, setCollapsed] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [loadError, setLoadError] = useState('');
  const [toast, setToast] = useState(''),
    [brief, setBrief] = useState<Brief | null>(null);
  const epoch = useRef(0),
    locked = useRef(false),
    hasServices = useRef(false),
    dirty = useRef(false);
  const active = useRef(route),
    historyIndex = useRef<number>(history.state?.porterIndex || 0);
  const scroll = useRef<HTMLDivElement>(null);
  const queueScroll = useRef(0);
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeMenuButton = useRef<HTMLButtonElement>(null);
  const workspace = useRef<HTMLDivElement>(null);
  const onDirty = useCallback((changed: boolean) => {
    dirty.current = changed;
  }, []);
  const canLeave = useCallback(() => {
    if (locked.current) return false;
    if (dirty.current && !window.confirm('Discard your unsaved changes?')) return false;
    dirty.current = false;
    return true;
  }, []);
  const applyRoute = useCallback((next: Workspace) => {
    const previous = active.current;
    if (previous.role !== next.role || previous.page !== next.page) queueScroll.current = 0;
    else if (previous.role !== 'desk' && !previous.detail && next.detail)
      queueScroll.current = scroll.current?.scrollTop || 0;
    active.current = next;
    sessionStorage.setItem('porter-role', next.role);
    setRoute(next);
    setMobile(false);
    setError('');
  }, []);
  function navigate(next: Workspace, replace = false) {
    const url = workspaceUrl(next);
    if (url === workspaceUrl(active.current)) {
      setMobile(false);
      return;
    }
    if (!canLeave()) return;
    if (!replace) historyIndex.current += 1;
    history[replace ? 'replaceState' : 'pushState'](
      { ...history.state, porterIndex: historyIndex.current },
      '',
      url,
    );
    applyRoute(next);
  }
  useEffect(() => {
    history.replaceState(
      { ...history.state, porterIndex: historyIndex.current },
      '',
      workspaceUrl(active.current),
    );
    sessionStorage.setItem('porter-role', active.current.role);
    let restoring = false;
    const syncLocation = () => {
      const next = readWorkspace();
      if (workspaceUrl(next) === workspaceUrl(active.current)) {
        restoring = false;
        return;
      }
      if (restoring) return;
      const nextIndex: number | undefined = history.state?.porterIndex;
      if (!canLeave()) {
        if (typeof nextIndex === 'number' && nextIndex !== historyIndex.current) {
          restoring = true;
          history.go(historyIndex.current - nextIndex);
        } else {
          history.replaceState({ porterIndex: historyIndex.current }, '', workspaceUrl(active.current));
        }
        return;
      }
      historyIndex.current = nextIndex ?? historyIndex.current + 1;
      history.replaceState({ porterIndex: historyIndex.current }, '', workspaceUrl(next));
      applyRoute(next);
    };
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('popstate', syncLocation);
    window.addEventListener('hashchange', syncLocation);
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      window.removeEventListener('popstate', syncLocation);
      window.removeEventListener('hashchange', syncLocation);
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [applyRoute, canLeave]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobile(false);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);
  const fieldDetail = role === 'desk' ? undefined : detail;
  useEffect(() => {
    const content = workspace.current;
    if (!mobile || !content) return;
    content.inert = true;
    closeMenuButton.current?.focus({ preventScroll: true });
    const compact = window.matchMedia(
      '(max-width: 840px), (pointer: coarse) and (max-width: 1000px) and (max-height: 540px)',
    );
    const onResize = () => {
      if (!compact.matches) setMobile(false);
    };
    compact.addEventListener('change', onResize);
    return () => {
      compact.removeEventListener('change', onResize);
      content.inert = false;
      menuButton.current?.focus({ preventScroll: true });
    };
  }, [mobile]);
  useLayoutEffect(() => {
    document.title = pageNames[page] + ' · ' + members[role].team + ' · Porter';
    scroll.current?.scrollTo(0, role !== 'desk' && !fieldDetail ? queueScroll.current : 0);
  }, [fieldDetail, page, role]);

  const refresh = useCallback(async (includeDraft = false) => {
    const serial = ++epoch.current;
    try {
      const current = await request<Board>(deskPath);
      if (serial === epoch.current && (includeDraft || !dirty.current)) {
        setBoard(current);
        setLoadError('');
      }
    } catch (e) {
      if (serial === epoch.current) setLoadError((e as Error).message);
    }
  }, []);
  const connect = useCallback(async () => {
    try {
      setServices(await request<Services>('/api/services'));
      hasServices.current = true;
    } catch (e) {
      setLoadError((e as Error).message);
      return;
    }
    await refresh();
  }, [refresh]);
  useEffect(() => {
    void connect();
    const sync = () => {
      if (!document.hidden && !locked.current && !dirty.current)
        void (hasServices.current ? refresh() : connect());
    };
    const timer = window.setInterval(sync, 7000);
    window.addEventListener('focus', sync);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', sync);
    };
  }, [refresh, connect]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const mutate: Mutate = async (path, data = {}, message = '', method = 'POST') => {
    if (!board || locked.current) return null;
    locked.current = true;
    ++epoch.current;
    setBusy(true);
    setError('');
    try {
      const updated = await saveChange(board, role, path, data, method);
      ++epoch.current;
      setBoard(updated);
      setLoadError('');
      setToast(message);
      return updated;
    } catch (e) {
      if (e instanceof RequestError && e.status === 409) await refresh(true);
      setError((e as Error).message);
      return null;
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };
  const person = members[role],
    field = role !== 'desk';
  const open = (d: Detail, replace = false) =>
    navigate(
      { role, page: ['templates', 'settings'].includes(page) ? home(role).page : page, detail: d },
      replace,
    );
  const close = () => navigate({ role, page });
  const switchRole = (r: Role) => navigate(home(r));
  const openRoom = (id: string) => open({ kind: 'room', id }),
    openTicket = (id: string) => open({ kind: 'ticket', id });
  const actions = { role, switchRole, mutate, busy, onDirty };
  const reportIssue = (
    <button className="primary" onClick={() => open({ kind: 'new' })}>
      <Plus size={18} />
      Report issue
    </button>
  );
  const room =
    detail?.kind === 'room' && role !== 'maintenance'
      ? board?.rooms.find((r) => r.number === detail.id)
      : undefined;
  const checkId = detail?.kind === 'room' ? detail.check : undefined;
  const check = room?.checks.find((c) => c.id === checkId);
  const ticket =
    detail?.kind === 'ticket'
      ? board?.tickets.find(
          (t) => t.id === detail.id && (role === 'desk' || t.team === role || t.reportedBy === role),
        )
      : undefined;
  const detailTitle =
    detail?.kind === 'new'
      ? 'Report an issue'
      : detail?.kind === 'ticket'
        ? 'Work ticket'
        : checkId
          ? 'Checklist item'
          : 'Room details';
  function detailBody() {
    if (!board || !detail) return null;
    if (detail.kind === 'new')
      return (
        <NewTicket
          key={detail.room || 'new'}
          {...actions}
          board={board}
          number={detail.room}
          onCreated={(id) => open({ kind: 'ticket', id }, true)}
        />
      );
    if (ticket)
      return (
        <TicketDetails
          key={ticket.id}
          {...actions}
          ticket={ticket}
          openRoom={role === 'maintenance' ? undefined : () => openRoom(ticket.room)}
        />
      );
    if (room && !checkId)
      return (
        <Turnover
          key={room.number}
          {...actions}
          error={error}
          room={room}
          board={board}
          openCheck={(id) => open({ kind: 'room', id: room.number, check: id })}
          openTicket={openTicket}
          newTicket={() => open({ kind: 'new', room: room.number })}
        />
      );
    if (room && check)
      return (
        <CheckItem
          key={room.number + check.id}
          {...actions}
          error={error}
          room={room}
          check={check}
          navigate={(id) => open({ kind: 'room', id: room.number, check: id })}
        />
      );
    return <p className="muted">This assignment is unavailable in this workspace.</p>;
  }
  function navLink(item: Page) {
    const Icon = icons[item];
    return (
      <a
        key={item}
        className={'nav-link' + (page === item ? ' active' : '')}
        href={workspaceUrl({ role, page: item })}
        aria-current={page === item ? 'page' : undefined}
        onClick={(e) => {
          if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
            e.preventDefault();
            navigate({ role, page: item });
          }
        }}
      >
        <Icon size={18} />
        {pageNames[item]}
        {item === 'tickets' && board && (
          <span className="nav-count">{board.tickets.filter((t) => t.stage !== 'closed').length}</span>
        )}
      </a>
    );
  }
  return (
    <div className={'app-shell' + (collapsed ? ' collapsed' : '') + (mobile ? ' mobile-open' : '')}>
      {mobile && (
        <button className="nav-scrim" aria-hidden="true" tabIndex={-1} onClick={() => setMobile(false)} />
      )}
      <aside
        id="main-navigation"
        className="sidebar"
        aria-label="Main navigation"
        role={mobile ? 'dialog' : undefined}
        aria-modal={mobile || undefined}
      >
        <div className="brand-line">
          <a
            className="brand"
            href={workspaceUrl(home(role))}
            onClick={(e) => {
              e.preventDefault();
              navigate(home(role));
            }}
          >
            <ConciergeBell size={25} />
            <b>Porter</b>
          </a>
          <button
            className="icon-btn side-collapse"
            aria-label="Collapse sidebar"
            onClick={() => {
              setCollapsed(true);
              setMobile(false);
            }}
          >
            <PanelLeftClose size={17} />
          </button>
          <button
            className="icon-btn mobile-close"
            ref={closeMenuButton}
            aria-label="Close navigation"
            onClick={() => setMobile(false)}
          >
            <X size={17} />
          </button>
        </div>
        <div className="nav-heading">{person.team}</div>
        <nav>{(field ? (['assigned'] as Page[]) : deskPages).map(navLink)}</nav>
        {!field && (
          <>
            <div className="nav-heading secondary">Workspace</div>
            {navLink('settings')}
          </>
        )}
        <div className="sidebar-foot">
          <div className="property">
            <Hotel size={19} />
            <span>
              <b>Alder House Hotel</b>
              <small>Demo property</small>
            </span>
          </div>
          <div className="identity">
            <b className="avatar">{person.initials}</b>
            <span>
              <b>{person.name}</b>
              <small>{person.team}</small>
            </span>
          </div>
        </div>
      </aside>
      <div className="workspace" ref={workspace}>
        <header className="topbar">
          <div className="top-left">
            <button
              className="icon-btn mobile-toggle"
              aria-label="Open navigation"
              ref={menuButton}
              aria-expanded={mobile}
              aria-controls="main-navigation"
              onClick={() => setMobile(true)}
            >
              <Menu size={19} />
            </button>
            {collapsed && (
              <button
                className="icon-btn desktop-toggle"
                aria-label="Expand sidebar"
                onClick={() => setCollapsed(false)}
              >
                <PanelLeftOpen size={18} />
              </button>
            )}
            {field ? <ClipboardCheck size={17} /> : <BedDouble size={17} />}
            <strong className="desktop-title">{pageNames[page]}</strong>
            <a
              className="mobile-wordmark"
              href={workspaceUrl(home(role))}
              aria-label="Porter home"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  navigate(home(role));
                }
              }}
            >
              <ConciergeBell size={20} aria-hidden="true" />
              Porter
            </a>
          </div>
          <div className="top-actions">
            <button
              className="icon-btn"
              aria-label="Refresh shift"
              disabled={busy}
              onClick={() => void connect()}
            >
              <RefreshCw size={15} />
            </button>
            <label className="workspace-picker">
              <Layers size={15} />
              <select
                aria-label="Switch workspace"
                value={role}
                onChange={(e) => switchRole(e.target.value as Role)}
              >
                {Object.entries(members).map(([v, m]) => (
                  <option key={v} value={v}>
                    {m.team}
                  </option>
                ))}
              </select>
              <ChevronDown size={13} />
            </label>
          </div>
        </header>
        <div className="main-scroll" ref={scroll}>
          <main className={'main' + (field ? ' field-main' : '')}>
            {(loadError || (error && (!detail || field))) && (
              <div className="error-banner" role="alert">
                {loadError || error}
                <button
                  onClick={() => {
                    setError('');
                    void connect();
                  }}
                >
                  Refresh shift
                </button>
              </div>
            )}
            {page === 'settings' && services ? (
              <SettingsPage
                services={services}
                busy={busy || !board}
                role={role}
                reset={async () => {
                  if (await mutate('/reset', {}, 'Demo shift restored')) setBrief(null);
                }}
              />
            ) : !board || !services ? (
              <div className="loading">
                <DoorOpen size={25} />
                <p>{loadError ? 'The shift could not be opened.' : 'Opening your shift…'}</p>
                {!loadError && <LoaderCircle size={18} className="spin" />}
              </div>
            ) : field ? (
              <>
                <div hidden={Boolean(detail)}>
                  <Assigned key={role} board={board} role={role} open={open} action={reportIssue} />
                </div>
                {detail && (
                  <article className="field-detail">
                    <button
                      className={'text-btn field-back' + (check ? ' field-root-back' : '')}
                      onClick={close}
                    >
                      <ArrowLeft size={15} />
                      Assigned to me
                    </button>
                    {detailBody()}
                  </article>
                )}
              </>
            ) : (
              <>
                <div hidden={page !== 'tracker'}>
                  <BoardPage
                    board={board}
                    openRoom={openRoom}
                    openTicket={openTicket}
                    newTicket={() => open({ kind: 'new' })}
                  />
                </div>
                {page === 'tickets' && (
                  <TicketsPage
                    board={board}
                    openTicket={openTicket}
                    newTicket={() => open({ kind: 'new' })}
                  />
                )}
                {page === 'templates' && (
                  <Templates
                    board={board}
                    mutate={mutate}
                    busy={busy}
                    onDirty={onDirty}
                    canLeave={canLeave}
                    error={error}
                  />
                )}
                {page === 'handover' && (
                  <HandoverPage
                    board={board}
                    services={services}
                    openRoom={openRoom}
                    brief={brief}
                    setBrief={setBrief}
                  />
                )}
              </>
            )}
          </main>
        </div>
        {field && board && services && !detail && <footer className="field-dock">{reportIssue}</footer>}
      </div>
      {!field && detail && board && (
        <Panel title={detailTitle} onClose={close}>
          {error && (
            <p className="error-banner" role="alert">
              {error}
            </p>
          )}
          {detailBody()}
        </Panel>
      )}
      {toast && (!detail || field) && (
        <div className="toast" role="status">
          <CheckCircle2 size={16} />
          {toast}
          <button aria-label="Dismiss message" onClick={() => setToast('')}>
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
