'use server'

import { cache } from "react";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { revalidatePath, revalidateTag, unstable_cache } from "next/cache";
import { invalidateNotificationCache } from "@/actions/notifications.actions";
import { guardServerAction } from "@/lib/auth";
import { isTimeTrackingExcluded } from "@/lib/utils/time-tracking";
import { getProfilePhotoUrl } from "@/lib/utils/profile-photos";

export type RulebookCategory = 'Work Policy' | 'Security & IT' | 'Leave & PTO' | 'Attendance' | 'Human Resources';
export type RulebookStatus = 'Draft' | 'Published' | 'Archived';

export interface CompanyRule {
  id: string;
  title: string;
  category: RulebookCategory;
  description: string;
  version: string;
  status: RulebookStatus;
  created_by: string;
  created_at: string;
  updated_at: string;
  published_at?: string;
  effective_date?: string;
  previous_version_id?: string;
  current_version_id?: string | null;
}

export interface PolicyVersion {
  id: string;
  policy_id: string;
  version_number: string;
  content: string;
  effective_date?: string | null;
  published_at?: string | null;
  status: RulebookStatus;
  created_by?: string | null;
  published_by_name?: string | null;
  created_at: string;
  is_current?: boolean;
}

const COMPANY_RULE_COLUMNS =
  'id, title, category, description, version, status, created_by, created_at, updated_at, published_at, effective_date, previous_version_id, current_version_id'

const COMPANY_RULE_VERSION_COLUMNS =
  'id, policy_id, version_number, content, effective_date, published_at, status, created_by, published_by_name, created_at, is_current'

const RULE_ACK_COLUMNS = 'id, employee_id, rule_id, version, version_id, acknowledged_at'

function computeNextVersion(currentVersion: string | undefined | null, changeType: 'Minor' | 'Major'): string {
  if (!currentVersion) return '1.0';
  const parts = String(currentVersion).split('.').map(Number);
  let major = parts[0] || 1;
  let minor = parts[1] || 0;

  if (changeType === 'Major') {
    major += 1;
    minor = 0;
  } else {
    minor += 1;
  }
  return `${major}.${minor}`;
}

const getCachedRules = unstable_cache(
  async (role: 'Admin' | 'HR' | 'Employee') => {
    const admin = await createAdminClient();
    let query = admin.from('company_rules').select(COMPANY_RULE_COLUMNS).order('created_at', { ascending: false });

    if (role === 'Employee') {
      query = query.eq('status', 'Published');
    }

    const { data, error } = await query;
    if (error) throw error;
    return (data || []) as CompanyRule[];
  },
  ['company-rules-list'],
  { tags: ['company_rules'], revalidate: 300 }
);

function safeRevalidateCompanyRulesTag() {
  try {
    revalidateTag('company_rules', { expire: 0 });
  } catch {
    // Ignore outside Next.js request context
  }
}

const internalGetRules = cache(async (role: 'Admin' | 'HR' | 'Employee') => {
  try {
    return await getCachedRules(role);
  } catch {
    const supabase = await createClient();
    let query = supabase.from('company_rules').select(COMPANY_RULE_COLUMNS).order('created_at', { ascending: false });

    if (role === 'Employee') {
      query = query.eq('status', 'Published');
    }

    const { data, error } = await query;
    if (error) {
      console.error("Error fetching rules:", error);
      return [];
    }
    return data as CompanyRule[];
  }
});

export async function getRules(role: 'Admin' | 'HR' | 'Employee') {
  return internalGetRules(role);
}

export async function createRule(rule: Omit<CompanyRule, 'id' | 'created_at' | 'updated_at' | 'version' | 'previous_version_id' | 'current_version_id'>) {
  await guardServerAction(['Admin', 'HR']);
  const supabase = await createClient();
  const publishedAt = rule.status === 'Published' ? (rule.published_at || new Date().toISOString()) : null;

  const { data: policy, error } = await supabase.from('company_rules').insert({
    ...rule,
    version: '1.0',
    published_at: publishedAt,
  }).select().single();

  if (error) throw error;

  const { data: versionRow, error: versionErr } = await supabase
    .from('company_rule_versions')
    .insert({
      policy_id: policy.id,
      version_number: '1.0',
      content: rule.description,
      effective_date: rule.effective_date || null,
      published_at: publishedAt,
      status: rule.status,
      created_by: rule.created_by,
    })
    .select()
    .single();

  if (versionErr) throw versionErr;

  const { data: updatedPolicy, error: linkErr } = await supabase
    .from('company_rules')
    .update({ current_version_id: versionRow.id })
    .eq('id', policy.id)
    .select()
    .single();

  if (linkErr) throw linkErr;

  await invalidateNotificationCache();
  safeRevalidateCompanyRulesTag();
  revalidatePath('/rulebook');
  revalidatePath('/', 'layout');
  return updatedPolicy as CompanyRule;
}

export async function updateRule(
  ruleId: string,
  updates: Partial<CompanyRule>,
  createNewVersion: boolean = false,
  changeType: 'Minor' | 'Major' = 'Minor'
) {
  await guardServerAction(['Admin', 'HR']);
  const supabase = await createClient();

  const { data: existing, error: fetchErr } = await supabase
    .from('company_rules')
    .select(COMPANY_RULE_COLUMNS)
    .eq('id', ruleId)
    .single();

  if (fetchErr || !existing) {
    throw fetchErr || new Error('Policy not found');
  }

  if (createNewVersion) {
    const nextVersion = computeNextVersion(existing.version, changeType);
    const nextStatus: RulebookStatus = (updates.status as RulebookStatus) || 'Published';
    const nextPublishedAt = nextStatus === 'Published' ? (updates.published_at || new Date().toISOString()) : null;
    const nextContent = updates.description ?? existing.description;
    const nextEffectiveDate = updates.effective_date ?? existing.effective_date ?? null;
    const nextCreatedBy = updates.created_by || existing.created_by;

    const { data: newVersionRow, error: verErr } = await supabase
      .from('company_rule_versions')
      .insert({
        policy_id: ruleId,
        version_number: nextVersion,
        content: nextContent,
        effective_date: nextEffectiveDate,
        published_at: nextPublishedAt,
        status: nextStatus,
        created_by: nextCreatedBy,
      })
      .select()
      .single();

    if (verErr) throw verErr;

    const { data: updatedPolicy, error: updErr } = await supabase
      .from('company_rules')
      .update({
        title: updates.title ?? existing.title,
        category: updates.category ?? existing.category,
        description: nextContent,
        version: nextVersion,
        status: nextStatus,
        created_by: nextCreatedBy,
        published_at: nextPublishedAt,
        effective_date: nextEffectiveDate,
        current_version_id: newVersionRow.id,
      })
      .eq('id', ruleId)
      .select()
      .single();

    if (updErr) throw updErr;

    await invalidateNotificationCache();
    safeRevalidateCompanyRulesTag();
    revalidatePath('/rulebook');
    revalidatePath('/', 'layout');
    return updatedPolicy as CompanyRule;
  }

  // Update current version in-place (e.g. Draft edits or publishing a Draft as v1.0)
  const nextStatus: RulebookStatus = (updates.status as RulebookStatus) || existing.status;
  const nextPublishedAt =
    nextStatus === 'Published'
      ? (updates.published_at || existing.published_at || new Date().toISOString())
      : existing.published_at;

  const updatePayload = {
    ...updates,
    status: nextStatus,
    ...(nextStatus === 'Published' ? { published_at: nextPublishedAt } : {}),
  };

  const { data: updatedPolicy, error: updErr } = await supabase
    .from('company_rules')
    .update(updatePayload)
    .eq('id', ruleId)
    .select()
    .single();

  if (updErr) throw updErr;

  if (existing.current_version_id) {
    await supabase
      .from('company_rule_versions')
      .update({
        content: updates.description ?? existing.description,
        effective_date: updates.effective_date ?? existing.effective_date ?? null,
        status: nextStatus,
        published_at: nextPublishedAt,
        created_by: updates.created_by ?? existing.created_by,
      })
      .eq('id', existing.current_version_id);
  }

  await invalidateNotificationCache();
  safeRevalidateCompanyRulesTag();
  revalidatePath('/rulebook');
  revalidatePath('/', 'layout');
  return updatedPolicy as CompanyRule;
}

export async function getRuleHistory(ruleId: string): Promise<PolicyVersion[]> {
  const supabase = await createClient();

  const [{ data: policy }, { data: versions, error }] = await Promise.all([
    supabase
      .from('company_rules')
      .select('id, version, current_version_id')
      .eq('id', ruleId)
      .single(),
    supabase
      .from('company_rule_versions')
      .select(COMPANY_RULE_VERSION_COLUMNS)
      .eq('policy_id', ruleId)
      .order('created_at', { ascending: false }),
  ]);

  if (error || !versions) {
    console.error("Error fetching rule history:", error);
    return [];
  }

  const creatorIds = [...new Set(versions.map((v: any) => v.created_by).filter(Boolean))] as string[];
  const nameMap = new Map<string, string>();

  if (creatorIds.length > 0) {
    const [{ data: byId }, { data: byEmpId }] = await Promise.all([
      supabase.from('profiles').select('id, employee_id, first_name, last_name').in('id', creatorIds),
      supabase.from('profiles').select('id, employee_id, first_name, last_name').in('employee_id', creatorIds),
    ]);

    for (const p of [...(byId || []), ...(byEmpId || [])]) {
      const fullName = `${p.first_name || ''} ${p.last_name || ''}`.trim();
      if (fullName) {
        nameMap.set(p.id, fullName);
        if (p.employee_id) nameMap.set(p.employee_id, fullName);
      }
    }
  }

  const mapped: PolicyVersion[] = versions.map((v: any) => {
    const isCurrent = policy?.current_version_id
      ? v.id === policy.current_version_id
      : v.version_number === policy?.version;
    return {
      id: v.id,
      policy_id: v.policy_id,
      version_number: v.version_number,
      content: v.content,
      effective_date: v.effective_date,
      published_at: v.published_at,
      status: v.status,
      created_by: v.created_by,
      published_by_name: (v.created_by && nameMap.get(v.created_by)) || 'HR / Management',
      created_at: v.created_at,
      is_current: isCurrent,
    };
  });

  // Ensure current version appears first, then older versions descending
  mapped.sort((a, b) => {
    if (a.is_current && !b.is_current) return -1;
    if (!a.is_current && b.is_current) return 1;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  return mapped;
}

export async function getAcknowledgments(employeeId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from('employee_rule_acknowledgements').select(RULE_ACK_COLUMNS).eq('employee_id', employeeId);
  if (error) return [];
  return data;
}

export async function acknowledgeRule(employeeId: string, ruleId: string, version: string, versionId?: string | null) {
  const supabase = await createClient();
  let resolvedVersionId = versionId || null;

  if (!resolvedVersionId) {
    const { data: verRow } = await supabase
      .from('company_rule_versions')
      .select('id')
      .eq('policy_id', ruleId)
      .eq('version_number', version)
      .maybeSingle();
    resolvedVersionId = verRow?.id || null;
  }

  const { error } = await supabase.from('employee_rule_acknowledgements').upsert({
    employee_id: employeeId,
    rule_id: ruleId,
    version: version,
    ...(resolvedVersionId ? { version_id: resolvedVersionId } : {}),
  }, { onConflict: 'employee_id, rule_id, version' });

  if (error) throw error;
  await invalidateNotificationCache();
  safeRevalidateCompanyRulesTag();
  revalidatePath('/rulebook');
  revalidatePath('/', 'layout');
  return true;
}

export async function deleteRule(ruleId: string) {
  await guardServerAction(['Admin', 'HR']);
  const supabase = await createClient();
  const { error } = await supabase.from('company_rules').delete().eq('id', ruleId);
  if (error) throw error;
  await invalidateNotificationCache();
  safeRevalidateCompanyRulesTag();
  revalidatePath('/rulebook');
  revalidatePath('/', 'layout');
  return true;
}

export interface PolicyAcknowledgmentCount {
  acknowledged: number;
  total: number;
}

export interface PolicyAcknowledgmentEmployeeRow {
  userId: string;
  employeeId: string;
  name: string;
  department: string;
  profilePhoto: string | null;
  status: 'Acknowledged' | 'Pending';
  acknowledgedAt: string | null;
}

export interface PolicyAcknowledgmentStatusResult {
  policyId: string;
  policyTitle: string;
  versionNumber: string;
  versions: Array<{
    id: string;
    version_number: string;
    is_current: boolean;
    published_at: string | null;
    created_at: string;
  }>;
  summary: {
    acknowledged: number;
    pending: number;
    total: number;
    percentage: number;
  };
  departments: string[];
  rows: PolicyAcknowledgmentEmployeeRow[];
  totalFiltered: number;
  page: number;
  pageSize: number;
}

function normalizeVer(v: string | number | undefined | null): string {
  if (!v) return '1.0';
  const s = String(v).trim();
  return s.includes('.') ? s : `${s}.0`;
}

function toISTDateString(isoOrDate?: string | null): string | null {
  if (!isoOrDate) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) return isoOrDate;
  const d = new Date(isoOrDate);
  if (isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

interface AudienceMember {
  userId: string;
  employeeId: string;
  name: string;
  department: string;
  profilePhoto: string | null;
  identifiers: string[];
  joiningDate: string | null;
  deactivatedAt: string | null;
}

async function loadActiveTimeTrackingAudience(admin: any): Promise<AudienceMember[]> {
  const [{ data: profiles }, { data: onboardings }] = await Promise.all([
    admin
      .from('profiles')
      .select('id, employee_id, first_name, last_name, role, department, is_active, deactivated_at'),
    admin
      .from('employee_onboarding')
      .select('id, employee_id_number, first_name, last_name, department, joining_date, employment_status, deactivated_at, profile_photo'),
  ]);

  const onboardingMap = new Map<string, any>();
  for (const onb of onboardings || []) {
    if (onb.employee_id_number) onboardingMap.set(String(onb.employee_id_number), onb);
    if (onb.id) onboardingMap.set(String(onb.id), onb);
  }

  const members: AudienceMember[] = [];
  for (const p of profiles || []) {
    const onb =
      (p.employee_id ? onboardingMap.get(String(p.employee_id)) : null) ||
      onboardingMap.get(String(p.id)) ||
      null;

    const fullName = `${p.first_name || onb?.first_name || ''} ${p.last_name || onb?.last_name || ''}`.trim();

    // Same exclusion rule as Time Tracking (admin, superadmin)
    if (
      isTimeTrackingExcluded({
        id: p.id,
        role: p.role,
        employee_id: p.employee_id || onb?.employee_id_number,
        first_name: p.first_name,
        last_name: p.last_name,
        name: fullName,
      })
    ) {
      continue;
    }

    // Active status checks
    if (p.is_active === false || p.deactivated_at != null) continue;
    if (onb) {
      const empStatus = (onb.employment_status || '').toLowerCase().trim();
      if (empStatus === 'inactive' || empStatus === 'terminated' || (empStatus && empStatus !== 'active')) {
        continue;
      }
      if (onb.deactivated_at != null) continue;
    }

    const identifiers = [...new Set([p.id, p.employee_id, onb?.id, onb?.employee_id_number].filter(Boolean).map(String))];

    members.push({
      userId: String(p.id),
      employeeId: String(p.employee_id || onb?.employee_id_number || p.id),
      name: fullName || p.employee_id || 'Employee',
      department: (onb?.department || p.department || 'General').trim() || 'General',
      profilePhoto: getProfilePhotoUrl(onb?.profile_photo || null),
      identifiers,
      joiningDate: toISTDateString(onb?.joining_date),
      deactivatedAt: p.deactivated_at || onb?.deactivated_at || null,
    });
  }

  return members;
}

function filterAudienceForVersion(members: AudienceMember[], versionPublishedAt?: string | null): AudienceMember[] {
  const publishedDateIST = toISTDateString(versionPublishedAt);
  return members.filter((m) => {
    if (publishedDateIST && m.joiningDate && m.joiningDate > publishedDateIST) {
      return false;
    }
    if (versionPublishedAt && m.deactivatedAt) {
      const deactTime = new Date(m.deactivatedAt).getTime();
      const pubTime = new Date(versionPublishedAt).getTime();
      if (!isNaN(deactTime) && !isNaN(pubTime) && deactTime < pubTime) {
        return false;
      }
    }
    return true;
  });
}

function buildAckLookup(acks: any[]): Map<string, string> {
  // key: `${rule_id}_${normalizedVersion}_${employee_id}` -> acknowledged_at
  const map = new Map<string, string>();
  for (const a of acks || []) {
    const key = `${a.rule_id}_${normalizeVer(a.version)}_${a.employee_id}`;
    if (!map.has(key)) {
      map.set(key, a.acknowledged_at);
    }
  }
  return map;
}

function evaluateAudienceStatus(
  audience: AudienceMember[],
  ackLookup: Map<string, string>,
  policyId: string,
  versionNumber: string
): PolicyAcknowledgmentEmployeeRow[] {
  const normV = normalizeVer(versionNumber);
  return audience.map((m) => {
    let ackedAt: string | null = null;
    for (const ident of m.identifiers) {
      const found = ackLookup.get(`${policyId}_${normV}_${ident}`);
      if (found) {
        ackedAt = found;
        break;
      }
    }
    return {
      userId: m.userId,
      employeeId: m.employeeId,
      name: m.name,
      department: m.department,
      profilePhoto: m.profilePhoto,
      status: ackedAt ? 'Acknowledged' : 'Pending',
      acknowledgedAt: ackedAt,
    };
  });
}

export async function getRuleAcknowledgmentCounts(): Promise<Record<string, PolicyAcknowledgmentCount>> {
  await guardServerAction(['Admin', 'HR']);
  const admin = await createAdminClient();

  const [{ data: rules }, { data: acks }, members] = await Promise.all([
    admin.from('company_rules').select('id, version, published_at, created_at'),
    admin.from('employee_rule_acknowledgements').select('rule_id, version, employee_id, acknowledged_at'),
    loadActiveTimeTrackingAudience(admin),
  ]);

  const ackLookup = buildAckLookup(acks || []);
  const result: Record<string, PolicyAcknowledgmentCount> = {};

  for (const r of rules || []) {
    const audience = filterAudienceForVersion(members, r.published_at || r.created_at);
    const rows = evaluateAudienceStatus(audience, ackLookup, r.id, r.version || '1.0');
    const acknowledged = rows.filter((row) => row.status === 'Acknowledged').length;
    result[r.id] = { acknowledged, total: rows.length };
  }

  return result;
}

export async function getPolicyAcknowledgmentStatus(params: {
  policyId: string;
  versionNumber?: string;
  filter?: 'all' | 'acknowledged' | 'pending';
  search?: string;
  department?: string;
  page?: number;
  pageSize?: number;
}): Promise<PolicyAcknowledgmentStatusResult> {
  await guardServerAction(['Admin', 'HR']);
  const admin = await createAdminClient();

  const {
    policyId,
    versionNumber,
    filter = 'all',
    search = '',
    department = 'all',
    page = 1,
    pageSize = 20,
  } = params;

  const [{ data: policy, error: polErr }, { data: rawVersions }, { data: acks }, members] = await Promise.all([
    admin.from('company_rules').select(COMPANY_RULE_COLUMNS).eq('id', policyId).single(),
    admin
      .from('company_rule_versions')
      .select('id, version_number, published_at, created_at')
      .eq('policy_id', policyId)
      .order('created_at', { ascending: false }),
    admin
      .from('employee_rule_acknowledgements')
      .select('rule_id, version, employee_id, acknowledged_at')
      .eq('rule_id', policyId),
    loadActiveTimeTrackingAudience(admin),
  ]);

  if (polErr || !policy) {
    throw polErr || new Error('Policy not found');
  }

  // Fallback if company_rule_versions hasn't been migrated yet
  const versions =
    rawVersions && rawVersions.length > 0
      ? rawVersions.map((v: any) => ({
          id: v.id,
          version_number: normalizeVer(v.version_number),
          is_current: policy.current_version_id
            ? v.id === policy.current_version_id
            : normalizeVer(v.version_number) === normalizeVer(policy.version),
          published_at: v.published_at || null,
          created_at: v.created_at,
        }))
      : [
          {
            id: policy.id,
            version_number: normalizeVer(policy.version),
            is_current: true,
            published_at: policy.published_at || null,
            created_at: policy.created_at,
          },
        ];

  versions.sort((a: any, b: any) => {
    if (a.is_current && !b.is_current) return -1;
    if (!a.is_current && b.is_current) return 1;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  const targetNormVersion = versionNumber ? normalizeVer(versionNumber) : normalizeVer(policy.version);
  const targetVersionObj =
    versions.find((v: any) => v.version_number === targetNormVersion) || versions[0];

  const audience = filterAudienceForVersion(
    members,
    targetVersionObj?.published_at || targetVersionObj?.created_at || policy.published_at || policy.created_at
  );

  const ackLookup = buildAckLookup(acks || []);
  const allRows = evaluateAudienceStatus(audience, ackLookup, policyId, targetVersionObj.version_number);

  const total = allRows.length;
  const acknowledged = allRows.filter((r) => r.status === 'Acknowledged').length;
  const pending = total - acknowledged;
  const percentage = total > 0 ? Math.round((acknowledged / total) * 100) : 0;

  const departments = [...new Set(allRows.map((r) => r.department).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b)
  );

  // Filter
  let filtered = allRows;
  if (filter === 'acknowledged') {
    filtered = filtered.filter((r) => r.status === 'Acknowledged');
  } else if (filter === 'pending') {
    filtered = filtered.filter((r) => r.status === 'Pending');
  }

  if (department && department !== 'all') {
    filtered = filtered.filter((r) => r.department === department);
  }

  if (search.trim()) {
    const q = search.toLowerCase().trim();
    filtered = filtered.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        r.employeeId.toLowerCase().includes(q)
    );
  }

  // Pending first by default, then alphabetical by name
  filtered.sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'Pending' ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });

  const totalFiltered = filtered.length;
  const safePage = Math.max(1, page);
  const safePageSize = Math.max(1, Math.min(100, pageSize));
  const offset = (safePage - 1) * safePageSize;
  const pagedRows = filtered.slice(offset, offset + safePageSize);

  return {
    policyId: policy.id,
    policyTitle: policy.title,
    versionNumber: targetVersionObj.version_number,
    versions,
    summary: {
      acknowledged,
      pending,
      total,
      percentage,
    },
    departments,
    rows: pagedRows,
    totalFiltered,
    page: safePage,
    pageSize: safePageSize,
  };
}

export async function sendPolicyAcknowledgmentReminder(
  policyId: string,
  versionNumber: string
): Promise<{ success: boolean; sentCount: number }> {
  await guardServerAction(['Admin', 'HR']);
  const admin = await createAdminClient();

  const statusRes = await getPolicyAcknowledgmentStatus({
    policyId,
    versionNumber,
    filter: 'pending',
    page: 1,
    pageSize: 10000,
  });

  const pendingUserIds = [...new Set(statusRes.rows.map((r) => r.userId).filter(Boolean))];
  if (pendingUserIds.length === 0) {
    return { success: true, sentCount: 0 };
  }

  const nowIso = new Date().toISOString();
  const records = pendingUserIds.map((uid) => ({
    user_id: uid,
    title: `Reminder: Acknowledge ${statusRes.policyTitle} (v${statusRes.versionNumber})`,
    message: `Please review and acknowledge "${statusRes.policyTitle}" (v${statusRes.versionNumber}) in the Company Rulebook.`,
    link: '/rulebook',
    type: 'rulebook',
    is_read: false,
    metadata: {
      policy_id: policyId,
      version: statusRes.versionNumber,
      is_reminder: true,
    },
    created_at: nowIso,
  }));

  const { error } = await admin.from('notifications').insert(records);
  if (error && error.code !== 'PGRST205') {
    throw error;
  }

  await invalidateNotificationCache();
  safeRevalidateCompanyRulesTag();
  revalidatePath('/rulebook');
  revalidatePath('/', 'layout');

  return { success: true, sentCount: pendingUserIds.length };
}
