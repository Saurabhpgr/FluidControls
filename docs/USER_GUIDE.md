# FluidControl ETMCS — HR User Guide

Welcome to the **Employee Training Management and Compliance System (ETMCS / FluidControl ETMS)**. This guide documents the actual workflows available in the application for HR Administrators.

---

## 1. Navigating the System

The left sidebar contains 9 primary modules (plus Sign Out and Top-Bar Notification Bell / Profile Menu):

- **Dashboard (`/dashboard`)**: Executive KPI cards, overdue alert banner, 6-month completion trend, training participation chart, department compliance chart, and upcoming 7-day sessions.
- **Trainings (`/trainings`)**: Training Master catalog with Create, Edit, Status/Frequency filtering, Activate/Deactivate, 7-day scheduled deletion (with cancellation/restore), and Excel export.
- **Schedule / Calendar (`/schedules`)**: Create, edit, and delete training schedules in **List View** or **Month Calendar View**; manage target rosters; auto-notify attendees via email; export Attendance Sheet PDFs or Excel.
- **Employees & Groups (`/employees`)**: Manage employees (immutable `FCxxx` codes, duplicate prevention/filtering, bulk `.xlsx`/`.csv` import & export) and departments (rename, searchable employee assignment, inter-department move, delete).
- **Attendance (`/attendance`)**: Mark session attendance (`Present`, `Absent`, `Not Marked`), download printable PDF sign-off sheets or Excel, and re-schedule absent staff.
- **Quizzes (`/quizzes`)**: Attach, edit, open, and remove external Google Form assessment links per training session.
- **Materials (`/materials`)**: Upload study files (up to 50 MB) to Supabase Storage or attach external URLs by training program.
- **Emails & Alerts (`/emails`)**: Select a training session, filter participants, choose from 5 templates, customize/preview emails, open Mass BCC, copy emails, or send individual alerts via Gmail, Outlook Web, or Mail App.
- **Reports (`/reports`)**: Filter compliance records (`Completed`, `Pending`, `Overdue`, `Rescheduled`), inspect employee training drill-down modals, re-schedule overdue staff, and export Excel, CSV, PDF, or Print reports.

---

## 2. Core HR Workflows

### 2.1 Managing Trainings (`/trainings`)
1. Open **Trainings** and click **Add New Training**.
2. Enter **Training Name** (must be unique), **Description** (optional), and **Frequency** (`One Time`, `Monthly`, `Quarterly`, `Half Yearly`, `Yearly`, `As Required`), then click **Create Training**.
3. Click the **Edit (Pencil)** icon on a row to modify details, toggle active status, or click **Delete Training**:
   - Trainings without linked schedules or employee history are deactivated immediately and scheduled for permanent deletion in **7 days**.
   - Trainings linked to schedules or employee records cannot be hard-deleted; use **Deactivate** instead.
   - During the 7-day window, click **Cancel Deletion** (restore icon or inside Edit Training) to restore the training to Active.

### 2.2 Scheduling a Session & Auto-Notifying Staff (`/schedules`)
1. Open **Schedule / Calendar** and click **Schedule Training**.
2. Choose the **Training Course**, **Scheduled Date**, **Trainer Name**, **Status**, and **Target Audience** (`All Employees`, `Specific Department`, or `Selected Employees`).
3. Keep **Automatically Notify Target Audience via Email** enabled (and select `Gmail`, `Outlook Web`, or `Mail App`) if you want an invitation email draft opened immediately for the selected employees upon saving.
4. Click **Schedule Session**. Enrolled employees are added to `schedule_employees`, `attendance`, and `employee_training_history`, and notifications are recorded.
5. To delete a scheduled session, click **Edit (Pencil)** on the session and click **Delete Schedule** inside the dialog.

### 2.3 Managing Employees & Departments (`/employees`)
1. **Add Employee:** Click **Add Employee**, enter Full Name, unique Email, Department, and Designation (Employee Code `FCxxx` is auto-generated and immutable), and save.
2. **Bulk Import:** Download the `.xlsx` or `.csv` template from **Template**, populate rows (leave Employee Code blank for auto-generation or enter unique `FCxxx` codes without duplicate emails), then use **Import**.
3. **Duplicate Handling:** If existing duplicate emails or `(name + department)` rows exist in the database, a banner and **Duplicate** badge appear; click **Filter Duplicates Only** to review and remove redundant entries.
4. **Departments Tab:** Click the **Edit (Pencil)** icon on a department to rename it, search employees by name/code/email/designation/department to add them to that department, move members to other departments, deactivate/edit members, or delete empty unreferenced departments.

### 2.4 Marking Attendance & Re-scheduling Absent Staff (`/attendance`)
1. Select a session in **Attendance** (attendance can only be marked on or after the session's `Scheduled Date`).
2. Click **Printable PDF** to download a physical sign-off sheet if needed.
3. Click employee cards to toggle `Present` / `Absent`, or use **Mark All Present** / **Mark All Absent**, then click **Save Attendance**.
4. If any employees are **Absent**, click **Re-schedule Absent** to enroll them into a new make-up session or an existing planned session for the same training.

### 2.5 Generating Reports & Individual Summaries (`/reports`)
1. Filter by **Status**, **Training**, **Department**, **Employee**, search box, or date range (`from` / `to`).
2. Click any employee's name to open their **Training Record** modal, where you can export their Excel, CSV, or PDF summary (`PDF Record`) or re-schedule pending/overdue items.
3. Use top-right or table-footer **Excel**, **CSV**, **PDF**, or **Print** buttons to generate formatted audit reports.

---

## 3. Profile Menu & Notification Bell

- **Notification Bell (Top Right):** Displays computed alerts for overdue training records, upcoming sessions (next 14 days), unmarked past attendance, and attached quizzes, with per-session **Mark all read** and **Clear read** (`localStorage` persisted).
- **Profile Avatar (Top Right):** Edit HR profile details (`Full Name`, `Title`, `Department`, `Phone`), upload or capture a profile photo via live webcam (`MediaDevices`), change your Supabase Auth password, or sign out.
