import { useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  CheckSquare,
  LayoutDashboard,
  MoreHorizontal,
  Settings,
  Target,
} from 'lucide-react';
import type { NavRoute } from '@/database/types';
import { useOpticalLight } from '@/hooks/useOpticalLight';
import { getActiveBannerReminders } from '@/modules/reminders/reminderLogic';
import { isTaskOverdue } from '@/modules/tasks/taskLogic';
import { useApp } from '@/services/appContext';
import { BrandMark } from './BrandMark';

interface NavItem {
  id: NavRoute;
  label: string;
  shortLabel: string;
  shortcut: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', shortcut: '1', icon: LayoutDashboard },
  { id: 'tasks', label: 'Tasks', shortLabel: 'Tasks', shortcut: '2', icon: CheckSquare },
  { id: 'goals', label: 'Goals', shortLabel: 'Goals', shortcut: '3', icon: Target },
  { id: 'calendar', label: 'Calendar', shortLabel: 'Plan', shortcut: '4', icon: CalendarDays },
  { id: 'analytics', label: 'Analytics', shortLabel: 'Stats', shortcut: '5', icon: BarChart3 },
  { id: 'settings', label: 'Settings', shortLabel: 'Config', shortcut: '6', icon: Settings },
];

export function GlassNav({
  activeRoute,
  onSelect,
  isMobile,
}: {
  activeRoute: NavRoute;
  onSelect: (route: NavRoute) => void;
  isMobile: boolean;
}) {
  const { tasks, reminders, todayStr } = useApp();
  const railLight = useOpticalLight<HTMLElement>();
  const dockLight = useOpticalLight<HTMLElement>();
  const [moreOpen, setMoreOpen] = useState(false);

  const overdueCount = tasks.filter((t) => isTaskOverdue(t, todayStr)).length;
  const activeReminderCount = getActiveBannerReminders(reminders).length;

  if (isMobile) {
    return (
      <>
        <header className="mobile-top-bar optical-glass">
          <div className="row-gap">
            <div className="glass-brand-mark" style={{ width: 32, height: 32 }}>
              <BrandMark size={18} />
            </div>
            <div>
              <div className="glass-brand-title" style={{ fontSize: '0.86rem' }}>MOMENTUM</div>
              <div className="glass-brand-subtitle" style={{ marginTop: 1 }}>Build. Improve. Move Forward.</div>
            </div>
          </div>
        </header>

        <div className="glass-bottom-nav-wrap">
          <nav
            ref={dockLight.ref}
            onPointerMove={dockLight.onPointerMove}
            onPointerLeave={dockLight.onPointerLeave}
            className="glass-bottom-nav optical-glass"
            aria-label="Primary navigation"
          >
            {NAV_ITEMS.filter((item) => item.id !== 'analytics' && item.id !== 'settings').map((item) => {
              const Icon = item.icon;
              const isActive = activeRoute === item.id;
              const badgeCount =
                item.id === 'tasks' ? overdueCount : item.id === 'dashboard' ? activeReminderCount : 0;

              return (
                <button
                  key={item.id}
                  type="button"
                  className={`glass-bottom-item ${isActive ? 'active' : ''}`}
                  onClick={() => onSelect(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <Icon size={22} />
                  <span className="label">{item.shortLabel}</span>
                  {badgeCount > 0 && <span className="glass-bottom-badge">{badgeCount}</span>}
                </button>
              );
            })}
            <div className="glass-more-wrap">
              <button type="button" className={`glass-bottom-item ${moreOpen || activeRoute === 'analytics' || activeRoute === 'settings' ? 'active' : ''}`} onClick={() => setMoreOpen((value) => !value)} aria-expanded={moreOpen} aria-label="More pages">
                <MoreHorizontal size={22} /><span className="label">More</span>
              </button>
              {moreOpen && <div className="glass-more-menu">
                <button type="button" onClick={() => { setMoreOpen(false); onSelect('analytics'); }}><BarChart3 size={18} /> Analytics</button>
                <button type="button" onClick={() => { setMoreOpen(false); onSelect('settings'); }}><Settings size={18} /> Settings</button>
              </div>}
            </div>
          </nav>
        </div>
      </>
    );
  }

  return (
    <aside
      ref={railLight.ref}
      onPointerMove={railLight.onPointerMove}
      onPointerLeave={railLight.onPointerLeave}
      className="glass-nav-rail optical-glass"
      aria-label="Primary sidebar navigation"
    >
      <div className="glass-brand">
        <div className="glass-brand-mark">
          <BrandMark size={22} />
        </div>
        <div className="glass-brand-text">
          <span className="glass-brand-title">MOMENTUM</span>
          <span className="glass-brand-subtitle">Build. Improve. Move Forward.</span>
        </div>
      </div>

      <div className="glass-nav-section-label">Workspace</div>
      <nav className="glass-nav-list">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeRoute === item.id;
          const badgeCount =
            item.id === 'tasks' ? overdueCount : item.id === 'dashboard' ? activeReminderCount : 0;

          return (
            <button
              key={item.id}
              type="button"
              className={`glass-nav-item ${isActive ? 'active' : ''}`}
              onClick={() => onSelect(item.id)}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className="glass-nav-icon">
                <Icon size={21} />
              </span>
              <span>{item.label}</span>
              {badgeCount > 0 && (
                <span className="glass-nav-badge" title={item.id === 'tasks' ? 'Overdue tasks' : 'Active reminders'}>
                  {badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="glass-nav-footer">
        <div className="glass-shortcut-hint">
          <span>Quick switch</span>
          <span className="mono">Alt + 1–6</span>
        </div>
      </div>
    </aside>
  );
}
