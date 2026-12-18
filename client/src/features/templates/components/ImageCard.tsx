import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode } from 'react';

export interface ImageCardItem {
  id: string;
  xPct: number;
  yPct: number;
  style: CSSProperties;
  content: ReactNode;
  /** Smallest share of the card width that must stay on the card (default: the box's own width). */
  minVisiblePct?: number;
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

const clamp = (v: number, max = 100) => Math.round(Math.min(Math.max(0, max), Math.max(0, v)) * 10) / 10;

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
    // keep the whole box on the card
    const maxX = 100 - (item.minVisiblePct ?? (box.width / card.width) * 100);
    const maxY = 100 - (box.height / card.height) * 100;
    const move = (ev: globalThis.PointerEvent) =>
      onMove(item.id, clamp(((ev.clientX - grabX - card.left) / card.width) * 100, maxX), clamp(((ev.clientY - grabY - card.top) / card.height) * 100, maxY));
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
    onMove(item.id, clamp(item.xPct + d[0], 100 - (item.minVisiblePct ?? 5)), clamp(item.yPct + d[1], 97));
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
