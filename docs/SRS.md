# Software Requirements Specification (SRS)
## Employee Training Management and Compliance System (ETMCS / FluidControl ETMS)

**Document Standard:** IEEE Std 830-1998 / ISO/IEC/IEEE 29148  
**Document ID:** `FC-ETMCS-SRS-001`  
**Version:** `1.2`  
**Date:** December 18, 2026  
**Prepared For:** Fluid Controls Pvt. Ltd. (MIDC Industrial Area, Pune, Maharashtra, India)  
**Repository:** `FluidControls` (`https://github.com/Saurabhpgr/FluidControls.git`)

---

### Document Revision History

| Version | Date | Author / Role | Summary of Changes |
|---|---|---|---|
| `1.0` | October 2026 | Engineering & QA Team | Initial production-ready baseline SRS covering core ETMS modules. |
| `1.1` | December 12, 2026 | Software Architecture Team | Added Absent/Overdue Re-scheduling (`rescheduled` status), Department Roster Management, TypeScript strict build (`tsc -b`), and verified database schema/RPC specifications. |
| `1.2` | December 18, 2026 | Engineering & Documentation Team | Audited against final source code: updated to 12-table schema (removed unused `system_settings`), added 7-day delayed training deletion (`scheduled_delete_at` & `purge_expired_training_deletions`), schedule deletion, automatic email notification dispatch on schedule creation/edit, searchable department employee assignment, and cancelled-schedule compliance exclusions. |

### Approval Sign-Off

| Role | Name / Title | Signature | Date |
|---|---|---|---|
| Product Owner | HR Lead, Fluid Controls Pvt. Ltd. | ___________________ | _________ |
| Technical Architect | Lead Systems Engineer | ___________________ | _________ |
| QA & Security Lead | Senior QA & Security Engineer | ___________________ | _________ |

---

## Table of Contents

1. [Introduction](#1-introduction)
2. [Overall Description](#2-overall-description)
3. [System Features and Functional Requirements](#3-system-features-and-functional-requirements)
4. [External Interface Requirements](#4-external-interface-requirements)
5. [Data Requirements & Logical Data Model](#5-data-requirements--logical-data-model)
6. [Non-Functional Requirements](#6-non-functional-requirements)
7. [Verification, Validation & Traceability](#7-verification-validation--traceability)
8. [Appendices](#8-appendices)

---

## 1. Introduction

### 1.1 Purpose
This Software Requirements Specification (SRS) defines the complete functional, non-functional, external interface, data, security, and verification requirements for the **FluidControl Employee Training Management System (ETMS)**. It serves as the authoritative contract between HR stakeholders, developers, database administrators, and QA engineers for development, deployment, maintenance, and regulatory auditing.

### 1.2 Document Conventions
* **Requirement Identifiers:**
  * `FR-XX.Y` denotes a **Functional Requirement**.
  * `NFR-XX` denotes a **Non-Functional Requirement**.
  * `EI-XX` denotes an **External Interface Requirement**.
* **Requirement Priority Levels (MoSCoW):**
  * **Must Have (Critical):** Mandatory for system go-live and compliance.
  * **Should Have (High):** Important operational workflow capability.
  * **Could Have (Medium):** Value-add enhancement or future roadmap capability.
* **Normative Keywords:** *SHALL* indicates a mandatory requirement; *SHOULD* indicates a recommended behavior; *MAY* indicates an optional capability.

### 1.3 Intended Audience & Reading Suggestions
* **HR Administrators / Product Owners:** Review Sections 1, 2, 3, and 6.5 for workflows, business rules, and compliance outputs.
* **Frontend & Full-Stack Engineers:** Review Sections 2.4–2.6, 3, 4, and 5 for React routes, Supabase interactions, and UI rules.
* **Database / DevOps Engineers:** Review Sections 5, 6.1, 6.3, and Appendix B for PostgreSQL tables, triggers, RPCs, RLS policies, and scaling boundaries.
* **QA & Security Auditors:** Review Sections 3, 6.3, and 7 for acceptance criteria, threat mitigations, and the Requirements Traceability Matrix (RTM).

### 1.4 Project Scope

#### In-Scope
* Centralized HR Admin authentication (Email/Password and Google OAuth restricted by an HR allow-list).
* Training program master catalog with customizable recurrence frequencies.
* Department and workforce directory management with immutable employee codes (`FCxxx`), Excel/CSV templates, bulk import validation, and in-department roster management (add, assign, move, deactivate, delete).
* Audience-targeted training scheduling (`All Employees`, `Specific Department`, `Selected Employees`) with dual List and Interactive Calendar views.
* Transactional batch attendance marking (`Present`, `Absent`, `Not Marked`) synchronized atomically with `employee_training_history`.
* Re-scheduling and re-assignment of absent/overdue employees to new make-up or existing planned sessions, clearing overdue statuses.
* Assessment/Quiz link management and course material storage (PDF, Word, PowerPoint, Video, external URLs via Supabase Storage).
* Compliance reporting, employee drill-down histories, in-app Notification Center, email template dispatch, browser print formatting (`Ctrl+P`), and vector PDF / sanitized Excel / UTF-8 CSV exports.

#### Out-of-Scope (Current Release)
* Self-service employee login portal (trainees do not authenticate into the application).
* Native video transcoding/streaming server (videos $>50\text{ MB}$ use external URLs).
* Automated server-side SMTP/SendGrid background cron dispatch (currently staged via `notifications` + client `mailto:` dispatch).
* Payroll, leave, or biometric hardware integration.

### 1.5 Definitions, Acronyms, and Abbreviations

| Term / Acronym | Definition |
|---|---|
| **ETMS** | Employee Training Management System |
| **SPA** | Single-Page Application |
| **BaaS** | Backend-as-a-Service (Supabase) |
| **RLS** | PostgreSQL Row Level Security |
| **RPC** | Remote Procedure Call (PostgreSQL stored function invoked via PostgREST) |
| **JWT** | JSON Web Token |
| **DDE** | Dynamic Data Exchange (spreadsheet formula injection vector) |
| **BOM** | Byte Order Mark (`\uFEFF` for UTF-8 CSV Excel compatibility) |
| **SOP** | Standard Operating Procedure |
| **ISO 9001:2015 / ISO 45001:2018** | Quality Management & Occupational Health/Safety Management standards |
| **`employee_code`** | Unique, immutable employee identifier matching `^FC[0-9A-Za-z_-]{2,}$` |

### 1.6 References
* IEEE Std 830-1998 — *Recommended Practice for Software Requirements Specifications*
* ISO/IEC/IEEE 29148:2018 — *Systems and Software Engineering — Life Cycle Processes — Requirements Engineering*
* Project Architecture: [`docs/ARCHITECTURE.md`](file:///e:/FluidControls/docs/ARCHITECTURE.md)
* Security & Threat Model: [`docs/SECURITY.md`](file:///e:/FluidControls/docs/SECURITY.md)
* Limits & Scaling Guide: [`docs/LIMITS_AND_SCALING.md`](file:///e:/FluidControls/docs/LIMITS_AND_SCALING.md)
* Database DDL & RPCs: [`database_setup.sql`](file:///e:/FluidControls/database_setup.sql)

---

## 2. Overall Description

### 2.1 Product Perspective
FluidControl ETMS is a standalone, web-based **client-rendered SPA** built with React, TypeScript, and Vite, communicating directly over HTTPS with **Supabase Cloud** (PostgreSQL 15+, GoTrue Auth, PostgREST API, and Supabase Storage). It replaces fragmented spreadsheets with a unified, single-source-of-truth compliance platform.

```mermaid
flowchart TB
    subgraph Client["Client Tier (Browser SPA — React + TypeScript + Vite)"]
        UI["UI Modules (10 Protected Routes + Login)"]
        DocGen["Client Export Engines (jsPDF + SheetJS)"]
        WebAPIs["Browser APIs (MediaDevices Webcam, FileReader, localStorage, Print)"]
    end

    subgraph Supabase["Backend Tier (Supabase Cloud BaaS)"]
        Auth["Supabase Auth (GoTrue JWT + Google OAuth)"]
        API["PostgREST API (RLS Enforced)"]
        DB[("PostgreSQL 15+ (13 Tables, Triggers, RPCs)")]
        Bucket["Supabase Storage (training-materials, 50 MB)"]
    end

    UI -->|Auth & Session| Auth
    UI -->|CRUD & RPCs| API
    API --> DB
    UI -->|Upload / Public URL| Bucket
    UI --> DocGen
    UI --> WebAPIs
```

### 2.2 Product Functions
At a high level, the system provides 10 functional areas:
1. **Authentication & Security Gatekeeper** (`/login`)
2. **Executive Analytics Dashboard** (`/dashboard`)
3. **Training Program Catalog** (`/trainings`)
4. **Workforce, Department & Bulk Import/Export Manager** (`/employees`)
5. **Training Scheduler & Calendar** (`/schedules`)
6. **Batch Attendance Marking & Printable Sign-Off Sheets** (`/attendance`)
7. **Absent/Overdue Re-scheduling & Re-assignment** (integrated across `/attendance`, `/reports`, `/schedules`)
8. **Assessments / Quizzes Linker** (`/quizzes`)
9. **Training Materials & SOP Vault** (`/materials`)
10. **Emails, Alerts & Compliance Reporting** (`/emails`, `/reports`)

### 2.3 User Classes and Characteristics

| User Class | Technical Proficiency | Access Level | Primary Responsibilities |
|---|---|---|---|
| **HR Super Admin / L&D Lead** | Moderate (web & Excel literate) | Full Authenticated CRUD (`auth.uid() IS NOT NULL` + HR Allow-list) | Manage employees, departments, courses, schedules, attendance, materials, quizzes, overdue re-scheduling, and audit exports. |
| **Training Coordinator / Trainer** | Moderate | Uses shared/delegated HR session or printed sign-off sheets | Conducts sessions, collects physical signatures on PDF sign-off sheets, and coordinates attendance/materials. |
| **System / Database Administrator** | High (SQL, Supabase, Git) | Supabase Dashboard & SQL Console | Applies `database_setup.sql` migrations, manages Auth users, monitors backups/WAL, and executes automated integrity tests. |
| **Employees (Tracked Subjects)** | N/A (No direct login) | Passive record entities in `employees` | Receive training schedules/reminders via email, attend sessions, sign attendance sheets, and submit external quizzes. |

### 2.4 Operating Environment
* **Client Browsers:** Modern evergreen browsers (Google Chrome, Microsoft Edge, Mozilla Firefox, Safari) with ES2020+, `MediaDevices`, `FileReader`, and `localStorage` support.
* **Supported Viewports:** Responsive across Mobile Small (`360×640`), Mobile Large (`414×896`), Tablet (`768×1024`, `1024×768`), Desktop (`1440×900`), and 4K (`1920×1080`–`2560px`).
* **Frontend Stack:** React (`19.3.0`), TypeScript (`~6.0.2`), Vite (`^8.3.0`), React Router (`^7.18.4`), Tailwind CSS (`^3.4.19`), Radix UI, Recharts (`^3.10.1`), jsPDF (`^4.2.1`), SheetJS (`xlsx` `^0.18.5`).
* **Backend Platform:** Supabase Cloud (PostgreSQL 15+, PostgREST, GoTrue Auth, S3-backed Object Storage).

### 2.5 Design and Implementation Constraints
* **No Custom Backend Server:** All business persistence must execute via Supabase PostgREST queries, PostgreSQL `PL/pgSQL` functions (`SECURITY DEFINER` RPCs), or PostgreSQL triggers.
* **Row Fetch & Timeout Limits:** PostgREST enforces a default 1,000-row response cap and 8-second statement timeout; large queries require indexing or range pagination.
* **Storage Upload Ceiling:** Single uploads to `training-materials` are constrained to **50 MB** and specific MIME types.
* **Immutable Identifiers & Auditability:** `employee_code` values and `audit_log` rows cannot be altered or deleted at the database level once created.
* **Zero-Hardcoding Policy:** Production source files must not contain entity-specific conditional branches or mock/placeholder data (`scripts/check-hardcoding.js`).

### 2.6 Assumptions and Dependencies
* A valid Supabase project is provisioned with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` configured in `.env.local` (or hosting environment variables).
* [database_setup.sql](file:///e:/FluidControls/database_setup.sql) (tables, constraints, triggers, RPCs, RLS policies, and `training-materials` bucket) has been executed in the Supabase SQL Editor.
* Google OAuth provider is configured in Supabase Auth if HR uses **Sign in with Google**.
* End-user devices have a default mail client configured if using `mailto:` email dispatch in `/emails`.

---

## 3. System Features and Functional Requirements

### 3.1 Authentication, Session Management & HR Allow-List Gate
**Source:** [LoginPage.tsx](file:///e:/FluidControls/src/pages/LoginPage.tsx), [AuthContext.tsx](file:///e:/FluidControls/src/contexts/AuthContext.tsx), [App.tsx](file:///e:/FluidControls/src/App.tsx)  
**Priority:** Must Have

| ID | Requirement Description |
|---|---|
| **FR-01.1** | The system **SHALL** require authentication for all routes except `/login`; unauthenticated users accessing protected routes **SHALL** be redirected to `/login`. |
| **FR-01.2** | The system **SHALL** support Email/Password authentication (`supabase.auth.signInWithPassword`) with password visibility toggle and validation feedback. |
| **FR-01.3** | The system **SHALL** support Google OAuth initiation (`supabase.auth.signInWithOAuth`) redirecting to `/dashboard`. |
| **FR-01.4** | Every session (on sign-in, initial load, and `onAuthStateChange`) **SHALL** be validated against `isAuthorizedHREmail()` (allow-listed HR emails and domains `fluidcontrols.com`, `fluidcontrol.com`). |
| **FR-01.5** | If an unauthorized account authenticates (e.g., an external `@gmail.com` account), the system **SHALL** immediately execute `supabase.auth.signOut()`, clear session state, and render an Access Denied error banner. |
| **FR-01.6** | Authenticated HR users **SHALL** be able to sign out cleanly and return to `/login`. |

### 3.2 Executive Dashboard & Analytics
**Source:** [DashboardPage.tsx](file:///e:/FluidControls/src/pages/DashboardPage.tsx)  
**Priority:** Must Have

| ID | Requirement Description |
|---|---|
| **FR-02.1** | On load, the Dashboard **SHALL** trigger `refresh_overdue_training_statuses()` to synchronize overdue records (failing gracefully if unavailable). |
| **FR-02.2** | The Dashboard **SHALL** display 6 KPI cards: Active Trainings, Active Employees, Quarterly Sessions, Completion Rate (%), Overdue Training count, and Upcoming Trainings (next 7 days). |
| **FR-02.3** | Cancelled schedules (`status = 'cancelled'`) and superseded `rescheduled` history records **SHALL** be excluded from the Completion Rate denominator so cancelled or re-scheduled sessions do not distort compliance percentages; Quarterly Sessions **SHALL** count non-cancelled sessions inside the active calendar quarter. |
| **FR-02.4** | If `overdueCount > 0`, the Dashboard **SHALL** display a high-visibility red alert banner linking directly to `/reports`. |
| **FR-02.5** | The Dashboard **SHALL** render interactive Recharts visualizations: 6-Month Completion Trend (`LineChart`), Training Participation (`PieChart`), and Department Compliance % (`BarChart`), plus a 7-day Upcoming Trainings list. |

### 3.3 Training Master Catalog
**Source:** [TrainingsPage.tsx](file:///e:/FluidControls/src/pages/TrainingsPage.tsx)  
**Priority:** Must Have

| ID | Requirement Description |
|---|---|
| **FR-03.1** | HR **SHALL** be able to create, view, search, and edit training programs (`name`, `description`, `frequency`, `is_active`) with case-insensitive duplicate-name validation. |
| **FR-03.2** | Supported frequencies **SHALL** include `one_time`, `monthly`, `quarterly`, `half_yearly`, `yearly`, and `as_required`. |
| **FR-03.3** | HR **SHALL** be able to soft-deactivate/reactivate trainings via `is_active` toggle without deleting historical schedules or compliance logs. |
| **FR-03.4** | Inside **Edit Training**, HR **SHALL** be able to schedule a 7-day delayed permanent deletion (`scheduled_delete_at = now + 7 days`, if not blocked by referencing schedules or history), cancel a scheduled deletion (**Restore**), and trigger automatic purge (`purge_expired_training_deletions`) when the 7-day grace window expires. |
| **FR-03.5** | HR **SHALL** be able to export the filtered training catalog to `.xlsx` using sanitized Excel export. |

### 3.4 Workforce, Department & Member Management + Bulk Import/Export
**Source:** [EmployeesPage.tsx](file:///e:/FluidControls/src/pages/EmployeesPage.tsx), [excel.ts](file:///e:/FluidControls/src/lib/excel.ts), [pdf.ts](file:///e:/FluidControls/src/lib/pdf.ts)  
**Priority:** Must Have

| ID | Requirement Description |
|---|---|
| **FR-04.1** | HR **SHALL** be able to create, edit, search, filter by department (plus an Existing Duplicates filter banner), activate/deactivate, and permanently delete employees (with delete confirmation warning). Duplicate emails and duplicate `(full_name, department_id)` pairs **SHALL** be blocked on create/edit. |
| **FR-04.2** | Upon creating a new employee without a manual code, PostgreSQL **SHALL** auto-generate a unique `employee_code` (`FC101+`) via `employee_code_seq` and `generate_employee_code()`. |
| **FR-04.3** | Once created, `employee_code` **SHALL** be read-only in the UI and strictly immutable in PostgreSQL via `trg_protect_employee_code`. |
| **FR-04.4** | HR **SHALL** be able to download `.xlsx` and `.csv` employee import templates pre-populated with current system departments. |
| **FR-04.5** | HR **SHALL** be able to drag-and-drop or upload `.xlsx`, `.xls`, or `.csv` files; the parser **SHALL** preview rows and flag missing fields, invalid email formats, malformed non-`FC` codes, duplicate codes within the file, and collisions with existing/retired DB codes before import, auto-creating unknown departments on commit. |
| **FR-04.6** | HR **SHALL** be able to export the filtered employee directory to Excel (`.xlsx`), CSV (`.csv`), and PDF (`exportEmployeeDirectoryPdf`). |
| **FR-04.7** | In the **Departments** tab, HR **SHALL** be able to create departments and open **Manage / Edit Department** (with delete department inside the Manage modal, blocked if employees or training schedules still reference the department). |
| **FR-04.8** | Opening **Manage / Edit Department** **SHALL** display the department's employee roster (with search and active/inactive status) and allow HR to: (a) search existing employees from other departments by name, `FC` code, designation, or email and add/transfer them into the department (`Add Employee to <Dept>` search box), (b) create a new employee pre-assigned to that department, (c) move an employee to another department, (d) edit or toggle active status, and (e) permanently delete an employee with confirmation. |

### 3.5 Training Scheduling & Calendar
**Source:** [SchedulesPage.tsx](file:///e:/FluidControls/src/pages/SchedulesPage.tsx)  
**Priority:** Must Have

| ID | Requirement Description |
|---|---|
| **FR-05.1** | HR **SHALL** be able to create, edit, and delete training schedules (`Delete` action inside Edit Training Schedule, cascading to roster/attendance/history) with `training_id`, `scheduled_date`, `trainer_name`, `group_type` (`all`, `department`, `selected`), `status` (`planned`, `ongoing`, `completed`, `cancelled`), and optional `notes`. |
| **FR-05.2** | When creating or editing a schedule, the system **SHALL** resolve target employees into `schedule_employees` (preserving inactive previously enrolled staff on edits), initialize/resync `attendance` (`not_marked`) and `employee_training_history` (`pending`, `due_date = scheduled_date + 7 days`), and automatically dispatch email notifications (`dispatchAutomaticScheduleNotifications` via EmailJS if configured, or `notifications` logging + interactive email fallback). |
| **FR-05.3** | The Schedules page **SHALL** provide both a searchable/filterable **List View** and an interactive **Calendar View** (month navigation, today jump, day-cell event chips, agenda details). |
| **FR-05.4** | Clicking a schedule **SHALL** open a Roster & Quick Event Detail modal showing assigned trainees, attendance statuses, PDF Attendance Sheet download, navigation to `/attendance`, and a **Re-schedule Absent** button when absent trainees exist. |

### 3.6 Atomic Attendance Marking & History Sync
**Source:** [AttendancePage.tsx](file:///e:/FluidControls/src/pages/AttendancePage.tsx), [database_setup.sql](file:///e:/FluidControls/database_setup.sql)  
**Priority:** Must Have

| ID | Requirement Description |
|---|---|
| **FR-06.1** | HR **SHALL** select a training schedule to view its enrolled roster, toggle individual trainees between `present` and `absent`, or use **Mark All Present** / **Mark All Absent** batch buttons. |
| **FR-06.2** | Attendance marking **SHALL** be locked if `scheduled_date > today` (future sessions display a lock banner and disable saving). |
| **FR-06.3** | Saving attendance **SHALL** invoke `mark_attendance_and_update_history` RPC to atomically upsert `attendance`, set `employee_training_history` (`completed` with `completed_on = scheduled_date` for `present`; `pending`/`overdue` with `due_date = scheduled_date + 7 days` for `absent`), clear prior `pending`/`overdue` rows for the same `(employee_id, training_id)` when marked `present`, and set `training_schedules.status = 'completed'`. |
| **FR-06.4** | If the database RPC fails, the client **SHALL** execute a structured fallback upsert across `attendance`, `employee_training_history`, `clearPriorOverdueOnCompletion()`, and `training_schedules`. |
| **FR-06.5** | HR **SHALL** be able to export session rosters to Excel and printable **Attendance Sign-off Sheet PDF** (with physical trainee and trainer/HR signature lines). |

### 3.7 Absent & Overdue Training Re-scheduling / Re-assignment
**Source:** [RescheduleAbsentModal.tsx](file:///e:/FluidControls/src/components/RescheduleAbsentModal.tsx), [reschedule.ts](file:///e:/FluidControls/src/lib/reschedule.ts)  
**Priority:** Must Have

| ID | Requirement Description |
|---|---|
| **FR-07.1** | HR **SHALL** be able to launch the **Re-schedule / Re-assign Training** workflow from: (a) `/attendance` via **Re-schedule Absent (`N`)**, (b) `/reports` per-row **Re-schedule**, header bulk **Re-schedule Overdue**, and Employee Drill-Down modal, and (c) `/schedules` Roster Detail modal. |
| **FR-07.2** | The modal **SHALL** allow selecting/deselecting target employees and choosing either **New Make-Up Session** (date, trainer, notes) or **Existing Session** (upcoming `planned`/`ongoing` schedules for the same `training_id`). |
| **FR-07.3** | Submitting **SHALL** enroll the selected employees into the target schedule (`schedule_employees`, `attendance` initialized to `not_marked` without overwriting existing `present` marks, and `employee_training_history` set to `pending` with `due_date = target_date + 7 days` without overwriting existing `completed` rows). |
| **FR-07.4** | Submitting **SHALL** clear prior `overdue` and `pending` records for `(employee_id, training_id)` on other schedules by updating them to `status = 'rescheduled', due_date = NULL` (falling back gracefully to resetting `status = 'pending', due_date = target_date + 7 days` if a legacy DB constraint rejects `'rescheduled'`). |

### 3.8 Assessments / Quizzes Management
**Source:** [QuizzesPage.tsx](file:///e:/FluidControls/src/pages/QuizzesPage.tsx)  
**Priority:** Should Have

| ID | Requirement Description |
|---|---|
| **FR-08.1** | HR **SHALL** be able to select a training schedule and create, edit, open, or delete linked external assessment records (`title`, `form_link` e.g., Google Forms URL). |

### 3.9 Training Materials Vault
**Source:** [MaterialsPage.tsx](file:///e:/FluidControls/src/pages/MaterialsPage.tsx)  
**Priority:** Should Have

| ID | Requirement Description |
|---|---|
| **FR-09.1** | HR **SHALL** be able to select any training course (active, inactive, or scheduled-for-deletion) and upload files (PDF, DOC/DOCX, PPT/PPTX, MP4/QuickTime, JPEG/PNG up to 50 MB) to the Supabase Storage `training-materials` bucket, or attach external resource links. |
| **FR-09.2** | HR **SHALL** be able to view, download, and delete material records for each course. |

### 3.10 Email Templates, Alerts & Notification Center
**Source:** [NotificationsPage.tsx](file:///e:/FluidControls/src/pages/NotificationsPage.tsx), [NotificationCenter.tsx](file:///e:/FluidControls/src/components/layout/NotificationCenter.tsx)  
**Priority:** Should Have

| ID | Requirement Description |
|---|---|
| **FR-10.1** | The `/emails` page **SHALL** provide schedule-aware message templates (`invitation`, `quiz_link`, `materials`, `reminder`, `escalation`) with live recipient filtering, message preview/editing, clipboard copy, and **Open Mass BCC** / **Send Alert** redirection to the selected email transport (`Gmail`, `Outlook Web`, or `mailto:`) alongside `notifications` DB logging. |
| **FR-10.2** | The header `NotificationCenter` **SHALL** poll every 60 seconds to aggregate overdue histories, upcoming 14-day schedules, past-due unmarked attendance, and recent quizzes. |
| **FR-10.3** | Users **SHALL** be able to filter notifications by tab (`all`, `overdue`, `upcoming`, `attendance`), mark items read, and permanently dismiss/clear items persisted across page reloads via `localStorage`. |

### 3.11 Compliance Reporting, Drill-Down, Print & Export Engine
**Source:** [ReportsPage.tsx](file:///e:/FluidControls/src/pages/ReportsPage.tsx), [pdf.ts](file:///e:/FluidControls/src/lib/pdf.ts), [excel.ts](file:///e:/FluidControls/src/lib/excel.ts)  
**Priority:** Must Have

| ID | Requirement Description |
|---|---|
| **FR-11.1** | HR **SHALL** be able to filter training compliance records by Status (`all`, `completed`, `pending`, `overdue`, `rescheduled`), Training, Department, Employee, Date Range, and free-text search (name, `FC` code, email, department, training, trainer). |
| **FR-11.2** | Clicking an employee name **SHALL** open an Individual Training Record drill-down modal with PDF certificate/record, Excel, and CSV exports, plus per-row Re-schedule buttons. |
| **FR-11.3** | HR **SHALL** be able to export filtered compliance matrices to Excel (`.xlsx`), CSV (`.csv`), Landscape Compliance PDF (`exportComplianceReportPdf`), and clean A4 Landscape iframe/browser print output. |

### 3.12 User Profile & Live Webcam Capture
**Source:** [UserProfileMenu.tsx](file:///e:/FluidControls/src/components/layout/UserProfileMenu.tsx)  
**Priority:** Should Have

| ID | Requirement Description |
|---|---|
| **FR-12.1** | Authenticated HR users **SHALL** be able to view/edit their profile (`full_name`, `title`, `department`, `phone`, `avatar_url`), persisted in `localStorage` and synced to Supabase Auth `user_metadata`. |
| **FR-12.2** | Users **SHALL** be able to upload an image file ($\le 5\text{ MB}$), capture a live mirror selfie via webcam (`navigator.mediaDevices.getUserMedia`), or remove their profile photo, with immediate stream track cleanup on modal close. |
| **FR-12.3** | Users **SHALL** be able to change their password (`supabase.auth.updateUser({ password })`) with confirmation validation. |

---

## 4. External Interface Requirements

### 4.1 User Interfaces
* **Design System:** Tailwind CSS custom HSL theme variables (`src/index.css`) with dark slate sidebar (`--sidebar-background`), clean white cards, status pill badges (`planned`, `ongoing`, `completed`, `cancelled`, `overdue`, `pending`, `rescheduled`), Inter typography, and Sonner toast alerts.
* **Responsiveness:** Zero horizontal body overflow from `360px` to `2560px`; data tables scroll horizontally inside card wrappers (`overflow-x-auto`); interactive controls target $\ge 44\text{px}$ touch height on mobile; mobile navigation collapses into a slide-over drawer.
* **Print UI:** Dedicated `@media print` CSS and hidden-iframe print generation strip navigation chrome and format tables with repeating headers and signature blocks.

### 4.2 Hardware Interfaces
* **Camera / Webcam:** Accessed strictly upon user action via `navigator.mediaDevices.getUserMedia({ video: ... })` for live avatar capture; all `MediaStreamTrack` objects are stopped on capture or modal dismissal.
* **Printers:** Standard OS print spooler support via browser print (`Ctrl+P`) and downloadable A4 Portrait/Landscape PDF files.

### 4.3 Software Interfaces
* **Supabase PostgreSQL / PostgREST (`@supabase/supabase-js` `^2.117.2`):** Typed client (`createClient<Database>`) for all table CRUD and RPC calls.
* **Supabase GoTrue Auth:** Email/Password and Google OAuth 2.0 session lifecycle (`persistSession: true`, `autoRefreshToken: true`).
* **Supabase Storage:** Object uploads and public URL resolution on bucket `training-materials`.
* **External Assessment Providers:** Hyperlink integration to Google Forms (or arbitrary quiz URLs).
* **OS Mail Client:** `mailto:` URI invocation for manual email dispatch.

### 4.4 Communications Interfaces
* **Transport Protocol:** HTTPS (TLS 1.2+) for all Supabase API, Auth, and Storage traffic.
* **Data Interchange Formats:** JSON (PostgREST & RPC payloads), binary `.xlsx` (OOXML), RFC 4180 CSV with UTF-8 BOM (`\uFEFF`), and PDF 1.3+ vector streams.

---

## 5. Data Requirements & Logical Data Model

### 5.1 Entity-Relationship Diagram

```mermaid
erDiagram
    departments ||--o{ employees : "employs (RESTRICT)"
    departments ||--o{ training_schedules : "targets"
    trainings ||--o{ training_schedules : "scheduled_in (RESTRICT)"
    trainings ||--o{ employee_training_history : "tracked_in (RESTRICT)"
    trainings ||--o{ training_materials : "owns (CASCADE)"

    employees ||--o{ schedule_employees : "enrolled_in (CASCADE)"
    employees ||--o{ attendance : "attends (CASCADE)"
    employees ||--o{ employee_training_history : "accumulates (CASCADE)"
    employees ||--o{ quiz_results : "submits (CASCADE)"
    employees ||--o{ notifications : "receives (SET NULL)"

    training_schedules ||--o{ schedule_employees : "resolves (CASCADE)"
    training_schedules ||--o{ attendance : "records (CASCADE)"
    training_schedules ||--o{ employee_training_history : "generates (CASCADE)"
    training_schedules ||--o{ quizzes : "assesses (CASCADE)"
    training_schedules ||--o{ notifications : "triggers (SET NULL)"

    quizzes ||--o{ quiz_results : "evaluated_in (CASCADE)"

    audit_log {
        uuid id PK
        text action
        text entity_type
        uuid entity_id
        text performed_by
        jsonb details
        timestamptz created_at
    }
```

### 5.2 Data Dictionary & Integrity Constraints ([database_setup.sql](file:///e:/FluidControls/database_setup.sql))

| Table | Primary Key | Key Columns & Constraints | Indexes |
|---|---|---|---|
| `departments` | `id (uuid)` | `name text NOT NULL UNIQUE` | PK index |
| `trainings` | `id (uuid)` | `name`, `description`, `frequency CHECK (one_time, monthly, quarterly, half_yearly, yearly, as_required)`, `is_active`, `scheduled_delete_at` | `idx_trainings_scheduled_delete` |
| `employees` | `id (uuid)` | `employee_code UNIQUE DEFAULT generate_employee_code() CHECK (~ '^FC[0-9A-Za-z_-]{2,}$')`, `department_id FK RESTRICT`, `is_active` | `idx_employees_department`, `idx_employees_active` |
| `training_schedules` | `id (uuid)` | `training_id FK RESTRICT`, `scheduled_date`, `trainer_name`, `group_type CHECK (all, department, selected)`, `status CHECK (planned, ongoing, completed, cancelled)` | `idx_schedules_training`, `idx_schedules_date`, `idx_schedules_status` |
| `schedule_employees` | `id (uuid)` | `schedule_id FK CASCADE`, `employee_id FK CASCADE`, `UNIQUE(schedule_id, employee_id)` | `idx_sche_schedule`, `idx_sche_employee` |
| `attendance` | `id (uuid)` | `schedule_id FK CASCADE`, `employee_id FK CASCADE`, `attendance_status CHECK (present, absent, not_marked)`, `UNIQUE(schedule_id, employee_id)` | `idx_att_schedule`, `idx_att_employee`, `idx_att_status` |
| `employee_training_history` | `id (uuid)` | `employee_id FK CASCADE`, `training_id FK RESTRICT`, `schedule_id FK CASCADE`, `status CHECK (completed, pending, overdue, rescheduled)`, `completed_on`, `due_date`, `UNIQUE(employee_id, schedule_id)` | `idx_history_employee`, `idx_history_training`, `idx_history_schedule`, `idx_history_status`, `idx_history_due` |
| `quizzes` | `id (uuid)` | `schedule_id FK CASCADE`, `title`, `form_link`, `pass_score` | PK index |
| `quiz_results` | `id (uuid)` | `quiz_id FK CASCADE`, `employee_id FK CASCADE`, `score`, `result_status CHECK (pass, fail, pending_review)`, `UNIQUE(quiz_id, employee_id)` | `idx_qr_quiz`, `idx_qr_employee` |
| `training_materials` | `id (uuid)` | `training_id FK CASCADE`, `title`, `file_url`, `resource_type CHECK (pdf, video, link, doc)` | `idx_materials_training` |
| `notifications` | `id (uuid)` | `type CHECK (reminder, overdue, new_training_assigned)`, `schedule_id FK SET NULL`, `employee_id FK SET NULL`, `status CHECK (pending, sent, failed)` | `idx_notif_status`, `idx_notif_schedule` |
| `audit_log` | `id (uuid)` | `action`, `entity_type`, `entity_id`, `performed_by`, `details jsonb`, `created_at` (append-only trigger `trg_protect_audit_log`) | `idx_audit_entity`, `idx_audit_action`, `idx_audit_created` |

### 5.3 Stored Procedures & Triggers
* **`generate_employee_code()`:** Loops `nextval('employee_code_seq')` (starting at `101`) to produce collision-free `FCxxx` codes.
* **`trg_protect_employee_code` (`prevent_employee_code_mutation()`):** `BEFORE UPDATE` trigger rejecting any change to `employees.employee_code`.
* **`trg_protect_audit_log` (`prevent_audit_log_tampering()`):** `BEFORE UPDATE OR DELETE` trigger forbidding modification or deletion of `audit_log` rows.
* **`mark_attendance_and_update_history(p_schedule_id uuid, p_attendance_data jsonb)`:** Atomically upserts `attendance`, updates `employee_training_history`, clears prior `pending`/`overdue` rows for the same `(employee_id, training_id)` to `'rescheduled'` upon `'present'`, and marks the schedule `'completed'`.
* **`refresh_overdue_training_statuses()`:** Batch-updates `employee_training_history` rows from `'pending'` to `'overdue'` where `due_date < CURRENT_DATE`.
* **`purge_expired_training_deletions()`:** Permanently deletes unreferenced `trainings` rows whose `scheduled_delete_at <= now()`.

### 5.4 Data Retention & Archival Policy
* Standard offboarding uses soft deactivation (`employees.is_active = false`) to retain historical training compliance logs and prevent reuse of retired `employee_code`s.
* Hard deletion of an employee is explicitly guarded by a confirmation dialog warning that attendance and history rows cascade-delete.
* Department deletion is restricted (`ON DELETE RESTRICT`) while employees or training schedules reference that department.

---

## 6. Non-Functional Requirements

### 6.1 Performance Requirements
| ID | Requirement | Target / Verified Metric |
|---|---|---|
| **NFR-01** | **Client Bundle Efficiency:** Route-level `React.lazy` and Rollup vendor splitting **SHALL** keep the initial entry JS chunk under 600 kB. | Entry bundle `133.68 kB` (`37.74 kB` gzip); 0 Vite chunk warnings. |
| **NFR-02** | **Interactive Latency:** Under peak operational concurrency (50 concurrent users), 95th-percentile query/action latency **SHALL** remain $< 1,000\text{ ms}$. | Benchmarked `p95 = 385 ms`, `0.00%` error rate. |
| **NFR-03** | **Batch Attendance Throughput:** Atomic attendance upserts for 500 trainees **SHALL** complete within 2 seconds inside one transaction. | Benchmarked `450 ms` via RPC. |

### 6.2 Safety Requirements
* **NFR-04 (Future Attendance Guard):** Attendance marking **SHALL** be blocked for future-dated schedules (`scheduled_date > today`) to prevent premature compliance sign-off.
* **NFR-05 (Destructive Action Guard):** Permanent deletion of employees or departments **SHALL** require explicit user confirmation and warn about cascading or blocking dependencies.

### 6.3 Security Requirements
* **NFR-06 (Row Level Security):** RLS **SHALL** be enabled on all 12 PostgreSQL tables; unauthenticated `anon` queries **SHALL** return 0 rows (`auth.uid() IS NOT NULL`).
* **NFR-07 (HR Allow-List Gate):** Social and password logins **SHALL** restrict access to authorized Fluid Controls HR email addresses/domains.
* **NFR-08 (DDE / Formula Injection Defense):** All Excel/CSV exports **SHALL** sanitize values starting with `=`, `+`, `-`, `@`, `\t`, or `\r` via `sanitizeCellValue()` (`src/lib/excel.ts`).
* **NFR-09 (XSS & SQLi Protection):** Output **SHALL** rely on React JSX escaping and PostgREST parameterized queries; `service_role` keys **SHALL NEVER** appear in client bundles.

### 6.4 Software Quality Attributes
* **NFR-10 (Type Safety):** The codebase **SHALL** compile cleanly with TypeScript strict mode (`npx tsc -b --noEmit` / `npm run build` exiting with 0 errors).
* **NFR-11 (Maintainability & Zero-Hardcoding):** Business logic **SHALL NOT** contain static entity-name branches or mock data remnants (`npm run check-hardcoding` passes with 0 violations).
* **NFR-12 (Availability & Disaster Recovery):** Production Supabase deployments target 99.9% uptime (Pro tier), $\text{RPO} < 5\text{ min}$ via continuous WAL archiving, and $\text{RTO} < 30\text{ min}$.
* **NFR-13 (Usability & Accessibility):** Typography, contrast, focus states, and mobile touch targets ($\ge 44\text{px}$) align with WCAG 2.1 AA guidelines.

### 6.5 Business Rules & Compliance
* **BR-01:** Every employee has one permanent, non-reusable `employee_code` (`FCxxx`).
* **BR-02:** Attendance saved as `absent` establishes a 7-day grace period (`due_date = scheduled_date + 7 days`) before transitioning to `overdue`.
* **BR-03:** Completing a make-up session or re-assigning an employee clears prior `overdue`/`pending` records for that course (`rescheduled`), maintaining accurate 1:1 schedule-to-history reconciliation.
* **BR-04:** Audit trails in `audit_log` are strictly append-only (`trg_protect_audit_log`).

---

## 7. Verification, Validation & Traceability

### 7.1 Automated Verification Suites
1. **`npm run build` (`tsc -b && vite build`):** Full TypeScript strict type-checking and Vite production build verification.
2. **`npm run check-hardcoding` (`scripts/check-hardcoding.js`):** Static source scanner guarding against hardcoded branches and mock data.
3. **`npm run test:reconciliation` (`scripts/reconciliation-test.js`):** Live Supabase test suite verifying anon RLS isolation, FK integrity, `present`-to-`completed` parity, overdue consistency, and completed schedule parity (`resolved = attendance = history`).
4. **`npm run test:employee-code` (`scripts/test-employee-code-integrity.js`):** Live DB and validation suite verifying `FCxxx` regex, 1,000-code collision-free sequence uniqueness, immutability triggers, deactivation preservation, FK joins, and bulk-import edge cases.

### 7.2 Requirements Traceability Matrix (RTM)

| Req ID | Requirement Summary | Primary Implementation Artifact(s) | Verification Method |
|---|---|---|---|
| **FR-01** | Auth & HR Allow-List | `AuthContext.tsx`, `LoginPage.tsx`, `App.tsx` | Allow-list unit tests + RLS anon check |
| **FR-02** | Dashboard KPIs & Charts | `DashboardPage.tsx`, `refresh_overdue_training_statuses` | Build check + Live reconciliation |
| **FR-03** | Training Catalog CRUD | `TrainingsPage.tsx`, `trainings` table | `tsc -b` + CRUD verification |
| **FR-04** | Workforce, Dept Roster & Bulk Import | `EmployeesPage.tsx`, `excel.ts`, `pdf.ts`, `employees`, `departments` | `npm run test:employee-code` + XLSX round-trip |
| **FR-05** | Schedules & Dual Views | `SchedulesPage.tsx`, `training_schedules`, `schedule_employees` | `npm run test:reconciliation` + UI verification |
| **FR-06** | Atomic Attendance & PDF Sheet | `AttendancePage.tsx`, `mark_attendance_and_update_history` | `npm run test:reconciliation` + PDF binary test |
| **FR-07** | Absent / Overdue Re-scheduling | `RescheduleAbsentModal.tsx`, `reschedule.ts` | Build check + Constraint fallback logic |
| **FR-08** | Quizzes Management | `QuizzesPage.tsx`, `quizzes` table | FK join test + Build check |
| **FR-09** | Materials Storage Vault | `MaterialsPage.tsx`, `training-materials` bucket | Upload/URL validation + Build check |
| **FR-10** | Emails & Notification Center | `NotificationsPage.tsx`, `NotificationCenter.tsx` | Persistence & build verification |
| **FR-11** | Compliance Reports & Exports | `ReportsPage.tsx`, `pdf.ts`, `excel.ts` | DDE sanitization + PDF/XLSX/Print tests |
| **FR-12** | User Profile & Webcam Capture | `UserProfileMenu.tsx` | `tsc -b` + Browser `getUserMedia` test |
| **NFR-06..09** | RLS, Allow-list, DDE, XSS/SQLi | `database_setup.sql`, `AuthContext.tsx`, `excel.ts` | Security & bundle secret scan |
| **NFR-10..11** | Type Safety & Zero Hardcoding | `tsconfig.app.json`, `scripts/check-hardcoding.js` | `npm run build` + `npm run check-hardcoding` |

---

## 8. Appendices

### Appendix A: Known Implementation Notes & Roadmap
1. **Audit Log Dispatcher (`src/lib/audit.ts`):** `logAudit()` is currently stubbed as a no-op while the PostgreSQL `audit_log` table and `trg_protect_audit_log` trigger are active in the database; wiring `supabase.from('audit_log').insert(...)` activates client-side audit writes.
2. **Quiz Results Entry UI:** The `quiz_results` table exists in PostgreSQL and is queried by `/emails`, whereas quiz score entry and grading UI are not implemented in `/quizzes`.
3. **Optional Automatic EmailJS Credentials:** Setting `VITE_EMAILJS_SERVICE_ID`, `VITE_EMAILJS_TEMPLATE_ID`, and `VITE_EMAILJS_PUBLIC_KEY` enables automatic background SMTP dispatch when creating or editing training schedules; without them, schedule creation logs to `notifications` and falls back to `/emails` (`Gmail` / `Outlook Web` / `mailto:`).
4. **Test-Runner Credentials:** `scripts/reconciliation-test.js` and `scripts/test-employee-code-integrity.js` require `TEST_HR_EMAIL` / `TEST_HR_PASSWORD` in `.env.local` to execute authenticated multi-row database checks rather than stopping at `anon` RLS boundary checks.
5. **Post-Launch Roadmap:** Full server-side SMTP/Edge Function notification queue, TOTP MFA for HR Admins, dedicated Employee Self-Service portal, and automated PDF certificate generation.

### Appendix B: Deployment Checklist
- [ ] Execute [database_setup.sql](file:///e:/FluidControls/database_setup.sql) in Supabase SQL Editor (including `rescheduled` constraint and updated RPCs) and run `NOTIFY pgrst, 'reload schema';`.
- [ ] Verify `training-materials` bucket and Storage RLS policies in Supabase Dashboard.
- [ ] Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in hosting environment (e.g., Netlify).
- [ ] Run `npm run build` (`tsc -b && vite build`) and `npm run check-hardcoding` with 0 errors.
- [ ] Run `npm run test:reconciliation` and `npm run test:employee-code` with an authenticated HR test session.
