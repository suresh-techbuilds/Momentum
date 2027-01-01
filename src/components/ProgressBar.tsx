export function ProgressBar({
  value,
  label,
  size = 'md',
  tone = 'aqua',
  showValue = true,
}: {
  value: number;
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'aqua' | 'champagne' | 'danger';
  showValue?: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const trackCls = size === 'md' ? 'progress-track' : `progress-track ${size}`;
  const fillCls = tone === 'aqua' ? 'progress-fill' : `progress-fill ${tone}`;

  return (
    <div className="progress-wrap">
      {(label || showValue) && (
        <div className="progress-header">
          <span>{label ?? ''}</span>
          {showValue && <span>{clamped.toFixed(clamped % 1 === 0 ? 0 : 1)}%</span>}
        </div>
      )}
      <div className={trackCls} role="progressbar" aria-valuenow={Math.round(clamped)} aria-valuemin={0} aria-valuemax={100}>
        <div className={fillCls} style={{ width: `${clamped}%` }} />
      </div>
    </div>
  );
}
