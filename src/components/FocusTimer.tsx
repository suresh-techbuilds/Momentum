import { useEffect, useState } from 'react';
import { Check, Pause, Play, RotateCcw } from 'lucide-react';
import { useApp } from '@/services/appContext';

export function FocusTimer() {
  const { settings, logFocusSession, goals, pushToast } = useApp();
  const initialMins = Math.max(1, settings.defaultFocusMinutes || 45);
  const [plannedMinutes, setPlannedMinutes] = useState(initialMins);
  const [remainingSeconds, setRemainingSeconds] = useState(initialMins * 60);
  const [running, setRunning] = useState(false);
  const [label, setLabel] = useState('Split Study Session');
  const [goalId, setGoalId] = useState('');
  const [startedAt, setStartedAt] = useState<string | null>(null);

  useEffect(() => {
    if (!running && !startedAt) {
      const next = Math.max(1, settings.defaultFocusMinutes || 45);
      setPlannedMinutes(next);
      setRemainingSeconds(next * 60);
    }
  }, [running, settings.defaultFocusMinutes, startedAt]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (running && remainingSeconds === 0) {
      setRunning(false);
      pushToast('Focus session complete', `"${label}" finished. Click Log to save it.`, 'success');
    }
  }, [label, pushToast, remainingSeconds, running]);

  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  const elapsedSeconds = Math.max(0, plannedMinutes * 60 - remainingSeconds);
  const elapsedPercent = Math.min(100, (elapsedSeconds / Math.max(1, plannedMinutes * 60)) * 100);
  const activeGoals = goals.filter((g) => g.status !== 'archived');

  const toggleStart = () => {
    if (!running && remainingSeconds === 0) {
      setRemainingSeconds(plannedMinutes * 60);
      setStartedAt(new Date().toISOString());
      setRunning(true);
      return;
    }
    if (!running && !startedAt) {
      setStartedAt(new Date().toISOString());
    }
    setRunning((r) => !r);
  };

  const reset = () => {
    setRunning(false);
    setStartedAt(null);
    setRemainingSeconds(plannedMinutes * 60);
  };

  const completeAndSave = async () => {
    const actualMinutes = Math.max(1, Math.round(elapsedSeconds / 60) || plannedMinutes);
    const matchedGoal = goals.find((g) => g.id === goalId);
    await logFocusSession({
      label,
      plannedMinutes,
      actualMinutes,
      goalId: matchedGoal?.id ?? null,
      categoryId: matchedGoal?.categoryId ?? null,
      startedAt: startedAt ?? new Date().toISOString(),
    });
    reset();
  };

  return (
    <div className="stack-sm">
      <div className="timer-display">
        {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
      </div>

      <div className="progress-track sm">
        <div className="progress-fill" style={{ width: `${elapsedPercent}%` }} />
      </div>

      <input
        type="text"
        className="input"
        style={{ minHeight: 34, fontSize: '0.78rem' }}
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="Session focus label"
        aria-label="Focus session label"
      />

      <div className="row-gap" style={{ justifyContent: 'space-between' }}>
        <select
          className="select"
          style={{ minHeight: 32, flex: 1, fontSize: '0.76rem' }}
          value={plannedMinutes}
          disabled={running}
          onChange={(e) => {
            const next = Number(e.target.value);
            setPlannedMinutes(next);
            setRemainingSeconds(next * 60);
            setStartedAt(null);
          }}
          aria-label="Timer duration in minutes"
        >
          {![25, 45, 60, 90].includes(plannedMinutes) && (
            <option value={plannedMinutes}>{plannedMinutes} min</option>
          )}
          <option value={25}>25 min</option>
          <option value={45}>45 min</option>
          <option value={60}>60 min</option>
          <option value={90}>90 min</option>
        </select>
        <select
          className="select"
          style={{ minHeight: 32, flex: 1, fontSize: '0.76rem' }}
          value={goalId}
          onChange={(e) => setGoalId(e.target.value)}
          aria-label="Link focus session to goal"
        >
          <option value="">No goal link</option>
          {activeGoals.map((g) => (
            <option key={g.id} value={g.id}>
              {g.title}
            </option>
          ))}
        </select>
      </div>

      <div className="row-gap" style={{ justifyContent: 'center', marginTop: 2 }}>
        <button type="button" className="btn btn-primary btn-sm" onClick={toggleStart}>
          {running ? <Pause size={13} /> : <Play size={13} />}
          {running ? 'Pause' : 'Start'}
        </button>
        <button type="button" className="btn btn-sm" onClick={reset} aria-label="Reset focus timer">
          <RotateCcw size={13} />
        </button>
        <button
          type="button"
          className="btn btn-deep btn-sm"
          onClick={() => void completeAndSave()}
          title="Save completed session to database"
        >
          <Check size={13} /> Log
        </button>
      </div>
    </div>
  );
}
