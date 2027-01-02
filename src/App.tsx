import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import {
  ContextPanel,
  ErrorBoundary,
  GlassNav,
  LoadingState,
  ToastContainer,
} from '@/components';
import type { NavRoute } from '@/database/types';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import {
  AnalyticsPage,
  CalendarPage,
  DashboardPage,
  GoalsPage,
  SettingsPage,
  TasksPage,
} from '@/pages';
import { AppProvider, useApp } from '@/services/appContext';
import { WelcomePage } from '@/pages/WelcomePage';
import { AuthProvider, useAuth } from '@/services/authContext';
import { AuthPage } from '@/pages/AuthPage';

function AppShell() {
  const { session } = useAuth();
  const googleName = session?.user.user_metadata?.full_name?.trim() || session?.user.user_metadata?.name?.trim();
  const [savedName, setSavedName] = useState(() => {
    try { return window.localStorage.getItem('momentum.profile.displayName.v1')?.trim() ?? ''; }
    catch { return ''; }
  });
  const displayName = googleName || savedName;
  const { ready, loadError, settings, fallbackNotice, createTask, createGoal, addMilestone, categories, goals, todayStr, pushToast } = useApp();
  const [route, setRoute] = useState<NavRoute>('dashboard');
  const [taskToEditId, setTaskToEditId] = useState<string | null>(null);
  const [welcomeComplete, setWelcomeComplete] = useState(() => {
    try { return window.localStorage.getItem('momentum.welcome.v2') === 'complete'; }
    catch { return false; }
  });

  useEffect(() => {
    const replayWelcome = () => {
      try { window.localStorage.removeItem('momentum.welcome.v2'); } catch { /* Session replay still works. */ }
      setWelcomeComplete(false);
    };
    window.addEventListener('momentum:show-welcome', replayWelcome);
    return () => window.removeEventListener('momentum:show-welcome', replayWelcome);
  }, []);

  const finishWelcome = (name?: string) => {
    const nextName = (googleName || name || savedName).trim();
    if (nextName) {
      setSavedName(nextName);
      try { window.localStorage.setItem('momentum.profile.displayName.v1', nextName); } catch { /* Keep this session usable if storage is restricted. */ }
    }
    try { window.localStorage.setItem('momentum.welcome.v2', 'complete'); } catch { /* Keep this session usable if storage is restricted. */ }
    setWelcomeComplete(true);
  };
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddTitle, setQuickAddTitle] = useState('');
  const [quickAddType, setQuickAddType] = useState<'task' | 'goal' | 'milestone'>('task');
  const [quickAddGoalId, setQuickAddGoalId] = useState('');
  const [quickAddCategoryId, setQuickAddCategoryId] = useState('');
  const [quickAddSaving, setQuickAddSaving] = useState(false);
  const isMobile = useMediaQuery('(max-width: 780px)');
  const showDesktopContext = !isMobile && settings.showContextPanel;

  const handleNavigate = useCallback((next: NavRoute) => {
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOpenTask = useCallback((taskId: string) => {
    setTaskToEditId(taskId);
    setRoute('tasks');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useKeyboardShortcuts(handleNavigate);

  const handleGlobalQuickAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = quickAddTitle.trim();
    if (title.length < 2) return;
    setQuickAddSaving(true);
    try {
      if (quickAddType === 'task') {
        await createTask({ title, dueDate: todayStr, priority: 'medium', recurrenceRule: 'none' });
      } else if (quickAddType === 'goal') {
        const categoryId = quickAddCategoryId || categories[0]?.id;
        if (!categoryId) throw new Error('Create a category before adding a goal.');
        await createGoal({ title, categoryId });
      } else {
        if (!quickAddGoalId) throw new Error('Choose a goal for this milestone.');
        await addMilestone({ title, goalId: quickAddGoalId });
      }
      setQuickAddTitle('');
      setQuickAddOpen(false);
      pushToast(`${quickAddType[0].toUpperCase() + quickAddType.slice(1)} added`, title, 'success');
    } catch (error) {
      pushToast('Could not add task', error instanceof Error ? error.message : 'Please try again.', 'error');
    } finally {
      setQuickAddSaving(false);
    }
  };

  if (!ready) {
    return (
      <div className="app-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <LoadingState message="Initializing MOMENTUM local workspace…" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div style={{ padding: 24, maxWidth: 560, margin: '64px auto' }}>
        <div className="surface-card">
          <h2>Database Initialization Error</h2>
          <p className="text-secondary text-sm">{loadError}</p>
          <div>
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!welcomeComplete) return <WelcomePage displayName={displayName || undefined} onContinue={finishWelcome} />;

  return (
    <div className="app-shell">
      <GlassNav activeRoute={route} onSelect={handleNavigate} isMobile={isMobile} />

      <main className="app-workspace">
        {fallbackNotice && route !== 'settings' && (
          <div className="notice-banner champagne" role="status">
            {fallbackNotice}
          </div>
        )}
        {route === 'dashboard' && <DashboardPage onNavigate={handleNavigate} displayName={displayName || undefined} />}
        {route === 'goals' && <GoalsPage />}
        {route === 'tasks' && <TasksPage focusTaskId={taskToEditId} onFocusTaskHandled={() => setTaskToEditId(null)} />}
        {route === 'calendar' && <CalendarPage onOpenTask={handleOpenTask} />}
        {route === 'analytics' && <AnalyticsPage />}
        {route === 'settings' && <SettingsPage />}
      </main>

      <button className="momentum-global-add" type="button" aria-label="Quick add task" title="Quick add task" onClick={() => { setQuickAddType('task'); setQuickAddOpen(true); }}><Plus size={25} strokeWidth={2.4} /></button>
      {quickAddOpen && <div className="momentum-quickadd-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setQuickAddOpen(false); }}>
        <form className="momentum-quickadd-sheet" onSubmit={(event) => void handleGlobalQuickAdd(event)} role="dialog" aria-modal="true" aria-labelledby="momentum-quickadd-title">
          <div className="momentum-quickadd-heading"><div><span className="page-eyebrow">QUICK CAPTURE</span><h2 id="momentum-quickadd-title">Add {quickAddType}</h2></div><button type="button" className="btn btn-ghost btn-icon" aria-label="Close quick add" onClick={() => setQuickAddOpen(false)}><X size={19} /></button></div>
          <div className="momentum-quickadd-types" role="group" aria-label="Choose what to add">
            <button type="button" className={quickAddType === 'task' ? 'active' : ''} onClick={() => setQuickAddType('task')}>Task</button>
            <button type="button" className={quickAddType === 'goal' ? 'active' : ''} onClick={() => setQuickAddType('goal')}>Goal</button>
            <button type="button" className={quickAddType === 'milestone' ? 'active' : ''} onClick={() => setQuickAddType('milestone')}>Milestone</button>
          </div>
          <input autoFocus className="input momentum-quickadd-input" placeholder={quickAddType === 'task' ? 'What needs to get done?' : quickAddType === 'goal' ? 'What do you want to achieve?' : 'Name this milestone'} value={quickAddTitle} onChange={(event) => setQuickAddTitle(event.target.value)} aria-label={quickAddType + ' title'} />
          {quickAddType === 'goal' && <select className="select momentum-quickadd-select" value={quickAddCategoryId || categories[0]?.id || ''} onChange={(event) => setQuickAddCategoryId(event.target.value)} aria-label="Goal category">{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>}
          {quickAddType === 'milestone' && <select className="select momentum-quickadd-select" value={quickAddGoalId} onChange={(event) => setQuickAddGoalId(event.target.value)} aria-label="Milestone goal"><option value="">Choose a goal</option>{goals.filter((goal) => goal.status !== 'archived').map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}</select>}
          <div className="momentum-quickadd-actions"><span className="text-muted text-xs">{quickAddType === 'task' ? 'Due today · Medium priority' : quickAddType === 'goal' ? 'Added to Goals' : 'Linked to selected goal'}</span><button type="submit" className="btn btn-primary" disabled={quickAddSaving || quickAddTitle.trim().length < 2 || (quickAddType === 'milestone' && !quickAddGoalId)}>{quickAddSaving ? 'Adding…' : 'Add ' + quickAddType}</button></div>
        </form>
      </div>}
      {showDesktopContext && <ContextPanel />}
      <ToastContainer />
    </div>
  );
}

function AuthenticatedApp() {
  const { session, loading } = useAuth();
  if (loading && !session) return <div className="app-shell" style={{ alignItems: 'center', justifyContent: 'center' }}><LoadingState message="Connecting to your MOMENTUM account…" /></div>;
  if (!session) return <AuthPage />;
  return <AppProvider key={session.user.id} userId={session.user.id}><AppShell /></AppProvider>;
}

export function App() {
  return <ErrorBoundary><AuthProvider><AuthenticatedApp /></AuthProvider></ErrorBoundary>;
}

export default App;
