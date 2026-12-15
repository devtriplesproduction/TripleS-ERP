import fs from 'fs'
import path from 'path'
import { readJsonStoreSync, writeJsonStoreSync } from '@/lib/utils/file-store-cache'
import { ProjectBudgetCategory, ProjectMilestoneConfig } from '@/types/project-management'

const SCRATCH_DIR = path.join(process.cwd(), 'scratch')
const PROJECT_BUDGETS_STORE_FILE = path.join(SCRATCH_DIR, 'project_budgets_store.json')

export interface ProjectBudgetData {
  allocated_budget: number | null
  budget_currency: string
  budget_breakdown: ProjectBudgetCategory[]
  milestones?: ProjectMilestoneConfig[]
}

function ensureStoreDir(): void {
  if (!fs.existsSync(SCRATCH_DIR)) {
    fs.mkdirSync(SCRATCH_DIR, { recursive: true })
  }
}

export function readProjectBudgetsStore(): Record<string, ProjectBudgetData> {
  try {
    ensureStoreDir()
    return readJsonStoreSync<Record<string, ProjectBudgetData>>(PROJECT_BUDGETS_STORE_FILE, {}) || {}
  } catch (err) {
    console.error('[ProjectBudgetsStore] Error reading store:', err)
    return {}
  }
}

export function writeProjectBudgetsStore(store: Record<string, ProjectBudgetData>): void {
  try {
    ensureStoreDir()
    writeJsonStoreSync(PROJECT_BUDGETS_STORE_FILE, store)
  } catch (err) {
    console.error('[ProjectBudgetsStore] Error writing store:', err)
  }
}

export function saveProjectBudget(projectId: string, budgetData: ProjectBudgetData): void {
  const store = readProjectBudgetsStore()
  store[projectId] = budgetData
  writeProjectBudgetsStore(store)
}

export function getProjectBudget(projectId: string): ProjectBudgetData | undefined {
  const store = readProjectBudgetsStore()
  return store[projectId]
}
