# Security Summary

**Reviewed Files**: 31 application files + 9 SQL migration files (`001`–`009`)
**Issues Resolved**: 5 (3 security/hardening + 2 functional integrity)

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Dynamic Image URL Validation | `src/components/BrandMark.tsx` | 63 | `SchoolCrest` passed `logoUrl` straight into `<img src={...}>` without verifying the URL scheme. | Medium | Fixed | Added `isValidWebsiteUrl(logoUrl)` guard so only `http://` and `https://` image URLs render, falling back to safe school initials otherwise. |
| PDF Logo Fetch Validation | `src/utils/receiptPdf.ts` | 146 | `loadImageAsDataUrl` called `fetch(url)` without verifying the protocol scheme first. | Medium | Fixed | Parsed the URL and restricted fetches strictly to `http:` and `https:` protocols before making any request. |
| Deactivated Login Flow | `src/context/AppContext.tsx` | 455 | After signing out a deactivated user inside `loadForUser`, `login()` re-queried `profiles` while signed out and briefly redirected to `/dashboard`. | Medium | Fixed | Tracked deactivation with a `deactivatedRef` flag before `signOut()` so `login()` immediately returns the error message on `/login`. |
| Outstanding Filter Sync | `src/pages/PaymentsPage.tsx` | 108 | The **Outstanding** tab's session/term selectors did not sync when active workspace data finished loading asynchronously, causing an empty list until manually switched. | Medium | Fixed | Synced `outSession` and `outTerm` inside the existing `useEffect` alongside `formSessionId` and `formTermId`. |
| Auth Form Inline Validation | `src/pages/LoginPage.tsx`, `src/pages/RegisterPage.tsx` | 26 | Both forms use `noValidate` without full client-side checks for blank names, malformed emails, or short passwords before calling Auth. | Low | Fixed | Added clear inline checks for required full name, email format, non-empty password, and minimum 6-character password length. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Credentials | `src/lib/supabase.ts`, `.env.example` | Only public `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are used in the browser; `service_role` key is never referenced in frontend code. |
| Cross-School Isolation | `supabase/migrations/001`–`009` | Every school-specific table carries `school_id`, composite foreign keys prevent cross-school references, and Row Level Security scopes queries to `current_user_school_id()`. |
| Role Permissions | `supabase/migrations/003_rbac_and_auth.sql`, `src/App.tsx` | Both frontend `ProtectedRoute` and PostgreSQL RLS/RPCs restrict `payments`, `receipts`, `fee_structures`, and `student_fee_assignments` to `school_admin` and `bursar`, blocking `staff` and preventing self-assigned privileged roles. |
| Payment & Receipt Integrity | `supabase/migrations/008`–`009` | Atomic RPCs block overpayments, negative amounts, future dates, duplicate `idempotency_key` submissions, and duplicate `transaction_reference` entries. Database triggers prevent editing or deleting posted payments and issued receipts. |
| Audit Trail | `supabase/migrations/007`–`008` | `fee_adjustments` and `payment_reversals` record immutable reasons, actor IDs/names, and timestamps; reversed payments are excluded from valid collection totals everywhere. |
| Safe Rendering & Exports | `src/utils/format.ts`, `src/components/` | No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `window.alert`, or `window.open` usage exists. CSV exports neutralize spreadsheet formula prefixes (`=`, `+`, `-`, `@`). |
| Logo Uploads | `src/services/academyService.ts`, `supabase/migrations/004` | Uploads allow only `PNG`, `JPG`, and `WebP` (2 MB max; SVG blocked) inside the school's own `<school_id>/` storage folder restricted to `school_admin`. |

---

## PoC Verification

### Unsafe URL Scheme in School Logo Rendering & PDF Fetch

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated Dynamic URL Scheme |
| Impact | Medium |
| Affected File | `src/components/BrandMark.tsx:63`, `src/utils/receiptPdf.ts:146` |
| Test Scenario | `logoUrl` set to `javascript:alert(1)` or `data:text/html,<script>alert(1)</script>` |

#### How It Was Fixed
Added explicit `http:`/`https:` scheme verification (`isValidWebsiteUrl` in `SchoolCrest` and `new URL(url)` protocol check in `loadImageAsDataUrl`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Non-HTTP(S) logo string enters `SchoolCrest` or `loadImageAsDataUrl` | Input enters check |
| 2 | `isValidWebsiteUrl(logoUrl)` / `parsed.protocol` rejects `javascript:`, `data:`, and `vbscript:` | Rejected |
| 3 | `SchoolCrest` renders school initials badge; PDF generator draws vector crest | **Handled Safely** |

#### Conclusion
**Fix Verified** - Only valid `http:` or `https:` URLs can reach image rendering or logo fetching during PDF generation.

### Deactivated Account Login Bypass Attempt

#### Summary
| Field | Value |
|---|---|
| Issue Type | Post-Logout Redirect State Bug |
| Impact | Medium |
| Affected File | `src/context/AppContext.tsx:455,687` |
| Test Scenario | Deactivated staff or bursar signs in with valid email and password |

#### How It Was Fixed
Recorded account deactivation on `deactivatedRef.current` before calling `supabase.auth.signOut()`, then checked that ref inside `login()` before allowing any redirect.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | User signs in and `loadForUser` loads profile with `isActive: false` | Detected |
| 2 | `deactivatedRef.current = true`, workspace cleared, user signed out, navigated to `/login` | Session terminated |
| 3 | `login()` sees `deactivatedRef.current === true`, resets flag, returns `{ ok: false, error }` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Deactivated users stay on the login page with a clear message and are never routed to the dashboard.
