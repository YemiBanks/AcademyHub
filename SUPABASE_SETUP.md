# Connecting AcademyHub to Supabase

AcademyHub is configured to use **Supabase** (PostgreSQL + Supabase Auth) with strict **multi-school Row Level Security (RLS)** so every school's students, fees, payments, and receipts remain completely isolated.

No mock data is used for database operations, and the `service_role` key is **never** placed in frontend code.

---

## 1. Create a Supabase Project

1. Go to [https://supabase.com](https://supabase.com) and sign in.
2. Click **New project**.
3. Choose an organization, enter a project name (e.g., `academyhub`), set a strong database password, and pick the closest region.
4. Wait ~1–2 minutes for the database to finish provisioning.

---

## 2. Run the SQL Migration Files

Open **SQL Editor** in your Supabase project dashboard and execute these nine files **in order**:

1. `supabase/migrations/001_initial_schema.sql`
   - Creates all 10 relational tables (`schools`, `profiles`, `academic_sessions`, `terms`, `classes`, `students`, `fee_structures`, `student_fee_assignments`, `payments`, `receipts`)
   - Enforces UUID primary keys, composite school-scoped foreign keys (preventing cross-school links), `CHECK` constraints, unique indexes, and automatic `updated_at` triggers.
2. `supabase/migrations/002_rls_and_functions.sql`
   - Enables initial Row Level Security and atomic PostgreSQL RPC functions (`onboard_school`, `set_active_term`, `register_student`, `record_student_payment`).
3. `supabase/migrations/003_rbac_and_auth.sql`
   - Upgrades `schools` with `status` (`Active` / `Suspended`) and `profiles` with the 4 roles (`super_admin`, `school_admin`, `bursar`, `staff`) plus `is_active`.
   - Adds `staff_invitations` so School Admins can safely invite Bursars and Staff by email without allowing self-assigned roles.
   - Replaces RLS policies to enforce both **tenant isolation** and **role-level permissions** at the database layer (including blocking `staff` from reading `payments`, `receipts`, `fee_structures`, and `student_fee_assignments`).
   - Locks down `bootstrap_first_super_admin(...)` so only the Supabase project owner can invoke it from the SQL Editor.
4. `supabase/migrations/004_school_management_and_storage.sql`
   - Extends `schools` with logo storage path, school motto, secondary phone, website URL (validated `http://` or `https://`), primary contact person, receipt heading title, and authorised signatory label.
   - Extends `receipts` with immutable snapshot columns for motto, website, receipt title, and signatory label, and updates `record_student_payment(...)` to capture them automatically.
   - Creates the `school-logos` Supabase Storage bucket (`PNG`, `JPG`, `WebP` only; 2 MB max; SVG uploads blocked) with tenant-scoped `storage.objects` RLS policies restricting writes to the school's own `<school_id>/` folder and `school_admin` role.
5. `supabase/migrations/005_academic_sessions_terms_and_classes.sql`
   - Adds session archiving (`is_archived`, `archived_at`, `description`), `term_type` and `sort_order` for First/Second/Third/Custom terms, and `session_id` + `Nursery` category on `classes`.
   - Enforces unique class names per school **and** academic session (`uq_classes_school_session_name_ci`).
   - Adds atomic RPCs `create_academic_session_with_terms`, `set_active_session`, `archive_academic_session`, and hardens `set_active_term` against archived sessions and suspended schools.
6. `supabase/migrations/006_student_management.sql`
   - Extends `students` with `middle_name`, `gender`, `date_of_birth`, and `archived_at`, plus a case-insensitive unique admission number index per school (`uq_students_school_code_ci`).
   - Updates `register_student(...)` for collision-safe sequential admission numbers and auto fee assignment, adds `archive_student(...)` RPC, and blocks `DELETE` in RLS for any student with payments, receipts, or fee assignments.
7. `supabase/migrations/007_school_fee_management.sql`
   - Adds `fee_structure_items` for multi-item fee structures (Tuition, Exam, Library, ICT, Sports, Development Levy, etc.) with exact `NUMERIC(12, 2)` server-side totals.
   - Extends `student_fee_assignments` with snapshotted `base_fee_amount`, `discount_amount`, `scholarship_amount`, `additional_charges`, `adjustment_delta`, and `fee_items_snapshot`, and relaxes `amount_due >= 0` to support full scholarships.
   - Creates the immutable `fee_adjustments` audit table and atomic RPCs `save_fee_structure_with_items`, `assign_fee_structure_to_students`, and `record_fee_adjustment`. Editing a fee structure never silently alters existing student assignments or past receipts.
8. `supabase/migrations/008_payment_management.sql`
   - Adds unique sequential `payment_reference` (`*-PAY-000001`), `idempotency_key` double-submit guard, duplicate valid `transaction_reference` unique index, and one-way `status` (`Valid` / `Reversed`) on `payments`.
   - Adds `BEFORE DELETE` and `BEFORE UPDATE` immutability triggers so posted payments cannot be silently edited or deleted.
   - Creates the immutable `payment_reversals` audit table and updates `record_student_payment(...)` (explicit overpayment rejection, valid-only balance check) plus adds `reverse_student_payment(...)` (School Admin-only reversal with mandatory reason).
9. `supabase/migrations/009_receipt_management.sql`
   - Adds immutable `payment_reference_snapshot` and `previous_balance_snapshot` columns on `receipts` and backfills existing records.
   - Adds a case-insensitive unique receipt number index (`uq_receipts_school_number_ci`), receipt history indexes, and `BEFORE UPDATE` / `BEFORE DELETE` immutability triggers so historical receipts cannot be altered or deleted.
   - Updates `record_student_payment(...)` with a receipt-number collision guard and automatic snapshot capture for every new payment.

Click **Run** for files 1 through 9 in order, confirming success after each step.

---

## 3. Configure Environment Variables

In your Supabase dashboard, go to **Project Settings → API** and copy:
- **Project URL** (`https://<your-project-ref>.supabase.co`)
- **anon / public key** (safe for browser use with RLS enabled)

> **Security note:** Never copy or expose the `service_role` secret key in `.env`, `VITE_*` variables, or frontend source code.

Set these environment variables in your local `.env` file (or in your hosting platform / AI Studio environment settings):

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

Restart the app after setting environment variables so Vite picks them up.

---

## 4. Configure Authentication URLs

In Supabase **Authentication → URL Configuration**:
- Set **Site URL** to your deployed AcademyHub URL (or `http://localhost:3000` for local testing).
- Add these entries under **Redirect URLs**:
  - `https://YOUR_DOMAIN/#/dashboard`
  - `https://YOUR_DOMAIN/#/reset-password`
  - `http://localhost:3000/#/dashboard`
  - `http://localhost:3000/#/reset-password`

For quick testing during development, you can optionally toggle **Confirm email** off under **Authentication → Providers → Email**. If email confirmation remains enabled, users confirm their email first, sign in, and either accept their pending staff invitation or complete the one-step **Complete your school setup** screen.

---

## 5. Create the First Super Admin Account (Secure SQL-Only Bootstrap)

Public registration **never** creates a `super_admin` account, and `bootstrap_first_super_admin(...)` is explicitly revoked from `PUBLIC`, `anon`, and `authenticated`.

To create your first platform Super Admin safely:

1. In Supabase Dashboard, go to **Authentication → Users → Add user → Create new user**.
2. Enter your owner email address and a strong password, and check **Auto Confirm User**.
3. Open **SQL Editor** and run (replacing the email and name with yours):

```sql
SELECT public.bootstrap_first_super_admin(
  'owner@yourdomain.com',
  'Platform Owner'
);
```

4. Sign in on AcademyHub with that email and password — you will be redirected straight to the **Platform Console** (`/#/platform`).

> This function refuses to run again once a `super_admin` profile already exists.

---

## 6. Role Permissions Matrix (Enforced by RLS & RPCs)

| Role | Home Route | Capabilities |
| --- | --- | --- |
| **Super Admin** (`super_admin`) | `/platform` | View platform-wide statistics across all registered schools; activate or suspend schools. |
| **School Admin** (`school_admin`) | `/dashboard` | Manage school profile/settings, students, classes, sessions/terms, fee structures, staff invitations & roles, payments, receipts, and reports. |
| **Bursar** (`bursar`) | `/payments` | Record payments, generate/print receipts, view financial reports, and read-only access to students, classes, sessions, and fee structures. |
| **Staff** (`staff`) | `/students` | Read-only access to student and class directories. Blocked by PostgreSQL RLS from `payments`, `receipts`, `fee_structures`, and `student_fee_assignments`. |

---

## 7. Inviting Bursars and Staff

1. Sign in as a **School Admin** and open **Settings → Staff & roles**.
2. Click **Invite staff**, enter the member's email address, full name, and assign either **Bursar** or **Staff**.
3. Have the invited person open AcademyHub → **Create an account → Invited staff / bursar** and register using that exact email address.
4. AcademyHub automatically matches their email to the pending invitation via `accept_staff_invitation()` and assigns only the pre-approved school and role.

---

## 8. Database Tables Summary

| Table | Purpose | Tenant Key |
| --- | --- | --- |
| `schools` | Institution profile, branding, currency, prefixes, counters, status | `id` |
| `profiles` | Authenticated users linked to a school (nullable for `super_admin`), role, and `is_active` | `school_id` |
| `staff_invitations` | Admin-created pending invitations for `bursar` and `staff` roles | `school_id` |
| `academic_sessions` | Academic years (one active per school) | `school_id` |
| `terms` | Terms / training cohorts per session (one active per school) | `school_id` |
| `classes` | Primary, secondary, or custom training groups | `school_id` |
| `students` | Student records with auto-generated sequential ID | `school_id` |
| `fee_structures` | Expected fee total per class, session, and term | `school_id` |
| `fee_structure_items` | Individual itemized fee lines belonging to a fee structure | `school_id` |
| `student_fee_assignments` | Individual student fee obligation snapshot with discounts, scholarships, charges, and final payable | `school_id` |
| `fee_adjustments` | Immutable audit log of authorized fee adjustments, discounts, scholarships, and charges | `school_id` |
| `payments` | Immutable payment transactions with unique payment reference and reversal status | `school_id` |
| `payment_reversals` | Immutable audit log of authorized payment reversals with reason and timestamp | `school_id` |
| `receipts` | Immutable printable receipt snapshots (1:1 with `payments`, includes payment reference & previous balance) | `school_id` |
