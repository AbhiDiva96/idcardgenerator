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
