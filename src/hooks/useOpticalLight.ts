import { useCallback, useRef } from 'react';
import type { PointerEvent } from 'react';

export function useOpticalLight<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);

  const onPointerMove = useCallback((event: PointerEvent<T>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.round(((event.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((event.clientY - rect.top) / rect.height) * 100);
    el.style.setProperty('--glass-light-x', `${x}%`);
    el.style.setProperty('--glass-light-y', `${y}%`);
  }, []);

  const onPointerLeave = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--glass-light-x', '22%');
    el.style.setProperty('--glass-light-y', '8%');
  }, []);

  return { ref, onPointerMove, onPointerLeave };
}
