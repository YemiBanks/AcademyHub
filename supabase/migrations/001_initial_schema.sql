-- =============================================================================
-- AcademyHub — Migration 001: Multi-Tenant PostgreSQL Schema
-- Run this file first in the Supabase SQL Editor (Project > SQL Editor).
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Reusable trigger function to keep updated_at current on every UPDATE
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 1. schools (tenant root table)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.schools (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_name         TEXT NOT NULL CHECK (length(trim(school_name)) > 0),
  institution_type    TEXT NOT NULL DEFAULT 'Private School'
                        CHECK (institution_type IN ('Private School', 'Tutorial Centre', 'Training Institute')),
  school_address      TEXT NOT NULL DEFAULT '',
  school_phone        TEXT NOT NULL DEFAULT '',
  school_email        TEXT NOT NULL DEFAULT '',
  logo_url            TEXT,
  currency            TEXT NOT NULL DEFAULT 'NGN'
                        CHECK (currency IN ('NGN', 'USD', 'GBP', 'GHS')),
  receipt_footer_note TEXT NOT NULL DEFAULT 'Thank you for your prompt payment. Please retain this receipt for your financial records.',
  receipt_prefix      TEXT NOT NULL DEFAULT 'ACH-RCP' CHECK (length(trim(receipt_prefix)) > 0),
  student_id_prefix   TEXT NOT NULL DEFAULT 'ACH-2026' CHECK (length(trim(student_id_prefix)) > 0),
  next_student_seq    INTEGER NOT NULL DEFAULT 1 CHECK (next_student_seq >= 1),
  next_receipt_seq    INTEGER NOT NULL DEFAULT 1 CHECK (next_receipt_seq >= 1),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_schools_updated_at
  BEFORE UPDATE ON public.schools
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 2. profiles (links Supabase auth.users to a school and role)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  school_id   UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  full_name   TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
  email       TEXT NOT NULL CHECK (length(trim(email)) > 0),
  role        TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'bursar', 'staff')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_school_id ON public.profiles(school_id);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 3. academic_sessions
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.academic_sessions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  start_date  DATE NOT NULL,
  end_date    DATE NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_session_dates CHECK (end_date > start_date),
  CONSTRAINT uq_sessions_id_school UNIQUE (id, school_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_sessions_school_name_ci
  ON public.academic_sessions (school_id, LOWER(name));
CREATE UNIQUE INDEX IF NOT EXISTS uq_sessions_one_active_per_school
  ON public.academic_sessions (school_id) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_academic_sessions_school_id
  ON public.academic_sessions (school_id);

CREATE TRIGGER trg_academic_sessions_updated_at
  BEFORE UPDATE ON public.academic_sessions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 4. terms
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.terms (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  session_id  UUID NOT NULL,
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  start_date  DATE NOT NULL,
  end_date    DATE NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_term_dates CHECK (end_date > start_date),
  CONSTRAINT fk_terms_session_school
    FOREIGN KEY (session_id, school_id)
    REFERENCES public.academic_sessions(id, school_id)
    ON DELETE CASCADE,
  CONSTRAINT uq_terms_id_school UNIQUE (id, school_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_terms_session_name_ci
  ON public.terms (school_id, session_id, LOWER(name));
CREATE UNIQUE INDEX IF NOT EXISTS uq_terms_one_active_per_school
  ON public.terms (school_id) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_terms_school_id ON public.terms(school_id);
CREATE INDEX IF NOT EXISTS idx_terms_session_id ON public.terms(session_id);

CREATE TRIGGER trg_terms_updated_at
  BEFORE UPDATE ON public.terms
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 5. classes
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.classes (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  class_code  TEXT NOT NULL CHECK (length(trim(class_code)) > 0),
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  category    TEXT NOT NULL DEFAULT 'Secondary'
                CHECK (category IN ('Primary', 'Secondary', 'Training')),
  description TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_classes_id_school UNIQUE (id, school_id),
  CONSTRAINT uq_classes_school_code UNIQUE (school_id, class_code)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_classes_school_name_ci
  ON public.classes (school_id, LOWER(name));
CREATE INDEX IF NOT EXISTS idx_classes_school_id ON public.classes(school_id);

CREATE TRIGGER trg_classes_updated_at
  BEFORE UPDATE ON public.classes
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 6. students
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.students (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id       UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  student_code    TEXT NOT NULL CHECK (length(trim(student_code)) > 0),
  first_name      TEXT NOT NULL CHECK (length(trim(first_name)) > 0),
  last_name       TEXT NOT NULL CHECK (length(trim(last_name)) > 0),
  class_id        UUID NOT NULL,
  session_id      UUID NOT NULL,
  guardian_name   TEXT NOT NULL DEFAULT '',
  phone           TEXT NOT NULL DEFAULT '',
  email           TEXT NOT NULL DEFAULT '',
  date_registered DATE NOT NULL DEFAULT CURRENT_DATE,
  status          TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_students_class_school
    FOREIGN KEY (class_id, school_id)
    REFERENCES public.classes(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_students_session_school
    FOREIGN KEY (session_id, school_id)
    REFERENCES public.academic_sessions(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT uq_students_id_school UNIQUE (id, school_id),
  CONSTRAINT uq_students_school_code UNIQUE (school_id, student_code)
);

CREATE INDEX IF NOT EXISTS idx_students_school_id ON public.students(school_id);
CREATE INDEX IF NOT EXISTS idx_students_class_id ON public.students(school_id, class_id);
CREATE INDEX IF NOT EXISTS idx_students_session_id ON public.students(school_id, session_id);
CREATE INDEX IF NOT EXISTS idx_students_status ON public.students(school_id, status);
CREATE INDEX IF NOT EXISTS idx_students_name_search
  ON public.students (school_id, LOWER(first_name), LOWER(last_name));

CREATE TRIGGER trg_students_updated_at
  BEFORE UPDATE ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 7. fee_structures
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fee_structures (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  class_id    UUID NOT NULL,
  session_id  UUID NOT NULL,
  term_id     UUID NOT NULL,
  amount      NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  description TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_fee_structures_class_school
    FOREIGN KEY (class_id, school_id)
    REFERENCES public.classes(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_fee_structures_session_school
    FOREIGN KEY (session_id, school_id)
    REFERENCES public.academic_sessions(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_fee_structures_term_school
    FOREIGN KEY (term_id, school_id)
    REFERENCES public.terms(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT uq_fee_structures_id_school UNIQUE (id, school_id),
  CONSTRAINT uq_fee_structures_unique_period
    UNIQUE (school_id, class_id, session_id, term_id)
);

CREATE INDEX IF NOT EXISTS idx_fee_structures_school_id ON public.fee_structures(school_id);
CREATE INDEX IF NOT EXISTS idx_fee_structures_period
  ON public.fee_structures (school_id, session_id, term_id);

CREATE TRIGGER trg_fee_structures_updated_at
  BEFORE UPDATE ON public.fee_structures
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 8. student_fee_assignments (preserves each student's exact fee obligation)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.student_fee_assignments (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id         UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  student_id        UUID NOT NULL,
  class_id          UUID NOT NULL,
  fee_structure_id  UUID,
  session_id        UUID NOT NULL,
  term_id           UUID NOT NULL,
  amount_due        NUMERIC(12, 2) NOT NULL CHECK (amount_due > 0),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_sfa_student_school
    FOREIGN KEY (student_id, school_id)
    REFERENCES public.students(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_sfa_class_school
    FOREIGN KEY (class_id, school_id)
    REFERENCES public.classes(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_sfa_fee_structure_school
    FOREIGN KEY (fee_structure_id, school_id)
    REFERENCES public.fee_structures(id, school_id)
    ON DELETE SET NULL,
  CONSTRAINT fk_sfa_session_school
    FOREIGN KEY (session_id, school_id)
    REFERENCES public.academic_sessions(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_sfa_term_school
    FOREIGN KEY (term_id, school_id)
    REFERENCES public.terms(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT uq_sfa_id_school UNIQUE (id, school_id),
  CONSTRAINT uq_sfa_student_period
    UNIQUE (school_id, student_id, session_id, term_id)
);

CREATE INDEX IF NOT EXISTS idx_sfa_school_id ON public.student_fee_assignments(school_id);
CREATE INDEX IF NOT EXISTS idx_sfa_student_id ON public.student_fee_assignments(school_id, student_id);
CREATE INDEX IF NOT EXISTS idx_sfa_period ON public.student_fee_assignments(school_id, session_id, term_id);

CREATE TRIGGER trg_student_fee_assignments_updated_at
  BEFORE UPDATE ON public.student_fee_assignments
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 9. payments (immutable financial transactions)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payments (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id                   UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  student_fee_assignment_id   UUID NOT NULL,
  student_id                  UUID NOT NULL,
  class_id                    UUID NOT NULL,
  session_id                  UUID NOT NULL,
  term_id                     UUID NOT NULL,
  receipt_number              TEXT NOT NULL CHECK (length(trim(receipt_number)) > 0),
  total_fee_at_payment        NUMERIC(12, 2) NOT NULL CHECK (total_fee_at_payment >= 0),
  previous_payments_at_payment NUMERIC(12, 2) NOT NULL CHECK (previous_payments_at_payment >= 0),
  amount_paid                 NUMERIC(12, 2) NOT NULL CHECK (amount_paid > 0),
  balance_after_payment       NUMERIC(12, 2) NOT NULL CHECK (balance_after_payment >= 0),
  payment_date                DATE NOT NULL,
  payment_method              TEXT NOT NULL
                                CHECK (payment_method IN ('Bank Transfer', 'Cash', 'POS', 'Cheque', 'Other')),
  transaction_reference       TEXT NOT NULL DEFAULT '',
  notes                       TEXT NOT NULL DEFAULT '',
  recorded_by                 UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  recorded_by_name            TEXT NOT NULL DEFAULT '',
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_payments_assignment_school
    FOREIGN KEY (student_fee_assignment_id, school_id)
    REFERENCES public.student_fee_assignments(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_payments_student_school
    FOREIGN KEY (student_id, school_id)
    REFERENCES public.students(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_payments_class_school
    FOREIGN KEY (class_id, school_id)
    REFERENCES public.classes(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_payments_session_school
    FOREIGN KEY (session_id, school_id)
    REFERENCES public.academic_sessions(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_payments_term_school
    FOREIGN KEY (term_id, school_id)
    REFERENCES public.terms(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT uq_payments_id_school UNIQUE (id, school_id),
  CONSTRAINT uq_payments_school_receipt_number UNIQUE (school_id, receipt_number)
);

CREATE INDEX IF NOT EXISTS idx_payments_school_id ON public.payments(school_id);
CREATE INDEX IF NOT EXISTS idx_payments_student_id ON public.payments(school_id, student_id);
CREATE INDEX IF NOT EXISTS idx_payments_assignment_id ON public.payments(student_fee_assignment_id);
CREATE INDEX IF NOT EXISTS idx_payments_period ON public.payments(school_id, session_id, term_id);
CREATE INDEX IF NOT EXISTS idx_payments_date ON public.payments(school_id, payment_date DESC);

CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 10. receipts (immutable snapshot for printing & audit trail)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.receipts (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id                   UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  payment_id                  UUID NOT NULL,
  student_id                  UUID NOT NULL,
  receipt_number              TEXT NOT NULL CHECK (length(trim(receipt_number)) > 0),
  school_name_snapshot        TEXT NOT NULL,
  school_address_snapshot     TEXT NOT NULL DEFAULT '',
  school_phone_snapshot       TEXT NOT NULL DEFAULT '',
  school_email_snapshot       TEXT NOT NULL DEFAULT '',
  school_logo_snapshot        TEXT,
  currency_snapshot           TEXT NOT NULL DEFAULT 'NGN',
  footer_note_snapshot        TEXT NOT NULL DEFAULT '',
  student_name_snapshot       TEXT NOT NULL,
  student_code_snapshot       TEXT NOT NULL,
  class_name_snapshot         TEXT NOT NULL,
  session_name_snapshot       TEXT NOT NULL,
  term_name_snapshot          TEXT NOT NULL,
  total_fee_snapshot          NUMERIC(12, 2) NOT NULL CHECK (total_fee_snapshot >= 0),
  previous_payments_snapshot  NUMERIC(12, 2) NOT NULL CHECK (previous_payments_snapshot >= 0),
  amount_paid_snapshot        NUMERIC(12, 2) NOT NULL CHECK (amount_paid_snapshot > 0),
  balance_after_snapshot      NUMERIC(12, 2) NOT NULL CHECK (balance_after_snapshot >= 0),
  payment_date_snapshot       DATE NOT NULL,
  payment_method_snapshot     TEXT NOT NULL,
  transaction_reference       TEXT NOT NULL DEFAULT '',
  notes                       TEXT NOT NULL DEFAULT '',
  recorded_by_name            TEXT NOT NULL DEFAULT '',
  issued_at                   TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_receipts_payment_school
    FOREIGN KEY (payment_id, school_id)
    REFERENCES public.payments(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_receipts_student_school
    FOREIGN KEY (student_id, school_id)
    REFERENCES public.students(id, school_id)
    ON DELETE RESTRICT,
  CONSTRAINT uq_receipts_payment UNIQUE (payment_id),
  CONSTRAINT uq_receipts_school_number UNIQUE (school_id, receipt_number)
);

CREATE INDEX IF NOT EXISTS idx_receipts_school_id ON public.receipts(school_id);
CREATE INDEX IF NOT EXISTS idx_receipts_student_id ON public.receipts(school_id, student_id);
CREATE INDEX IF NOT EXISTS idx_receipts_issued_at ON public.receipts(school_id, issued_at DESC);

CREATE TRIGGER trg_receipts_updated_at
  BEFORE UPDATE ON public.receipts
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
