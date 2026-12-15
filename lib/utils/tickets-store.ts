import fs from 'fs'
import path from 'path'
import { readJsonStoreSync, writeJsonStoreSync } from '@/lib/utils/file-store-cache'
import type {
  ProjectTicket,
  ProjectTicketComment,
  ProjectTicketAttachment,
  ProjectTicketHistory,
} from '@/types/tickets'

const SCRATCH_DIR = path.join(process.cwd(), 'scratch')
const TICKETS_STORE_FILE = path.join(SCRATCH_DIR, 'project_tickets_store.json')
const NOTIFS_STORE_FILE = path.join(SCRATCH_DIR, 'ticket_notifications_store.json')

export interface TicketsStoreData {
  tickets: ProjectTicket[]
  comments: ProjectTicketComment[]
  attachments: ProjectTicketAttachment[]
  history: ProjectTicketHistory[]
  lastSeq: number
}

export interface TicketNotificationRecord {
  id: string
  user_id: string
  title: string
  message: string
  link: string
  ticket_id: string
  project_id: string
  sender_id: string
  sender_name: string
  type: 'ticket'
  is_read: boolean
  created_at: string
}

function ensureStoreDir(): void {
  if (!fs.existsSync(SCRATCH_DIR)) {
    fs.mkdirSync(SCRATCH_DIR, { recursive: true })
  }
}

export function readTicketsStore(): TicketsStoreData {
  try {
    ensureStoreDir()
    return readJsonStoreSync<TicketsStoreData>(TICKETS_STORE_FILE, {
      tickets: [],
      comments: [],
      attachments: [],
      history: [],
      lastSeq: 0,
    })
  } catch (err) {
    console.error('[TicketsStore] Error reading fallback store:', err)
    return { tickets: [], comments: [], attachments: [], history: [], lastSeq: 0 }
  }
}

export function writeTicketsStore(data: TicketsStoreData): void {
  try {
    ensureStoreDir()
    writeJsonStoreSync(TICKETS_STORE_FILE, data)
  } catch (err) {
    console.error('[TicketsStore] Error writing fallback store:', err)
  }
}

export function readTicketNotificationsStore(userId?: string): TicketNotificationRecord[] {
  try {
    ensureStoreDir()
    const all = readJsonStoreSync<TicketNotificationRecord[]>(NOTIFS_STORE_FILE, [])
    if (userId) {
      return all.filter((n) => n.user_id === userId)
    }
    return all
  } catch {
    return []
  }
}

export function writeTicketNotification(notif: TicketNotificationRecord): void {
  try {
    ensureStoreDir()
    const all = readTicketNotificationsStore()
    // Deduplicate identical notifications within 5 seconds
    const isDup = all.some(
      (n) =>
        n.user_id === notif.user_id &&
        n.ticket_id === notif.ticket_id &&
        n.title === notif.title &&
        Math.abs(new Date(n.created_at).getTime() - new Date(notif.created_at).getTime()) < 5000
    )
    if (!isDup) {
      all.unshift(notif)
      writeJsonStoreSync(NOTIFS_STORE_FILE, all.slice(0, 500))
    }
  } catch (err) {
    console.error('[TicketNotifications] Error writing notification:', err)
  }
}
