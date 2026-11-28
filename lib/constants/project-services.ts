import {
  getAllowedDepartmentsForServiceCategories,
  filterEmployeesByDepartments,
  type ServiceCategoryKey,
} from '@/config/departments'

export const CONTENT_SERVICES = [
  'Photoshoot',
  'Videoshoot',
  'Designing',
  'Branding',
  'Logo Design',
  'Festival Package',
  'Marketing',
  'Long Form Video',
  'Short Form Video',
  'SEO',
] as const

export const DEVELOPMENT_SERVICE_GROUPS = [
  {
    label: 'Website Development',
    options: [
      'Business Website',
      'Portal Website',
      'Landing Page',
      'Brand Website',
      'Multivendor Website',
      'LMS Website',
      'E-commerce Website',
    ],
  },
  {
    label: 'Software Services',
    options: [
      'Web Application (PWA)',
      'Windows Application',
      'Mac Application',
      'ERP Development',
      'Calculation Software',
      'Hiring Platforms',
      'Employee Time Tracking Software',
    ],
  },
] as const

export const ALL_DEVELOPMENT_SERVICES: string[] = DEVELOPMENT_SERVICE_GROUPS.flatMap((g) => [...g.options])
export const ALL_CONTENT_SERVICES: string[] = [...CONTENT_SERVICES]
export const ALL_PROJECT_SERVICES: string[] = [...ALL_CONTENT_SERVICES, ...ALL_DEVELOPMENT_SERVICES]

const CONTENT_SET = new Set<string>(ALL_CONTENT_SERVICES)
const DEV_SET = new Set<string>(ALL_DEVELOPMENT_SERVICES)

/**
 * Config-driven mapping between service sets and department category keys.
 */
export const PROJECT_SERVICE_CATEGORY_SETS: Array<{
  key: ServiceCategoryKey
  services: ReadonlySet<string>
}> = [
  { key: 'content', services: CONTENT_SET },
  { key: 'development', services: DEV_SET },
]

/**
 * Resolves the allowed normalized employee department keys for the selected project services.
 */
export function getAllowedDepartmentsForServices(services: readonly string[] = []): string[] {
  if (!Array.isArray(services) || services.length === 0) return []

  const matchedCategories: ServiceCategoryKey[] = []
  for (const cat of PROJECT_SERVICE_CATEGORY_SETS) {
    if (services.some((s) => cat.services.has(s))) {
      matchedCategories.push(cat.key)
    }
  }

  return getAllowedDepartmentsForServiceCategories(matchedCategories)
}

/**
 * Computes retained project members and next project manager after selected services change.
 */
export function pruneMembersForSelectedServices<T extends { id: string; department?: string | null }>(
  selectedMembers: readonly string[],
  projectManagerId: string,
  allEmployees: T[],
  services: readonly string[]
): {
  allowedEmployees: T[]
  retainedMembers: string[]
  removedCount: number
  nextProjectManagerId: string
} {
  const allowedDepts = getAllowedDepartmentsForServices(services)
  const allowedEmployees = filterEmployeesByDepartments(allEmployees, allowedDepts)
  const allowedIdSet = new Set(allowedEmployees.map((e) => e.id))

  const retainedMembers = selectedMembers.filter((uid) => allowedIdSet.has(uid))
  const removedCount = selectedMembers.length - retainedMembers.length

  let nextProjectManagerId = projectManagerId
  if (removedCount > 0) {
    if (retainedMembers.length === 1) {
      nextProjectManagerId = retainedMembers[0]
    } else if (projectManagerId && !retainedMembers.includes(projectManagerId)) {
      nextProjectManagerId = ''
    }
  }

  return {
    allowedEmployees,
    retainedMembers,
    removedCount,
    nextProjectManagerId,
  }
}

export function splitServicesByDepartment(services: string[]): {
  contentServices: string[]
  developmentServices: string[]
} {
  const contentServices: string[] = []
  const developmentServices: string[] = []
  for (const s of services) {
    if (CONTENT_SET.has(s)) contentServices.push(s)
    else if (DEV_SET.has(s)) developmentServices.push(s)
  }
  return { contentServices, developmentServices }
}

export function deriveDepartmentFromServices(
  services: string[],
  fallbackHodDepartment?: string | null
): string | null {
  const { contentServices, developmentServices } = splitServicesByDepartment(services)
  if (contentServices.length > 0 && developmentServices.length > 0) {
    return 'Development & Content'
  }
  if (contentServices.length > 0) {
    return 'Content'
  }
  if (developmentServices.length > 0) {
    return 'Development'
  }
  return fallbackHodDepartment?.trim() || null
}

export function formatProjectServices(services?: string[] | null): string {
  if (!services || services.length === 0) return '-'
  return services.join(', ')
}
