'use client'

import React, { useState, useMemo, useEffect } from 'react'
import { ProjectActivity, ProjectTeamMemberStats } from '@/types/project-management'
import { Dropdown } from '@/components/ui/Dropdown'
import { Pagination } from '@/components/ui/pagination'
import {
  Activity,
  PlusCircle,
  UserCheck,
  CheckCircle2,
  MessageSquare,
  Clock,
  ArrowRightLeft,
  Calendar,
  Users,
} from 'lucide-react'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'

dayjs.extend(relativeTime)

interface ProjectActivityTabProps {
  activities: ProjectActivity[]
  teamStats?: ProjectTeamMemberStats[]
}

export function ProjectActivityTab({ activities, teamStats = [] }: ProjectActivityTabProps) {
  const [selectedMember, setSelectedMember] = useState<string>('ALL')
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(6)

  // Compute distinct team members and their activity counts
  const memberOptions = useMemo(() => {
    const memberMap = new Map<string, { id: string; name: string }>()

    // Add members from teamStats
    teamStats.forEach((m) => {
      if (m.userId) {
        memberMap.set(m.userId, { id: m.userId, name: m.name })
      }
    })

    // Add any actors from activities
    activities.forEach((act) => {
      const uId = act.user_id || act.user_profile?.id
      if (uId && !memberMap.has(uId)) {
        const name = act.user_profile
          ? `${act.user_profile.first_name || ''} ${act.user_profile.last_name || ''}`.trim()
          : 'Team Member'
        memberMap.set(uId, { id: uId, name: name || 'Team Member' })
      }
    })

    // Count activities per member
    const counts: Record<string, number> = {}
    let systemCount = 0

    activities.forEach((act) => {
      const uId = act.user_id || act.user_profile?.id
      if (uId) {
        counts[uId] = (counts[uId] || 0) + 1
      } else {
        systemCount++
      }
    })

    const options = [
      {
        value: 'ALL',
        label: `All Team Members (${activities.length})`,
      },
    ]

    Array.from(memberMap.values())
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach((m) => {
        const count = counts[m.id] || 0
        options.push({
          value: m.id,
          label: `${m.name} (${count})`,
        })
      })

    if (systemCount > 0) {
      options.push({
        value: 'SYSTEM',
        label: `System / Other (${systemCount})`,
      })
    }

    return options
  }, [activities, teamStats])

  // Filter activities by selected member
  const filteredActivities = useMemo(() => {
    if (selectedMember === 'ALL') return activities
    if (selectedMember === 'SYSTEM') {
      return activities.filter((act) => !act.user_id && !act.user_profile?.id)
    }
    return activities.filter((act) => {
      const uId = act.user_id || act.user_profile?.id
      return uId === selectedMember
    })
  }, [activities, selectedMember])

  const totalPages = Math.max(1, Math.ceil(filteredActivities.length / pageSize))

  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(1)
    }
  }, [filteredActivities.length, totalPages, currentPage])

  const paginatedActivities = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize
    return filteredActivities.slice(startIndex, startIndex + pageSize)
  }, [filteredActivities, currentPage, pageSize])

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'PROJECT_CREATED':
        return <PlusCircle className="h-4 w-4 text-foreground" />
      case 'TASK_CREATED':
        return <PlusCircle className="h-4 w-4 text-foreground" />
      case 'TASK_ASSIGNED':
      case 'TASK_REASSIGNED':
        return <UserCheck className="h-4 w-4 text-foreground" />
      case 'TASK_STATUS_CHANGED':
        return <ArrowRightLeft className="h-4 w-4 text-foreground" />
      case 'TASK_COMPLETED':
        return <CheckCircle2 className="h-4 w-4 text-foreground" />
      case 'TASK_COMMENT_ADDED':
        return <MessageSquare className="h-4 w-4 text-foreground" />
      case 'DEADLINE_CHANGED':
        return <Calendar className="h-4 w-4 text-foreground" />
      default:
        return <Activity className="h-4 w-4 text-foreground" />
    }
  }

  const formatActivityText = (act: ProjectActivity) => {
    const details = act.details || {}
    const actor =
      act.user_profile
        ? `${act.user_profile.first_name || ''} ${act.user_profile.last_name || ''}`.trim()
        : 'Team Member'

    switch (act.activity_type) {
      case 'PROJECT_CREATED':
        return `${actor} created the project "${details.project_name || 'Project'}" for client "${details.client_name || 'Client'}".`
      case 'TASK_CREATED':
        return `${actor} created task "${details.task_title || 'Task'}" (${details.task_id_display || ''}).`
      case 'TASK_ASSIGNED':
        return `${actor} assigned ${details.assigned_count || 1} team member(s) to "${details.task_title || 'Task'}".`
      case 'TASK_REASSIGNED':
        return `${actor} updated assignees for "${details.task_title || 'Task'}".`
      case 'TASK_STATUS_CHANGED':
        return `"${details.task_title || 'Task'}" status moved from ${details.old_status} to ${details.new_status}.`
      case 'TASK_COMPLETED':
        return `Task "${details.task_title || 'Task'}" was marked as completed.`
      case 'TASK_COMMENT_ADDED':
        return `${actor} commented on "${details.task_title || 'Task'}".`
      case 'PROJECT_UPDATED':
        return `${actor} updated project settings.`
      default:
        return `${actor} performed an update.`
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h3 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
          <span>Project Activity</span>
          {activities.length > 0 && (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-secondary text-muted-foreground border border-border/60">
              {filteredActivities.length}
            </span>
          )}
        </h3>

        {/* Member filter dropdown */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="w-[200px] sm:w-[240px]">
            <Dropdown
              value={selectedMember}
              onChange={(val) => {
                setSelectedMember(val || 'ALL')
                setCurrentPage(1)
              }}
              options={memberOptions}
              className="w-full space-y-0"
              buttonClassName="!h-9 !min-h-[36px] !max-h-[36px] !text-xs px-3 rounded-lg border-border/80 bg-card font-normal w-full shadow-xs hover:border-foreground/30 transition-colors"
            />
          </div>
        </div>
      </div>

      {filteredActivities.length === 0 ? (
        <div className="p-12 text-center text-muted-foreground bg-card border border-border/60 rounded-xl shadow-sm flex flex-col items-center justify-center">
          <Activity className="h-8 w-8 mb-2 opacity-20" />
          <p className="text-sm font-medium text-foreground">
            {selectedMember === 'ALL'
              ? 'No project activity recorded yet.'
              : 'No activities recorded for this team member.'}
          </p>
          {selectedMember !== 'ALL' && (
            <button
              type="button"
              onClick={() => {
                setSelectedMember('ALL')
                setCurrentPage(1)
              }}
              className="mt-3 text-xs text-primary hover:underline font-medium cursor-pointer"
            >
              Show all team members
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {paginatedActivities.map((act) => (
              <div
                key={act.id}
                className="border border-border/60 bg-card rounded-xl p-4 shadow-sm hover:border-foreground/30 transition-colors flex items-start gap-4"
              >
                <div className="p-2 rounded-full bg-secondary/80 shrink-0 border border-border/50 text-muted-foreground mt-0.5">
                  {getActivityIcon(act.activity_type)}
                </div>
                <div className="flex-1 min-w-0 pt-1">
                  <p className="text-sm text-foreground leading-snug">{formatActivityText(act)}</p>
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-2 bg-secondary/30 px-2.5 py-1 rounded-md w-fit border border-border/40">
                    <Clock className="h-3 w-3 shrink-0" />
                    <span className="truncate">{dayjs(act.created_at).format('DD MMM YYYY, hh:mm A')}</span>
                    <div className="w-px h-3 bg-border/60 shrink-0" />
                    <span className="font-medium shrink-0">{dayjs(act.created_at).fromNow()}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {filteredActivities.length > 0 && (
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={filteredActivities.length}
              itemsPerPage={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={(newSize) => {
                setPageSize(newSize)
                setCurrentPage(1)
              }}
              pageSizeOptions={[6, 12, 24, 48]}
              showPageSizeSelector
              itemLabel="activities"
              className="rounded-xl border border-border/80 bg-card px-4 py-3 shadow-xs"
            />
          )}
        </>
      )}
    </div>
  )
}
