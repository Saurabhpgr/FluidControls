-- ============================================================
-- Employee Training Management and Compliance System (ETMCS)
-- FluidControl ETMS — Complete PostgreSQL / Supabase Setup Script
-- Execute in Supabase SQL Editor on a fresh or existing database.
-- Contains schema, constraints, indexes, sequences, triggers,
-- transactional RPCs, RLS policies, and Storage bucket config.
-- Strictly NO dummy, sample, or seed records are included.
-- ============================================================

-- ============================================================
-- 0. EXTENSIONS
-- ============================================================
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- 1. DEPARTMENTS
-- ============================================================
CREATE TABLE IF NOT EXISTS departments (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  name text NOT NULL UNIQUE
);

-- ============================================================
-- 2. TRAININGS (Training Catalog Master)
-- ============================================================
CREATE TABLE IF NOT EXISTS trainings (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  name text NOT NULL,
  description text,
  frequency text NOT NULL CHECK (frequency IN ('one_time','monthly','quarterly','half_yearly','yearly','as_required')),
  is_active boolean NOT NULL DEFAULT true,
  scheduled_delete_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE trainings ADD COLUMN IF NOT EXISTS scheduled_delete_at timestamptz;
CREATE INDEX IF NOT EXISTS idx_trainings_active ON trainings(is_active);
CREATE INDEX IF NOT EXISTS idx_trainings_scheduled_delete ON trainings(scheduled_delete_at) WHERE scheduled_delete_at IS NOT NULL;

-- ============================================================
-- 3. EMPLOYEES (Sequence-Driven Unique & Immutable Code)
-- ============================================================
CREATE SEQUENCE IF NOT EXISTS employee_code_seq START WITH 101;

CREATE OR REPLACE FUNCTION generate_employee_code()
RETURNS text
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  next_val bigint;
  new_code text;
  code_exists boolean;
BEGIN
  LOOP
    next_val := nextval('employee_code_seq');
    new_code := 'FC' || LPAD(next_val::text, 3, '0');

    SELECT EXISTS(SELECT 1 FROM employees WHERE employee_code = new_code) INTO code_exists;
    IF NOT code_exists THEN
      RETURN new_code;
    END IF;
  END LOOP;
END;
$$;

CREATE TABLE IF NOT EXISTS employees (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_code text NOT NULL UNIQUE DEFAULT generate_employee_code() CONSTRAINT check_employee_code_format CHECK (employee_code ~ '^FC[0-9A-Za-z_-]{2,}$'),
  name text NOT NULL,
  email text NOT NULL,
  department_id uuid NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  designation text NOT NULL,
  is_active boolean NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS idx_employees_department ON employees(department_id);
CREATE INDEX IF NOT EXISTS idx_employees_active ON employees(is_active);
CREATE INDEX IF NOT EXISTS idx_employees_dept_active ON employees(department_id, is_active);

-- Prevent modification of employee_code after creation
CREATE OR REPLACE FUNCTION prevent_employee_code_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.employee_code IS DISTINCT FROM OLD.employee_code THEN
    RAISE EXCEPTION 'employee_code is permanent and immutable (Attempted to modify from % to %). Code modifications are strictly prohibited.', OLD.employee_code, NEW.employee_code;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_employee_code ON employees;
CREATE TRIGGER trg_protect_employee_code
BEFORE UPDATE ON employees
FOR EACH ROW EXECUTE FUNCTION prevent_employee_code_mutation();

-- ============================================================
-- 4. TRAINING SCHEDULES
-- ============================================================
CREATE TABLE IF NOT EXISTS training_schedules (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  training_id uuid NOT NULL REFERENCES trainings(id) ON DELETE RESTRICT,
  scheduled_date date NOT NULL,
  trainer_name text NOT NULL,
  group_type text NOT NULL CHECK (group_type IN ('all','department','selected')),
  department_id uuid REFERENCES departments(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','ongoing','completed','cancelled')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_schedules_training ON training_schedules(training_id);
CREATE INDEX IF NOT EXISTS idx_schedules_date ON training_schedules(scheduled_date);
CREATE INDEX IF NOT EXISTS idx_schedules_status ON training_schedules(status);
CREATE INDEX IF NOT EXISTS idx_schedules_department ON training_schedules(department_id);

-- ============================================================
-- 5. SCHEDULE EMPLOYEES (Resolved Target Roster)
-- ============================================================
CREATE TABLE IF NOT EXISTS schedule_employees (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  schedule_id uuid NOT NULL REFERENCES training_schedules(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  UNIQUE(schedule_id, employee_id)
);

CREATE INDEX IF NOT EXISTS idx_sche_schedule ON schedule_employees(schedule_id);
CREATE INDEX IF NOT EXISTS idx_sche_employee ON schedule_employees(employee_id);
CREATE INDEX IF NOT EXISTS idx_schedule_employees_sched_emp ON schedule_employees(schedule_id, employee_id);

-- ============================================================
-- 6. ATTENDANCE
-- ============================================================
CREATE TABLE IF NOT EXISTS attendance (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  schedule_id uuid NOT NULL REFERENCES training_schedules(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  attendance_status text NOT NULL DEFAULT 'not_marked' CHECK (attendance_status IN ('present','absent','not_marked')),
  marked_at timestamptz,
  UNIQUE(schedule_id, employee_id)
);

CREATE INDEX IF NOT EXISTS idx_att_schedule ON attendance(schedule_id);
CREATE INDEX IF NOT EXISTS idx_att_employee ON attendance(employee_id);
CREATE INDEX IF NOT EXISTS idx_att_status ON attendance(attendance_status);
CREATE INDEX IF NOT EXISTS idx_attendance_schedule_emp ON attendance(schedule_id, employee_id);

-- ============================================================
-- 7. EMPLOYEE TRAINING HISTORY (Compliance & Overdue Ledger)
-- ============================================================
CREATE TABLE IF NOT EXISTS employee_training_history (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  training_id uuid NOT NULL REFERENCES trainings(id) ON DELETE RESTRICT,
  schedule_id uuid NOT NULL REFERENCES training_schedules(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('completed','pending','overdue','rescheduled')),
  completed_on date,
  due_date date,
  UNIQUE(employee_id, schedule_id)
);

ALTER TABLE employee_training_history DROP CONSTRAINT IF EXISTS employee_training_history_status_check;
ALTER TABLE employee_training_history ADD CONSTRAINT employee_training_history_status_check
  CHECK (status IN ('completed','pending','overdue','rescheduled'));

CREATE INDEX IF NOT EXISTS idx_history_employee ON employee_training_history(employee_id);
CREATE INDEX IF NOT EXISTS idx_history_training ON employee_training_history(training_id);
CREATE INDEX IF NOT EXISTS idx_history_schedule ON employee_training_history(schedule_id);
CREATE INDEX IF NOT EXISTS idx_history_status ON employee_training_history(status);
CREATE INDEX IF NOT EXISTS idx_history_due ON employee_training_history(due_date);
CREATE INDEX IF NOT EXISTS idx_history_emp_status_due ON employee_training_history(employee_id, status, due_date);

-- ============================================================
-- 8. QUIZZES
-- ============================================================
CREATE TABLE IF NOT EXISTS quizzes (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  schedule_id uuid NOT NULL REFERENCES training_schedules(id) ON DELETE CASCADE,
  title text NOT NULL,
  form_link text NOT NULL,
  pass_score numeric
);

CREATE INDEX IF NOT EXISTS idx_quizzes_schedule ON quizzes(schedule_id);

-- ============================================================
-- 9. QUIZ RESULTS
-- ============================================================
CREATE TABLE IF NOT EXISTS quiz_results (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  quiz_id uuid NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  score numeric NOT NULL DEFAULT 0,
  result_status text NOT NULL DEFAULT 'pending_review' CHECK (result_status IN ('pass','fail','pending_review')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(quiz_id, employee_id)
);

CREATE INDEX IF NOT EXISTS idx_qr_quiz ON quiz_results(quiz_id);
CREATE INDEX IF NOT EXISTS idx_qr_employee ON quiz_results(employee_id);

-- ============================================================
-- 10. TRAINING MATERIALS
-- ============================================================
CREATE TABLE IF NOT EXISTS training_materials (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  training_id uuid NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
  title text NOT NULL,
  file_url text NOT NULL,
  resource_type text NOT NULL CHECK (resource_type IN ('pdf','video','link','doc')),
  uploaded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_materials_training ON training_materials(training_id);

-- ============================================================
-- 11. NOTIFICATIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  type text NOT NULL CHECK (type IN ('reminder','overdue','new_training_assigned')),
  schedule_id uuid REFERENCES training_schedules(id) ON DELETE SET NULL,
  employee_id uuid REFERENCES employees(id) ON DELETE SET NULL,
  message text NOT NULL,
  sent_at timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed'))
);

CREATE INDEX IF NOT EXISTS idx_notif_status ON notifications(status);
CREATE INDEX IF NOT EXISTS idx_notif_schedule ON notifications(schedule_id);
CREATE INDEX IF NOT EXISTS idx_notif_employee ON notifications(employee_id);

-- ============================================================
-- 12. AUDIT LOG (Append-Only Immutable Security Ledger)
-- ============================================================
CREATE TABLE IF NOT EXISTS audit_log (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  performed_by text NOT NULL,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_log(action);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);

CREATE OR REPLACE FUNCTION prevent_audit_log_tampering()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'Audit log entries are immutable and cannot be updated or deleted.';
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_audit_log ON audit_log;
CREATE TRIGGER trg_protect_audit_log
BEFORE UPDATE OR DELETE ON audit_log
FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_tampering();

-- ============================================================
-- 13. ROW LEVEL SECURITY (RLS) & POLICIES (Idempotent)
-- ============================================================
ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE trainings ENABLE ROW LEVEL SECURITY;
ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE training_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE schedule_employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_training_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE quiz_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE training_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth_departments" ON departments;
CREATE POLICY "auth_departments" ON departments FOR ALL TO authenticated
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "auth_trainings" ON trainings;
CREATE POLICY "auth_trainings" ON trainings FOR ALL TO authenticated
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "auth_employees" ON employees;
CREATE POLICY "auth_employees" ON employees FOR ALL TO authenticated
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "auth_training_schedules" ON training_schedules;
CREATE POLICY "auth_training_schedules" ON training_schedules FOR ALL TO authenticated
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "auth_schedule_employees" ON schedule_employees;
CREATE POLICY "auth_schedule_employees" ON schedule_employees FOR ALL TO authenticated
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "auth_attendance" ON attendance;
CREATE POLICY "auth_attendance" ON attendance FOR ALL TO authenticated
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "auth_employee_training_history" ON employee_training_history;
CREATE POLICY "auth_employee_training_history" ON employee_training_history FOR ALL TO authenticated
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "auth_quizzes" ON quizzes;
CREATE POLICY "auth_quizzes" ON quizzes FOR ALL TO authenticated
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "auth_quiz_results" ON quiz_results;
CREATE POLICY "auth_quiz_results" ON quiz_results FOR ALL TO authenticated
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "auth_training_materials" ON training_materials;
CREATE POLICY "auth_training_materials" ON training_materials FOR ALL TO authenticated
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "auth_notifications" ON notifications;
CREATE POLICY "auth_notifications" ON notifications FOR ALL TO authenticated
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "auth_audit_log_select" ON audit_log;
CREATE POLICY "auth_audit_log_select" ON audit_log FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "auth_audit_log_insert" ON audit_log;
CREATE POLICY "auth_audit_log_insert" ON audit_log FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

-- ============================================================
-- 14. TRANSACTIONAL RPCS & MAINTENANCE FUNCTIONS
-- ============================================================

-- 14.1 Atomic Attendance and Training History Updater
CREATE OR REPLACE FUNCTION mark_attendance_and_update_history(
  p_schedule_id uuid,
  p_attendance_data jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rec jsonb;
  v_employee_id uuid;
  v_status text;
  v_training_id uuid;
  v_scheduled_date date;
  v_total_marked int := 0;
  v_present_count int := 0;
  v_absent_count int := 0;
  v_has_unmarked boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_schedule_id IS NULL THEN
    RAISE EXCEPTION 'schedule_id is required';
  END IF;

  SELECT training_id, scheduled_date
  INTO v_training_id, v_scheduled_date
  FROM training_schedules
  WHERE id = p_schedule_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Training schedule with ID % does not exist', p_schedule_id;
  END IF;

  FOR rec IN SELECT * FROM jsonb_array_elements(COALESCE(p_attendance_data, '[]'::jsonb))
  LOOP
    v_employee_id := (rec->>'employee_id')::uuid;
    v_status := rec->>'attendance_status';

    IF v_status NOT IN ('present', 'absent', 'not_marked') THEN
      RAISE EXCEPTION 'Invalid attendance status: %', v_status;
    END IF;

    INSERT INTO attendance (schedule_id, employee_id, attendance_status, marked_at)
    VALUES (p_schedule_id, v_employee_id, v_status, now())
    ON CONFLICT (schedule_id, employee_id)
    DO UPDATE SET attendance_status = EXCLUDED.attendance_status, marked_at = now();

    v_total_marked := v_total_marked + 1;

    IF v_status = 'present' THEN
      v_present_count := v_present_count + 1;
      INSERT INTO employee_training_history (employee_id, training_id, schedule_id, status, completed_on, due_date)
      VALUES (v_employee_id, v_training_id, p_schedule_id, 'completed', v_scheduled_date, NULL)
      ON CONFLICT (employee_id, schedule_id)
      DO UPDATE SET status = 'completed', completed_on = v_scheduled_date, due_date = NULL;

      UPDATE employee_training_history
      SET status = 'rescheduled', due_date = NULL
      WHERE employee_id = v_employee_id
        AND training_id = v_training_id
        AND schedule_id <> p_schedule_id
        AND status IN ('pending', 'overdue');

    ELSIF v_status = 'absent' THEN
      v_absent_count := v_absent_count + 1;
      INSERT INTO employee_training_history (employee_id, training_id, schedule_id, status, completed_on, due_date)
      VALUES (
        v_employee_id,
        v_training_id,
        p_schedule_id,
        CASE WHEN (v_scheduled_date + INTERVAL '7 days')::date < CURRENT_DATE THEN 'overdue' ELSE 'pending' END,
        NULL,
        (v_scheduled_date + INTERVAL '7 days')::date
      )
      ON CONFLICT (employee_id, schedule_id)
      DO UPDATE SET
        status = CASE
          WHEN employee_training_history.status = 'completed' THEN 'completed'
          WHEN (v_scheduled_date + INTERVAL '7 days')::date < CURRENT_DATE THEN 'overdue'
          ELSE 'pending'
        END,
        completed_on = CASE
          WHEN employee_training_history.status = 'completed' THEN employee_training_history.completed_on
          ELSE NULL
        END,
        due_date = CASE
          WHEN employee_training_history.status = 'completed' THEN employee_training_history.due_date
          ELSE (v_scheduled_date + INTERVAL '7 days')::date
        END;

    ELSE
      INSERT INTO employee_training_history (employee_id, training_id, schedule_id, status, completed_on, due_date)
      VALUES (
        v_employee_id,
        v_training_id,
        p_schedule_id,
        CASE WHEN (v_scheduled_date + INTERVAL '7 days')::date < CURRENT_DATE THEN 'overdue' ELSE 'pending' END,
        NULL,
        (v_scheduled_date + INTERVAL '7 days')::date
      )
      ON CONFLICT (employee_id, schedule_id)
      DO UPDATE SET
        status = CASE WHEN (v_scheduled_date + INTERVAL '7 days')::date < CURRENT_DATE THEN 'overdue' ELSE 'pending' END,
        completed_on = NULL,
        due_date = (v_scheduled_date + INTERVAL '7 days')::date;
    END IF;
  END LOOP;

  SELECT EXISTS (
    SELECT 1 FROM attendance
    WHERE schedule_id = p_schedule_id
      AND attendance_status = 'not_marked'
  ) INTO v_has_unmarked;

  UPDATE training_schedules
  SET status = CASE
    WHEN NOT v_has_unmarked AND v_total_marked > 0 THEN 'completed'
    WHEN (v_present_count + v_absent_count) > 0 THEN 'ongoing'
    ELSE 'planned'
  END
  WHERE id = p_schedule_id
    AND status <> 'cancelled';

  RETURN jsonb_build_object(
    'success', true,
    'total_marked', v_total_marked,
    'present', v_present_count,
    'absent', v_absent_count
  );
END;
$$;

-- 14.2 Overdue Training Status Synchronizer
CREATE OR REPLACE FUNCTION refresh_overdue_training_statuses()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated_count int := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE employee_training_history
  SET status = 'overdue'
  WHERE status = 'pending'
    AND due_date IS NOT NULL
    AND due_date < CURRENT_DATE;

  GET DIAGNOSTICS v_updated_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'success', true,
    'overdue_records_updated', v_updated_count,
    'refreshed_at', now()
  );
END;
$$;

-- 14.3 Purge Trainings Whose 7-Day Deletion Grace Period Has Elapsed
CREATE OR REPLACE FUNCTION purge_expired_training_deletions()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted_count int := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  DELETE FROM trainings t
  WHERE t.scheduled_delete_at IS NOT NULL
    AND t.scheduled_delete_at <= now()
    AND NOT EXISTS (SELECT 1 FROM training_schedules s WHERE s.training_id = t.id)
    AND NOT EXISTS (SELECT 1 FROM employee_training_history h WHERE h.training_id = t.id);

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'success', true,
    'deleted_count', v_deleted_count,
    'purged_at', now()
  );
END;
$$;

-- Restrict RPC execution to authenticated sessions
REVOKE ALL ON FUNCTION mark_attendance_and_update_history(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mark_attendance_and_update_history(uuid, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION refresh_overdue_training_statuses() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION refresh_overdue_training_statuses() TO authenticated;

REVOKE ALL ON FUNCTION purge_expired_training_deletions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION purge_expired_training_deletions() TO authenticated;

-- ============================================================
-- 15. SUPABASE STORAGE BUCKET & POLICIES: training-materials
-- ============================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'training-materials',
  'training-materials',
  true,
  52428800,
  ARRAY[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'video/mp4',
    'video/quicktime',
    'image/jpeg',
    'image/png'
  ]
)
ON CONFLICT (id) DO UPDATE
SET public = true, file_size_limit = 52428800;

DROP POLICY IF EXISTS "Public read training-materials" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated upload training-materials" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated update training-materials" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated delete training-materials" ON storage.objects;
DROP POLICY IF EXISTS "Anon fallback upload training-materials" ON storage.objects;

CREATE POLICY "Public read training-materials"
ON storage.objects FOR SELECT
USING (bucket_id = 'training-materials');

CREATE POLICY "Authenticated upload training-materials"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'training-materials');

CREATE POLICY "Authenticated update training-materials"
ON storage.objects FOR UPDATE
TO authenticated
USING (bucket_id = 'training-materials');

CREATE POLICY "Authenticated delete training-materials"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'training-materials');
