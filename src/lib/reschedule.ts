import { supabase } from '@/lib/supabase'
import { logAudit } from '@/lib/audit'

export interface RescheduleEmployeeTarget {
  employeeId: string
  employeeName?: string
  employeeCode?: string
  sourceScheduleId?: string
  historyId?: string
}

export interface RescheduleParams {
  trainingId: string
  trainingName?: string
  employees: RescheduleEmployeeTarget[]
  mode: 'new_schedule' | 'existing_schedule'
  newSchedule?: {
    scheduledDate: string
    trainerName: string
    notes?: string
  }
  existingScheduleId?: string
}

export interface RescheduleResult {
  targetScheduleId: string
  targetDate: string
  enrolledCount: number
  clearedOverdueCount: number
  usedPendingFallback: boolean
}

function addSevenDays(dateStr: string): string {
  const d = new Date(dateStr)
  d.setDate(d.getDate() + 7)
  return d.toISOString().split('T')[0]
}

/**
 * Enrolls absent or overdue employees into either a newly created make-up session
 * or an existing planned/ongoing schedule for the same training, and clears their
 * prior pending/overdue history rows so overdue alerts are resolved.
 */
export async function rescheduleAbsentEmployees(params: RescheduleParams): Promise<RescheduleResult> {
  const { trainingId, employees, mode, newSchedule, existingScheduleId } = params

  if (!trainingId) {
    throw new Error('Training program is required.')
  }
  if (!employees.length) {
    throw new Error('At least one employee must be selected.')
  }

  // Deduplicate target employees by employeeId
  const uniqueEmployees = Array.from(
    new Map(employees.map(e => [e.employeeId, e])).values()
  )
  const employeeIds = uniqueEmployees.map(e => e.employeeId)

  let targetScheduleId: string
  let targetDate: string

  if (mode === 'new_schedule') {
    if (!newSchedule?.scheduledDate) {
      throw new Error('Scheduled date is required for a new make-up session.')
    }
    if (!newSchedule?.trainerName?.trim()) {
      throw new Error('Trainer name is required.')
    }

    const { data: created, error: createErr } = await supabase
      .from('training_schedules')
      .insert({
        training_id: trainingId,
        scheduled_date: newSchedule.scheduledDate,
        trainer_name: newSchedule.trainerName.trim(),
        group_type: 'selected',
        department_id: null,
        status: 'planned',
        notes: newSchedule.notes?.trim() || 'Make-up / Re-assigned session for absent or overdue employees',
      })
      .select('id, scheduled_date')
      .single()

    if (createErr || !created) {
      throw new Error(createErr?.message || 'Failed to create make-up schedule')
    }

    targetScheduleId = created.id
    targetDate = created.scheduled_date
  } else {
    if (!existingScheduleId) {
      throw new Error('Please select an existing schedule.')
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('training_schedules')
      .select('id, scheduled_date, training_id, status')
      .eq('id', existingScheduleId)
      .single()

    if (fetchErr || !existing) {
      throw new Error(fetchErr?.message || 'Selected schedule was not found.')
    }
    if (existing.training_id !== trainingId) {
      throw new Error('Selected schedule belongs to a different training program.')
    }
    if (existing.status === 'cancelled') {
      throw new Error('Cannot re-assign employees to a cancelled schedule.')
    }

    targetScheduleId = existing.id
    targetDate = existing.scheduled_date
  }

  const newDueDate = addSevenDays(targetDate)

  // 1. Upsert into schedule_employees without duplicating existing assignments
  const seRows = employeeIds.map(empId => ({
    schedule_id: targetScheduleId,
    employee_id: empId,
  }))
  const { error: seErr } = await supabase
    .from('schedule_employees')
    .upsert(seRows, { onConflict: 'schedule_id,employee_id', ignoreDuplicates: true })
  if (seErr) throw seErr

  // 2. Check existing attendance/history on target schedule so we never clobber an already 'present'/'completed' row
  const [{ data: existingAtt }, { data: existingHist }] = await Promise.all([
    supabase
      .from('attendance')
      .select('employee_id, attendance_status')
      .eq('schedule_id', targetScheduleId)
      .in('employee_id', employeeIds),
    supabase
      .from('employee_training_history')
      .select('employee_id, status')
      .eq('schedule_id', targetScheduleId)
      .in('employee_id', employeeIds),
  ])

  const presentOrMarkedAttSet = new Set(
    (existingAtt || [])
      .filter(a => a.attendance_status === 'present')
      .map(a => a.employee_id)
  )
  const completedHistSet = new Set(
    (existingHist || [])
      .filter(h => h.status === 'completed')
      .map(h => h.employee_id)
  )

  const attRows = employeeIds
    .filter(empId => !presentOrMarkedAttSet.has(empId))
    .map(empId => ({
      schedule_id: targetScheduleId,
      employee_id: empId,
      attendance_status: 'not_marked',
    }))

  if (attRows.length > 0) {
    const { error: attErr } = await supabase
      .from('attendance')
      .upsert(attRows, { onConflict: 'schedule_id,employee_id' })
    if (attErr) throw attErr
  }

  const histRows = employeeIds
    .filter(empId => !completedHistSet.has(empId))
    .map(empId => ({
      employee_id: empId,
      training_id: trainingId,
      schedule_id: targetScheduleId,
      status: 'pending',
      due_date: newDueDate,
    }))

  if (histRows.length > 0) {
    const { error: histErr } = await supabase
      .from('employee_training_history')
      .upsert(histRows, { onConflict: 'employee_id,schedule_id' })
    if (histErr) throw histErr
  }

  // 3. Clear prior pending/overdue records for (employee_id, training_id) on other schedules
  const { data: priorRows } = await supabase
    .from('employee_training_history')
    .select('id, schedule_id, status')
    .eq('training_id', trainingId)
    .in('employee_id', employeeIds)
    .in('status', ['overdue', 'pending'])
    .neq('schedule_id', targetScheduleId)

  const priorIds = (priorRows || []).map(r => r.id)
  let usedPendingFallback = false

  if (priorIds.length > 0) {
    const { error: reschedErr } = await supabase
      .from('employee_training_history')
      .update({ status: 'rescheduled', due_date: null })
      .in('id', priorIds)

    if (reschedErr) {
      // Fallback for databases where CHECK constraint hasn't yet added 'rescheduled'
      const isConstraintErr =
        reschedErr.code === '23514' ||
        reschedErr.message?.toLowerCase().includes('check')
      if (!isConstraintErr) throw reschedErr

      const { error: fallbackErr } = await supabase
        .from('employee_training_history')
        .update({ status: 'pending', due_date: newDueDate })
        .in('id', priorIds)
      if (fallbackErr) throw fallbackErr
      usedPendingFallback = true
    }
  }

  await logAudit({
    action: 'absent_employees_rescheduled',
    entity_type: 'training_schedule',
    entity_id: targetScheduleId,
    details: {
      mode,
      training_id: trainingId,
      target_date: targetDate,
      employee_count: uniqueEmployees.length,
      cleared_overdue_count: priorIds.length,
    },
  })

  return {
    targetScheduleId,
    targetDate,
    enrolledCount: uniqueEmployees.length,
    clearedOverdueCount: priorIds.length,
    usedPendingFallback,
  }
}

/**
 * Clears prior pending/overdue records for employees who just completed the same training.
 * Used as a client-side fallback when the database RPC is unavailable.
 */
export async function clearPriorOverdueOnCompletion(
  trainingId: string,
  completedScheduleId: string,
  completedDate: string,
  presentEmployeeIds: string[]
) {
  if (!presentEmployeeIds.length) return

  const { data: priorRows } = await supabase
    .from('employee_training_history')
    .select('id')
    .eq('training_id', trainingId)
    .in('employee_id', presentEmployeeIds)
    .in('status', ['overdue', 'pending'])
    .neq('schedule_id', completedScheduleId)

  const priorIds = (priorRows || []).map(r => r.id)
  if (!priorIds.length) return

  const { error } = await supabase
    .from('employee_training_history')
    .update({ status: 'rescheduled', due_date: null })
    .in('id', priorIds)

  if (error) {
    // Fallback if 'rescheduled' is not yet in DB CHECK constraint
    await supabase
      .from('employee_training_history')
      .update({ status: 'completed', completed_on: completedDate, due_date: null })
      .in('id', priorIds)
  }
}
