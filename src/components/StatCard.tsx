import React from 'react';

export function StatCard({
  label,
  value,
  meta,
  icon,
  tone = 'aqua',
  onClick,
}: {
  label: string;
  value: string | number;
  meta?: string;
  icon: React.ReactNode;
  tone?: 'aqua' | 'neutral' | 'champagne' | 'danger';
  onClick?: () => void;
}) {
  const iconCls = tone === 'aqua' ? 'stat-icon' : `stat-icon ${tone}`;
  const content = (
    <>
      <div className="stat-card-top">
        <span className="stat-label">{label}</span>
        <span className={iconCls} aria-hidden="true">
          {icon}
        </span>
      </div>
      <div className="stat-value">{value}</div>
      {meta && <div className="stat-meta">{meta}</div>}
    </>
  );
  return onClick ? (
    <button type="button" className="stat-card stat-card-button" onClick={onClick} aria-label={`${label}: ${value}. Open details.`}>
      {content}
    </button>
  ) : (
    <div className="stat-card">{content}</div>
  );
}
