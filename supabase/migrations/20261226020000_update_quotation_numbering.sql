-- ==============================================================================
-- Migration: 20261226020000_update_quotation_numbering.sql
-- Description: Update Quotation numbering to QTN-MM-YYYY-N with calendar-year
--              reset and atomic first-come, first-serve sequencing, matching
--              Payment Receipt (REC-MM-YYYY-N) and Invoice (INV-MM-YYYY-N).
--              Keeps PI, ARV, PV, CN financial-year numbering untouched.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.next_accounting_document_number(
    p_doc_type TEXT,
    p_date DATE DEFAULT CURRENT_DATE
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_year INT;
    v_month INT;
    v_cal_year TEXT;
    v_month_str TEXT;
    v_fy TEXT;
    v_prefix TEXT;
    v_padding INT := 4;
    v_next_num INT;
    v_existing_max INT := 0;
BEGIN
    v_year := EXTRACT(YEAR FROM p_date);
    v_month := EXTRACT(MONTH FROM p_date);

    -- Calendar-year Receipt, Invoice & Quotation numbering: PREFIX-MM-YYYY-N (resets Jan 1, no 4-digit padding)
    IF p_doc_type IN ('RECEIPT', 'INVOICE', 'QUOTATION') THEN
        v_cal_year := LPAD(v_year::TEXT, 4, '0');
        v_month_str := LPAD(v_month::TEXT, 2, '0');
        v_prefix := CASE
            WHEN p_doc_type = 'RECEIPT' THEN 'REC'
            WHEN p_doc_type = 'INVOICE' THEN 'INV'
            ELSE 'QTN'
        END;

        PERFORM pg_advisory_xact_lock(hashtext('accounting_doc_series:' || p_doc_type || ':' || v_cal_year));

        IF p_doc_type = 'RECEIPT' THEN
            SELECT COALESCE(
                MAX(
                    NULLIF(
                        substring(receipt_number from '^REC-[0-9]{2}-' || v_cal_year || '-([0-9]+)$'),
                        ''
                    )::INT
                ),
                0
            )
            INTO v_existing_max
            FROM public.accounting_payment_receipts
            WHERE receipt_number ~ ('^REC-[0-9]{2}-' || v_cal_year || '-[0-9]+$');
        ELSIF p_doc_type = 'INVOICE' THEN
            SELECT COALESCE(
                MAX(
                    NULLIF(
                        substring(invoice_number from '^INV-[0-9]{2}-' || v_cal_year || '-([0-9]+)$'),
                        ''
                    )::INT
                ),
                0
            )
            INTO v_existing_max
            FROM public.accounting_invoices
            WHERE invoice_number ~ ('^INV-[0-9]{2}-' || v_cal_year || '-[0-9]+$');
        ELSE
            SELECT COALESCE(
                MAX(
                    NULLIF(
                        substring(quotation_number from '^QTN-[0-9]{2}-' || v_cal_year || '-([0-9]+)$'),
                        ''
                    )::INT
                ),
                0
            )
            INTO v_existing_max
            FROM public.accounting_quotations
            WHERE quotation_number ~ ('^QTN-[0-9]{2}-' || v_cal_year || '-[0-9]+$');
        END IF;

        INSERT INTO public.accounting_document_series (
            document_type,
            prefix,
            financial_year,
            current_number,
            padding_digits,
            updated_at
        )
        VALUES (
            p_doc_type,
            v_prefix,
            v_cal_year,
            v_existing_max + 1,
            1,
            NOW()
        )
        ON CONFLICT (document_type, financial_year)
        DO UPDATE SET
            current_number = GREATEST(public.accounting_document_series.current_number, v_existing_max) + 1,
            updated_at = NOW()
        RETURNING current_number INTO v_next_num;

        RETURN v_prefix || '-' || v_month_str || '-' || v_cal_year || '-' || v_next_num::TEXT;
    END IF;

    -- Indian Financial Year calculation (April 1 to March 31) for PI, ARV, PV, CN
    IF v_month >= 4 THEN
        v_fy := v_year::TEXT || '-' || LPAD(((v_year + 1) % 100)::TEXT, 2, '0');
    ELSE
        v_fy := (v_year - 1)::TEXT || '-' || LPAD((v_year % 100)::TEXT, 2, '0');
    END IF;

    CASE p_doc_type
        WHEN 'PROFORMA' THEN v_prefix := 'PI';
        WHEN 'ADVANCE_RECEIPT' THEN v_prefix := 'ARV';
        WHEN 'PAYMENT_VOUCHER' THEN v_prefix := 'PV';
        WHEN 'CREDIT_NOTE' THEN v_prefix := 'CN';
        ELSE v_prefix := 'DOC';
    END CASE;

    INSERT INTO public.accounting_document_series (
        document_type,
        prefix,
        financial_year,
        current_number,
        padding_digits,
        updated_at
    )
    VALUES (
        p_doc_type,
        v_prefix,
        v_fy,
        1,
        v_padding,
        NOW()
    )
    ON CONFLICT (document_type, financial_year)
    DO UPDATE SET
        current_number = public.accounting_document_series.current_number + 1,
        updated_at = NOW()
    RETURNING current_number, padding_digits, prefix
    INTO v_next_num, v_padding, v_prefix;

    RETURN v_prefix || '-' || v_fy || '-' || LPAD(v_next_num::TEXT, v_padding, '0');
END;
$$;
