import { useRef, useState, type PointerEvent } from 'react';
import { ArrowUpRight, Camera, Circle, ImagePlus, Pencil, Trash2, Undo2 } from 'lucide-react';

type Point = { x: number; y: number };
type Mark = { tool: 'circle' | 'arrow'; start: Point; end: Point };

// Keep preview strokes and the saved evidence in the same original-image coordinates.
function markPath(mark: Mark, line: number) {
  const { start: a, end: b } = mark;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  if (mark.tool === 'circle') {
    const rx = Math.abs(dx / 2),
      ry = Math.abs(dy / 2);
    if (!rx || !ry) return '';
    const x = Math.min(a.x, b.x),
      y = (a.y + b.y) / 2;
    return (
      'M' +
      x +
      ' ' +
      y +
      'a' +
      rx +
      ' ' +
      ry +
      ' 0 1 0 ' +
      rx * 2 +
      ' 0a' +
      rx +
      ' ' +
      ry +
      ' 0 1 0 ' +
      -rx * 2 +
      ' 0'
    );
  }
  const angle = Math.atan2(dy, dx),
    head = Math.min(line * 5, Math.hypot(dx, dy) * 0.45);
  return [
    'M',
    a.x,
    a.y,
    'L',
    b.x,
    b.y,
    'M',
    b.x - head * Math.cos(angle - 0.6),
    b.y - head * Math.sin(angle - 0.6),
    'L',
    b.x,
    b.y,
    'L',
    b.x - head * Math.cos(angle + 0.6),
    b.y - head * Math.sin(angle + 0.6),
  ].join(' ');
}
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('This photo could not be opened.'));
    img.src = src;
  });
}
async function prepare(src: string, marks: Mark[] = []) {
  const img = await loadImage(src);
  const scale = Math.min(1, 1500 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Photo editing is unavailable in this browser.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0);
  ctx.strokeStyle = '#ed2843';
  ctx.lineWidth = Math.max(2, Math.min(img.naturalWidth, img.naturalHeight) * 0.009);
  ctx.lineJoin = ctx.lineCap = 'round';
  marks.forEach((mark) => ctx.stroke(new Path2D(markPath(mark, ctx.lineWidth))));
  return canvas.toDataURL('image/jpeg', 0.88);
}
export function PhotoPicker({
  value,
  onChange,
  kind,
  sample,
  onEditing,
}: {
  value: string;
  onChange: (value: string) => void;
  kind: 'before' | 'after';
  sample: boolean;
  onEditing: (value: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [edit, setEdit] = useState(false),
    [error, setError] = useState('');
  const [size, setSize] = useState({ w: 1, h: 1 });
  const [marks, setMarks] = useState<Mark[]>([]),
    [draft, setDraft] = useState<Mark | null>(null);
  const [tool, setTool] = useState<Mark['tool']>('circle');
  const src = value.startsWith('sample-') ? '/images/curtain-' + kind + '.webp' : value;
  const thickness = Math.max(2, Math.min(size.w, size.h) * 0.009);
  const endEdit = () => {
    setEdit(false);
    onEditing(false);
    setMarks([]);
    setDraft(null);
  };
  function point(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * size.w,
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)) * size.h,
    };
  }
  function choosePhoto(camera: boolean) {
    const picker = input.current;
    if (!picker) return;
    if (camera) picker.setAttribute('capture', 'environment');
    else picker.removeAttribute('capture');
    picker.click();
  }
  async function pick(file?: File) {
    if (!file) return;
    setError('');
    onEditing(true);
    const url = URL.createObjectURL(file);
    try {
      onChange(await prepare(url));
    } catch {
      setError('Choose a readable JPEG, PNG or WebP photo.');
    } finally {
      URL.revokeObjectURL(url);
      onEditing(false);
      if (input.current) input.current.value = '';
    }
  }
  async function apply() {
    try {
      if (marks.length) onChange(await prepare(src, marks));
      endEdit();
    } catch {
      setError('The edited photo could not be saved. Try another image.');
    }
  }
  return (
    <div className="photo-picker">
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          void pick(e.target.files?.[0]);
        }}
      />
      {src ? (
        <>
          <div className={'edit-image' + (edit ? ' active' : '')}>
            <img
              src={src}
              alt={kind === 'before' ? 'Selected issue evidence' : 'Selected verification evidence'}
              onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            />
            {edit && (
              <svg
                viewBox={'0 0 ' + size.w + ' ' + size.h}
                preserveAspectRatio="none"
                aria-label="Draw on photo"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const p = point(e);
                  setDraft({ tool, start: p, end: p });
                }}
                onPointerMove={(e) => {
                  if (draft) setDraft({ ...draft, end: point(e) });
                }}
                onPointerUp={(e) => {
                  if (draft) setMarks([...marks, { ...draft, end: point(e) }]);
                  setDraft(null);
                }}
                onPointerCancel={() => setDraft(null)}
              >
                {[...marks, ...(draft ? [draft] : [])].map((m, i) => (
                  <path
                    key={i}
                    d={markPath(m, thickness)}
                    stroke="#ed2843"
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={thickness}
                  />
                ))}
              </svg>
            )}
          </div>
          {edit ? (
            <>
              <small>Drag on the photo to mark the area.</small>
              <div className="button-row compact">
                <button
                  type="button"
                  className={'soft-btn ' + (tool === 'circle' ? 'chosen' : '')}
                  onClick={() => setTool('circle')}
                >
                  <Circle size={15} />
                  Circle
                </button>
                <button
                  type="button"
                  className={'soft-btn ' + (tool === 'arrow' ? 'chosen' : '')}
                  onClick={() => setTool('arrow')}
                >
                  <ArrowUpRight size={16} />
                  Arrow
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Undo mark"
                  disabled={!marks.length}
                  onClick={() => setMarks(marks.slice(0, -1))}
                >
                  <Undo2 size={16} />
                </button>
                <button type="button" className="primary small" onClick={() => void apply()}>
                  Use photo
                </button>
                <button type="button" className="text-btn" onClick={endEdit}>
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <div className="button-row compact">
              <button
                type="button"
                className="soft-btn"
                onClick={() => {
                  setEdit(true);
                  onEditing(true);
                }}
              >
                <Pencil size={14} />
                Mark up
              </button>
              <button type="button" className="text-btn" onClick={() => onChange('')}>
                <Trash2 size={14} />
                Remove
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="photo-actions">
          <button type="button" className="soft-btn camera-action" onClick={() => choosePhoto(true)}>
            <Camera size={17} />
            Take photo
          </button>
          <button type="button" className="soft-btn" onClick={() => choosePhoto(false)}>
            <ImagePlus size={17} />
            Choose photo
          </button>
          {sample && (
            <button
              type="button"
              className="text-btn"
              onClick={() => {
                setError('');
                onChange('sample-' + kind);
              }}
            >
              <ImagePlus size={16} />
              Use sample photo
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}
