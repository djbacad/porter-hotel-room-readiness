import { useState } from 'react';
import {
  BookOpen,
  Check,
  Clipboard,
  ClipboardList,
  Copy,
  Database,
  Link2,
  LoaderCircle,
  Plug,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { dateLabel, deskPath, members, request, type Board, type Role, type Services } from './model';
import { home, workspaceUrl } from './workspace';
import { Feed } from './ui';

async function copyText(value: string) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(value);
  const field = document.createElement('textarea');
  field.value = value;
  document.body.appendChild(field);
  field.select();
  const ok = document.execCommand('copy');
  field.remove();
  if (!ok) throw new Error('Copy is unavailable in this browser.');
}
type Brief = { text: string; provider: string; revision: string };
export function HandoverPage({
  board,
  services,
  openRoom,
  brief,
  setBrief,
}: {
  board: Board;
  services: Services;
  openRoom: (n: string) => void;
  brief: Brief | null;
  setBrief: (b: Brief) => void;
}) {
  const [loading, setLoading] = useState(false),
    [error, setError] = useState(''),
    [copied, setCopied] = useState(false);
  async function generate() {
    setLoading(true);
    setError('');
    setCopied(false);
    try {
      setBrief(await request<Brief>(deskPath + '/handover', { method: 'POST' }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <section className="subpage">
      <div className="page-title">
        <div>
          <div className="eyeline">
            <BookOpen size={15} />
            {dateLabel(board.day)}
          </div>
          <h1>Shift handover</h1>
        </div>
      </div>
      <div className="handover-layout">
        <section className="card section-pad">
          <div className="section-icon">
            <ClipboardList size={23} />
          </div>
          <h2>Handover notes</h2>
          <p className="muted">
            Prepare a brief for the incoming team from the current room board and open tickets.
          </p>
          <div className="provider-inline">
            <span className="signal" />
            {services.assistant.label}
          </div>
          {brief && (
            <div className="brief">
              <p>{brief.text}</p>
              <small>
                {brief.revision !== board.revision
                  ? 'The board has changed since this brief was prepared.'
                  : 'Prepared from the current shift.'}
              </small>
            </div>
          )}
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <div className="button-row">
            <button className="primary" disabled={loading} onClick={() => void generate()}>
              {loading ? <LoaderCircle className="spin" size={16} /> : <Sparkles size={16} />}
              {loading ? 'Preparing…' : brief ? 'Refresh handover' : 'Generate handover'}
            </button>
            {brief && (
              <button
                className="soft-btn"
                onClick={async () => {
                  try {
                    await copyText(brief.text);
                    setCopied(true);
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? 'Copied' : 'Copy notes'}
              </button>
            )}
          </div>
        </section>
        <section className="card activity-card">
          <header className="card-head">
            <h2>Shift activity</h2>
            <Clipboard size={18} />
          </header>
          <Feed entries={board.activity} onRoom={openRoom} />
        </section>
      </div>
    </section>
  );
}

const storageOptions: Record<string, [string, string[]]> = {
  local: ['Local SQLite', ['PORTER_STORAGE_PROVIDER=local']],
  azure: [
    'Azure Blob Storage',
    [
      'PORTER_STORAGE_PROVIDER=azure',
      'PORTER_AZURE_CONTAINER=<demo-container>',
      'PORTER_AZURE_ACCOUNT_URL=https://<account>.blob.core.windows.net',
    ],
  ],
  gcs: ['Google Cloud Storage', ['PORTER_STORAGE_PROVIDER=gcs', 'PORTER_GCS_BUCKET=<demo-bucket>']],
  s3: [
    'Amazon S3',
    ['PORTER_STORAGE_PROVIDER=s3', 'PORTER_S3_BUCKET=<demo-bucket>', 'AWS_REGION=<bucket-region>'],
  ],
};
const assistantOptions: Record<string, [string, string[]]> = {
  demo: ['Built-in summary', ['PORTER_LLM_PROVIDER=demo']],
  ollama: ['Local Ollama', ['PORTER_LLM_PROVIDER=ollama', 'PORTER_LLM_MODEL=<installed-model>']],
  openai: [
    'OpenAI',
    ['PORTER_LLM_PROVIDER=openai', 'PORTER_LLM_MODEL=<chat-model>', 'API_KEY_OPENAI=<your-key>'],
  ],
  azure: [
    'Azure OpenAI',
    [
      'PORTER_LLM_PROVIDER=azure',
      'PORTER_LLM_MODEL=<deployment-name>',
      'PORTER_AZURE_OPENAI_ENDPOINT=https://<resource>.openai.azure.com',
      'AZURE_OPENAI_API_KEY=<your-key>',
    ],
  ],
  gemini: [
    'Google Gemini',
    ['PORTER_LLM_PROVIDER=gemini', 'PORTER_LLM_MODEL=<model-id>', 'GEMINI_API_KEY=<your-key>'],
  ],
  bedrock: [
    'Amazon Bedrock',
    ['PORTER_LLM_PROVIDER=bedrock', 'PORTER_LLM_MODEL=<model-or-inference-profile>', 'AWS_REGION=<region>'],
  ],
  compatible: [
    'OpenAI-compatible service',
    [
      'PORTER_LLM_PROVIDER=compatible',
      'PORTER_LLM_MODEL=<model-id>',
      'PORTER_COMPATIBLE_BASE_URL=<endpoint>/v1',
      'PORTER_COMPATIBLE_API_KEY=<key-if-required>',
    ],
  ],
};
function ProviderCard({
  type,
  active,
}: {
  type: 'storage' | 'assistant';
  active: { id: string; label: string };
}) {
  const [choice, setChoice] = useState(active.id);
  const options = type === 'storage' ? storageOptions : assistantOptions;
  const Icon = type === 'storage' ? Database : Sparkles;
  return (
    <section className="card section-pad">
      <div className="section-icon">
        <Icon size={22} />
      </div>
      <h2>{type === 'storage' ? 'Shift storage' : 'Handover assistant'}</h2>
      <p className="provider-inline">
        <span className="signal" />
        Active · {active.label}
      </p>
      <label className="field">
        Provider instructions
        <select value={choice} onChange={(e) => setChoice(e.target.value)}>
          {Object.entries(options).map(([v, [name]]) => (
            <option key={v} value={v}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <pre className="config-code">{options[choice][1].join('\n')}</pre>
      {type === 'storage' && choice !== 'local' && (
        <p className="fine-print">
          Install the {choice === 'gcs' ? 'google' : choice === 's3' ? 'aws' : 'azure'} backend extra and
          grant its identity access to a dedicated demo bucket or container.
        </p>
      )}
      {type === 'assistant' && choice === 'bedrock' && (
        <p className="fine-print">
          Install the aws backend extra and use an AWS identity with model invocation access.
        </p>
      )}
    </section>
  );
}
export function SettingsPage({
  services,
  reset,
  busy,
  role,
}: {
  services: Services;
  reset: () => void;
  busy: boolean;
  role: string;
}) {
  const [confirm, setConfirm] = useState(false),
    [copy, setCopy] = useState('');
  return (
    <section className="subpage">
      <div className="page-title">
        <div>
          <div className="eyeline">
            <Plug size={15} />
            Workspace configuration
          </div>
          <h1>Demo settings</h1>
        </div>
      </div>
      <p className="settings-intro">
        Choose a provider below to see its setup. Apply the settings in <code>backend/.env</code> and restart
        the API. Storage and the handover assistant can be switched independently.
      </p>
      <a className="text-btn guide-link" href="/api/provider-guide" target="_blank" rel="noreferrer">
        <BookOpen size={16} />
        Full provider setup guide
      </a>
      <div className="settings-grid">
        <ProviderCard type="storage" active={services.storage} />
        <ProviderCard type="assistant" active={services.assistant} />
      </div>
      <section className="card share-card">
        <div>
          <h2>Share this shift</h2>
          <p>Open another workspace on this shift in a new tab.</p>
          <div className="workspace-links">
            {(Object.keys(members) as Role[]).map((role) => (
              <a key={role} href={workspaceUrl(home(role))} target="_blank" rel="noreferrer">
                {members[role].team}
              </a>
            ))}
          </div>
        </div>
        <button
          className="soft-btn"
          onClick={async () => {
            try {
              await copyText(new URL(workspaceUrl(home('desk')), location.origin).href);
              setCopy('Link copied');
            } catch {
              setCopy('Copy the address from your browser.');
            }
          }}
        >
          <Link2 size={16} />
          {copy || 'Copy desk link'}
        </button>
      </section>
      <section className="card share-card">
        <div>
          <h2>Reset this demo</h2>
          <p>
            {confirm
              ? 'Replace this desk’s changes with the original 12-room shift?'
              : 'Restore the original arrival board and sample tickets for this desk.'}
          </p>
        </div>
        {role !== 'desk' ? (
          <small>Switch to Front desk to reset.</small>
        ) : confirm ? (
          <div className="button-row">
            <button className="soft-btn" onClick={() => setConfirm(false)}>
              Cancel
            </button>
            <button
              className="danger-btn"
              disabled={busy}
              onClick={() => {
                reset();
                setConfirm(false);
              }}
            >
              Confirm reset
            </button>
          </div>
        ) : (
          <button className="soft-btn" disabled={busy} onClick={() => setConfirm(true)}>
            <RotateCcw size={15} />
            Reset demo
          </button>
        )}
      </section>
    </section>
  );
}
