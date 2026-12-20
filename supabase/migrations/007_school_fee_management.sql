-- =============================================================================
-- AcademyHub — Migration 007: Comprehensive School Fee Management Module
-- Run after 001–006 in the Supabase SQL Editor.
-- Adds:
--   1. fee_structure_items (multiple itemized fee components per structure)
--   2. Snapshot & breakdown columns on student_fee_assignments (exact NUMERIC)
--   3. Immutable fee_adjustments audit log table
--   4. Atomic SECURITY DEFINER RPCs:
--      - save_fee_structure_with_items(...)
--      - assign_fee_structure_to_students(...)
--      - record_fee_adjustment(...)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Create fee_structure_items table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fee_structure_items (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id         UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  fee_structure_id  UUID NOT NULL,
  fee_name          TEXT NOT NULL CHECK (length(trim(fee_name)) > 0),
  amount            NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  description       TEXT NOT NULL DEFAULT '',
  sort_order        INTEGER NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_fee_items_structure_school
    FOREIGN KEY (fee_structure_id, school_id)
    REFERENCES public.fee_structures(id, school_id)
    ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_fee_items_structure_name_ci
  ON public.fee_structure_items (fee_structure_id, LOWER(TRIM(fee_name)));

CREATE INDEX IF NOT EXISTS idx_fee_items_school_id
  ON public.fee_structure_items (school_id);

CREATE INDEX IF NOT EXISTS idx_fee_items_structure_id
  ON public.fee_structure_items (fee_structure_id, sort_order);

DROP TRIGGER IF EXISTS trg_fee_structure_items_updated_at ON public.fee_structure_items;
CREATE TRIGGER trg_fee_structure_items_updated_at
  BEFORE UPDATE ON public.fee_structure_items
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.fee_structure_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS fee_items_select_rbac ON public.fee_structure_items;
CREATE POLICY fee_items_select_rbac ON public.fee_structure_items
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_bursar_or_admin());

DROP POLICY IF EXISTS fee_items_insert_rbac ON public.fee_structure_items;
CREATE POLICY fee_items_insert_rbac ON public.fee_structure_items
  FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

DROP POLICY IF EXISTS fee_items_update_rbac ON public.fee_structure_items;
CREATE POLICY fee_items_update_rbac ON public.fee_structure_items
  FOR UPDATE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin())
  WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

DROP POLICY IF EXISTS fee_items_delete_rbac ON public.fee_structure_items;
CREATE POLICY fee_items_delete_rbac ON public.fee_structure_items
  FOR DELETE TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_school_admin());

-- Backfill existing single-amount fee_structures with an itemized row
INSERT INTO public.fee_structure_items (
  school_id,
  fee_structure_id,
  fee_name,
  amount,
  description,
  sort_order
)
SELECT
  fs.school_id,
  fs.id,
  'Standard School Fee',
  fs.amount,
  COALESCE(fs.description, ''),
  0
FROM public.fee_structures fs
WHERE NOT EXISTS (
  SELECT 1
  FROM public.fee_structure_items fi
  WHERE fi.fee_structure_id = fs.id
);

-- -----------------------------------------------------------------------------
-- 2. Extend student_fee_assignments with itemized snapshot & breakdown fields
-- -----------------------------------------------------------------------------
ALTER TABLE public.student_fee_assignments
  DROP CONSTRAINT IF EXISTS student_fee_assignments_amount_due_check;

ALTER TABLE public.student_fee_assignments
  ADD CONSTRAINT student_fee_assignments_amount_due_check
    CHECK (amount_due >= 0);

ALTER TABLE public.student_fee_assignments
  ADD COLUMN IF NOT EXISTS base_fee_amount     NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_amount     NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS scholarship_amount  NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS additional_charges  NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS adjustment_delta    NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fee_items_snapshot  JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS assigned_by         UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_at         TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE public.student_fee_assignments
  DROP CONSTRAINT IF EXISTS chk_sfa_base_fee_non_neg;
ALTER TABLE public.student_fee_assignments
  ADD CONSTRAINT chk_sfa_base_fee_non_neg CHECK (base_fee_amount >= 0);

ALTER TABLE public.student_fee_assignments
  DROP CONSTRAINT IF EXISTS chk_sfa_discount_non_neg;
ALTER TABLE public.student_fee_assignments
  ADD CONSTRAINT chk_sfa_discount_non_neg CHECK (discount_amount >= 0);

ALTER TABLE public.student_fee_assignments
  DROP CONSTRAINT IF EXISTS chk_sfa_scholarship_non_neg;
ALTER TABLE public.student_fee_assignments
  ADD CONSTRAINT chk_sfa_scholarship_non_neg CHECK (scholarship_amount >= 0);

ALTER TABLE public.student_fee_assignments
  DROP CONSTRAINT IF EXISTS chk_sfa_additional_non_neg;
ALTER TABLE public.student_fee_assignments
  ADD CONSTRAINT chk_sfa_additional_non_neg CHECK (additional_charges >= 0);

-- Backfill historical assignments without altering amount_due
UPDATE public.student_fee_assignments sfa
SET
  base_fee_amount = sfa.amount_due,
  assigned_at = COALESCE(sfa.created_at, now())
WHERE sfa.base_fee_amount = 0
  AND sfa.amount_due > 0
  AND sfa.discount_amount = 0
  AND sfa.scholarship_amount = 0
  AND sfa.additional_charges = 0
  AND sfa.adjustment_delta = 0;

UPDATE public.student_fee_assignments sfa
SET fee_items_snapshot = COALESCE(
  (
    SELECT jsonb_agg(
      jsonb_build_object(
        'fee_name', fi.fee_name,
        'amount', fi.amount,
        'description', fi.description
      )
      ORDER BY fi.sort_order ASC, fi.created_at ASC
    )
    FROM public.fee_structure_items fi
    WHERE fi.fee_structure_id = sfa.fee_structure_id
      AND fi.school_id = sfa.school_id
  ),
  '[]'::jsonb
)
WHERE sfa.fee_structure_id IS NOT NULL
  AND sfa.fee_items_snapshot = '[]'::jsonb;

-- Ensure any assignment inserted by existing RPCs (register_student, record_student_payment)
-- automatically snapshots base_fee_amount and fee_items_snapshot.
CREATE OR REPLACE FUNCTION public.handle_sfa_snapshot_defaults()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.base_fee_amount = 0
     AND NEW.amount_due > 0
     AND NEW.discount_amount = 0
     AND NEW.scholarship_amount = 0
     AND NEW.additional_charges = 0
     AND NEW.adjustment_delta = 0 THEN
    NEW.base_fee_amount := NEW.amount_due;
  END IF;

  IF NEW.fee_items_snapshot = '[]'::jsonb AND NEW.fee_structure_id IS NOT NULL THEN
    NEW.fee_items_snapshot := COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'fee_name', fi.fee_name,
            'amount', fi.amount,
            'description', fi.description
          )
          ORDER BY fi.sort_order ASC, fi.created_at ASC
        )
        FROM public.fee_structure_items fi
        WHERE fi.fee_structure_id = NEW.fee_structure_id
          AND fi.school_id = NEW.school_id
      ),
      '[]'::jsonb
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sfa_snapshot_defaults ON public.student_fee_assignments;
CREATE TRIGGER trg_sfa_snapshot_defaults
  BEFORE INSERT ON public.student_fee_assignments
  FOR EACH ROW EXECUTE FUNCTION public.handle_sfa_snapshot_defaults();

-- Restrict direct client writes on student_fee_assignments so mutations always go
-- through audited SECURITY DEFINER RPCs.
DROP POLICY IF EXISTS sfa_insert_rbac ON public.student_fee_assignments;
DROP POLICY IF EXISTS sfa_update_rbac ON public.student_fee_assignments;
DROP POLICY IF EXISTS sfa_delete_rbac ON public.student_fee_assignments;

-- -----------------------------------------------------------------------------
-- 3. Create immutable fee_adjustments audit log table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fee_adjustments (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id                  UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  student_fee_assignment_id  UUID NOT NULL,
  student_id                 UUID NOT NULL,
  adjustment_type            TEXT NOT NULL
                               CHECK (adjustment_type IN ('Discount', 'Scholarship', 'Additional Charge', 'Waiver', 'Manual Adjustment')),
  amount                     NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  delta_amount               NUMERIC(12, 2) NOT NULL CHECK (delta_amount <> 0),
  reason                     TEXT NOT NULL CHECK (length(trim(reason)) >= 3),
  adjusted_by                UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  adjusted_by_name           TEXT NOT NULL DEFAULT '',
  previous_amount_due        NUMERIC(12, 2) NOT NULL CHECK (previous_amount_due >= 0),
  new_amount_due             NUMERIC(12, 2) NOT NULL CHECK (new_amount_due >= 0),
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_fee_adj_assignment_school
    FOREIGN KEY (student_fee_assignment_id, school_id)
    REFERENCES public.student_fee_assignments(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_fee_adj_student_school
    FOREIGN KEY (student_id, school_id)
    REFERENCES public.students(id, school_id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_fee_adjustments_school_created
  ON public.fee_adjustments (school_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_fee_adjustments_assignment
  ON public.fee_adjustments (student_fee_assignment_id);

CREATE INDEX IF NOT EXISTS idx_fee_adjustments_student
  ON public.fee_adjustments (school_id, student_id);

ALTER TABLE public.fee_adjustments ENABLE ROW LEVEL SECURITY;

-- Read-only for School Admin & Bursar; Staff blocked; NO direct INSERT/UPDATE/DELETE
DROP POLICY IF EXISTS fee_adjustments_select_rbac ON public.fee_adjustments;
CREATE POLICY fee_adjustments_select_rbac ON public.fee_adjustments
  FOR SELECT TO authenticated
  USING (school_id = public.current_user_school_id() AND public.is_bursar_or_admin());

-- -----------------------------------------------------------------------------
-- 4. Atomic RPC: Save fee structure with multiple itemized components
--    Editing NEVER modifies existing student_fee_assignments, payments, or receipts.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_fee_structure_with_items(
  p_fee_structure_id  UUID,
  p_class_id          UUID,
  p_session_id        UUID,
  p_term_id           UUID,
  p_description       TEXT DEFAULT '',
  p_items             JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id      UUID;
  v_school_status  TEXT;
  v_structure      public.fee_structures;
  v_item           JSONB;
  v_item_name      TEXT;
  v_item_desc      TEXT;
  v_item_amount    NUMERIC(12, 2);
  v_total_amount   NUMERIC(12, 2) := 0;
  v_idx            INTEGER := 0;
  v_seen_names     TEXT[] := ARRAY[]::TEXT[];
  v_norm_name      TEXT;
  v_saved_items    JSONB;
  v_term_session   UUID;
BEGIN
  v_school_id := public.current_user_school_id();
  IF v_school_id IS NULL OR NOT public.is_school_admin() THEN
    RAISE EXCEPTION 'Only School Admins can manage fee structures.';
  END IF;

  SELECT status INTO v_school_status FROM public.schools WHERE id = v_school_id;
  IF v_school_status = 'Suspended' THEN
    RAISE EXCEPTION 'This school account is currently suspended. Changes are disabled.';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Add at least one fee item to this fee structure.';
  END IF;

  -- Validate every item and compute exact NUMERIC total server-side
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_name := trim(COALESCE(v_item->>'fee_name', ''));
    IF length(v_item_name) = 0 THEN
      RAISE EXCEPTION 'Every fee item must have a name.';
    END IF;

    v_norm_name := LOWER(v_item_name);
    IF v_norm_name = ANY(v_seen_names) THEN
      RAISE EXCEPTION 'Duplicate fee item name: "%". Each item name must be unique.', v_item_name;
    END IF;
    v_seen_names := array_append(v_seen_names, v_norm_name);

    BEGIN
      v_item_amount := ROUND((v_item->>'amount')::numeric, 2);
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Invalid monetary amount for fee item "%".', v_item_name;
    END;

    IF v_item_amount IS NULL OR v_item_amount <= 0 THEN
      RAISE EXCEPTION 'Amount for fee item "%" must be greater than zero.', v_item_name;
    END IF;

    v_total_amount := v_total_amount + v_item_amount;
  END LOOP;

  IF v_total_amount <= 0 THEN
    RAISE EXCEPTION 'Total fee amount must be greater than zero.';
  END IF;

  IF p_fee_structure_id IS NULL THEN
    -- Validate tenant ownership of class, session, and term
    IF NOT EXISTS (SELECT 1 FROM public.classes WHERE id = p_class_id AND school_id = v_school_id) THEN
      RAISE EXCEPTION 'Selected class does not belong to your school.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.academic_sessions WHERE id = p_session_id AND school_id = v_school_id) THEN
      RAISE EXCEPTION 'Selected academic session does not belong to your school.';
    END IF;
    SELECT session_id INTO v_term_session
    FROM public.terms
    WHERE id = p_term_id AND school_id = v_school_id;
    IF v_term_session IS NULL THEN
      RAISE EXCEPTION 'Selected term does not belong to your school.';
    END IF;
    IF v_term_session <> p_session_id THEN
      RAISE EXCEPTION 'Selected term does not belong to the chosen academic session.';
    END IF;

    INSERT INTO public.fee_structures (
      school_id,
      class_id,
      session_id,
      term_id,
      amount,
      description
    ) VALUES (
      v_school_id,
      p_class_id,
      p_session_id,
      p_term_id,
      v_total_amount,
      trim(COALESCE(p_description, ''))
    )
    RETURNING * INTO v_structure;
  ELSE
    SELECT * INTO v_structure
    FROM public.fee_structures
    WHERE id = p_fee_structure_id AND school_id = v_school_id
    FOR UPDATE;

    IF v_structure.id IS NULL THEN
      RAISE EXCEPTION 'Fee structure not found in your school.';
    END IF;

    UPDATE public.fee_structures
    SET
      amount = v_total_amount,
      description = trim(COALESCE(p_description, '')),
      updated_at = now()
    WHERE id = v_structure.id AND school_id = v_school_id
    RETURNING * INTO v_structure;

    DELETE FROM public.fee_structure_items
    WHERE fee_structure_id = v_structure.id AND school_id = v_school_id;
  END IF;

  -- Insert normalized itemized rows
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_name := trim(COALESCE(v_item->>'fee_name', ''));
    v_item_desc := trim(COALESCE(v_item->>'description', ''));
    v_item_amount := ROUND((v_item->>'amount')::numeric, 2);

    INSERT INTO public.fee_structure_items (
      school_id,
      fee_structure_id,
      fee_name,
      amount,
      description,
      sort_order
    ) VALUES (
      v_school_id,
      v_structure.id,
      v_item_name,
      v_item_amount,
      v_item_desc,
      v_idx
    );

    v_idx := v_idx + 1;
  END LOOP;

  SELECT COALESCE(
    jsonb_agg(to_jsonb(fi) ORDER BY fi.sort_order ASC, fi.created_at ASC),
    '[]'::jsonb
  )
  INTO v_saved_items
  FROM public.fee_structure_items fi
  WHERE fi.fee_structure_id = v_structure.id AND fi.school_id = v_school_id;

  RETURN jsonb_build_object(
    'fee_structure', to_jsonb(v_structure),
    'items', v_saved_items
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_fee_structure_with_items(UUID, UUID, UUID, UUID, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_fee_structure_with_items(UUID, UUID, UUID, UUID, TEXT, JSONB) TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. Atomic RPC: Assign a fee structure to one or more students
--    Prevents duplicate fee assignments per (school, student, session, term).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assign_fee_structure_to_students(
  p_fee_structure_id  UUID,
  p_student_ids       UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id      UUID;
  v_school_status  TEXT;
  v_structure      public.fee_structures;
  v_items_snapshot JSONB;
  v_student_id     UUID;
  v_inserted_row   public.student_fee_assignments;
  v_assigned_count INTEGER := 0;
  v_skipped_count  INTEGER := 0;
  v_assigned_json  JSONB := '[]'::jsonb;
  v_student_exists BOOLEAN;
BEGIN
  v_school_id := public.current_user_school_id();
  IF v_school_id IS NULL OR NOT public.is_school_admin() THEN
    RAISE EXCEPTION 'Only School Admins can assign fee structures to students.';
  END IF;

  SELECT status INTO v_school_status FROM public.schools WHERE id = v_school_id;
  IF v_school_status = 'Suspended' THEN
    RAISE EXCEPTION 'This school account is currently suspended. Changes are disabled.';
  END IF;

  IF p_student_ids IS NULL OR array_length(p_student_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'Select at least one student to assign this fee structure.';
  END IF;

  SELECT * INTO v_structure
  FROM public.fee_structures
  WHERE id = p_fee_structure_id AND school_id = v_school_id
  FOR SHARE;

  IF v_structure.id IS NULL THEN
    RAISE EXCEPTION 'Fee structure not found in your school.';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'fee_name', fi.fee_name,
        'amount', fi.amount,
        'description', fi.description
      )
      ORDER BY fi.sort_order ASC, fi.created_at ASC
    ),
    jsonb_build_array(
      jsonb_build_object(
        'fee_name', 'Standard School Fee',
        'amount', v_structure.amount,
        'description', v_structure.description
      )
    )
  )
  INTO v_items_snapshot
  FROM public.fee_structure_items fi
  WHERE fi.fee_structure_id = v_structure.id AND fi.school_id = v_school_id;

  FOR v_student_id IN
    SELECT DISTINCT s_id FROM unnest(p_student_ids) AS s_id WHERE s_id IS NOT NULL
  LOOP
    SELECT EXISTS (
      SELECT 1 FROM public.students
      WHERE id = v_student_id AND school_id = v_school_id
    ) INTO v_student_exists;

    IF NOT v_student_exists THEN
      RAISE EXCEPTION 'One or more selected students do not belong to your school.';
    END IF;

    v_inserted_row := NULL;

    INSERT INTO public.student_fee_assignments (
      school_id,
      student_id,
      class_id,
      fee_structure_id,
      session_id,
      term_id,
      base_fee_amount,
      discount_amount,
      scholarship_amount,
      additional_charges,
      adjustment_delta,
      amount_due,
      fee_items_snapshot,
      assigned_by,
      assigned_at
    ) VALUES (
      v_school_id,
      v_student_id,
      v_structure.class_id,
      v_structure.id,
      v_structure.session_id,
      v_structure.term_id,
      v_structure.amount,
      0,
      0,
      0,
      0,
      v_structure.amount,
      v_items_snapshot,
      auth.uid(),
      now()
    )
    ON CONFLICT (school_id, student_id, session_id, term_id) DO NOTHING
    RETURNING * INTO v_inserted_row;

    IF v_inserted_row.id IS NOT NULL THEN
      v_assigned_count := v_assigned_count + 1;
      v_assigned_json := v_assigned_json || jsonb_build_array(to_jsonb(v_inserted_row));
    ELSE
      v_skipped_count := v_skipped_count + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'assigned_count', v_assigned_count,
    'skipped_count', v_skipped_count,
    'assignments', v_assigned_json
  );
END;
$$;

REVOKE ALL ON FUNCTION public.assign_fee_structure_to_students(UUID, UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.assign_fee_structure_to_students(UUID, UUID[]) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. Atomic RPC: Record an authorized fee adjustment with reason & audit trail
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

  -- Determine signed financial effect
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

  SELECT COALESCE(SUM(amount_paid), 0)
  INTO v_total_paid
  FROM public.payments
  WHERE student_fee_assignment_id = v_assignment.id
    AND school_id = v_school_id;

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

REVOKE ALL ON FUNCTION public.record_fee_adjustment(UUID, TEXT, NUMERIC, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_fee_adjustment(UUID, TEXT, NUMERIC, TEXT, TEXT) TO authenticated;
