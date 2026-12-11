import React, { useEffect, useState } from 'react'
import { CalendarPlus, Users, CalendarClock, CheckCircle2, AlertCircle } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { rescheduleAbsentEmployees, type RescheduleEmployeeTarget } from '@/lib/reschedule'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { formatDate } from '@/lib/utils'
import { toast } from 'sonner'

interface ExistingScheduleOption {
  id: string
  scheduled_date: string
  trainer_name: string
  status: string
  group_type: string
}

export interface RescheduleAbsentModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  trainingId: string
  trainingName: string
  defaultTrainerName?: string
  excludeScheduleId?: string
  employees: RescheduleEmployeeTarget[]
  onSuccess?: () => void
}

function getDefaultMakeupDate(): string {
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  return tomorrow.toISOString().split('T')[0]
}

export function RescheduleAbsentModal({
  open,
  onOpenChange,
  trainingId,
  trainingName,
  defaultTrainerName = '',
  excludeScheduleId,
  employees,
  onSuccess,
}: RescheduleAbsentModalProps) {
  const [mode, setMode] = useState<'new_schedule' | 'existing_schedule'>('new_schedule')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [scheduledDate, setScheduledDate] = useState(getDefaultMakeupDate)
  const [trainerName, setTrainerName] = useState(defaultTrainerName)
  const [notes, setNotes] = useState('')
  const [existingSchedules, setExistingSchedules] = useState<ExistingScheduleOption[]>([])
  const [existingScheduleId, setExistingScheduleId] = useState('')
  const [loadingSchedules, setLoadingSchedules] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setSelectedIds(employees.map(e => e.employeeId))
    setScheduledDate(getDefaultMakeupDate())
    setTrainerName(defaultTrainerName || '')
    setNotes('Make-up session for absent / overdue employees')
    setMode('new_schedule')
    setExistingScheduleId('')

    if (trainingId) {
      loadExistingSchedules(trainingId)
    }
  }, [open, trainingId, defaultTrainerName, employees])

  const loadExistingSchedules = async (tId: string) => {
    setLoadingSchedules(true)
    try {
      const todayStr = new Date().toISOString().split('T')[0]
      const { data } = await supabase
        .from('training_schedules')
        .select('id, scheduled_date, trainer_name, status, group_type')
        .eq('training_id', tId)
        .in('status', ['planned', 'ongoing'])
        .gte('scheduled_date', todayStr)
        .order('scheduled_date', { ascending: true })

      const options = (data || []).filter(s => s.id !== excludeScheduleId)
      setExistingSchedules(options)
      if (options.length > 0) {
        setExistingScheduleId(options[0].id)
      }
    } catch (err) {
      console.error('Failed to load existing schedules:', err)
    } finally {
      setLoadingSchedules(false)
    }
  }

  const toggleEmployee = (empId: string) => {
    setSelectedIds(prev =>
      prev.includes(empId) ? prev.filter(id => id !== empId) : [...prev, empId]
    )
  }

  const toggleAll = () => {
    if (selectedIds.length === employees.length) {
      setSelectedIds([])
    } else {
      setSelectedIds(employees.map(e => e.employeeId))
    }
  }

  const handleSubmit = async () => {
    const selectedEmployees = employees.filter(e => selectedIds.includes(e.employeeId))
    if (selectedEmployees.length === 0) {
      toast.error('Please select at least one employee to re-schedule.')
      return
    }

    if (mode === 'new_schedule') {
      if (!scheduledDate) {
        toast.error('Please pick a make-up session date.')
        return
      }
      if (!trainerName.trim()) {
        toast.error('Trainer name is required.')
        return
      }
    } else if (!existingScheduleId) {
      toast.error('Please choose an existing planned or ongoing session.')
      return
    }

    setSaving(true)
    try {
      const result = await rescheduleAbsentEmployees({
        trainingId,
        trainingName,
        employees: selectedEmployees,
        mode,
        newSchedule:
          mode === 'new_schedule'
            ? { scheduledDate, trainerName, notes }
            : undefined,
        existingScheduleId: mode === 'existing_schedule' ? existingScheduleId : undefined,
      })

      toast.success(
        `Re-assigned ${result.enrolledCount} employee${result.enrolledCount === 1 ? '' : 's'} to ${formatDate(result.targetDate)}. Cleared ${result.clearedOverdueCount} overdue/pending record${result.clearedOverdueCount === 1 ? '' : 's'}.`
      )
      onOpenChange(false)
      onSuccess?.()
    } catch (err: unknown) {
      console.error('Reschedule failed:', err)
      const message = err instanceof Error ? err.message : 'Failed to re-schedule employees'
      toast.error(message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
            <CalendarPlus className="h-5 w-5 text-primary flex-shrink-0" />
            <span>Re-schedule / Re-assign Training</span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Course Info Banner */}
          <div className="p-3 rounded-xl bg-muted/50 border border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                Training Program
              </p>
              <p className="text-sm font-semibold text-foreground truncate">{trainingName}</p>
            </div>
            <Badge variant="outline" className="self-start sm:self-center text-xs bg-background">
              {selectedIds.length} / {employees.length} selected
            </Badge>
          </div>

          {/* Employee Selection List */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-muted-foreground" />
                Absent / Overdue Employees
              </Label>
              {employees.length > 1 && (
                <button
                  type="button"
                  onClick={toggleAll}
                  className="text-xs text-primary hover:underline font-medium"
                >
                  {selectedIds.length === employees.length ? 'Deselect All' : 'Select All'}
                </button>
              )}
            </div>
            <div className="max-h-36 overflow-y-auto rounded-lg border divide-y bg-background">
              {employees.map(emp => {
                const checked = selectedIds.includes(emp.employeeId)
                return (
                  <label
                    key={emp.employeeId}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs sm:text-sm cursor-pointer hover:bg-muted/40"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggleEmployee(emp.employeeId)}
                      />
                      <span className="font-medium truncate">{emp.employeeName || 'Employee'}</span>
                    </div>
                    {emp.employeeCode && (
                      <Badge variant="outline" className="font-mono text-[10px] px-1.5 py-0 flex-shrink-0">
                        {emp.employeeCode}
                      </Badge>
                    )}
                  </label>
                )
              })}
            </div>
          </div>

          {/* Mode Tabs */}
          <Tabs value={mode} onValueChange={v => setMode(v as 'new_schedule' | 'existing_schedule')}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="new_schedule" className="text-xs sm:text-sm">
                <CalendarPlus className="h-3.5 w-3.5 mr-1.5" />
                New Make-Up Session
              </TabsTrigger>
              <TabsTrigger value="existing_schedule" className="text-xs sm:text-sm">
                <CalendarClock className="h-3.5 w-3.5 mr-1.5" />
                Existing Session ({existingSchedules.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="new_schedule" className="space-y-3 pt-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Make-Up Session Date *</Label>
                  <Input
                    type="date"
                    value={scheduledDate}
                    onChange={e => setScheduledDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Trainer Name *</Label>
                  <Input
                    placeholder="e.g. Rajesh Kumar"
                    value={trainerName}
                    onChange={e => setTrainerName(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Notes (Optional)</Label>
                <Textarea
                  rows={2}
                  placeholder="Reason or instructions for make-up training…"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                />
              </div>
            </TabsContent>

            <TabsContent value="existing_schedule" className="space-y-3 pt-3">
              {loadingSchedules ? (
                <div className="flex justify-center py-6">
                  <div className="h-6 w-6 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
                </div>
              ) : existingSchedules.length === 0 ? (
                <div className="p-4 rounded-xl border border-dashed text-center space-y-1.5 bg-muted/20">
                  <AlertCircle className="h-6 w-6 text-amber-500 mx-auto" />
                  <p className="text-xs sm:text-sm font-medium text-foreground">
                    No upcoming planned or ongoing sessions found for "{trainingName}".
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Switch to <strong>New Make-Up Session</strong> to create a dedicated session.
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label className="text-xs">Select Upcoming Session for {trainingName} *</Label>
                  <Select value={existingScheduleId} onValueChange={setExistingScheduleId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Choose an upcoming session…" />
                    </SelectTrigger>
                    <SelectContent>
                      {existingSchedules.map(s => (
                        <SelectItem key={s.id} value={s.id}>
                          {formatDate(s.scheduled_date)} — Trainer: {s.trainer_name} ({s.status})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </TabsContent>
          </Tabs>

          {/* Explanation Banner */}
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 flex-shrink-0 mt-0.5" />
            <p>
              Selected employees will be enrolled in the target session with attendance initialized as{' '}
              <strong>Not Marked</strong>, and their prior <strong>Overdue / Pending</strong> records for{' '}
              <strong>{trainingName}</strong> will be cleared automatically.
            </p>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0 pt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={
              saving ||
              selectedIds.length === 0 ||
              (mode === 'existing_schedule' && existingSchedules.length === 0)
            }
          >
            {saving ? 'Re-scheduling…' : `Confirm Re-schedule (${selectedIds.length})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
