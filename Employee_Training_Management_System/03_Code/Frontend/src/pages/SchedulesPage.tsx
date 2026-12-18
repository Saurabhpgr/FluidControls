import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Plus,
  Pencil,
  Search,
  CalendarDays,
  Download,
  Mail,
  ClipboardCheck,
  User,
  Users,
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Eye,
  CalendarPlus,
  Trash2,
  ExternalLink,
  AlertTriangle
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { logAudit } from '@/lib/audit'
import { exportToExcel } from '@/lib/excel'
import { exportAttendanceSheetPdf } from '@/lib/pdf'
import { RescheduleAbsentModal } from '@/components/RescheduleAbsentModal'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { formatDate, getStatusColor, computeDueDate, extractErrorMessage, toLocalDateString } from '@/lib/utils'
import {
  type MailProvider,
  getSavedMailProvider,
  saveMailProvider,
  getMailProviderLabel,
  isDirectEmailConfigured,
  dispatchEmail,
  dispatchAutomaticScheduleNotifications,
} from '@/lib/mail'
import { toast } from 'sonner'
import type { Training, Department, Employee, TrainingSchedule, GroupType, ScheduleStatus } from '@/types'

interface FormData {
  training_id: string
  scheduled_date: string
  trainer_name: string
  group_type: GroupType
  department_id: string
  status: ScheduleStatus
  notes: string
  selected_employees: string[]
}

const defaultForm: FormData = {
  training_id: '',
  scheduled_date: '',
  trainer_name: '',
  group_type: 'all',
  department_id: '',
  status: 'planned',
  notes: '',
  selected_employees: [],
}

interface EnrolledEmployeeInfo {
  id: string
  name: string
  code: string
  department: string
  designation: string
  status: string
}

const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']
const WEEKDAYS_SHORT = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

export default function SchedulesPage() {
  const navigate = useNavigate()
  const [schedules, setSchedules] = useState<TrainingSchedule[]>([])
  const [trainings, setTrainings] = useState<Training[]>([])
  const [departments, setDepartments] = useState<Department[]>([])
  const [employees, setEmployees] = useState<Employee[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'planned' | 'ongoing' | 'completed' | 'cancelled'>('all')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<TrainingSchedule | null>(null)
  const [form, setForm] = useState<FormData>(defaultForm)
  const [saving, setSaving] = useState(false)
  const [tab, setTab] = useState<'list' | 'calendar'>('list')

  // Interactive Month Calendar State
  const [currentDate, setCurrentDate] = useState(() => new Date())
  const [selectedDateStr, setSelectedDateStr] = useState(() => toLocalDateString())

  // Quick Event Details Dialog
  const [selectedEventSchedule, setSelectedEventSchedule] = useState<TrainingSchedule | null>(null)
  const [eventDetailOpen, setEventDetailOpen] = useState(false)
  const [enrolledList, setEnrolledList] = useState<EnrolledEmployeeInfo[]>([])
  const [loadingEnrolled, setLoadingEnrolled] = useState(false)
  const [rescheduleAbsentOpen, setRescheduleAbsentOpen] = useState(false)

  // Delete & Automatic Email Notification State
  const [deleteTarget, setDeleteTarget] = useState<TrainingSchedule | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [notifyByEmail, setNotifyByEmail] = useState(true)
  const [mailProvider, setMailProvider] = useState<MailProvider>(getSavedMailProvider)
  const [pendingMailBanner, setPendingMailBanner] = useState<{
    to: string
    bcc: string
    subject: string
    body: string
    provider: MailProvider
    count: number
    trainingName: string
  } | null>(null)

  useEffect(() => {
    loadAll()
  }, [])

  const activeEmployees = useMemo(() => employees.filter(e => e.is_active), [employees])

  const loadAll = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [schedRes, trRes, deptRes, empRes] = await Promise.all([
        supabase
          .from('training_schedules')
          .select('*, trainings(name, frequency, description), departments(name)')
          .order('scheduled_date', { ascending: false }),
        supabase.from('trainings').select('*').order('name'),
        supabase.from('departments').select('*').order('name'),
        supabase.from('employees').select('*, departments(name)').order('name'),
      ])
      const firstErr = schedRes.error || trRes.error || deptRes.error || empRes.error
      if (firstErr) throw firstErr

      setSchedules((schedRes.data || []) as unknown as TrainingSchedule[])
      setTrainings(trRes.data || [])
      setDepartments(deptRes.data || [])
      setEmployees((empRes.data || []) as unknown as Employee[])
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to load training schedules from database')
      setLoadError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  const openCreate = (prefilledDate?: string) => {
    setEditing(null)
    setNotifyByEmail(true)
    setForm({
      ...defaultForm,
      scheduled_date: prefilledDate || selectedDateStr || toLocalDateString(),
    })
    setDialogOpen(true)
  }

  const openEdit = async (s: TrainingSchedule) => {
    setEditing(s)
    setNotifyByEmail(false)
    setEventDetailOpen(false)
    setDialogOpen(true)

    // Pre-populate currently enrolled employees from schedule_employees
    const { data: seRows, error: seErr } = await supabase
      .from('schedule_employees')
      .select('employee_id')
      .eq('schedule_id', s.id)
    if (seErr) {
      toast.error(extractErrorMessage(seErr, 'Failed to load enrolled employees for this schedule'))
    }

    let preselectedIds = (seRows || []).map(r => r.employee_id)
    if (preselectedIds.length === 0) {
      if (s.group_type === 'all') {
        preselectedIds = activeEmployees.map(e => e.id)
      } else if (s.group_type === 'department' && s.department_id) {
        preselectedIds = activeEmployees.filter(e => e.department_id === s.department_id).map(e => e.id)
      }
    }

    setForm({
      training_id: s.training_id,
      scheduled_date: s.scheduled_date,
      trainer_name: s.trainer_name,
      group_type: s.group_type,
      department_id: s.department_id || '',
      status: s.status,
      notes: s.notes || '',
      selected_employees: preselectedIds,
    })
  }

  const openEventDetails = async (schedule: TrainingSchedule) => {
    setSelectedEventSchedule(schedule)
    setEventDetailOpen(true)
    setLoadingEnrolled(true)

    try {
      const [attRes, seRes] = await Promise.all([
        supabase
          .from('attendance')
          .select('employee_id, attendance_status, employees(id, name, employee_code, designation, departments(name))')
          .eq('schedule_id', schedule.id),
        supabase
          .from('schedule_employees')
          .select('employee_id, employees(id, name, employee_code, designation, departments(name))')
          .eq('schedule_id', schedule.id),
      ])

      if (attRes.error) throw attRes.error
      if (seRes.error) throw seRes.error

      const attData = attRes.data || []
      const seData = seRes.data || []
      const attStatusMap = new Map(attData.map(a => [a.employee_id, a.attendance_status || 'not_marked']))

      if (seData.length > 0) {
        const mapped: EnrolledEmployeeInfo[] = seData
          .map(item => {
            const emp = item.employees as unknown as Employee & { departments: { name: string } }
            if (!emp?.id) return null
            return {
              id: emp.id,
              name: emp.name || 'Unknown',
              code: emp.employee_code || '—',
              department: emp.departments?.name || '—',
              designation: emp.designation || '—',
              status: attStatusMap.get(emp.id) || 'not_marked',
            }
          })
          .filter((item): item is EnrolledEmployeeInfo => Boolean(item))
          .sort((a, b) => a.name.localeCompare(b.name))
        setEnrolledList(mapped)
      } else if (attData.length > 0) {
        const mapped: EnrolledEmployeeInfo[] = attData
          .map(item => {
            const emp = item.employees as unknown as Employee & { departments: { name: string } }
            if (!emp?.id) return null
            return {
              id: emp.id,
              name: emp.name || 'Unknown',
              code: emp.employee_code || '—',
              department: emp.departments?.name || '—',
              designation: emp.designation || '—',
              status: item.attendance_status || 'not_marked',
            }
          })
          .filter((item): item is EnrolledEmployeeInfo => Boolean(item))
          .sort((a, b) => a.name.localeCompare(b.name))
        setEnrolledList(mapped)
      } else {
        let resolved: Employee[] = []
        if (schedule.group_type === 'all') {
          resolved = activeEmployees
        } else if (schedule.group_type === 'department' && schedule.department_id) {
          resolved = activeEmployees.filter(e => e.department_id === schedule.department_id)
        }
        setEnrolledList(
          resolved.map(e => ({
            id: e.id,
            name: e.name,
            code: e.employee_code,
            department: (e as unknown as { departments: { name: string } })?.departments?.name || '—',
            designation: e.designation,
            status: 'not_marked',
          }))
        )
      }
    } catch (err) {
      console.error(err)
      toast.error(extractErrorMessage(err, 'Failed to load enrolled roster'))
      setEnrolledList([])
    } finally {
      setLoadingEnrolled(false)
    }
  }

  // Resolve employees for form (preserving any already-enrolled inactive staff when editing)
  const resolveEmployees = (): Employee[] => {
    if (form.group_type === 'all') return activeEmployees
    if (form.group_type === 'department' && form.department_id) {
      return activeEmployees.filter(e => e.department_id === form.department_id)
    }
    if (form.group_type === 'selected') {
      return employees.filter(e => form.selected_employees.includes(e.id))
    }
    return []
  }

  const syncScheduleRoster = async (
    scheduleId: string,
    trainingId: string,
    scheduledDate: string,
    resolved: Employee[]
  ) => {
    const resolvedIds = resolved.map(e => e.id)
    const resolvedSet = new Set(resolvedIds)
    const dueDate = computeDueDate(scheduledDate)

    const [seRes, attRes, histRes] = await Promise.all([
      supabase.from('schedule_employees').select('employee_id').eq('schedule_id', scheduleId),
      supabase.from('attendance').select('employee_id').eq('schedule_id', scheduleId),
      supabase.from('employee_training_history').select('employee_id').eq('schedule_id', scheduleId),
    ])
    const fetchErr = seRes.error || attRes.error || histRes.error
    if (fetchErr) throw fetchErr

    const existingSeSet = new Set((seRes.data || []).map(r => r.employee_id))
    const existingAttSet = new Set((attRes.data || []).map(r => r.employee_id))
    const existingHistSet = new Set((histRes.data || []).map(r => r.employee_id))

    const toAddSe = resolvedIds.filter(id => !existingSeSet.has(id))
    const toAddAtt = resolvedIds.filter(id => !existingAttSet.has(id))
    const toAddHist = resolvedIds.filter(id => !existingHistSet.has(id))
    const toRemove = Array.from(existingSeSet).filter(id => !resolvedSet.has(id))

    if (toAddSe.length > 0) {
      const { error: seErr } = await supabase
        .from('schedule_employees')
        .upsert(
          toAddSe.map(id => ({ schedule_id: scheduleId, employee_id: id })),
          { onConflict: 'schedule_id,employee_id', ignoreDuplicates: true }
        )
      if (seErr) throw seErr
    }

    if (toAddAtt.length > 0) {
      const { error: attErr } = await supabase
        .from('attendance')
        .upsert(
          toAddAtt.map(id => ({ schedule_id: scheduleId, employee_id: id, attendance_status: 'not_marked' })),
          { onConflict: 'schedule_id,employee_id', ignoreDuplicates: true }
        )
      if (attErr) throw attErr
    }

    if (toAddHist.length > 0) {
      const { error: histErr } = await supabase
        .from('employee_training_history')
        .upsert(
          toAddHist.map(id => ({
            employee_id: id,
            training_id: trainingId,
            schedule_id: scheduleId,
            status: dueDate < toLocalDateString() ? 'overdue' : 'pending',
            due_date: dueDate,
          })),
          { onConflict: 'employee_id,schedule_id', ignoreDuplicates: true }
        )
      if (histErr) throw histErr
    }

    if (toRemove.length > 0) {
      const [delSe, delAtt, delHist] = await Promise.all([
        supabase.from('schedule_employees').delete().eq('schedule_id', scheduleId).in('employee_id', toRemove),
        supabase.from('attendance').delete().eq('schedule_id', scheduleId).in('employee_id', toRemove),
        supabase.from('employee_training_history').delete().eq('schedule_id', scheduleId).in('employee_id', toRemove),
      ])
      const delErr = delSe.error || delAtt.error || delHist.error
      if (delErr) throw delErr
    }

    return { added: toAddSe.length, removed: toRemove.length }
  }

  const handleSave = async () => {
    if (!form.training_id) {
      toast.error('Please select a training course')
      return
    }
    if (!form.scheduled_date) {
      toast.error('Please select a scheduled date')
      return
    }
    if (!form.trainer_name.trim()) {
      toast.error('Trainer name is required')
      return
    }
    if (form.group_type === 'department' && !form.department_id) {
      toast.error('Please select a target department')
      return
    }
    if (form.group_type === 'selected' && form.selected_employees.length === 0) {
      toast.error('Please select at least one employee')
      return
    }

    setSaving(true)
    try {
      const payload = {
        training_id: form.training_id,
        scheduled_date: form.scheduled_date,
        trainer_name: form.trainer_name,
        group_type: form.group_type,
        department_id: form.group_type === 'department' ? form.department_id : null,
        status: form.status,
        notes: form.notes || null,
      }

      let scheduleId: string
      const resolved = resolveEmployees()
      const trainingName = trainings.find(t => t.id === form.training_id)?.name || 'Training'
      let successMsg = ''

      if (editing) {
        const { error } = await supabase
          .from('training_schedules')
          .update(payload)
          .eq('id', editing.id)
          .select('id')
          .single()
        if (error) throw error
        scheduleId = editing.id

        const { added, removed } = await syncScheduleRoster(
          scheduleId,
          form.training_id,
          form.scheduled_date,
          resolved
        )

        // Keep existing employee_training_history records aligned if course or date changed
        if (form.scheduled_date !== editing.scheduled_date || form.training_id !== editing.training_id) {
          const newDueDate = computeDueDate(form.scheduled_date)
          const isNewDuePast = newDueDate < toLocalDateString()
          const [updOpenHist, updDoneHist, updReschedHist] = await Promise.all([
            supabase
              .from('employee_training_history')
              .update({
                training_id: form.training_id,
                due_date: newDueDate,
                status: isNewDuePast ? 'overdue' : 'pending',
              })
              .eq('schedule_id', scheduleId)
              .in('status', ['pending', 'overdue']),
            supabase
              .from('employee_training_history')
              .update({
                training_id: form.training_id,
                completed_on: form.scheduled_date,
              })
              .eq('schedule_id', scheduleId)
              .eq('status', 'completed'),
            supabase
              .from('employee_training_history')
              .update({ training_id: form.training_id })
              .eq('schedule_id', scheduleId)
              .eq('status', 'rescheduled'),
          ])
          const syncDateErr = updOpenHist.error || updDoneHist.error || updReschedHist.error
          if (syncDateErr) throw syncDateErr
        }

        await logAudit({
          action: 'schedule_updated',
          entity_type: 'training_schedule',
          entity_id: editing.id,
          details: { ...payload, employee_count: resolved.length, added, removed },
        })
        successMsg = `Schedule updated (${resolved.length} enrolled${added ? `, +${added} added` : ''}${removed ? `, -${removed} removed` : ''})`
      } else {
        const { data, error } = await supabase.from('training_schedules').insert(payload).select().single()
        if (error) throw error
        scheduleId = data.id

        if (resolved.length > 0) {
          await syncScheduleRoster(scheduleId, form.training_id, form.scheduled_date, resolved)
        }

        await logAudit({
          action: 'schedule_created',
          entity_type: 'training_schedule',
          entity_id: scheduleId,
          details: { ...payload, employee_count: resolved.length },
        })
        successMsg = `Training scheduled with ${resolved.length} enrolled employee${resolved.length === 1 ? '' : 's'}!`
      }

      setDialogOpen(false)

      // Automatically record notifications & dispatch emails to selected target audience
      if (resolved.length > 0 && (!editing || notifyByEmail)) {
        try {
          const notifyRes = await dispatchAutomaticScheduleNotifications({
            scheduleId,
            trainingId: form.training_id,
            trainingName,
            scheduledDate: form.scheduled_date,
            trainerName: form.trainer_name.trim(),
            notes: form.notes.trim() || null,
            employees: resolved,
            mailProvider,
            sendEmails: notifyByEmail,
          })

          if (notifyRes.mode === 'emailjs') {
            if (notifyRes.failedCount === 0) {
              toast.success(`${successMsg} Sent automatic email to ${notifyRes.sentCount} employee(s).`)
            } else {
              toast.warning(
                `${successMsg} Sent ${notifyRes.sentCount} email(s), ${notifyRes.failedCount} failed.`
              )
            }
          } else if (notifyRes.mode === 'webmail') {
            const to = notifyRes.emails.length === 1 ? notifyRes.emails[0] : ''
            const bcc = notifyRes.emails.length > 1 ? notifyRes.emails.join(',') : ''
            const providerLabel = getMailProviderLabel(mailProvider)

            if (notifyRes.opened) {
              setPendingMailBanner(null)
              toast.success(
                `${successMsg} Opening ${providerLabel} for ${notifyRes.emailCount} selected employee(s).`
              )
            } else {
              setPendingMailBanner({
                to,
                bcc,
                subject: notifyRes.subject,
                body: notifyRes.body,
                provider: mailProvider,
                count: notifyRes.emailCount,
                trainingName,
              })
              toast.success(`${successMsg} Email ready for ${notifyRes.emailCount} employee(s).`, {
                action: {
                  label: `Open ${providerLabel}`,
                  onClick: () => dispatchEmail(mailProvider, to, bcc, notifyRes.subject, notifyRes.body),
                },
              })
            }
          } else {
            toast.success(successMsg)
          }
        } catch (notifyErr) {
          console.error('Notification dispatch error:', notifyErr)
          toast.warning(`${successMsg} (Email notification could not be triggered automatically — use Send Alerts.)`)
        }
      } else {
        toast.success(successMsg)
      }

      loadAll()
    } catch (e) {
      console.error(e)
      toast.error(extractErrorMessage(e, 'Failed to save schedule'))
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteSchedule = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      const trName = (deleteTarget as unknown as { trainings?: { name?: string } }).trainings?.name || 'Training Schedule'
      const { error } = await supabase
        .from('training_schedules')
        .delete()
        .eq('id', deleteTarget.id)
        .select('id')
        .single()
      if (error) throw error

      await logAudit({
        action: 'schedule_deleted',
        entity_type: 'training_schedule',
        entity_id: deleteTarget.id,
        details: { training: trName, scheduled_date: deleteTarget.scheduled_date },
      })
      toast.success(`Deleted schedule "${trName}" (${formatDate(deleteTarget.scheduled_date)})`)
      if (selectedEventSchedule?.id === deleteTarget.id) {
        setEventDetailOpen(false)
        setSelectedEventSchedule(null)
      }
      setDeleteTarget(null)
      await loadAll()
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete schedule'))
    } finally {
      setDeleting(false)
    }
  }

  const handleDownloadPdfSheet = () => {
    if (!selectedEventSchedule) return
    const trainingName = (selectedEventSchedule as unknown as { trainings: { name: string } }).trainings?.name || 'Training'

    exportAttendanceSheetPdf({
      trainingName,
      scheduledDate: selectedEventSchedule.scheduled_date,
      trainerName: selectedEventSchedule.trainer_name,
      groupType: selectedEventSchedule.group_type,
      employees: enrolledList.map(e => ({
        name: e.name,
        code: e.code,
        department: e.department,
        designation: e.designation,
        status: e.status,
      })),
    })
    toast.success('Printable PDF Attendance Sheet downloaded!')
  }

  const handleExport = () => {
    exportToExcel(
      filtered as unknown as Record<string, unknown>[],
      [
        { key: 'trainings', label: 'Training Course', formatter: (v: unknown) => (v as { name: string })?.name || '' },
        { key: 'scheduled_date', label: 'Scheduled Date', formatter: (v: unknown) => formatDate(v as string) },
        { key: 'trainer_name', label: 'Trainer Name' },
        { key: 'group_type', label: 'Target Group', formatter: (v: unknown) => String(v || '').toUpperCase() },
        { key: 'status', label: 'Status', formatter: (v: unknown) => String(v || '').toUpperCase() },
        { key: 'notes', label: 'Notes', formatter: (v: unknown) => (v as string) || '' },
      ],
      'FluidControl_Training_Schedules'
    )
    toast.success('Exported schedules to Excel')
  }

  const filtered = schedules.filter(s => {
    const matchSearch =
      (s as unknown as { trainings: { name: string } }).trainings?.name?.toLowerCase().includes(search.toLowerCase()) ||
      s.trainer_name.toLowerCase().includes(search.toLowerCase()) ||
      ((s as unknown as { departments: { name: string } }).departments?.name?.toLowerCase().includes(search.toLowerCase()) || '')
    const matchStatus = statusFilter === 'all' || s.status === statusFilter
    return matchSearch && matchStatus
  })

  // Calendar Month Navigation
  const prevMonth = () => {
    setCurrentDate(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
  }

  const nextMonth = () => {
    setCurrentDate(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
  }

  const goToToday = () => {
    const today = new Date()
    setCurrentDate(today)
    setSelectedDateStr(toLocalDateString(today))
  }

  // Month stats & Days Matrix calculation
  const { daysMatrix, monthYearLabel, currentMonthStats, selectedDateEvents, selectedDateFormatted } = useMemo(() => {
    const year = currentDate.getFullYear()
    const month = currentDate.getMonth()

    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ]
    const label = `${monthNames[month]} ${year}`

    // Start of month day (0 = Sun, 1 = Mon ... 6 = Sat)
    // Convert to Monday = 0, Sunday = 6
    const firstDayIndex = new Date(year, month, 1).getDay()
    const mondayBasedFirstDay = (firstDayIndex + 6) % 7

    const totalDaysInMonth = new Date(year, month + 1, 0).getDate()

    // Build grid cells
    const cells: {
      dayNumber: number | null
      dateStr: string | null
      isCurrentMonth: boolean
      isToday: boolean
      isSelected: boolean
      events: TrainingSchedule[]
    }[] = []

    // Empty offset cells before 1st of month
    for (let i = 0; i < mondayBasedFirstDay; i++) {
      cells.push({
        dayNumber: null,
        dateStr: null,
        isCurrentMonth: false,
        isToday: false,
        isSelected: false,
        events: []
      })
    }

    const todayStr = toLocalDateString()

    for (let day = 1; day <= totalDaysInMonth; day++) {
      const dayStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      const dayEvents = schedules.filter(s => s.scheduled_date === dayStr)

      cells.push({
        dayNumber: day,
        dateStr: dayStr,
        isCurrentMonth: true,
        isToday: dayStr === todayStr,
        isSelected: dayStr === selectedDateStr,
        events: dayEvents,
      })
    }

    // Fill trailing empty cells to complete the 7-column row
    while (cells.length % 7 !== 0) {
      cells.push({
        dayNumber: null,
        dateStr: null,
        isCurrentMonth: false,
        isToday: false,
        isSelected: false,
        events: []
      })
    }

    // Calculate month stats (exclude cancelled from active total)
    const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`
    const monthSchedules = schedules.filter(s => s.scheduled_date.startsWith(monthPrefix))
    const totalCount = monthSchedules.filter(s => s.status !== 'cancelled').length
    const upcomingCount = monthSchedules.filter(s => s.status === 'planned').length
    const completedCount = monthSchedules.filter(s => s.status === 'completed').length

    // Selected Date details
    const selectedEvents = schedules.filter(s => s.scheduled_date === selectedDateStr)

    // Formatted selected date
    let selFormatted = 'Selected Date'
    if (selectedDateStr) {
      const [sy, sm, sd] = selectedDateStr.split('-').map(Number)
      const dObj = new Date(sy, sm - 1, sd)
      const dayName = dObj.toLocaleDateString('en-US', { weekday: 'long' })
      const monthName = dObj.toLocaleDateString('en-US', { month: 'long' })
      selFormatted = `${dayName}, ${sd} ${monthName} ${sy}`
    }

    return {
      daysMatrix: cells,
      monthYearLabel: label,
      currentMonthStats: { total: totalCount, upcoming: upcomingCount, completed: completedCount },
      selectedDateEvents: selectedEvents,
      selectedDateFormatted: selFormatted
    }
  }, [currentDate, schedules, selectedDateStr])

  // Filter selected day events by active status filter if applicable
  const displayedDayEvents = useMemo(() => {
    if (statusFilter === 'all') return selectedDateEvents
    return selectedDateEvents.filter(s => s.status === statusFilter)
  }, [selectedDateEvents, statusFilter])

  const getStatusDotColor = (status: ScheduleStatus) => {
    switch (status) {
      case 'planned':
        return 'bg-blue-500'
      case 'ongoing':
        return 'bg-amber-500'
      case 'completed':
        return 'bg-emerald-500'
      case 'cancelled':
        return 'bg-slate-700'
      default:
        return 'bg-indigo-500'
    }
  }

  return (
    <div className="space-y-5 animate-fade-in max-w-7xl mx-auto pb-10">
      {/* Top Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            Training Schedule
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            {schedules.filter(s => s.status === 'planned').length} planned sessions
          </p>
        </div>

        {/* Top Right Controls & Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/emails')}
            className="h-9 border-slate-300 hover:bg-slate-100 text-slate-700 shadow-xs"
          >
            <Mail className="h-4 w-4 mr-1.5 text-blue-600" /> Send Alerts
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
            className="h-9 border-slate-300 hover:bg-slate-100 text-slate-700 shadow-xs"
          >
            <Download className="h-4 w-4 mr-1.5 text-slate-700" /> Export
          </Button>
          <Button size="sm" onClick={() => openCreate()} className="h-9 font-medium shadow-xs">
            <Plus className="h-4 w-4 mr-1.5" /> Schedule Training
          </Button>
        </div>
      </div>

      {loadError && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 flex-shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button variant="outline" size="sm" onClick={loadAll}>
            Retry
          </Button>
        </div>
      )}

      {pendingMailBanner && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-blue-600 flex-shrink-0" />
            <span>
              Browser blocked the automatic popup for <strong>{pendingMailBanner.trainingName}</strong> ({pendingMailBanner.count} recipient{pendingMailBanner.count === 1 ? '' : 's'}). Click to open email compose:
            </span>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <Button
              size="sm"
              onClick={() => {
                dispatchEmail(
                  pendingMailBanner.provider,
                  pendingMailBanner.to,
                  pendingMailBanner.bcc,
                  pendingMailBanner.subject,
                  pendingMailBanner.body
                )
                setPendingMailBanner(null)
              }}
            >
              <ExternalLink className="h-3.5 w-3.5 mr-1.5" /> Open {getMailProviderLabel(pendingMailBanner.provider)}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setPendingMailBanner(null)}>
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {/* Two Tabs: List View and Calendar View */}
      <Tabs value={tab} onValueChange={v => setTab(v as 'list' | 'calendar')} className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <TabsList className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl h-auto w-full sm:w-auto grid grid-cols-2 sm:inline-flex">
            <TabsTrigger
              value="list"
              className="rounded-lg px-4 py-2 text-xs sm:text-sm font-medium data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-slate-900 dark:data-[state=active]:text-slate-100 data-[state=active]:shadow-xs transition-all"
            >
              List View
            </TabsTrigger>
            <TabsTrigger
              value="calendar"
              className="rounded-lg px-4 py-2 text-xs sm:text-sm font-medium data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-slate-900 dark:data-[state=active]:text-slate-100 data-[state=active]:shadow-xs transition-all"
            >
              Calendar View
            </TabsTrigger>
          </TabsList>

          {/* Month Navigation Pill (Visible when on Calendar Tab) */}
          {tab === 'calendar' && (
            <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs p-1 self-start sm:self-auto">
              <Button
                variant="ghost"
                size="sm"
                onClick={goToToday}
                className="h-7 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              >
                Today
              </Button>
              <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-1" />
              <button
                onClick={prevMonth}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 transition-colors"
                title="Previous Month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-3 text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 min-w-28 sm:min-w-32 text-center select-none">
                {monthYearLabel}
              </span>
              <button
                onClick={nextMonth}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 transition-colors"
                title="Next Month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* --- LIST VIEW CONTENT --- */}
        <TabsContent value="list" className="mt-0 space-y-4">
          <Card className="rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
            <CardContent className="p-4 sm:p-6 space-y-4">
              {/* Search and Status Filter Row */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search schedules..."
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    className="pl-9 h-10 bg-slate-50/70 dark:bg-slate-900 border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm"
                  />
                </div>
                <Select value={statusFilter} onValueChange={(v: any) => setStatusFilter(v)}>
                  <SelectTrigger className="w-full sm:w-44 h-10 bg-slate-50/70 dark:bg-slate-900 border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm">
                    <SelectValue placeholder="All Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="planned">Planned</SelectItem>
                    <SelectItem value="ongoing">Ongoing</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                    <SelectItem value="cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Table or Empty State */}
              {loading ? (
                <div className="flex justify-center py-16">
                  <div className="h-8 w-8 rounded-full border-4 border-primary/30 border-t-primary animate-spin" />
                </div>
              ) : filtered.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <CalendarDays className="h-12 w-12 text-muted-foreground/40 mb-3" />
                  <p className="font-semibold text-slate-700 dark:text-slate-300">No scheduled sessions found</p>
                  <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                    {search || statusFilter !== 'all'
                      ? 'No sessions match your search criteria. Try adjusting filters.'
                      : 'Schedule a new training session to get started.'}
                  </p>
                  <Button className="mt-4" size="sm" onClick={() => openCreate()}>
                    <Plus className="h-4 w-4 mr-1.5" /> Schedule Training
                  </Button>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-100 dark:border-slate-800">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th className="py-3 px-4 text-[11px] sm:text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase bg-slate-50/80 dark:bg-slate-900/80">
                          TRAINING
                        </th>
                        <th className="py-3 px-4 text-[11px] sm:text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase bg-slate-50/80 dark:bg-slate-900/80">
                          DATE
                        </th>
                        <th className="py-3 px-4 text-[11px] sm:text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase bg-slate-50/80 dark:bg-slate-900/80">
                          TRAINER
                        </th>
                        <th className="py-3 px-4 text-[11px] sm:text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase bg-slate-50/80 dark:bg-slate-900/80">
                          GROUP
                        </th>
                        <th className="py-3 px-4 text-[11px] sm:text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase bg-slate-50/80 dark:bg-slate-900/80">
                          STATUS
                        </th>
                        <th className="py-3 px-4 text-[11px] sm:text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase bg-slate-50/80 dark:bg-slate-900/80 text-right sm:text-left">
                          ACTIONS
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filtered.map(s => {
                        const trName = (s as unknown as { trainings: { name: string } }).trainings?.name || '—'
                        const deptName = (s as unknown as { departments: { name: string } })?.departments?.name
                        return (
                          <tr key={s.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                            <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {trName}
                            </td>
                            <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300 font-medium whitespace-nowrap text-xs sm:text-sm">
                              {formatDate(s.scheduled_date)}
                            </td>
                            <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap text-xs sm:text-sm">
                              {s.trainer_name}
                            </td>
                            <td className="py-3.5 px-4 text-slate-600 dark:text-slate-400 text-xs whitespace-nowrap">
                              {s.group_type === 'department'
                                ? `Dept: ${deptName || '—'}`
                                : s.group_type === 'all'
                                ? 'All'
                                : 'Selected Staff'}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span className={`status-badge capitalize ${getStatusColor(s.status)}`}>
                                {s.status}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap text-right sm:text-left">
                              <div className="flex items-center gap-1.5 sm:justify-start justify-end">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  onClick={() => openEdit(s)}
                                  title="Edit Training Schedule"
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 text-xs text-primary hover:bg-primary/10 hidden md:inline-flex"
                                  onClick={() => openEventDetails(s)}
                                >
                                  <Eye className="h-3.5 w-3.5 mr-1" /> View Roster
                                </Button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* --- CALENDAR VIEW CONTENT --- */}
        <TabsContent value="calendar" className="mt-0 space-y-5">
          {/* Filter Pills & Month Statistics Banner */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs">
            {/* Status Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              <button
                onClick={() => setStatusFilter('all')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                  statusFilter === 'all'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-indigo-500" />
                All Sessions
              </button>

          <button
            onClick={() => setStatusFilter('planned')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
              statusFilter === 'planned'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-blue-500" />
            Upcoming
          </button>

          <button
            onClick={() => setStatusFilter('ongoing')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
              statusFilter === 'ongoing'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            In Progress
          </button>

          <button
            onClick={() => setStatusFilter('completed')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
              statusFilter === 'completed'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Completed
          </button>

          <button
            onClick={() => setStatusFilter('cancelled')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
              statusFilter === 'cancelled'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-slate-950 dark:bg-slate-400" />
            Cancelled
          </button>
        </div>

        {/* Month Summary Metrics */}
        <div className="flex items-center gap-3 sm:gap-4 text-xs font-medium text-slate-600 dark:text-slate-400 self-end lg:self-auto flex-shrink-0">
          <span>This Month: <strong className="text-slate-900 dark:text-slate-100">{currentMonthStats.total}</strong> total</span>
          <span className="text-blue-600 dark:text-blue-400 font-bold">{currentMonthStats.upcoming} Upcoming</span>
          <span className="text-emerald-600 dark:text-emerald-400 font-bold">{currentMonthStats.completed} Completed</span>
        </div>
      </div>

      {/* Main Grid View & Detail Panel Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: 7-Column Calendar Grid (7 to 8 Columns on lg) */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
          {/* Weekday Header Row */}
          <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-center text-[11px] sm:text-xs font-bold text-slate-600 dark:text-slate-400 py-3">
            {WEEKDAYS.map((day, i) => (
              <div key={day}>
                <span className="hidden sm:inline">{day}</span>
                <span className="sm:hidden">{WEEKDAYS_SHORT[i]}</span>
              </div>
            ))}
          </div>

          {/* 7-Column Month Days Matrix */}
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-slate-800/60 bg-slate-100 dark:bg-slate-800/40">
            {daysMatrix.map((cell, idx) => {
              if (!cell.isCurrentMonth) {
                return (
                  <div
                    key={`empty-${idx}`}
                    className="bg-white dark:bg-slate-900 min-h-20 sm:min-h-28 p-1.5 sm:p-2.5 opacity-30 select-none"
                  />
                )
              }

              // Filter cell events by status if active
              const visibleEvents = statusFilter === 'all'
                ? cell.events
                : cell.events.filter(e => e.status === statusFilter)

              return (
                <div
                  key={cell.dateStr}
                  onClick={() => cell.dateStr && setSelectedDateStr(cell.dateStr)}
                  onDoubleClick={() => cell.dateStr && openCreate(cell.dateStr)}
                  className={`bg-white dark:bg-slate-900 min-h-20 sm:min-h-28 p-1.5 sm:p-2 flex flex-col justify-between cursor-pointer transition-all duration-150 relative group select-none ${
                    cell.isSelected
                      ? 'bg-indigo-50/70 dark:bg-indigo-950/30 ring-2 ring-indigo-500 ring-inset z-10'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  {/* Top Day Number */}
                  <div className="flex items-center justify-between">
                    {cell.isToday ? (
                      <span className="h-6 w-6 sm:h-7 sm:w-7 rounded-full bg-indigo-600 text-white font-bold text-xs flex items-center justify-center shadow-xs">
                        {cell.dayNumber}
                      </span>
                    ) : (
                      <span
                        className={`text-xs sm:text-sm font-semibold ${
                          cell.isSelected
                            ? 'text-indigo-600 dark:text-indigo-400 font-bold'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {cell.dayNumber}
                      </span>
                    )}

                    {/* Plus icon on hover for quick add */}
                    <button
                      onClick={e => {
                        e.stopPropagation()
                        if (cell.dateStr) openCreate(cell.dateStr)
                      }}
                      className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-opacity"
                      title="Schedule on this date"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>

                  {/* Events Container */}
                  <div className="mt-1 space-y-1 overflow-hidden flex-1">
                    {visibleEvents.slice(0, 2).map(ev => {
                      const trName = (ev as unknown as { trainings: { name: string } })?.trainings?.name || 'Training'
                      const dotColor = getStatusDotColor(ev.status)
                      return (
                        <div
                          key={ev.id}
                          onClick={e => {
                            e.stopPropagation()
                            openEventDetails(ev)
                          }}
                          className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 border border-slate-200/60 dark:border-slate-700/50 text-[10px] sm:text-[11px] font-medium text-slate-800 dark:text-slate-200 truncate flex items-center gap-1 transition-colors"
                          title={`${trName} (${ev.trainer_name})`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${dotColor}`} />
                          <span className="truncate">{trName}</span>
                        </div>
                      )
                    })}

                    {visibleEvents.length > 2 && (
                      <div className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 px-1">
                        +{visibleEvents.length - 2} more
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* RIGHT: Selected Day Schedule Details Card (Matching Screenshot exactly) */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs p-5 sm:p-6 space-y-5">
          {/* Header */}
          <div>
            <p className="text-indigo-600 dark:text-indigo-400 font-bold text-[11px] sm:text-xs tracking-wider uppercase mb-1">
              {selectedDateStr === toLocalDateString() ? "TODAY'S SCHEDULE" : 'SELECTED DAY SCHEDULE'}
            </p>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
              {selectedDateFormatted}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {displayedDayEvents.length === 0
                ? 'No sessions scheduled'
                : `${displayedDayEvents.length} session${displayedDayEvents.length > 1 ? 's' : ''} scheduled`}
            </p>
          </div>

          {/* Event Content List or Empty State */}
          {displayedDayEvents.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
              <div className="h-12 w-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                <CalendarIcon className="h-6 w-6 stroke-1" />
              </div>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-[220px]">
                No training programs scheduled for this date.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => openCreate(selectedDateStr)}
                className="mt-2 text-xs border-indigo-200 text-indigo-600 hover:bg-indigo-50"
              >
                <Plus className="h-3.5 w-3.5 mr-1" /> Schedule Session
              </Button>
            </div>
          ) : (
            <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
              {displayedDayEvents.map(s => {
                const trName = (s as unknown as { trainings: { name: string } })?.trainings?.name || 'Training'
                const deptName = (s as unknown as { departments: { name: string } })?.departments?.name || 'All Departments'
                return (
                  <div
                    key={s.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20 transition-all space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                          {trName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                          <User className="h-3 w-3 text-indigo-500" /> Trainer: <strong>{s.trainer_name}</strong>
                        </p>
                      </div>
                      <Badge variant="outline" className={`text-[10px] capitalize font-semibold ${getStatusColor(s.status)}`}>
                        {s.status}
                      </Badge>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-slate-500">
                      <span className="flex items-center gap-1">
                        <Users className="h-3 w-3" /> Group: <strong className="capitalize">{s.group_type}</strong>
                      </span>
                      {s.group_type === 'department' && (
                        <span className="truncate">({deptName})</span>
                      )}
                    </div>

                    {/* Action buttons */}
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-800/80">
                      <Button
                        variant="default"
                        size="sm"
                        onClick={() => openEventDetails(s)}
                        className="h-7 text-xs flex-1"
                      >
                        <Eye className="h-3 w-3 mr-1" /> View Roster
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => navigate('/attendance')}
                        className="h-7 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                        title="Mark Attendance"
                      >
                        <ClipboardCheck className="h-3 w-3 mr-1 text-emerald-600" /> Attendance
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => openEdit(s)}
                        className="h-7 w-7 text-slate-500 hover:text-slate-900"
                        title="Edit Schedule"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </TabsContent>
  </Tabs>

      {/* Roster & Quick Event Detail Dialog */}
      <Dialog open={eventDetailOpen} onOpenChange={setEventDetailOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <div className="flex items-start justify-between gap-3 pr-6">
              <div>
                <DialogTitle className="text-lg">
                  {(selectedEventSchedule as unknown as { trainings: { name: string } })?.trainings?.name || 'Training Session Details'}
                </DialogTitle>
                <p className="text-xs text-muted-foreground mt-1">
                  Scheduled for {selectedEventSchedule && formatDate(selectedEventSchedule.scheduled_date)} · Trainer: {selectedEventSchedule?.trainer_name}
                </p>
              </div>
              {selectedEventSchedule && (
                <Badge variant="outline" className={`capitalize ${getStatusColor(selectedEventSchedule.status)}`}>
                  {selectedEventSchedule.status}
                </Badge>
              )}
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-4 py-2">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 bg-muted/40 rounded-xl text-xs">
              <div>
                <span className="text-muted-foreground">Target Group:</span>
                <p className="font-semibold capitalize mt-0.5">{selectedEventSchedule?.group_type}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Enrolled Trainees:</span>
                <p className="font-semibold text-primary mt-0.5">{enrolledList.length} Employees</p>
              </div>
              <div>
                <span className="text-muted-foreground">Department:</span>
                <p className="font-semibold mt-0.5 truncate">
                  {(selectedEventSchedule as unknown as { departments: { name: string } })?.departments?.name || 'All'}
                </p>
              </div>
            </div>

            {selectedEventSchedule?.notes && (
              <div className="p-3 bg-slate-50 dark:bg-slate-900 border rounded-xl text-xs space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Session Notes:</span>
                <p className="text-muted-foreground">{selectedEventSchedule.notes}</p>
              </div>
            )}

            {/* Enrolled Employee List */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                Assigned Employee Roster ({enrolledList.length})
              </h4>
              {loadingEnrolled ? (
                <div className="flex justify-center py-8">
                  <div className="h-6 w-6 rounded-full border-4 border-primary/30 border-t-primary animate-spin" />
                </div>
              ) : enrolledList.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-4">No employees assigned to this schedule.</p>
              ) : (
                <div className="divide-y divide-border border rounded-xl overflow-hidden max-h-56 overflow-y-auto">
                  {enrolledList.map(emp => (
                    <div key={emp.id} className="p-2.5 flex items-center justify-between text-xs hover:bg-muted/30">
                      <div>
                        <p className="font-medium">{emp.name}</p>
                        <p className="text-[11px] text-muted-foreground font-mono">{emp.code} · {emp.department} ({emp.designation})</p>
                      </div>
                      <Badge variant="outline" className={`text-[10px] capitalize ${getStatusColor(emp.status)}`}>
                        {emp.status.replace('_', ' ')}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="gap-2 pt-3 border-t flex-wrap">
            {enrolledList.some(e => e.status === 'absent') && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setRescheduleAbsentOpen(true)}
                className="border-blue-300 text-blue-700 bg-blue-50/70 hover:bg-blue-100"
              >
                <CalendarPlus className="h-4 w-4 mr-1.5" />
                Re-schedule Absent ({enrolledList.filter(e => e.status === 'absent').length})
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={handleDownloadPdfSheet} disabled={enrolledList.length === 0}>
              <Download className="h-4 w-4 mr-1.5 text-blue-600" /> Download Attendance Sheet PDF
            </Button>
            <Button size="sm" onClick={() => { setEventDetailOpen(false); navigate('/attendance') }}>
              <ClipboardCheck className="h-4 w-4 mr-1.5" /> Mark Attendance
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Schedule Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Training Schedule' : 'Schedule a Training Session'}</DialogTitle>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-4 py-2 pr-1">
            <div className="space-y-1.5">
              <Label>Training Course *</Label>
              <Select value={form.training_id} onValueChange={v => setForm(f => ({ ...f, training_id: v }))}>
                <SelectTrigger><SelectValue placeholder="Select course…" /></SelectTrigger>
                <SelectContent>
                  {trainings
                    .filter(t => t.is_active || t.id === form.training_id)
                    .map(t => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name} ({t.frequency}){!t.is_active ? ' [Inactive]' : ''}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Scheduled Date *</Label>
                <Input
                  type="date"
                  value={form.scheduled_date}
                  onChange={e => setForm(f => ({ ...f, scheduled_date: e.target.value }))}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Trainer Name *</Label>
                <Input
                  placeholder="e.g. Dr. Rajesh Sharma"
                  value={form.trainer_name}
                  onChange={e => setForm(f => ({ ...f, trainer_name: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Target Audience *</Label>
                <Select value={form.group_type} onValueChange={v => setForm(f => ({ ...f, group_type: v as GroupType }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Employees ({activeEmployees.length})</SelectItem>
                    <SelectItem value="department">Specific Department</SelectItem>
                    <SelectItem value="selected">Selected Employees</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {form.group_type === 'department' && (
                <div className="space-y-1.5">
                  <Label>Department *</Label>
                  <Select value={form.department_id} onValueChange={v => setForm(f => ({ ...f, department_id: v }))}>
                    <SelectTrigger><SelectValue placeholder="Choose department…" /></SelectTrigger>
                    <SelectContent>
                      {departments.map(d => (
                        <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select value={form.status} onValueChange={v => setForm(f => ({ ...f, status: v as ScheduleStatus }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="planned">Planned</SelectItem>
                    <SelectItem value="ongoing">Ongoing</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                    <SelectItem value="cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Individual Employee Selection Multi-select */}
            {form.group_type === 'selected' && (() => {
              const selectableEmployees = employees.filter(
                e => e.is_active || form.selected_employees.includes(e.id)
              )
              return (
              <div className="space-y-2 border rounded-xl p-3 bg-muted/20">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">Select Employees ({form.selected_employees.length} selected)</Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 text-xs text-primary"
                    onClick={() => {
                      const allIds = activeEmployees.map(e => e.id)
                      const allActiveSelected =
                        allIds.length > 0 && allIds.every(id => form.selected_employees.includes(id))
                      setForm(f => ({
                        ...f,
                        selected_employees: allActiveSelected ? [] : allIds,
                      }))
                    }}
                  >
                    {activeEmployees.length > 0 && activeEmployees.every(e => form.selected_employees.includes(e.id))
                      ? 'Deselect All'
                      : 'Select All'}
                  </Button>
                </div>
                <div className="max-h-44 overflow-y-auto space-y-1.5 divide-y divide-border/50">
                  {selectableEmployees.map(emp => {
                    const isChecked = form.selected_employees.includes(emp.id)
                    return (
                      <label key={emp.id} className="flex items-center gap-2.5 p-1.5 hover:bg-muted/40 rounded cursor-pointer text-xs">
                        <Checkbox
                          checked={isChecked}
                          onCheckedChange={checked => {
                            setForm(f => ({
                              ...f,
                              selected_employees: checked
                                ? [...f.selected_employees, emp.id]
                                : f.selected_employees.filter(id => id !== emp.id),
                            }))
                          }}
                        />
                        <span className="font-medium">{emp.name}</span>
                        <span className="text-muted-foreground font-mono text-[11px]">({emp.employee_code})</span>
                        {!emp.is_active && (
                          <span className="text-[10px] text-amber-700 font-medium">[Inactive]</span>
                        )}
                      </label>
                    )
                  })}
                </div>
              </div>
              )
            })()}

            <div className="space-y-1.5">
              <Label>Session Notes / Agenda (Optional)</Label>
              <Textarea
                rows={3}
                placeholder="Key learning objectives, location / meeting room, required materials..."
                value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
              />
            </div>

            {/* Automatic Target Audience Email Notification Option */}
            {(() => {
              const previewTargets = resolveEmployees()
              const emailCount = previewTargets.filter(e => Boolean(e.email?.trim())).length
              return (
                <div className="rounded-xl border border-blue-200/80 bg-blue-50/50 dark:bg-blue-950/20 p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <Mail className="h-4 w-4 text-blue-600 mt-0.5 flex-shrink-0" />
                      <div>
                        <Label htmlFor="auto-notify-email" className="text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer">
                          {editing ? 'Send Updated Email Notification to Target Audience' : 'Automatically Notify Target Audience via Email'}
                        </Label>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {previewTargets.length === 0
                            ? 'Select target audience above to include recipients.'
                            : `${emailCount} of ${previewTargets.length} selected employee${previewTargets.length === 1 ? '' : 's'} have an email address.`}
                        </p>
                      </div>
                    </div>
                    <Switch
                      id="auto-notify-email"
                      checked={notifyByEmail}
                      onCheckedChange={setNotifyByEmail}
                    />
                  </div>

                  {notifyByEmail && !isDirectEmailConfigured() && (
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-blue-200/60">
                      <span className="text-[11px] text-muted-foreground">Open invitation draft automatically in:</span>
                      <Select
                        value={mailProvider}
                        onValueChange={v => {
                          const p = v as MailProvider
                          setMailProvider(p)
                          saveMailProvider(p)
                        }}
                      >
                        <SelectTrigger className="w-[155px] h-8 text-xs bg-white dark:bg-slate-900">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="gmail">Gmail</SelectItem>
                          <SelectItem value="outlook">Outlook Web</SelectItem>
                          <SelectItem value="mailto">Mail App</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              )
            })()}
          </div>

          <DialogFooter
            className={
              editing
                ? 'gap-2 pt-3 border-t flex-col-reverse sm:flex-row sm:justify-between'
                : 'gap-2 pt-3 border-t'
            }
          >
            {editing && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-red-600 border-red-200 hover:bg-red-50"
                disabled={saving}
                onClick={() => {
                  const target = editing
                  setDialogOpen(false)
                  setDeleteTarget(target)
                }}
              >
                <Trash2 className="h-3.5 w-3.5 mr-1.5" /> Delete Schedule
              </Button>
            )}
            <div className="flex items-center justify-end gap-2">
              <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Schedule Session'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Schedule Confirmation Dialog */}
      <Dialog open={!!deleteTarget} onOpenChange={open => !deleting && !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <Trash2 className="h-5 w-5" />
              Delete Training Schedule?
            </DialogTitle>
          </DialogHeader>
          {deleteTarget && (
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                Are you sure you want to permanently delete{' '}
                <span className="font-semibold text-foreground">
                  {(deleteTarget as unknown as { trainings?: { name?: string } }).trainings?.name || 'this training session'}
                </span>{' '}
                scheduled on <span className="font-semibold text-foreground">{formatDate(deleteTarget.scheduled_date)}</span> (Trainer: {deleteTarget.trainer_name})?
              </p>
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                This will permanently remove the schedule along with its enrolled employee roster, attendance records, linked training history entries, and attached quizzes. This action cannot be undone.
              </div>
            </div>
          )}
          <DialogFooter className="gap-2 pt-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeleteSchedule} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete Schedule'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {selectedEventSchedule && enrolledList.some(e => e.status === 'absent') && (
        <RescheduleAbsentModal
          open={rescheduleAbsentOpen}
          onOpenChange={setRescheduleAbsentOpen}
          trainingId={selectedEventSchedule.training_id}
          trainingName={(selectedEventSchedule as unknown as { trainings: { name: string } })?.trainings?.name || 'Training Session'}
          defaultTrainerName={selectedEventSchedule.trainer_name}
          excludeScheduleId={selectedEventSchedule.id}
          employees={enrolledList
            .filter(e => e.status === 'absent')
            .map(e => ({
              employeeId: e.id,
              employeeName: e.name,
              employeeCode: e.code,
              sourceScheduleId: selectedEventSchedule.id,
            }))}
          onSuccess={() => {
            loadAll()
            openEventDetails(selectedEventSchedule)
          }}
        />
      )}
    </div>
  )
}
