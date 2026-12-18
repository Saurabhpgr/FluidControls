# FluidControl ETMCS — System Architecture & Data Flow

This document describes the verified software architecture, data flows, database schema, and export pipeline of the **Employee Training Management and Compliance System (ETMCS)** as implemented in the repository.

---

## 1. High-Level Architecture

```
+-----------------------------------------------------------------------------+
|                         CLIENT TIER (Browser SPA)                           |
|   React 19.3 + TypeScript ~6.0 + Vite 8.3 + Tailwind CSS 3.4 + Radix UI     |
|   Recharts + jsPDF / jspdf-autotable + SheetJS (xlsx) + Sonner + Lucide     |
|                                                                             |
|  [ Dashboard ]  [ Trainings ]  [ Schedules (List/Calendar) ] [ Employees ]  |
|  [ Attendance ] [ Quizzes   ]  [ Materials ]  [ Emails & Alerts ] [ Reports ]
+--------------------------------------+--------------------------------------+
                                       |
                        HTTPS / PostgREST / Auth / Storage API
                                       |
+--------------------------------------v--------------------------------------+
|                      BACKEND TIER (Supabase Cloud BaaS)                     |
|                                                                             |
|  +--------------------+  +--------------------+  +-----------------------+  |
|  |   Supabase Auth    |  |   PostgREST API    |  |   Supabase Storage    |  |
|  | (Password / Google |  |  (RLS Enforced via |  | (`training-materials` |  |
|  |   OAuth + JWT)     |  |  authenticated)    |  |    50 MB Bucket)      |  |
|  +--------------------+  +--------------------+  +-----------------------+  |
|                                                                             |
|  +-----------------------------------------------------------------------+  |
|  |                  PostgreSQL Database (12 Tables + 3 RPCs)             |  |
|  |  departments | trainings | employees | training_schedules |           |  |
|  |  schedule_employees | attendance | employee_training_history |        |  |
|  |  quizzes | quiz_results | training_materials | notifications |        |  |
|  |  audit_log                                                            |  |
|  +-----------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------+
```

> **Architecture Note:** There is no custom Node/Express backend, `pg_cron` job, or deployed Supabase Edge Function in this repository. Business transactions run either through authenticated PostgREST queries or through PostgreSQL `SECURITY DEFINER` RPCs invoked from the React SPA.

---

## 2. Core Data Flow: Training Lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor HR as HR Administrator
    participant App as React SPA (ETMCS)
    participant Auth as Supabase Auth
    participant DB as PostgreSQL (RLS + RPCs)
    participant Mail as Mail Provider / EmailJS

    HR->>App: Sign in via Email/Password or Google OAuth
    App->>Auth: Authenticate & verify HR allow-list
    HR->>App: Create Training Program (/trainings)
    App->>DB: INSERT INTO trainings
    HR->>App: Schedule Session & Target Audience (/schedules)
    App->>DB: INSERT training_schedules + schedule_employees + attendance + employee_training_history
    App->>DB: INSERT notifications (new_training_assigned)
    App->>Mail: Open Gmail/Outlook/mailto draft (or EmailJS API if configured)
    HR->>App: Download Printable PDF Sheet or Mark Attendance (/attendance)
    App->>DB: RPC mark_attendance_and_update_history() (with client fallback)
    DB->>DB: Update attendance, set completed/pending/overdue, mark prior overdue as rescheduled
    HR->>App: Open Dashboard (/dashboard) or Reports (/reports)
    App->>DB: RPC refresh_overdue_training_statuses() + SELECT compliance tables
```

---

## 3. Verified Database Schema Overview (12 Tables)

| Table | Purpose | Key Constraints & Relationships |
|---|---|---|
| `departments` | Organizational units | `id` PK, `name` UNIQUE NOT NULL |
| `trainings` | Master training catalog & frequencies | `id` PK, `frequency` CHECK (6 values), `is_active`, `scheduled_delete_at` |
| `employees` | Workforce directory | `id` PK, `employee_code` UNIQUE (`^FC[0-9A-Za-z_-]{2,}$`, sequence `employee_code_seq`, immutable trigger), `department_id` FK (`ON DELETE RESTRICT`) |
| `training_schedules` | Scheduled training sessions | `id` PK, `training_id` FK (`RESTRICT`), `department_id` FK (`RESTRICT`), `group_type` & `status` CHECKs |
| `schedule_employees` | Resolved target roster per session | `UNIQUE(schedule_id, employee_id)`, `ON DELETE CASCADE` |
| `attendance` | Attendance marks (`present`/`absent`/`not_marked`) | `UNIQUE(schedule_id, employee_id)`, `ON DELETE CASCADE` |
| `employee_training_history` | Compliance & overdue tracking ledger | `status` CHECK (`completed`, `pending`, `overdue`, `rescheduled`), `UNIQUE(employee_id, schedule_id)` |
| `quizzes` | External Google Form quiz links per schedule | `schedule_id` FK (`ON DELETE CASCADE`) |
| `quiz_results` | Optional quiz scores table (queried by Alerts) | `quiz_id` & `employee_id` FKs (`ON DELETE CASCADE`), `UNIQUE(quiz_id, employee_id)` |
| `training_materials` | Uploaded files & links per training | `training_id` FK (`ON DELETE CASCADE`), `resource_type` CHECK (`pdf`,`video`,`link`,`doc`) |
| `notifications` | Dispatched/queued alert history | `type` & `status` CHECKs, FKs `ON DELETE SET NULL` |
| `audit_log` | Immutable append-only audit table | Protected by `trg_protect_audit_log` (`BEFORE UPDATE OR DELETE`). *Note: `src/lib/audit.ts` is currently disabled as a no-op stub.* |

---

## 4. Document & Export Pipeline

- **Vector PDFs (`src/lib/pdf.ts`):** Uses `jspdf` and `jspdf-autotable` to generate Printable Attendance Sheets (`exportAttendanceSheetPdf`), Compliance Reports (`exportComplianceReportPdf`), and Individual Employee History Summaries (`exportEmployeeHistoryPdf`).
- **Spreadsheet Exports & Imports (`src/lib/excel.ts`):** Uses SheetJS (`xlsx`) for `.xlsx` export, `.xlsx`/`.csv` bulk employee import parsing, and DDE/Formula Injection escaping (`sanitizeCellValue()`).
- **Print Support (`ReportsPage.tsx`, `src/index.css`):** Uses a hidden iframe print renderer on Reports plus `@media print` CSS rules.
