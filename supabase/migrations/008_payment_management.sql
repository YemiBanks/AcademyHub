-- =============================================================================
-- AcademyHub — Migration 008: Payment Management, Unique References,
-- Overpayment & Duplicate Guards, Immutability Triggers, & Reversal Audit Log
-- Run after 001–007 in the Supabase SQL Editor.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Add sequential payment reference counter to public.schools
-- -----------------------------------------------------------------------------
ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS next_payment_seq INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.schools
  DROP CONSTRAINT IF EXISTS chk_schools_next_payment_seq;
ALTER TABLE public.schools
  ADD CONSTRAINT chk_schools_next_payment_seq CHECK (next_payment_seq >= 1);

-- -----------------------------------------------------------------------------
-- 2. Extend public.payments with unique payment_reference, idempotency_key,
--    and one-way reversal metadata (never silently edited or deleted)
-- -----------------------------------------------------------------------------
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS payment_reference TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key   UUID,
  ADD COLUMN IF NOT EXISTS status            TEXT NOT NULL DEFAULT 'Valid',
  ADD COLUMN IF NOT EXISTS reversed_at       TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reversed_by       UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reversed_by_name  TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS reversal_reason   TEXT NOT NULL DEFAULT '';

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS chk_payments_status;
ALTER TABLE public.payments
  ADD CONSTRAINT chk_payments_status CHECK (status IN ('Valid', 'Reversed'));

-- Backfill unique payment_reference for existing rows
WITH numbered AS (
  SELECT
    p.id,
    p.school_id,
    ROW_NUMBER() OVER (PARTITION BY p.school_id ORDER BY p.created_at ASC, p.id ASC) AS seq
  FROM public.payments p
  WHERE p.payment_reference IS NULL OR length(trim(p.payment_reference)) = 0
)
UPDATE public.payments p
SET payment_reference = 'PAY-' || UPPER(SUBSTRING(p.school_id::text, 1, 4)) || '-' || LPAD(n.seq::text, 6, '0')
FROM numbered n
WHERE p.id = n.id;

-- Sync next_payment_seq on each school above existing payment counts
UPDATE public.schools s
SET next_payment_seq = GREATEST(
  s.next_payment_seq,
  COALESCE((SELECT COUNT(*) + 1 FROM public.payments p WHERE p.school_id = s.id), 1)
);

ALTER TABLE public.payments
  ALTER COLUMN payment_reference SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_school_payment_ref
  ON public.payments (school_id, UPPER(TRIM(payment_reference)));

-- Prevent duplicate external bank/POS transaction references among valid payments
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_school_tx_ref_valid
  ON public.payments (school_id, LOWER(TRIM(transaction_reference)))
  WHERE length(trim(transaction_reference)) > 0 AND status = 'Valid';

-- Prevent duplicate submissions caused by double-clicks or network retries
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_school_idempotency
  ON public.payments (school_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_school_status
  ON public.payments (school_id, status, payment_date DESC);

-- -----------------------------------------------------------------------------
-- 3. Immutable payment triggers (block silent edits & permanent deletes)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_payment_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Payments cannot be permanently deleted. Use the authorized payment reversal process instead.';
END;
$$;

DROP TRIGGER IF EXISTS trg_payments_no_delete ON public.payments;
CREATE TRIGGER trg_payments_no_delete
  BEFORE DELETE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_payment_delete();

CREATE OR REPLACE FUNCTION public.enforce_payment_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- Core financial & identity fields can NEVER change after insertion
  IF NEW.school_id IS DISTINCT FROM OLD.school_id
     OR NEW.student_fee_assignment_id IS DISTINCT FROM OLD.student_fee_assignment_id
     OR NEW.student_id IS DISTINCT FROM OLD.student_id
     OR NEW.class_id IS DISTINCT FROM OLD.class_id
     OR NEW.session_id IS DISTINCT FROM OLD.session_id
     OR NEW.term_id IS DISTINCT FROM OLD.term_id
     OR NEW.receipt_number IS DISTINCT FROM OLD.receipt_number
     OR NEW.payment_reference IS DISTINCT FROM OLD.payment_reference
     OR NEW.total_fee_at_payment IS DISTINCT FROM OLD.total_fee_at_payment
     OR NEW.previous_payments_at_payment IS DISTINCT FROM OLD.previous_payments_at_payment
     OR NEW.amount_paid IS DISTINCT FROM OLD.amount_paid
     OR NEW.balance_after_payment IS DISTINCT FROM OLD.balance_after_payment
     OR NEW.payment_date IS DISTINCT FROM OLD.payment_date
     OR NEW.payment_method IS DISTINCT FROM OLD.payment_method
     OR NEW.transaction_reference IS DISTINCT FROM OLD.transaction_reference
     OR NEW.notes IS DISTINCT FROM OLD.notes
     OR NEW.recorded_by IS DISTINCT FROM OLD.recorded_by
     OR NEW.recorded_by_name IS DISTINCT FROM OLD.recorded_by_name THEN
    RAISE EXCEPTION 'Posted payment records cannot be edited. Reverse the payment with a reason if an error occurred.';
  END IF;

  -- Reversal is strictly one-way: Reversed -> Valid is forbidden
  IF OLD.status = 'Reversed' AND NEW.status <> 'Reversed' THEN
    RAISE EXCEPTION 'A reversed payment cannot be reactivated.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_payments_immutable ON public.payments;
CREATE TRIGGER trg_payments_immutable
  BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_payment_immutability();

-- -----------------------------------------------------------------------------
-- 4. Create immutable payment_reversals audit log table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_reversals (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id          UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  payment_id         UUID NOT NULL,
  student_id         UUID NOT NULL,
  payment_reference  TEXT NOT NULL,
  receipt_number     TEXT NOT NULL,
  reversed_amount    NUMERIC(12, 2) NOT NULL CHECK (reversed_amount > 0),
  reason             TEXT NOT NULL CHECK (length(trim(reason)) >= 5),
  reversed_by        UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reversed_by_name   TEXT NOT NULL DEFAULT '',
  previous_status    TEXT NOT NULL DEFAULT 'Valid',
  new_status         TEXT NOT NULL DEFAULT 'Reversed',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_rev_payment_school
    FOREIGN KEY (payment_id, school_id)
    REFERENCES public.payments(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_rev_student_school
    FOREIGN KEY (student_id, school_id)
    REFERENCES public.students(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT uq_payment_reversals_payment UNIQUE (payment_id)
);

CREATE INDEX IF NOT EXISTS idx_payment_reversals_school_created
  ON public.payment_reversals (school_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_reversals_student
  ON public.payment_reversals (school_id, student_id);

ALTER TABLE public.payment_reversals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payment_reversals_select_rbac ON public.payment_reversals;
CREATE POLICY payment_reversals_select_rbac ON public.payment_reversals
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_bursar_or_admin());

-- -----------------------------------------------------------------------------
-- 5. Replace record_student_payment RPC with atomic transaction guards:
--    - Unique payment_reference generation
--    - Idempotency key duplicate-submission guard
--    - Duplicate transaction_reference guard (among Valid payments)
--    - Valid-only sum calculation (excludes Reversed payments)
--    - Explicit overpayment rejection with exact excess details
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.record_student_payment(
  UUID, UUID, UUID, NUMERIC, DATE, TEXT, TEXT, TEXT
);

CREATE OR REPLACE FUNCTION public.record_student_payment(
  p_student_id            UUID,
  p_session_id            UUID,
  p_term_id               UUID,
  p_amount_paid           NUMERIC,
  p_payment_date          DATE,
  p_payment_method        TEXT,
  p_transaction_reference TEXT DEFAULT '',
  p_notes                 TEXT DEFAULT '',
  p_idempotency_key       UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id         UUID;
  v_user_id           UUID;
  v_recorded_name     TEXT;
  v_school            public.schools;
  v_student           public.students;
  v_class             public.classes;
  v_session           public.academic_sessions;
  v_term              public.terms;
  v_fee               public.fee_structures;
  v_assignment        public.student_fee_assignments;
  v_clean_tx_ref      TEXT;
  v_amount            NUMERIC(12, 2);
  v_previous_paid     NUMERIC(12, 2);
  v_balance_before    NUMERIC(12, 2);
  v_balance_after     NUMERIC(12, 2);
  v_excess            NUMERIC(12, 2);
  v_receipt_number    TEXT;
  v_payment_ref       TEXT;
  v_pay_prefix        TEXT;
  v_payment           public.payments;
  v_receipt           public.receipts;
BEGIN
  v_user_id := auth.uid();
  v_school_id := public.current_user_school_id();

  IF v_user_id IS NULL OR v_school_id IS NULL OR NOT public.is_bursar_or_admin() THEN
    RAISE EXCEPTION 'Only School Admins and Bursars are authorised to record payments.';
  END IF;

  -- Check duplicate submission via client-generated idempotency key
  IF p_idempotency_key IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.payments
    WHERE school_id = v_school_id AND idempotency_key = p_idempotency_key
  ) THEN
    RAISE EXCEPTION 'This payment has already been submitted. Refresh payment history before recording another transaction.';
  END IF;

  BEGIN
    v_amount := ROUND(p_amount_paid::numeric, 2);
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Invalid payment amount entered.';
  END;

  IF v_amount IS NULL OR v_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero.';
  END IF;

  IF p_payment_date IS NULL OR p_payment_date > CURRENT_DATE THEN
    RAISE EXCEPTION 'Payment date cannot be in the future.';
  END IF;

  IF p_payment_method NOT IN ('Cash', 'Bank Transfer', 'POS', 'Cheque', 'Other') THEN
    RAISE EXCEPTION 'Invalid payment method selected.';
  END IF;

  v_clean_tx_ref := trim(COALESCE(p_transaction_reference, ''));

  IF length(v_clean_tx_ref) > 0 AND EXISTS (
    SELECT 1 FROM public.payments
    WHERE school_id = v_school_id
      AND status = 'Valid'
      AND LOWER(TRIM(transaction_reference)) = LOWER(v_clean_tx_ref)
  ) THEN
    RAISE EXCEPTION 'Duplicate payment detected: transaction reference "%" has already been recorded for a valid payment.', v_clean_tx_ref;
  END IF;

  SELECT full_name INTO v_recorded_name FROM public.profiles WHERE id = v_user_id;

  -- Row-level lock on school row prevents race conditions on sequence generation
  SELECT * INTO v_school FROM public.schools WHERE id = v_school_id FOR UPDATE;
  IF v_school.status <> 'Active' THEN
    RAISE EXCEPTION 'This school account is currently suspended. Contact the platform administrator.';
  END IF;

  SELECT * INTO v_student FROM public.students WHERE id = p_student_id AND school_id = v_school_id;
  IF v_student.id IS NULL THEN
    RAISE EXCEPTION 'Student not found in your school.';
  END IF;

  IF v_student.status <> 'Active' THEN
    RAISE EXCEPTION 'Cannot record a new payment for an archived student. Restore the student record first.';
  END IF;

  SELECT * INTO v_class FROM public.classes WHERE id = v_student.class_id AND school_id = v_school_id;
  SELECT * INTO v_session FROM public.academic_sessions WHERE id = p_session_id AND school_id = v_school_id;
  SELECT * INTO v_term FROM public.terms WHERE id = p_term_id AND session_id = p_session_id AND school_id = v_school_id;

  IF v_session.id IS NULL OR v_term.id IS NULL THEN
    RAISE EXCEPTION 'Invalid academic session or term selected.';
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
      school_id, student_id, class_id, fee_structure_id, session_id, term_id,
      base_fee_amount, amount_due, assigned_by, assigned_at
    ) VALUES (
      v_school_id, v_student.id, v_student.class_id, v_fee.id, p_session_id, p_term_id,
      v_fee.amount, v_fee.amount, v_user_id, now()
    )
    RETURNING * INTO v_assignment;
  END IF;

  -- Sum ONLY valid (non-reversed) payments
  SELECT COALESCE(SUM(amount_paid), 0) INTO v_previous_paid
  FROM public.payments
  WHERE school_id = v_school_id
    AND student_fee_assignment_id = v_assignment.id
    AND status = 'Valid';

  v_balance_before := GREATEST(0, ROUND(v_assignment.amount_due - v_previous_paid, 2));

  IF v_balance_before <= 0 THEN
    RAISE EXCEPTION 'This student has already fully settled the fee payable for this term (no balance remaining).';
  END IF;

  -- Explicit overpayment rejection (never silently clamp or create negative balances)
  IF v_amount > v_balance_before THEN
    v_excess := ROUND(v_amount - v_balance_before, 2);
    RAISE EXCEPTION 'Overpayment blocked: amount entered (%) exceeds the outstanding balance of % by %. Please enter an amount up to %.',
      v_amount, v_balance_before, v_excess, v_balance_before;
  END IF;

  v_balance_after := ROUND(v_balance_before - v_amount, 2);

  -- Generate unique sequential receipt number and payment reference
  v_receipt_number := v_school.receipt_prefix || '-' || LPAD(v_school.next_receipt_seq::TEXT, 6, '0');
  v_pay_prefix := REGEXP_REPLACE(COALESCE(NULLIF(trim(v_school.receipt_prefix), ''), 'ACH'), '-?RCP$', '', 'i');
  IF length(trim(v_pay_prefix)) = 0 THEN
    v_pay_prefix := 'ACH';
  END IF;
  v_payment_ref := UPPER(v_pay_prefix) || '-PAY-' || LPAD(v_school.next_payment_seq::TEXT, 6, '0');

  -- Collision guard for payment reference
  WHILE EXISTS (
    SELECT 1 FROM public.payments
    WHERE school_id = v_school_id AND UPPER(TRIM(payment_reference)) = UPPER(v_payment_ref)
  ) LOOP
    v_school.next_payment_seq := v_school.next_payment_seq + 1;
    v_payment_ref := UPPER(v_pay_prefix) || '-PAY-' || LPAD(v_school.next_payment_seq::TEXT, 6, '0');
  END LOOP;

  UPDATE public.schools
  SET
    next_receipt_seq = next_receipt_seq + 1,
    next_payment_seq = v_school.next_payment_seq + 1
  WHERE id = v_school_id;

  INSERT INTO public.payments (
    school_id, student_fee_assignment_id, student_id, class_id, session_id, term_id,
    receipt_number, payment_reference, idempotency_key,
    total_fee_at_payment, previous_payments_at_payment, amount_paid, balance_after_payment,
    payment_date, payment_method, transaction_reference, notes,
    recorded_by, recorded_by_name, status
  ) VALUES (
    v_school_id, v_assignment.id, v_student.id, v_student.class_id, p_session_id, p_term_id,
    v_receipt_number, v_payment_ref, p_idempotency_key,
    v_assignment.amount_due, v_previous_paid, v_amount, v_balance_after,
    p_payment_date, p_payment_method, v_clean_tx_ref, COALESCE(trim(p_notes), ''),
    v_user_id, COALESCE(v_recorded_name, ''), 'Valid'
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
    TRIM(CONCAT_WS(' ', v_student.first_name, NULLIF(trim(v_student.middle_name), ''), v_student.last_name)),
    v_student.student_code, v_class.name,
    v_session.name, v_term.name,
    v_assignment.amount_due, v_previous_paid, v_amount, v_balance_after,
    p_payment_date, p_payment_method, v_clean_tx_ref, COALESCE(trim(p_notes), ''),
    COALESCE(v_recorded_name, '')
  )
  RETURNING * INTO v_receipt;

  RETURN jsonb_build_object(
    'payment', to_jsonb(v_payment),
    'receipt', to_jsonb(v_receipt),
    'assignment', to_jsonb(v_assignment)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_student_payment(
  UUID, UUID, UUID, NUMERIC, DATE, TEXT, TEXT, TEXT, UUID
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_student_payment(
  UUID, UUID, UUID, NUMERIC, DATE, TEXT, TEXT, TEXT, UUID
) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. Atomic RPC: Authorized Payment Reversal (School Admin only, audited)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reverse_student_payment(
  p_payment_id  UUID,
  p_reason      TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id      UUID;
  v_user_id        UUID;
  v_actor_name     TEXT;
  v_school_status  TEXT;
  v_payment        public.payments;
  v_updated        public.payments;
  v_reversal       public.payment_reversals;
BEGIN
  v_user_id := auth.uid();
  v_school_id := public.current_user_school_id();

  IF v_user_id IS NULL OR v_school_id IS NULL OR NOT public.is_school_admin() THEN
    RAISE EXCEPTION 'Only School Admins are authorised to reverse posted payments.';
  END IF;

  SELECT status INTO v_school_status FROM public.schools WHERE id = v_school_id;
  IF v_school_status = 'Suspended' THEN
    RAISE EXCEPTION 'This school account is currently suspended. Changes are disabled.';
  END IF;

  IF length(trim(COALESCE(p_reason, ''))) < 5 THEN
    RAISE EXCEPTION 'Please provide a clear reversal reason (at least 5 characters) for audit records.';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id AND school_id = v_school_id
  FOR UPDATE;

  IF v_payment.id IS NULL THEN
    RAISE EXCEPTION 'Payment record not found in your school.';
  END IF;

  IF v_payment.status = 'Reversed' THEN
    RAISE EXCEPTION 'This payment has already been reversed.';
  END IF;

  SELECT full_name INTO v_actor_name
  FROM public.profiles
  WHERE id = v_user_id;

  UPDATE public.payments
  SET
    status = 'Reversed',
    reversed_at = now(),
    reversed_by = v_user_id,
    reversed_by_name = COALESCE(v_actor_name, 'School Admin'),
    reversal_reason = trim(p_reason),
    updated_at = now()
  WHERE id = v_payment.id AND school_id = v_school_id
  RETURNING * INTO v_updated;

  INSERT INTO public.payment_reversals (
    school_id,
    payment_id,
    student_id,
    payment_reference,
    receipt_number,
    reversed_amount,
    reason,
    reversed_by,
    reversed_by_name,
    previous_status,
    new_status
  ) VALUES (
    v_school_id,
    v_payment.id,
    v_payment.student_id,
    v_payment.payment_reference,
    v_payment.receipt_number,
    v_payment.amount_paid,
    trim(p_reason),
    v_user_id,
    COALESCE(v_actor_name, 'School Admin'),
    'Valid',
    'Reversed'
  )
  RETURNING * INTO v_reversal;

  RETURN jsonb_build_object(
    'payment', to_jsonb(v_updated),
    'reversal', to_jsonb(v_reversal)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reverse_student_payment(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reverse_student_payment(UUID, TEXT) TO authenticated;

-- -----------------------------------------------------------------------------
-- 7. Update record_fee_adjustment to ignore Reversed payments in paid-floor check
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_fee_adjustment(
  p_assignment_id    UUID,
  p_adjustment_type  TEXT,
  p_amount           NUMERIC,
  p_reason           TEXT,
  p_direction        TEXT DEFAULT 'decrease'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id      UUID;
  v_school_status  TEXT;
  v_actor_name     TEXT;
  v_assignment     public.student_fee_assignments;
  v_amount         NUMERIC(12, 2);
  v_delta          NUMERIC(12, 2);
  v_previous_due   NUMERIC(12, 2);
  v_new_due        NUMERIC(12, 2);
  v_total_paid     NUMERIC(12, 2);
  v_discount_inc   NUMERIC(12, 2) := 0;
  v_scholar_inc    NUMERIC(12, 2) := 0;
  v_charge_inc     NUMERIC(12, 2) := 0;
  v_delta_inc      NUMERIC(12, 2) := 0;
  v_updated        public.student_fee_assignments;
  v_adjustment     public.fee_adjustments;
BEGIN
  v_school_id := public.current_user_school_id();
  IF v_school_id IS NULL OR NOT public.is_school_admin() THEN
    RAISE EXCEPTION 'Only School Admins can record fee adjustments, discounts, or scholarships.';
  END IF;

  SELECT status INTO v_school_status FROM public.schools WHERE id = v_school_id;
  IF v_school_status = 'Suspended' THEN
    RAISE EXCEPTION 'This school account is currently suspended. Changes are disabled.';
  END IF;

  IF p_adjustment_type NOT IN ('Discount', 'Scholarship', 'Additional Charge', 'Waiver', 'Manual Adjustment') THEN
    RAISE EXCEPTION 'Invalid adjustment type.';
  END IF;

  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Please provide a clear reason (at least 3 characters) for this fee adjustment.';
  END IF;

  BEGIN
    v_amount := ROUND(p_amount::numeric, 2);
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Please enter a valid monetary adjustment amount.';
  END;

  IF v_amount IS NULL OR v_amount <= 0 THEN
    RAISE EXCEPTION 'Adjustment amount must be greater than zero.';
  END IF;

  SELECT * INTO v_assignment
  FROM public.student_fee_assignments
  WHERE id = p_assignment_id AND school_id = v_school_id
  FOR UPDATE;

  IF v_assignment.id IS NULL THEN
    RAISE EXCEPTION 'Student fee assignment not found in your school.';
  END IF;

  IF p_adjustment_type = 'Discount' THEN
    v_delta := -v_amount;
    v_discount_inc := v_amount;
  ELSIF p_adjustment_type = 'Scholarship' THEN
    v_delta := -v_amount;
    v_scholar_inc := v_amount;
  ELSIF p_adjustment_type = 'Waiver' THEN
    v_delta := -v_amount;
    v_discount_inc := v_amount;
  ELSIF p_adjustment_type = 'Additional Charge' THEN
    v_delta := v_amount;
    v_charge_inc := v_amount;
  ELSE
    IF LOWER(COALESCE(p_direction, 'decrease')) = 'increase' THEN
      v_delta := v_amount;
    ELSE
      v_delta := -v_amount;
    END IF;
    v_delta_inc := v_delta;
  END IF;

  v_previous_due := ROUND(v_assignment.amount_due, 2);
  v_new_due := ROUND(v_previous_due + v_delta, 2);

  IF v_new_due < 0 THEN
    RAISE EXCEPTION 'This reduction exceeds the current payable amount (%).', v_previous_due;
  END IF;

  -- Ignore reversed payments when checking already-paid floor
  SELECT COALESCE(SUM(amount_paid), 0)
  INTO v_total_paid
  FROM public.payments
  WHERE student_fee_assignment_id = v_assignment.id
    AND school_id = v_school_id
    AND status = 'Valid';

  IF v_new_due < v_total_paid THEN
    RAISE EXCEPTION 'Final amount payable cannot be reduced below the total already paid (%).', ROUND(v_total_paid, 2);
  END IF;

  SELECT full_name INTO v_actor_name
  FROM public.profiles
  WHERE id = auth.uid();

  UPDATE public.student_fee_assignments
  SET
    discount_amount = ROUND(discount_amount + v_discount_inc, 2),
    scholarship_amount = ROUND(scholarship_amount + v_scholar_inc, 2),
    additional_charges = ROUND(additional_charges + v_charge_inc, 2),
    adjustment_delta = ROUND(adjustment_delta + v_delta_inc, 2),
    amount_due = v_new_due,
    updated_at = now()
  WHERE id = v_assignment.id AND school_id = v_school_id
  RETURNING * INTO v_updated;

  INSERT INTO public.fee_adjustments (
    school_id,
    student_fee_assignment_id,
    student_id,
    adjustment_type,
    amount,
    delta_amount,
    reason,
    adjusted_by,
    adjusted_by_name,
    previous_amount_due,
    new_amount_due
  ) VALUES (
    v_school_id,
    v_assignment.id,
    v_assignment.student_id,
    p_adjustment_type,
    v_amount,
    v_delta,
    trim(p_reason),
    auth.uid(),
    COALESCE(v_actor_name, 'School Admin'),
    v_previous_due,
    v_new_due
  )
  RETURNING * INTO v_adjustment;

  RETURN jsonb_build_object(
    'assignment', to_jsonb(v_updated),
    'adjustment', to_jsonb(v_adjustment)
  );
END;
$$;
