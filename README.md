# Employee Training Management and Compliance System (ETMCS)

**System Name:** FluidControl Employee Training Management & Compliance System (ETMS / ETMCS)  
**Technology Stack:** **React 19.3 + Vite 8.3 + TypeScript ~6.0 + Tailwind CSS 3.4 + Radix UI** and **Supabase Cloud (PostgreSQL, Auth, PostgREST, Storage)**

---

## Key Implemented Modules

1. **Authentication & Security Gatekeeper (`/login`)**
   - Email/Password authentication and Google OAuth via Supabase Auth (`AuthContext.tsx`).
   - Enforces a client-side HR allow-list (`HR_ALLOWED_EMAILS` and `@fluidcontrols.com` / `@fluidcontrol.com` domains) plus automatic sign-out for unauthorized accounts.
2. **Executive Dashboard (`/dashboard`)**
   - Live metrics: Active Trainings, Active Employees, Quarterly Sessions (excluding cancelled), Completion Rate, Overdue Training count, and Upcoming Sessions (next 7 days).
   - Charts via Recharts: Completion Trend (6 Months), Training Participation (Pie), and Department Compliance (Bar).
3. **Training Master (`/trainings`)**
   - Full CRUD with duplicate-name prevention, Status & Frequency filters, Excel export, Activate/Deactivate toggle, and **7-day scheduled deletion** with grace-period restoration (`scheduled_delete_at` with automatic local fallback if the column is not yet migrated).
   - Referenced trainings (linked to schedules or employee training history) are protected against deletion and can be deactivated instead.
4. **Training Schedule & Calendar (`/schedules`)**
   - Dual **List View** and **Month Calendar View** with status filters (`Planned`, `Ongoing`, `Completed`, `Cancelled`).
   - Audience targeting: **All Employees**, **Specific Department**, or **Selected Employees** resolved into `schedule_employees`, `attendance`, and `employee_training_history`.
   - Automatic notification logging (`notifications`) and email invitation draft dispatch (Gmail, Outlook Web, `mailto:` Mail App, or optional EmailJS REST API if env vars are configured).
   - Schedule deletion with cascade warning inside Edit Training Schedule; PDF Attendance Sheet & Excel exports.
5. **Employees & Groups (`/employees`)**
   - Employee directory with unique, immutable sequence-driven codes (`FC101+`, regex `^FC[0-9A-Za-z_-]{2,}$`, protected by PostgreSQL trigger `trg_protect_employee_code`).
   - Duplicate detection and prevention across email and `(name + department)`, plus bulk `.xlsx`/`.csv` templates & import validation.
   - Department management with searchable employee assignment, inter-department moves, activation toggles, and FK-safe deletion.
6. **Attendance Marking (`/attendance`)**
   - Session-based attendance (`Present`, `Absent`, `Not Marked`) with future-date lock, batch **Mark All Present / Absent**, printable PDF sign-off sheets, and Excel export.
   - Calls `mark_attendance_and_update_history` RPC (with a client-side fallback) to update `attendance`, `employee_training_history`, clear prior overdue records on completion, and recalculate schedule status.
   - Supports **Re-schedule Absent** (`RescheduleAbsentModal`) into new make-up or existing planned sessions.
7. **Quizzes & Assessments (`/quizzes`)**
   - Attach, edit, open, and delete external Google Form quiz links per training schedule.
8. **Training Materials (`/materials`)**
   - Upload PDFs, Word documents, PowerPoint slides, images, or videos (up to 50 MB) to the `training-materials` Supabase Storage bucket, or attach external links per training program.
9. **Emails & Alerts (`/emails`)**
   - Session-scoped participant console with audience filters (`All Participants`, `Pending / Absent`, `Present Only`, `Overdue Records`), 5 editable email templates, Mass BCC, individual **Send Alert** dispatch (`Gmail` / `Outlook Web` / `mailto:`), and `notifications` log inserts.
10. **Reports & Analytics (`/reports`)**
    - Multi-filter compliance ledger (`Status`, `Training`, `Department`, `Employee`, search, date range), Employee Training Record drill-down modal, bulk/per-row **Re-schedule Overdue**, vector **PDF**, formula-safe **Excel/CSV**, and browser **Print** exports.

---

## Quick Start

### 1. Prerequisites
- Node.js 18+ (tested on Node.js v26) and npm
- Supabase project (PostgreSQL 15+, Auth, Storage)

### 2. Installation
```bash
git clone https://github.com/Saurabhpgr/FluidControls.git
cd FluidControls
npm install
```

### 3. Environment Configuration
Create `.env.local` in the project root:
```env
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-supabase-anon-key>
```

### 4. Database Setup
Run [`database_setup.sql`](file:///e:/FluidControls/database_setup.sql) in the **Supabase SQL Editor**. The script creates all 12 tables, constraints, sequence/triggers, RPC functions, RLS policies, and the `training-materials` storage bucket without inserting dummy records.

### 5. Run & Verify
```bash
npm run dev                  # Starts Vite dev server at http://localhost:5173
npm run build                # TypeScript check (tsc -b) + Vite production build
npm run check-hardcoding     # Static guard for hardcoded entity branches & mock data
```

---

## Documentation Suite

Complete academic and industry documentation is organized inside [`Employee_Training_Management_System/`](file:///e:/FluidControls/Employee_Training_Management_System) as well as updated technical references in [`docs/`](file:///e:/FluidControls/docs):
- **01_Project_Report/** — `Project_Report.docx`, `Project_Report.pdf`, `SRS.docx`, Architecture & System Diagrams, Screenshots
- **02_SOP/** — `Standard_Operating_Procedure.docx`, `Standard_Operating_Procedure.pdf`, Role-wise Procedures
- **03_Code/** — Organized Frontend, Database (`database_setup.sql`), API & Code Documentation
- **04_Steps_To_Run_Project/** — `Installation_Guide.docx/.pdf`, Environment, Database, Execution & Troubleshooting guides
- **05_User_Manual/** — `User_Manual.docx/.pdf`, `Admin_Manual.docx`, `Employee_Manual.docx` (Tracked Subject & Coordinator Guide), Screenshots
- **06_Additional_Documentation/** — `Testing_Document.docx`, `Test_Cases.xlsx`, `Database_Documentation.docx`, `API_Documentation.docx`, `Deployment_Guide.docx`, `Maintenance_Guide.docx`
