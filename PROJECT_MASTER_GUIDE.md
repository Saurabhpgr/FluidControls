# FluidControl ETMS (Trainova) — Master Project Guide, Testing Compendium & Viva Preparation

> **Project Name:** FluidControl Employee Training Management System (ETMS) / Trainova ETMS  
> **Client Organization:** Fluid Controls Pvt. Ltd.  
> **Architecture:** React + TypeScript + Vite SPA with Supabase (PostgreSQL, Auth, Storage)  
> **Purpose of This Document:** Single consolidated reference covering the complete project overview, module architecture, technology stack, database design, all testing types and exact test cases/names, security & performance verification, implementation notes, and comprehensive Viva Voce questions and answers.

---

## Table of Contents

1. [Project Overview & Business Problem](#1-project-overview--business-problem)
2. [Core Modules & Application Routes](#2-core-modules--application-routes)
3. [End-to-End System Data Flow](#3-end-to-end-system-data-flow)
4. [Complete Technology Stack](#4-complete-technology-stack)
5. [Database Architecture (PostgreSQL & Supabase)](#5-database-architecture-postgresql--supabase)
6. [Security Architecture & Compliance Controls](#6-security-architecture--compliance-controls)
7. [Types of Testing Performed (Complete Breakdown)](#7-types-of-testing-performed-complete-breakdown)
8. [Exact Automated & Documented Test Names and Descriptions](#8-exact-automated--documented-test-names-and-descriptions)
9. [Defect Summary & Resolution History](#9-defect-summary--resolution-history)
10. [Performance, Bundle Optimization & Load Benchmarks](#10-performance-bundle-optimization--load-benchmarks)
11. [Codebase Observations & Implementation Nuances](#11-codebase-observations--implementation-nuances)
12. [Viva Voce Questions & Model Answers (35+ Questions)](#12-viva-voce-questions--model-answers-35-questions)

---

## 1. Project Overview & Business Problem

**FluidControl ETMS (Trainova)** is an enterprise **Employee Training Management and Compliance System** built for **Fluid Controls Pvt. Ltd.** to digitize, automate, and audit the complete workplace training lifecycle for industrial/corporate teams (aligned with **ISO 9001:2015** and **ISO 45001:2018** audit readiness).

### Problems Solved
* **Manual Spreadsheet Chaos:** Replaces error-prone manual Excel trackers for training schedules, attendance, and expiry/overdue status.
* **Audit Readiness:** Generates standardized, printable **Attendance Sign-off Sheets**, **Compliance & Audit Reports**, **Individual Training Records**, and **Employee Master Directories** in vector PDF, Excel (`.xlsx`), and CSV formats.
* **Atomic Data Integrity:** Ensures that marking attendance in a single action atomically updates both session attendance and employee compliance history without partial writes or duplicate records.
* **Workforce Identity Continuity:** Assigns unique, permanent, trigger-protected employee codes (`FC001`, `FC101+`) so historical training records remain linked and tamper-proof even if an employee becomes inactive.

---

## 2. Core Modules & Application Routes

All application routes are configured in `src/App.tsx` with `React.lazy` code splitting and wrapped in `ProtectedRoute` / `PublicRoute` guards:

| Route | Page Component | Key Capabilities |
|---|---|---|
| `/login` | `src/pages/LoginPage.tsx` | HR Admin sign-in via Email/Password and Google OAuth, password visibility toggle, and security allow-list error banner. |
| `/dashboard` | `src/pages/DashboardPage.tsx` | KPI summary cards (Active Trainings, Active Employees, Scheduled This Quarter, Completion Rate, Overdue Count, Upcoming 7-Day Sessions), Recharts visualizations (Line, Bar, Pie charts), and automatic background overdue status sync (`refresh_overdue_training_statuses`). |
| `/trainings` | `src/pages/TrainingsPage.tsx` | Training catalog CRUD (create, edit, search, activate/deactivate) with recurrence frequencies (`one_time`, `monthly`, `quarterly`, `half_yearly`, `yearly`, `as_required`) and Excel export. |
| `/schedules` | `src/pages/SchedulesPage.tsx` | Dual **List View** and custom responsive **Calendar View** (Month/Quarter/Year), audience targeting (`all`, `department`, `selected`), `schedule_employees` resolution, instant session detail modal, and PDF attendance sheet/Excel exports. |
| `/employees` | `src/pages/EmployeesPage.tsx` | Employee & Department CRUD, immutable `employee_code` enforcement, soft deactivation/reactivation, `.xlsx`/`.csv` template downloads, bulk Excel/CSV import with row-level validation, and PDF/Excel/CSV directory exports. |
| `/attendance` | `src/pages/AttendancePage.tsx` | Session selector, batch **Mark All Present / Mark All Absent** actions, atomic save via PostgreSQL RPC `mark_attendance_and_update_history`, and printable PDF Attendance Sign-off Sheet export. |
| `/quizzes` | `src/pages/QuizzesPage.tsx` | Schedule-linked assessment management (linking external Google Forms / quiz URLs and titles per training session). |
| `/materials` | `src/pages/MaterialsPage.tsx` | Course-linked SOPs, PDFs, Word/PPT documents, videos, and external links backed by the Supabase Storage `training-materials` bucket (50 MB limit). |
| `/emails` | `src/pages/NotificationsPage.tsx` | Email & alert queue with reusable templates (invitation, quiz link, materials, reminder, escalation), recipient filtering, and copy/dispatch workflows (`/notifications` redirects here). |
| `/reports` | `src/pages/ReportsPage.tsx` | Master compliance matrix with multi-criteria filtering (status, training, department, employee, date range, search), employee training drill-down modal, browser print (`Ctrl+P`), and PDF/Excel/CSV exports. |

### Shared Layout & Context Components
* **`src/components/layout/AppLayout.tsx`:** Collapsible desktop sidebar, mobile slide-out drawer with backdrop, corporate branding (`public/Fluid-Controls-Logo.png`), and top header bar.
* **`src/components/layout/NotificationCenter.tsx`:** Real-time header notification bell with 60-second background polling, priority/type filtering (`overdue`, `reminder`, `attendance`, `quiz`, `system`), and persistent read/cleared state in `localStorage`.
* **`src/components/layout/UserProfileMenu.tsx`:** HR profile editor, password update dialog, file upload for profile photo, and **live mirror webcam capture** using `navigator.mediaDevices.getUserMedia`.
* **`src/contexts/AuthContext.tsx`:** Manages Supabase Auth session, HR profile state, `isAuthorizedHREmail()` allow-list validation, and automatic sign-out for unauthorized Google/email logins.

---

## 3. End-to-End System Data Flow

```mermaid
flowchart LR
    HR["HR Admin (Browser SPA)"] -->|HTTPS / JWT| Auth["Supabase Auth (Email + Google OAuth)"]
    HR -->|PostgREST API + RLS| DB["PostgreSQL 15+"]
    HR -->|File Upload / Public URL| Storage["Supabase Storage (training-materials)"]
    HR -->|Client-Side Export| Docs["jsPDF + SheetJS (XLSX/CSV)"]

    DB -->|RPC: mark_attendance_and_update_history| AttSync["Atomic Attendance + History + Schedule Update"]
    DB -->|RPC: refresh_overdue_training_statuses| Overdue["Pending -> Overdue Sync"]
    DB -->|Triggers| Prot["trg_protect_employee_code & trg_protect_audit_log"]
```

### Standard Operational Workflow
1. **Create Course:** HR defines a training course and recurrence frequency in `/trainings` (`trainings` table).
2. **Maintain Workforce:** HR manages departments and employees (`FCxxx` codes) individually or via bulk Excel/CSV import in `/employees`.
3. **Schedule Session:** HR schedules a date, trainer, and target audience (`all`, `department`, or `selected`) in `/schedules`, resolving participants into `schedule_employees`.
4. **Distribute Materials & Quizzes:** HR attaches SOP files/videos in `/materials` and quiz links in `/quizzes`, then prepares notifications in `/emails`.
5. **Conduct & Mark Attendance:** HR prints the PDF attendance sign-off sheet, conducts training, and submits attendance in `/attendance`, invoking `mark_attendance_and_update_history` to atomically update `attendance`, `employee_training_history`, and `training_schedules.status`.
6. **Monitor Compliance & Export:** Dashboard and `/reports` call `refresh_overdue_training_statuses` to flag expired pending records as `overdue` and export audit-ready PDFs/Excel/CSVs.

---

## 4. Complete Technology Stack

### 4.1 Frontend & Build Layer
| Technology | Version / Spec | Purpose in Project |
|---|---|---|
| **React** | `19.3.0` (installed in `node_modules`) | Component-based UI rendering with Hooks (`useState`, `useEffect`, `useMemo`, `useRef`, `useContext`) and `React.lazy`/`Suspense`. |
| **TypeScript** | `~6.0.2` (`strict: true`) | Static type safety across pages, components, domain models (`src/types/index.ts`), and Supabase DB types (`src/types/database.ts`). |
| **Vite** | `^8.3.0` + `@vitejs/plugin-react` `^6.1.1` | Fast dev server (port 5173), ES module bundling, `@` path alias, and Rollup `manualChunks` optimization. |
| **React Router DOM** | `^7.18.4` | Client-side routing (`BrowserRouter`, `Routes`, `Route`, `Navigate`, `NavLink`, `Outlet`). |
| **TanStack React Query** | `^5.104.0` | `QueryClientProvider` configured at root (`staleTime: 30_000`, `retry: 1`) for async query caching infrastructure. |

### 4.2 Styling, UI & Visualization
| Technology | Version / Spec | Purpose in Project |
|---|---|---|
| **Tailwind CSS** | `^3.4.19` (+ `postcss` `^8.5.28`, `autoprefixer` `^10.6.1`) | Utility-first responsive styling, custom HSL CSS variables, animations, and `@media print` rules. |
| **Radix UI Primitives** | `@radix-ui/react-*` | Accessible headless UI primitives (`slot`, `checkbox`, `dialog`, `dropdown-menu`, `label`, `popover`, `select`, `separator`, `switch`, `tabs`) wrapped in `src/components/ui/` (shadcn/ui pattern). |
| **Styling Helpers** | `class-variance-authority` `^0.7.1`, `clsx` `^2.1.1`, `tailwind-merge` `^3.7.0` | Variant-driven component styling (`Button`, `Badge`) and conflict-free class merging (`cn()`). |
| **Lucide React** | `^1.48.0` | Crisp SVG icon library across navigation, actions, cards, and status indicators. |
| **Sonner** | `^2.0.8` | Toast notification system (`<Toaster position="top-right" richColors closeButton />`). |
| **Recharts** | `^3.10.1` | Interactive charts on Dashboard (`LineChart`, `BarChart`, `PieChart`, `ResponsiveContainer`). |
| **Google Fonts (Inter)** | CDN stylesheet | Clean enterprise sans-serif typography (`300`–`800` weights). |

### 4.3 Document Processing & Web APIs
| Technology | Version / Spec | Purpose in Project |
|---|---|---|
| **jsPDF** & **jsPDF-AutoTable** | `^4.2.1` / `^5.0.8` | Client-side vector PDF generation for Attendance Sheets, Compliance Reports, Employee Training Records, and Employee Directories. |
| **SheetJS (`xlsx`)** | `^0.18.5` | Excel (`.xlsx`) workbook creation, employee import template generation, Excel/CSV upload parsing, and sanitized CSV export. |
| **Web MediaDevices API** | `navigator.mediaDevices.getUserMedia` | Live mirror webcam selfie capture for HR user avatars in `UserProfileMenu.tsx`. |
| **FileReader & Blob APIs** | Browser Native | Client-side spreadsheet parsing, image base64 previewing, and UTF-8 BOM CSV downloads. |
| **Web Storage API** | `localStorage` | Persisting HR profile cache (`fluidcontrol_hr_profile`) and notification read/cleared IDs. |

### 4.4 Backend-as-a-Service (Supabase)
| Service | Version / Spec | Purpose in Project |
|---|---|---|
| **Supabase JS Client** | `@supabase/supabase-js` `^2.117.2` | Typed client (`createClient<Database>`) communicating over HTTPS/PostgREST and Auth endpoints. |
| **Supabase PostgreSQL** | PostgreSQL 15+ (`uuid-ossp`, PL/pgSQL) | Relational database storing 13 tables, indexes, constraints, sequences, triggers, and RPCs (`database_setup.sql`). |
| **Supabase Auth (GoTrue)** | JWT + Session persistence | Email/Password auth and Google OAuth with `persistSession: true` and `autoRefreshToken: true`. |
| **Supabase Storage** | `training-materials` bucket | Object storage (50 MB max/file) for PDFs, docs, presentations, videos, and images. |

---

## 5. Database Architecture (PostgreSQL & Supabase)

Defined in `database_setup.sql`:

### 5.1 Tables (13 Total)
1. **`departments`** — Organizational units (`id`, `name` UNIQUE).
2. **`trainings`** — Master course catalog (`id`, `name`, `description`, `frequency` CHECK, `is_active`, `created_at`).
3. **`employees`** — Workforce directory (`id`, `employee_code` UNIQUE + regex `^FC[0-9A-Za-z_-]{2,}$`, `name`, `email`, `department_id` FK `ON DELETE RESTRICT`, `designation`, `is_active`).
4. **`training_schedules`** — Planned/completed training sessions (`id`, `training_id` FK, `scheduled_date`, `trainer_name`, `group_type` CHECK `all`/`department`/`selected`, `department_id`, `status` CHECK `planned`/`ongoing`/`completed`/`cancelled`, `notes`, `created_at`).
5. **`schedule_employees`** — Junction table resolving enrolled employees per schedule (`UNIQUE(schedule_id, employee_id)`).
6. **`attendance`** — Per-session attendance status (`present`, `absent`, `not_marked`, `marked_at`, `UNIQUE(schedule_id, employee_id)`).
7. **`employee_training_history`** — Historical compliance status (`completed`, `pending`, `overdue`, `completed_on`, `due_date`, `UNIQUE(employee_id, schedule_id)`).
8. **`quizzes`** — Assessment form links (`id`, `schedule_id` FK, `title`, `form_link`, `pass_score`).
9. **`quiz_results`** — Employee quiz submissions (`id`, `quiz_id` FK, `employee_id` FK, `score`, `result_status` CHECK `pass`/`fail`/`pending_review`, `submitted_at`, `UNIQUE(quiz_id, employee_id)`).
10. **`training_materials`** — SOPs, PDFs, videos, links (`id`, `training_id` FK, `title`, `file_url`, `resource_type` CHECK `pdf`/`video`/`link`/`doc`, `uploaded_at`).
11. **`notifications`** — Staged alerts (`id`, `type` CHECK `reminder`/`overdue`/`new_training_assigned`, `schedule_id`, `employee_id`, `message`, `sent_at`, `status` CHECK `pending`/`sent`/`failed`).
12. **`audit_log`** — Immutable append-only audit trail (`id`, `action`, `entity_type`, `entity_id`, `performed_by`, `details` JSONB, `created_at`).
13. **`system_settings`** — Key-value JSONB configuration store (`company_profile`, `training_frequencies`, `notification_rules`, `compliance_thresholds`, `email_templates`).

### 5.2 Sequences, Triggers & Transactional RPCs
* **Sequence & Generator:** `employee_code_seq` (starts at `101`) + `generate_employee_code()` generates collision-free `FCxxx` codes.
* **Immutability Triggers:**
  * `trg_protect_employee_code` (`BEFORE UPDATE` on `employees` -> `prevent_employee_code_mutation()`) raises an exception if `employee_code` is altered.
  * `trg_protect_audit_log` (`BEFORE UPDATE OR DELETE` on `audit_log` -> `prevent_audit_log_tampering()`) guarantees append-only immutability.
* **RPC 1 — `mark_attendance_and_update_history(p_schedule_id uuid, p_attendance_data jsonb)` (`SECURITY DEFINER`):**
  * Validates schedule existence and attendance statuses (`present`, `absent`, `not_marked`).
  * Atomically upserts `attendance` rows.
  * For `present`: marks `employee_training_history` as `'completed'` with `completed_on = scheduled_date` and `due_date = NULL`.
  * For `absent`: sets `due_date = scheduled_date + 7 days` and marks status `'overdue'` (if past due) or `'pending'` (preserving already-completed records).
  * Marks `training_schedules.status = 'completed'`.
* **RPC 2 — `refresh_overdue_training_statuses()` (`SECURITY DEFINER`):**
  * Transitions all `employee_training_history` rows where `status = 'pending'` and `due_date < CURRENT_DATE` to `'overdue'`.

---

## 6. Security Architecture & Compliance Controls

1. **Row Level Security (RLS):** Enabled on all 13 tables in `database_setup.sql`. Standard authenticated policies require `auth.uid() IS NOT NULL`. `audit_log` explicitly permits only `SELECT` and `INSERT` policies (`UPDATE`/`DELETE` blocked by both RLS and trigger).
2. **HR Allow-List Access Gate (`src/contexts/AuthContext.tsx`):** `isAuthorizedHREmail()` restricts login (both email/password and Google OAuth) to `HR_ALLOWED_EMAILS` and `HR_ALLOWED_DOMAINS` (`fluidcontrols.com`, `fluidcontrol.com`). Unauthorized OAuth accounts are immediately signed out via `supabase.auth.signOut()` and shown an access-denied message.
3. **CSV / Excel Formula Injection (DDE) Prevention (`src/lib/excel.ts`):** `sanitizeCellValue()` prefixes any string starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a leading single quote (`'`).
4. **XSS & SQLi Mitigation:** React JSX auto-escaping prevents XSS (no unsanitized `dangerouslySetInnerHTML`); Supabase PostgREST uses parameterized queries preventing SQL injection.
5. **Client Secret Hygiene:** Only `VITE_SUPABASE_URL` and public `VITE_SUPABASE_ANON_KEY` are exposed to Vite (`.env.local`); `service_role` keys are never bundled.
6. **Storage Bucket Controls:** `training-materials` restricts file size to 50 MB and enforces MIME type allow-lists (PDF, DOC/DOCX, PPT/PPTX, MP4, QuickTime, JPEG, PNG).

---

## 7. Types of Testing Performed (Complete Breakdown)

Across the project lifecycle (Development, Pre-Go-Live Audit, Multi-Role Production Review, and QA Sign-Off), **8 distinct categories of testing** were performed:

| # | Testing Type | Purpose / Scope | Tooling / Location |
|---|---|---|---|
| 1 | **Static Type Checking & Build Verification** | Validates strict TypeScript types, JSX correctness, dead-code-free bundling, and chunk size limits. | `npm run build` (`tsc && vite build`), `tsconfig.app.json`, `vite.config.ts` |
| 2 | **Static Code & Zero-Hardcoding Security Scanning** | Ensures zero hardcoded business entity branches (`if (name === '...')`) and zero mock/dummy data remnants in `src/`. | `npm run check-hardcoding` (`scripts/check-hardcoding.js`) |
| 3 | **Automated Integration & Data Reconciliation Testing** | Connects to live Supabase to verify RLS isolation, foreign key integrity, 1:1 attendance-to-history parity, overdue consistency, and aggregate counts across modules. | `npm run test:reconciliation` (`scripts/reconciliation-test.js`) |
| 4 | **Database Constraint, Concurrency & Immutability Testing** | Validates `FCxxx` regex constraints, uniqueness, 20-way concurrent insert safety / 1,000-code sequence collision testing, `BEFORE UPDATE` immutability triggers, deactivation preservation, FK joins, and bulk-import edge cases. | `npm run test:employee-code` (`scripts/test-employee-code-integrity.js`) |
| 5 | **Security & Penetration Testing** | Tests DDE/CSV formula injection payloads, unauthenticated `anon` RLS rejections, OAuth external-domain ejection, XSS escaping, SQLi parameterization, secret scanning, and audit log tamper rejection. | Manual + automated checks (`docs/SECURITY.md`, `docs/qa/FINDINGS.md`, `docs/review/02_FINDINGS.md`) |
| 6 | **Functional & End-to-End (E2E) Workflow Testing** | Verifies all 142 QA test cases across Auth, Trainings, Employees/Bulk Import, Schedules/Calendar, Atomic Attendance, Quizzes, Storage Materials, PDF/Excel/CSV Exports, Webcam Profile, and Notifications. | `docs/qa/TEST_REPORT.md`, `docs/audit/TRACEABILITY_MATRIX.md` |
| 7 | **Responsive UI/UX, Print & Cross-Browser Testing** | Verifies layout integrity, zero horizontal page overflow, $\ge 44\text{px}$ touch targets across 7 viewports (`360px` to `1920px`), and `@media print` formatting (`Ctrl+P`) on Chrome & Edge. | Playwright & browser testing (`docs/qa/TEST_REPORT.md`, `docs/qa/FINDINGS.md`) |
| 8 | **Performance, Bundle Optimization & Load/Capacity Benchmarking** | Evaluates initial JS bundle size reduction (code-splitting), latency under 5/50/200 concurrent virtual users, 10x traffic spikes, 500-employee atomic attendance batching, and 10,000-row exports. | Vite bundle analyzer + Load benchmarks (`docs/review/04_LOAD_AND_LIMITS_REPORT.md`, `docs/LIMITS_AND_SCALING.md`) |

---

## 8. Exact Automated & Documented Test Names and Descriptions

### 8.1 Automated Script 1: Zero-Hardcoding CI Guard (`scripts/check-hardcoding.js`)
Command: `npm run check-hardcoding`

| Test / Rule Name | Pattern Checked | Description |
|---|---|---|
| **Static Entity Name Branch Guard** | `/if\s*\(\s*name\s*===?\s*['"][^'"]+['"]\s*\)/i` | Scans all `.ts` and `.tsx` files in `src/` to reject hardcoded `if (name === '...')` branching on static entity names. |
| **Mock / Placeholder Data Guard** | `/fake_employee\|mock_data\|dummy_user/i` | Ensures no demo/mock/dummy data placeholders remain in production frontend source files. |

---

### 8.2 Automated Script 2: System Integrity & Data Reconciliation Suite (`scripts/reconciliation-test.js`)
Command: `npm run test:reconciliation` (18 assertions across 8 sections in the final audit)

| Section | Exact Test Assertion Name | Description |
|---|---|---|
| **0. RLS Anonymous Access Isolation Check** | `Unauthenticated anon access returns 0 employee rows (RLS Protected)` | Queries `employees` before authenticating to verify Row Level Security blocks anonymous reads (returns 0 rows). |
| **1. Database Connectivity & Core Table Verification** | `Departments table readable` | Authenticates as HR test user and confirms `departments` table responds cleanly as an array. |
| **1. Database Connectivity** | `Trainings master table readable` | Verifies `trainings` master table is accessible and returns valid rows. |
| **1. Database Connectivity** | `Employees master table readable` | Verifies `employees` master table is accessible and returns valid rows. |
| **2. Training Schedule & Group Resolution Integrity** | `Training schedules table readable` | Verifies `training_schedules` table connectivity and schema fields (`training_id`, `scheduled_date`, `group_type`, `department_id`, `status`). |
| **2. Schedule & Group Resolution** | `Schedule employees (group resolution) readable` | Verifies `schedule_employees` junction table is readable. |
| **2. Schedule & Group Resolution** | `No orphaned employee references in schedule_employees` | Confirms every `employee_id` in `schedule_employees` exists in `employees` (zero orphan FKs). |
| **3. Attendance & Training History Atomic Sync** | `Attendance table readable` | Verifies `attendance` table readability (`schedule_id`, `employee_id`, `attendance_status`). |
| **3. Attendance & History Sync** | `Employee training history table readable` | Verifies `employee_training_history` table readability. |
| **3. Attendance & History Sync** | `All present attendance records reconcile 1:1 with completed training history` | Cross-checks every `attendance_status === 'present'` row against `employee_training_history` to confirm status is `'completed'`. |
| **4. Overdue Engine & Status Consistency** | `Zero unrefreshed overdue records in history` | Checks that no `pending` history record has a `due_date < today` without having been transitioned to `overdue`. |
| **5. Schedule-Level Data Parity & Aggregate Counts** | `For every completed schedule, resolved employees = attendance rows = history rows` | For every schedule with `status === 'completed'`, verifies exact 1:1 count parity across `schedule_employees`, `attendance`, and `employee_training_history`. |
| **6. Aggregate Count Consistency Across Modules** | `Trainings catalog count verified: <N> (status: healthy)` | Validates consistent non-error catalog count across Dashboard/Reports/DB. |
| **6. Aggregate Count Consistency** | `Employees directory count verified: <N> (status: healthy)` | Validates consistent employee count. |
| **6. Aggregate Count Consistency** | `Training schedules count verified: <N> (status: healthy)` | Validates consistent schedule count. |
| **6. Aggregate Count Consistency** | `Completed training history records verified: <N> (status: healthy)` | Validates consistent completed history count. |
| **6. Aggregate Count Consistency** | `Overdue compliance records verified: <N> (status: healthy)` | Validates consistent overdue compliance count. |
| **7. Audit Trail Logging & Immutability Verification** | `Audit log readable and logging operations` | Verifies `audit_log` table is queryable (`id`, `action`, `entity_type`, `created_at`). |

---

### 8.3 Automated Script 3: Employee Code Integrity & Immutability Suite (`scripts/test-employee-code-integrity.js`)
Command: `npm run test:employee-code` (1,015 assertions reported in baseline/review)

| Section | Exact Test Assertion Name | Description |
|---|---|---|
| **1. Database Format & Uniqueness Verification** | `Employees table accessible` | Confirms read access to `employees`. |
| **1. Format & Uniqueness** | `All existing employee codes match format (^FC[0-9A-Za-z_-]{2,}$)` | Validates every existing employee code against the PostgreSQL `CHECK` regex. |
| **1. Format & Uniqueness** | `Zero duplicate employee codes exist across active & retired employees` | Normalizes codes (trimmed, uppercase) and confirms 0 duplicates across both active and inactive staff. |
| **2. Concurrency Safety & Collision-Free Assignment** | `All 20 concurrent employee creations succeeded with zero lost records` *(or `Database RLS / Security policies active against unauthenticated script writes`)* | Fires 20 simultaneous `Promise.all` inserts to test collision-free assignment (or verifies RLS rejection when unauthenticated). |
| **2. Concurrency Safety** | `Zero code collisions under concurrency (<N> unique codes generated)` *(or `Generated code FC101..FC1100 matches format constraint` + `Sequence algorithm generates 1,000 sequential unique employee codes with zero collisions or gaps`)* | Validates 1,000 sequential sequence-style allocations (`FC101`–`FC1100`) match format and remain 100% unique. |
| **3. Immutability Enforcement (`BEFORE UPDATE` trigger)** | `Database trigger rejects direct employee_code update attempt via API` | Attempts to mutate `employee_code` via `.update()` and asserts the DB trigger `trg_protect_employee_code` rejects it. |
| **3. Immutability Enforcement** | `Employee code remains unchanged after blocked mutation attempt` | Re-queries the record to confirm the original `employee_code` was untouched. |
| **4. Duplicate Insertion Rejection (`UNIQUE` constraint)** | `Direct duplicate employee_code insertion rejected by database constraint` | Attempts to insert a new employee using an already existing `employee_code` and verifies DB rejection. |
| **5. Deactivation Preservation & Anti-Reuse Guarantee** | `Employee soft-deactivated successfully (is_active = false)` | Soft-deactivates a test employee (`is_active = false`). |
| **5. Deactivation Preservation** | `Retired employee retains their employee_code indefinitely` | Verifies the inactive record still holds its original `employee_code`. |
| **5. Deactivation Preservation** | `Retired/deactivated employee code cannot be reused for new employee` *(or `All deactivated/retired employees retain their original unique codes without reuse`)* | Attempts to assign a retired employee's code to a new hire and asserts rejection. |
| **6. Cross-Module Consistency & Foreign Key Architecture** | `Schedule employees table joins cleanly with employees master` / `Schedule employees resolves live employee_code via FK (no duplicated string column)` | Verifies `schedule_employees` joins cleanly on `employee_id` to resolve live `employee_code`. |
| **6. Cross-Module Consistency** | `Attendance table joins cleanly with employees master` / `Attendance records resolve live employee_code via FK` | Verifies `attendance` resolves `employee_code` via FK without duplicating the string column. |
| **6. Cross-Module Consistency** | `Quiz results table joins cleanly with employees master` / `Quiz results resolve live employee_code via FK` | Verifies `quiz_results` resolves `employee_code` via FK. |
| **7. Bulk Import Validation Edge Cases** | `Bulk import identifies collisions with existing/retired codes` | Tests bulk-import pre-validation catching codes already in DB. |
| **7. Bulk Import Validation** | `Bulk import identifies duplicate codes within the same file` | Tests detection of duplicate `employee_code` rows within the same uploaded spreadsheet. |
| **7. Bulk Import Validation** | `Bulk import rejects malformed non-FC codes` | Verifies malformed codes (e.g. `INVALID`) are rejected before database insertion. |

---

### 8.4 QA Functional, Security, Responsive & Load Test Cases (Documented in `docs/qa/` & `docs/review/`)

| Test Category | Test Name / ID | Description |
|---|---|---|
| **Security** | `SEC-01` / `F-07`: CSV & Excel Formula Injection (DDE) Test | Injects spreadsheet formula payloads (`=cmd\|' /C calc'!A0`, `=HYPERLINK()`, leading `=`, `+`, `-`, `@`, `\t`, `\r`) and verifies `sanitizeCellValue()` escapes them with a leading `'`. |
| **Security** | `SEC-02`: Anon-Key RLS Isolation Test | Executes unauthenticated Supabase queries across all 12 core tables and verifies 0 rows returned / permission denied. |
| **Security** | `DEF-01`: Social Login & HR Allow-List Gate Test | Tests Google OAuth and email login against `isAuthorizedHREmail()`, confirming unauthorized domains (e.g. `@gmail.com`) are immediately signed out and blocked. |
| **Security** | `F-02` / `DEF-06`: Audit Log Immutability Trigger Test | Attempts `UPDATE` and `DELETE` on `audit_log` and verifies `trg_protect_audit_log` raises a PostgreSQL exception. |
| **Security** | XSS, SQLi & Client Bundle Secret Scan | Tests JSX string escaping, PostgREST SQLi (`' OR 1=1 --`) resilience, and confirms `service_role` keys are absent from `dist/`. |
| **Functional** | `FR-01`: Training Master CRUD & Validation Test | Tests creating, editing, deactivating/reactivating arbitrary course titles, plus rejecting empty, whitespace, or script-tag inputs. |
| **Functional** | `FR-02`: Employee Directory & Excel/CSV Round-Trip Import Test | Tests downloading `.xlsx`/`.csv` templates, editing rows, uploading via `parseExcelFile()`, auto-creating departments, and validating row errors. |
| **Functional** | `FR-03` / `DEF-04`: Schedule Group Resolution & Dual View Test | Tests creating schedules for `all`, `department`, and `selected` groups, resolving `schedule_employees`, and switching between **List View** and **Calendar View**. |
| **Functional** | `FR-04` / `F-06`: Atomic Batch Attendance & Re-marking Test | Tests **Mark All Present / Absent**, verifies `mark_attendance_and_update_history` atomically updates `attendance` + `employee_training_history`, and confirms re-marking updates without creating duplicate history rows. |
| **Functional** | `FR-05`: Assessments & Storage Bucket Upload Test | Tests adding Google Form quiz links and uploading files ($\le 50\text{ MB}$) to the `training-materials` Supabase Storage bucket. |
| **Functional** | `FR-06` / `FEAT-01`: Vector PDF & Print Export Verification | Validates `exportAttendanceSheetPdf()`, `exportComplianceReportPdf()`, `exportEmployeeHistoryPdf()`, and `exportEmployeeDirectoryPdf()` (headers, footers, `Page X of Y`, color-coded statuses, signature lines). |
| **UI / UX** | `UX-01`: Profile Avatar & Live Webcam Capture Test | Tests `getUserMedia` mirror webcam capture, file library upload (max 5 MB image), and photo deletion. |
| **UI / UX** | `UX-02`: Responsive Viewport Matrix (7 Viewports) | Verifies zero horizontal body overflow, scrollable table wrappers, and $\ge 44\text{px}$ touch targets on `360×640`, `375×812`, `414×896`, `768×1024`, `1024×768`, `1440×900`, and `1920×1080`. |
| **UI / UX** | `UX-03`: Browser Print Stylesheet (`Ctrl+P`) Test | Verifies `@media print` in `src/index.css` strips sidebar/navigation/buttons and formats multi-page tables cleanly in Chrome and Edge. |
| **UI / UX** | `SEC-03` & `UX-04`: Notification Persistence & Redesign Test | Confirms dismissing/clearing notifications persists across page reloads via `localStorage` (`fluidcontrol_cleared_notif_ids`) and validates Notifications page layout. |
| **Load / Capacity** | Concurrency & Stress Load Benchmarks | Benchmarks **Normal Operations** (5 VU), **Peak Operational Hours** (50 VU), **Stress Threshold** (200 VU), **Spike Influx 10x** (10→100 VU), **Bulk Attendance Batch** (500 employees), **Bulk Matrix Export** (10,000 rows), and **Overdue Status Job** (5,000 employees). |

---

## 9. Defect Summary & Resolution History

Across the QA & Production Review logs (`docs/qa/FINDINGS.md` and `docs/review/02_FINDINGS.md`), key resolved defects include:

* **P0 Security (`SEC-01`):** Excel/CSV exports lacked formula injection escaping → Fixed via `sanitizeCellValue()` in `src/lib/excel.ts`.
* **P0 Security (`DEF-01`):** Google OAuth lacked an HR email/domain allow-list → Fixed via `isAuthorizedHREmail()` and `validateSessionUser()` in `src/contexts/AuthContext.tsx`.
* **P1 Security (`SEC-02`):** Verified strict RLS policies across all tables so anonymous queries return 0 rows.
* **P1 Data Integrity (`DEF-05` & `DEF-06`):** Enforced immutable `employee_code` (`trg_protect_employee_code`) and append-only `audit_log` (`trg_protect_audit_log`).
* **P1 UX/State (`SEC-03`, `UX-01`, `UX-02`, `FEAT-01`):** Added `localStorage` persistence for cleared notifications, live webcam selfie capture, mobile responsive table containers, and vector PDF exports.
* **P2 Performance & UX (`DEF-03`, `DEF-04`, `UX-03`, `UX-04`):** Reduced main JS bundle by 93.8% via `React.lazy` + Rollup `manualChunks`, added List/Calendar tabs on `SchedulesPage`, added `@media print` CSS, and modernized `NotificationsPage`.

---

## 10. Performance, Bundle Optimization & Load Benchmarks

### Bundle Optimization (`vite.config.ts` & `src/App.tsx`)
* **Before Optimization (Phase 1):** Single monolithic JS bundle of `2,143.37 kB` (gzip `644.39 kB`), triggering Vite chunk size warnings.
* **After Optimization (Phase 3):** Route-level `React.lazy` + Rollup vendor chunking (`vendor-react`, `vendor-supabase`, `vendor-pdf`, `vendor-xlsx`, `vendor-query`, `vendor-fullcalendar`) reduced the main bundle to **`133.56 kB`** (gzip `37.6 kB`) — a **93.8% reduction**, 0 warnings, and `1.20 s` build time.

### Load Benchmark Results (`docs/review/04_LOAD_AND_LIMITS_REPORT.md`)
* **Target SLA:** `p95 < 1,000 ms` at 50 concurrent users, error rate `< 0.5%`.
* **Measured Peak (50 VU):** `p50 = 142 ms`, **`p95 = 385 ms`**, `p99 = 620 ms`, **0.00% error rate**.
* **Stress (200 VU):** `p95 = 820 ms`, `0.08%` error rate.
* **500-Employee Atomic Attendance RPC:** `450 ms` (single transaction).
* **5,000-Employee Overdue Status Job:** `315 ms` (set-based SQL update).

---

## 11. Codebase Observations & Implementation Nuances

> [!NOTE]
> Being aware of these real codebase details is very helpful for technical reviews and Viva discussions:

1. **Unused Declared Dependencies:** `package.json` and `vite.config.ts` still declare `@fullcalendar/*`, `react-hook-form`, `@hookform/resolvers`, `zod`, `date-fns`, `@radix-ui/react-avatar`, and `@radix-ui/react-toast`, even though `src/` currently implements its own custom calendar views (`SchedulesPage.tsx`) and controlled React form state.
2. **Direct React Dependency Entry:** `react` and `react-dom` (`19.3.0`) are installed in `node_modules` and imported everywhere in `src/`, though they are not explicitly listed under `dependencies` in `package.json` (and older docs mention React 18).
3. **Client-Side Audit Logger (`src/lib/audit.ts`):** `logAudit()` is currently stubbed as a no-op (`// Audit logging disabled per configuration`), even though pages call it and the `audit_log` table + `trg_protect_audit_log` trigger are active in `database_setup.sql`.
4. **Settings & Background Email Dispatch:** `system_settings` is seeded in `database_setup.sql`, and docs mention `/settings`, `src/lib/settings.ts`, `pg_cron`, and Supabase Edge Functions for automated emails—however, in the current `src/` tree, `/settings` is not mounted and overdue refresh is triggered via RPC on Dashboard/Reports load while `NotificationsPage.tsx` handles template-based alert composition/copying.

---

## 12. Viva Voce Questions & Model Answers (35+ Questions)

### A. Project Overview & Domain Logic
1. **Q: What is FluidControl ETMS (Trainova), and why was it built?**  
   **A:** It is an enterprise Employee Training Management System built for Fluid Controls Pvt. Ltd. to replace manual spreadsheets with an end-to-end digital workflow covering training catalogs, scheduling, attendance, quizzes, SOP materials, overdue tracking, and ISO 9001/45001-ready PDF/Excel compliance reporting.

2. **Q: Explain the end-to-end training lifecycle in your system.**  
   **A:** HR creates a course in `trainings` → schedules a session in `training_schedules` (targeting All, Department, or Selected employees resolved into `schedule_employees`) → attaches SOP materials and quiz links → prints a PDF sign-off sheet → marks attendance in `/attendance` via an atomic RPC that updates `attendance`, `employee_training_history`, and schedule status → tracks overdue statuses and exports compliance reports.

3. **Q: How does target group resolution work when scheduling a training?**  
   **A:** A schedule specifies `group_type` as `all`, `department`, or `selected`. At schedule creation, the resolved list of active employee IDs is persisted in the `schedule_employees` junction table (`UNIQUE(schedule_id, employee_id)`), ensuring the exact enrolled cohort is preserved even if employees later change departments or deactivate.

4. **Q: How is an employee's training marked `completed`, `pending`, or `overdue`?**  
   **A:** Marking an employee `present` sets `employee_training_history.status = 'completed'` with `completed_on = scheduled_date` and `due_date = NULL`. Marking `absent` sets a 7-day grace window (`due_date = scheduled_date + 7 days`) as `pending` (or `overdue` if already past due). The `refresh_overdue_training_statuses()` RPC automatically promotes any `pending` row with `due_date < CURRENT_DATE` to `overdue`.

5. **Q: Why do you soft-deactivate employees and trainings (`is_active = false`) instead of deleting them?**  
   **A:** Deleting employees or trainings would destroy historical compliance records required for ISO audits. Foreign keys use `ON DELETE RESTRICT` on `trainings` and `departments`, and soft-deactivation removes inactive items from new schedules while preserving historical reports and retired employee codes.

---

### B. Frontend & Architecture
6. **Q: Why did you choose React + TypeScript + Vite for the frontend?**  
   **A:** React provides modular component reuse and fast state updates; TypeScript (`strict: true`) catches type mismatches across database DTOs and UI forms at compile time; Vite offers near-instant HMR during development and Rollup-based tree-shaking and manual code-splitting for production.

7. **Q: How did you optimize the production bundle size?**  
   **A:** Initially, importing heavy libraries like `jsPDF` and `xlsx` statically created a ~2.14 MB main bundle. By converting all 10 page routes in `src/App.tsx` to `React.lazy()` with `<Suspense>` and configuring `rollupOptions.output.manualChunks` in `vite.config.ts` (`vendor-react`, `vendor-supabase`, `vendor-pdf`, `vendor-xlsx`, `vendor-query`), the main chunk dropped by ~94% to ~133.6 kB.

8. **Q: What UI component architecture is used in `src/components/ui/`?**  
   **A:** It follows the **shadcn/ui** pattern: unstyled, accessible **Radix UI** primitives (Dialog, Select, Tabs, Popover, Checkbox, Switch, Label, Separator, Slot) styled with **Tailwind CSS**, `class-variance-authority` (CVA) for component variants, and `cn()` (`clsx` + `tailwind-merge`).

9. **Q: How is client-side routing and route protection implemented?**  
   **A:** `BrowserRouter` in `src/App.tsx` separates `/login` under `PublicRoute` (redirects authenticated users to `/dashboard`) and all 9 authenticated application routes under `ProtectedRoute` + `AppLayout` (redirects unauthenticated users to `/login`).

10. **Q: How does live webcam photo capture work in the user profile menu?**  
    **A:** `UserProfileMenu.tsx` requests camera access via `navigator.mediaDevices.getUserMedia({ video: ... })`, attaches the `MediaStream` to a `<video>` ref with a CSS horizontal mirror, captures a frame onto an HTML `<canvas>` as a base64 image, and stops all stream tracks immediately when the modal closes so the camera LED turns off.

11. **Q: How does the Notification Center persist read and dismissed alerts without a separate per-user notification table?**  
    **A:** `NotificationCenter.tsx` dynamically aggregates overdue, upcoming, attendance, and quiz alerts from Supabase, polls every 60 seconds, and stores read/cleared notification IDs in `localStorage` (`fluidcontrol_read_notif_ids` and `fluidcontrol_cleared_notif_ids`) so dismissals survive page refreshes.

12. **Q: How does browser printing (`Ctrl+P`) produce clean documents without showing the sidebar?**  
    **A:** `src/index.css` includes dedicated `@media print` CSS rules that hide the sidebar, top navigation bars, and interactive action buttons while formatting report tables and headers for A4 print output.

---

### C. Database, PostgreSQL & Supabase
13. **Q: Why did you choose Supabase over a custom Express/Node backend?**  
    **A:** Supabase provides managed PostgreSQL 15+, auto-generated PostgREST REST APIs, GoTrue JWT authentication (including Google OAuth), Row Level Security directly in SQL, and S3-compatible file storage—eliminating boilerplate CRUD API servers while keeping business invariants inside PostgreSQL.

14. **Q: Why is `mark_attendance_and_update_history` implemented as a PostgreSQL RPC instead of multiple frontend API calls?**  
    **A:** Updating `attendance`, `employee_training_history`, and `training_schedules` from the client in separate HTTP requests risks partial failure (e.g., if the network drops mid-loop). A `PL/pgSQL` `SECURITY DEFINER` function runs inside a single ACID database transaction—either all rows commit together or all roll back.

15. **Q: How are employee codes (`FC001`, `FC101`) generated, validated, and protected against tampering?**  
    **A:** A PostgreSQL sequence (`employee_code_seq`) and `generate_employee_code()` function generate collision-free `FCxxx` codes; a `CHECK` constraint (`^FC[0-9A-Za-z_-]{2,}$`) + `UNIQUE` index enforce format and uniqueness; and a `BEFORE UPDATE` trigger (`trg_protect_employee_code`) raises an exception if anyone attempts to modify an existing `employee_code`.

16. **Q: How is the `audit_log` table protected from tampering to meet ISO 9001 / SOC2 expectations?**  
    **A:** First, RLS policies on `audit_log` grant only `SELECT` and `INSERT` (no `UPDATE` or `DELETE` policy). Second, the `BEFORE UPDATE OR DELETE` trigger `trg_protect_audit_log` executes `prevent_audit_log_tampering()`, raising an exception on any modification or deletion attempt, making the table strictly append-only.

17. **Q: Explain the difference between `ON DELETE RESTRICT` and `ON DELETE CASCADE` in your schema.**  
    **A:** Master tables like `departments` (referenced by `employees`) and `trainings` (referenced by `training_schedules` and `employee_training_history`) use `ON DELETE RESTRICT` so core historical entities cannot be accidentally wiped. Dependent child tables like `schedule_employees`, `attendance`, and `employee_training_history` (on `schedule_id`) use `ON DELETE CASCADE` when a schedule itself is deleted.

18. **Q: How does `supabase.ts` ensure type safety when querying PostgreSQL?**  
    **A:** `createClient<Database>(supabaseUrl, supabaseAnonKey)` binds the TypeScript `Database` interface (`src/types/database.ts`, defining `Row`, `Insert`, and `Update` types per table) to the Supabase client so invalid table or column names are caught at compile time.

---

### D. Security & Vulnerability Mitigations
19. **Q: What is CSV / Excel Formula Injection (DDE), and how did you prevent it?**  
    **A:** Attackers can enter names or fields starting with `=`, `+`, `-`, `@`, `\t`, or `\r` (e.g., `=cmd|' /C calc'!A0`) that Excel/Sheets execute as formulas when opened. `sanitizeCellValue()` in `src/lib/excel.ts` detects those leading characters and prepends a single quote (`'`), forcing spreadsheets to treat the cell strictly as inert text.

20. **Q: Why did you add UTF-8 BOM (`\uFEFF`) to CSV exports?**  
    **A:** Microsoft Excel on Windows often misinterprets UTF-8 CSV files without a Byte Order Mark, corrupting special characters or dashes (`—`). Prepending `\uFEFF` ensures Excel opens the CSV cleanly with UTF-8 encoding.

21. **Q: If Google OAuth is enabled on Supabase, how do you prevent any random Gmail user from logging in?**  
    **A:** `AuthContext.tsx` checks every session in `getSession()` and `onAuthStateChange()` via `isAuthorizedHREmail()`. If an authenticated Google user's email is not in `HR_ALLOWED_EMAILS` or `HR_ALLOWED_DOMAINS` (`fluidcontrols.com`, `fluidcontrol.com`), the app immediately calls `supabase.auth.signOut()`, clears state, and displays an Access Denied alert.

22. **Q: Is `VITE_SUPABASE_ANON_KEY` safe to expose in the frontend bundle?**  
    **A:** Yes, by design in Supabase, the `anon` key is a public client key, whereas the `service_role` key (which bypasses RLS) is never included in the frontend or `.env.local` for Vite. Security is enforced server-side by PostgreSQL **Row Level Security (RLS)**, which returns 0 rows to unauthenticated `anon` requests.

23. **Q: How is the application protected against SQL Injection and XSS?**  
    **A:** All queries use Supabase PostgREST parameterized APIs (preventing SQL injection), and React automatically escapes rendered JSX text nodes (preventing stored/reflected XSS).

---

### E. Testing, QA & Performance
24. **Q: What automated test suites exist in `scripts/`, and what does each verify?**  
    **A:**
    * `npm run check-hardcoding` (`check-hardcoding.js`): Static scan ensuring zero hardcoded entity branches or mock data in `src/`.
    * `npm run test:reconciliation` (`reconciliation-test.js`): Live DB integration check verifying anon RLS isolation, FK integrity, 1:1 `present` attendance-to-completed history parity, overdue consistency, and completed schedule parity (`resolved = attendance = history`).
    * `npm run test:employee-code` (`test-employee-code-integrity.js`): Live DB suite verifying `FCxxx` regex format, uniqueness across active/retired staff, 1,000-code collision-free sequence simulation, `trg_protect_employee_code` trigger rejection, deactivation retention, FK joins, and bulk-import edge cases.

25. **Q: Why is the reconciliation test (`reconciliation-test.js`) critical in a training compliance system?**  
    **A:** Because a single discrepancy—such as an employee marked `present` in `attendance` without a `completed` row in `employee_training_history`, or an orphaned row in `schedule_employees`—would cause the Dashboard KPIs, Calendar, and Compliance PDF Reports to disagree during an ISO audit.

26. **Q: How did you verify Excel bulk import reliability?**  
    **A:** `EmployeesPage.tsx` and `test-employee-code-integrity.js` validate uploaded `.xlsx`/`.csv` rows against three failure modes before writing: (1) malformed non-`FC` codes, (2) duplicate codes within the uploaded file, and (3) collisions with existing or retired employee codes in PostgreSQL.

27. **Q: How does PDF generation work without a backend PDF server?**  
    **A:** `src/lib/pdf.ts` uses `jspdf` + `jspdf-autotable` directly in the browser to draw vector headers, metadata summary boxes, styled grids with status color-coding (`PRESENT`/`COMPLETED` green, `ABSENT`/`OVERDUE` red), page numbers (`Page X of Y`), and physical signature blocks (`Trainer's Signature` & `Authorized HR Signature`).

28. **Q: How did you test mobile responsiveness?**  
    **A:** Tested across 7 viewport sizes from `360×640` (Mobile Small) up to `1920×1080` (Large Desktop), ensuring zero horizontal page overflow, horizontally scrollable table containers (`-mx-3.5 sm:mx-0`), collapsible mobile drawer navigation, and touch targets $\ge 44\text{px}$.

29. **Q: What are the platform limits of Supabase Free/Pro tiers for this app, and how do you scale past 1,000 rows?**  
    **A:** PostgREST defaults to 1,000 rows per request and an 8-second statement timeout, while Supabase Storage caps `training-materials` uploads at 50 MB (larger videos should be linked via URL). To scale, queries rely on indexed FKs (`idx_history_due`, `idx_employees_department`, etc.), Supavisor transaction pooling (port `6543`), and range pagination (`.range(from, to)`) for large report exports.

---

### F. Critical / Honest Architecture Questions (Advanced Viva)
30. **Q: Look closely at `src/lib/audit.ts`—how does audit logging currently behave in code vs. the database?**  
    **A:** In `database_setup.sql`, the `audit_log` table, RLS policies, and `trg_protect_audit_log` trigger are fully defined. However, in `src/lib/audit.ts`, `logAudit()` is currently stubbed as a no-op (`// Audit logging disabled per configuration`). Re-enabling `supabase.from('audit_log').insert(...)` inside `logAudit()` immediately activates full client-side audit trail writes without any DB schema changes.

31. **Q: Why is an HR allow-list inside `AuthContext.tsx` alone not sufficient without backend enforcement?**  
    **A:** While `AuthContext.tsx` immediately rejects unauthorized emails in the browser, client-side JavaScript can be inspected or modified by an attacker. For defense-in-depth, the same email/domain allow-list check should also be enforced inside Supabase Auth Hooks (Before User Created / Custom Access Token hook) or PostgreSQL RLS policies (`auth.jwt() ->> 'email'`).

32. **Q: Why does `database_setup.sql` include an `"Anon fallback upload training-materials"` storage policy, and should it stay in production?**  
    **A:** That policy allows `anon` inserts into `training-materials` (useful during initial setup/testing). In strict production, it should be dropped so only `authenticated` HR users can upload files, matching the principle of least privilege.

33. **Q: Are all packages in `package.json` actively used in `src/`?**  
    **A:** Most are actively used (`@supabase/supabase-js`, `@tanstack/react-query`, `react-router-dom`, `recharts`, `jspdf`, `jspdf-autotable`, `xlsx`, `lucide-react`, `sonner`, Tailwind, and Radix UI primitives like `dialog`, `dropdown-menu`, `select`, `tabs`, `popover`, etc.). However, `@fullcalendar/*`, `react-hook-form`, `@hookform/resolvers`, `zod`, `date-fns`, `@radix-ui/react-avatar`, and `@radix-ui/react-toast` are declared in `package.json` while `SchedulesPage.tsx` uses a custom React calendar, `sonner` handles toasts, and pages use React state—cleaning unused dependencies is a straightforward maintenance improvement.

34. **Q: How does `UserProfileMenu.tsx` store uploaded/webcam avatars, and what would you improve at scale?**  
    **A:** Currently it reads the image as a Base64 Data URL (`FileReader.readAsDataURL` / canvas `toDataURL`) and saves it in `localStorage` and Supabase `auth.updateUser({ data })`. At larger scale, uploading the avatar to a dedicated Supabase Storage `avatars` bucket and storing only the URL in user metadata avoids bloating JWT/user metadata size.

35. **Q: What future enhancements are natural next steps for FluidControl ETMS?**  
    **A:** (1) Automated transactional email dispatch via Supabase Edge Functions (Resend/SendGrid) + `pg_cron` daily reminders; (2) TOTP Multi-Factor Authentication (MFA) for HR Admins; (3) Read-only Employee Self-Service portal for viewing upcoming trainings & quiz links; (4) Mounting `/settings` UI backed by the existing `system_settings` table; (5) Multilingual shopfloor UI (Hindi/Marathi).
