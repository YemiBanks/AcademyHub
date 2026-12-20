-- =============================================================================
-- AcademyHub — Migration 002: Row Level Security (RLS) & Atomic RPC Functions
-- Run this file AFTER 001_initial_schema.sql in the Supabase SQL Editor.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helper functions for tenant isolation (SECURITY DEFINER avoids RLS recursion)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_school_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.school_id
  FROM public.profiles p
  WHERE p.id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_school_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION public.current_user_school_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_school_id() TO authenticated;
REVOKE ALL ON FUNCTION public.is_school_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_school_admin() TO authenticated;

-- -----------------------------------------------------------------------------
-- Enable and Force Row Level Security on all 10 tables
-- -----------------------------------------------------------------------------
ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_fee_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;

-- 1. schools
CREATE POLICY schools_select_own ON public.schools
  FOR SELECT TO authenticated
  USING (id = public.current_user_school_id());

CREATE POLICY schools_update_admin ON public.schools
  FOR UPDATE TO authenticated
  USING (id = public.current_user_school_id() AND public.is_school_admin())
  WITH CHECK (id = public.current_user_school_id() AND public.is_school_admin());

-- Direct INSERT/DELETE into schools is disallowed from the client;
-- new schools are created through public.onboard_school().

-- 2. profiles
CREATE POLICY profiles_select_same_school ON public.profiles
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id() OR id = auth.uid());

CREATE POLICY profiles_update_self_safe ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() AND school_id = public.current_user_school_id())
  WITH CHECK (
    id = auth.uid()
    AND school_id = public.current_user_school_id()
    AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
  );

-- 3. academic_sessions
CREATE POLICY sessions_select_school ON public.academic_sessions
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id());

CREATE POLICY sessions_insert_admin ON public.academic_sessions
  FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY sessions_update_admin ON public.academic_sessions
  FOR UPDATE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin())
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

-- 4. terms
CREATE POLICY terms_select_school ON public.terms
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id());

CREATE POLICY terms_insert_admin ON public.terms
  FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY terms_update_admin ON public.terms
  FOR UPDATE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin())
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

-- 5. classes
CREATE POLICY classes_select_school ON public.classes
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id());

CREATE POLICY classes_insert_admin ON public.classes
  FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY classes_update_admin ON public.classes
  FOR UPDATE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin())
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

-- 6. students
CREATE POLICY students_select_school ON public.students
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id());

CREATE POLICY students_insert_admin ON public.students
  FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY students_update_admin ON public.students
  FOR UPDATE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin())
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY students_delete_admin ON public.students
  FOR DELETE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin());

-- 7. fee_structures
CREATE POLICY fee_structures_select_school ON public.fee_structures
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id());

CREATE POLICY fee_structures_insert_admin ON public.fee_structures
  FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY fee_structures_update_admin ON public.fee_structures
  FOR UPDATE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin())
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY fee_structures_delete_admin ON public.fee_structures
  FOR DELETE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin());

-- 8. student_fee_assignments
CREATE POLICY sfa_select_school ON public.student_fee_assignments
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id());

CREATE POLICY sfa_insert_admin ON public.student_fee_assignments
  FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY sfa_update_admin ON public.student_fee_assignments
  FOR UPDATE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin())
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

-- 9. payments (immutable financial records: SELECT only for school members; writes via RPC)
CREATE POLICY payments_select_school ON public.payments
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id());

-- 10. receipts (immutable receipt snapshots: SELECT only for school members; writes via RPC)
CREATE POLICY receipts_select_school ON public.receipts
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id());

-- -----------------------------------------------------------------------------
-- Atomic RPC 1: Onboard a new school and link the authenticated user as admin
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.onboard_school(
  p_full_name         TEXT,
  p_school_name       TEXT,
  p_institution_type  TEXT DEFAULT 'Private School',
  p_currency          TEXT DEFAULT 'NGN'
)
RETURNS public.schools
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_email   TEXT;
  v_school  public.schools;
  v_ses_id  UUID;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to create a school.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = v_user_id) THEN
    RAISE EXCEPTION 'This account is already linked to a school.';
  END IF;

  IF length(trim(COALESCE(p_full_name, ''))) = 0 THEN
    RAISE EXCEPTION 'Administrator full name is required.';
  END IF;

  IF length(trim(COALESCE(p_school_name, ''))) = 0 THEN
    RAISE EXCEPTION 'School name is required.';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_user_id;

  INSERT INTO public.schools (
    school_name,
    institution_type,
    school_email,
    currency
  ) VALUES (
    trim(p_school_name),
    COALESCE(NULLIF(trim(p_institution_type), ''), 'Private School'),
    COALESCE(v_email, ''),
    COALESCE(NULLIF(trim(p_currency), ''), 'NGN')
  )
  RETURNING * INTO v_school;

  INSERT INTO public.profiles (id, school_id, full_name, email, role)
  VALUES (v_user_id, v_school.id, trim(p_full_name), COALESCE(v_email, ''), 'admin');

  -- Seed one initial active academic session & term so the school can begin immediately
  INSERT INTO public.academic_sessions (school_id, name, start_date, end_date, is_active)
  VALUES (v_school.id, '2026/2027', '2026-09-14', '2027-07-23', true)
  RETURNING id INTO v_ses_id;

  INSERT INTO public.terms (school_id, session_id, name, start_date, end_date, is_active)
  VALUES (v_school.id, v_ses_id, 'First Term', '2026-09-14', '2026-12-22', true);

  RETURN v_school;
END;
$$;

REVOKE ALL ON FUNCTION public.onboard_school(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.onboard_school(TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- -----------------------------------------------------------------------------
-- Atomic RPC 2: Switch active session or term safely
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_active_term(p_term_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id  UUID;
  v_session_id UUID;
BEGIN
  v_school_id := public.current_user_school_id();
  IF v_school_id IS NULL OR NOT public.is_school_admin() THEN
    RAISE EXCEPTION 'Only school administrators can change the active term.';
  END IF;

  SELECT t.session_id INTO v_session_id
  FROM public.terms t
  WHERE t.id = p_term_id AND t.school_id = v_school_id;

  IF v_session_id IS NULL THEN
    RAISE EXCEPTION 'Term not found in your school.';
  END IF;

  UPDATE public.terms SET is_active = false WHERE school_id = v_school_id AND is_active = true;
  UPDATE public.academic_sessions SET is_active = false WHERE school_id = v_school_id AND is_active = true;

  UPDATE public.academic_sessions SET is_active = true WHERE id = v_session_id AND school_id = v_school_id;
  UPDATE public.terms SET is_active = true WHERE id = p_term_id AND school_id = v_school_id;
END;
$$;

REVOKE ALL ON FUNCTION public.set_active_term(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_active_term(UUID) TO authenticated;

-- -----------------------------------------------------------------------------
-- Atomic RPC 3: Register student with unique sequential code + fee assignment
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_student(
  p_first_name    TEXT,
  p_last_name     TEXT,
  p_class_id      UUID,
  p_session_id    UUID,
  p_guardian_name TEXT DEFAULT '',
  p_phone         TEXT DEFAULT '',
  p_email         TEXT DEFAULT '',
  p_status        TEXT DEFAULT 'Active'
)
RETURNS public.students
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id    UUID;
  v_school       public.schools;
  v_student_code TEXT;
  v_student      public.students;
  v_fee          public.fee_structures;
BEGIN
  v_school_id := public.current_user_school_id();
  IF v_school_id IS NULL OR NOT public.is_school_admin() THEN
    RAISE EXCEPTION 'Only school administrators can register students.';
  END IF;

  -- Lock school row to guarantee unique sequential student_code
  SELECT * INTO v_school FROM public.schools WHERE id = v_school_id FOR UPDATE;

  v_student_code := v_school.student_id_prefix || '-' || LPAD(v_school.next_student_seq::TEXT, 4, '0');

  UPDATE public.schools
  SET next_student_seq = next_student_seq + 1
  WHERE id = v_school_id;

  INSERT INTO public.students (
    school_id,
    student_code,
    first_name,
    last_name,
    class_id,
    session_id,
    guardian_name,
    phone,
    email,
    status
  ) VALUES (
    v_school_id,
    v_student_code,
    trim(p_first_name),
    trim(p_last_name),
    p_class_id,
    p_session_id,
    COALESCE(trim(p_guardian_name), ''),
    COALESCE(trim(p_phone), ''),
    COALESCE(trim(p_email), ''),
    COALESCE(NULLIF(trim(p_status), ''), 'Active')
  )
  RETURNING * INTO v_student;

  -- Auto-assign fee obligation for any configured terms in the selected session
  FOR v_fee IN
    SELECT * FROM public.fee_structures
    WHERE school_id = v_school_id
      AND class_id = p_class_id
      AND session_id = p_session_id
  LOOP
    INSERT INTO public.student_fee_assignments (
      school_id, student_id, class_id, fee_structure_id, session_id, term_id, amount_due
    ) VALUES (
      v_school_id, v_student.id, p_class_id, v_fee.id, v_fee.session_id, v_fee.term_id, v_fee.amount
    )
    ON CONFLICT (school_id, student_id, session_id, term_id) DO NOTHING;
  END LOOP;

  RETURN v_student;
END;
$$;

REVOKE ALL ON FUNCTION public.register_student(TEXT, TEXT, UUID, UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_student(TEXT, TEXT, UUID, UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- -----------------------------------------------------------------------------
-- Atomic RPC 4: Record payment AND issue immutable receipt in one transaction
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

  IF v_user_id IS NULL OR v_school_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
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

  -- Lock school row for race-free sequential receipt numbering
  SELECT * INTO v_school FROM public.schools WHERE id = v_school_id FOR UPDATE;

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

  -- Find or initialize student_fee_assignment from active fee_structure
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
    school_id,
    student_fee_assignment_id,
    student_id,
    class_id,
    session_id,
    term_id,
    receipt_number,
    total_fee_at_payment,
    previous_payments_at_payment,
    amount_paid,
    balance_after_payment,
    payment_date,
    payment_method,
    transaction_reference,
    notes,
    recorded_by,
    recorded_by_name
  ) VALUES (
    v_school_id,
    v_assignment.id,
    v_student.id,
    v_student.class_id,
    p_session_id,
    p_term_id,
    v_receipt_number,
    v_assignment.amount_due,
    v_previous_paid,
    p_amount_paid,
    v_balance_after,
    p_payment_date,
    p_payment_method,
    COALESCE(trim(p_transaction_reference), ''),
    COALESCE(trim(p_notes), ''),
    v_user_id,
    COALESCE(v_recorded_name, '')
  )
  RETURNING * INTO v_payment;

  INSERT INTO public.receipts (
    school_id,
    payment_id,
    student_id,
    receipt_number,
    school_name_snapshot,
    school_address_snapshot,
    school_phone_snapshot,
    school_email_snapshot,
    school_logo_snapshot,
    currency_snapshot,
    footer_note_snapshot,
    student_name_snapshot,
    student_code_snapshot,
    class_name_snapshot,
    session_name_snapshot,
    term_name_snapshot,
    total_fee_snapshot,
    previous_payments_snapshot,
    amount_paid_snapshot,
    balance_after_snapshot,
    payment_date_snapshot,
    payment_method_snapshot,
    transaction_reference,
    notes,
    recorded_by_name
  ) VALUES (
    v_school_id,
    v_payment.id,
    v_student.id,
    v_receipt_number,
    v_school.school_name,
    v_school.school_address,
    v_school.school_phone,
    v_school.school_email,
    v_school.logo_url,
    v_school.currency,
    v_school.receipt_footer_note,
    v_student.first_name || ' ' || v_student.last_name,
    v_student.student_code,
    v_class.name,
    v_session.name,
    v_term.name,
    v_assignment.amount_due,
    v_previous_paid,
    p_amount_paid,
    v_balance_after,
    p_payment_date,
    p_payment_method,
    COALESCE(trim(p_transaction_reference), ''),
    COALESCE(trim(p_notes), ''),
    COALESCE(v_recorded_name, '')
  )
  RETURNING * INTO v_receipt;

  RETURN jsonb_build_object(
    'payment', to_jsonb(v_payment),
    'receipt', to_jsonb(v_receipt)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_student_payment(UUID, UUID, UUID, NUMERIC, DATE, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_student_payment(UUID, UUID, UUID, NUMERIC, DATE, TEXT, TEXT, TEXT) TO authenticated;
