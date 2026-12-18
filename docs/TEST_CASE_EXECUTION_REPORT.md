# Software Test Execution & Quality Assurance Report (IEEE 829 Format)
## FluidControl Employee Training Management System (ETMS)

**Document ID:** `FC-ETMS-TER-002`  
**Execution Date:** December 12, 2026  
**Target Build / Commit State:** Current workspace (`e:\FluidControls`, post-Department Roster Management & SRS v1.1)  
**Environment Tested:** Windows / Node.js v26.14.0 / TypeScript ~6.0.2 / Vite 8.3.1 / Live Supabase Cloud (`VITE_SUPABASE_URL`)

---

## 1. Executive Test Summary

| Test Suite / Execution Layer | Command / Script | Total Checks | Passed | Failed | Partial / Scope-Limited | Overall Verdict |
|---|---|---:|---:|---:|---:|---|
| **1. TypeScript Strict Type Check** | `npx tsc -b --noEmit` | 1 | 1 | 0 | 0 | **PASS** |
| **2. Production Build & Code Splitting** | `npm run build` (`tsc -b && vite build`) | 2 | 2 | 0 | 0 | **PASS** |
| **3. Zero-Hardcoding CI Guard** | `npm run check-hardcoding` | 2 | 2 | 0 | 0 | **PASS** |
| **4. Local Unit, Security & Bundle Scan** | `local_unit_tests.mjs` | 31 | 31 | 0 | 0 | **PASS** |
| **5. Production Preview HTTP Smoke Test** | `preview_probe.mjs` (`vite preview`) | 1 | 1 | 0 | 0 | **PASS** |
| **6. Data Reconciliation Suite** | `npm run test:reconciliation` | 18 | 18 | 0 | *(Ran as `anon`; 0 rows visible via RLS)* | **PASS (Anon Scope)** |
| **7. Employee Code Integrity Suite** | `npm run test:employee-code` | 1,015 | 1,015 | 0 | *(DB writes blocked by RLS; fell back to simulation)* | **PASS (Anon/Sim Scope)** |
| **8. Live Supabase Diagnostic Probe** | `live_supabase_probe.mjs` | 17 | 14 | 2 | 1 | **PARTIAL / FINDINGS** |
| **9. Interactive Browser E2E Checks** | *(Manual / Browser UI)* | 5 | 0 | 0 | 5 *(Not executed in CLI run)* | **NOT RUN** |

---

## 2. Master Test Case Register (All Executed & Evaluated Cases)

> **Status Legend:**  
> * **PASS** — Executed completely against current code/environment and verified.  
> * **FAIL** — Executed and failed with an observed error/gap.  
> * **PASS (Anon Scope)** — Script assertion passed, but ran unauthenticated under RLS (`0` rows returned).  
> * **SKIPPED / FALLBACK** — Live DB mutation branch could not execute without auth; fell back to RLS rejection / local simulation.  
> * **NOT RUN** — Requires interactive browser/device hardware session not executed in CLI.

---

### 2.1 Compilation, Build & Static Code Quality Tests

| Test ID | Test Category | Test Case Name | Procedure / Input | Expected Result | Actual Observed Output | Status |
|---|---|---|---|---|---|---|
| **TC-BLD-01** | Static Type Check | Full Project TypeScript Check | Run `npx tsc -b --noEmit` across `tsconfig.app.json` and `tsconfig.node.json`. | Exit code `0` with zero TypeScript errors. | Exited with code `0`; zero errors across all `.ts`/`.tsx` files. | **PASS** |
| **TC-BLD-02** | Production Build | Vite Production Bundle & Code Splitting | Run `npm run build` (`tsc -b && vite build`). | Clean `dist/` build with no chunk warnings. | `2866` modules transformed in `3.16 s`; entry chunk `index-t8iGVgOK.js` = `133.68 kB` (`37.74 kB` gzip). | **PASS** |
| **TC-BLD-03** | Bundle Chunking | Lazy Route & Modal Chunk Emission | Inspect `dist/assets/` for all 10 page chunks + `RescheduleAbsentModal`. | Separate JS chunks emitted for every lazy route & modal. | All 11 chunks present (`LoginPage`, `DashboardPage`, `TrainingsPage`, `SchedulesPage`, `EmployeesPage`, `AttendancePage`, `QuizzesPage`, `MaterialsPage`, `ReportsPage`, `NotificationsPage`, `RescheduleAbsentModal`). | **PASS** |
| **TC-BLD-04** | Build Serving | Production Preview HTTP Smoke Test | Serve `dist/` via `vite preview` on `127.0.0.1:4179` and GET `/`. | `HTTP 200` returning HTML with `<div id="root">`. | `PREVIEW_HTTP_STATUS: 200`, `HTML_LEN: 1302`, `HAS_ROOT: true`. | **PASS** |
| **TC-STA-01** | Zero-Hardcoding | Static Entity Branch Guard | `scripts/check-hardcoding.js` scans `src/` for `if (name === '...')`. | `0` hardcoded entity-name branches found. | `0` violations found across all `.ts`/`.tsx` files. | **PASS** |
| **TC-STA-02** | Zero-Hardcoding | Mock / Placeholder Remnant Guard | `scripts/check-hardcoding.js` scans `src/` for `fake_employee\|mock_data\|dummy_user`. | `0` mock/dummy remnants found. | `0` violations found (`0 hardcoding violations found across all source files`). | **PASS** |

---

### 2.2 Security & Access Control Tests

| Test ID | Test Category | Test Case Name | Procedure / Input | Expected Result | Actual Observed Output | Status |
|---|---|---|---|---|---|---|
| **TC-SEC-01** | Injection Defense | DDE Escaping — `=cmd\|' /C calc'!A0` | Pass `=cmd\|' /C calc'!A0` through `sanitizeCellValue()`. | Prefixed with leading `'` (`'=cmd...`). | Returned `"'=cmd\|' /C calc'!A0"`. | **PASS** |
| **TC-SEC-02** | Injection Defense | DDE Escaping — `=HYPERLINK(...)` | Pass `=HYPERLINK("http://evil.com","Click")`. | Prefixed with leading `'`. | Returned `"'=HYPERLINK(...)"`. | **PASS** |
| **TC-SEC-03** | Injection Defense | DDE Escaping — Leading `+` Formula | Pass `+1+1`. | Prefixed with leading `'`. | Returned `"'+1+1"`. | **PASS** |
| **TC-SEC-04** | Injection Defense | DDE Escaping — Leading `-` Formula | Pass `-2+3`. | Prefixed with leading `'`. | Returned `"'-2+3"`. | **PASS** |
| **TC-SEC-05** | Injection Defense | DDE Escaping — Leading `@` Formula | Pass `@SUM(1+1)*cmd`. | Prefixed with leading `'`. | Returned `"'@SUM(1+1)*cmd"`. | **PASS** |
| **TC-SEC-06** | Injection Defense | DDE Escaping — Leading Tab (`\t`) | Pass `\t=1+1`. | Prefixed with leading `'`. | Returned `"'\t=1+1"`. | **PASS** |
| **TC-SEC-07** | Injection Defense | DDE Escaping — Leading CR (`\r`) | Pass `\r=1+1`. | Prefixed with leading `'`. | Returned `"'\r=1+1"`. | **PASS** |
| **TC-SEC-08** | Injection Defense | Safe String Preservation | Pass normal name `Rajesh Kumar`. | Returned unchanged without leading quote. | Returned `"Rajesh Kumar"`. | **PASS** |
| **TC-SEC-09** | Auth Allow-List | AuthContext Gatekeeper Presence Check | Inspect `src/contexts/AuthContext.tsx` for `isAuthorizedHREmail` & `signOut()`. | Allow-list check and auto-signOut implemented. | Both `isAuthorizedHREmail` and `supabase.auth.signOut()` verified present. | **PASS** |
| **TC-SEC-10** | Auth Allow-List | Official Domain Acceptance (`@fluidcontrols.com`) | Call `isAuthorizedHREmail('hr@fluidcontrols.com')`. | Returns `true`. | Returned `true`. | **PASS** |
| **TC-SEC-11** | Auth Allow-List | Case & Whitespace Normalization (`@fluidcontrol.com`) | Call `isAuthorizedHREmail('  ADMIN@FluidControl.com ')`. | Returns `true`. | Returned `true`. | **PASS** |
| **TC-SEC-12** | Auth Allow-List | External Gmail Rejection | Call `isAuthorizedHREmail('attacker@gmail.com')`. | Returns `false`. | Returned `false`. | **PASS** |
| **TC-SEC-13** | Auth Allow-List | Lookalike Spoof Domain Rejection | Call `isAuthorizedHREmail('user@fluidcontrols.com.evil.com')`. | Returns `false`. | Returned `false`. | **PASS** |
| **TC-SEC-14** | Auth Allow-List | Empty & Null Email Rejection | Call `isAuthorizedHREmail('')` and `isAuthorizedHREmail(null)`. | Returns `false` for both. | Returned `false` for both. | **PASS** |
| **TC-SEC-15** | Secret Hygiene | Client Bundle `service_role` Scan | Regex scan all `dist/assets/*.js` files for `service_role\|SUPABASE_SERVICE_ROLE`. | `0` matches across `29` asset files. | `0` secret patterns found in `dist/assets/`. | **PASS** |
| **TC-SEC-16** | Database RLS | Anon Read Isolation (`employees`) | Query `employees` via `anon` key without session. | Returns `0` rows (RLS blocks unauthenticated read). | Returned `0` rows (`visible_count=0`). | **PASS** |
| **TC-SEC-17** | Database RLS | Anon Write Isolation (`employees`) | Attempt `INSERT` into `employees` without HR session. | Rejected by PostgreSQL RLS policy. | Rejected: `new row violates row-level security policy for table "employees"`. | **PASS** |

---

### 2.3 Document & Spreadsheet Generation Tests (Excel / CSV / PDF)

| Test ID | Test Category | Test Case Name | Procedure / Input | Expected Result | Actual Observed Output | Status |
|---|---|---|---|---|---|---|
| **TC-DOC-01** | Excel Export | SheetJS `.xlsx` Workbook Generation | Build workbook with `XLSX.utils.json_to_sheet` + `XLSX.write`. | Valid `.xlsx` binary buffer (`> 500` bytes). | Generated valid buffer (`16,192` bytes). | **PASS** |
| **TC-DOC-02** | Excel Import | SheetJS `.xlsx` Round-Trip Parsing | Read generated buffer back with `XLSX.read` + `sheet_to_json`. | Parses 2 rows accurately with `FC101` intact. | Parsed `2` rows; row 0 `Employee Code === 'FC101'`. | **PASS** |
| **TC-DOC-03** | Excel Security | Escaped Payload Persistence in `.xlsx` | Verify sanitized cell `=1+1` inside parsed workbook. | Cell value stays escaped as `'=1+1`. | Parsed cell value confirmed as `"'=1+1"`. | **PASS** |
| **TC-DOC-04** | PDF Engine | Vector PDF Generation (`jsPDF` + `AutoTable`) | Render FluidControl header + sample roster table via `jsPDF` & `autoTable`. | Valid PDF binary starting with `%PDF-`. | Generated `4,965`-byte binary with ASCII header `%PDF-`. | **PASS** |

---

### 2.4 Data Reconciliation & Cross-Module Parity Tests (`npm run test:reconciliation`)

> **Important Scope Note:** Because `admin@fluidcontrol.com` / `password123` failed authentication in Supabase Auth (`TC-LIVE-01`), `reconciliation-test.js` executed under the `anon` role where RLS returned `0` rows. Thus assertions passed on schema connectivity and anon isolation, but **did not evaluate populated live rows**.

| Test ID | Test Category | Test Case Name | Expected Result | Actual Observed Output | Status |
|---|---|---|---|---|---|
| **TC-REC-01** | RLS Isolation | `Unauthenticated anon access returns 0 employee rows (RLS Protected)` | `0` rows returned to `anon`. | `0` rows returned. | **PASS** |
| **TC-REC-02** | DB Connectivity | `Departments table readable` | Query returns valid array, no schema error. | Array returned (`0` rows under anon RLS). | **PASS (Anon Scope)** |
| **TC-REC-03** | DB Connectivity | `Trainings master table readable` | Query returns valid array, no schema error. | Array returned (`0` rows under anon RLS). | **PASS (Anon Scope)** |
| **TC-REC-04** | DB Connectivity | `Employees master table readable` | Query returns valid array, no schema error. | Array returned (`0` rows under anon RLS). | **PASS (Anon Scope)** |
| **TC-REC-05** | Schedule Integrity | `Training schedules table readable` | Query returns valid array, no schema error. | Array returned (`0` rows under anon RLS). | **PASS (Anon Scope)** |
| **TC-REC-06** | Schedule Integrity | `Schedule employees (group resolution) readable` | Query returns valid array, no schema error. | Array returned (`0` rows under anon RLS). | **PASS (Anon Scope)** |
| **TC-REC-07** | FK Integrity | `No orphaned employee references in schedule_employees` | `0` orphan `employee_id` references. | `0` orphans (`0` rows visible under anon RLS). | **PASS (Anon Scope)** |
| **TC-REC-08** | Attendance Sync | `Attendance table readable` | Query returns valid array, no schema error. | Array returned (`0` rows under anon RLS). | **PASS (Anon Scope)** |
| **TC-REC-09** | History Sync | `Employee training history table readable` | Query returns valid array, no schema error. | Array returned (`0` rows under anon RLS). | **PASS (Anon Scope)** |
| **TC-REC-10** | Atomic Parity | `All present attendance records reconcile 1:1 with completed training history` | `0` mismatches between `present` and `completed`. | `0` mismatches (`0` rows visible under anon RLS). | **PASS (Anon Scope)** |
| **TC-REC-11** | Overdue Engine | `Zero unrefreshed overdue records in history` | `0` `pending` rows with `due_date < today`. | `0` unrefreshed rows (`0` rows visible under anon RLS). | **PASS (Anon Scope)** |
| **TC-REC-12** | Schedule Parity | `For every completed schedule, resolved employees = attendance rows = history rows` | `0` discrepant completed schedules. | `0` discrepancies (`0` schedules visible under anon RLS). | **PASS (Anon Scope)** |
| **TC-REC-13** | Module Counts | `Trainings catalog count verified` | Non-error count returned. | Count verified (`0` under anon RLS). | **PASS (Anon Scope)** |
| **TC-REC-14** | Module Counts | `Employees directory count verified` | Non-error count returned. | Count verified (`0` under anon RLS). | **PASS (Anon Scope)** |
| **TC-REC-15** | Module Counts | `Training schedules count verified` | Non-error count returned. | Count verified (`0` under anon RLS). | **PASS (Anon Scope)** |
| **TC-REC-16** | Module Counts | `Completed training history records verified` | Non-error count returned. | Count verified (`0` under anon RLS). | **PASS (Anon Scope)** |
| **TC-REC-17** | Module Counts | `Overdue compliance records verified` | Non-error count returned. | Count verified (`0` under anon RLS). | **PASS (Anon Scope)** |
| **TC-REC-18** | Audit Trail | `Audit log readable and logging operations` | `audit_log` query succeeds without error. | Array returned (`0` rows under anon RLS). | **PASS (Anon Scope)** |

---

### 2.5 Employee Code Integrity, Concurrency & Immutability Tests (`npm run test:employee-code`)

| Test ID | Test Category | Test Case Name | Expected Result | Actual Observed Output | Status |
|---|---|---|---|---|---|
| **TC-EMP-01** | Schema Access | `Employees table accessible` | Table responds cleanly as array. | Accessible (`0` rows under anon RLS). | **PASS (Anon Scope)** |
| **TC-EMP-02** | Format Regex | `All existing employee codes match format (^FC[0-9A-Za-z_-]{2,}$)` | 100% match regex. | Passed (`0` rows under anon RLS). | **PASS (Anon Scope)** |
| **TC-EMP-03** | Uniqueness | `Zero duplicate employee codes exist across active & retired employees` | `0` duplicates. | Passed (`0` rows under anon RLS). | **PASS (Anon Scope)** |
| **TC-EMP-04** | Concurrency & RLS | `20 simultaneous employee creations / RLS write protection` | With auth: 20 collision-free inserts; without auth: RLS rejects writes. | RLS rejected unauthenticated insert (`new row violates row-level security policy`). | **PASS (RLS Guard)** |
| **TC-EMP-05** | Sequence Algorithm | `Generated code FC101..FC1100 matches format & 1,000 sequential unique codes` | All `1,000` simulated codes match regex with zero collisions/gaps. | `1,001` assertions passed (`FC101`–`FC1100` + uniqueness). | **PASS (Simulated)** |
| **TC-EMP-06** | Immutability Trigger | `Live BEFORE UPDATE trigger trg_protect_employee_code blocks mutation` | Authenticated `.update({ employee_code })` raises DB exception. | Skipped because `successfulInserts` and `existingEmployees` were empty under anon RLS. | **SKIPPED (Needs Auth)** |
| **TC-EMP-07** | Unique Constraint | `Live duplicate employee_code insert rejected` | Authenticated duplicate insert raises unique violation. | Skipped because `existingEmployees` was empty under anon RLS. | **SKIPPED (Needs Auth)** |
| **TC-EMP-08** | Anti-Reuse | `All deactivated/retired employees retain original unique codes without reuse` | Inactive records retain unique codes. | Passed (`0` inactive rows visible under anon RLS; live deactivation write skipped). | **PASS (Anon Scope)** |
| **TC-EMP-09** | FK Join Check | `Schedule employees table joins cleanly & resolves live employee_code via FK` | PostgREST join `employees(id, employee_code, name)` succeeds. | Join query succeeded (`0` rows under anon RLS). | **PASS (Anon Scope)** |
| **TC-EMP-10** | FK Join Check | `Attendance table joins cleanly & resolves live employee_code via FK` | PostgREST join `employees(id, employee_code, name)` succeeds. | Join query succeeded (`0` rows under anon RLS). | **PASS (Anon Scope)** |
| **TC-EMP-11** | FK Join Check | `Quiz results table joins cleanly & resolves live employee_code via FK` | PostgREST join `employees(id, employee_code, name)` succeeds. | Join query succeeded (`0` rows under anon RLS). | **PASS (Anon Scope)** |
| **TC-EMP-12** | Bulk Import Validation | `Bulk import identifies collisions with existing/retired codes` | Flags `FC001` as `Existing/Retired Collision`. | Flagged accurately. | **PASS** |
| **TC-EMP-13** | Bulk Import Validation | `Bulk import identifies duplicate codes within the same file` | Flags duplicate `FC999888` as `Duplicate in File`. | Flagged accurately. | **PASS** |
| **TC-EMP-14** | Bulk Import Validation | `Bulk import rejects malformed non-FC codes` | Flags `INVALID` as `Invalid Format`. | Flagged accurately. | **PASS** |

---

### 2.6 Live Supabase Backend Infrastructure Probe (`live_supabase_probe.mjs`)

| Test ID | Test Category | Target Object / Endpoint | Expected Result | Actual Observed Output | Status |
|---|---|---|---|---|---|
| **TC-LIVE-01** | Auth Test Account | `supabase.auth.signInWithPassword('admin@fluidcontrol.com', 'password123')` | Authenticated HR test session established. | `FAILED (Invalid login credentials)` — test user not active in Supabase Auth. | **FAIL** |
| **TC-LIVE-02** | Schema / Tables | All 12 active tables (`departments`, `trainings`, `employees`, `training_schedules`, `schedule_employees`, `attendance`, `employee_training_history`, `quizzes`, `quiz_results`, `training_materials`, `notifications`, `audit_log`) | All 12 tables exist in PostgREST and enforce RLS (`visible_count=0` to anon). | All active tables responded `OK (visible_count=0)`. *(Historical 2026-12-12 run included legacy `system_settings` before schema cleanup.)* | **PASS** |
| **TC-LIVE-03** | RPC Overdue Sync | `supabase.rpc('refresh_overdue_training_statuses')` | Function executes and returns JSON summary. | `ERROR (PGRST202: Could not find the function public.refresh_overdue_training_statuses without parameters in the schema cache)`. | **FAIL** |
| **TC-LIVE-04** | RPC Attendance Sync | `supabase.rpc('mark_attendance_and_update_history', { p_schedule_id: null, p_attendance_data: [] })` | Function exists and rejects `null` `p_schedule_id` (`'schedule_id is required'`). | Returned `OK` without throwing exception — indicates live DB has an older RPC definition. | **PARTIAL / OUTDATED RPC** |
| **TC-LIVE-05** | Storage Bucket | `supabase.storage.listBuckets()` (`training-materials`) | Bucket configured (note: anon key cannot list private buckets unless policy permits). | Returned `[]` under `anon` key. | **NOT VERIFIED (Anon Scope)** |

---

### 2.7 Interactive UI / Browser End-to-End Tests (Scope Requiring Manual / Playwright Browser Run)

| Test ID | Test Category | Test Case Name | Verification Notes | Status |
|---|---|---|---|---|
| **TC-UI-01** | Browser UI / Auth | Interactive Google OAuth & Protected Route Redirect | Code logic verified (`AuthContext.tsx` + `App.tsx`); live OAuth popup requires real browser session. | **NOT RUN** |
| **TC-UI-02** | Browser UI / Dept Roster | Department Management (`Add New`, `Assign Existing`, `Move`, `Delete Dept/Emp`) | Compiled & bundled cleanly in `EmployeesPage-BVfzIT18.js`; live UI click-through requires authenticated browser. | **NOT RUN** |
| **TC-UI-03** | Browser UI / Reschedule | Absent/Overdue Re-schedule Modal across `/attendance`, `/reports`, `/schedules` | Compiled & bundled cleanly in `RescheduleAbsentModal-CIptJ0LS.js`; live click-through requires authenticated browser. | **NOT RUN** |
| **TC-UI-04** | Hardware API | Live Webcam Mirror Selfie Capture (`navigator.mediaDevices.getUserMedia`) | Requires physical camera permission in browser. | **NOT RUN** |
| **TC-UI-05** | Print & Responsive | `@media print` (`Ctrl+P`) & 360px–1920px Viewport Inspection | CSS rules present in `src/index.css`; visual rendering requires browser. | **NOT RUN** |

---

## 3. Summary of Failures & Action Items

| Finding ID | Failed / Partial Test(s) | Root Cause | Remediation |
|---|---|---|---|
| **GAP-01** | `TC-LIVE-01`, `TC-EMP-06`, `TC-EMP-07`, `TC-REC-02..18` (authenticated scope) | Test credentials (`admin@fluidcontrol.com` / `password123`) are not provisioned in live Supabase Auth, causing scripts to fall back to `anon`. | Provision an HR QA user in Supabase Auth (or pass `TEST_HR_EMAIL` / `TEST_HR_PASSWORD` via `.env.local`) and re-run `npm run test:reconciliation` and `npm run test:employee-code`. |
| **GAP-02** | `TC-LIVE-03`, `TC-LIVE-04` | Live Supabase instance has not been updated with the latest [database_setup.sql](file:///e:/FluidControls/database_setup.sql) (`refresh_overdue_training_statuses()`, updated `mark_attendance_and_update_history()`, and `'rescheduled'` status constraint). | Execute the SQL migration block from [database_setup.sql](file:///e:/FluidControls/database_setup.sql) in Supabase SQL Editor and run `NOTIFY pgrst, 'reload schema';`. |
| **GAP-03** | `TC-UI-01` – `TC-UI-05` | Interactive browser, OAuth popup, print preview, and webcam hardware tests cannot be executed from a headless CLI test run. | Sign into the deployed/local app in Chrome/Edge to smoke-test Google OAuth, Department Roster modal, Absent Re-schedule modal, Webcam capture, and `Ctrl+P` Print layout. |
