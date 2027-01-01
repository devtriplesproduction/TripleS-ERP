'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import {
  Bell,
  BookOpen,
  Calendar,
  Megaphone,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  ChevronRight,
  Sparkles,
  Trash2,
  Ticket,
  Wallet,
  CalendarClock,
  ClipboardList,
  X,
} from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmModal } from '@/components/ui/confirm-modal'
import { toast } from 'sonner'
import { broadcastNotificationUpdate, clearNotificationSessionCache } from '@/lib/notifications-client'
import { dedupedAction } from '@/lib/utils/client-fetch-cache'
import {
  getUserNotificationsAction,
  markNotificationAsReadAction,
  markAllNotificationsAsReadAction,
  deleteNotificationAction,
  clearUserNotificationsAction,
  type ERPNotificationItem,
  type NotificationType,
} from '@/actions/notifications.actions'
import { createClient } from '@/lib/supabase/client'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'

dayjs.extend(relativeTime)

export function NotificationBell({ userId }: { userId?: string } = {}) {
  const router = useRouter()
  const [notifications, setNotifications] = useState<ERPNotificationItem[]>([])
  const [unreadCount, setUnreadCount] = useState<number>(0)
  const [isMounted, setIsMounted] = useState(false)
  const [isOpen, setIsOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<'all' | 'PAYSLIP_READY' | 'meeting' | 'eod_swap' | 'rulebook' | 'holiday' | 'announcement' | 'ticket'>('all')
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<ERPNotificationItem | null>(null)
  const [isMarkingAll, setIsMarkingAll] = useState(false)
  const [showClearConfirm, setShowClearConfirm] = useState(false)
  const [isClearing, setIsClearing] = useState(false)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const pageSize = 20

  // Track if component is mounted and current user ID for scoped sessionStorage caching
  const isMountedRef = useRef(true)
  const activeUserIdRef = useRef<string | null>(userId || null)

  useEffect(() => {
    activeUserIdRef.current = userId || activeUserIdRef.current
  }, [userId])

  const syncSessionCache = useCallback((items: ERPNotificationItem[], count: number) => {
    const uid = activeUserIdRef.current
    if (!uid) return
    try {
      sessionStorage.setItem(
        `erp_cached_notifications_${uid}`,
        JSON.stringify({ userId: uid, items })
      )
      sessionStorage.setItem(`erp_cached_unread_count_${uid}`, String(count))
    } catch { }
  }, [])

  // Load notifications from server action (server derives userId and computes unreadCount)
  const loadNotifications = useCallback(async (targetPage = 1, append = false, force = true) => {
    try {
      const uid = activeUserIdRef.current || 'anon'
      const res =
        targetPage === 1 && !append
          ? await dedupedAction(
              `navbar:notifications:${uid}:p1`,
              15_000,
              () => getUserNotificationsAction({ page: 1, pageSize }),
              force
            )
          : await getUserNotificationsAction({ page: targetPage, pageSize })
      if (isMountedRef.current) {
        const nextItems = res.notifications || []
        const nextCount = res.unreadCount ?? 0
        setHasMore(Boolean(res.hasMore))
        setPage(res.page || targetPage)
        setNotifications((prev) => {
          const merged = append ? [...prev, ...nextItems.filter((n) => !prev.some((p) => p.id === n.id))] : nextItems
          syncSessionCache(merged, nextCount)
          return merged
        })
        setUnreadCount(nextCount)
      }
    } catch (err) {
      console.error('Error fetching notifications:', err)
    }
  }, [pageSize, syncSessionCache])

  useEffect(() => {
    isMountedRef.current = true
    setIsMounted(true)

    // Remove legacy untagged cache keys so a previous session can never leak
    try {
      sessionStorage.removeItem('erp_cached_notifications')
      sessionStorage.removeItem('erp_cached_unread_count')
      const uid = activeUserIdRef.current
      if (uid) {
        const cached = sessionStorage.getItem(`erp_cached_notifications_${uid}`)
        if (cached) {
          const parsed = JSON.parse(cached)
          if (parsed?.userId === uid && Array.isArray(parsed.items)) {
            setNotifications(parsed.items)
          }
        }
        const cachedCount = sessionStorage.getItem(`erp_cached_unread_count_${uid}`)
        if (cachedCount !== null) {
          setUnreadCount(Number(cachedCount) || 0)
        }
      }
    } catch { }
    loadNotifications(1, false, false)

    // 1. Setup Supabase Realtime subscriptions
    const supabase = createClient()
    const channel = supabase
      .channel('erp-realtime-notifications')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'announcements' },
        () => {
          loadNotifications()
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'company_rules' },
        () => {
          loadNotifications()
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'holidays' },
        () => {
          loadNotifications()
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'project_tickets' },
        () => {
          loadNotifications()
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'project_ticket_comments' },
        () => {
          loadNotifications()
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'erp_meetings' },
        () => {
          loadNotifications()
        }
      )
      .subscribe()

    // Dedicated real-time listener for the signed-in user's personal notifications (e.g. PAYSLIP_READY)
    let userNotifChannel: ReturnType<typeof supabase.channel> | null = null
    supabase.auth
      .getUser()
      .then(({ data }) => {
        const uid = data?.user?.id
        if (!uid || !isMountedRef.current) return
        activeUserIdRef.current = uid
        userNotifChannel = supabase
          .channel(`user-notifications-${uid}`)
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'notifications',
              filter: `user_id=eq.${uid}`,
            },
            (payload: any) => {
              const row = payload?.new
              if (row?.type === 'PAYSLIP_READY') {
                toast.success('Payslip Ready', {
                  description: row.message || 'Your salary slip is ready to view and download.',
                  action: {
                    label: 'View Payslip',
                    onClick: () => router.push('/payroll'),
                  },
                })
              } else if (row?.type === 'note_share') {
                toast.info(row.title || 'Shared Note', {
                  description: row.message || 'A team member shared a note with you.',
                  action: {
                    label: 'View Note',
                    onClick: () => router.push('/notes'),
                  },
                })
                window.dispatchEvent(new CustomEvent('erp-notes-update'))
              } else if (row?.type === 'eod_swap') {
                toast.info(row.title || 'EOD Swap Request', {
                  description: row.message || 'There is an update on a missing EOD swap request.',
                  action: {
                    label: 'View Swaps',
                    onClick: () => router.push(row.link || '/eod?tab=swap-requests'),
                  },
                })
                window.dispatchEvent(new CustomEvent('erp-eod-swap-update'))
              }
              loadNotifications()
            }
          )
          .subscribe()
      })
      .catch(() => {})

    // 2. Cross-tab BroadcastChannel listener
    let bc: BroadcastChannel | null = null
    try {
      bc = new BroadcastChannel('erp-notifications-channel')
      bc.onmessage = () => {
        loadNotifications()
      }
    } catch {
      // Fallback if not supported
    }

    // 3. In-tab custom event listeners
    const handleCustomUpdate = () => {
      loadNotifications()
    }
    const handleOpenNotifications = () => {
      setIsOpen(true)
      loadNotifications()
    }
    window.addEventListener('erp-notification-update', handleCustomUpdate)
    window.addEventListener('erp-open-notifications', handleOpenNotifications)

    const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMountedRef.current) return
      if (event === 'SIGNED_OUT') {
        clearNotificationSessionCache()
        activeUserIdRef.current = null
        setNotifications([])
        setUnreadCount(0)
        return
      }
      const nextUid = session?.user?.id || null
      if (nextUid && nextUid !== activeUserIdRef.current) {
        activeUserIdRef.current = nextUid
        loadNotifications(1, false, false)
      }
    })

    return () => {
      isMountedRef.current = false
      authSub?.subscription?.unsubscribe()
      supabase.removeChannel(channel)
      if (userNotifChannel) supabase.removeChannel(userNotifChannel)
      if (bc) bc.close()
      window.removeEventListener('erp-notification-update', handleCustomUpdate)
      window.removeEventListener('erp-open-notifications', handleOpenNotifications)
    }
  }, [loadNotifications, router])

  // Handle clicking on a notification item or View
  const handleItemClick = async (notif: ERPNotificationItem) => {
    // Optimistically mark as read locally
    if (!notif.isRead) {
      const nextCount = Math.max(0, unreadCount - 1)
      setNotifications((prev) => {
        const updated = prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n))
        syncSessionCache(updated, nextCount)
        return updated
      })
      setUnreadCount(nextCount)

      // Persist on server and refresh server badge count
      markNotificationAsReadAction(notif.id, notif.rawId, notif.type)
        .then((res) => {
          if (isMountedRef.current && typeof res?.unreadCount === 'number') {
            setUnreadCount(res.unreadCount)
            setNotifications((prev) => {
              syncSessionCache(prev, res.unreadCount as number)
              return prev
            })
          }
          broadcastNotificationUpdate()
        })
        .catch(console.error)
    }

    setIsOpen(false)

    if (notif.type === 'announcement') {
      setSelectedAnnouncement(notif)
    } else if (notif.type === 'ticket') {
      let ticketId = notif.meta?.ticket_id || notif.meta?.id || notif.rawId
      if (!ticketId && notif.link) {
        const match = notif.link.match(/[?&]ticket=([^&]+)/)
        if (match) ticketId = match[1]
      }
      router.push(`/my-tickets${ticketId ? `?ticket=${ticketId}` : ''}`)
    } else {
      router.push(notif.link)
    }
  }

  // Handle individual soft delete (x)
  const handleDeleteNotification = async (
    e: React.MouseEvent,
    notif: ERPNotificationItem
  ) => {
    e.stopPropagation()
    const nextCount = notif.isRead ? unreadCount : Math.max(0, unreadCount - 1)
    setNotifications((prev) => {
      const updated = prev.filter((n) => n.id !== notif.id)
      syncSessionCache(updated, nextCount)
      return updated
    })
    setUnreadCount(nextCount)

    try {
      const res = await deleteNotificationAction(notif.id, notif.rawId, notif.type)
      if (!res.success) {
        toast.error(res.error || 'Failed to delete notification')
        await loadNotifications(1, false)
        return
      }
      if (typeof res.unreadCount === 'number' && isMountedRef.current) {
        setUnreadCount(res.unreadCount)
      }
      broadcastNotificationUpdate()
      await loadNotifications(1, false)
    } catch (err) {
      console.error('Error deleting notification:', err)
      await loadNotifications(1, false)
    }
  }

  // Handle Mark All as Read
  const handleMarkAllAsRead = async () => {
    if (notifications.length === 0 || unreadCount === 0 || isMarkingAll) return
    setIsMarkingAll(true)

    // Optimistic update: zero out badge, pill, and footer text immediately
    setNotifications((prev) => {
      const updated = prev.map((n) => ({ ...n, isRead: true }))
      syncSessionCache(updated, 0)
      return updated
    })
    setUnreadCount(0)

    try {
      const res = await markAllNotificationsAsReadAction()
      if (!res.success) {
        toast.error(res.error || 'Failed to mark notifications as read')
      } else if (isMountedRef.current && typeof res.unreadCount === 'number') {
        setUnreadCount(res.unreadCount)
      }
      broadcastNotificationUpdate()
      await loadNotifications(1, false)
    } catch (err) {
      console.error('Error marking all as read:', err)
      await loadNotifications(1, false)
    } finally {
      setIsMarkingAll(false)
    }
  }

  // Handle Clear Notifications
  const handleClearNotifications = async () => {
    if (notifications.length === 0 || isClearing) return
    setIsClearing(true)

    try {
      const res = await clearUserNotificationsAction()
      if (!res.success) {
        toast.error(res.error || 'Failed to clear notifications')
        return
      }

      // Display success only after the server confirms the operation
      const serverCount = typeof res.unreadCount === 'number' ? res.unreadCount : 0
      setNotifications([])
      setUnreadCount(serverCount)
      setHasMore(false)
      syncSessionCache([], serverCount)
      toast.success('Notifications cleared')
      broadcastNotificationUpdate()
      await loadNotifications(1, false)
    } catch (err: any) {
      console.error('Error clearing notifications:', err)
      toast.error('Failed to clear notifications')
    } finally {
      setIsClearing(false)
    }
  }

  const handleLoadMore = async () => {
    if (!hasMore || isLoadingMore) return
    setIsLoadingMore(true)
    try {
      await loadNotifications(page + 1, true)
    } finally {
      setIsLoadingMore(false)
    }
  }

  // Filter notifications based on tab
  const filteredNotifications = notifications.filter((n) => {
    if (activeTab === 'all') return true
    return n.type === activeTab
  })

  // Format date helper
  const formatTime = (dateStr: string) => {
    if (!dateStr) return ''
    const d = dayjs(dateStr)
    const now = dayjs()
    if (now.diff(d, 'day') < 2) {
      return d.fromNow()
    }
    return d.format('DD MMM YYYY')
  }

  // Icon and badge styling per type
  const getTypeConfig = (type: NotificationType) => {
    switch (type) {
      case 'rulebook':
        return {
          icon: BookOpen,
          badgeColor: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
          iconBg: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
        }
      case 'holiday':
        return {
          icon: Calendar,
          badgeColor: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
          iconBg: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
        }
      case 'PAYSLIP_READY':
        return {
          icon: Wallet,
          badgeColor: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
          iconBg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
        }
      case 'ticket':
        return {
          icon: Ticket,
          badgeColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
          iconBg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
        }
      case 'meeting':
        return {
          icon: CalendarClock,
          badgeColor: 'bg-violet-500/10 text-violet-600 dark:text-violet-300 border-violet-500/25',
          iconBg: 'bg-violet-500/10 text-violet-600 dark:text-violet-300',
        }
      case 'eod_swap':
        return {
          icon: ClipboardList,
          badgeColor: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
          iconBg: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
        }
      case 'announcement':
      default:
        return {
          icon: Megaphone,
          badgeColor: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20',
          iconBg: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
        }
    }
  }

  return (
    <>
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger
          className="relative w-11 h-11 sm:w-9 sm:h-9 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent data-[state=open]:bg-accent data-[state=open]:text-foreground transition-colors outline-none cursor-pointer shrink-0 active:scale-95"
          aria-label={isMounted && unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
        >
          <Bell className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
          {isMounted && unreadCount > 0 && (
            <span className="absolute top-1 right-1 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground animate-in zoom-in-50 duration-200">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </PopoverTrigger>

        <PopoverContent
          className="w-[calc(100vw-1rem)] sm:w-96 max-h-[75dvh] sm:max-h-none overflow-y-auto p-0 shadow-xl glass-popover overflow-x-hidden"
          align="end"
          sideOffset={8}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border/60 px-4 py-3 bg-black/[0.03] dark:bg-white/[0.04]">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-foreground">Notifications</span>
              {unreadCount > 0 && (
                <Badge variant="destructive" className="text-[10px] h-5 px-1.5 font-medium">
                  {unreadCount} new
                </Badge>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllAsRead}
                disabled={isMarkingAll}
                className="text-xs text-muted-foreground hover:text-foreground font-medium flex items-center gap-1 transition-colors cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          {/* Filter Tabs */}
          <div className="flex items-center gap-1 px-3 py-2 border-b border-border/60 bg-transparent text-xs overflow-x-auto no-scrollbar">
            {(
              [
                { key: 'all', label: 'All' },
                { key: 'meeting', label: 'Meetings' },
                { key: 'eod_swap', label: 'EOD Swaps' },
                { key: 'PAYSLIP_READY', label: 'Payslips' },
                { key: 'ticket', label: 'Tickets' },
                { key: 'rulebook', label: 'Policies' },
                { key: 'holiday', label: 'Holidays' },
                { key: 'announcement', label: 'Announcements' },
              ] as const
            ).map((tab) => {
              const count =
                tab.key === 'all'
                  ? notifications.length
                  : notifications.filter((n) => n.type === tab.key).length

              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`px-2.5 py-1 rounded-md transition-all whitespace-nowrap font-medium ${activeTab === tab.key
                      ? 'glass-active font-semibold'
                      : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10'
                    }`}
                >
                  {tab.label}
                  {count > 0 && (
                    <span className="ml-1 opacity-70 text-[10px]">({count})</span>
                  )}
                </button>
              )
            })}
          </div>

          {/* Notifications List */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-border/60">
            {filteredNotifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
                <div className="w-10 h-10 rounded-full bg-muted/60 flex items-center justify-center mb-2.5">
                  <Bell className="w-5 h-5 text-muted-foreground/60" />
                </div>
                <p className="text-sm font-medium text-foreground">No notifications</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  You are all caught up with policies, holidays, and announcements.
                </p>
              </div>
            ) : (
              filteredNotifications.map((notif) => {
                const config = getTypeConfig(notif.type)
                const IconComponent = config.icon

                return (
                  <div
                    key={notif.id}
                    onClick={() => handleItemClick(notif)}
                    className={`w-full text-left flex items-start gap-3 p-3.5 transition-colors cursor-pointer hover:bg-muted/60 relative group ${!notif.isRead ? 'bg-primary/4 dark:bg-primary/8' : ''
                      }`}
                  >
                    {/* Unread indicator bar */}
                    {!notif.isRead && (
                      <span className="absolute left-0 top-3 bottom-3 w-0.5 bg-primary rounded-r" />
                    )}

                    {/* Icon */}
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${config.iconBg}`}
                    >
                      <IconComponent className="w-4 h-4" />
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0 pr-1">
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span
                          className={`inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-semibold border ${config.badgeColor}`}
                        >
                          {notif.typeLabel}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] text-muted-foreground">
                            {formatTime(notif.createdAt)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => handleDeleteNotification(e, notif)}
                            aria-label="Delete notification"
                            title="Delete notification"
                            className="p-0.5 rounded text-muted-foreground/70 hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="font-semibold text-xs text-foreground truncate group-hover:text-primary transition-colors">
                        {notif.title}
                      </div>

                      {notif.description && (
                        <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5 leading-relaxed">
                          {notif.description}
                        </p>
                      )}

                      <div className="flex items-center justify-between mt-2 pt-1 border-t border-border/40 text-[10px] text-muted-foreground">
                        <span className="truncate">By {notif.creatorName}</span>
                        <span className="inline-flex items-center gap-0.5 text-foreground/80 font-medium group-hover:translate-x-0.5 transition-transform">
                          <span>View</span>
                          <ChevronRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })
            )}
            {hasMore && (
              <div className="p-2 text-center bg-muted/10">
                <button
                  type="button"
                  onClick={handleLoadMore}
                  disabled={isLoadingMore}
                  className="text-xs text-muted-foreground hover:text-foreground font-medium py-1 px-3 rounded hover:bg-muted transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isLoadingMore ? 'Loading...' : 'Load more notifications'}
                </button>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="border-t border-border py-2 px-3 bg-muted/20 flex items-center justify-between text-xs gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] text-muted-foreground shrink-0">
                {unreadCount > 0 ? `${unreadCount} unread` : 'All read'}
              </span>
              <span className="text-border/80 select-none text-[11px]">·</span>
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false)
                  setShowClearConfirm(true)
                }}
                disabled={notifications.length === 0 || isClearing}
                className="text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed font-medium flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                title={notifications.length === 0 ? 'No notifications to clear' : 'Clear all notifications'}
                aria-label="Clear notifications"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear notifications</span>
              </button>
            </div>

            {activeTab === 'ticket' ? (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false)
                  router.push('/my-tickets')
                }}
                className="text-[11px] text-foreground font-medium hover:underline flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <span>All Tickets</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false)
                  router.push('/announcements')
                }}
                className="text-[11px] text-foreground font-medium hover:underline flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <span>All Announcements</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </div>
        </PopoverContent>
      </Popover>

      {/* Clear Notifications Confirmation Modal */}
      <ConfirmModal
        open={showClearConfirm}
        onOpenChange={(open) => {
          setShowClearConfirm(open)
          if (!open && !isClearing) {
            setTimeout(() => {
              if (isMountedRef.current) setIsOpen(true)
            }, 100)
          }
        }}
        title="Clear Notifications"
        description="Are you sure you want to clear your notifications? This will remove all current notifications from your notification bell without affecting announcements or policies for other users. New notifications will still appear when published."
        confirmText="Clear Notifications"
        cancelText="Cancel"
        variant="default"
        onConfirm={async () => {
          await handleClearNotifications()
          setTimeout(() => {
            if (isMountedRef.current) setIsOpen(true)
          }, 100)
        }}
      />

      {/* Announcement Detail Modal */}
      <Dialog
        open={!!selectedAnnouncement}
        onOpenChange={(open) => !open && setSelectedAnnouncement(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg flex items-center justify-between gap-2">
              <span className="truncate">{selectedAnnouncement?.title}</span>
              {selectedAnnouncement?.priority === 'high' && (
                <Badge variant="destructive" className="shrink-0 text-xs">
                  High Priority
                </Badge>
              )}
            </DialogTitle>
          </DialogHeader>

          <div className="py-3 whitespace-pre-wrap text-sm text-foreground leading-relaxed">
            {selectedAnnouncement?.description}
          </div>

          <div className="text-xs text-muted-foreground border-t border-border pt-3 flex flex-col gap-1">
            <div>
              Published on{' '}
              {selectedAnnouncement?.date
                ? dayjs(selectedAnnouncement.date).format('DD MMM YYYY, h:mm A')
                : 'Recent'}
            </div>
            <div>By {selectedAnnouncement?.creatorName}</div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelectedAnnouncement(null)}
            >
              Close
            </Button>
            <Button
              variant="default"
              size="sm"
              onClick={() => {
                setSelectedAnnouncement(null)
                router.push('/announcements')
              }}
            >
              Go to Announcements
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

