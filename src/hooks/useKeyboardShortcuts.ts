import { useEffect } from 'react';
import type { NavRoute } from '@/database/types';

const ROUTE_KEYS: Record<string, NavRoute> = {
  '1': 'dashboard',
  '2': 'goals',
  '3': 'tasks',
  '4': 'calendar',
  '5': 'analytics',
  '6': 'settings',
};

export function useKeyboardShortcuts(onNavigate: (route: NavRoute) => void): void {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (isEditing) return;

      if (event.altKey && ROUTE_KEYS[event.key]) {
        event.preventDefault();
        onNavigate(ROUTE_KEYS[event.key]);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onNavigate]);
}
