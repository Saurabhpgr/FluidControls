import { useState, useEffect } from 'react'
import { ClipboardCheck, Save, Download, CheckCircle, XCircle, AlertTriangle, CalendarPlus } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { logAudit } from '@/lib/audit'
import { exportToExcel } from '@/lib/excel'
import { exportAttendanceSheetPdf } from '@/lib/pdf'
import { clearPriorOverdueOnCompletion } from '@/lib/reschedule'
import { RescheduleAbsentModal } from '@/components/RescheduleAbsentModal'
import type { Database } from '@/types/database'
import type { TrainingSchedule, AttendanceEntry } from '@/types'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { formatDate, getStatusColor, computeDueDate, extractErrorMessage, toLocalDateString } from '@/lib/utils'
import { toast } from 'sonner'

export default function AttendancePage() {
  const [schedules, setSchedules] = useState<TrainingSchedule[]>([])
  const [selectedScheduleId, setSelectedScheduleId] = useState('')
  const [attendance, setAttendance] = useState<AttendanceEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [selectedSchedule, setSelectedSchedule] = useState<TrainingSchedule | null>(null)
  const [rescheduleOpen, setRescheduleOpen] = useState(false)

  useEffect(() => {
    loadSchedules()
  }, [])

  const loadSchedules = async () => {
    setLoadError(null)
    try {
      const { data, error } = await supabase
        .from('training_schedules')
        .select('*, trainings(name)')
        .neq('status', 'cancelled')
        .order('scheduled_date', { ascending: false })
      if (error) throw error
      setSchedules((data || []) as unknown as TrainingSchedule[])
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to load training schedules')
      setLoadError(msg)
      toast.error(msg)
    }
  }

  const loadAttendance = async (scheduleId: string) => {
    setLoading(true)
    setLoadError(null)
    try {
      const { data: schedRow, error: schedErr } = await supabase
        .from('training_schedules')
        .select('*, trainings(name)')
        .eq('id', scheduleId)
        .single()
      if (schedErr) throw schedErr

      const schedule = (schedRow as unknown as TrainingSchedule) || schedules.find(s => s.id === scheduleId) || null
      setSelectedSchedule(schedule)

      // Get schedule employees with their current attendance status
      const { data: seData, error: seErr } = await supabase
        .from('schedule_employees')
        .select('employee_id, employees(id, name, employee_code, designation, departments(name))')
        .eq('schedule_id', scheduleId)
      if (seErr) throw seErr

      let enrolledRows = seData || []

      // For open (planned/ongoing) All or Department sessions, auto-include newly added active staff
      if (
        schedule &&
        (schedule.status === 'planned' || schedule.status === 'ongoing') &&
        (schedule.group_type === 'all' || (schedule.group_type === 'department' && schedule.department_id))
      ) {
        let empQuery = supabase
          .from('employees')
          .select('id, name, employee_code, designation, departments(name)')
          .eq('is_active', true)
        if (schedule.group_type === 'department' && schedule.department_id) {
          empQuery = empQuery.eq('department_id', schedule.department_id)
        }
        const { data: groupEmps, error: groupErr } = await empQuery
        if (groupErr) throw groupErr

        const existingIds = new Set(enrolledRows.map(r => r.employee_id))
        const missingEmps = (groupEmps || []).filter(e => !existingIds.has(e.id))

        if (missingEmps.length > 0) {
          const dueDate = computeDueDate(schedule.scheduled_date)
          const [upSe, upAtt, upHist] = await Promise.all([
            supabase.from('schedule_employees').upsert(
              missingEmps.map(e => ({ schedule_id: scheduleId, employee_id: e.id })),
              { onConflict: 'schedule_id,employee_id', ignoreDuplicates: true }
            ),
            supabase.from('attendance').upsert(
              missingEmps.map(e => ({ schedule_id: scheduleId, employee_id: e.id, attendance_status: 'not_marked' })),
              { onConflict: 'schedule_id,employee_id', ignoreDuplicates: true }
            ),
            supabase.from('employee_training_history').upsert(
              missingEmps.map(e => ({
                employee_id: e.id,
                training_id: schedule.training_id,
                schedule_id: scheduleId,
                status: 'pending',
                due_date: dueDate,
              })),
              { onConflict: 'employee_id,schedule_id', ignoreDuplicates: true }
            ),
          ])
          const syncErr = upSe.error || upAtt.error || upHist.error
          if (syncErr) throw syncErr

          const { data: refreshedSe, error: refErr } = await supabase
            .from('schedule_employees')
            .select('employee_id, employees(id, name, employee_code, designation, departments(name))')
            .eq('schedule_id', scheduleId)
          if (refErr) throw refErr
          enrolledRows = refreshedSe || enrolledRows
        }
      }

      const { data: attData, error: attErr } = await supabase
        .from('attendance')
        .select('employee_id, attendance_status')
        .eq('schedule_id', scheduleId)
      if (attErr) throw attErr

      const attMap = new Map(attData?.map(a => [a.employee_id, a.attendance_status]) || [])

      const entries: AttendanceEntry[] = enrolledRows
        .filter(se => Boolean(se.employees))
        .map(se => {
          const emp = se.employees as unknown as {
            id: string
            name: string
            employee_code: string
            designation?: string
            departments?: { name?: string }
          }
          return {
            employee_id: emp.id,
            employee_name: emp.name,
            employee_code: emp.employee_code,
            department: emp.departments?.name || '',
            designation: emp.designation || '',
            attendance_status: (attMap.get(emp.id) as AttendanceEntry['attendance_status']) || 'not_marked',
          }
        })
        .sort((a, b) => a.employee_name.localeCompare(b.employee_name))

      setAttendance(entries)
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to load attendance records from database')
      setLoadError(msg)
      toast.error(msg)
      setAttendance([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (selectedScheduleId) loadAttendance(selectedScheduleId)
    else { setAttendance([]); setSelectedSchedule(null) }
  }, [selectedScheduleId])

  const todayStr = toLocalDateString()
  const isFutureSchedule = Boolean(selectedSchedule && selectedSchedule.scheduled_date > todayStr)

  const markAll = (status: 'present' | 'absent') => {
    if (isFutureSchedule && selectedSchedule) {
      toast.warning(`Cannot mark attendance before scheduled date (${formatDate(selectedSchedule.scheduled_date)}).`)
      return
    }
    setAttendance(att => att.map(a => ({ ...a, attendance_status: status })))
  }

  const toggleStatus = (employeeId: string) => {
    if (isFutureSchedule && selectedSchedule) {
      toast.warning(`Cannot mark attendance before scheduled date (${formatDate(selectedSchedule.scheduled_date)}).`)
      return
    }
    setAttendance(att => att.map(a => {
      if (a.employee_id === employeeId) {
        // Toggle between present and absent directly
        const nextStatus = a.attendance_status === 'present' ? 'absent' : 'present'
        return { ...a, attendance_status: nextStatus }
      }
      return a
    }))
  }

  const handleSave = async () => {
    if (!selectedScheduleId) return

    if (isFutureSchedule && selectedSchedule) {
      toast.error(`Cannot record attendance before scheduled date (${formatDate(selectedSchedule.scheduled_date)}). Attendance opens on or after session date.`)
      return
    }

    setSaving(true)
    try {
      const payload = attendance.map(a => ({
        employee_id: a.employee_id,
        attendance_status: a.attendance_status,
      }))

      // Try the transactional RPC first
      const { error: rpcError } = await supabase.rpc('mark_attendance_and_update_history', {
        p_schedule_id: selectedScheduleId,
        p_attendance_data: payload,
      })

      if (rpcError) {
        console.warn('RPC mark_attendance_and_update_history failed, using direct client fallback:', rpcError)
        
        // 1. Upsert attendance records
        const attRows = attendance.map(a => ({
          schedule_id: selectedScheduleId,
          employee_id: a.employee_id,
          attendance_status: a.attendance_status,
          marked_at: new Date().toISOString(),
        }))
        const { error: attErr } = await supabase.from('attendance').upsert(attRows, { onConflict: 'schedule_id,employee_id' })
        if (attErr) throw attErr

          // 2. Update employee training history
        if (selectedSchedule) {
          const presentIds: string[] = []
          const fallbackDueDate = computeDueDate(selectedSchedule.scheduled_date)
          const isPastDue = fallbackDueDate < todayStr

          for (const a of attendance) {
            const histPayload: Database['public']['Tables']['employee_training_history']['Insert'] = {
              employee_id: a.employee_id,
              training_id: selectedSchedule.training_id,
              schedule_id: selectedScheduleId,
              status:
                a.attendance_status === 'present'
                  ? 'completed'
                  : a.attendance_status === 'absent' && isPastDue
                  ? 'overdue'
                  : 'pending',
              completed_on: a.attendance_status === 'present' ? selectedSchedule.scheduled_date : null,
              due_date:
                a.attendance_status === 'present'
                  ? null
                  : fallbackDueDate,
            }
            if (a.attendance_status === 'present') {
              presentIds.push(a.employee_id)
            }
            const { error: histUpsertErr } = await supabase
              .from('employee_training_history')
              .upsert(histPayload, { onConflict: 'employee_id,schedule_id' })
            if (histUpsertErr) throw histUpsertErr
          }

          if (presentIds.length > 0) {
            await clearPriorOverdueOnCompletion(
              selectedSchedule.training_id,
              selectedScheduleId,
              selectedSchedule.scheduled_date,
              presentIds
            )
          }

          // 3. Update schedule status accurately based on marked rows
          const hasUnmarked = attendance.some(a => a.attendance_status === 'not_marked')
          const hasMarked = attendance.some(a => a.attendance_status !== 'not_marked')
          const nextScheduleStatus = !hasUnmarked ? 'completed' : hasMarked ? 'ongoing' : 'planned'
          const { error: schedUpdateErr } = await supabase
            .from('training_schedules')
            .update({ status: nextScheduleStatus })
            .eq('id', selectedScheduleId)
          if (schedUpdateErr) throw schedUpdateErr
        }
      }

      await logAudit({
        action: 'attendance_marked',
        entity_type: 'training_schedule',
        entity_id: selectedScheduleId,
        details: {
          present: attendance.filter(a => a.attendance_status === 'present').length,
          absent: attendance.filter(a => a.attendance_status === 'absent').length,
          not_marked: attendance.filter(a => a.attendance_status === 'not_marked').length,
        }
      })

      toast.success('Attendance saved and training history updated!')
      await Promise.all([loadSchedules(), loadAttendance(selectedScheduleId)])
    } catch (e: unknown) {
      console.error('Attendance save error:', e)
      toast.error(extractErrorMessage(e, 'Failed to save attendance'))
    } finally {
      setSaving(false)
    }
  }

  const handleExportExcel = () => {
    if (!selectedSchedule) return
    exportToExcel(
      attendance as unknown as Record<string, unknown>[],
      [
        { key: 'employee_code', label: 'Employee Code' },
        { key: 'employee_name', label: 'Name' },
        { key: 'department', label: 'Department' },
        { key: 'designation', label: 'Designation' },
        { key: 'attendance_status', label: 'Status' },
      ],
      `attendance_${formatDate(selectedSchedule.scheduled_date).replace(/\s/g, '_')}`
    )
    toast.success('Exported to Excel')
  }

  const handleExportPdf = () => {
    if (!selectedSchedule) return
    const trName = (selectedSchedule as unknown as { trainings: { name: string } })?.trainings?.name || 'Training Session'
    exportAttendanceSheetPdf({
      trainingName: trName,
      trainerName: selectedSchedule.trainer_name,
      scheduledDate: selectedSchedule.scheduled_date,
      groupType: selectedSchedule.group_type,
      employees: attendance.map(a => ({
        code: a.employee_code || '',
        name: a.employee_name || '',
        department: a.department || '',
        designation: a.designation || '',
        status: a.attendance_status,
      })),
    })
    toast.success('Printable Attendance PDF downloaded')
  }

  const presentCount = attendance.filter(a => a.attendance_status === 'present').length
  const absentEmployees = attendance.filter(a => a.attendance_status === 'absent')
  const absentCount = absentEmployees.length
  const notMarkedCount = attendance.filter(a => a.attendance_status === 'not_marked').length

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">Attendance Marking</h1>
          <p className="page-subtitle">Mark attendance for training sessions</p>
        </div>
      </div>

      {loadError && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 flex-shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              loadSchedules()
              if (selectedScheduleId) loadAttendance(selectedScheduleId)
            }}
          >
            Retry
          </Button>
        </div>
      )}

      <Card>
        <CardContent className="pt-6">
          <div className="max-w-md space-y-1.5">
            <Label>Select Training Session</Label>
            <Select value={selectedScheduleId} onValueChange={setSelectedScheduleId}>
              <SelectTrigger>
                <SelectValue placeholder="Choose a training session to mark attendance…" />
              </SelectTrigger>
              <SelectContent>
                {schedules.map(s => (
                  <SelectItem key={s.id} value={s.id}>
                    {(s as unknown as { trainings: { name: string } }).trainings?.name} — {formatDate(s.scheduled_date)} ({s.status})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {selectedSchedule && (
        <Card className="overflow-hidden">
          <CardHeader className="pb-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <CardTitle className="text-base sm:text-lg truncate">
                  {(selectedSchedule as unknown as { trainings: { name: string } }).trainings?.name}
                </CardTitle>
                <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                  {formatDate(selectedSchedule.scheduled_date)} · Trainer: {selectedSchedule.trainer_name}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap flex-shrink-0">
                <Button variant="outline" size="sm" onClick={handleExportExcel} disabled={attendance.length === 0} className="text-xs">
                  <Download className="h-3.5 w-3.5 mr-1" /> Excel
                </Button>
                <Button variant="outline" size="sm" onClick={handleExportPdf} disabled={attendance.length === 0} className="text-xs border-blue-300 text-blue-700 hover:bg-blue-50">
                  <Download className="h-3.5 w-3.5 mr-1 text-blue-600" /> Printable PDF
                </Button>
                <Button 
                  size="sm" 
                  onClick={handleSave} 
                  disabled={saving || attendance.length === 0 || isFutureSchedule} 
                  className="text-xs"
                >
                  <Save className="h-3.5 w-3.5 mr-1" /> {saving ? 'Saving…' : 'Save Attendance'}
                </Button>
              </div>
            </div>

            {/* Date Lock Banner if session is in the future */}
            {isFutureSchedule && (
              <div className="flex items-center gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-300 text-xs sm:text-sm font-medium">
                <AlertTriangle className="h-4 w-4 sm:h-5 sm:w-5 text-amber-600 dark:text-amber-400 flex-shrink-0" />
                <div>
                  <span className="font-semibold">Attendance Marking Locked:</span> This session is scheduled for <strong>{formatDate(selectedSchedule.scheduled_date)}</strong>. Attendance can only be marked on or after this date.
                </div>
              </div>
            )}

            {attendance.length > 0 && (
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t">
                <div className="flex flex-wrap items-center gap-3 sm:gap-6 text-xs sm:text-sm">
                  <div className="flex items-center gap-1.5 font-medium text-emerald-700">
                    <div className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    <span>{presentCount} Present</span>
                  </div>
                  <div className="flex items-center gap-1.5 font-medium text-red-700">
                    <div className="h-2.5 w-2.5 rounded-full bg-red-500" />
                    <span>{absentCount} Absent</span>
                  </div>
                  {notMarkedCount > 0 && (
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <div className="h-2.5 w-2.5 rounded-full bg-gray-400" />
                      <span>{notMarkedCount} Not Marked</span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap w-full md:w-auto">
                  {absentCount > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setRescheduleOpen(true)}
                      className="flex-1 sm:flex-none text-xs text-blue-700 border-blue-300 bg-blue-50/70 hover:bg-blue-100 h-8"
                    >
                      <CalendarPlus className="h-3.5 w-3.5 mr-1" /> Re-schedule Absent ({absentCount})
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => markAll('present')}
                    disabled={isFutureSchedule}
                    className="flex-1 sm:flex-none text-xs text-emerald-700 border-emerald-300 hover:bg-emerald-50 h-8"
                  >
                    <CheckCircle className="h-3.5 w-3.5 mr-1" /> Mark All Present
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => markAll('absent')}
                    disabled={isFutureSchedule}
                    className="flex-1 sm:flex-none text-xs text-red-700 border-red-300 hover:bg-red-50 h-8"
                  >
                    <XCircle className="h-3.5 w-3.5 mr-1" /> Mark All Absent
                  </Button>
                </div>
              </div>
            )}
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex justify-center py-16">
                <div className="h-8 w-8 rounded-full border-4 border-primary/30 border-t-primary animate-spin" />
              </div>
            ) : attendance.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <ClipboardCheck className="h-12 w-12 text-muted-foreground/50 mb-3" />
                <p className="font-medium text-muted-foreground">No employees enrolled in this session</p>
              </div>
            ) : (
              <div className="space-y-2">
                {attendance.map(a => (
                  <div
                    key={a.employee_id}
                    onClick={() => toggleStatus(a.employee_id)}
                    className={`flex items-center justify-between gap-3 p-3 sm:p-4 rounded-xl border-2 transition-all duration-200 min-w-0 ${
                      isFutureSchedule ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'
                    } ${
                      a.attendance_status === 'present'
                        ? 'bg-emerald-50 border-emerald-300 hover:bg-emerald-100'
                        : a.attendance_status === 'absent'
                        ? 'bg-red-50 border-red-300 hover:bg-red-100'
                        : 'bg-muted/30 border-muted hover:bg-muted/60 border-dashed'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="h-8 w-8 sm:h-10 sm:w-10 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                        <span className="text-xs sm:text-sm font-bold text-muted-foreground">
                          {a.employee_name[0]}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-xs sm:text-sm truncate">{a.employee_name}</p>
                        <p className="text-[11px] sm:text-xs text-muted-foreground truncate">{a.employee_code}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
                      <span className={`status-badge text-[10px] sm:text-xs px-2 py-0.5 ${getStatusColor(a.attendance_status)}`}>
                        {a.attendance_status === 'not_marked' ? 'Not Marked' : a.attendance_status}
                      </span>
                      {a.attendance_status === 'present' ? (
                        <CheckCircle className="h-4 w-4 sm:h-5 sm:w-5 text-emerald-600 flex-shrink-0" />
                      ) : a.attendance_status === 'absent' ? (
                        <XCircle className="h-4 w-4 sm:h-5 sm:w-5 text-red-600 flex-shrink-0" />
                      ) : (
                        <div className="h-4 w-4 sm:h-5 sm:w-5 rounded-full border-2 border-dashed border-muted-foreground flex-shrink-0" />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
      {selectedSchedule && (
        <RescheduleAbsentModal
          open={rescheduleOpen}
          onOpenChange={setRescheduleOpen}
          trainingId={selectedSchedule.training_id}
          trainingName={(selectedSchedule as unknown as { trainings: { name: string } })?.trainings?.name || 'Training Session'}
          defaultTrainerName={selectedSchedule.trainer_name}
          excludeScheduleId={selectedSchedule.id}
          employees={absentEmployees.map(a => ({
            employeeId: a.employee_id,
            employeeName: a.employee_name,
            employeeCode: a.employee_code,
            sourceScheduleId: selectedSchedule.id,
          }))}
          onSuccess={() => {
            loadSchedules()
            loadAttendance(selectedSchedule.id)
          }}
        />
      )}
    </div>
  )
}
