# FluidControl ETMCS — Security Architecture & Threat Model

This document outlines the implemented security controls, Row Level Security (RLS) policies, injection defenses, and operational safeguards in the **Employee Training Management and Compliance System (ETMCS)**.

---

## 1. Threat Model & Implemented Mitigations

| Threat Vector | Risk Level | Implemented Mitigation | Source Verification |
|---|---|---|---|
| **Unauthorized HR Access / OAuth Bypass** | High | `AuthContext.tsx` enforces `isAuthorizedHREmail()` allow-list (`HR_ALLOWED_EMAILS` + `@fluidcontrols.com` / `@fluidcontrol.com`) on Email/Password and Google OAuth, auto-signing out non-HR sessions. | `src/contexts/AuthContext.tsx` |
| **Unauthenticated Table Access** | High | PostgreSQL Row Level Security (RLS) is enabled across all 12 tables with policies scoped strictly to `authenticated` (`auth.uid() IS NOT NULL`). `anon` reads return 0 rows and writes fail. | `database_setup.sql` |
| **CSV / Excel Formula Injection (DDE)** | High | All exported Excel/CSV cells pass through `sanitizeCellValue()`, prefixing values starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with `'`. | `src/lib/excel.ts` |
| **Stored / Reflected XSS** | Medium | React JSX automatic escaping; no untrusted `dangerouslySetInnerHTML`. Printable HTML reports render controlled metadata/values. | `src/pages/*.tsx` |
| **Employee Code Tampering** | Medium | `prevent_employee_code_mutation()` trigger blocks `UPDATE` changes to `employees.employee_code`; UI omits `employee_code` on update payloads. | `database_setup.sql`, `src/pages/EmployeesPage.tsx` |
| **Service Role Secret Exposure** | Critical | Only public `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are used in the frontend. `SUPABASE_SERVICE_ROLE_KEY` is never included in `.env.local` or Vite code. | `src/lib/supabase.ts`, `.env.local` |
| **RPC Privilege Escalation** | High | All 3 `SECURITY DEFINER` RPCs set `search_path = public`, validate `auth.uid() IS NOT NULL`, and revoke `EXECUTE` from `PUBLIC` and `anon`. | `database_setup.sql` |
| **Audit Log Tampering** | Medium | `prevent_audit_log_tampering()` trigger (`trg_protect_audit_log`) blocks `UPDATE` and `DELETE` on `audit_log`. *(Note: frontend `src/lib/audit.ts` is currently configured as a no-op.)* | `database_setup.sql`, `src/lib/audit.ts` |

---

## 2. Row Level Security (RLS) Policy Model

- RLS is enabled on all 12 tables (`departments`, `trainings`, `employees`, `training_schedules`, `schedule_employees`, `attendance`, `employee_training_history`, `quizzes`, `quiz_results`, `training_materials`, `notifications`, `audit_log`).
- Operational tables grant `FOR ALL TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL)`.
- `audit_log` grants only `SELECT` and `INSERT` policies to `authenticated`, while `trg_protect_audit_log` blocks `UPDATE` and `DELETE` at the trigger level.
- No `anon` policies exist on application tables.

---

## 3. Storage Bucket Configuration (`training-materials`)

- **Bucket:** `training-materials` (`public = true`, `file_size_limit = 52428800` / 50 MB).
- **Allowed MIME types:** PDF, DOC/DOCX, PPT/PPTX, MP4, QuickTime, JPEG, PNG.
- **Policies (`storage.objects`):**
  - `SELECT`: Public read (`bucket_id = 'training-materials'`) to support direct `getPublicUrl()` study document links.
  - `INSERT` / `UPDATE` / `DELETE`: Restricted to `authenticated` users only.

---

## 4. Security Notes & Known Limitations

1. **Single HR Role Scope:** The current application is an HR-admin portal; individual employees do not log in. Any authenticated account matching the HR allow-list shares full HR admin CRUD permissions.
2. **Audit Logging Stub:** `src/lib/audit.ts` (`logAudit`) is currently disabled (`// No-op`), so database `audit_log` triggers are ready for future re-enablement once `logAudit` inserts into `audit_log`.
3. **Client Allow-List Defense-in-Depth:** Allow-list validation currently runs in `AuthContext.tsx`; disabling public signups in Supabase Dashboard Auth settings is recommended as an infrastructure companion control.
