import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode } from 'react';

export interface ImageCardItem {
  id: string;
  xPct: number;
  yPct: number;
  style: CSSProperties;
  content: ReactNode;
}

interface Props {
  width: string;
  height: string;
  backgroundUrl: string;
  fontFamily: string;
  items: ImageCardItem[];
  /** When set, items can be dragged or nudged with the arrow keys. */
  onMove?: (id: string, xPct: number, yPct: number) => void;
}

const clamp = (v: number) => Math.round(Math.min(100, Math.max(0, v)) * 10) / 10;

/** An uploaded card design with the variable parts positioned on top of it. */
export function ImageCard({ width, height, backgroundUrl, fontFamily, items, onMove }: Props) {
  const startDrag = (item: ImageCardItem) => (e: PointerEvent<HTMLDivElement>) => {
    if (!onMove || e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    const card = el.parentElement!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const grabX = e.clientX - box.left;
    const grabY = e.clientY - box.top;
    el.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) =>
      onMove(item.id, clamp(((ev.clientX - grabX - card.left) / card.width) * 100), clamp(((ev.clientY - grabY - card.top) / card.height) * 100));
    const stop = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('lostpointercapture', stop);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('lostpointercapture', stop);
  };

  const nudge = (item: ImageCardItem) => (e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : 0.5;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const d = delta[e.key];
    if (!d || !onMove) return;
    e.preventDefault();
    onMove(item.id, clamp(item.xPct + d[0]), clamp(item.yPct + d[1]));
  };

  return (
    <div style={{ position: 'relative', width, height, overflow: 'hidden', fontFamily, backgroundImage: `url(${backgroundUrl})`, backgroundSize: '100% 100%', boxShadow: '0 6px 18px rgba(15, 23, 42, 0.14)' }}>
      {items.map((item) => (
        <div
          key={item.id}
          data-drag={onMove ? true : undefined}
          onPointerDown={onMove ? startDrag(item) : undefined}
          onKeyDown={onMove ? nudge(item) : undefined}
          tabIndex={onMove ? 0 : undefined}
          aria-label={onMove ? `Move ${item.id}` : undefined}
          style={{ position: 'absolute', left: `${item.xPct}%`, top: `${item.yPct}%`, ...(onMove ? { cursor: 'move', outline: '1px dashed #2563eb', touchAction: 'none', userSelect: 'none' } : null), ...item.style }}
        >
          {item.content}
        </div>
      ))}
    </div>
  );
}
