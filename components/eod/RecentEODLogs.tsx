// @ts-nocheck
'use client';

import { useState } from 'react';
import { CheckCircle2, Clock, History, FileText, User, Calendar, MapPin, AlertTriangle, X, Eye, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Pagination } from '@/components/ui/pagination';
import { useUrlPagination } from '@/hooks/useUrlPagination';
import Link from 'next/link';
import { formatWorkedTime, formatCanonicalDuration } from '@/lib/utils/time';
import { formatDate } from '@/lib/utils/date';
import { EodCard } from './EodCard';
import { LateEntryBadge, ClockInMeta } from './LateEntryBadge';

type EODLog = {
  id: string;
  report_date: string;
  tasks_accomplished: string;
  office_hours: number;
  location: string;
  blockers?: string;
  status: string;
  tomorrows_plan?: string;
  role_context?: string;
  rejection_reason?: string;
  clock_in_time?: string | null;
  clock_in_iso?: string | null;
  is_office_wifi?: boolean;
  is_late_entry?: boolean;
  late_by_minutes?: number;
};

type UserInfo = {
  first_name: string;
  last_name: string;
  employee_id?: string;
};

export function RecentEODLogs({ history, user }: { history: EODLog[]; user: UserInfo }) {
  const { page, pageSize, setPage, setPageSize } = useUrlPagination({
    defaultPageSize: 10,
    total: history?.length || 0,
  });
  const currentItems = history?.slice((page - 1) * pageSize, page * pageSize) || [];

  return (
    <>
      <div className="bg-card text-card-foreground rounded-2xl shadow-sm border border-border overflow-hidden flex flex-col min-h-[400px]">
        <div className="p-5 flex items-center justify-between border-b border-border">
          <h2 className="text-xl font-bold text-foreground">Submission History</h2>
          <span className="text-sm text-muted-foreground font-medium">Recent Activity</span>
        </div>

        <div className="p-5 flex flex-col gap-2">
          {history?.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 opacity-80">
              <History className="w-8 h-8 text-muted-foreground mb-2" />
              <p className="text-sm font-medium text-muted-foreground">No recent logs</p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto pb-1">
                <div className="min-w-[820px] flex flex-col gap-2">
                  {/* Column Header */}
                  <div className="grid grid-cols-[115px_100px_minmax(135px,1fr)_minmax(150px,1.1fr)_minmax(125px,0.9fr)_105px_46px] items-center px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground bg-muted/20 border border-border/50 rounded-xl">
                    <div>Date</div>
                    <div>Day</div>
                    <div>Clock In</div>
                    <div>Tasks Completed</div>
                    <div>Hours Logged</div>
                    <div>Status</div>
                    <div className="text-right sr-only">Action</div>
                  </div>

                  {/* Rows */}
                  {currentItems.map((eod) => (
                    <HistoryRow key={eod.id} eod={eod} />
                  ))}
                </div>
              </div>

              <Pagination
                total={history?.length || 0}
                page={page}
                pageSize={pageSize}
                defaultPageSize={10}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
                itemLabel="logs"
                className="mt-2"
              />
            </>
          )}
        </div>
      </div>
    </>
  );
}

function HistoryRow({ eod }: { eod: EODLog }) {
  const [expanded, setExpanded] = useState(false);

  // Date parsing
  const dateStr = formatDate(eod.report_date);
  const [y, m, d] = (eod.report_date || '').split('T')[0].split('-');
  const dateObj = new Date(Number(y), Number(m) - 1, Number(d));
  const dayStr = dateObj.toLocaleDateString('en-US', { weekday: 'long' });

  // Tasks
  const taskCount = eod.tasks_accomplished
    ? eod.tasks_accomplished.split('\n').filter((t) => t.trim().length > 0).length
    : 0;
  
  // Format hours
  const hoursStr = formatCanonicalDuration(Number(eod.office_hours || 0));

  // Status Colors
  let statusBadgeClasses = "bg-muted text-foreground border-border";
  if (eod.status === 'Approved' || eod.status === 'APPROVED') {
    statusBadgeClasses = "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20";
  } else if (eod.status === 'Submitted' || eod.status === 'Pending' || eod.status === 'SUBMITTED' || eod.status === 'PENDING') {
    statusBadgeClasses = "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20";
  } else if (eod.status === 'Rejected' || eod.status === 'REJECTED') {
    statusBadgeClasses = "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20";
  }

  // Activity Dot Color
  let dotColor = "bg-muted-foreground";
  if (eod.status === 'Approved' || eod.status === 'APPROVED') dotColor = "bg-emerald-500";
  else if (eod.status === 'Submitted' || eod.status === 'Pending' || eod.status === 'SUBMITTED' || eod.status === 'PENDING') dotColor = "bg-blue-400";
  else if (eod.status === 'Rejected' || eod.status === 'REJECTED') dotColor = "bg-rose-500";

  return (
    <div className={`bg-card border rounded-xl overflow-hidden transition-all duration-200 ${expanded ? 'border-border shadow-sm' : 'border-border hover:border-border/80'}`}>
      {/* Compact Row */}
      <div 
        className="grid grid-cols-[115px_100px_minmax(135px,1fr)_minmax(150px,1.1fr)_minmax(125px,0.9fr)_105px_46px] items-center px-4 py-3.5 cursor-pointer hover:bg-muted/30 transition-colors select-none"
        onClick={() => setExpanded(!expanded)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setExpanded(!expanded);
          }
        }}
        aria-expanded={expanded}
      >
        {/* Column 1: Date */}
        <div className="text-sm font-medium text-muted-foreground">
          {dateStr}
        </div>

        {/* Column 2: Day */}
        <div className="text-sm font-semibold text-foreground">
          {dayStr}
        </div>

        {/* Column 3: Clock In */}
        <div className="flex items-center gap-1.5 flex-wrap pr-2">
          {eod.clock_in_time ? (
            <>
              <span className="text-sm font-medium text-foreground whitespace-nowrap">{eod.clock_in_time}</span>
              <LateEntryBadge isLateEntry={eod.is_late_entry} lateByMinutes={eod.late_by_minutes} />
            </>
          ) : (
            <span className="text-sm text-muted-foreground">—</span>
          )}
        </div>

        {/* Column 4: Tasks Completed */}
        <div className="text-sm text-muted-foreground">
          {taskCount} {taskCount === 1 ? 'task' : 'tasks'} completed
        </div>

        {/* Column 4: Hours Logged */}
        <div className="text-sm font-medium text-foreground">
          {hoursStr} logged
        </div>

        {/* Column 5: Status */}
        <div className="flex items-center">
          <div className={`text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded border ${statusBadgeClasses}`}>
            {eod.status.toUpperCase()}
          </div>
        </div>

        {/* Column 6: Activity Dot & Expand Chevron */}
        <div className="flex items-center justify-end gap-3 pr-1">
          <div className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
          <ChevronDown
            className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
          />
        </div>
      </div>

      {/* Expanded Details */}
      {expanded && (
        <div className="border-t border-border p-4 sm:p-5 bg-muted/10">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-3">Tasks Completed</div>
              <div className="space-y-2">
                {eod.tasks_accomplished?.split('\n').filter(t => t.trim().length > 0).map((task, i) => {
                  let cleanTask = task.trim();
                  if (cleanTask.startsWith('-')) cleanTask = cleanTask.substring(1).trim();
                  else if (cleanTask.startsWith('•')) cleanTask = cleanTask.substring(1).trim();
                  return (
                    <div key={i} className="text-sm text-foreground flex items-start gap-2">
                      <span className="text-primary mt-0.5">•</span>
                      <span>{cleanTask}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            
            <div className="space-y-6">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-2">Clock In</div>
                <ClockInMeta
                  clockInTime={eod.clock_in_time}
                  isOfficeWifi={eod.is_office_wifi}
                  isLateEntry={eod.is_late_entry}
                  lateByMinutes={eod.late_by_minutes}
                />
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-3">Blockers</div>
                <div className="text-sm text-foreground whitespace-pre-wrap">
                  {eod.blockers && eod.blockers.toLowerCase() !== 'no' && eod.blockers.toLowerCase() !== 'none' ? eod.blockers : 'None'}
                </div>
              </div>
              
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-3">Tomorrow's Plan</div>
                <div className="text-sm text-foreground whitespace-pre-wrap">
                  {eod.tomorrows_plan ? (
                    <div className="space-y-2">
                      {eod.tomorrows_plan.split('\n').filter((t: string) => t.trim().length > 0).map((task: string, i: number) => {
                        let cleanTask = task.trim();
                        if (cleanTask.startsWith('-')) cleanTask = cleanTask.substring(1).trim();
                        else if (cleanTask.startsWith('•')) cleanTask = cleanTask.substring(1).trim();
                        return (
                          <div key={i} className="flex items-start gap-2">
                            <span className="text-primary mt-0.5">•</span>
                            <span>{cleanTask}</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    'No plan provided'
                  )}
                </div>
              </div>

              {eod.rejection_reason && (
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rose-500 mb-3">Review Note</div>
                  <div className="text-sm text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 p-3 rounded-lg whitespace-pre-wrap">
                    {eod.rejection_reason}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
