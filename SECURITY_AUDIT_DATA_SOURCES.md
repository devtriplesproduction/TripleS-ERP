# Security Audit Trail — Data Sources & Architecture Audit

**Scope:** Read-only audit of Employee Profile → **Activity** tab (`Login & Security Audit Trail`), **Authentication & Session History** table, and **Security Audit Record Details** popup.  
**Audit Date:** 2026-11-27 (IST)  
**Target Reference Employee:** Omkar Sawant (`EMP-003`, `employee_onboarding.id = 2b22862a-3817-4d87-9c60-9ecdb4e0a6c6`, `auth.users.id / profiles.id = 3f1a7db7-0ebf-45a7-b5a9-f9a0a393c023`)

---

## Executive Summary of Storage Reality

1. **`public.security_audit_logs` does NOT exist in the live Supabase database.** Querying it returns `PGRST205` (`Could not find the table 'public.security_audit_logs' in the schema cache`). In addition, `isSecurityAuditLogsTableAvailable` is hardcoded to `false` in `lib/utils/audit-logger.ts:418`.
2. **All `logSecurityEvent()` writes only persist locally** into an in-memory ring buffer (`memoryAuditBuffer`, max 500) and a local JSON file (`scratch/security_audit_logs_store.json` + `/tmp/security_audit_logs_store.json`).
3. **`public.time_sessions` is missing the network/device telemetry columns** from `supabase/migrations/20261104140000_add_network_metadata_to_time_sessions.sql` (`42703: column time_sessions.ip_address does not exist`). As a result, `POST /api/time-tracking/session` falls back to `corePayload` (without IP, location, browser, OS, or user agent), and `getEmployeeAuditLogs()` synthesizes **two** audit rows per completed `time_sessions` row using **hardcoded** `TripleS Time Tracker v1.0.0` / `Electron 34.2.0 (Windows)` fallbacks.

---

## 1. Field-by-Field Data Source Table

### Entry Point
| UI Element | Component File & Line | Server Action / API | Source | Classification |
|---|---|---|---|---|
| Employee Activity Tab | `components/hr/onboarding/employee-details-modal.tsx:2054-2056` | Renders `<EmployeeSecurityAuditTab employee={employee} />` | `employee` prop from Employee Details Modal | Real |

### 1) KPI Cards

| UI Label | Component File & Line | API / Server Action | DB Table & Column / Source | Computation / Formula / Filters / TZ | Writer & Trigger | Classification |
|---|---|---|---|---|---|---|
| **Total Attempts** | `components/hr/onboarding/employee-security-audit-tab.tsx:420-434` (`data?.summary.totalAttempts`) | `getEmployeeAuditLogs()` (`lib/actions/security-audit.ts:81, 462`) | Merged `time_sessions` (via `sess_login_<id>`) + `scratch/security_audit_logs_store.json` (`security_audit_logs` skipped) | `allRecords.filter(r => r.event_type === 'login_success' \|\| r.event_type === 'login_failed').length`. Computed server-side over **all** `allRecords` **before** status/date/search filters and pagination. | `loginAction`, `POST /api/time-tracking/session` (`start`), `time_sessions` rows | **Derived** (combines web `login_success`/`login_failed` + synthetic `sess_login_` from `time_sessions`) |
| **Successful Logins** | `components/hr/onboarding/employee-security-audit-tab.tsx:436-450` (`data?.summary.successfulLogins`) | `getEmployeeAuditLogs()` (`lib/actions/security-audit.ts:463`) | Same as above | `allRecords.filter(r => r.event_type === 'login_success' && r.status === 'Success').length`. All-time, pre-filter. | Same as above | **Derived** |
| **Failed Attempts** | `components/hr/onboarding/employee-security-audit-tab.tsx:452-466` (`data?.summary.failedLogins`) | `getEmployeeAuditLogs()` (`lib/actions/security-audit.ts:464`) | `scratch/security_audit_logs_store.json` (and `security_audit_logs` if enabled) | `allRecords.filter(r => r.event_type === 'login_failed' \|\| (r.status === 'Failed' && r.event_type.includes('login'))).length`. All-time, pre-filter. | `loginAction` on `signInWithPassword` error or inactive account | **Real** (but local-file-only & drops unknown-email matches) |
| **Active Sessions** | `components/hr/onboarding/employee-security-audit-tab.tsx:468-485` (`data?.summary.activeSessions`) | `getEmployeeAuditLogs()` (`lib/actions/security-audit.ts:454-460, 465`) | `time_sessions` (`status`, `clock_out`) + `scratch/security_audit_logs_store.json` (`session_status`, `session_id`) | Counts unique `r.session_id` where `r.session_status === 'Active'`. For `time_sessions`: `['working', 'on_break', 'Working', 'On Break'].includes(s.status) && !s.clock_out`. For JSON store: `session_status === 'Active'` unless `session_id` is in `revokedSessionIds`. | `loginAction` sets `Active`; `POST /api/time-tracking/session` (`start`) sets `working`; `revokeSessionAction` / `end` updates status | **Derived** (inflated by un-expired web logins) |
| **Green Dot (pulsing)** | `components/hr/onboarding/employee-security-audit-tab.tsx:478-480` | UI-only | `data?.summary.activeSessions` | Rendered when `(data?.summary.activeSessions || 0) > 0` | Client render | **Derived** (UI indicator) |

### 2) Authentication & Session History Table

| UI Label | Component File & Line | API / Server Action | DB Table & Column / Source | Computation / Formula / Filters / TZ | Writer & Trigger | Classification |
|---|---|---|---|---|---|---|
| **Record Count (`N records`)** | `components/hr/onboarding/employee-security-audit-tab.tsx:564-566` (`data?.totalCount`) | `getEmployeeAuditLogs()` (`lib/actions/security-audit.ts:530, 538`) | Merged `time_sessions` (up to 2 rows/session) + JSON store | `filtered.length` after Status, Time Range, and Search filters, **before** pagination (`slice`). | Same as table rows | **Derived** |
| **Date & Time (IST)** | `employee-security-audit-tab.tsx:598, 627-630` | `getEmployeeAuditLogs()` (`lib/actions/security-audit.ts:265, 304, 451`) | `time_sessions.clock_in` (login), `time_sessions.clock_out` (logout), or `record.created_at` (JSON store) | Stored as UTC ISO timestamps; formatted in browser with `formatToKolkataTime()` (`lib/utils/device-parser.ts:718-736`) using `Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata' })`. | `time_sessions` insert/update or `logSecurityEvent()` (`new Date().toISOString()`) | **Real** (UTC stored, IST display) |
| **Auth Method sub-label** (under Date & Time) | `employee-security-audit-tab.tsx:631-633` | `getEmployeeAuditLogs()` (`lib/actions/security-audit.ts:236, 278`) | `record.auth_method` | `time_sessions`: hardcoded `'TripleS Time Tracker (Desktop)'` (login) / `'Session Termination'` (logout). Web: `'Password'` (`actions/auth.actions.ts:314`). | `getEmployeeAuditLogs` / `loginAction` / `session/route.ts` | **Placeholder/Hardcoded** for `time_sessions`; **Real** for JSON store |
| **Event / Status** | `employee-security-audit-tab.tsx:599, 637-646, 227-282` (`getEventBadge`) | `getEmployeeAuditLogs()` | `event_type`, `status`, `is_suspicious`, `flag_reason` | Mapping: `is_suspicious \|\| event_type==='suspicious_attempt'` → amber badge (`flag_reason \|\| 'Unusual Activity'`); `status==='Failed' \|\| event_type==='login_failed'` → `Failed Login`; `login_success` → `Login Success`; `logout` → `Logged Out`; `password_change` → `Password Change`; `session_revoked` → `Session Revoked`. Note: `"Session Termination"` is the `auth_method` sub-label on `sess_logout_*` rows, while its badge is `Logged Out`. | `loginAction`, `logoutAction`, `session/route.ts`, `password.ts`, `deactivation.ts`, `revokeSessionAction` | **Derived** (synthesized from `time_sessions` + JSON store) |
| **Source IP** | `employee-security-audit-tab.tsx:601-610, 649-681` | `getEmployeeAuditLogs()` (`lib/actions/security-audit.ts:216-219, 366-370`) | `time_sessions.ip_address` (missing column → `undefined`) or JSON store `ip_address` | `resolveClientMetadata()` (`lib/utils/device-parser.ts:205-284`) checks `x-vercel-forwarded-for`, `cf-connecting-ip`, `true-client-ip`, `x-real-ip`, `x-forwarded-for`; in dev falls back to `'::1'`; in prod returns `null` if absent. UI shows `"Unavailable"` when `ip_address` is `null`. | `loginAction`, `logoutAction`, `session/route.ts` | **Real** in JSON store (`::1` in local dev); **Unavailable/Missing** on `time_sessions` |
| **Location** | `employee-security-audit-tab.tsx:682-699` | `getEmployeeAuditLogs()` (`lib/actions/security-audit.ts:220, 372-415`) | `time_sessions.location` (missing column) or JSON store `location` | `resolveIpGeolocation()` (`lib/utils/ip-geolocation.ts:157-345`): Localhost → `'Localhost (Development Environment)'`; Private → `'Private / Corporate Network'`; Public → Vercel/CF headers or `ipinfo.io`/`ip-api.com`; No IP → `'Not captured'`. UI `formatLocationDisplay()` maps missing/`Unknown` to `'Not captured'`. | Same as Source IP | **Real/Derived** when IP exists; **Not captured** on `time_sessions` |
| **Browser & Operating System** | `employee-security-audit-tab.tsx:611, 703-723, 365-380` (`getClientDisplay`) | `getEmployeeAuditLogs()` (`lib/actions/security-audit.ts:221-224, 248-251, 417-420`) | `time_sessions.browser/os/client_type/app_version` (missing columns) or JSON store | If `client_type === 'desktop_app'`, UI displays `TripleS Time Tracker v{app_version}` + `runtime` (`Electron 34.2.0 (Windows)`). **For `time_sessions` rows**, `security-audit.ts:221-251` hardcodes `browser='TripleS Time Tracker'`, `os='Windows 11 / 10'`, `app_name='TripleS Time Tracker'`, `app_version='1.0.0'`, `runtime='Electron 34.2.0 (Windows)'`. For web JSON rows, `parseDetailedUserAgent()` parses the real `user-agent` (e.g., `Chrome 157`, `Chrome 158`). | `getEmployeeAuditLogs` (fallback) or `logSecurityEvent` (`parseDetailedUserAgent`) | **Placeholder/Hardcoded** for `time_sessions`; **Real** for JSON store |
| **Session Status** | `employee-security-audit-tab.tsx:612, 726-728, 284-309` (`getSessionPill`) | `getEmployeeAuditLogs()` (`lib/actions/security-audit.ts:213-214, 245, 287, 349-363`) | `time_sessions.status` + `clock_out`, JSON store `session_status`, `revokedSessionIds` | `Active` (green pulsing dot) if `session_status === 'Active'`; `Revoked` if `session_status === 'Revoked'` or `session_id` in `revokedSessionIds`; otherwise `Expired` (default branch in `getSessionPill` also renders `Logged Out` as `Expired`). | `loginAction`, `session/route.ts`, `revokeSessionAction` | **Derived** |
| **Session Identifier** | `employee-security-audit-tab.tsx:729-733` | `getEmployeeAuditLogs()` (`lib/actions/security-audit.ts:244, 286`) | `time_sessions.id` (UUID) or JSON store `session_id` (`sess_<8hex>` or `null`) | Displayed verbatim in monospace under Session Status pill. | `time_sessions` UUID or `loginAction` (`sess_${randomUUID().slice(0,8)}`) | **Real** (DB UUID for tracker) / **Synthetic** (`sess_*` for web) |

### 3) Filters

| UI Control | Component File & Line | Server Action Parameter & Filter Logic | Coverage / Behavior |
|---|---|---|---|
| **Status** (`All Statuses`, `Success`, `Failed`, `Suspicious / Flagged`) | `employee-security-audit-tab.tsx:504-527` | `filter.status` (`lib/actions/security-audit.ts:471-480`) | `success` → `r.status === 'Success'`; `failed` → `r.status === 'Failed'`; `suspicious` → `r.is_suspicious \|\| r.event_type === 'suspicious_attempt'`. |
| **Time Range** (`All Time`, `Today`, `Last 7 Days`, `Last 30 Days`) | `employee-security-audit-tab.tsx:530-553` | `filter.dateRange` (`lib/actions/security-audit.ts:482-506`) | `today`: compares `YYYY-MM-DD` of `r.created_at` in `Asia/Kolkata` against today in `Asia/Kolkata`. `7days` / `30days`: rolling `now - 7*24h` / `now - 30*24h` against `new Date(r.created_at)`. |
| **Search Box** (300ms debounce) | `employee-security-audit-tab.tsx:96-103, 491-499` | `filter.search` (`lib/actions/security-audit.ts:508-525`) | Case-insensitive `.includes(q)` across **10 fields**: `ip_address`, `location`, `browser`, `os`, `device`, `event_type`, `status`, `flag_reason`, `auth_method`, `session_id`. (Does **not** search `app_name`, `runtime`, `user_agent`, `employee_name`, or `id`.) |

### 4) Security Audit Record Details Popup

| UI Label | Component File & Line | Source Field | Computation / Notes | Classification |
|---|---|---|---|---|
| **Audit Event** | `employee-security-audit-tab.tsx:841-843` | `getEventBadge(selectedRecord)` | Same badge mapping as table `Event / Status`. | Derived |
| **Session Status** | `employee-security-audit-tab.tsx:845-847, 887-890` | `getSessionPill(selectedRecord.session_status)` | Same pill mapping as table (`Active`, `Revoked`, or `Expired`). | Derived |
| **Login Timestamp (IST)** | `employee-security-audit-tab.tsx:874-877` | `formatToKolkataTime(selectedRecord.created_at)` | Note: For `logout` rows, this still displays `created_at` (the logout timestamp) under the label `"Login Timestamp (IST)"`. | Real (UTC → IST) |
| **Authentication Method** | `employee-security-audit-tab.tsx:881-884` | `selectedRecord.auth_method \|\| 'Password'` | From `time_sessions` hardcoded fallback or JSON store. | Hardcoded (`time_sessions`) / Real (web) |
| **Session Identifier** | `employee-security-audit-tab.tsx:893-912` | `selectedRecord.session_id \|\| 'Not assigned'` | Full `time_sessions.id` UUID or synthetic `sess_<8hex>` with Copy button. | Real / Synthetic |
| **Time Tracker Work Session** (section) | `employee-security-audit-tab.tsx:918-956` | Shown if `clock_in \|\| clock_out \|\| worked_minutes != null \|\| active_minutes != null \|\| client_type === 'desktop_app'` | Reads `time_sessions` fields (or `metadata.*`). | Real |
| ↳ **Clock-in Timestamp** | `employee-security-audit-tab.tsx:926-929` | `selectedRecord.clock_in` | `formatToKolkataTime(selectedRecord.clock_in)` or `'—'`. | Real |
| ↳ **Clock-out Timestamp** | `employee-security-audit-tab.tsx:933-938` | `selectedRecord.clock_out` | `formatToKolkataTime(clock_out)`; if null and `session_status === 'Active'`, displays `'Active / In Progress'`; otherwise `'—'`. | Real / Derived status text |
| ↳ **Worked / Active Duration** | `employee-security-audit-tab.tsx:941-953` | `worked_minutes`, `active_minutes` | `{n} mins` or `'—'`. | Real |
| **Revoke Session** (button & confirmation modal) | `employee-security-audit-tab.tsx:744-754, 1150-1161, 180-211` | `revokeSessionAction(sessionId, employeeId)` (`lib/actions/security-audit.ts:549-594`) | Calls `updateSessionStatus(sessionId, 'Revoked')` (`lib/utils/audit-logger.ts:449-508`) + logs a `session_revoked` event. **Updates:** (1) `memoryAuditBuffer` & `scratch/security_audit_logs_store.json` (`session_status = 'Revoked'`), (2) `time_sessions` (`status = 'completed'`, `clock_out = now`) where `id = sessionId`, (3) `security_audit_logs` is skipped (`isSecurityAuditLogsTableAvailable = false`). **Does NOT invalidate the real Supabase Auth session/JWT** (`admin.auth.admin.signOut` is never called, and web `sess_*` IDs are not linked to Supabase `auth.sessions`). | **Flag-only** for web sessions; closes `time_sessions` row for desktop sessions |

---

## 2. Write Paths & Why IP / Location Are Empty

| Event / Flow | Entry Point (File & Line) | What Is Written & Where | Captured Telemetry (IP, UA, Geo) | Why IP & Location Are Empty |
|---|---|---|---|---|
| **Web Login (Success)** | `actions/auth.actions.ts:79-350` (`loginAction`) | `logSecurityEvent({ eventType: 'login_success', status: 'Success', sessionId: 'sess_...', sessionStatus: 'Active', ... })` → **JSON store + memory only** | `resolveClientMetadata(headerStore)` (IP + geo) + `parseDetailedUserAgent(userAgent, headerStore)` | In local dev, `ip` is `'::1'` and `location` is `'Localhost (Development Environment)'`. In production without proxy headers, `ip` is `null` and `location` is `'Not captured'`. |
| **Web Login (Failed)** | `actions/auth.actions.ts:126-199` (bad credentials) & `239-279` (inactive/deactivated) | `logSecurityEvent({ eventType: 'login_failed', status: 'Failed', ... })` → **JSON store + memory only** | Same as Web Login (Success) | Same as above. Note: `attempted_email` is **not** saved in `metadata`. |
| **Web Logout** | `actions/auth.actions.ts:355-406` (`logoutAction`) | `logSecurityEvent({ eventType: 'logout', status: 'Success', sessionStatus: 'Logged Out', ... })` → **JSON store + memory only** | Same as Web Login (Success) | `sessionId` is **omitted** (`null`), and `updateSessionStatus` is **never called**, leaving prior `Active` web sessions open. |
| **Desktop Tracker Login / Clock-in** | `app/api/time-tracking/session/route.ts:49-143` (`action: 'start'`) | 1. `time_sessions.upsert(fullPayload)` → falls back to `corePayload` on `PGRST204`<br>2. `logSecurityEvent({ eventType: 'login_success', sessionId: newSessionId, ... })` → **JSON store + memory** | `resolveClientMetadata(req.headers)` + `parseDetailedUserAgent(userAgent, req.headers)` | **Two causes:** (1) `time_sessions` in Supabase lacks `ip_address`, `location`, `user_agent`, `browser`, `os`, `device`, `client_type`, `app_version` (`42703` / `PGRST204`), so `corePayload` drops all telemetry! (2) `security_audit_logs` table doesn't exist, and in serverless/production `/tmp` or `scratch/` isn't shared across instances/restarts, so `getEmployeeAuditLogs` reads `time_sessions` where `ip_address` is `undefined` → `"Unavailable"` / `"Not captured"`. |
| **Desktop Tracker Clock-out / Session Termination** | `app/api/time-tracking/session/route.ts:199-243` (`action: 'end'`) | 1. Updates `time_sessions` (`clock_out`, `status: 'completed'`)<br>2. `updateSessionStatus(sessionId, 'Expired')`<br>3. `logSecurityEvent({ eventType: 'logout', authMethod: 'Session Termination', sessionStatus: 'Expired', ... })` | Same as Desktop Start | Same as Desktop Start. |
| **Session Revocation** | `lib/actions/security-audit.ts:549-594` (`revokeSessionAction`) & `lib/actions/deactivation.ts:501` | `updateSessionStatus(sessionId, 'Revoked')` + `logSecurityEvent({ eventType: 'session_revoked', ... })` | `resolveClientMetadata(headerStore)` + `user-agent` of the **admin** performing the revocation | Captures admin's IP/UA, not the employee's. |
| **Password Change / Reset** | `lib/actions/password.ts:86, 677` | `logSecurityEvent({ eventType: 'password_change' / 'password_reset', ... })` → **JSON store + memory only** | `resolveClientMetadata` + `user-agent` | Same as Web Login. |
| **Token Refresh** | `lib/actions/deactivation.ts:693` (only used on reactivation!) | **No write path exists** for normal Supabase JWT/session refresh in `lib/auth.ts`, `lib/supabase/*`, or `proxy.ts`. | None | Normal token refreshes are never logged. |

---

## 3. Consistency Checks — Omkar Sawant (`EMP-003`)

Live read-only inspection of Supabase (`time_sessions`, `employee_onboarding`, `profiles`, `auth.users`) and `scratch/security_audit_logs_store.json` on **2026-11-27**:

### Actual Database & Store Counts for `EMP-003`
- **`time_sessions` (Supabase):** **22 rows** total (`21` with `status: 'completed'` and `clock_out` set; `1` started `2026-11-27T04:31:10.586+00:00` with `status: 'working'` and `clock_out: null`). `0` rows have `ip_address`, `user_agent`, `browser`, or `client_type` (columns do not exist in DB).
- **`security_audit_logs` (Supabase):** **0 rows** — table does not exist (`PGRST205`).
- **`scratch/security_audit_logs_store.json`:** **234 rows** total; **19 rows** match `EMP-003`:
  - `14` × `login_success` (`status: 'Success'`, `session_status: 'Active'`, all with `ip: '::1'`, `Chrome 157`/`158`, `sess_*` IDs)
  - `5` × `logout` (`status: 'Success'`, `session_status: 'Logged Out'`, all with `session_id: null`)
  - `0` × `login_failed`

### Answers to Specific Checks (6a – 6e)

- **6a) Why Total Attempts showed `35` while History showed `61` records:**
  - `totalAttempts` (`lib/actions/security-audit.ts:462`) counts **only** `event_type === 'login_success' || event_type === 'login_failed'`. It excludes `logout` (and `password_change`, `session_revoked`, etc.).
  - Meanwhile, `totalCount` (the table) includes **all** event types, and every completed `time_sessions` row generates **two** synthetic records (`sess_login_<id>` + `sess_logout_<id>`).
  - Exact reconciliation at the time of the `35 / 61 / 14` observation (when `time_sessions` had 21 completed sessions, prior to the 22nd session started on 2026-11-27):
    - `Total Attempts` = `21` (`sess_login_*`) + `14` (JSON `login_success`) = **35**
    - `History records` = `21` (`sess_login_*`) + `21` (`sess_logout_*`) + `14` (JSON `login_success`) + `5` (JSON `logout`) = **61**
    - *(With the 22nd active `time_sessions` row added today, live counts are `36` attempts, `62` history records, and `15` active sessions.)*

- **6b) Why Active Sessions showed `14` for one employee, and whether stale sessions expire:**
  - All **14** `Active` sessions came from the **14** web `login_success` rows in `scratch/security_audit_logs_store.json` (while the 21 completed `time_sessions` rows were `'Expired'`).
  - **Stale sessions are NEVER expired:**
    1. `logoutAction` (`actions/auth.actions.ts:366-399`) logs a `logout` event with `sessionId: null` and **never** calls `updateSessionStatus()` to mark the prior `login_success` session as `'Logged Out'`.
    2. There is **no** background expiry job, **no** token TTL check in `getEmployeeAuditLogs()`, and **no** auto-close/cleanup job for `time_sessions` if the desktop Time Tracker app crashes or closes without calling `action: 'end'`.

- **6c) Failed Attempts = `0`, Successful = `35` — are failed logins logged (including unknown emails)?**
  - `loginAction` (`actions/auth.actions.ts:160-193`) **does** call `logSecurityEvent({ eventType: 'login_failed', status: 'Failed', ... })` on `signInWithPassword` errors, even for unknown emails (where `userId`, `employeeId`, `employeeIdNumber` are `null`).
  - **Gap:** `loginAction` does **not** store `attempted_email` in `metadata` (only `failure_reason`), even though `getEmployeeAuditLogs` (`lib/actions/security-audit.ts:323`) checks `m.metadata?.attempted_email`. Thus, unknown-email failed attempts are orphaned and never appear on any employee's tab, and failed logins using an unrecognized email alias for an existing employee also fail to match.
  - For `EMP-003`, there are genuinely `0` failed logins in `scratch/security_audit_logs_store.json` (the 89 `Failed` entries in the JSON store are from password-policy/RBAC test runs on 2026-11-05).

- **6d) Time zone handling:**
  - Confirmed: `created_at`, `clock_in`, and `clock_out` are stored in **UTC** (`new Date().toISOString()` / PostgreSQL `TIMESTAMPTZ`) and converted to **IST (`Asia/Kolkata`)** on display via `formatToKolkataTime()` (`lib/utils/device-parser.ts:718-736`).
  - Date-range filter `"Today"` (`lib/actions/security-audit.ts:486-495`) also evaluates `Asia/Kolkata` calendar dates.
  - Note: `time_sessions.session_date` (`app/api/time-tracking/session/route.ts:38-43`) is stored as an IST `YYYY-MM-DD` date string, not UTC.

- **6e) Pagination & KPI calculation scope:**
  - **Table:** Server-side paginated at **10 records per page** (`pageSize = 10` in `employee-security-audit-tab.tsx:156`, sliced in `lib/actions/security-audit.ts:528-535`).
  - **KPIs:** Calculated **server-side** over `allRecords` **before** pagination and **before** status/dateRange/search filters (`lib/actions/security-audit.ts:454-466`).
  - **Implicit caps:** `memoryAuditBuffer` is capped at `500` records (`audit-logger.ts:119`), and `getCachedAuthUsers()` calls `admin.auth.admin.listUsers({ perPage: 100 })` (`security-audit.ts:70`), which silently truncates auth-user email matching if >100 users exist.

---

## 4. Security Review

| Question | Finding | Evidence |
|---|---|---|
| **Who can call these endpoints?** | `getEmployeeAuditLogs` requires authenticated user; allows `['HR', 'Admin', 'Super Admin']` or self (`isSelf`). `revokeSessionAction` requires `['HR', 'Admin', 'Super Admin']`. | `lib/actions/security-audit.ts:85-88, 175-182, 553-556` |
| **Can a user read another employee's logs?** | **No** (for ordinary employees/managers). Server action throws `'Access denied'` if `!isAdminOrHr && !isSelf`. Note: UI still renders the "Revoke" button to non-admins if viewing their own active session, though the server action rejects it. | `lib/actions/security-audit.ts:175-182`; `employee-security-audit-tab.tsx:744, 1150` |
| **Is the log truly append-only?** | **No.** While SQL RLS (`20261017000000_create_security_audit_logs.sql`) omits `UPDATE`/`DELETE` policies for `authenticated`, (1) the table isn't deployed in Supabase, and (2) `updateSessionStatus()` (`lib/utils/audit-logger.ts:449-486`) mutates `session_status` in memory, rewrites `scratch/security_audit_logs_store.json`, and uses `createAdminClient()` (service role, bypassing RLS) to `UPDATE security_audit_logs`. | `lib/utils/audit-logger.ts:449-486` |
| **Are session identifiers or tokens exposed in full?** | **Partially.** Real Supabase JWTs/refresh tokens are **not** stored or exposed, and `sanitizedModalMetadata` strips `email`, `password`, `token`, `access_token`. However, `session_id` (full `time_sessions.id` UUID or synthetic `sess_<8hex>`) is returned and rendered in full in the table and Details modal. | `employee-security-audit-tab.tsx:131-139, 731, 896` |
| **Does Revoke Session invalidate the real session?** | **No.** For web sessions (`sess_*`), it only flips `session_status` to `'Revoked'` in the local JSON store. It never calls `admin.auth.admin.signOut()`, and neither `getCurrentUser()` nor `proxy.ts` checks revoked session IDs. For `time_sessions`, it marks the work session `completed` in DB, which stops time-tracking but does not log the user out of Supabase Auth. | `lib/actions/security-audit.ts:564`; `lib/utils/audit-logger.ts:449-508`; `lib/auth.ts` |

---

## 5. Problems Found (Ranked by Severity) & Proposed Fixes

*(Read-only audit — no fixes have been applied.)*

1. **[CRITICAL] `security_audit_logs` table is missing in Supabase and disabled in code (`isSecurityAuditLogsTableAvailable = false`)**
   - **Impact:** All login, logout, failed-login, password-change, and revocation events are only saved to local disk (`scratch/security_audit_logs_store.json` / `/tmp`), which is ephemeral in serverless deployments (Vercel) and lost across instances/restarts.
   - **Proposed Fix:** Apply `supabase/migrations/20261017000000_create_security_audit_logs.sql` and `20261104140000_add_network_metadata_to_time_sessions.sql` to the remote Supabase database, set `isSecurityAuditLogsTableAvailable = true`, and remove reliance on `scratch/` JSON for production persistence.

2. **[CRITICAL] `Revoke Session` does not invalidate real Supabase Auth sessions**
   - **Impact:** Clicking "Revoke Session" gives admins a false sense of security—an attacker or terminated employee's active JWT and refresh token remain valid.
   - **Proposed Fix:** Store the real Supabase session ID (from the JWT `session_id` claim) on `login_success`, call `admin.auth.admin.signOut(jwtOrUserId, 'global')` (or delete from `auth.sessions` / enforce a `revoked_sessions` check in `getCurrentUser()` and `proxy.ts`), and only show the Revoke button to `HR` / `Admin` / `Super Admin` roles.

3. **[HIGH] `time_sessions` network/device columns are missing in Supabase (`PGRST204` fallback) & hardcoded desktop strings mask missing data**
   - **Impact:** Every `time_sessions` row drops IP, location, user agent, browser, and OS on write, then `getEmployeeAuditLogs()` fabricates `'TripleS Time Tracker v1.0.0'` / `'Electron 34.2.0 (Windows)'` on read—even if a session was started from a web browser.
   - **Proposed Fix:** Run migration `20261104140000_add_network_metadata_to_time_sessions.sql` on Supabase and remove hardcoded `TripleS Time Tracker` / `Electron 34.2.0` fallbacks in `lib/actions/security-audit.ts:221-251` (display `"Unknown Client"` when absent).

4. **[HIGH] Stale `Active` sessions never expire (`Active Sessions = 14` for one user)**
   - **Impact:** Web `login_success` records remain `Active` forever because `logoutAction` omits `sessionId` and never calls `updateSessionStatus()`, and there is no TTL/expiry check against Supabase token lifetime or `time_sessions` inactivity.
   - **Proposed Fix:** Pass/derive the active `sessionId` in `logoutAction` and call `updateSessionStatus(sessionId, 'Logged Out')`; treat web sessions older than the refresh-token/session TTL (or without recent activity) as `Expired`; add a scheduled cleanup/auto-close for stale `time_sessions` lacking heartbeats.

5. **[MEDIUM] Failed logins with unknown emails or aliases lack `attempted_email` and are invisible in UI**
   - **Impact:** `loginAction` omits `attempted_email` from `metadata`, breaking `getEmployeeAuditLogs` email matching (`security-audit.ts:323`) and leaving unknown-email brute-force attempts unviewable in any UI.
   - **Proposed Fix:** Include `attempted_email` (redacted/hashed or admin-only) in `login_failed` `metadata`, and add a global Security Overview / Failed Logins view for Admins so unknown-email attempts are visible.

6. **[MEDIUM] Audit log is mutable (`updateSessionStatus` mutates historical `login_success` rows)**
   - **Impact:** Violates append-only audit trail integrity.
   - **Proposed Fix:** Keep `security_audit_logs` strictly insert-only; compute current `session_status` at read time by joining/folding subsequent `logout` and `session_revoked` events for the same `session_id`.

7. **[LOW] `getCachedAuthUsers` truncates at `perPage: 100` & `Login Timestamp` label misleading on `logout` rows**
   - **Impact:** Once the organization exceeds 100 auth users, email-based user ID resolution in `getEmployeeAuditLogs()` will miss users; the Details modal labels `logout` timestamps as `"Login Timestamp (IST)"`.
   - **Proposed Fix:** Query `auth.users` or `profiles` by email/ID directly instead of `listUsers({ perPage: 100 })`, and label the modal timestamp `"Event Timestamp (IST)"` for non-login events.
