-- Allow creating Sales Leads without requiring contact_no or email
-- (contact_no, whatsapp_no, email, and linkedin_url are all optional).
ALTER TABLE IF EXISTS public.sales_leads
  DROP CONSTRAINT IF EXISTS chk_sales_leads_contact_or_email;
