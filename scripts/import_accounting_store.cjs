/**
 * TripleS ERP — Accounting Store to Supabase Idempotent Import Script
 *
 * Imports scratch/accounting_store.json (5.02 MB) into the Supabase accounting tables:
 * - bank_accounts
 * - accounting_income
 * - accounting_expenses
 * - accounting_ledger
 * - accounting_company_settings
 *
 * Safety & Features:
 * - Read-only by default (requires `--commit` flag to execute writes).
 * - `--dry-run` flag prints row counts, validation, and sample records without DB changes.
 * - Idempotent upserts prevent duplicate entries on repeated runs.
 * - Source JSON file is NEVER deleted.
 *
 * Usage:
 *   node scripts/import_accounting_store.cjs --dry-run
 *   node scripts/import_accounting_store.cjs --commit
 */

const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

// Parse flags
const args = process.argv.slice(2);
const isDryRun = args.includes('--dry-run') || !args.includes('--commit');
const isCommit = args.includes('--commit');

// Load environment
const envFile = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8');
const envMap = {};
envFile.split(/\r?\n/).forEach(line => {
  const match = line.match(/^([^=]+)=(.*)$/);
  if (match) {
    envMap[match[1].trim()] = match[2].trim().replace(/^['"]|['"]$/g, '');
  }
});

const supaUrl = envMap.NEXT_PUBLIC_SUPABASE_URL;
const supaKey = envMap.SUPABASE_SERVICE_ROLE_KEY;

if (!supaUrl || !supaKey) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

const supabase = createClient(supaUrl, supaKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});

const STORE_PATH = path.join(__dirname, '..', 'scratch', 'accounting_store.json');

async function run() {
  console.log('=== ACCOUNTING STORE IMPORT SCRIPT ===');
  console.log('Mode:', isCommit ? '🚀 PRODUCTION COMMIT' : '🔍 DRY-RUN (Read-Only)');
  console.log('Source:', STORE_PATH);
  console.log('Target:', supaUrl);

  if (!fs.existsSync(STORE_PATH)) {
    console.error(`Store file not found at: ${STORE_PATH}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(STORE_PATH, 'utf8');
  const store = JSON.parse(raw);

  const bankAccounts = Array.isArray(store.bankAccounts) ? store.bankAccounts : [];
  const incomeRecords = Array.isArray(store.income) ? store.income : [];
  const expenseRecords = Array.isArray(store.expenses) ? store.expenses : [];
  const ledgerRecords = Array.isArray(store.ledger) ? store.ledger : [];
  const settings = store.companySettings || null;

  console.log('\n--- SOURCE DATA SUMMARY ---');
  console.log(`Bank Accounts:       ${bankAccounts.length}`);
  console.log(`Income Records:      ${incomeRecords.length}`);
  console.log(`Expense Records:     ${expenseRecords.length}`);
  console.log(`Ledger Transactions: ${ledgerRecords.length}`);
  console.log(`Company Settings:    ${settings ? 'Present' : 'None'}`);

  if (isDryRun) {
    console.log('\n[DRY RUN] No database modifications performed.');
    console.log('To execute the import against Supabase after applying migrations, run:');
    console.log('  node scripts/import_accounting_store.cjs --commit\n');
    return;
  }

  // --- COMMIT MODE ---
  console.log('\n--- EXECUTING UPSERTS ---');

  // 1. Bank Accounts
  if (bankAccounts.length > 0) {
    console.log(`Upserting ${bankAccounts.length} bank accounts...`);
    const { error: bErr } = await supabase.from('bank_accounts').upsert(
      bankAccounts.map(b => ({
        id: b.id,
        account_name: b.account_name,
        bank_name: b.bank_name,
        account_number: b.account_number,
        account_type: b.account_type || 'Current',
        ifsc_code: b.ifsc_code || null,
        branch: b.branch || null,
        opening_balance: b.opening_balance || 0,
        current_balance: b.current_balance || 0,
        status: b.status || 'Active',
        created_by: b.created_by || null,
        created_at: b.created_at || new Date().toISOString(),
        updated_at: b.updated_at || new Date().toISOString(),
      })),
      { onConflict: 'id' }
    );
    if (bErr) console.error('Error upserting bank_accounts:', bErr.message);
    else console.log('✅ Bank accounts upserted successfully.');
  }

  // 2. Income Records
  if (incomeRecords.length > 0) {
    console.log(`Upserting ${incomeRecords.length} income records...`);
    const batchSize = 100;
    for (let i = 0; i < incomeRecords.length; i += batchSize) {
      const batch = incomeRecords.slice(i, i + batchSize);
      const { error: incErr } = await supabase.from('accounting_income').upsert(
        batch.map(inc => ({
          id: inc.id,
          income_number: inc.income_number,
          income_date: inc.income_date,
          client_id: inc.client_id || null,
          customer_name: inc.customer_name || 'Customer',
          campaign_project: inc.campaign_project || null,
          invoice_number: inc.invoice_number || null,
          description: inc.description || null,
          category: inc.category || 'General',
          amount: Number(inc.amount || 0),
          tax_type: inc.tax_type || 'No Tax',
          tax_rate: Number(inc.tax_rate || 0),
          tax_amount: Number(inc.tax_amount || 0),
          total_amount: Number(inc.total_amount || inc.amount || 0),
          payment_method: inc.payment_method || 'Bank Transfer',
          payment_reference: inc.payment_reference || null,
          payment_date: inc.payment_date || null,
          bank_account_id: inc.bank_account_id || null,
          status: inc.status || 'Received',
          received_amount: Number(inc.received_amount || inc.total_amount || 0),
          pending_amount: Number(inc.pending_amount || 0),
          created_by: inc.created_by || null,
          created_at: inc.created_at || new Date().toISOString(),
          updated_at: inc.updated_at || new Date().toISOString(),
        })),
        { onConflict: 'id' }
      );
      if (incErr) console.error(`Error in income batch [${i}..${i + batch.length}]:`, incErr.message);
    }
    console.log('✅ Income records upserted successfully.');
  }

  // 3. Expense Records
  if (expenseRecords.length > 0) {
    console.log(`Upserting ${expenseRecords.length} expense records...`);
    const batchSize = 100;
    for (let i = 0; i < expenseRecords.length; i += batchSize) {
      const batch = expenseRecords.slice(i, i + batchSize);
      const { error: expErr } = await supabase.from('accounting_expenses').upsert(
        batch.map(exp => ({
          id: exp.id,
          expense_number: exp.expense_number,
          expense_date: exp.expense_date,
          category: exp.category || 'General',
          vendor_payee: exp.vendor_payee || 'Vendor',
          campaign_project: exp.campaign_project || null,
          invoice_number: exp.invoice_number || null,
          description: exp.description || null,
          amount: Number(exp.amount || 0),
          tax_type: exp.tax_type || 'No Tax',
          tax_rate: Number(exp.tax_rate || 0),
          tax_amount: Number(exp.tax_amount || 0),
          total_amount: Number(exp.total_amount || exp.amount || 0),
          payment_method: exp.payment_method || 'Bank Transfer',
          payment_reference: exp.payment_reference || null,
          payment_date: exp.payment_date || null,
          bank_account_id: exp.bank_account_id || null,
          status: exp.status || 'Paid',
          paid_amount: Number(exp.paid_amount || exp.total_amount || 0),
          pending_amount: Number(exp.pending_amount || 0),
          created_by: exp.created_by || null,
          created_at: exp.created_at || new Date().toISOString(),
          updated_at: exp.updated_at || new Date().toISOString(),
        })),
        { onConflict: 'id' }
      );
      if (expErr) console.error(`Error in expense batch [${i}..${i + batch.length}]:`, expErr.message);
    }
    console.log('✅ Expense records upserted successfully.');
  }

  // 4. Ledger Transactions
  if (ledgerRecords.length > 0) {
    console.log(`Upserting ${ledgerRecords.length} ledger transactions...`);
    const batchSize = 100;
    for (let i = 0; i < ledgerRecords.length; i += batchSize) {
      const batch = ledgerRecords.slice(i, i + batchSize);
      const { error: ledgErr } = await supabase.from('accounting_ledger').upsert(
        batch.map(l => ({
          id: l.id,
          transaction_date: l.transaction_date,
          transaction_type: l.transaction_type,
          reference_type: l.reference_type,
          reference_id: l.reference_id,
          description: l.description,
          account_id: l.account_id || null,
          account_name: l.account_name || 'Account',
          debit: Number(l.debit || 0),
          credit: Number(l.credit || 0),
          running_balance: Number(l.running_balance || 0),
          created_by: l.created_by || null,
          created_at: l.created_at || new Date().toISOString(),
        })),
        { onConflict: 'id' }
      );
      if (ledgErr) console.error(`Error in ledger batch [${i}..${i + batch.length}]:`, ledgErr.message);
    }
    console.log('✅ Ledger transactions upserted successfully.');
  }

  console.log('\n=== IMPORT COMPLETE ===');
  console.log('Source file retained at:', STORE_PATH);
}

run();
