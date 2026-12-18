import { useState, useEffect } from 'react'
import { Download, Search, Filter, User, TrendingUp, AlertTriangle, CheckCircle, FileSpreadsheet, FileText, Printer, CalendarPlus } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { exportToExcel, exportToCsv } from '@/lib/excel'
import { exportComplianceReportPdf, exportEmployeeHistoryPdf } from '@/lib/pdf'
import { RescheduleAbsentModal } from '@/components/RescheduleAbsentModal'
import type { RescheduleEmployeeTarget } from '@/lib/reschedule'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { extractErrorMessage, formatDate, getStatusColor, isHistoryOverdue, toLocalDateString } from '@/lib/utils'
import { toast } from 'sonner'
import type { Training, Department, Employee, EmployeeTrainingHistory } from '@/types'

type HistoryWithRelations = EmployeeTrainingHistory & {
  employees: Employee & { departments: Department }
  trainings: Training
  training_schedules: { scheduled_date: string; trainer_name: string; status?: string } | null
}

export default function ReportsPage() {
  const [history, setHistory] = useState<HistoryWithRelations[]>([])
  const [trainings, setTrainings] = useState<Training[]>([])
  const [departments, setDepartments] = useState<Department[]>([])
  const [employees, setEmployees] = useState<Employee[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Filters
  const [statusFilter, setStatusFilter] = useState('all')
  const [trainingFilter, setTrainingFilter] = useState('all')
  const [departmentFilter, setDepartmentFilter] = useState('all')
  const [employeeFilter, setEmployeeFilter] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [search, setSearch] = useState('')

  // Employee drill-down
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null)
  const [empHistory, setEmpHistory] = useState<HistoryWithRelations[]>([])
  const [empDialog, setEmpDialog] = useState(false)

  // Re-schedule / Re-assign modal state
  const [rescheduleTarget, setRescheduleTarget] = useState<{
    trainingId: string
    trainingName: string
    defaultTrainerName?: string
    excludeScheduleId?: string
    employees: RescheduleEmployeeTarget[]
  } | null>(null)

  useEffect(() => {
    loadAll()
  }, [])

  const loadAll = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const { error: rpcErr } = await supabase.rpc('refresh_overdue_training_statuses')
      if (rpcErr) {
        console.warn('Overdue status refresh skipped:', rpcErr.message)
      }

      const [histRes, trRes, deptRes, empRes] = await Promise.all([
        supabase
          .from('employee_training_history')
          .select('*, employees(*, departments(*)), trainings(*), training_schedules(scheduled_date, trainer_name, status)'),
        supabase.from('trainings').select('*').order('name'),
        supabase.from('departments').select('*').order('name'),
        supabase.from('employees').select('*, departments(name)').order('name'),
      ])

      const firstError = histRes.error || trRes.error || deptRes.error || empRes.error
      if (firstError) throw firstError

      const validHistory = ((histRes.data || []) as unknown as HistoryWithRelations[])
        .filter(h => h.training_schedules?.status !== 'cancelled')
        .sort((a, b) => {
          const dateA = a.training_schedules?.scheduled_date || a.due_date || ''
          const dateB = b.training_schedules?.scheduled_date || b.due_date || ''
          return dateB.localeCompare(dateA)
        })

      setHistory(validHistory)
      setTrainings(trRes.data || [])
      setDepartments(deptRes.data || [])
      setEmployees((empRes.data || []) as unknown as Employee[])
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to load compliance report data from Supabase')
      setLoadError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  const openEmpDrilldown = async (emp: Employee) => {
    if (!emp?.id) return
    setSelectedEmployee(emp)
    setEmpDialog(true)
    try {
      const { data, error } = await supabase
        .from('employee_training_history')
        .select('*, employees(*, departments(*)), trainings(*), training_schedules(scheduled_date, trainer_name, status)')
        .eq('employee_id', emp.id)

      if (error) throw error

      const sorted = ((data || []) as unknown as HistoryWithRelations[])
        .filter(h => h.training_schedules?.status !== 'cancelled')
        .sort((a, b) => {
          const dateA = a.training_schedules?.scheduled_date || a.due_date || ''
          const dateB = b.training_schedules?.scheduled_date || b.due_date || ''
          return dateB.localeCompare(dateA)
        })

      setEmpHistory(sorted)
    } catch (err) {
      setEmpHistory([])
      toast.error(extractErrorMessage(err, `Failed to load training records for ${emp.name}`))
    }
  }

  const todayStr = toLocalDateString()
  const getEffectiveStatus = (h: HistoryWithRelations) =>
    isHistoryOverdue(h.status, h.due_date, todayStr) ? 'overdue' : h.status

  const filtered = history.filter(h => {
    const isOverdue = isHistoryOverdue(h.status, h.due_date, todayStr)
    const isPending = h.status === 'pending' && (!h.due_date || h.due_date >= todayStr)
    const isCompleted = h.status === 'completed'

    let matchStatus = true
    if (statusFilter === 'completed') matchStatus = isCompleted
    else if (statusFilter === 'pending') matchStatus = isPending
    else if (statusFilter === 'overdue') matchStatus = isOverdue
    else if (statusFilter === 'rescheduled') matchStatus = h.status === 'rescheduled'

    const matchTraining = trainingFilter === 'all' || h.training_id === trainingFilter
    const matchDept = departmentFilter === 'all' || h.employees?.department_id === departmentFilter
    const matchEmp = employeeFilter === 'all' || h.employee_id === employeeFilter
    
    const searchLower = search.toLowerCase().trim()
    const matchSearch =
      !searchLower ||
      h.employees?.name?.toLowerCase().includes(searchLower) ||
      h.employees?.employee_code?.toLowerCase().includes(searchLower) ||
      h.employees?.email?.toLowerCase().includes(searchLower) ||
      h.employees?.departments?.name?.toLowerCase().includes(searchLower) ||
      h.trainings?.name?.toLowerCase().includes(searchLower) ||
      h.training_schedules?.trainer_name?.toLowerCase().includes(searchLower)

    const schedDate = h.training_schedules?.scheduled_date || ''
    const matchDateFrom = !dateFrom || (Boolean(schedDate) && schedDate >= dateFrom)
    const matchDateTo = !dateTo || (Boolean(schedDate) && schedDate <= dateTo)
    return matchStatus && matchTraining && matchDept && matchEmp && matchSearch && matchDateFrom && matchDateTo
  })

  const buildExportRows = (data: HistoryWithRelations[]) =>
    data.map(h => ({
      ...h,
      effective_status: getEffectiveStatus(h),
    }))

  const exportColumns = [
    { key: 'employees', label: 'Employee Name', formatter: (v: unknown) => (v as Employee)?.name || '' },
    { key: 'employees', label: 'Employee Code', formatter: (v: unknown) => (v as Employee)?.employee_code || '' },
    { key: 'employees', label: 'Department', formatter: (v: unknown) => (v as Employee & { departments: Department })?.departments?.name || '' },
    { key: 'trainings', label: 'Training Program', formatter: (v: unknown) => (v as Training)?.name || '' },
    { key: 'training_schedules', label: 'Scheduled Date', formatter: (v: unknown) => formatDate((v as { scheduled_date: string })?.scheduled_date) },
    { key: 'effective_status', label: 'Status', formatter: (v: unknown) => String(v || '').toUpperCase() },
    { key: 'completed_on', label: 'Completed On', formatter: (v: unknown) => formatDate(v as string) },
    { key: 'due_date', label: 'Due Date', formatter: (v: unknown) => formatDate(v as string) },
  ]

  const handleExportExcel = (data: HistoryWithRelations[], filename: string) => {
    exportToExcel(buildExportRows(data) as unknown as Record<string, unknown>[], exportColumns, filename)
  }

  const handleExportCsv = (data: HistoryWithRelations[], filename: string) => {
    exportToCsv(buildExportRows(data) as unknown as Record<string, unknown>[], exportColumns, filename)
  }

  const handleExportPdf = (data: HistoryWithRelations[]) => {
    const counts = {
      completed: data.filter(h => h.status === 'completed').length,
      pending: data.filter(h => h.status === 'pending' && (!h.due_date || h.due_date >= todayStr)).length,
      overdue: data.filter(h => isHistoryOverdue(h.status, h.due_date, todayStr)).length,
    }

    exportComplianceReportPdf({
      records: data.map(h => ({
        employeeName: h.employees?.name || 'N/A',
        employeeCode: h.employees?.employee_code || 'N/A',
        department: h.employees?.departments?.name || 'N/A',
        trainingName: h.trainings?.name || 'N/A',
        scheduledDate: h.training_schedules?.scheduled_date || '',
        status: getEffectiveStatus(h),
        completedOn: h.completed_on ?? undefined,
        dueDate: h.due_date ?? undefined,
      })),
      filterSummary: `Status: ${statusFilter} | Dept: ${departmentFilter !== 'all' ? departments.find(d => d.id === departmentFilter)?.name : 'All'} | Training: ${trainingFilter !== 'all' ? trainings.find(t => t.id === trainingFilter)?.name : 'All'}`,
      counts,
    })
  }

  const completedCount = filtered.filter(h => h.status === 'completed').length
  const pendingCount = filtered.filter(h => h.status === 'pending' && (!h.due_date || h.due_date >= todayStr)).length
  const overdueRows = filtered.filter(h => isHistoryOverdue(h.status, h.due_date, todayStr))
  const overdueCount = overdueRows.length

  const overdueGroups = Object.values(
    overdueRows.reduce<Record<string, {
      trainingId: string
      trainingName: string
      defaultTrainerName?: string
      employees: RescheduleEmployeeTarget[]
    }>>((acc, row) => {
      if (!row.training_id || !row.employee_id) return acc
      if (!acc[row.training_id]) {
        acc[row.training_id] = {
          trainingId: row.training_id,
          trainingName: row.trainings?.name || 'Training',
          defaultTrainerName: row.training_schedules?.trainer_name,
          employees: [],
        }
      }
      if (!acc[row.training_id].employees.some(e => e.employeeId === row.employee_id)) {
        acc[row.training_id].employees.push({
          employeeId: row.employee_id,
          employeeName: row.employees?.name,
          employeeCode: row.employees?.employee_code,
          sourceScheduleId: row.schedule_id,
          historyId: row.id,
        })
      }
      return acc
    }, {})
  )

  const openRescheduleRow = (h: HistoryWithRelations) => {
    setRescheduleTarget({
      trainingId: h.training_id,
      trainingName: h.trainings?.name || 'Training Program',
      defaultTrainerName: h.training_schedules?.trainer_name,
      excludeScheduleId: h.schedule_id,
      employees: [
        {
          employeeId: h.employee_id,
          employeeName: h.employees?.name,
          employeeCode: h.employees?.employee_code,
          sourceScheduleId: h.schedule_id,
          historyId: h.id,
        },
      ],
    })
  }

  const handlePrint = () => {
    // Generate clean printable HTML document in a dedicated hidden iframe
    const printFrame = document.createElement('iframe')
    printFrame.style.position = 'fixed'
    printFrame.style.right = '0'
    printFrame.style.bottom = '0'
    printFrame.style.width = '0'
    printFrame.style.height = '0'
    printFrame.style.border = '0'
    document.body.appendChild(printFrame)

    const doc = printFrame.contentWindow?.document
    if (!doc) {
      window.print()
      return
    }

    const todayFormatted = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    const activeDeptName = departmentFilter !== 'all' ? departments.find(d => d.id === departmentFilter)?.name || 'All' : 'All'
    const activeTrainName = trainingFilter !== 'all' ? trainings.find(t => t.id === trainingFilter)?.name || 'All' : 'All'

    const rowsHtml = filtered
      .map(
        (h, idx) => {
          const effStatus = getEffectiveStatus(h)
          return `
        <tr style="border-bottom: 1px solid #e2e8f0; ${idx % 2 === 1 ? 'background-color: #f8fafc;' : ''}">
          <td style="padding: 6px 8px; font-weight: 500; font-family: monospace; font-size: 11px;">${h.employees?.employee_code || '—'}</td>
          <td style="padding: 6px 8px; font-weight: 600; color: #0f172a;">${h.employees?.name || '—'}</td>
          <td style="padding: 6px 8px; color: #475569;">${h.employees?.departments?.name || '—'}</td>
          <td style="padding: 6px 8px; color: #1e293b;">${h.trainings?.name || '—'}</td>
          <td style="padding: 6px 8px; white-space: nowrap;">${formatDate(h.training_schedules?.scheduled_date)}</td>
          <td style="padding: 6px 8px; text-align: center;">
            <span style="display: inline-block; padding: 2px 8px; border-radius: 9999px; font-size: 10px; font-weight: 700; text-transform: uppercase; ${
              effStatus === 'completed'
                ? 'background-color: #d1fae5; color: #065f46; border: 1px solid #a7f3d0;'
                : effStatus === 'rescheduled'
                ? 'background-color: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd;'
                : effStatus === 'overdue'
                ? 'background-color: #fee2e2; color: #991b1b; border: 1px solid #fecaca;'
                : 'background-color: #fef3c7; color: #92400e; border: 1px solid #fde68a;'
            }">
              ${effStatus}
            </span>
          </td>
          <td style="padding: 6px 8px; color: #64748b; white-space: nowrap;">${formatDate(h.completed_on)}</td>
          <td style="padding: 6px 8px; color: #64748b; white-space: nowrap;">${formatDate(h.due_date)}</td>
        </tr>
      `
        }
      )
      .join('')

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>FluidControl — Training Compliance Report</title>
          <style>
            @page { size: A4 landscape; margin: 10mm; }
            body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 12px; color: #0f172a; margin: 0; padding: 15px; }
            .header { border-bottom: 2px solid #1e3a8a; padding-bottom: 10px; margin-bottom: 12px; }
            .company { font-size: 18px; font-weight: 800; color: #1e3a8a; letter-spacing: 0.5px; }
            .title { font-size: 13px; font-weight: 600; color: #475569; margin-top: 2px; }
            .meta-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; background: #f1f5f9; padding: 10px; border-radius: 6px; margin-top: 10px; font-size: 11px; }
            .meta-item strong { color: #334155; }
            table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 11px; }
            th { background: #1e3a8a; color: white; text-align: left; padding: 7px 8px; font-size: 11px; text-transform: uppercase; font-weight: 700; letter-spacing: 0.5px; }
            thead { display: table-header-group; }
            tr { page-break-inside: avoid; }
            .footer { margin-top: 24px; padding-top: 12px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; font-size: 10px; color: #64748b; page-break-inside: avoid; }
            .sig-box { width: 180px; border-top: 1px dashed #94a3b8; text-align: center; padding-top: 4px; margin-top: 25px; }
          </style>
        </head>
        <body>
          <div class="header">
            <div style="display: flex; justify-content: space-between; align-items: flex-start;">
              <div>
                <div class="company">FLUIDCONTROL PRIVATE LIMITED</div>
                <div class="title">Employee Training Compliance & Audit Report</div>
              </div>
              <div style="text-align: right; font-size: 11px; color: #64748b;">
                <div><strong>Date:</strong> ${todayFormatted}</div>
                <div><strong>Status:</strong> ${statusFilter.toUpperCase()}</div>
              </div>
            </div>
            <div class="meta-grid">
              <div class="meta-item"><strong>Department:</strong> ${activeDeptName}</div>
              <div class="meta-item"><strong>Training:</strong> ${activeTrainName}</div>
              <div class="meta-item"><strong>Total Records:</strong> ${filtered.length}</div>
              <div class="meta-item">
                <span style="color: #059669; font-weight: bold;">${completedCount} Completed</span> | 
                <span style="color: #d97706; font-weight: bold;">${pendingCount} Pending</span> | 
                <span style="color: #dc2626; font-weight: bold;">${overdueCount} Overdue</span>
              </div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th>Emp Code</th>
                <th>Employee Name</th>
                <th>Department</th>
                <th>Training Program</th>
                <th>Scheduled Date</th>
                <th style="text-align: center;">Status</th>
                <th>Completed On</th>
                <th>Due Date</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml || '<tr><td colspan="8" style="text-align: center; padding: 20px;">No training records found matching filters.</td></tr>'}
            </tbody>
          </table>

          <div class="footer" style="display: flex; justify-content: space-between; align-items: flex-end;">
            <div>
              <p>FluidControl ETMS — Official Compliance Document</p>
              <p>Generated automatically by HR Management System</p>
            </div>
            <div style="display: flex; gap: 40px;">
              <div class="sig-box">HR Administrator Signature</div>
              <div class="sig-box">Authorized Trainer Signature</div>
            </div>
          </div>
        </body>
      </html>
    `

    doc.open()
    doc.write(html)
    doc.close()

    setTimeout(() => {
      printFrame.contentWindow?.focus()
      printFrame.contentWindow?.print()
      setTimeout(() => {
        document.body.removeChild(printFrame)
      }, 1000)
    }, 250)
  }

  return (
    <div className="space-y-6 animate-fade-in">

      <div className="page-header flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Reports & Analytics</h1>
          <p className="page-subtitle">Training compliance, audit records & data exports</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {overdueGroups.length === 1 && (
            <Button
              size="sm"
              onClick={() => setRescheduleTarget(overdueGroups[0])}
              className="bg-blue-600 hover:bg-blue-700 text-white"
            >
              <CalendarPlus className="h-4 w-4 mr-1.5" />
              Re-schedule Overdue ({overdueGroups[0].employees.length})
            </Button>
          )}
          {overdueGroups.length > 1 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white">
                  <CalendarPlus className="h-4 w-4 mr-1.5" />
                  Re-schedule Overdue ({overdueCount})
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="text-xs">Select Training to Re-schedule</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {overdueGroups.map(group => (
                  <DropdownMenuItem
                    key={group.trainingId}
                    onClick={() => setRescheduleTarget(group)}
                    className="flex items-center justify-between gap-2 text-xs cursor-pointer"
                  >
                    <span className="truncate font-medium">{group.trainingName}</span>
                    <Badge variant="outline" className="text-[10px] text-red-600 border-red-200 bg-red-50 flex-shrink-0">
                      {group.employees.length}
                    </Badge>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Button variant="outline" size="sm" disabled={loading || filtered.length === 0} onClick={() => handleExportExcel(filtered, 'FluidControl_Compliance_Report')}>
            <FileSpreadsheet className="h-4 w-4 text-emerald-600 mr-1.5" /> Excel
          </Button>
          <Button variant="outline" size="sm" disabled={loading || filtered.length === 0} onClick={() => handleExportCsv(filtered, 'FluidControl_Compliance_Report')}>
            <Download className="h-4 w-4 text-blue-600 mr-1.5" /> CSV
          </Button>
          <Button variant="outline" size="sm" disabled={loading || filtered.length === 0} onClick={() => handleExportPdf(filtered)}>
            <FileText className="h-4 w-4 text-rose-600 mr-1.5" /> PDF
          </Button>
          <Button variant="outline" size="sm" disabled={loading || filtered.length === 0} onClick={handlePrint}>
            <Printer className="h-4 w-4 text-slate-700 mr-1.5" /> Print
          </Button>
        </div>
      </div>

      {loadError && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 flex-shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button variant="outline" size="sm" onClick={loadAll}>
            Retry
          </Button>
        </div>
      )}

      {/* Summary stats */}
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        <div className="stat-card p-3 sm:p-5 text-center">
          <CheckCircle className="h-6 w-6 sm:h-8 sm:w-8 text-emerald-500 mx-auto mb-1.5 sm:mb-2" />
          <p className="text-xl sm:text-2xl font-bold text-emerald-600">{completedCount}</p>
          <p className="text-[10px] sm:text-xs text-muted-foreground font-medium">Completed</p>
        </div>
        <div className="stat-card p-3 sm:p-5 text-center">
          <TrendingUp className="h-6 w-6 sm:h-8 sm:w-8 text-amber-500 mx-auto mb-1.5 sm:mb-2" />
          <p className="text-xl sm:text-2xl font-bold text-amber-600">{pendingCount}</p>
          <p className="text-[10px] sm:text-xs text-muted-foreground font-medium">Pending</p>
        </div>
        <div className="stat-card p-3 sm:p-5 text-center">
          <AlertTriangle className="h-6 w-6 sm:h-8 sm:w-8 text-red-500 mx-auto mb-1.5 sm:mb-2" />
          <p className="text-xl sm:text-2xl font-bold text-red-600">{overdueCount}</p>
          <p className="text-[10px] sm:text-xs text-muted-foreground font-medium">Overdue</p>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-3.5 sm:p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 mb-3 sm:mb-4">
            <div>
              <Label className="text-xs mb-1 block">Status</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="overdue">Overdue</SelectItem>
                  <SelectItem value="rescheduled">Rescheduled</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs mb-1 block">Training</Label>
              <Select value={trainingFilter} onValueChange={setTrainingFilter}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Trainings</SelectItem>
                  {trainings.map(t => <SelectItem key={t.id} value={t.id}>{t.name}{!t.is_active ? ' [Inactive]' : ''}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs mb-1 block">Department</Label>
              <Select value={departmentFilter} onValueChange={setDepartmentFilter}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Departments</SelectItem>
                  {departments.map(d => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs mb-1 block">Employee</Label>
              <Select value={employeeFilter} onValueChange={setEmployeeFilter}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Employees</SelectItem>
                  {employees.map(e => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.name} ({e.employee_code}){!e.is_active ? ' [Inactive]' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 items-stretch sm:items-center">
            <div className="relative flex-1 w-full sm:max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search by employee name, code (FC...), training, or dept…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-8 h-8 text-xs sm:text-sm"
              />
            </div>
            <div className="flex flex-wrap sm:flex-nowrap gap-2 items-center w-full sm:w-auto">
              <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="h-8 text-xs flex-1 sm:w-36" />
              <span className="text-muted-foreground text-xs">to</span>
              <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="h-8 text-xs flex-1 sm:w-36" />
            </div>
            <Button variant="outline" size="sm" className="h-8 w-full sm:w-auto" onClick={() => {
              setStatusFilter('all'); setTrainingFilter('all'); setDepartmentFilter('all')
              setEmployeeFilter('all'); setDateFrom(''); setDateTo(''); setSearch('')
            }}>Clear</Button>
          </div>
        </CardContent>
      </Card>

      {/* Report table */}
      <Card>
        <CardContent className="p-3.5 sm:p-6">
          {loading ? (
            <div className="flex justify-center py-16"><div className="h-8 w-8 rounded-full border-4 border-primary/30 border-t-primary animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center py-16 text-center">
              <Filter className="h-12 w-12 text-muted-foreground/50 mb-3" />
              <p className="font-medium text-muted-foreground">No records match the current filters</p>
            </div>
          ) : (
            <div className="overflow-x-auto w-full -mx-3.5 sm:mx-0 px-3.5 sm:px-0">
              <table className="data-table min-w-[780px]">
                <thead>
                  <tr><th>Employee</th><th>Department</th><th>Training</th><th>Date</th><th>Status</th><th>Completed On</th><th>Due Date</th><th className="text-right">Action</th></tr>
                </thead>
                <tbody>
                  {filtered.map(h => {
                    const rowIsOverdue = h.status === 'overdue' || (h.status === 'pending' && Boolean(h.due_date) && (h.due_date as string) < todayStr)
                    const canReschedule = rowIsOverdue || h.status === 'pending'
                    const displayStatus = rowIsOverdue ? 'overdue' : h.status
                    return (
                    <tr key={h.id}>
                      <td>
                        <button onClick={() => openEmpDrilldown(h.employees as unknown as Employee)} className="text-primary hover:underline font-medium flex items-center gap-1.5 whitespace-nowrap text-left">
                          {h.employees?.employee_code && (
                            <Badge variant="outline" className="font-mono text-[10px] px-1.5 py-0">
                              {h.employees.employee_code}
                            </Badge>
                          )}
                          <span>{h.employees?.name}</span>
                        </button>
                      </td>
                      <td className="text-muted-foreground text-xs whitespace-nowrap">{h.employees?.departments?.name}</td>
                      <td className="whitespace-nowrap">{h.trainings?.name}</td>
                      <td className="text-sm whitespace-nowrap">{formatDate(h.training_schedules?.scheduled_date)}</td>
                      <td><span className={`status-badge ${getStatusColor(displayStatus)}`}>{displayStatus}</span></td>
                      <td className="text-sm text-muted-foreground whitespace-nowrap">{formatDate(h.completed_on)}</td>
                      <td className="text-sm text-muted-foreground whitespace-nowrap">{formatDate(h.due_date)}</td>
                      <td className="text-right whitespace-nowrap">
                        {canReschedule ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openRescheduleRow(h)}
                            className="h-7 px-2.5 text-xs text-blue-700 border-blue-200 hover:bg-blue-50"
                          >
                            <CalendarPlus className="h-3 w-3 mr-1" /> Re-schedule
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  )})}
                </tbody>
              </table>
            </div>
          )}
          {filtered.length > 0 && (
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mt-4 pt-4 border-t">
              <p className="text-xs sm:text-sm text-muted-foreground">Showing {filtered.length} matching records</p>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <Button size="sm" variant="outline" className="flex-1 sm:flex-initial" onClick={() => handleExportExcel(filtered, 'FluidControl_Filtered_Compliance')}>
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 mr-1" /> Excel
                </Button>
                <Button size="sm" variant="outline" className="flex-1 sm:flex-initial" onClick={() => handleExportCsv(filtered, 'FluidControl_Filtered_Compliance')}>
                  <Download className="h-3.5 w-3.5 text-blue-600 mr-1" /> CSV
                </Button>
                <Button size="sm" variant="outline" className="flex-1 sm:flex-initial" onClick={() => handleExportPdf(filtered)}>
                  <FileText className="h-3.5 w-3.5 text-rose-600 mr-1" /> PDF
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Employee drill-down dialog */}
      <Dialog open={empDialog} onOpenChange={setEmpDialog}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <User className="h-5 w-5 text-primary" /> Training Record — {selectedEmployee?.name}
            </DialogTitle>
          </DialogHeader>
          {selectedEmployee && (
            <div className="mb-4 p-3.5 bg-muted/50 rounded-lg border border-border/50">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm">
                <div><span className="text-muted-foreground font-medium">Employee Code:</span> <span className="font-semibold">{selectedEmployee.employee_code}</span></div>
                <div><span className="text-muted-foreground font-medium">Email:</span> {selectedEmployee.email}</div>
                <div><span className="text-muted-foreground font-medium">Designation:</span> {selectedEmployee.designation}</div>
                <div><span className="text-muted-foreground font-medium">Department:</span> {selectedEmployee.departments?.name}</div>
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2 mb-3">
            <Button size="sm" variant="outline" onClick={() => handleExportExcel(empHistory, `FluidControl_Record_${selectedEmployee?.employee_code}`)}>
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 mr-1" /> Excel
            </Button>
            <Button size="sm" variant="outline" onClick={() => handleExportCsv(empHistory, `FluidControl_Record_${selectedEmployee?.employee_code}`)}>
              <Download className="h-3.5 w-3.5 text-blue-600 mr-1" /> CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => {
              if (selectedEmployee) {
                exportEmployeeHistoryPdf({
                  employee: {
                    name: selectedEmployee.name,
                    code: selectedEmployee.employee_code,
                    email: selectedEmployee.email,
                    department: selectedEmployee.departments?.name || '',
                    designation: selectedEmployee.designation,
                  },
                  history: empHistory.map(h => ({
                    trainingName: h.trainings?.name || '',
                    date: h.training_schedules?.scheduled_date || '',
                    status: getEffectiveStatus(h),
                    completedOn: h.completed_on ?? undefined,
                  })),
                })
              }
            }}>
              <FileText className="h-3.5 w-3.5 text-rose-600 mr-1" /> PDF Record
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead><tr><th>Training</th><th>Date</th><th>Status</th><th>Completed On</th><th className="text-right">Action</th></tr></thead>
              <tbody>
                {empHistory.map(h => {
                  const rowOverdue = h.status === 'overdue' || (h.status === 'pending' && Boolean(h.due_date) && (h.due_date as string) < todayStr)
                  const canResched = rowOverdue || h.status === 'pending'
                  return (
                  <tr key={h.id}>
                    <td className="font-medium">{h.trainings?.name}</td>
                    <td>{formatDate(h.training_schedules?.scheduled_date)}</td>
                  <td><span className={`status-badge ${getStatusColor(rowOverdue ? 'overdue' : h.status)}`}>{rowOverdue ? 'overdue' : h.status}</span></td>
                  <td className="text-muted-foreground">{formatDate(h.completed_on)}</td>
                  <td className="text-right">
                    {canResched ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openRescheduleRow(h)}
                        className="h-7 px-2 text-xs text-blue-700 border-blue-200 hover:bg-blue-50"
                      >
                        <CalendarPlus className="h-3 w-3 mr-1" /> Re-schedule
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                </tr>
                )})}
              {empHistory.length === 0 && (
                <tr><td colSpan={5} className="text-center text-muted-foreground py-8">No training history found</td></tr>
              )}
            </tbody>
          </table>
          </div>
        </DialogContent>
      </Dialog>

      {rescheduleTarget && (
        <RescheduleAbsentModal
          open={Boolean(rescheduleTarget)}
          onOpenChange={open => { if (!open) setRescheduleTarget(null) }}
          trainingId={rescheduleTarget.trainingId}
          trainingName={rescheduleTarget.trainingName}
          defaultTrainerName={rescheduleTarget.defaultTrainerName}
          excludeScheduleId={rescheduleTarget.excludeScheduleId}
          employees={rescheduleTarget.employees}
          onSuccess={() => {
            loadAll()
            if (empDialog && selectedEmployee) {
              openEmpDrilldown(selectedEmployee)
            }
          }}
        />
      )}
    </div>
  )
}
