# AcademyHub

**Multi-Tenant School Fee Payment, Billing & Receipt Management System**

AcademyHub is a production-ready web application built for primary, secondary, and training institutions to manage academic records, student enrollment, itemized school fee structures, fee payments, immutable payment receipts, and financial reporting — all backed by PostgreSQL with strict Row Level Security (RLS).

---

## Table of Contents

1. [Project Description](#project-description)
2. [Problem Being Solved](#problem-being-solved)
3. [Economic Value of the Application](#economic-value-of-the-application)
4. [Key Features](#key-features)
5. [Technology Stack](#technology-stack)
6. [System Architecture](#system-architecture)
7. [Database Structure](#database-structure)
8. [Folder Structure](#folder-structure)
9. [Installation Instructions](#installation-instructions)
10. [Environment Variable Configuration](#environment-variable-configuration)
11. [Supabase Setup Instructions](#supabase-setup-instructions)
12. [Local Development Instructions](#local-development-instructions)
13. [Deployment Instructions](#deployment-instructions)
14. [User Roles and Permissions](#user-roles-and-permissions)
15. [Testing Instructions](#testing-instructions)
16. [School Administrator User Guide](#school-administrator-user-guide)
17. [Future Improvements](#future-improvements)
18. [Author Information](#author-information)

---

## Project Description

AcademyHub replaces paper receipt booklets, fragmented spreadsheets, and manual fee reconciliation with a secure, multi-tenant digital bursary platform. Each school operates inside its own isolated tenant boundary powered by **Supabase** (PostgreSQL, Supabase Auth, and Supabase Storage). Administrators, bursars, and staff access only the data permitted for their school and role.

All financial calculations use exact numeric arithmetic (`NUMERIC(12, 2)` in PostgreSQL and integer minor-unit math on the client) to eliminate floating-point rounding discrepancies. Posted payments and generated receipts are immutable at the database level, with authorized reversal workflows and audit trails.

---

## Problem Being Solved

Many schools still rely on handwritten receipt books, disconnected Excel files, and verbal balance tracking. This commonly leads to:

- **Revenue leakage & unrecorded cash payments** due to missing or duplicated receipts.
- **Balance calculation errors** when students pay in multiple installments or receive discounts/scholarships.
- **No audit trail** when fee amounts change mid-term or a payment needs to be corrected.
- **Hours wasted every week** reconciling daily cash, POS, and bank transfer records across classes.
- **Cross-term data loss** when advancing to a new academic session.
- **Weak data security** when sensitive student and family contact records are stored in shared spreadsheets.

AcademyHub resolves these operational risks by enforcing single-source-of-truth financial records, atomic database transactions, tenant-isolated security policies, and instant printable/downloadable receipts.

---

## Economic Value of the Application

- **Stops fee leakage:** Every recorded payment receives a unique sequential reference, duplicate-reference check, idempotency protection, and an immutable receipt snapshot.
- **Accelerates cash collection:** Real-time visibility into unpaid, partially paid, and fully paid students helps schools follow up on outstanding debts promptly.
- **Reduces administrative overhead:** Bursars record installment payments, issue vector PDF receipts, and export daily/monthly financial reports in seconds instead of hours.
- **Improves institutional trust:** Branded, verifiable receipts bearing the school logo, previous balance, amount paid, and remaining balance build confidence with parents and guardians.
- **Scales affordably:** Built as a multi-tenant SaaS architecture on Supabase and static edge hosting, enabling hundreds of schools to share one secure deployment with near-zero infrastructure overhead.

---

## Key Features

- **Multi-Tenant School Management:** Create and manage school profiles, logos (via Supabase Storage `school-logos` bucket), currency, motto, contact details, and receipt headers/signatories.
- **Academic Sessions, Terms & Classes:** Manage academic years (with single-active enforcement and archiving), First/Second/Third/Custom terms, and Nursery/Primary/Secondary/Custom classes with duplicate prevention per school and session.
- **Student Management:** Auto-generated sequential admission numbers, guardian contact records, search, class/session filters, pagination, individual student profiles (personal, academic, payment history, and balance summary), and protected archiving (students with financial records cannot be permanently deleted).
- **School Fee Management:** Multi-item fee structures (Tuition, Exam, Library, ICT, Sports, Development Levy, custom items) with exact server-side totals, student assignments, discounts, scholarships, additional charges, and an immutable `fee_adjustments` audit log. Editing a fee structure never silently alters historical records.
- **Payment Management:** Record full, partial, and multiple installment payments across Cash, Bank Transfer, POS, and Other methods. Prevents negative/duplicate/overpayments via atomic PostgreSQL RPCs, generates unique payment references, blocks silent edits/deletes, and supports School Admin-only payment reversals with mandatory reasons and audit history.
- **Automatic Receipt Management:** Generates an immutable 1:1 receipt snapshot on every successful payment containing the school logo, contact info, receipt number, payment reference, student details, fee total, previous balance, amount paid, remaining balance, and recording staff name. Includes receipt preview, search/filtering, `@media print` styling, and vector A4 PDF downloads.
- **Executive Dashboard & Financial Reports:** 8 live KPI summary cards, 5 Recharts visualizations (monthly collections, expected vs collected, collections by class, payment methods, status distribution), 4-way filters, recent payments table, and 7 exportable reports (Daily, Monthly, Student Payments, Outstanding Debt, Class Financial, Academic Session, Payment Method) in formula-safe CSV and printable PDF formats. Reversed payments are strictly excluded from valid collection totals.
- **Role-Based Access Control (RBAC) & Platform Console:** 4 database-enforced roles (`super_admin`, `school_admin`, `bursar`, `staff`) plus email-based staff invitations and a platform-level console for activating or suspending schools.

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend Framework** | React 19 + TypeScript |
| **Build Tool** | Vite 8 |
| **Styling** | Tailwind CSS v4 |
| **Icons** | Lucide React |
| **Charts & Analytics** | Recharts |
| **PDF Generation** | jsPDF (vector A4 receipts and multi-page reports) |
| **Backend / Database** | Supabase PostgreSQL with Row Level Security (RLS) & PL/pgSQL RPCs |
| **Authentication** | Supabase Auth (Email/Password, password reset, hash-router redirects) |
| **File Storage** | Supabase Storage (`school-logos` bucket, PNG/JPG/WebP up to 2 MB) |
| **Testing** | Node/TSX built-in test runner (`tsx --test`) |

---

## System Architecture

```text
+-------------------------------------------------------------------+
|                        Browser Client (SPA)                       |
|   React 19 + TypeScript + Vite + Tailwind CSS v4 + Hash Router    |
|                                                                   |
|  Pages (14) --> AppContext / academyService --> mappers / utils   |
|  • Exact minor-unit monetary math   • jsPDF receipts & reports    |
|  • Recharts dashboards              • CSV formula-injection guard |
+---------------------------------+---------------------------------+
                                  |
                     HTTPS (Anon Public Key + User JWT)
                                  |
                                  v
+-------------------------------------------------------------------+
|                         Supabase Platform                         |
|                                                                   |
|  +------------------+  +-------------------+  +----------------+  |
|  |  Supabase Auth   |  |    PostgreSQL     |  |    Storage     |  |
|  |  (JWT sessions,  |  |  14 RLS tables +  |  |  school-logos  |  |
|  |   password reset)|  |  atomic RPCs +    |  |  (<school_id>/ |  |
|  +------------------+  |  audit triggers   |  |   PNG/JPG/WebP)|  |
|                        +-------------------+  +----------------+  |
+-------------------------------------------------------------------+
```

**Security Principles:**
- No `service_role` key is ever included in frontend code or `VITE_*` variables.
- Every database table enforces `ENABLE ROW LEVEL SECURITY` scoped to `school_id` and user role.
- Critical mutations (onboarding, student registration, fee assignment, payment recording, payment reversal, session/term activation) run inside atomic PostgreSQL RPC functions.
- Client-side routes use hash routing (`/#/dashboard`, `/#/reset-password`) for seamless static hosting without backend session state.

---

## Database Structure

AcademyHub uses **14 relational tables** managed across **9 ordered SQL migrations** (`supabase/migrations/001` through `009`), all protected by Row Level Security:

| Table | Purpose | Tenant Key |
| --- | --- | --- |
| `schools` | Institution profile, branding, logo path, currency, prefixes, counters, status | `id` |
| `profiles` | Authenticated user profiles linked to a school (`NULL` for `super_admin`), role, `is_active` | `school_id` |
| `staff_invitations` | Pending invitations for `bursar` and `staff` accounts created by School Admins | `school_id` |
| `academic_sessions` | Academic years with single-active rule and archive status | `school_id` |
| `terms` | First/Second/Third/Custom terms per session with single-active rule | `school_id` |
| `classes` | Nursery, Primary, Secondary, and custom classes scoped per session | `school_id` |
| `students` | Student & guardian records with unique sequential admission numbers | `school_id` |
| `fee_structures` | Fee structure header per class, academic session, and term | `school_id` |
| `fee_structure_items` | Individual fee line items (Tuition, Exam, ICT, etc.) | `school_id` |
| `student_fee_assignments` | Immutable obligation snapshot per student (base fee, discount, scholarship, charges, payable) | `school_id` |
| `fee_adjustments` | Immutable audit log of authorized fee adjustments with reason and timestamp | `school_id` |
| `payments` | Immutable payment records with unique reference, idempotency key, and status (`Valid`/`Reversed`) | `school_id` |
| `payment_reversals` | Immutable audit log of School Admin payment reversals with reason | `school_id` |
| `receipts` | Immutable 1:1 receipt snapshots storing school, student, payment ref, previous & remaining balance | `school_id` |

**Storage Bucket:** `school-logos` — accepts `PNG`, `JPG`, and `WebP` only (2 MB max; SVG blocked) with tenant-scoped `storage.objects` policies limiting writes to `school_admin` users within their own `<school_id>/` prefix.

**Ordered Migrations (`supabase/migrations/`):**
1. `001_initial_schema.sql` — Core 10 tables, constraints, unique indexes, `updated_at` triggers.
2. `002_rls_and_functions.sql` — Initial RLS and atomic RPCs.
3. `003_rbac_and_auth.sql` — 4-role RBAC, `staff_invitations`, hardened tenant policies, SQL-only `bootstrap_first_super_admin`.
4. `004_school_management_and_storage.sql` — School branding columns, receipt snapshots, `school-logos` bucket & RLS.
5. `005_academic_sessions_terms_and_classes.sql` — Session archiving, term types/ordering, per-session unique classes.
6. `006_student_management.sql` — Extended student fields, sequential admission numbers, archiving & financial-record delete protection.
7. `007_school_fee_management.sql` — `fee_structure_items`, `fee_adjustments`, exact `NUMERIC(12, 2)` assignment snapshots.
8. `008_payment_management.sql` — Sequential payment refs, idempotency key, immutability triggers, `payment_reversals`.
9. `009_receipt_management.sql` — Receipt immutability triggers, unique receipt numbers, previous balance & payment ref snapshots.

---

## Frontend Screens Preview

Visual design previews of the main AcademyHub screens are stored in the [`screens/`](./screens/) folder:

| Screen | Preview File | Description |
| --- | --- | --- |
| **Landing Page** | [`screens/01-landing-page.png`](./screens/01-landing-page.png) | Public overview, hero, interactive balance calculator, and core features |
| **Sign In** | [`screens/02-login.png`](./screens/02-login.png) | Branded login page with RBAC and Supabase Auth protection |
| **Dashboard** | [`screens/03-dashboard.png`](./screens/03-dashboard.png) | 8 KPI summary cards, 4-way filters, charts, and recent valid payments |
| **Students** | [`screens/04-students.png`](./screens/04-students.png) | Searchable, filterable student directory with live balances and pagination |
| **Fee Structures** | [`screens/05-fee-structures.png`](./screens/05-fee-structures.png) | Itemized class fees, assignment controls, and adjustments audit log |
| **Payments** | [`screens/06-payments.png`](./screens/06-payments.png) | Payment totals, filters, payment history, and valid/reversed statuses |
| **Receipts** | [`screens/07-receipts.png`](./screens/07-receipts.png) | Searchable receipt history with printable official receipt preview |
| **Financial Reports** | [`screens/08-reports.png`](./screens/08-reports.png) | 7 report tabs, daily collection chart, summary table, CSV & PDF exports |
| **School Settings** | [`screens/09-settings.png`](./screens/09-settings.png) | Logo upload, school profile, currency, receipt defaults, and staff roles |

---

## Folder Structure

```text
academyhub/
├── public/
│   ├── _redirects                      # Netlify / Cloudflare Pages SPA fallback
│   └── assets/                         # Static public assets
├── screens/                            # High-DPI frontend design previews (9 main screens)
│   ├── 01-landing-page.png
│   ├── 02-login.png
│   ├── 03-dashboard.png
│   ├── 04-students.png
│   ├── 05-fee-structures.png
│   ├── 06-payments.png
│   ├── 07-receipts.png
│   ├── 08-reports.png
│   └── 09-settings.png
├── src/
│   ├── components/
│   │   ├── ui/index.tsx                # Shared design system primitives (buttons, cards, modals, toasts)
│   │   ├── AppShell.tsx                # Authenticated layout, navigation, mobile drawer, onboarding gate
│   │   ├── BrandMark.tsx               # School logo renderer with safe URL validation
│   │   ├── FeeManagementModals.tsx     # Fee item editor, assignment, and adjustment modals
│   │   ├── ReceiptDocument.tsx         # Printable receipt preview component
│   │   ├── ReversePaymentModal.tsx     # Authorized payment reversal modal
│   │   ├── StaffManagementSection.tsx  # Staff directory & invitation controls
│   │   └── StudentDetailsView.tsx      # Full student profile, payment history & fee breakdown
│   ├── context/
│   │   └── AppContext.tsx              # Auth state, RBAC helpers, school data store & actions
│   ├── lib/
│   │   └── supabase.ts                 # Supabase client initialized from public Vite env vars
│   ├── pages/
│   │   ├── LandingPage.tsx             # Public marketing & overview page
│   │   ├── LoginPage.tsx               # Sign-in & password reset request
│   │   ├── RegisterPage.tsx            # School admin & invited staff registration
│   │   ├── ResetPasswordPage.tsx       # Password recovery screen
│   │   ├── PlatformAdminPage.tsx       # Super Admin console across schools
│   │   ├── DashboardPage.tsx           # KPI cards, 5 charts, filters & recent payments
│   │   ├── AcademicSessionsPage.tsx    # Sessions & terms management
│   │   ├── ClassesPage.tsx             # Class management & student rosters
│   │   ├── StudentsPage.tsx            # Student directory, registration, search & filters
│   │   ├── FeeStructuresPage.tsx       # Multi-item fee structures & assignments
│   │   ├── PaymentsPage.tsx            # Payment recording, balances & reversals
│   │   ├── ReceiptsPage.tsx            # Receipt history, preview, print & PDF export
│   │   ├── ReportsPage.tsx             # 7 financial reports with CSV & PDF exports
│   │   └── SettingsPage.tsx            # School profile, logo upload, receipt config & staff
│   ├── services/
│   │   ├── academyService.ts           # Supabase queries, RPC calls & storage uploads
│   │   └── mappers.ts                  # Database row to TypeScript model mappers
│   ├── tests/
│   │   └── businessLogic.test.ts       # Automated tests for monetary math, balances & analytics
│   ├── types/
│   │   └── index.ts                    # Domain types, route constants & role access matrix
│   ├── utils/
│   │   ├── financialAnalytics.ts       # Dashboard KPIs, chart series & 7 report builders
│   │   ├── format.ts                   # Currency, date, CSV formula guard & safe URL helpers
│   │   ├── receiptPdf.ts               # Vector A4 receipt PDF generator (jsPDF)
│   │   └── reportPdf.ts                # Multi-page financial report PDF generator (jsPDF)
│   ├── App.tsx                         # Hash-routed views wrapped in ProtectedRoute
│   ├── index.css                       # Tailwind CSS v4 & @media print rules
│   └── main.tsx                        # React entry point
├── supabase/
│   └── migrations/                     # Ordered SQL migrations 001 through 009
├── .env.example                        # Safe environment variable template
├── index.html                          # HTML metadata, SEO tags & Google Fonts
├── package.json                        # Scripts & dependencies
├── SUPABASE_SETUP.md                   # Detailed Supabase setup reference
├── tsconfig.json                       # TypeScript configuration
├── vercel.json                         # Vercel SPA deployment & security headers
└── vite.config.ts                      # Vite build configuration
```

---

## Installation Instructions

### Prerequisites
- **Node.js** 18+ (20+ LTS recommended)
- **npm** (or **bun**)
- A free or paid **Supabase** account

### Steps
```bash
# 1. Clone the repository
git clone <YOUR_REPOSITORY_URL>
cd academyhub

# 2. Install dependencies
npm install

# 3. Copy the environment template
cp .env.example .env
```

---

## Environment Variable Configuration

Open `.env` (or configure your hosting platform's environment variables) and provide your **public** Supabase credentials:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

Where to find them:
- Open your Supabase Dashboard → **Project Settings → API**
- Copy **Project URL** into `VITE_SUPABASE_URL`
- Copy **anon / public** key into `VITE_SUPABASE_ANON_KEY`

> **Security Warning:** Never place your Supabase `service_role` key, database password, or private API keys inside `.env`, `VITE_*` variables, or frontend source code. Only the `anon` public key is designed for browser usage alongside PostgreSQL RLS.

---

## Supabase Setup Instructions

See [`SUPABASE_SETUP.md`](./SUPABASE_SETUP.md) for full details. In short:

1. **Create a Supabase project** in your preferred region.
2. **Run all 9 SQL migrations in order** inside **Supabase Dashboard → SQL Editor**:
   - `001_initial_schema.sql` through `009_receipt_management.sql`.
3. **Verify Row Level Security:** In **Database → Tables**, confirm RLS is **Enabled** on all 14 tables (verified automatically by migrations `002`, `003`, `007`, `008`, and `009`).
4. **Verify Storage Bucket:** In **Storage**, confirm the `school-logos` bucket exists with the tenant-scoped policies created by `004_school_management_and_storage.sql`.
5. **Configure Authentication URLs** in **Authentication → URL Configuration**:
   - **Site URL:** `https://YOUR_DEPLOYED_DOMAIN` (or `http://localhost:3000` for local development)
   - **Redirect URLs:**
     - `https://YOUR_DEPLOYED_DOMAIN/#/dashboard`
     - `https://YOUR_DEPLOYED_DOMAIN/#/reset-password`
     - `http://localhost:3000/#/dashboard`
     - `http://localhost:3000/#/reset-password`
6. **Bootstrap the first Super Admin (optional, SQL-only):**
   - Create a user in **Authentication → Users → Add user** with **Auto Confirm User** checked.
   - Run in **SQL Editor**:
     ```sql
     SELECT public.bootstrap_first_super_admin(
       'owner@yourdomain.com',
       'Platform Owner'
     );
     ```
   - This RPC is revoked from public clients and refuses to run again once a `super_admin` exists.

---

## Local Development Instructions

```bash
# Start the development server on http://localhost:3000
npm run dev
```

Available npm scripts:

| Command | Description |
| --- | --- |
| `npm run dev` | Starts Vite dev server on port `3000` (`0.0.0.0`). |
| `npm run build` | Compiles the production bundle into `dist/`. |
| `npm run preview` | Serves the production `dist/` bundle locally to verify before deploying. |
| `npm run lint` | Runs strict TypeScript type checking (`tsc --noEmit`). |
| `npm test` | Runs automated business-logic and financial calculation tests. |

---

## Deployment Instructions

AcademyHub compiles to a static Single Page Application (`dist/`) and works seamlessly on **Vercel**, **Netlify**, or **Cloudflare Pages**. Pre-configured hosting files (`vercel.json` and `public/_redirects`) are already included in the repository.

### Option A: Deploy on Vercel (Recommended)
1. Push this repository to GitHub, GitLab, or Bitbucket.
2. Sign in to [Vercel](https://vercel.com) and click **Add New → Project**.
3. Import your AcademyHub repository. Vercel will auto-detect `vercel.json`:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Open **Environment Variables** and add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. Click **Deploy** and copy your live public URL (e.g., `https://your-app.vercel.app`).
6. In **Supabase → Authentication → URL Configuration**, update **Site URL** and add:
   - `https://your-app.vercel.app/#/dashboard`
   - `https://your-app.vercel.app/#/reset-password`

### Option B: Deploy on Netlify
1. Push this repository to GitHub, GitLab, or Bitbucket.
2. Sign in to [Netlify](https://www.netlify.com) and click **Add new site → Import an existing project**.
3. Select your repository and verify settings:
   - **Build Command:** `npm run build`
   - **Publish Directory:** `dist`
   - (`public/_redirects` automatically handles SPA fallback routing.)
4. Under **Site configuration → Environment variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
5. Click **Deploy site**, copy your live public URL, and add its `/#/dashboard` and `/#/reset-password` redirect URLs in Supabase Auth.

### Option C: Deploy on Cloudflare Pages
1. Connect your repository in **Cloudflare Dashboard → Workers & Pages → Create → Pages**.
2. Set **Build command** to `npm run build` and **Build output directory** to `dist`.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under **Environment variables**.
4. Deploy and add the live domain's `/#/dashboard` and `/#/reset-password` URLs in Supabase Auth.

### Post-Deployment Smoke Test
After deploying to your public URL, verify:
- Landing page loads over HTTPS with no console errors.
- School registration, sign-in, and logout work.
- Uploaded school logo displays on dashboard and receipts.
- Creating a session, class, student, fee structure, and payment generates a printable/PDF receipt.
- Financial reports export cleanly as CSV and PDF.
- A second test school cannot view any data from the first school.

---

## User Roles and Permissions

All permissions are enforced both in the UI (`ProtectedRoute`) and in PostgreSQL Row Level Security policies:

| Role | Default Route | Capabilities |
| --- | --- | --- |
| **Super Admin** (`super_admin`) | `/#/platform` | Platform-wide statistics across registered schools; activate or suspend schools. |
| **School Admin** (`school_admin`) | `/#/dashboard` | Full access within own school: school profile & logo, academic sessions/terms, classes, students, fee structures, adjustments, payments, reversals, receipts, reports, and staff invitations/roles. |
| **Bursar** (`bursar`) | `/#/payments` | Record payments, issue/print/download receipts, view financial reports, and read-only access to students, classes, sessions, and fee structures. Cannot reverse payments or alter school settings. |
| **Staff** (`staff`) | `/#/students` | Read-only access to student and class directories. Blocked by PostgreSQL RLS from `payments`, `receipts`, `fee_structures`, and `student_fee_assignments`. |

---

## Testing Instructions

Run the automated business-logic test suite, TypeScript type check, and production build locally:

```bash
# Run automated business-logic & financial calculation tests
npm test

# Verify zero TypeScript errors
npm run lint

# Verify clean production build
npm run build
```

What `src/tests/businessLogic.test.ts` covers:
- Exact minor-unit monetary arithmetic (preventing floating-point drift on decimals)
- Fee obligation calculations (`Base - Discount - Scholarship + Charges + Adjustments`)
- Partial, multiple, and full payment balances & status transitions (`Unpaid` → `Partially Paid` → `Fully Paid`)
- Reversed payment exclusion from collection totals & balance restoration
- Dashboard KPIs and 7-report aggregation accuracy
- CSV formula-injection protection and safe URL protocol validation

For full manual QA workflows and the security audit verification log, see [`walkthrough.md`](./walkthrough.md).

---

## School Administrator User Guide

This quick guide walks school administrators through everyday setup and fee collection in AcademyHub.

### 1. Register a School
1. Open AcademyHub and click **Create an account** (or **Get started**).
2. Choose **Register a new school**, enter your name, email, and a strong password.
3. Confirm your email if email confirmation is enabled, then sign in.
4. Complete the **School setup** screen with your school name, currency, address, and contact details.
5. Open **Settings → School profile** to upload your **school logo** (PNG, JPG, or WebP up to 2 MB), motto, phone numbers, website, receipt heading, and authorized signatory label. Click **Save changes**.

### 2. Create Academic Sessions, Terms & Classes
1. Go to **Academic Sessions** (`/#/sessions`) and click **New session** (e.g., `2026/2027 Academic Session`).
2. Add or verify its terms (**First Term**, **Second Term**, **Third Term**, or custom terms) and click **Activate** on the current session and term.
3. Go to **Classes** (`/#/classes`) and click **New class** (e.g., `Nursery 1`, `Primary 1`, `JSS 1`, `SSS 1`). Classes are linked to a session so historical rosters stay preserved each year.

### 3. Register Students
1. Go to **Students** (`/#/students`) and click **Add student**.
2. Fill in the student's name, class, academic session, and parent/guardian contact details (phone and optional email).
3. Save the record — AcademyHub automatically generates a unique **admission number** within your school.
4. Click any student row to open their full profile showing personal details, class info, payment history, and current fee balance.

### 4. Configure School Fees
1. Go to **Fee Structures** (`/#/fee-structures`) and click **New fee structure**.
2. Select the academic session, term, and class.
3. Add each fee item (e.g., Tuition fee, Examination fee, Library fee, ICT fee, Sports fee, Development levy) with exact amounts. The total calculates automatically.
4. Save and click **Assign to students** to apply the fee structure to the whole class or selected students.
5. Use **Adjust fee** on an individual student assignment to record scholarships, discounts, or additional charges with a mandatory reason and audit timestamp.

### 5. Record Payments
1. Go to **Payments** (`/#/payments`) and click **Record payment**.
2. Select the student, verify their class, active session, term, and current outstanding balance.
3. Enter the **amount paid**, **payment date**, **payment method** (Cash, Bank Transfer, POS, or Other), optional transaction reference, and notes.
4. Submit to record the payment. Partial, installment, and full payments are supported; invalid, duplicate, or overpayment amounts are blocked automatically.
5. If a School Admin needs to correct an erroneous payment, open the payment's action menu and click **Reverse payment**, providing a mandatory reason. Both the reversal and original record remain permanently logged.

### 6. Generate, Print & Download Receipts
1. Immediately after recording a payment, AcademyHub automatically creates a unique immutable receipt and opens the receipt confirmation.
2. To find any historical receipt later, go to **Receipts** (`/#/receipts`) and search by receipt number or student name, or filter by date and academic session.
3. Click **Preview** to inspect the full receipt (logo, school contact info, payment reference, total fees, previous balance, amount paid, remaining balance, and staff name).
4. Click **Print receipt** for clean paper printing (navigation bars are hidden automatically) or **Download PDF** for a vector A4 copy to share with parents.

### 7. View Outstanding Balances
1. Open the **Dashboard** (`/#/dashboard`) to see live totals for Expected Fees, Collected Fees, Outstanding Balance, and counts of Fully Paid, Partially Paid, and Unpaid students.
2. Filter by academic session, term, class, or date range.
3. Visit **Students** or **Payments** to inspect individual balances, or open **Reports → Outstanding debt** to view and follow up with families who still owe fees.

### 8. Download Financial Reports
1. Go to **Reports** (`/#/reports`).
2. Choose one of the 7 report tabs: **Daily Collection**, **Monthly Collection**, **Student Payments**, **Outstanding Debt**, **Class Financial**, **Academic Session**, or **Payment Methods**.
3. Apply date, session, term, or class filters as needed.
4. Click **Export CSV** (opens safely in Excel or Google Sheets) or **Download PDF** / **Print** for a formatted leadership report. All collection totals automatically exclude reversed payments.

---

## Future Improvements

- Optional online payment gateway integration (e.g., Paystack, Flutterwave, Stripe) with verified webhook reconciliation.
- Automated SMS / WhatsApp / Email fee reminders and instant receipt delivery to parents and guardians.
- Parent self-service portal for viewing student balances and downloading past receipts.
- Bulk CSV/Excel student import and end-of-session automated class promotion wizard.
- Multi-branch school network reporting and custom receipt template layouts.
- Scheduled automated backups and downloadable audit log bundles.

---

## Author Information

- **Author:** AcademyHub Project Team
- **Contributors:**
- **Olayemi Bankole (YemiBank)** - Lead Developer
- **Hauwa Babayo** (BabayoHauwa)** - UI/UX Designer and Quality Assurance
- **Contact1:** [olayemibankole58@gmail.com](mailto:olayemibankole58@gmail.com)
- **Contact2** [hauwy.baby@gmail.com](mailto:hauwy.baby@gmail.com)
- **Support & Setup Docs:** See [`SUPABASE_SETUP.md`](./SUPABASE_SETUP.md) and [`walkthrough.md`](./walkthrough.md)
