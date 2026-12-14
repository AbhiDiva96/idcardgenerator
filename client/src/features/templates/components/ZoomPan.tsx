import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

interface Props {
  /** Height of the viewport in px. */
  height: number;
  /** Draws the content at the given zoom factor, so text stays sharp. */
  children: (zoom: number) => ReactNode;
}

interface View { zoom: number; x: number; y: number }

const FIT: View = { zoom: 1, x: 0, y: 0 };
const MIN = 0.25;
const MAX = 8;

/** Zooms so that the point (px, py), measured from the viewport centre, stays where it is. */
function zoomAt(view: View, factor: number, px = 0, py = 0): View {
  const zoom = Math.min(MAX, Math.max(MIN, view.zoom * factor));
  const r = zoom / view.zoom;
  return { zoom, x: px - (px - view.x) * r, y: py - (py - view.y) * r };
}

/** Drawing-program navigation: wheel zooms at the pointer, drag pans, double-click fits. */
export function ZoomPan({ height, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(FIT);

  useEffect(() => {
    const el = box.current!;
    // added by hand because React's wheel listener is passive and could not stop the page scrolling
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const lines = e.deltaMode === 1 ? 33 : 1;
      // trackpad pinch arrives as ctrl + small deltas, so it needs a stronger factor
      const factor = Math.exp(-e.deltaY * lines * (e.ctrlKey ? 0.01 : 0.0015));
      setView((v) => zoomAt(v, factor, e.clientX - rect.left - rect.width / 2, e.clientY - rect.top - rect.height / 2));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const pointers = useRef(new Map<number, { x: number; y: number }>());

  const pan = (e: PointerEvent<HTMLDivElement>) => {
    // left button on a draggable item belongs to that item; middle button always pans
    if (e.button > 1 || (e.button === 0 && e.defaultPrevented)) return;
    e.preventDefault();
    const el = e.currentTarget;
    const id = e.pointerId;
    el.focus({ preventScroll: true });
    el.setPointerCapture(id);
    pointers.current.set(id, { x: e.clientX, y: e.clientY });

    const move = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== id) return;
      const last = pointers.current.get(id)!;
      const now = { x: ev.clientX, y: ev.clientY };
      pointers.current.set(id, now);
      const other = [...pointers.current].find(([key]) => key !== id)?.[1];
      if (other) {
        // pinch: zoom by the change in finger spacing, around the point between them
        const before = Math.hypot(last.x - other.x, last.y - other.y);
        if (!before) return;
        const rect = el.getBoundingClientRect();
        const factor = Math.hypot(now.x - other.x, now.y - other.y) / before;
        setView((v) => zoomAt(v, factor, (now.x + other.x) / 2 - rect.left - rect.width / 2, (now.y + other.y) / 2 - rect.top - rect.height / 2));
        return;
      }
      // one finger on a fitted card is left to scroll the page
      setView((v) => (ev.pointerType === 'touch' && v.zoom === 1 ? v : { ...v, x: v.x + now.x - last.x, y: v.y + now.y - last.y }));
    };
    const stop = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== id) return;
      pointers.current.delete(id);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('lostpointercapture', stop);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('lostpointercapture', stop);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === '+' || e.key === '=') setView((v) => zoomAt(v, 1.25));
    else if (e.key === '-') setView((v) => zoomAt(v, 0.8));
    else if (e.key === '0' || e.key === 'F4') setView(FIT);
    else return;
    e.preventDefault();
  };

  return (
    <div>
      <div
        ref={box}
        className="zoom-view"
        style={{ height, touchAction: view.zoom === 1 ? 'pan-y' : 'none' }}
        tabIndex={0}
        role="group"
        aria-label="Card preview. Plus and minus zoom, zero fits."
        onPointerDown={pan}
        onKeyDown={onKey}
        onDragStart={(e) => e.preventDefault()}
        onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest('[data-drag]')) setView(FIT); }}
      >
        <div className="zoom-content" style={{ transform: `translate(calc(-50% + ${view.x}px), calc(-50% + ${view.y}px))` }}>
          {children(view.zoom)}
        </div>
      </div>
      <div className="zoom-hint">
        <span className="for-mouse">Wheel: zoom · Drag: move · Double-click: fit</span>
        <span className="for-touch">Pinch to zoom</span>
        <button type="button" onClick={() => setView(FIT)}>{Math.round(view.zoom * 100)}%</button>
      </div>
    </div>
  );
}
