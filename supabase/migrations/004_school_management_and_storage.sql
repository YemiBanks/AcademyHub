-- =============================================================================
-- AcademyHub — Migration 004: School Management Details & Supabase Storage
-- Run AFTER 001_initial_schema.sql, 002_rls_and_functions.sql,
-- and 003_rbac_and_auth.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Extend public.schools with complete contact & receipt configuration fields
-- -----------------------------------------------------------------------------
ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS logo_storage_path   TEXT,
  ADD COLUMN IF NOT EXISTS school_motto        TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS secondary_phone     TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS school_website      TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_person_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS receipt_title       TEXT NOT NULL DEFAULT 'School Fee Payment Receipt',
  ADD COLUMN IF NOT EXISTS receipt_signatory   TEXT NOT NULL DEFAULT 'Authorised Bursar / Admin';

-- Ensure non-empty websites use http/https only (prevents javascript: URLs)
ALTER TABLE public.schools
  DROP CONSTRAINT IF EXISTS chk_schools_website_scheme;

ALTER TABLE public.schools
  ADD CONSTRAINT chk_schools_website_scheme
    CHECK (
      school_website = ''
      OR school_website ~* '^https?://'
    );

-- Ensure logo_url (when set) uses http/https only (never javascript: URLs)
ALTER TABLE public.schools
  DROP CONSTRAINT IF EXISTS chk_schools_logo_url_scheme;

ALTER TABLE public.schools
  ADD CONSTRAINT chk_schools_logo_url_scheme
    CHECK (
      logo_url IS NULL
      OR logo_url = ''
      OR logo_url ~* '^https?://'
    );

-- -----------------------------------------------------------------------------
-- 2. Extend public.receipts with matching immutable branding snapshots
-- -----------------------------------------------------------------------------
ALTER TABLE public.receipts
  ADD COLUMN IF NOT EXISTS school_motto_snapshot      TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS school_website_snapshot    TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS receipt_title_snapshot     TEXT NOT NULL DEFAULT 'School Fee Payment Receipt',
  ADD COLUMN IF NOT EXISTS receipt_signatory_snapshot TEXT NOT NULL DEFAULT 'Authorised Bursar / Admin';

-- -----------------------------------------------------------------------------
-- 3. Update record_student_payment so new receipts capture extended branding
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_student_payment(
  p_student_id            UUID,
  p_session_id            UUID,
  p_term_id               UUID,
  p_amount_paid           NUMERIC,
  p_payment_date          DATE,
  p_payment_method        TEXT,
  p_transaction_reference TEXT DEFAULT '',
  p_notes                 TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id       UUID;
  v_user_id         UUID;
  v_recorded_name   TEXT;
  v_school          public.schools;
  v_student         public.students;
  v_class           public.classes;
  v_session         public.academic_sessions;
  v_term            public.terms;
  v_fee             public.fee_structures;
  v_assignment      public.student_fee_assignments;
  v_previous_paid   NUMERIC(12, 2);
  v_balance_before  NUMERIC(12, 2);
  v_balance_after   NUMERIC(12, 2);
  v_receipt_number  TEXT;
  v_payment         public.payments;
  v_receipt         public.receipts;
BEGIN
  v_user_id := auth.uid();
  v_school_id := public.current_user_school_id();

  IF v_user_id IS NULL OR v_school_id IS NULL OR NOT public.is_bursar_or_admin() THEN
    RAISE EXCEPTION 'Only School Admins and Bursars are authorised to record payments.';
  END IF;

  IF p_amount_paid IS NULL OR p_amount_paid <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero.';
  END IF;

  IF p_payment_date IS NULL OR p_payment_date > CURRENT_DATE THEN
    RAISE EXCEPTION 'Payment date cannot be in the future.';
  END IF;

  IF p_payment_method NOT IN ('Bank Transfer', 'Cash', 'POS', 'Cheque', 'Other') THEN
    RAISE EXCEPTION 'Invalid payment method.';
  END IF;

  SELECT full_name INTO v_recorded_name FROM public.profiles WHERE id = v_user_id;

  SELECT * INTO v_school FROM public.schools WHERE id = v_school_id FOR UPDATE;
  IF v_school.status <> 'Active' THEN
    RAISE EXCEPTION 'This school account is currently suspended. Contact the platform administrator.';
  END IF;

  SELECT * INTO v_student FROM public.students WHERE id = p_student_id AND school_id = v_school_id;
  IF v_student.id IS NULL THEN
    RAISE EXCEPTION 'Student not found in your school.';
  END IF;

  SELECT * INTO v_class FROM public.classes WHERE id = v_student.class_id AND school_id = v_school_id;
  SELECT * INTO v_session FROM public.academic_sessions WHERE id = p_session_id AND school_id = v_school_id;
  SELECT * INTO v_term FROM public.terms WHERE id = p_term_id AND session_id = p_session_id AND school_id = v_school_id;

  IF v_session.id IS NULL OR v_term.id IS NULL THEN
    RAISE EXCEPTION 'Invalid academic session or term.';
  END IF;

  SELECT * INTO v_assignment
  FROM public.student_fee_assignments
  WHERE school_id = v_school_id
    AND student_id = p_student_id
    AND session_id = p_session_id
    AND term_id = p_term_id
  FOR UPDATE;

  IF v_assignment.id IS NULL THEN
    SELECT * INTO v_fee
    FROM public.fee_structures
    WHERE school_id = v_school_id
      AND class_id = v_student.class_id
      AND session_id = p_session_id
      AND term_id = p_term_id;

    IF v_fee.id IS NULL THEN
      RAISE EXCEPTION 'No fee structure is configured for this class, session, and term.';
    END IF;

    INSERT INTO public.student_fee_assignments (
      school_id, student_id, class_id, fee_structure_id, session_id, term_id, amount_due
    ) VALUES (
      v_school_id, v_student.id, v_student.class_id, v_fee.id, p_session_id, p_term_id, v_fee.amount
    )
    RETURNING * INTO v_assignment;
  END IF;

  SELECT COALESCE(SUM(amount_paid), 0) INTO v_previous_paid
  FROM public.payments
  WHERE school_id = v_school_id
    AND student_fee_assignment_id = v_assignment.id;

  v_balance_before := GREATEST(0, v_assignment.amount_due - v_previous_paid);

  IF p_amount_paid > v_balance_before THEN
    RAISE EXCEPTION 'Payment exceeds the outstanding balance of %.', v_balance_before;
  END IF;

  v_balance_after := v_balance_before - p_amount_paid;
  v_receipt_number := v_school.receipt_prefix || '-' || LPAD(v_school.next_receipt_seq::TEXT, 6, '0');

  UPDATE public.schools
  SET next_receipt_seq = next_receipt_seq + 1
  WHERE id = v_school_id;

  INSERT INTO public.payments (
    school_id, student_fee_assignment_id, student_id, class_id, session_id, term_id,
    receipt_number, total_fee_at_payment, previous_payments_at_payment, amount_paid,
    balance_after_payment, payment_date, payment_method, transaction_reference,
    notes, recorded_by, recorded_by_name
  ) VALUES (
    v_school_id, v_assignment.id, v_student.id, v_student.class_id, p_session_id, p_term_id,
    v_receipt_number, v_assignment.amount_due, v_previous_paid, p_amount_paid,
    v_balance_after, p_payment_date, p_payment_method,
    COALESCE(trim(p_transaction_reference), ''), COALESCE(trim(p_notes), ''),
    v_user_id, COALESCE(v_recorded_name, '')
  )
  RETURNING * INTO v_payment;

  INSERT INTO public.receipts (
    school_id, payment_id, student_id, receipt_number,
    school_name_snapshot, school_address_snapshot, school_phone_snapshot, school_email_snapshot,
    school_logo_snapshot, currency_snapshot, footer_note_snapshot,
    school_motto_snapshot, school_website_snapshot, receipt_title_snapshot, receipt_signatory_snapshot,
    student_name_snapshot, student_code_snapshot, class_name_snapshot,
    session_name_snapshot, term_name_snapshot,
    total_fee_snapshot, previous_payments_snapshot, amount_paid_snapshot, balance_after_snapshot,
    payment_date_snapshot, payment_method_snapshot, transaction_reference, notes, recorded_by_name
  ) VALUES (
    v_school_id, v_payment.id, v_student.id, v_receipt_number,
    v_school.school_name, v_school.school_address, v_school.school_phone, v_school.school_email,
    v_school.logo_url, v_school.currency, v_school.receipt_footer_note,
    COALESCE(v_school.school_motto, ''), COALESCE(v_school.school_website, ''),
    COALESCE(NULLIF(trim(v_school.receipt_title), ''), 'School Fee Payment Receipt'),
    COALESCE(NULLIF(trim(v_school.receipt_signatory), ''), 'Authorised Bursar / Admin'),
    v_student.first_name || ' ' || v_student.last_name, v_student.student_code, v_class.name,
    v_session.name, v_term.name,
    v_assignment.amount_due, v_previous_paid, p_amount_paid, v_balance_after,
    p_payment_date, p_payment_method,
    COALESCE(trim(p_transaction_reference), ''), COALESCE(trim(p_notes), ''),
    COALESCE(v_recorded_name, '')
  )
  RETURNING * INTO v_receipt;

  RETURN jsonb_build_object(
    'payment', to_jsonb(v_payment),
    'receipt', to_jsonb(v_receipt)
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Create Supabase Storage bucket for school logos (PNG / JPEG / WebP, max 2 MB)
--    SVGs are intentionally excluded to prevent embedded script XSS risks.
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'school-logos',
  'school-logos',
  true,
  2097152,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = true,
  file_size_limit = 2097152,
  allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp'];

-- Drop previous policies if re-running migration
DROP POLICY IF EXISTS school_logos_select_own ON storage.objects;
DROP POLICY IF EXISTS school_logos_insert_admin ON storage.objects;
DROP POLICY IF EXISTS school_logos_update_admin ON storage.objects;
DROP POLICY IF EXISTS school_logos_delete_admin ON storage.objects;

-- Enforce tenant isolation on listing/reading object metadata via Storage API
-- (Public URLs still render in <img> tags for printable/shared receipts.)
CREATE POLICY school_logos_select_own ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'school-logos'
    AND (
      public.is_super_admin()
      OR (storage.foldername(name))[1] = public.current_user_school_id()::text
    )
  );

-- Only the school's School Admin can upload into their own "<school_id>/" prefix
CREATE POLICY school_logos_insert_admin ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'school-logos'
    AND public.is_school_admin()
    AND (storage.foldername(name))[1] = public.current_user_school_id()::text
  );

-- Only the school's School Admin can replace files under their own "<school_id>/" prefix
CREATE POLICY school_logos_update_admin ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'school-logos'
    AND public.is_school_admin()
    AND (storage.foldername(name))[1] = public.current_user_school_id()::text
  )
  WITH CHECK (
    bucket_id = 'school-logos'
    AND public.is_school_admin()
    AND (storage.foldername(name))[1] = public.current_user_school_id()::text
  );

-- Only the school's School Admin can delete files under their own "<school_id>/" prefix
CREATE POLICY school_logos_delete_admin ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'school-logos'
    AND public.is_school_admin()
    AND (storage.foldername(name))[1] = public.current_user_school_id()::text
  );
