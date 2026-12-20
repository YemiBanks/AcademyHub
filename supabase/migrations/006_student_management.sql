-- =============================================================================
-- AcademyHub — Migration 006: Complete Student Management Module
-- Run after 001–005 in the Supabase SQL Editor.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Extend students table with full personal & archive metadata
-- -----------------------------------------------------------------------------
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS middle_name   TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS gender        TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS archived_at   TIMESTAMPTZ;

ALTER TABLE public.students
  DROP CONSTRAINT IF EXISTS chk_students_gender;
ALTER TABLE public.students
  ADD CONSTRAINT chk_students_gender
    CHECK (gender IN ('', 'Male', 'Female', 'Other'));

ALTER TABLE public.students
  DROP CONSTRAINT IF EXISTS chk_students_dob_not_future;
ALTER TABLE public.students
  ADD CONSTRAINT chk_students_dob_not_future
    CHECK (date_of_birth IS NULL OR date_of_birth <= CURRENT_DATE);

-- Backfill archived_at for students already marked Inactive
UPDATE public.students
SET archived_at = updated_at
WHERE status = 'Inactive' AND archived_at IS NULL;

-- Case-insensitive unique admission number per school
CREATE UNIQUE INDEX IF NOT EXISTS uq_students_school_code_ci
  ON public.students (school_id, LOWER(TRIM(student_code)));

CREATE INDEX IF NOT EXISTS idx_students_middle_name_search
  ON public.students (school_id, LOWER(middle_name));

CREATE INDEX IF NOT EXISTS idx_students_admission_date
  ON public.students (school_id, date_registered DESC);

-- -----------------------------------------------------------------------------
-- 2. Harden DELETE policy: NEVER permanently delete students with financial data
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS students_delete_rbac ON public.students;

CREATE POLICY students_delete_rbac ON public.students
  FOR DELETE TO authenticated
  USING (
    school_id = public.current_user_school_id()
    AND public.is_school_admin()
    AND NOT EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.student_id = students.id AND p.school_id = students.school_id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.receipts r
      WHERE r.student_id = students.id AND r.school_id = students.school_id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.student_fee_assignments sfa
      WHERE sfa.student_id = students.id AND sfa.school_id = students.school_id
    )
  );

-- -----------------------------------------------------------------------------
-- 3. Replace register_student RPC with extended fields & collision-safe ID gen
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.register_student(
  TEXT, TEXT, UUID, UUID, TEXT, TEXT, TEXT, TEXT
);

CREATE OR REPLACE FUNCTION public.register_student(
  p_first_name      TEXT,
  p_last_name       TEXT,
  p_class_id        UUID,
  p_session_id      UUID,
  p_guardian_name   TEXT DEFAULT '',
  p_phone           TEXT DEFAULT '',
  p_email           TEXT DEFAULT '',
  p_status          TEXT DEFAULT 'Active',
  p_middle_name     TEXT DEFAULT '',
  p_gender          TEXT DEFAULT '',
  p_date_of_birth   DATE DEFAULT NULL,
  p_date_registered DATE DEFAULT CURRENT_DATE
)
RETURNS public.students
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id    UUID;
  v_school       public.schools;
  v_seq          INTEGER;
  v_student_code TEXT;
  v_student      public.students;
  v_fee          public.fee_structures;
  v_gender       TEXT;
  v_status       TEXT;
  v_adm_date     DATE;
BEGIN
  v_school_id := public.current_user_school_id();
  IF v_school_id IS NULL OR NOT public.is_school_admin() THEN
    RAISE EXCEPTION 'Only School Admins can register students.';
  END IF;

  -- Lock school row to guarantee unique sequential admission numbers
  SELECT * INTO v_school FROM public.schools WHERE id = v_school_id FOR UPDATE;
  IF v_school.status <> 'Active' THEN
    RAISE EXCEPTION 'This school account is currently suspended.';
  END IF;

  IF length(trim(COALESCE(p_first_name, ''))) = 0 THEN
    RAISE EXCEPTION 'Student first name is required.';
  END IF;

  IF length(trim(COALESCE(p_last_name, ''))) = 0 THEN
    RAISE EXCEPTION 'Student last name is required.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.classes c WHERE c.id = p_class_id AND c.school_id = v_school_id
  ) THEN
    RAISE EXCEPTION 'Selected class was not found in your school.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.academic_sessions s WHERE s.id = p_session_id AND s.school_id = v_school_id
  ) THEN
    RAISE EXCEPTION 'Selected academic session was not found in your school.';
  END IF;

  v_gender := COALESCE(trim(p_gender), '');
  IF v_gender NOT IN ('', 'Male', 'Female', 'Other') THEN
    RAISE EXCEPTION 'Invalid gender value.';
  END IF;

  v_status := COALESCE(NULLIF(trim(p_status), ''), 'Active');
  IF v_status NOT IN ('Active', 'Inactive') THEN
    RAISE EXCEPTION 'Invalid student status.';
  END IF;

  IF p_date_of_birth IS NOT NULL AND p_date_of_birth > CURRENT_DATE THEN
    RAISE EXCEPTION 'Date of birth cannot be in the future.';
  END IF;

  v_adm_date := COALESCE(p_date_registered, CURRENT_DATE);
  IF v_adm_date > CURRENT_DATE THEN
    RAISE EXCEPTION 'Admission date cannot be in the future.';
  END IF;

  -- Generate a guaranteed unique admission number within the school
  v_seq := GREATEST(v_school.next_student_seq, 1);
  LOOP
    v_student_code := UPPER(TRIM(v_school.student_id_prefix)) || '-' || LPAD(v_seq::TEXT, 4, '0');
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.students
      WHERE school_id = v_school_id
        AND LOWER(TRIM(student_code)) = LOWER(v_student_code)
    );
    v_seq := v_seq + 1;
  END LOOP;

  UPDATE public.schools
  SET next_student_seq = v_seq + 1
  WHERE id = v_school_id;

  INSERT INTO public.students (
    school_id,
    student_code,
    first_name,
    middle_name,
    last_name,
    gender,
    date_of_birth,
    class_id,
    session_id,
    guardian_name,
    phone,
    email,
    date_registered,
    status,
    archived_at
  ) VALUES (
    v_school_id,
    v_student_code,
    trim(p_first_name),
    COALESCE(trim(p_middle_name), ''),
    trim(p_last_name),
    v_gender,
    p_date_of_birth,
    p_class_id,
    p_session_id,
    COALESCE(trim(p_guardian_name), ''),
    COALESCE(trim(p_phone), ''),
    COALESCE(trim(p_email), ''),
    v_adm_date,
    v_status,
    CASE WHEN v_status = 'Inactive' THEN now() ELSE NULL END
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

REVOKE ALL ON FUNCTION public.register_student(
  TEXT, TEXT, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, DATE, DATE
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_student(
  TEXT, TEXT, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, DATE, DATE
) TO authenticated;

-- -----------------------------------------------------------------------------
-- 4. Atomic RPC: Archive or restore a student record (preserves history)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.archive_student(
  p_student_id UUID,
  p_archive    BOOLEAN
)
RETURNS public.students
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id UUID;
  v_updated   public.students;
BEGIN
  v_school_id := public.current_user_school_id();
  IF v_school_id IS NULL OR NOT public.is_school_admin() THEN
    RAISE EXCEPTION 'Only School Admins can archive or restore students.';
  END IF;

  UPDATE public.students
  SET
    status = CASE WHEN COALESCE(p_archive, true) THEN 'Inactive' ELSE 'Active' END,
    archived_at = CASE WHEN COALESCE(p_archive, true) THEN now() ELSE NULL END
  WHERE id = p_student_id AND school_id = v_school_id
  RETURNING * INTO v_updated;

  IF v_updated.id IS NULL THEN
    RAISE EXCEPTION 'Student record not found in your school.';
  END IF;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.archive_student(UUID, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.archive_student(UUID, BOOLEAN) TO authenticated;
