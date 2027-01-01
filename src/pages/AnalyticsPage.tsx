import { useMemo, useState } from 'react';
import { BarChart3, CheckCircle2, Code2, Target, Timer, Trash2 } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState, StatCard } from '@/components';
import {
  buildCategoryDistribution,
  buildLeetcodeHistorySeries,
  buildMonthlyCompletionSeries,
  buildProductivityTrend,
  buildTopGoalsProgress,
  buildWeeklyCompletionSeries,
  computeCompletionStats,
} from '@/modules/analytics/analyticsLogic';
import { summarizeGoalsOverall } from '@/modules/goals/goalLogic';
import { useApp } from '@/services/appContext';
import { formatDateTimeLabel } from '@/services/dateService';

const TOOLTIP_STYLE = {
  backgroundColor: '#192426',
  border: '1px solid rgba(190, 235, 225, 0.22)',
  borderRadius: '10px',
  color: '#E8F0EE',
  fontSize: '0.78rem',
};

export function AnalyticsPage() {
  const {
    categories,
    goals,
    tasks,
    completions,
    focusSessions,
    settings,
    todayStr,
    deleteFocusSession,
    pushToast,
  } = useApp();

  const [trendDays, setTrendDays] = useState<14 | 30>(14);
  const currentYear = Number(todayStr.slice(0, 4)) || 2027;

  const goalSummary = useMemo(() => summarizeGoalsOverall(goals), [goals]);
  const taskStats = useMemo(
    () => computeCompletionStats(tasks, focusSessions, todayStr, settings.timezone),
    [focusSessions, settings.timezone, tasks, todayStr]
  );

  const weekly = useMemo(
    () => buildWeeklyCompletionSeries(completions, focusSessions, todayStr, settings.timezone),
    [completions, focusSessions, settings.timezone, todayStr]
  );
  const monthly = useMemo(
    () => buildMonthlyCompletionSeries(completions, focusSessions, currentYear, settings.timezone),
    [completions, currentYear, focusSessions, settings.timezone]
  );
  const trend = useMemo(
    () => buildProductivityTrend(completions, todayStr, trendDays),
    [completions, todayStr, trendDays]
  );
  const catDist = useMemo(
    () => buildCategoryDistribution(categories, goals, completions),
    [categories, completions, goals]
  );
  const topGoals = useMemo(
    () => buildTopGoalsProgress(goals, categories, 10),
    [categories, goals]
  );
  const lcHistory = useMemo(
    () => buildLeetcodeHistorySeries(completions),
    [completions]
  );

  const lcGoal = goals.find((g) => g.isLeetcodeTracker);
  const recentSessions = useMemo(
    () => [...focusSessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 12),
    [focusSessions]
  );

  return (
    <div className="stack-md">
      <div className="page-header">
        <div className="page-header-copy">
          <span className="page-eyebrow">Data &amp; Momentum Telemetry</span>
          <h1>Analytics &amp; Insights</h1>
          <p className="page-subtitle">
            All metrics are calculated directly from your local completion records, goals, and logged focus sessions.
          </p>
        </div>
        <div className="page-actions">
          <div className="segmented" role="tablist" aria-label="Trend window">
            <button
              type="button"
              role="tab"
              aria-selected={trendDays === 14}
              className={trendDays === 14 ? 'active' : ''}
              onClick={() => setTrendDays(14)}
            >
              14 Days
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={trendDays === 30}
              className={trendDays === 30 ? 'active' : ''}
              onClick={() => setTrendDays(30)}
            >
              30 Days
            </button>
          </div>
        </div>
      </div>

      <div className="stats-grid">
        <StatCard
          label="Avg Goal Progress"
          value={`${goalSummary.averageProgress}%`}
          meta={`${goalSummary.completed} completed of ${goalSummary.total}`}
          icon={<Target size={16} />}
        />
        <StatCard
          label="Task Completion"
          value={`${taskStats.completionRate}%`}
          meta={`${taskStats.completedTasks} / ${taskStats.totalTasks} non-cancelled`}
          icon={<CheckCircle2 size={16} />}
        />
        <StatCard
          label="Total Focus Time"
          value={`${(taskStats.totalFocusMinutes / 60).toFixed(1)}h`}
          meta={`${taskStats.focusSessionsCount} completed sessions`}
          icon={<Timer size={16} />}
          tone="champagne"
        />
        <StatCard
          label="LeetCode Logged"
          value={lcGoal ? `${lcGoal.currentValue} / ${lcGoal.targetValue}` : '—'}
          meta={lcHistory.length > 0 ? `${lcHistory.length} active logging day(s)` : 'No logs recorded yet'}
          icon={<Code2 size={16} />}
          tone="neutral"
        />
      </div>

      <div className="grid-2">
        <div className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">Weekly Execution &amp; Focus</div>
              <div className="card-subtitle">Last 7 days ({settings.timezone})</div>
            </div>
          </div>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weekly} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="rgba(190,235,225,0.08)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#889D98', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#889D98', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '0.75rem', color: '#A9B9B5' }} />
                <Bar dataKey="completedTasks" name="Tasks Completed" fill="#70CFC5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="focusMinutes" name="Focus Minutes" fill="#D6C49A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">Productivity Trend ({trendDays} Days)</div>
              <div className="card-subtitle">Completed tasks &amp; milestones per day</div>
            </div>
          </div>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trend} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#70CFC5" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#70CFC5" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(190,235,225,0.08)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#889D98', fontSize: 10 }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                <YAxis tick={{ fill: '#889D98', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Area
                  type="monotone"
                  dataKey="completedTasks"
                  name="Completions"
                  stroke="#70CFC5"
                  strokeWidth={2}
                  fill="url(#trend-fill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">Monthly Overview ({currentYear})</div>
              <div className="card-subtitle">Tasks completed &amp; focus hours</div>
            </div>
          </div>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="rgba(190,235,225,0.08)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#889D98', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#889D98', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '0.75rem', color: '#A9B9B5' }} />
                <Bar dataKey="completedTasks" name="Tasks Done" fill="#70CFC5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="focusHours" name="Focus Hours" fill="#397E79" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">Category Breakdown</div>
              <div className="card-subtitle">Average goal progress % per category</div>
            </div>
          </div>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={catDist} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 0 }}>
                <CartesianGrid stroke="rgba(190,235,225,0.08)" strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} tick={{ fill: '#889D98', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={130}
                  tick={{ fill: '#A9B9B5', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="avgProgress" name="Avg Progress %" fill="#9ADFD5" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">LeetCode Cumulative Trajectory</div>
              <div className="card-subtitle">Manual counter increments logged over time</div>
            </div>
          </div>
          {lcHistory.length === 0 ? (
            <EmptyState
              icon={<Code2 size={18} />}
              title="No LeetCode logs yet"
              description="Use +1, +5, or Set Exact Total on the Dashboard or Goals LeetCode widget to build your progression curve."
            />
          ) : (
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={lcHistory} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid stroke="rgba(190,235,225,0.08)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: '#889D98', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#889D98', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Line type="monotone" dataKey="cumulative" name="Cumulative Solved" stroke="#D6C49A" strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="surface-card">
          <div className="card-header">
            <div>
              <div className="card-title">Top Goals Snapshot</div>
              <div className="card-subtitle">Highest progress active goals</div>
            </div>
            <BarChart3 size={16} color="var(--accent-primary)" />
          </div>
          {topGoals.length === 0 ? (
            <EmptyState icon={<Target size={18} />} title="No active goals" description="Add goals to view progress rankings." />
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Goal</th>
                    <th>Category</th>
                    <th>Progress</th>
                  </tr>
                </thead>
                <tbody>
                  {topGoals.map((g) => (
                    <tr key={g.id}>
                      <td>{g.title}</td>
                      <td className="text-secondary">{g.category}</td>
                      <td className="mono text-aqua">{g.progress}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="surface-card">
        <div className="card-header">
          <div>
            <div className="card-title">Recent Focus Sessions</div>
            <div className="card-subtitle">Logged via the context panel timer</div>
          </div>
        </div>
        {recentSessions.length === 0 ? (
          <EmptyState
            icon={<Timer size={18} />}
            title="No focus sessions recorded"
            description="Start the Focus Timer in the right-hand context panel and click Log to record deep work sessions."
          />
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Session</th>
                  <th>Started</th>
                  <th>Planned</th>
                  <th>Actual</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {recentSessions.map((f) => (
                  <tr key={f.id}>
                    <td>{f.label}</td>
                    <td className="text-secondary">{formatDateTimeLabel(f.startedAt, settings.timezone)}</td>
                    <td className="mono">{f.plannedMinutes}m</td>
                    <td className="mono text-aqua">{f.actualMinutes}m</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm"
                        aria-label={`Delete focus session ${f.label}`}
                        onClick={() => {
                          void deleteFocusSession(f.id);
                          pushToast('Session removed', f.label, 'warning');
                        }}
                      >
                        <Trash2 size={13} color="var(--accent-danger)" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
