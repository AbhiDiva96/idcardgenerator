import { useEffect, useRef } from 'react';

/** Calls `tick` every `intervalMs` while `enabled` is true. */
export function usePolling(tick: () => void | Promise<void>, enabled: boolean, intervalMs = 2000): void {
  const tickRef = useRef(tick);
  useEffect(() => {
    tickRef.current = tick;
  });
  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => void tickRef.current(), intervalMs);
    return () => clearInterval(id);
  }, [enabled, intervalMs]);
}
