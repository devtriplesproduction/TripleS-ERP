import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { createClient } from '@supabase/supabase-js';

const REMOTE_URL = 'https://sfjerymoxnolxblhelho.supabase.co';
const REMOTE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNmamVyeW1veG5vbHhibGhlbGhvIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc5MDA2MjIxMiwiZXhwIjoyMTA1NjM4MjEyfQ.vtc5GqbVwv-kuKINK9WoqkW7ujt7nti0zZf4fzdBYzU';

const supabase = createClient(REMOTE_URL, REMOTE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false }
});

const TABLES = [
  'profiles',
  'employee_onboarding',
  'salary_history',
  'department_hod_assignments',
  'holidays',
  'company_rules',
  'employee_rule_acknowledgements',
  'announcements',
  'announcement_reads',
  'clients',
  'projects',
  'project_members',
  'project_files',
  'tasks',
  'task_assignees',
  'task_comments',
  'project_activity',
  'onboarding_tasks',
  'leave_requests',
  'comp_off_ledger',
  'eod_reports',
  'time_sessions',
  'session_breaks',
  'session_screenshots',
  'activity_logs'
];

function getLocalTableColumns() {
  console.log('Fetching local table schema...');
  const cmd = `docker exec supabase_db_TripleS-ERP-main psql -U postgres -t -A -c "SELECT table_name, column_name, data_type, udt_name FROM information_schema.columns WHERE table_schema = 'public';"`;
  const output = execSync(cmd, { encoding: 'utf8' });
  const schema = {};
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [table, col, dataType, udtName] = line.split('|');
    if (!schema[table]) schema[table] = {};
    schema[table][col] = { dataType, udtName };
  }
  return schema;
}

function escapeSqlString(str) {
  const sanitized = String(str).replace(/\0/g, '');
  return "'" + sanitized.replace(/'/g, "''") + "'";
}

function formatSqlValue(val, colMeta) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'number') return String(val);

  const dataType = colMeta?.dataType || '';
  const udtName = colMeta?.udtName || '';

  if (dataType === 'ARRAY' || udtName.startsWith('_')) {
    if (Array.isArray(val)) {
      if (val.length === 0) return "'{}'::text[]";
      const elements = val.map(v => escapeSqlString(String(v))).join(',');
      return `ARRAY[${elements}]::text[]`;
    }
    return "'{}'::text[]";
  }

  if (dataType === 'jsonb' || dataType === 'json') {
    return escapeSqlString(typeof val === 'object' ? JSON.stringify(val) : String(val)) + '::jsonb';
  }

  if (typeof val === 'object') {
    return escapeSqlString(JSON.stringify(val));
  }

  return escapeSqlString(String(val));
}

async function main() {
  const localSchema = getLocalTableColumns();
  const dumpFilePath = path.resolve('supabase', 'remote_dump.sql');
  const writeStream = fs.createWriteStream(dumpFilePath, { encoding: 'utf8' });

  writeStream.write(`-- Remote to Local Supabase Data Sync Dump\n`);
  writeStream.write(`ALTER TYPE announcement_priority ADD VALUE IF NOT EXISTS 'urgent';\n`);
  writeStream.write(`ALTER TABLE IF EXISTS public.activity_logs ALTER COLUMN action DROP NOT NULL;\n`);
  writeStream.write(`ALTER TABLE IF EXISTS public.activity_logs ALTER COLUMN actor_email DROP NOT NULL;\n\n`);
  writeStream.write(`BEGIN;\n`);
  writeStream.write(`SET session_replication_role = 'replica';\n`);
  writeStream.write(`DROP INDEX IF EXISTS public.idx_one_active_session_per_employee;\n\n`);

  // 1. Sync auth.users
  console.log('Fetching remote auth users...');
  const { data: usersData, error: usersErr } = await supabase.auth.admin.listUsers({ perPage: 1000 });
  if (usersErr) throw usersErr;
  const users = usersData.users || [];
  console.log(`Found ${users.length} auth users.`);

  writeStream.write(`-- Sync auth.users\n`);
  for (const user of users) {
    const rawAppMeta = escapeSqlString(JSON.stringify(user.app_metadata || {}));
    const rawUserMeta = escapeSqlString(JSON.stringify(user.user_metadata || {}));
    const identityData = escapeSqlString(JSON.stringify({ sub: user.id, email: user.email }));
    const email = escapeSqlString(user.email || '');
    const createdAt = escapeSqlString(user.created_at || new Date().toISOString());
    const updatedAt = escapeSqlString(user.updated_at || new Date().toISOString());
    const confirmedAt = user.email_confirmed_at ? escapeSqlString(user.email_confirmed_at) : createdAt;

    writeStream.write(`
INSERT INTO auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, is_sso_user, is_anonymous,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change, phone_change_token, email_change_token_current, reauthentication_token
) VALUES (
  '${user.id}',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  ${email},
  extensions.crypt('TripleS@123', extensions.gen_salt('bf')),
  ${confirmedAt},
  ${rawAppMeta}::jsonb,
  ${rawUserMeta}::jsonb,
  ${createdAt},
  ${updatedAt},
  false,
  false,
  '', '', '', '', '', '', '', ''
) ON CONFLICT (id) DO UPDATE SET
  email = EXCLUDED.email,
  raw_app_meta_data = EXCLUDED.raw_app_meta_data,
  raw_user_meta_data = EXCLUDED.raw_user_meta_data,
  updated_at = EXCLUDED.updated_at;

INSERT INTO auth.identities (
  id, provider_id, user_id, identity_data, provider, created_at, updated_at
) VALUES (
  gen_random_uuid(),
  '${user.id}',
  '${user.id}',
  ${identityData}::jsonb,
  'email',
  ${createdAt},
  ${updatedAt}
) ON CONFLICT (provider_id, provider) DO NOTHING;
`);
  }

  // 2. Truncate target tables first
  writeStream.write(`\n-- Truncate existing public tables\n`);
  for (const table of TABLES) {
    writeStream.write(`TRUNCATE TABLE public.${table} CASCADE;\n`);
  }
  writeStream.write(`\n`);

  // 3. Sync each public table
  for (const table of TABLES) {
    console.log(`Syncing table ${table}...`);
    const tableCols = localSchema[table];
    if (!tableCols) {
      console.warn(`Table ${table} does not exist in local schema, skipping.`);
      continue;
    }

    let from = 0;
    const step = 1000;
    let totalRows = 0;

    while (true) {
      const { data, error } = await supabase.from(table).select('*').range(from, from + step - 1);
      if (error) {
        console.error(`Error querying ${table} at range ${from}-${from + step}:`, error.message);
        throw error;
      }
      if (!data || data.length === 0) break;

      totalRows += data.length;

      // Batch insert in groups of 100 rows
      const batchSize = 100;
      for (let i = 0; i < data.length; i += batchSize) {
        const batch = data.slice(i, i + batchSize);
        // Find intersection of columns present in batch rows and local schema
        const candidateCols = new Set();
        for (const row of batch) {
          for (const key of Object.keys(row)) {
            if (tableCols[key]) candidateCols.add(key);
          }
        }
        const colList = Array.from(candidateCols);
        if (colList.length === 0) continue;

        const quotedColList = colList.map(c => `"${c}"`).join(', ');
        const valueRows = batch.map(row => {
          const vals = colList.map(col => formatSqlValue(row[col], tableCols[col]));
          return `(${vals.join(', ')})`;
        });

        writeStream.write(`INSERT INTO public.${table} (${quotedColList}) VALUES\n  ${valueRows.join(',\n  ')};\n`);
      }

      from += data.length;
      if (data.length < step) break;
    }

    console.log(`-> ${table}: buffered ${totalRows} rows`);
  }

  writeStream.write(`
-- Clean up duplicate historical active sessions before restoring uniqueness constraint
WITH ranked_sessions AS (
  SELECT id,
         ROW_NUMBER() OVER(PARTITION BY employee_id ORDER BY clock_in DESC) as rn
  FROM public.time_sessions
  WHERE status IN ('working', 'on_break', 'Working', 'On Break')
)
UPDATE public.time_sessions
SET status = 'completed',
    clock_out = COALESCE(clock_out, updated_at, clock_in)
WHERE id IN (
  SELECT id FROM ranked_sessions WHERE rn > 1
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_session_per_employee 
ON public.time_sessions (employee_id) 
WHERE status IN ('working', 'on_break', 'Working', 'On Break');
`);

  writeStream.write(`\nSET session_replication_role = 'origin';\n`);
  writeStream.write(`
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO anon, authenticated, service_role;
`);
  writeStream.write(`COMMIT;\n`);

  await new Promise(resolve => writeStream.end(resolve));
  console.log(`Dump written to ${dumpFilePath}. Size: ${(fs.statSync(dumpFilePath).size / 1024 / 1024).toFixed(2)} MB`);

  // 4. Copy and execute dump in Docker
  console.log('Copying dump into Docker container...');
  execSync(`docker cp "${dumpFilePath}" supabase_db_TripleS-ERP-main:/remote_dump.sql`, { stdio: 'inherit' });

  console.log('Executing dump in local PostgreSQL database...');
  execSync(`docker exec supabase_db_TripleS-ERP-main psql -U postgres -f /remote_dump.sql`, { stdio: 'inherit' });

  console.log('\n--- VERIFICATION ---');
  for (const table of TABLES) {
    const countOutput = execSync(`docker exec supabase_db_TripleS-ERP-main psql -U postgres -t -A -c "SELECT count(*) FROM public.${table};"`, { encoding: 'utf8' }).trim();
    console.log(`Local public.${table}: ${countOutput} rows`);
  }
}

main().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
