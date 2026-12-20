-- =============================================================================
-- AcademyHub — Migration 005: Academic Session, Term & Class Management
-- Run after 001_initial_schema.sql, 002_rls_and_functions.sql,
-- 003_rbac_and_auth.sql, and 004_school_management_and_storage.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Extend academic_sessions with archiving & description support
-- -----------------------------------------------------------------------------
ALTER TABLE public.academic_sessions
  ADD COLUMN IF NOT EXISTS description  TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_archived  BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS archived_at  TIMESTAMPTZ;

ALTER TABLE public.academic_sessions
  DROP CONSTRAINT IF EXISTS chk_no_active_archived_session;
ALTER TABLE public.academic_sessions
  ADD CONSTRAINT chk_no_active_archived_session
    CHECK (NOT (is_active AND is_archived));

CREATE INDEX IF NOT EXISTS idx_academic_sessions_archived
  ON public.academic_sessions (school_id, is_archived, start_date DESC);

-- -----------------------------------------------------------------------------
-- 2. Extend terms with term_type & sort_order for standard/custom terms
-- -----------------------------------------------------------------------------
ALTER TABLE public.terms
  ADD COLUMN IF NOT EXISTS term_type  TEXT NOT NULL DEFAULT 'Custom',
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.terms
  DROP CONSTRAINT IF EXISTS chk_terms_term_type;
ALTER TABLE public.terms
  ADD CONSTRAINT chk_terms_term_type
    CHECK (term_type IN ('First Term', 'Second Term', 'Third Term', 'Custom'));

-- Backfill standard term_type and sort_order for existing records
UPDATE public.terms
SET
  term_type = CASE
    WHEN LOWER(TRIM(name)) IN ('first term', '1st term') THEN 'First Term'
    WHEN LOWER(TRIM(name)) IN ('second term', '2nd term') THEN 'Second Term'
    WHEN LOWER(TRIM(name)) IN ('third term', '3rd term') THEN 'Third Term'
    ELSE 'Custom'
  END,
  sort_order = CASE
    WHEN LOWER(TRIM(name)) IN ('first term', '1st term') THEN 1
    WHEN LOWER(TRIM(name)) IN ('second term', '2nd term') THEN 2
    WHEN LOWER(TRIM(name)) IN ('third term', '3rd term') THEN 3
    ELSE 4
  END;

CREATE INDEX IF NOT EXISTS idx_terms_session_order
  ON public.terms (school_id, session_id, sort_order, start_date);

-- -----------------------------------------------------------------------------
-- 3. Extend classes with Nursery category, session_id scoping & archived_at
-- -----------------------------------------------------------------------------
-- Update category constraint safely (find & drop inline CHECK constraint if present)
DO $$
DECLARE
  v_constraint TEXT;
BEGIN
  FOR v_constraint IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'classes'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%category%'
  LOOP
    EXECUTE format('ALTER TABLE public.classes DROP CONSTRAINT %I', v_constraint);
  END LOOP;
END;
$$;

ALTER TABLE public.classes
  ADD CONSTRAINT chk_classes_category
    CHECK (category IN ('Nursery', 'Primary', 'Secondary', 'Training'));

ALTER TABLE public.classes
  ADD COLUMN IF NOT EXISTS session_id  UUID,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

-- Backfill existing classes to each school's active session (or latest session)
UPDATE public.classes c
SET session_id = COALESCE(
  (SELECT s.id FROM public.academic_sessions s
   WHERE s.school_id = c.school_id AND s.is_active = true
   LIMIT 1),
  (SELECT s.id FROM public.academic_sessions s
   WHERE s.school_id = c.school_id
   ORDER BY s.start_date DESC, s.created_at DESC
   LIMIT 1)
)
WHERE c.session_id IS NULL;

-- Backfill archived_at for classes already marked Inactive
UPDATE public.classes
SET archived_at = updated_at
WHERE status = 'Inactive' AND archived_at IS NULL;

-- Composite foreign key ensures a class can only reference a session from the same school
ALTER TABLE public.classes
  DROP CONSTRAINT IF EXISTS fk_classes_session_school;
ALTER TABLE public.classes
  ADD CONSTRAINT fk_classes_session_school
    FOREIGN KEY (session_id, school_id)
    REFERENCES public.academic_sessions(id, school_id)
    ON DELETE RESTRICT;

-- Replace school-wide unique name index with school + academic session unique index
DROP INDEX IF EXISTS public.uq_classes_school_name_ci;

CREATE UNIQUE INDEX IF NOT EXISTS uq_classes_school_session_name_ci
  ON public.classes (
    school_id,
    COALESCE(session_id, '00000000-0000-0000-0000-000000000000'::uuid),
    LOWER(TRIM(name))
  );

CREATE INDEX IF NOT EXISTS idx_classes_session_id
  ON public.classes (school_id, session_id);

-- -----------------------------------------------------------------------------
-- 4. Atomic RPC: Create academic session (optionally with 1st/2nd/3rd terms)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_academic_session_with_terms(
  p_name                  TEXT,
  p_start_date            DATE,
  p_end_date              DATE,
  p_description           TEXT DEFAULT '',
  p_set_active            BOOLEAN DEFAULT false,
  p_seed_standard_terms   BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id   UUID;
  v_school      public.schools;
  v_session     public.academic_sessions;
  v_term_1      public.terms;
  v_term_2      public.terms;
  v_term_3      public.terms;
  v_terms       JSONB := '[]'::jsonb;
  v_total_days  INTEGER;
  v_t1_end      DATE;
  v_t2_start    DATE;
  v_t2_end      DATE;
  v_t3_start    DATE;
BEGIN
  v_school_id := public.current_user_school_id();
  IF v_school_id IS NULL OR NOT public.is_school_admin() THEN
    RAISE EXCEPTION 'Only School Admins can create academic sessions.';
  END IF;

  SELECT * INTO v_school FROM public.schools WHERE id = v_school_id;
  IF v_school.status <> 'Active' THEN
    RAISE EXCEPTION 'This school account is currently suspended.';
  END IF;

  IF length(trim(COALESCE(p_name, ''))) = 0 THEN
    RAISE EXCEPTION 'Academic session name is required.';
  END IF;

  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date <= p_start_date THEN
    RAISE EXCEPTION 'End date must be after the start date.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.academic_sessions
    WHERE school_id = v_school_id AND LOWER(TRIM(name)) = LOWER(TRIM(p_name))
  ) THEN
    RAISE EXCEPTION 'An academic session named "%" already exists in your school.', trim(p_name);
  END IF;

  IF COALESCE(p_set_active, false) THEN
    UPDATE public.terms
      SET is_active = false
      WHERE school_id = v_school_id AND is_active = true;
    UPDATE public.academic_sessions
      SET is_active = false
      WHERE school_id = v_school_id AND is_active = true;
  END IF;

  INSERT INTO public.academic_sessions (
    school_id, name, description, start_date, end_date, is_active, is_archived
  ) VALUES (
    v_school_id,
    trim(p_name),
    trim(COALESCE(p_description, '')),
    p_start_date,
    p_end_date,
    COALESCE(p_set_active, false),
    false
  )
  RETURNING * INTO v_session;

  v_total_days := GREATEST(p_end_date - p_start_date, 3);

  IF COALESCE(p_seed_standard_terms, true) AND v_total_days >= 30 THEN
    v_t1_end   := p_start_date + (v_total_days / 3);
    v_t2_start := v_t1_end + 1;
    v_t2_end   := p_start_date + ((v_total_days * 2) / 3);
    v_t3_start := v_t2_end + 1;

    INSERT INTO public.terms (school_id, session_id, name, term_type, sort_order, start_date, end_date, is_active)
    VALUES (v_school_id, v_session.id, 'First Term', 'First Term', 1, p_start_date, v_t1_end, COALESCE(p_set_active, false))
    RETURNING * INTO v_term_1;

    INSERT INTO public.terms (school_id, session_id, name, term_type, sort_order, start_date, end_date, is_active)
    VALUES (v_school_id, v_session.id, 'Second Term', 'Second Term', 2, v_t2_start, v_t2_end, false)
    RETURNING * INTO v_term_2;

    INSERT INTO public.terms (school_id, session_id, name, term_type, sort_order, start_date, end_date, is_active)
    VALUES (v_school_id, v_session.id, 'Third Term', 'Third Term', 3, v_t3_start, p_end_date, false)
    RETURNING * INTO v_term_3;

    v_terms := jsonb_build_array(to_jsonb(v_term_1), to_jsonb(v_term_2), to_jsonb(v_term_3));
  ELSE
    INSERT INTO public.terms (school_id, session_id, name, term_type, sort_order, start_date, end_date, is_active)
    VALUES (v_school_id, v_session.id, 'First Term', 'First Term', 1, p_start_date, p_end_date, COALESCE(p_set_active, false))
    RETURNING * INTO v_term_1;

    v_terms := jsonb_build_array(to_jsonb(v_term_1));
  END IF;

  RETURN jsonb_build_object(
    'session', to_jsonb(v_session),
    'terms', v_terms
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_academic_session_with_terms(TEXT, DATE, DATE, TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_academic_session_with_terms(TEXT, DATE, DATE, TEXT, BOOLEAN, BOOLEAN) TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. Update set_active_term to guard against archived sessions & suspended schools
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_active_term(p_term_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id   UUID;
  v_school      public.schools;
  v_session_id  UUID;
  v_is_archived BOOLEAN;
BEGIN
  v_school_id := public.current_user_school_id();
  IF v_school_id IS NULL OR NOT public.is_school_admin() THEN
    RAISE EXCEPTION 'Only School Admins can change the active term.';
  END IF;

  SELECT * INTO v_school FROM public.schools WHERE id = v_school_id;
  IF v_school.status <> 'Active' THEN
    RAISE EXCEPTION 'This school account is currently suspended.';
  END IF;

  SELECT t.session_id, s.is_archived
  INTO v_session_id, v_is_archived
  FROM public.terms t
  JOIN public.academic_sessions s ON s.id = t.session_id AND s.school_id = t.school_id
  WHERE t.id = p_term_id AND t.school_id = v_school_id;

  IF v_session_id IS NULL THEN
    RAISE EXCEPTION 'Term not found in your school.';
  END IF;

  IF COALESCE(v_is_archived, false) THEN
    RAISE EXCEPTION 'Cannot activate a term in an archived session. Restore the session first.';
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
-- 6. Atomic RPC: Set active academic session (and activate its first term)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_active_session(p_session_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id UUID;
  v_school    public.schools;
  v_session   public.academic_sessions;
  v_term      public.terms;
BEGIN
  v_school_id := public.current_user_school_id();
  IF v_school_id IS NULL OR NOT public.is_school_admin() THEN
    RAISE EXCEPTION 'Only School Admins can change the active academic session.';
  END IF;

  SELECT * INTO v_school FROM public.schools WHERE id = v_school_id;
  IF v_school.status <> 'Active' THEN
    RAISE EXCEPTION 'This school account is currently suspended.';
  END IF;

  SELECT * INTO v_session
  FROM public.academic_sessions
  WHERE id = p_session_id AND school_id = v_school_id;

  IF v_session.id IS NULL THEN
    RAISE EXCEPTION 'Academic session not found in your school.';
  END IF;

  IF v_session.is_archived THEN
    RAISE EXCEPTION 'Restore this archived session before setting it as active.';
  END IF;

  SELECT * INTO v_term
  FROM public.terms
  WHERE session_id = p_session_id AND school_id = v_school_id
  ORDER BY sort_order ASC, start_date ASC, created_at ASC
  LIMIT 1;

  IF v_term.id IS NULL THEN
    RAISE EXCEPTION 'Add at least one term to this session before activating it.';
  END IF;

  UPDATE public.terms SET is_active = false WHERE school_id = v_school_id AND is_active = true;
  UPDATE public.academic_sessions SET is_active = false WHERE school_id = v_school_id AND is_active = true;

  UPDATE public.academic_sessions SET is_active = true
  WHERE id = p_session_id AND school_id = v_school_id
  RETURNING * INTO v_session;

  UPDATE public.terms SET is_active = true
  WHERE id = v_term.id AND school_id = v_school_id
  RETURNING * INTO v_term;

  RETURN jsonb_build_object(
    'session', to_jsonb(v_session),
    'term', to_jsonb(v_term)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_active_session(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_active_session(UUID) TO authenticated;

-- -----------------------------------------------------------------------------
-- 7. Atomic RPC: Archive or restore a previous academic session (preserves records)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.archive_academic_session(
  p_session_id UUID,
  p_archive    BOOLEAN
)
RETURNS public.academic_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id UUID;
  v_session   public.academic_sessions;
  v_updated   public.academic_sessions;
BEGIN
  v_school_id := public.current_user_school_id();
  IF v_school_id IS NULL OR NOT public.is_school_admin() THEN
    RAISE EXCEPTION 'Only School Admins can archive or restore academic sessions.';
  END IF;

  SELECT * INTO v_session
  FROM public.academic_sessions
  WHERE id = p_session_id AND school_id = v_school_id;

  IF v_session.id IS NULL THEN
    RAISE EXCEPTION 'Academic session not found in your school.';
  END IF;

  IF COALESCE(p_archive, false) AND v_session.is_active THEN
    RAISE EXCEPTION 'Cannot archive the currently active session. Activate another session first.';
  END IF;

  UPDATE public.academic_sessions
  SET
    is_archived = COALESCE(p_archive, false),
    archived_at = CASE WHEN COALESCE(p_archive, false) THEN now() ELSE NULL END
  WHERE id = p_session_id AND school_id = v_school_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.archive_academic_session(UUID, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.archive_academic_session(UUID, BOOLEAN) TO authenticated;
