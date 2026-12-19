import fs from 'fs'
import path from 'path'
import { createClient } from '@supabase/supabase-js'

function loadEnvFiles() {
  for (const file of ['.env.local', '.env']) {
    const fullPath = path.join(process.cwd(), file)
    if (!fs.existsSync(fullPath)) continue
    const lines = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/)
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const eqIdx = trimmed.indexOf('=')
      if (eqIdx === -1) continue
      const key = trimmed.slice(0, eqIdx).trim()
      let val = trimmed.slice(eqIdx + 1).trim()
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1)
      }
      if (!process.env[key]) {
        process.env[key] = val
      }
    }
  }
}

loadEnvFiles()

const isDryRun = process.argv.includes('--dry-run')
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL
const serviceKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SERVICE_KEY ||
  process.env.SUPABASE_SECRET_KEY

if (!supabaseUrl || !serviceKey) {
  console.error(
    'Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment / .env.local.'
  )
  process.exit(1)
}

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const SCRATCH_DIR = path.join(process.cwd(), 'scratch')

function readJsonIfExists(fileName, fallback) {
  const fullPath = path.join(SCRATCH_DIR, fileName)
  if (!fs.existsSync(fullPath)) return null
  return JSON.parse(fs.readFileSync(fullPath, 'utf8')) ?? fallback
}

async function syncNotes() {
  const notes = readJsonIfExists('personal_notes_store.json', [])
  if (!Array.isArray(notes) || notes.length === 0) {
    console.log('[personal_notes] No local records in scratch/personal_notes_store.json')
    return
  }
  console.log(`[personal_notes] Found ${notes.length} local record(s)`)
  if (isDryRun) return
  const { error } = await supabase.from('personal_notes').upsert(notes, { onConflict: 'id' })
  if (error) throw error
  console.log(`[personal_notes] Upserted ${notes.length} record(s)`)
}

async function syncReminders() {
  const reminders = readJsonIfExists('reminders_store.json', [])
  if (!Array.isArray(reminders) || reminders.length === 0) {
    console.log('[reminders] No local records in scratch/reminders_store.json')
    return
  }
  console.log(`[reminders] Found ${reminders.length} local record(s)`)
  if (isDryRun) return
  const { error } = await supabase.from('reminders').upsert(reminders, { onConflict: 'id' })
  if (error) throw error
  console.log(`[reminders] Upserted ${reminders.length} record(s)`)
}

async function syncQuickTasks() {
  const tasks = readJsonIfExists('quick_tasks_store.json', [])
  if (!Array.isArray(tasks) || tasks.length === 0) {
    console.log('[quick_tasks] No local records in scratch/quick_tasks_store.json')
    return
  }
  console.log(`[quick_tasks] Found ${tasks.length} local record(s)`)
  if (isDryRun) return
  const cleaned = tasks.map(
    ({ assigned_by_name, assigned_to_name, assigned_to_department, completed_by_name, ...row }) => row
  )
  const { error } = await supabase.from('quick_tasks').upsert(cleaned, { onConflict: 'id' })
  if (error) throw error
  console.log(`[quick_tasks] Upserted ${cleaned.length} record(s)`)
}

async function syncQuickTasksOrder() {
  const orderMapByUser = readJsonIfExists('quick_tasks_order.json', {})
  if (!orderMapByUser || typeof orderMapByUser !== 'object') {
    console.log('[quick_tasks_order] No local records in scratch/quick_tasks_order.json')
    return
  }

  let totalEntries = 0
  let updatedCount = 0
  for (const [userId, taskOrderMap] of Object.entries(orderMapByUser)) {
    if (!taskOrderMap || typeof taskOrderMap !== 'object') continue
    const entries = Object.entries(taskOrderMap)
    totalEntries += entries.length
    console.log(`[quick_tasks_order] User ${userId}: ${entries.length} task order entries`)
    if (isDryRun) continue

    for (const [taskId, orderIndex] of entries) {
      if (typeof orderIndex !== 'number') continue
      const { data, error } = await supabase
        .from('quick_tasks')
        .update({ order_index: orderIndex })
        .eq('id', taskId)
        .select('id')
      if (error) {
        console.warn(`[quick_tasks_order] Failed updating task ${taskId}:`, error.message)
      } else if (data && data.length > 0) {
        updatedCount++
      }
    }
  }
  if (!isDryRun) {
    console.log(`[quick_tasks_order] Updated order_index on ${updatedCount}/${totalEntries} existing task(s)`)
  }
}

async function main() {
  console.log(`Syncing scratch personal tools stores (${isDryRun ? 'DRY RUN' : 'LIVE'})...`)
  await syncNotes()
  await syncReminders()
  await syncQuickTasks()
  await syncQuickTasksOrder()
  console.log('Done.')
}

main().catch((err) => {
  console.error('Sync failed:', err)
  process.exit(1)
})
