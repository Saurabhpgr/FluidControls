# API Documentation — Supabase PostgREST, RPC, Auth, Storage & EmailJS

All data mutations and reads run through the strongly typed singleton client `supabase` (`src/lib/supabase.ts`), backed by the `Database` interface (`src/types/database.ts`).

---

## 1. Authentication Endpoints (Supabase GoTrue)

| Method | Client Call | Purpose | Source |
|---|---|---|---|
| Sign In (Password) | `supabase.auth.signInWithPassword({ email, password })` | Authenticates HR user & receives JWT session. | `LoginPage.tsx` |
| Sign In (Google) | `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })` | Initiates OAuth 2.0 flow redirecting to `/dashboard`. | `AuthContext.tsx` |
| Get Session | `supabase.auth.getSession()` / `onAuthStateChange()` | Restores/monitors session and validates `isAuthorizedHREmail()`. | `AuthContext.tsx` |
| Update Profile / Password | `supabase.auth.updateUser({ data | password })` | Updates HR `user_metadata` or account password. | `UserProfileMenu.tsx` |
| Sign Out | `supabase.auth.signOut()` | Revokes active session. | `AuthContext.tsx`, `AppLayout.tsx` |

---

## 2. PostgREST Table Endpoints (`/rest/v1/<table>`)

Every table requires a valid authenticated JWT (`auth.uid() IS NOT NULL` via RLS).

| Table | Select / Query Consumers | Insert / Update / Delete Consumers | Key Filters / Joins |
|---|---|---|---|
| `departments` | `EmployeesPage`, `SchedulesPage`, `ReportsPage`, `DashboardPage` | `EmployeesPage` (Create, Rename, Delete if unreferenced) | `order('name')` |
| `trainings` | `TrainingsPage`, `SchedulesPage`, `MaterialsPage`, `ReportsPage`, `DashboardPage` | `TrainingsPage` (Create, Edit, Active Toggle, 7d `scheduled_delete_at` / Restore) | `order('name')`, `scheduled_delete_at` |
| `employees` | `EmployeesPage`, `SchedulesPage`, `AttendancePage`, `NotificationsPage`, `ReportsPage`, `DashboardPage` | `EmployeesPage` (CRUD, Bulk Import, Move Dept, Deactivate) | `departments(id, name)`, `is_active` |
| `training_schedules` | `SchedulesPage`, `AttendancePage`, `QuizzesPage`, `NotificationsPage`, `ReportsPage`, `DashboardPage`, `NotificationCenter` | `SchedulesPage` (CRUD + Delete), `AttendancePage` (`status = 'completed'`), `reschedule.ts` | `trainings(...)`, `departments(id, name)`, `neq('status','cancelled')` |
| `schedule_employees` | `SchedulesPage`, `AttendancePage`, `NotificationsPage` | `SchedulesPage` (`syncScheduleRoster`), `AttendancePage` (auto-enroll open sessions), `reschedule.ts` | `employees(*, departments(name))` |
| `attendance` | `SchedulesPage`, `AttendancePage`, `NotificationsPage` | `SchedulesPage`, `AttendancePage` (RPC / fallback upsert), `reschedule.ts` | `UNIQUE(schedule_id, employee_id)` |
| `employee_training_history` | `DashboardPage`, `ReportsPage`, `AttendancePage`, `NotificationCenter` | `SchedulesPage`, `AttendancePage` (RPC / fallback), `reschedule.ts` | Joins `employees`, `trainings`, `training_schedules` |
| `quizzes` | `QuizzesPage`, `NotificationsPage`, `NotificationCenter` | `QuizzesPage` (Create, Update, Delete) | `eq('schedule_id', ...)` |
| `quiz_results` | `NotificationsPage` (`SELECT employee_id, result_status, score`) | *(Reserved schema — UI entry not yet implemented)* | `eq('quiz_id', ...)` |
| `training_materials` | `MaterialsPage`, `NotificationsPage` | `MaterialsPage` (Create, Delete) | `eq('training_id', ...)` |
| `notifications` | *(Audit/delivery tracking)* | `SchedulesPage`, `NotificationsPage`, `reschedule.ts` | Logged on automatic/manual email dispatch |
| `audit_log` | *(Reserved append-only audit table)* | *(Triggered only if `logAudit()` stub in `src/lib/audit.ts` is enabled)* | Append-only via `trg_protect_audit_log` |

---

## 3. PostgreSQL Stored Procedures (RPCs — `/rest/v1/rpc/<fn>`)

### 3.1 `mark_attendance_and_update_history(p_schedule_id uuid, p_attendance_data jsonb)`
- **Caller:** `AttendancePage.tsx` (on **Save Attendance** click).
- **Payload Example:**
  ```json
  {
    "p_schedule_id": "550e8400-e29b-41d4-a716-446655440000",
    "p_attendance_data": [
      { "employee_id": "...", "attendance_status": "present" },
      { "employee_id": "...", "attendance_status": "absent" }
    ]
  }
  ```
- **Transaction Behavior:**
  1. Verifies `auth.uid() IS NOT NULL` and that the schedule exists.
  2. Upserts `attendance` (`present` / `absent` / `not_marked`).
  3. If `present`: sets `employee_training_history.status = 'completed'`, `completed_on = scheduled_date`, `due_date = NULL`, AND clears earlier `pending`/`overdue` histories for `(employee_id, training_id)` to `'rescheduled'`.
  4. If `absent`: sets `due_date = scheduled_date + 7 days` and sets status `'overdue'` (if `due_date < CURRENT_DATE`) or `'pending'` (unless already `'completed'`).
  5. Updates `training_schedules.status = 'completed'`.
- **Returns:** `{ "success": true, "schedule_id": "...", "processed_count": N }`

### 3.2 `refresh_overdue_training_statuses()`
- **Callers:** `DashboardPage.tsx`, `ReportsPage.tsx` (on mount / manual refresh).
- **Parameters:** None.
- **Behavior:** Updates `employee_training_history` from `'pending'` to `'overdue'` where `due_date < CURRENT_DATE`, excluding `'cancelled'` schedules.
- **Returns:** `{ "success": true, "updated_count": N, "executed_at": "..." }`

### 3.3 `purge_expired_training_deletions()`
- **Caller:** `TrainingsPage.tsx` (on load / refresh).
- **Parameters:** None.
- **Behavior:** Deletes unreferenced `trainings` rows whose `scheduled_delete_at IS NOT NULL AND scheduled_delete_at <= now()`. If referenced by schedules/history, clears `scheduled_delete_at = NULL` rather than failing on FK.
- **Returns:** `{ "success": true, "purged_count": N }`

---

## 4. Supabase Storage API (`training-materials`)

- **Upload:** `supabase.storage.from('training-materials').upload(path, file, { upsert: false })` (`MaterialsPage.tsx`)
- **Public URL:** `supabase.storage.from('training-materials').getPublicUrl(path)`
- **Delete:** `supabase.storage.from('training-materials').remove([storagePath])`
- **Constraints:** Max 50 MB per upload in UI; authenticated write/delete; public read.

---

## 5. External Email Interfaces (`src/lib/mail.ts`)

- **Optional Automated Relay (EmailJS):** `POST https://api.emailjs.com/api/v1.0/email/send` triggered by `dispatchAutomaticScheduleNotifications()` when `VITE_EMAILJS_*` environment variables are configured.
- **Interactive Client Dispatch (`/emails`):** Opens pre-filled compose URLs in **Gmail** (`mail.google.com`), **Outlook Web** (`outlook.office.com`), or default **mailto:** URI.
