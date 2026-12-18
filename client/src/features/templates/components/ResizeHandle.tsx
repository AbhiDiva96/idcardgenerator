import type { PointerEvent } from 'react';

interface Props {
  widthMm: number;
  heightMm: number;
  /** Preview pixels per millimetre. */
  scale: number;
  onResize: (widthMm: number, heightMm: number) => void;
}

const clamp = (v: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, v)) * 10) / 10;

/** Corner dot for dragging the photo to a new size. Shift keeps the proportions. */
export function ResizeHandle({ widthMm, heightMm, scale, onResize }: Props) {
  const start = (e: PointerEvent<HTMLSpanElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation(); // don't also move the photo
    const el = e.currentTarget;
    const from = { x: e.clientX, y: e.clientY };
    el.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) => {
      const w = clamp(widthMm + (ev.clientX - from.x) / scale, 8, 80);
      const h = ev.shiftKey ? clamp((w * heightMm) / widthMm, 8, 100) : clamp(heightMm + (ev.clientY - from.y) / scale, 8, 100);
      onResize(w, h);
    };
    const stop = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('lostpointercapture', stop);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('lostpointercapture', stop);
  };
  return <span className="resize-handle" data-drag title="Drag to resize (Shift keeps the shape)" onPointerDown={start} />;
}

interface WidthProps {
  xPct: number;
  yPct: number;
  wPct: number;
  cardWidthPx: number;
  cardHeightPx: number;
  onResize: (wPct: number, hPct: number) => void;
}

/** Corner dot on a text box: drag to change its width and height. The text size stays the same. Shift keeps the proportions. */
export function WidthHandle({ xPct, yPct, wPct, cardWidthPx, cardHeightPx, onResize }: WidthProps) {
  const start = (e: PointerEvent<HTMLSpanElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation(); // don't also move the box
    const el = e.currentTarget;
    const hPct = (el.parentElement!.getBoundingClientRect().height / cardHeightPx) * 100; // current height
    const from = { x: e.clientX, y: e.clientY };
    el.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) => {
      const w = clamp(wPct + ((ev.clientX - from.x) / cardWidthPx) * 100, 10, 100 - xPct);
      const h = ev.shiftKey
        ? clamp((hPct * w) / wPct, 3, 100 - yPct)
        : clamp(hPct + ((ev.clientY - from.y) / cardHeightPx) * 100, 3, 100 - yPct);
      onResize(w, h);
    };
    const stop = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('lostpointercapture', stop);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('lostpointercapture', stop);
  };
  return <span className="resize-handle" data-drag title="Drag to resize the box (Shift keeps the shape). Text size stays the same" onPointerDown={start} />;
}
