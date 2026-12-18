# Database Schema & Architecture Documentation (`database_setup.sql`)

**RDBMS:** PostgreSQL 15+ (hosted on Supabase Cloud)  
**Source Script:** [database_setup.sql](file:///e:/FluidControls/Employee_Training_Management_System/03_Code/Database/database_setup.sql)  
**Dummy / Seed Records:** None (`0` application data rows inserted; clean structural setup only).

---

## 1. Schema Summary (12 Active Application Tables)

| # | Table | Purpose | Primary Relationships |
|---|---|---|---|
| 1 | `departments` | Organizational units (`Finance`, `Operations`, etc.) | Referenced by `employees` (`RESTRICT`), `training_schedules` |
| 2 | `trainings` | Master training course catalog & 7-day deletion marker | Referenced by `training_schedules` (`RESTRICT`), `employee_training_history` (`RESTRICT`), `training_materials` (`CASCADE`) |
| 3 | `employees` | Workforce directory with immutable `FCxxx` code | `department_id -> departments(id)` (`RESTRICT`) |
| 4 | `training_schedules` | Training sessions (`all`, `department`, `selected`) | `training_id -> trainings(id)` (`RESTRICT`), `department_id -> departments(id)` |
| 5 | `schedule_employees` | Resolved enrolled cohort per session (`UNIQUE(schedule_id, employee_id)`) | `schedule_id -> training_schedules(id)` (`CASCADE`), `employee_id -> employees(id)` (`CASCADE`) |
| 6 | `attendance` | Session attendance (`present`, `absent`, `not_marked`) | `schedule_id -> training_schedules(id)` (`CASCADE`), `employee_id -> employees(id)` (`CASCADE`) |
| 7 | `employee_training_history` | Compliance tracking (`completed`, `pending`, `overdue`, `rescheduled`) | `employee_id` (`CASCADE`), `training_id` (`RESTRICT`), `schedule_id` (`CASCADE`) |
| 8 | `quizzes` | Assessment links per training schedule | `schedule_id -> training_schedules(id)` (`CASCADE`) |
| 9 | `quiz_results` | Optional assessment score schema (`pass`, `fail`, `pending_review`) | `quiz_id` (`CASCADE`), `employee_id` (`CASCADE`) |
| 10 | `training_materials` | PDFs, videos, docs, and links per training course | `training_id -> trainings(id)` (`CASCADE`) |
| 11 | `notifications` | Log of automatic & manual email alerts sent | `schedule_id` (`SET NULL`), `employee_id` (`SET NULL`) |
| 12 | `audit_log` | Immutable append-only audit log table | Trigger `trg_protect_audit_log` |

---

## 2. Database Automation, Triggers & Security

- **Sequence:** `employee_code_seq` (`START WITH 101 INCREMENT BY 1`).
- **Triggers:**
  - `trg_protect_employee_code` (`BEFORE UPDATE` on `employees`): raises exception if `NEW.employee_code IS DISTINCT FROM OLD.employee_code`.
  - `trg_protect_audit_log` (`BEFORE UPDATE OR DELETE` on `audit_log`): raises exception preventing modification/deletion of historical audit rows.
- **Row Level Security (RLS):** Enabled on all 12 tables; policies permit CRUD strictly for `authenticated` (`auth.uid() IS NOT NULL`), blocking all `anon` reads/writes (`0` rows leaked).
- **Storage Bucket (`training-materials`):** Public URL reads (`SELECT` to `public`); `INSERT`/`UPDATE`/`DELETE` restricted exclusively to `authenticated`.
- **`SECURITY DEFINER` RPCs:**
  - `mark_attendance_and_update_history(p_schedule_id uuid, p_attendance_data jsonb)`
  - `refresh_overdue_training_statuses()`
  - `purge_expired_training_deletions()`
  All three RPCs explicitly enforce `IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;` and restrict execution via `REVOKE ALL ... FROM PUBLIC; GRANT EXECUTE ... TO authenticated;`.
