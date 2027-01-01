import { useState } from 'react';
import type { FormEvent } from 'react';
import { Code2, Minus, Plus } from 'lucide-react';
import { ProgressBar } from './ProgressBar';
import { useApp } from '@/services/appContext';

export function LeetCodeWidget({ compact = false }: { compact?: boolean }) {
  const { goals, adjustLeetcodeCount, setLeetcodeCount, pushToast } = useApp();
  const lcGoal = goals.find((g) => g.isLeetcodeTracker);
  const [manualInput, setManualInput] = useState('');

  if (!lcGoal) return null;

  const target = Math.max(1, lcGoal.targetValue);
  const current = lcGoal.currentValue;
  const pct = Math.min(100, (current / target) * 100);
  const remaining = Math.max(0, target - current);

  const handleSet = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!manualInput.trim()) return;
    const parsed = Number(manualInput);
    if (!Number.isFinite(parsed) || parsed < 0) {
      pushToast('Invalid count', 'Enter a non-negative number of solved problems.', 'error');
      return;
    }
    await setLeetcodeCount(parsed, 'Manual count update');
    setManualInput('');
  };

  return (
    <div className="surface-card">
      <div className="row-between">
        <div className="row-gap">
          <span className="stat-icon">
            <Code2 size={16} />
          </span>
          <div>
            <div className="card-title">LeetCode Progress</div>
            <div className="card-subtitle">Manual counter · {remaining} remaining to target</div>
          </div>
        </div>
        <span className="badge badge-champagne">Target {target}</span>
      </div>

      <div className="row-between">
        <div>
          <span className="leetcode-big-num">{current}</span>
          <span className="text-muted" style={{ marginLeft: 8, fontSize: '0.9rem' }}>
            / <span className="leetcode-target-num">{target}</span> problems
          </span>
        </div>
        <div className="row-gap">
          <button
            type="button"
            className="btn btn-sm"
            aria-label="Decrease LeetCode count"
            onClick={() => void adjustLeetcodeCount(-1)}
            disabled={current <= 0}
          >
            <Minus size={13} />
          </button>
          <button
            type="button"
            className="btn btn-sm btn-deep"
            onClick={() => void adjustLeetcodeCount(1)}
          >
            <Plus size={13} /> 1
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => void adjustLeetcodeCount(5)}
          >
            <Plus size={13} /> 5
          </button>
        </div>
      </div>

      <ProgressBar value={pct} label="Annual target completion" size="lg" />

      {!compact && (
        <form className="row-gap" onSubmit={(e) => void handleSet(e)}>
          <input
            type="number"
            min={0}
            step={1}
            className="input"
            style={{ width: 132 }}
            placeholder="Set exact total"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            aria-label="Set exact LeetCode solved count"
          />
          <button type="submit" className="btn btn-sm">
            Update Total
          </button>
        </form>
      )}
    </div>
  );
}
