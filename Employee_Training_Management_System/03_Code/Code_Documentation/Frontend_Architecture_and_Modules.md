# Frontend Code Documentation — Modules, Helpers & State Architecture

## 1. Entry Point, Providers & Routing

- **`src/main.tsx`:** Mounts React inside `QueryClientProvider` (`@tanstack/react-query` — `staleTime: 5 min`, `retry: 1`), `AuthProvider`, `BrowserRouter`, `App`, and `Toaster` (`sonner`).
- **`src/App.tsx`:** Lazy-loads all 10 page routes and wraps protected pages inside `ProtectedRoute` + `AppLayout`:
  - `/login` -> `LoginPage` (`PublicRoute`)
  - `/dashboard` -> `DashboardPage`
  - `/trainings` -> `TrainingsPage`
  - `/schedules` -> `SchedulesPage`
  - `/employees` -> `EmployeesPage`
  - `/attendance` -> `AttendancePage`
  - `/quizzes` -> `QuizzesPage`
  - `/materials` -> `MaterialsPage`
  - `/emails` (`/notifications` redirects to `/emails`) -> `NotificationsPage`
  - `/reports` -> `ReportsPage`

## 2. Module-by-Module Breakdown

### `src/contexts/AuthContext.tsx` & `src/pages/LoginPage.tsx`
- Manages Supabase `Session`, `User`, and UI `HRProfile` (`localStorage` key `fluidcontrol_hr_profile` synchronized with `user_metadata`).
- Enforces `isAuthorizedHREmail()` against an allow-list of HR emails and domains (`fluidcontrols.com`, `fluidcontrol.com`), immediately calling `signOut()` if an unauthorized Google or password account signs in.

### `src/components/layout/`
- **`AppLayout.tsx`:** Responsive 9-link navigation sidebar, mobile drawer, logo branding, top bar, `NotificationCenter`, and `UserProfileMenu`.
- **`NotificationCenter.tsx`:** Polls Supabase every 60s aggregating overdue `employee_training_history`, next-14-day `training_schedules`, past unmarked attendance, and recent `quizzes`; stores read/cleared IDs in `localStorage`.
- **`UserProfileMenu.tsx`:** Profile edit modal, `<= 5 MB` photo upload (`FileReader`), live mirrored webcam capture (`navigator.mediaDevices.getUserMedia` with automatic track cleanup), and password change modal (`supabase.auth.updateUser`).

### `src/pages/DashboardPage.tsx`
- Calls `refresh_overdue_training_statuses()` on mount, computes 6 KPI cards (`Active Trainings`, `Active Employees`, `Quarterly Sessions` excl. `cancelled`, `Completion Rate` excl. `rescheduled` & `cancelled`, `Overdue Training`, `Upcoming (7 days)`), and renders 3 Recharts visualizations (6-Month Trend `LineChart`, Training Participation `PieChart`, Department Compliance `BarChart`) plus upcoming sessions list.

### `src/pages/TrainingsPage.tsx`
- Manages training catalog CRUD with case-insensitive duplicate-name validation, frequency badges, active/inactive toggle, search/filters, and Excel export (`exportTrainingsToExcel`).
- Supports **7-day delayed permanent deletion**: setting `scheduled_delete_at = now + 7d` inside Edit Training (blocked if linked to schedules/history), restoring during the 7-day grace window, and auto-purging via `purge_expired_training_deletions()` (`fc_training_scheduled_deletions` local fallback).

### `src/pages/SchedulesPage.tsx`
- Provides **List View** and **Month Calendar View** (timezone-safe `toLocalDateString()`).
- Resolves target audience (`all`, `department`, `selected`) via `resolveEmployees()` and synchronizes `schedule_employees`, `attendance`, and `employee_training_history` via `syncScheduleRoster()`, preserving inactive previously enrolled staff on edits.
- Includes **Delete Training Schedule** inside Edit Schedule (with cascade warning) and **automatic email notifications** (`dispatchAutomaticScheduleNotifications`) upon saving.

### `src/pages/EmployeesPage.tsx`
- **Employees Tab:** CRUD with immutable `FCxxx` sequence code (client fallback if sequence fails), email validation, duplicate email + `(full_name, department_id)` blocking, existing duplicate alert banner, `.xlsx`/`.csv` template downloads, drag-and-drop bulk import with preview & collision validation, and `.xlsx`/`.csv`/PDF exports.
- **Departments Tab & Manage Modal:** Create department; Manage Department modal displays roster search, **Add Employee to `<Dept>`** live searchable transfer box (search by name, `FC` code, designation, or email), inline **+ New Employee**, **Move** to another department, edit/deactivate/delete employee, and **Delete Department** guard.

### `src/pages/AttendancePage.tsx` & `src/components/RescheduleAbsentModal.tsx` & `src/lib/reschedule.ts`
- Displays non-cancelled sessions; auto-syncs newly added active staff for open `all`/`department` sessions if attendance is unmarked; locks future sessions (`scheduled_date > today`); saves via `mark_attendance_and_update_history` RPC (with structured client fallback); clears prior overdue records on completion (`clearPriorOverdueOnCompletion`); exports Excel & Printable PDF Sign-off sheets.
- `RescheduleAbsentModal` reassigns absent/overdue employees to a **New Make-Up Session** or **Existing Planned/Ongoing Session**, clearing old `overdue`/`pending` rows to `'rescheduled'` (`reschedule.ts`).

### `src/pages/QuizzesPage.tsx` & `src/pages/MaterialsPage.tsx`
- `QuizzesPage`: Manages Google Form assessment links bound to sessions (`quizzes`).
- `MaterialsPage`: Shows all training programs (including inactive/scheduled-delete) and manages Supabase Storage uploads (`<= 50 MB`) or external resource URLs (`training_materials`).

### `src/pages/NotificationsPage.tsx` & `src/lib/mail.ts`
- Schedule-aware email center with 5 templates (`invitation`, `quiz_link`, `materials`, `reminder`, `escalation`), participant search/filtering, Overdue history calculation (`isHistoryOverdue`), read-only `quiz_results` status check, **Open Mass BCC**, per-row **Send Alert** & **Preview**, configurable transport (`Gmail`, `Outlook Web`, `mailto:`), and `notifications` DB audit writes.

### `src/pages/ReportsPage.tsx`, `src/lib/excel.ts`, `src/lib/pdf.ts`, `src/lib/utils.ts`
- `ReportsPage`: Multi-filter compliance matrix (status, training incl. inactive, department, employee incl. inactive, search, date range), Employee Drill-Down modal, bulk & per-row `Re-schedule`, Excel/CSV/PDF exports, and clean A4 Landscape iframe printing (`@media print`).
- `excel.ts`: Neutralizes spreadsheet DDE formula injection (`=`, `+`, `-`, `@`, `\t`, `\r` prefixed with `'`) in both `.xlsx` and UTF-8 BOM `\uFEFF` `.csv` files.
- `pdf.ts`: Vector PDF generation via `jsPDF` + `jspdf-autotable` for Attendance Sign-off Sheets, Compliance Matrix Reports, and Individual Employee Training Records.
