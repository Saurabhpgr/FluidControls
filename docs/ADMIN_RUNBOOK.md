# FluidControl ETMCS — Admin Runbook & Operations Manual

This runbook is for System Administrators and Developers maintaining the **Employee Training Management and Compliance System (ETMCS)**.

---

## 1. Verified Technology Stack

- **Frontend:** React 19.3.0, TypeScript ~6.0.2, Vite 8.3.0, Tailwind CSS 3.4.19, Radix UI primitives, `@tanstack/react-query` 5.104.0, `react-router-dom` 7.18.4, `lucide-react` 1.48.0, `recharts` 3.10.1, `sonner` 2.0.8.
- **Document & Export Libraries:** `jspdf` 4.2.1, `jspdf-autotable` 5.0.8, `xlsx` 0.18.5.
- **Backend / BaaS:** Supabase Cloud (`@supabase/supabase-js` 2.117.2) — PostgreSQL, Supabase Auth (Email/Password + Google OAuth), PostgREST API, Row Level Security (RLS), PL/pgSQL RPCs & triggers, and Supabase Storage (`training-materials` bucket).

---

## 2. Environment Variables

Configure `.env.local` for local development or your hosting provider's environment settings (e.g., Netlify/Vercel):

```env
# Required
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-supabase-anon-key>

# Optional: Zero-click background email delivery from /schedules via EmailJS
# VITE_EMAILJS_SERVICE_ID=
# VITE_EMAILJS_TEMPLATE_ID=
# VITE_EMAILJS_PUBLIC_KEY=
```

> **Security Rule:** Never place `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` with a `VITE_` prefix or in any frontend `src/` file.

---

## 3. Database Initialization & Maintenance

### 3.1 Initial Setup / Schema Sync
Execute [`database_setup.sql`](file:///e:/FluidControls/database_setup.sql) in the **Supabase SQL Editor**. It idempotently creates all 12 tables, constraints, `employee_code_seq`, triggers, RLS policies, 3 RPCs (`mark_attendance_and_update_history`, `refresh_overdue_training_statuses`, `purge_expired_training_deletions`), and the `training-materials` storage bucket without inserting dummy records.

### 3.2 Backups & Point-in-Time Recovery
1. Supabase Pro projects include automated daily backups and Point-in-Time Recovery (PITR).
2. Manual export using Supabase CLI / `pg_dump`:
   ```bash
   supabase db dump --schema-only -f backup_schema.sql
   supabase db dump --data-only -f backup_data.sql
   ```

### 3.3 Routine Verification Commands
```bash
npx tsc -p tsconfig.app.json --noEmit --noUnusedLocals --noUnusedParameters
npm run build
npm run check-hardcoding
```

---

## 4. Troubleshooting Guide

| Incident | Root Cause Checklist | Resolution |
|---|---|---|
| **Login rejected for Google / Email user** | Account email is not in `HR_ALLOWED_EMAILS` or `@fluidcontrols.com` / `@fluidcontrol.com` in `src/contexts/AuthContext.tsx`. | Sign in with an authorized HR email or update the allow-list in `AuthContext.tsx` and rebuild. |
| **Material file upload fails** | `training-materials` storage bucket or storage policies not applied in Supabase. | Run Section 15 of `database_setup.sql` in Supabase SQL Editor. |
| **Attendance save logs RPC fallback warning** | `mark_attendance_and_update_history` RPC missing or outdated in live DB. | Re-run Section 14.1 of `database_setup.sql`; `AttendancePage.tsx` automatically falls back to direct client upserts in the meantime. |
| **7-day training deletion uses local fallback** | `trainings.scheduled_delete_at` column not yet added to live DB. | Run `ALTER TABLE trainings ADD COLUMN IF NOT EXISTS scheduled_delete_at timestamptz;` from `database_setup.sql`. |
| **Automatic schedule email popup blocked** | Browser blocked `window.open` after async Supabase save. | Click the **Open Gmail / Outlook / Mail App** button in the blue fallback banner or toast on `/schedules`. |
| **Reports / Dashboard shows empty data** | Expired session, paused Supabase free-tier project, or network error. | Check the inline error banner & click **Retry**, verify `.env.local`, or unpause Supabase project. |
