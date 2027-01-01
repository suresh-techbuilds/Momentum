import React from 'react';
import type { Priority } from '@/database/types';

export type BadgeTone = 'neutral' | 'aqua' | 'champagne' | 'danger' | 'info';

export function Badge({
  children,
  tone = 'neutral',
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
}) {
  const cls = tone === 'neutral' ? 'badge' : `badge badge-${tone}`;
  return <span className={cls}>{children}</span>;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const map: Record<Priority, { label: string; tone: BadgeTone }> = {
    critical: { label: 'Critical', tone: 'danger' },
    high: { label: 'High', tone: 'champagne' },
    medium: { label: 'Medium', tone: 'aqua' },
    low: { label: 'Low', tone: 'neutral' },
  };
  const cfg = map[priority];
  return <Badge tone={cfg.tone}>{cfg.label}</Badge>;
}
