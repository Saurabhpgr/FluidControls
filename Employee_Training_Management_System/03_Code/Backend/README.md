# Backend Architecture (Supabase BaaS + PostgreSQL)

## Architectural Model

**FluidControl ETMS (ETMCS)** intentionally uses a **two-tier serverless architecture** rather than a custom Node.js / Express backend:

1. **Client Tier:** React + TypeScript + Vite SPA communicating over HTTPS via `@supabase/supabase-js` (`src/lib/supabase.ts`).
2. **Backend-as-a-Service Tier (Supabase Cloud):**
   - **GoTrue Auth:** Email/Password and Google OAuth 2.0 session handling, JWT issuance, and password updates (`supabase.auth.updateUser`). Client-side HR allow-list enforcement (`src/contexts/AuthContext.tsx`) rejects non-HR accounts immediately on login and session refresh.
   - **PostgREST API:** Auto-generated RESTful endpoints over the `public` PostgreSQL schema gated by **Row Level Security (RLS)** (`auth.uid() IS NOT NULL`) across all **12 application tables**.
   - **PostgreSQL `PL/pgSQL` Business Logic (`database_setup.sql`):**
     - `employee_code_seq` + `generate_employee_code()` (`FC101+` auto-generation with collision loop).
     - `prevent_employee_code_mutation()` (`trg_protect_employee_code`) enforcing immutability of `employees.employee_code`.
     - `prevent_audit_log_tampering()` (`trg_protect_audit_log`) enforcing append-only `audit_log` integrity.
     - `mark_attendance_and_update_history(uuid, jsonb)` (`SECURITY DEFINER`) for atomic attendance saving, compliance history sync, prior overdue clearing (`rescheduled`), and schedule completion.
     - `refresh_overdue_training_statuses()` (`SECURITY DEFINER`) promoting expired `pending` histories (`due_date < CURRENT_DATE`) to `overdue`.
     - `purge_expired_training_deletions()` (`SECURITY DEFINER`) permanently removing unreferenced trainings whose 7-day `scheduled_delete_at` grace window has expired.
   - **Supabase Storage (`training-materials` bucket):** Object storage for training SOPs/videos up to 50 MB with public read access (`SELECT` to `public`) and `authenticated`-only write/update/delete policies.
   - **Optional External Email Relay (`src/lib/mail.ts`):** When `VITE_EMAILJS_SERVICE_ID`, `VITE_EMAILJS_TEMPLATE_ID`, and `VITE_EMAILJS_PUBLIC_KEY` are defined, schedule creation/edits dispatch automatic emails through EmailJS REST API (`https://api.emailjs.com/api/v1.0/email/send`). Otherwise notifications log in PostgreSQL `notifications` and open via Gmail / Outlook Web / `mailto:` in `/emails`.

## Important Implementation Boundaries

- **No Custom Express Server / Cron:** Overdue refreshes run via `refresh_overdue_training_statuses()` when `/dashboard` or `/reports` loads; expired 7-day training deletions purge via `purge_expired_training_deletions()` when `/trainings` loads. There are no deployed Supabase Edge Functions or `pg_cron` jobs in this codebase.
- **Audit Logger Note (`src/lib/audit.ts`):** The `audit_log` table, indexes, RLS policies, and append-only trigger exist in PostgreSQL, while the client helper `logAudit()` is currently a no-op stub returning `Promise<void>`.
