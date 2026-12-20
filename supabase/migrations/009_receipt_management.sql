-- =============================================================================
-- AcademyHub — Migration 009: Automatic Receipt Management, Payment Reference
-- & Previous Balance Snapshots, Duplicate Number Guards, & Immutability Triggers
-- Run after 001–008 in the Supabase SQL Editor.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Extend public.receipts with immutable payment_reference & previous_balance
--    snapshot columns so historical receipts preserve complete payment context
-- -----------------------------------------------------------------------------
ALTER TABLE public.receipts
  ADD COLUMN IF NOT EXISTS payment_reference_snapshot TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS previous_balance_snapshot  NUMERIC(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE public.receipts
  DROP CONSTRAINT IF EXISTS chk_receipts_prev_balance_non_negative;
ALTER TABLE public.receipts
  ADD CONSTRAINT chk_receipts_prev_balance_non_negative
  CHECK (previous_balance_snapshot >= 0);

-- Backfill payment_reference_snapshot from public.payments for existing rows
UPDATE public.receipts r
SET payment_reference_snapshot = p.payment_reference
FROM public.payments p
WHERE r.payment_id = p.id
  AND r.school_id = p.school_id
  AND length(trim(COALESCE(r.payment_reference_snapshot, ''))) = 0;

-- Backfill previous_balance_snapshot safely from existing immutable fee snapshots
UPDATE public.receipts
SET previous_balance_snapshot = GREATEST(0, ROUND(total_fee_snapshot - previous_payments_snapshot, 2))
WHERE previous_balance_snapshot = 0
  AND total_fee_snapshot > previous_payments_snapshot;

-- -----------------------------------------------------------------------------
-- 2. Prevent duplicate receipt numbers (case- & whitespace-insensitive)
--    and index columns used for receipt history search & filtering
-- -----------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS uq_receipts_school_number_ci
  ON public.receipts (school_id, LOWER(TRIM(receipt_number)));

CREATE INDEX IF NOT EXISTS idx_receipts_school_payment_date
  ON public.receipts (school_id, payment_date_snapshot DESC, issued_at DESC);

CREATE INDEX IF NOT EXISTS idx_receipts_school_session
  ON public.receipts (school_id, session_name_snapshot);

CREATE INDEX IF NOT EXISTS idx_receipts_school_payment_ref
  ON public.receipts (school_id, LOWER(TRIM(payment_reference_snapshot)));

-- -----------------------------------------------------------------------------
-- 3. Immutable receipt snapshot triggers (block silent edits & deletes)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_receipt_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Historical receipts cannot be deleted. Reverse the linked payment with a reason instead.';
END;
$$;

DROP TRIGGER IF EXISTS trg_receipts_no_delete ON public.receipts;
CREATE TRIGGER trg_receipts_no_delete
  BEFORE DELETE ON public.receipts
  FOR EACH ROW EXECUTE FUNCTION public.prevent_receipt_delete();

CREATE OR REPLACE FUNCTION public.prevent_receipt_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Historical receipt snapshots are immutable and cannot be edited after issue.';
END;
$$;

DROP TRIGGER IF EXISTS trg_receipts_no_update ON public.receipts;
CREATE TRIGGER trg_receipts_no_update
  BEFORE UPDATE ON public.receipts
  FOR EACH ROW EXECUTE FUNCTION public.prevent_receipt_update();

-- -----------------------------------------------------------------------------
-- 4. Re-assert tenant- & role-scoped Row Level Security on public.receipts
--    (No client INSERT/UPDATE/DELETE policies — created solely via RPC)
-- -----------------------------------------------------------------------------
ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS receipts_select_rbac ON public.receipts;
CREATE POLICY receipts_select_rbac ON public.receipts
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_bursar_or_admin());

-- -----------------------------------------------------------------------------
-- 5. Update record_student_payment RPC (same 9-parameter signature as 008)
--    so every generated receipt atomically captures payment_reference_snapshot
--    and previous_balance_snapshot along with collision-safe receipt numbering
-- -----------------------------------------------------------------------------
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

  -- Generate unique sequential receipt number with collision guard
  v_receipt_number := v_school.receipt_prefix || '-' || LPAD(v_school.next_receipt_seq::TEXT, 6, '0');
  WHILE EXISTS (
    SELECT 1 FROM public.receipts
    WHERE school_id = v_school_id AND LOWER(TRIM(receipt_number)) = LOWER(TRIM(v_receipt_number))
  ) OR EXISTS (
    SELECT 1 FROM public.payments
    WHERE school_id = v_school_id AND LOWER(TRIM(receipt_number)) = LOWER(TRIM(v_receipt_number))
  ) LOOP
    v_school.next_receipt_seq := v_school.next_receipt_seq + 1;
    v_receipt_number := v_school.receipt_prefix || '-' || LPAD(v_school.next_receipt_seq::TEXT, 6, '0');
  END LOOP;

  -- Generate unique sequential payment reference with collision guard
  v_pay_prefix := REGEXP_REPLACE(COALESCE(NULLIF(trim(v_school.receipt_prefix), ''), 'ACH'), '-?RCP$', '', 'i');
  IF length(trim(v_pay_prefix)) = 0 THEN
    v_pay_prefix := 'ACH';
  END IF;
  v_payment_ref := UPPER(v_pay_prefix) || '-PAY-' || LPAD(v_school.next_payment_seq::TEXT, 6, '0');

  WHILE EXISTS (
    SELECT 1 FROM public.payments
    WHERE school_id = v_school_id AND UPPER(TRIM(payment_reference)) = UPPER(TRIM(v_payment_ref))
  ) LOOP
    v_school.next_payment_seq := v_school.next_payment_seq + 1;
    v_payment_ref := UPPER(v_pay_prefix) || '-PAY-' || LPAD(v_school.next_payment_seq::TEXT, 6, '0');
  END LOOP;

  UPDATE public.schools
  SET
    next_receipt_seq = v_school.next_receipt_seq + 1,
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
    payment_reference_snapshot, previous_balance_snapshot,
    school_name_snapshot, school_address_snapshot, school_phone_snapshot, school_email_snapshot,
    school_logo_snapshot, currency_snapshot, footer_note_snapshot,
    school_motto_snapshot, school_website_snapshot, receipt_title_snapshot, receipt_signatory_snapshot,
    student_name_snapshot, student_code_snapshot, class_name_snapshot,
    session_name_snapshot, term_name_snapshot,
    total_fee_snapshot, previous_payments_snapshot, amount_paid_snapshot, balance_after_snapshot,
    payment_date_snapshot, payment_method_snapshot, transaction_reference, notes, recorded_by_name
  ) VALUES (
    v_school_id, v_payment.id, v_student.id, v_receipt_number,
    v_payment_ref, v_balance_before,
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
