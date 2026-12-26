'use client'

import { useState, useMemo, useEffect } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { Plus, CalendarClock } from 'lucide-react'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import type {
  ErpMeeting,
  GoogleIntegrationStatus,
  MeetingParticipantOption,
  MeetingsListPayload,
} from '@/types/meetings'
import { MeetingModal } from './MeetingModal'
import { MeetingDetailDrawer } from './MeetingDetailDrawer'
import { MeetingsBigCalendar } from './MeetingsBigCalendar'
import { toast } from 'sonner'

interface MeetingsClientProps {
  initialData: MeetingsListPayload
  initialWarning?: string
}

export function MeetingsClient({ initialData, initialWarning }: MeetingsClientProps) {
  const searchParams = useSearchParams()
  const router = useRouter()

  const [meetings, setMeetings] = useState<ErpMeeting[]>(initialData.meetings)
  const [googleStatus] = useState<GoogleIntegrationStatus>(initialData.googleStatus)
  const [participants] = useState<MeetingParticipantOption[]>(initialData.participants)
  const viewer = initialData.viewer

  const [modalOpen, setModalOpen] = useState(false)
  const [editingMeeting, setEditingMeeting] = useState<ErpMeeting | null>(null)
  const [modalInitialDate, setModalInitialDate] = useState<string | null>(null)
  const [selectedMeeting, setSelectedMeeting] = useState<ErpMeeting | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)

  // Open new modal immediately if navigated with ?new=1
  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setEditingMeeting(null)
      setModalOpen(true)
      router.replace('/meetings', { scroll: false })
    }
  }, [searchParams, router])

  useEffect(() => {
    if (initialWarning) {
      toast.warning(initialWarning)
    }
  }, [initialWarning])

  const calendarMeetings = useMemo(
    () => meetings.filter((m) => m.status !== 'CANCELLED'),
    [meetings]
  )

  const handleSaved = (saved: ErpMeeting) => {
    setMeetings((prev) => {
      const exists = prev.some((m) => m.id === saved.id)
      const next = exists ? prev.map((m) => (m.id === saved.id ? saved : m)) : [...prev, saved]
      return next.sort(
        (a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
      )
    })
    if (selectedMeeting?.id === saved.id) {
      setSelectedMeeting(saved)
    }
  }

  return (
    <div className="space-y-5 sm:space-y-6 pb-10">
      <PageHeader
        title="Meetings & Schedules"
        icon={CalendarClock}
        actions={
          <Button
            type="button"
            onClick={() => {
              setEditingMeeting(null)
              setModalInitialDate(null)
              setModalOpen(true)
            }}
            className="gap-1.5 h-9 w-full sm:w-auto text-xs sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            Schedule Meeting
          </Button>
        }
      />

      {/* Direct Calendar View */}
      <MeetingsBigCalendar
        meetings={calendarMeetings}
        onSelectMeeting={(m) => {
          setSelectedMeeting(m)
          setDetailOpen(true)
        }}
        onCreateForDate={(dateKey) => {
          setEditingMeeting(null)
          setModalInitialDate(dateKey)
          setModalOpen(true)
        }}
      />

      {/* Create / Edit Modal */}
      <MeetingModal
        open={modalOpen}
        onOpenChange={(open) => {
          setModalOpen(open)
          if (!open) setModalInitialDate(null)
        }}
        meeting={editingMeeting}
        initialDate={modalInitialDate}
        participants={participants}
        googleStatus={googleStatus}
        currentUserId={viewer.userId}
        onSaved={handleSaved}
      />

      {/* Detail Drawer */}
      <MeetingDetailDrawer
        meeting={selectedMeeting}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        participants={participants}
        currentUserId={viewer.userId}
        currentUserRole={viewer.role}
        onEdit={(m) => {
          setEditingMeeting(m)
          setModalOpen(true)
        }}
        onUpdated={handleSaved}
      />
    </div>
  )
}
