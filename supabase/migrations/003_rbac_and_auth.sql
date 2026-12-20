-- =============================================================================
-- AcademyHub — Migration 003: Role-Based Access Control (RBAC),
-- Staff Invitations, School Status & Secure First Super Admin Bootstrap
-- Run AFTER 001_initial_schema.sql and 002_rls_and_functions.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Add status column to schools (allows Super Admin to activate/suspend)
-- -----------------------------------------------------------------------------
ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'Active'
    CHECK (status IN ('Active', 'Suspended'));

-- -----------------------------------------------------------------------------
-- 2. Upgrade profiles to support 4 roles + nullable school_id for super_admin
--    + is_active flag so School Admins/Super Admins can deactivate access
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ALTER COLUMN school_id DROP NOT NULL;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

-- Migrate any legacy 'admin' role rows to 'school_admin'
UPDATE public.profiles SET role = 'school_admin' WHERE role = 'admin';

-- Drop old role check constraint and replace with 4-role check
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
    CHECK (role IN ('super_admin', 'school_admin', 'bursar', 'staff'));

-- Ensure non-super_admin users always belong to a school
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS chk_profile_school_by_role;

ALTER TABLE public.profiles
  ADD CONSTRAINT chk_profile_school_by_role
    CHECK (
      (role = 'super_admin' AND school_id IS NULL)
      OR (role IN ('school_admin', 'bursar', 'staff') AND school_id IS NOT NULL)
    );

-- -----------------------------------------------------------------------------
-- 3. Create staff_invitations table (School Admin invites bursar/staff by email)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.staff_invitations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  email       TEXT NOT NULL CHECK (length(trim(email)) > 0),
  full_name   TEXT NOT NULL DEFAULT '',
  role        TEXT NOT NULL CHECK (role IN ('bursar', 'staff')),
  status      TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Accepted', 'Revoked')),
  invited_by  UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_invites_pending_email
  ON public.staff_invitations (school_id, LOWER(email))
  WHERE status = 'Pending';

CREATE INDEX IF NOT EXISTS idx_staff_invites_email_ci
  ON public.staff_invitations (LOWER(email))
  WHERE status = 'Pending';

CREATE INDEX IF NOT EXISTS idx_staff_invites_school_id
  ON public.staff_invitations (school_id);

DROP TRIGGER IF EXISTS trg_staff_invitations_updated_at ON public.staff_invitations;
CREATE TRIGGER trg_staff_invitations_updated_at
  BEFORE UPDATE ON public.staff_invitations
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.staff_invitations ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 4. Role & Tenant Helper Functions (SECURITY DEFINER to avoid RLS recursion)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.role
  FROM public.profiles p
  WHERE p.id = auth.uid()
    AND p.is_active = true
  LIMIT 1;
$$;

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
    AND p.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() = 'super_admin', false);
$$;

CREATE OR REPLACE FUNCTION public.is_school_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() = 'school_admin', false);
$$;

CREATE OR REPLACE FUNCTION public.is_bursar_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() IN ('school_admin', 'bursar'), false);
$$;

CREATE OR REPLACE FUNCTION public.is_school_member()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() IN ('school_admin', 'bursar', 'staff'), false)
    AND public.current_user_school_id() IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;
REVOKE ALL ON FUNCTION public.current_user_school_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_school_id() TO authenticated;
REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;
REVOKE ALL ON FUNCTION public.is_school_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_school_admin() TO authenticated;
REVOKE ALL ON FUNCTION public.is_bursar_or_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_bursar_or_admin() TO authenticated;
REVOKE ALL ON FUNCTION public.is_school_member() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_school_member() TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. Replace RLS Policies with Strict 4-Role + Multi-Tenant Enforcement
-- -----------------------------------------------------------------------------

-- Drop previous policies from 002
DROP POLICY IF EXISTS schools_select_own ON public.schools;
DROP POLICY IF EXISTS schools_update_admin ON public.schools;
DROP POLICY IF EXISTS profiles_select_same_school ON public.profiles;
DROP POLICY IF EXISTS profiles_update_self_safe ON public.profiles;
DROP POLICY IF EXISTS sessions_select_school ON public.academic_sessions;
DROP POLICY IF EXISTS sessions_insert_admin ON public.academic_sessions;
DROP POLICY IF EXISTS sessions_update_admin ON public.academic_sessions;
DROP POLICY IF EXISTS terms_select_school ON public.terms;
DROP POLICY IF EXISTS terms_insert_admin ON public.terms;
DROP POLICY IF EXISTS terms_update_admin ON public.terms;
DROP POLICY IF EXISTS classes_select_school ON public.classes;
DROP POLICY IF EXISTS classes_insert_admin ON public.classes;
DROP POLICY IF EXISTS classes_update_admin ON public.classes;
DROP POLICY IF EXISTS students_select_school ON public.students;
DROP POLICY IF EXISTS students_insert_admin ON public.students;
DROP POLICY IF EXISTS students_update_admin ON public.students;
DROP POLICY IF EXISTS students_delete_admin ON public.students;
DROP POLICY IF EXISTS fee_structures_select_school ON public.fee_structures;
DROP POLICY IF EXISTS fee_structures_insert_admin ON public.fee_structures;
DROP POLICY IF EXISTS fee_structures_update_admin ON public.fee_structures;
DROP POLICY IF EXISTS fee_structures_delete_admin ON public.fee_structures;
DROP POLICY IF EXISTS sfa_select_school ON public.student_fee_assignments;
DROP POLICY IF EXISTS sfa_insert_admin ON public.student_fee_assignments;
DROP POLICY IF EXISTS sfa_update_admin ON public.student_fee_assignments;
DROP POLICY IF EXISTS payments_select_school ON public.payments;
DROP POLICY IF EXISTS receipts_select_school ON public.receipts;

-- 1. schools
-- Super Admin sees all schools; school members see their own school
CREATE POLICY schools_select_rbac ON public.schools
  FOR SELECT TO authenticated
  USING (
    public.is_super_admin()
    OR id = public.current_user_school_id()
  );

-- School Admin updates their own school info (cannot change status); Super Admin updates status via RPC
CREATE POLICY schools_update_rbac ON public.schools
  FOR UPDATE TO authenticated
  USING (
    public.is_super_admin()
    OR (id = public.current_user_school_id() AND public.is_school_admin())
  )
  WITH CHECK (
    public.is_super_admin()
    OR (
      id = public.current_user_school_id()
      AND public.is_school_admin()
      AND status = (SELECT s.status FROM public.schools s WHERE s.id = schools.id)
    )
  );

-- 2. profiles
-- Self always readable; School Admin reads staff in own school; Super Admin reads all
CREATE POLICY profiles_select_rbac ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR public.is_super_admin()
    OR (school_id = public.current_user_school_id() AND public.is_school_admin())
  );

-- Users can ONLY update their own full_name / email — never role, school_id, or is_active!
CREATE POLICY profiles_update_self_safe ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
    AND school_id IS NOT DISTINCT FROM (SELECT p.school_id FROM public.profiles p WHERE p.id = auth.uid())
    AND is_active = (SELECT p.is_active FROM public.profiles p WHERE p.id = auth.uid())
  );

-- 3. staff_invitations
CREATE POLICY staff_invites_select_admin ON public.staff_invitations
  FOR SELECT TO authenticated
  USING (
    public.is_super_admin()
    OR (school_id = public.current_user_school_id() AND public.is_school_admin())
    OR (LOWER(email) = LOWER(COALESCE(auth.jwt() ->> 'email', '')) AND status = 'Pending')
  );

CREATE POLICY staff_invites_insert_admin ON public.staff_invitations
  FOR INSERT TO authenticated
  WITH CHECK (
    school_id = public.current_user_school_id()
    AND public.is_school_admin()
    AND role IN ('bursar', 'staff')
  );

CREATE POLICY staff_invites_update_admin ON public.staff_invitations
  FOR UPDATE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin())
  WITH CHECK (
    school_id = public.current_user_school_id()
    AND public.is_school_admin()
    AND role IN ('bursar', 'staff')
  );

-- 4. academic_sessions (all school members read; only School Admin writes)
CREATE POLICY sessions_select_rbac ON public.academic_sessions
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_member());

CREATE POLICY sessions_insert_rbac ON public.academic_sessions
  FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY sessions_update_rbac ON public.academic_sessions
  FOR UPDATE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin())
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

-- 5. terms (all school members read; only School Admin writes)
CREATE POLICY terms_select_rbac ON public.terms
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_member());

CREATE POLICY terms_insert_rbac ON public.terms
  FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY terms_update_rbac ON public.terms
  FOR UPDATE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin())
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

-- 6. classes (all school members read; only School Admin writes)
CREATE POLICY classes_select_rbac ON public.classes
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_member());

CREATE POLICY classes_insert_rbac ON public.classes
  FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY classes_update_rbac ON public.classes
  FOR UPDATE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin())
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

-- 7. students (all school members read; only School Admin writes/deletes)
CREATE POLICY students_select_rbac ON public.students
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_member());

CREATE POLICY students_insert_rbac ON public.students
  FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY students_update_rbac ON public.students
  FOR UPDATE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin())
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY students_delete_rbac ON public.students
  FOR DELETE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin());

-- 8. fee_structures (School Admin & Bursar read; ONLY School Admin writes/deletes)
--    Staff CANNOT view financial fee schedules
CREATE POLICY fee_structures_select_rbac ON public.fee_structures
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_bursar_or_admin());

CREATE POLICY fee_structures_insert_rbac ON public.fee_structures
  FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY fee_structures_update_rbac ON public.fee_structures
  FOR UPDATE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin())
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY fee_structures_delete_rbac ON public.fee_structures
  FOR DELETE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin());

-- 9. student_fee_assignments (School Admin & Bursar read; ONLY School Admin writes)
CREATE POLICY sfa_select_rbac ON public.student_fee_assignments
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_bursar_or_admin());

CREATE POLICY sfa_insert_rbac ON public.student_fee_assignments
  FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY sfa_update_rbac ON public.student_fee_assignments
  FOR UPDATE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin())
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

-- 10. payments (ONLY School Admin & Bursar can SELECT; writes ONLY via record_student_payment RPC)
CREATE POLICY payments_select_rbac ON public.payments
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_bursar_or_admin());

-- 11. receipts (ONLY School Admin & Bursar can SELECT; writes ONLY via record_student_payment RPC)
CREATE POLICY receipts_select_rbac ON public.receipts
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_bursar_or_admin());

-- -----------------------------------------------------------------------------
-- 6. Updated Atomic RPC Functions with Explicit Role Authorization
-- -----------------------------------------------------------------------------

-- onboard_school: ALWAYS creates a 'school_admin' profile (never accepts role from client)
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
    RAISE EXCEPTION 'This account is already linked to a school or platform role.';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_user_id;

  -- Prevent users with a pending staff/bursar invitation from accidentally creating a separate school
  IF EXISTS (
    SELECT 1 FROM public.staff_invitations
    WHERE LOWER(email) = LOWER(COALESCE(v_email, ''))
      AND status = 'Pending'
  ) THEN
    RAISE EXCEPTION 'You have a pending school invitation. Accept your invitation instead of creating a new school.';
  END IF;

  IF length(trim(COALESCE(p_full_name, ''))) = 0 THEN
    RAISE EXCEPTION 'Administrator full name is required.';
  END IF;

  IF length(trim(COALESCE(p_school_name, ''))) = 0 THEN
    RAISE EXCEPTION 'School name is required.';
  END IF;

  INSERT INTO public.schools (
    school_name,
    institution_type,
    school_email,
    currency,
    status
  ) VALUES (
    trim(p_school_name),
    COALESCE(NULLIF(trim(p_institution_type), ''), 'Private School'),
    COALESCE(v_email, ''),
    COALESCE(NULLIF(trim(p_currency), ''), 'NGN'),
    'Active'
  )
  RETURNING * INTO v_school;

  -- Role is strictly hardcoded to 'school_admin'
  INSERT INTO public.profiles (id, school_id, full_name, email, role, is_active)
  VALUES (v_user_id, v_school.id, trim(p_full_name), COALESCE(v_email, ''), 'school_admin', true);

  INSERT INTO public.academic_sessions (school_id, name, start_date, end_date, is_active)
  VALUES (v_school.id, '2026/2027', '2026-09-14', '2027-07-23', true)
  RETURNING id INTO v_ses_id;

  INSERT INTO public.terms (school_id, session_id, name, start_date, end_date, is_active)
  VALUES (v_school.id, v_ses_id, 'First Term', '2026-09-14', '2026-12-22', true);

  RETURN v_school;
END;
$$;

-- accept_staff_invitation: Links a newly signed-in user to the exact school/role in their pending invite
CREATE OR REPLACE FUNCTION public.accept_staff_invitation(p_full_name TEXT DEFAULT '')
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_email   TEXT;
  v_invite  public.staff_invitations;
  v_profile public.profiles;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = v_user_id) THEN
    RAISE EXCEPTION 'This account already belongs to a school.';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_user_id;

  SELECT * INTO v_invite
  FROM public.staff_invitations
  WHERE LOWER(email) = LOWER(COALESCE(v_email, ''))
    AND status = 'Pending'
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF v_invite.id IS NULL THEN
    RAISE EXCEPTION 'No pending school invitation was found for this email address.';
  END IF;

  INSERT INTO public.profiles (id, school_id, full_name, email, role, is_active)
  VALUES (
    v_user_id,
    v_invite.school_id,
    COALESCE(NULLIF(trim(p_full_name), ''), NULLIF(trim(v_invite.full_name), ''), split_part(v_email, '@', 1)),
    v_email,
    v_invite.role, -- Strictly comes from the admin-created invite ('bursar' or 'staff')
    true
  )
  RETURNING * INTO v_profile;

  UPDATE public.staff_invitations
  SET status = 'Accepted', accepted_by = v_user_id, accepted_at = now()
  WHERE id = v_invite.id;

  RETURN v_profile;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_staff_invitation(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_staff_invitation(TEXT) TO authenticated;

-- manage_school_staff: School Admin updates another member's role (bursar <-> staff) or active flag
CREATE OR REPLACE FUNCTION public.manage_school_staff(
  p_profile_id UUID,
  p_role       TEXT,
  p_is_active  BOOLEAN
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id UUID;
  v_target    public.profiles;
  v_updated   public.profiles;
BEGIN
  v_school_id := public.current_user_school_id();
  IF v_school_id IS NULL OR NOT public.is_school_admin() THEN
    RAISE EXCEPTION 'Only School Admins can manage staff members.';
  END IF;

  IF p_profile_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot change your own role or deactivate your own account.';
  END IF;

  IF p_role NOT IN ('bursar', 'staff') THEN
    RAISE EXCEPTION 'Staff role must be either Bursar or Staff.';
  END IF;

  SELECT * INTO v_target
  FROM public.profiles
  WHERE id = p_profile_id
    AND school_id = v_school_id
    AND role IN ('bursar', 'staff');

  IF v_target.id IS NULL THEN
    RAISE EXCEPTION 'Staff member not found in your school.';
  END IF;

  UPDATE public.profiles
  SET role = p_role, is_active = COALESCE(p_is_active, true)
  WHERE id = p_profile_id AND school_id = v_school_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.manage_school_staff(UUID, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.manage_school_staff(UUID, TEXT, BOOLEAN) TO authenticated;

-- record_student_payment: Explicitly enforce School Admin OR Bursar role + active school status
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
    student_name_snapshot, student_code_snapshot, class_name_snapshot,
    session_name_snapshot, term_name_snapshot,
    total_fee_snapshot, previous_payments_snapshot, amount_paid_snapshot, balance_after_snapshot,
    payment_date_snapshot, payment_method_snapshot, transaction_reference, notes, recorded_by_name
  ) VALUES (
    v_school_id, v_payment.id, v_student.id, v_receipt_number,
    v_school.school_name, v_school.school_address, v_school.school_phone, v_school.school_email,
    v_school.logo_url, v_school.currency, v_school.receipt_footer_note,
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
-- 7. Super Admin Platform RPCs (strictly guarded by is_super_admin())
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_platform_overview()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total_schools     INTEGER;
  v_active_schools    INTEGER;
  v_suspended_schools INTEGER;
  v_total_students    INTEGER;
  v_total_users       INTEGER;
  v_total_payments    INTEGER;
  v_total_revenue_ngn NUMERIC(14, 2);
  v_schools_list      JSONB;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Access denied: Super Admin privileges required.';
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE status = 'Active'),
    COUNT(*) FILTER (WHERE status = 'Suspended')
  INTO v_total_schools, v_active_schools, v_suspended_schools
  FROM public.schools;

  SELECT COUNT(*) INTO v_total_students FROM public.students WHERE status = 'Active';
  SELECT COUNT(*) INTO v_total_users FROM public.profiles WHERE role <> 'super_admin';
  SELECT COUNT(*), COALESCE(SUM(amount_paid), 0)
  INTO v_total_payments, v_total_revenue_ngn
  FROM public.payments;

  SELECT COALESCE(jsonb_agg(row_data ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_schools_list
  FROM (
    SELECT
      s.id,
      s.school_name,
      s.institution_type,
      s.school_email,
      s.currency,
      s.status,
      s.created_at,
      (SELECT COUNT(*) FROM public.students st WHERE st.school_id = s.id AND st.status = 'Active') AS student_count,
      (SELECT COUNT(*) FROM public.profiles pr WHERE pr.school_id = s.id) AS staff_count,
      (SELECT COALESCE(SUM(p.amount_paid), 0) FROM public.payments p WHERE p.school_id = s.id) AS total_collected,
      (SELECT COUNT(*) FROM public.payments p WHERE p.school_id = s.id) AS payment_count
    FROM public.schools s
  ) row_data;

  RETURN jsonb_build_object(
    'stats', jsonb_build_object(
      'total_schools', v_total_schools,
      'active_schools', v_active_schools,
      'suspended_schools', v_suspended_schools,
      'total_students', v_total_students,
      'total_users', v_total_users,
      'total_payments', v_total_payments,
      'total_revenue', v_total_revenue_ngn
    ),
    'schools', v_schools_list
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_platform_overview() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_platform_overview() TO authenticated;

CREATE OR REPLACE FUNCTION public.set_school_status(
  p_school_id UUID,
  p_status    TEXT
)
RETURNS public.schools
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school public.schools;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Access denied: Super Admin privileges required.';
  END IF;

  IF p_status NOT IN ('Active', 'Suspended') THEN
    RAISE EXCEPTION 'Invalid school status.';
  END IF;

  UPDATE public.schools
  SET status = p_status
  WHERE id = p_school_id
  RETURNING * INTO v_school;

  IF v_school.id IS NULL THEN
    RAISE EXCEPTION 'School not found.';
  END IF;

  RETURN v_school;
END;
$$;

REVOKE ALL ON FUNCTION public.set_school_status(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_school_status(UUID, TEXT) TO authenticated;

-- -----------------------------------------------------------------------------
-- 8. Secure First Super Admin Bootstrap Function
--    REVOKED from PUBLIC, anon, and authenticated!
--    Executable ONLY by the project owner directly in the Supabase SQL Editor.
--    Usage after creating the auth user in Supabase Auth:
--      SELECT public.bootstrap_first_super_admin('owner@yourdomain.com', 'Owner Name');
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bootstrap_first_super_admin(
  p_email     TEXT,
  p_full_name TEXT DEFAULT 'Platform Super Admin'
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_profile public.profiles;
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles WHERE role = 'super_admin') THEN
    RAISE EXCEPTION 'A Super Admin account already exists on this platform.';
  END IF;

  SELECT id INTO v_user_id
  FROM auth.users
  WHERE LOWER(email) = LOWER(trim(p_email))
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No auth.users record found for %. Create the user in Supabase Auth first.', p_email;
  END IF;

  INSERT INTO public.profiles (id, school_id, full_name, email, role, is_active)
  VALUES (v_user_id, NULL, trim(p_full_name), LOWER(trim(p_email)), 'super_admin', true)
  ON CONFLICT (id) DO UPDATE
    SET role = 'super_admin',
        school_id = NULL,
        full_name = trim(p_full_name),
        is_active = true
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$$;

-- Strictly lock down bootstrap_first_super_admin from client roles
REVOKE ALL ON FUNCTION public.bootstrap_first_super_admin(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
