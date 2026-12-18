# Role-Wise Standard Operating Procedure: HR Super Admin / L&D Lead

**Role ID:** `SOP-ROLE-HR-ADMIN`  
**Access Scope:** Full authenticated access (`auth.uid() IS NOT NULL` + allow-listed HR email/domain in `AuthContext.tsx`).

---

## 1. Daily Login & Overdue Review
1. Navigate to `/login` and sign in using authorized Fluid Controls Email/Password or Google OAuth.
2. On `/dashboard`, review KPIs (`Overdue Training`, `Completion Rate`, `Quarterly Sessions`) and the top alert banner.
3. Open the header **Notification Bell** (`NotificationCenter`) to inspect upcoming 14-day schedules, overdue assignments, and unmarked past attendance.

## 2. Employee & Department Governance (`/employees`)
1. **Adding Employees:** Click **+ Add Employee**, verify Email and Department, and leave `employee_code` empty to auto-generate an immutable `FCxxx` code. Duplicate emails and duplicate Name+Department pairs are rejected.
2. **Bulk Onboarding:** Click **Template** -> **Import** -> upload `.xlsx`/`.csv`, resolve any red collision/format flags, and commit.
3. **Managing Departments:** Switch to **Departments**, click the **Edit (Pencil)** icon to open **Manage Department**, and use the **Add Employee to `<Dept>`** search box (by name, `FC` code, designation, or email) to transfer existing staff or **+ New Employee** / **Move** / **Delete Department** (blocked if active/linked staff remain).

## 3. Course & Schedule Administration (`/trainings`, `/schedules`)
1. Create or update programs in `/trainings`. To permanently remove an unused course, open **Edit Training** and trigger **7-day delayed deletion** (recoverable via **Restore** during the 7-day window).
2. Schedule training cohorts (`All Employees`, `Specific Department`, `Selected Employees`) in `/schedules`. Saving triggers automatic EmailJS dispatch (if configured) and logs to `notifications`.
3. Use **View Roster** or click a Calendar event to review trainees, print PDF sign-off sheets, or edit/delete sessions inside **Edit Training Schedule**.

## 4. Attendance, Re-scheduling & Compliance Exports (`/attendance`, `/reports`, `/emails`)
1. On `/attendance`, select non-future sessions, mark Present/Absent (or **Mark All Present/Absent**), and click **Save Attendance** to commit atomically.
2. Use **Re-schedule Absent** (`/attendance` or `/reports`) to move absent/overdue trainees to a New Make-Up Session or Existing Session, transitioning old overdue rows to `rescheduled`.
3. Use `/emails` to send template notifications (`invitation`, `quiz_link`, `materials`, `reminder`, `escalation`) via Gmail, Outlook Web, or `mailto:`.
4. Generate audit-ready Excel, CSV, Printable HTML, or Vector PDF compliance matrices from `/reports`.
