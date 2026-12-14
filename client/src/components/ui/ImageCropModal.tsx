import { useEffect, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { RotateCw } from 'lucide-react';
import { Button } from './Button';
import { Modal } from './Modal';

interface Props {
  file: File;
  /** Preselected width / height ratio; omit for a free crop. */
  aspect?: number;
  maxMb: number;
  onDone: (file: File) => void;
  onCancel: () => void;
}

/** Selected area, as fractions (0–1) of the image. */
interface Rect { x: number; y: number; w: number; h: number }
type Corner = 'nw' | 'ne' | 'sw' | 'se';

const MAX_SIDE = 2400; // enough for a CR80 card at 600 dpi
const MIN = 0.05;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Largest centred rectangle with the given pixel ratio. */
function initialRect(img: HTMLCanvasElement, ratio: number): Rect {
  if (!ratio) return { x: 0, y: 0, w: 1, h: 1 };
  const k = ratio * (img.height / img.width); // ratio expressed in image fractions (w / h)
  const w = Math.min(1, k);
  const h = w / k;
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

function toCanvas(source: ImageBitmap | HTMLCanvasElement, rotate = false) {
  const canvas = document.createElement('canvas');
  canvas.width = rotate ? source.height : source.width;
  canvas.height = rotate ? source.width : source.height;
  const ctx = canvas.getContext('2d')!;
  if (rotate) {
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.drawImage(source, 0, 0);
  return canvas;
}

export function ImageCropModal({ file, aspect, maxMb, onDone, onCancel }: Props) {
  const [image, setImage] = useState<HTMLCanvasElement | null>(null);
  const [src, setSrc] = useState('');
  const [ratio, setRatio] = useState(aspect ?? 0);
  const [rect, setRect] = useState<Rect>({ x: 0, y: 0, w: 1, h: 1 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const show = (canvas: HTMLCanvasElement, nextRatio: number) => {
    setImage(canvas);
    setSrc(canvas.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.92));
    setRect(initialRect(canvas, nextRatio));
  };

  useEffect(() => {
    let cancelled = false;
    createImageBitmap(file)
      .then((bitmap) => {
        if (!cancelled) show(toCanvas(bitmap), aspect ?? 0);
        bitmap.close();
      })
      .catch(() => !cancelled && setError('This image could not be opened.'));
    return () => { cancelled = true; };
    // load once per file
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  // keeps a resized rectangle inside the image and on ratio, anchored at the opposite corner
  const resize = (start: Rect, corner: Corner, dx: number, dy: number): Rect => {
    const west = corner.includes('w');
    const north = corner.includes('n');
    const anchorX = west ? start.x + start.w : start.x;
    const anchorY = north ? start.y + start.h : start.y;
    const maxW = west ? anchorX : 1 - anchorX;
    const maxH = north ? anchorY : 1 - anchorY;
    let w = clamp(start.w + (west ? -dx : dx), MIN, maxW);
    let h = clamp(start.h + (north ? -dy : dy), MIN, maxH);
    if (ratio && image) {
      const k = ratio * (image.height / image.width);
      w = Math.min(w, maxH * k);
      h = w / k;
    }
    return { x: west ? anchorX - w : anchorX, y: north ? anchorY - h : anchorY, w, h };
  };

  const move = (start: Rect, dx: number, dy: number): Rect => ({ ...start, x: clamp(start.x + dx, 0, 1 - start.w), y: clamp(start.y + dy, 0, 1 - start.h) });

  const drag = (corner: Corner | null) => (e: PointerEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    const stage = el.closest('.crop-stage')!.getBoundingClientRect();
    const from = { x: e.clientX, y: e.clientY };
    const start = rect;
    el.setPointerCapture(e.pointerId);
    const onPointerMove = (ev: globalThis.PointerEvent) => {
      const dx = (ev.clientX - from.x) / stage.width;
      const dy = (ev.clientY - from.y) / stage.height;
      setRect(corner ? resize(start, corner, dx, dy) : move(start, dx, dy));
    };
    const stop = () => {
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('lostpointercapture', stop);
    };
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('lostpointercapture', stop);
  };

  // arrows move the selection; with Shift they resize it
  const onKey = (e: KeyboardEvent) => {
    const d: Record<string, [number, number]> = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] };
    const step = d[e.key];
    if (!step) return;
    e.preventDefault();
    setRect((r) => (e.shiftKey ? resize(r, 'se', ...step) : move(r, ...step)));
  };

  const apply = async () => {
    if (!image) return;
    setBusy(true);
    const sw = Math.max(1, Math.round(rect.w * image.width));
    const sh = Math.max(1, Math.round(rect.h * image.height));
    const scale = Math.min(1, MAX_SIDE / Math.max(sw, sh));
    const out = document.createElement('canvas');
    out.width = Math.round(sw * scale);
    out.height = Math.round(sh * scale);
    out.getContext('2d')!.drawImage(image, Math.round(rect.x * image.width), Math.round(rect.y * image.height), sw, sh, 0, 0, out.width, out.height);

    const encode = (type: string) => new Promise<Blob | null>((resolve) => out.toBlob(resolve, type, 0.92));
    let blob = await encode(file.type);
    if (blob && blob.size > maxMb * 1024 * 1024) blob = await encode('image/jpeg');
    if (!blob || blob.size > maxMb * 1024 * 1024) {
      setError(`The cropped image is still larger than ${maxMb} MB. Select a smaller area.`);
      return setBusy(false);
    }
    const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type.split('/')[1];
    onDone(new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.${extension}`, { type: blob.type }));
  };

  const pct = (v: number) => `${v * 100}%`;

  // portal: keeps the dialog out of the surrounding form and drop zone in the DOM
  return createPortal(
    <Modal
      title="Crop image"
      size="lg"
      onClose={onCancel}
      footer={
        <>
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!image} onClick={() => void apply()}>Use cropped image</Button>
        </>
      }
    >
      <div className="stack">
        {error && <span className="error-text" role="alert">{error}</span>}
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <select
            className="select"
            style={{ width: 'auto' }}
            aria-label="Crop shape"
            value={ratio}
            onChange={(e) => { const next = Number(e.target.value); setRatio(next); if (image) setRect(initialRect(image, next)); }}
          >
            <option value={0}>Free</option>
            <option value={1}>Square</option>
            <option value={0.8}>Passport photo (4:5)</option>
            <option value={57 / 87}>ID card, portrait</option>
            <option value={87 / 57}>ID card, landscape</option>
            {aspect && ![1, 0.8, 57 / 87, 87 / 57].includes(aspect) && <option value={aspect}>This card</option>}
          </select>
          <Button icon={<RotateCw size={14} />} disabled={!image} onClick={() => image && show(toCanvas(image, true), ratio)}>Rotate</Button>
          <span className="hint faint">Drag the box to move it, drag a corner to resize.</span>
        </div>
        <div style={{ textAlign: 'center' }}>
          {src ? (
            <div className="crop-stage">
              <img src={src} alt="" draggable={false} />
              <div className="crop-box" tabIndex={0} aria-label="Crop area: arrow keys move, Shift and arrow keys resize" onPointerDown={drag(null)} onKeyDown={onKey} style={{ left: pct(rect.x), top: pct(rect.y), width: pct(rect.w), height: pct(rect.h) }}>
                {(['nw', 'ne', 'sw', 'se'] as const).map((c) => <span key={c} className={`crop-handle ${c}`} onPointerDown={drag(c)} />)}
              </div>
            </div>
          ) : (
            !error && <div className="skeleton" style={{ height: 300 }} />
          )}
        </div>
      </div>
    </Modal>,
    document.body
  );
}
