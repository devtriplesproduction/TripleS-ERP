'use client';

import { Clock, Wifi } from 'lucide-react';
import { cn } from '@/lib/utils';

export function LateEntryBadge({
  isLateEntry,
  lateByMinutes,
  className,
}: {
  isLateEntry?: boolean | null;
  lateByMinutes?: number | null;
  className?: string;
}) {
  if (!isLateEntry) return null;

  const mins = typeof lateByMinutes === 'number' && lateByMinutes > 0 ? lateByMinutes : 0;

  return (
    <span
      title={mins > 0 ? `Clocked in ${mins} minute${mins === 1 ? '' : 's'} after 10:15 AM IST on Office Wi-Fi` : 'Clocked in after 10:15 AM IST on Office Wi-Fi'}
      className={cn(
        'inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full border whitespace-nowrap shrink-0',
        'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30',
        className
      )}
    >
      Late Entry{mins > 0 ? ` (+${mins}m)` : ''}
    </span>
  );
}

export function ClockInMeta({
  clockInTime,
  isOfficeWifi,
  isLateEntry,
  lateByMinutes,
  compact = false,
}: {
  clockInTime?: string | null;
  isOfficeWifi?: boolean | null;
  isLateEntry?: boolean | null;
  lateByMinutes?: number | null;
  compact?: boolean;
}) {
  if (!clockInTime) {
    return <span className="text-sm text-muted-foreground">—</span>;
  }

  return (
    <div className={cn('flex items-center flex-wrap gap-1.5', compact ? 'text-xs' : 'text-sm')}>
      <span className="inline-flex items-center gap-1 font-medium text-foreground whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        {clockInTime}
      </span>
      {isOfficeWifi && !compact && (
        <span
          title="Detected on Office Wi-Fi"
          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-medium rounded border border-border/70 bg-muted/40 text-muted-foreground whitespace-nowrap"
        >
          <Wifi className="w-2.5 h-2.5" />
          Office
        </span>
      )}
      <LateEntryBadge isLateEntry={isLateEntry} lateByMinutes={lateByMinutes} />
    </div>
  );
}
