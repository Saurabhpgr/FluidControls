# Database Setup Guide (`database_setup.sql`)

## 1. Overview

**FluidControl ETMS (ETMCS)** uses **Supabase PostgreSQL** as its sole persistence tier. There is no local MySQL/PostgreSQL daemon required unless self-hosting Supabase.  
The complete initialization script is located at:
- Workspace Root: `e:\FluidControls\database_setup.sql`
- Deliverable Copy: `e:\FluidControls\Employee_Training_Management_System\03_Code\Database\database_setup.sql`

> **Important:** `database_setup.sql` contains **only database structures** (12 tables, 1 sequence, triggers, indexes, RLS policies, 3 `SECURITY DEFINER` RPCs, and the `training-materials` bucket config). **Zero dummy employee, training, or department rows are inserted.**

---

## 2. Step-by-Step Database Initialization

1. Sign in to **[Supabase Dashboard](https://supabase.com/dashboard)** and create (or select) your project.
2. Navigate to **SQL Editor** -> **+ New Query**.
3. Open `database_setup.sql`, copy the entire SQL script, paste it into the SQL Editor, and click **Run** (`Ctrl+Enter`).
4. Confirm execution succeeds cleanly and verify that the schema cache reloads (`NOTIFY pgrst, 'reload schema';` is already included at the end of `database_setup.sql`).
5. Verify in **Table Editor** that all **12 tables** exist:
   - `departments`, `trainings`, `employees`, `training_schedules`, `schedule_employees`, `attendance`, `employee_training_history`, `quizzes`, `quiz_results`, `training_materials`, `notifications`, `audit_log`.
6. Verify in **Storage** that the bucket **`training-materials`** (`public = true`) is created.

---

## 3. Authentication Provisioning (First HR Admin User)

Because `database_setup.sql` enables strict Row Level Security (`auth.uid() IS NOT NULL`) and `src/contexts/AuthContext.tsx` checks `isAuthorizedHREmail()`, you must provision at least one HR account in Supabase Auth before using the app:

1. Go to **Authentication** -> **Users** -> **Add user**.
2. Create an account matching the HR allow-list (e.g., `hr@fluidcontrol.com`, `admin@fluidcontrol.com`, or an `@fluidcontrols.com` / `@fluidcontrol.com` address) and confirm auto-confirm email.
3. *(Optional Google OAuth)* Under **Authentication** -> **Providers** -> **Google**, enable Google OAuth and add `http://localhost:5173/dashboard` (and your production URL) to **Authentication -> URL Configuration -> Redirect URLs**.

---

## 4. Initial Clean Data Entry (Post-Setup)

Since `database_setup.sql` intentionally inserts **no dummy data**, HR starts with a clean database and adds real records directly in the UI:
1. Open **Employees & Groups -> Departments** and click **+ Add Department**.
2. Open **Employees & Groups -> Employees** to add staff or use **Template -> Import** for bulk Excel/CSV onboarding.
3. Open **Trainings** to define your real training catalog.
