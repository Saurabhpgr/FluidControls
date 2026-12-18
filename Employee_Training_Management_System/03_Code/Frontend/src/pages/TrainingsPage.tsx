import { useState, useEffect, useMemo, type FormEvent } from 'react'
import { Plus, Pencil, Power, Trash2, RotateCcw, Search, BookOpen, Download, AlertTriangle, Clock } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { logAudit } from '@/lib/audit'
import { exportToExcel } from '@/lib/excel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { extractErrorMessage, formatDate, getFrequencyLabel } from '@/lib/utils'
import { toast } from 'sonner'
import type { Training, TrainingFrequency } from '@/types'

const DELETE_GRACE_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000
const SCHEDULED_DELETIONS_STORAGE_KEY = 'fc_training_scheduled_deletions'

const FREQUENCIES: { value: TrainingFrequency; label: string }[] = [
  { value: 'one_time', label: 'One Time' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'half_yearly', label: 'Half Yearly' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'as_required', label: 'As Required' },
]

interface FormData {
  name: string
  description: string
  frequency: TrainingFrequency
  is_active: boolean
}

interface TrainingUsage {
  schedules: number
  history: number
  materials: number
}

type StatusFilter = 'all' | 'active' | 'inactive' | 'pending_delete'

const defaultForm: FormData = { name: '', description: '', frequency: 'yearly', is_active: true }
const emptyUsage: TrainingUsage = { schedules: 0, history: 0, materials: 0 }

function readLocalScheduledDeletions(): Record<string, string> {
  try {
    const raw = localStorage.getItem(SCHEDULED_DELETIONS_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
  } catch {
    return {}
  }
}

function writeLocalScheduledDeletions(map: Record<string, string>) {
  try {
    if (Object.keys(map).length === 0) {
      localStorage.removeItem(SCHEDULED_DELETIONS_STORAGE_KEY)
    } else {
      localStorage.setItem(SCHEDULED_DELETIONS_STORAGE_KEY, JSON.stringify(map))
    }
  } catch {
    // Ignore storage quota errors
  }
}

function isMissingScheduledDeleteColumn(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : ''
  const message = 'message' in err ? String((err as { message?: unknown }).message || '').toLowerCase() : ''
  return code === '42703' || code === 'PGRST204' || message.includes('scheduled_delete_at')
}

function getDaysRemaining(deleteAtIso: string): number {
  const diff = new Date(deleteAtIso).getTime() - Date.now()
  return Math.max(0, Math.ceil(diff / DAY_MS))
}

export default function TrainingsPage() {
  const [trainings, setTrainings] = useState<Training[]>([])
  const [usageMap, setUsageMap] = useState<Record<string, TrainingUsage>>({})
  const [scheduledDeletions, setScheduledDeletions] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [frequencyFilter, setFrequencyFilter] = useState<'all' | TrainingFrequency>('all')

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Training | null>(null)
  const [form, setForm] = useState<FormData>(defaultForm)
  const [saving, setSaving] = useState(false)

  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Training | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    loadTrainings()
  }, [])

  const getScheduledDeleteAt = (t: Training, mapOverride?: Record<string, string>): string | null => {
    if (t.scheduled_delete_at) return t.scheduled_delete_at
    const source = mapOverride ?? scheduledDeletions
    return source[t.id] || null
  }

  const loadTrainings = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [trainingsRes, schedulesRes, historyRes, materialsRes] = await Promise.all([
        supabase.from('trainings').select('*').order('name', { ascending: true }).order('created_at', { ascending: false }),
        supabase.from('training_schedules').select('training_id'),
        supabase.from('employee_training_history').select('training_id'),
        supabase.from('training_materials').select('training_id'),
      ])

      const firstErr = trainingsRes.error || schedulesRes.error || historyRes.error || materialsRes.error
      if (firstErr) throw firstErr

      const rawTrainings = trainingsRes.data || []
      const trainingById = new Map(rawTrainings.map(t => [t.id, t]))
      const localMap = readLocalScheduledDeletions()
      const mergedMap: Record<string, string> = {}

      for (const [id, iso] of Object.entries(localMap)) {
        const match = trainingById.get(id)
        if (match && !match.is_active) mergedMap[id] = iso
      }
      for (const t of rawTrainings) {
        if (t.scheduled_delete_at) mergedMap[t.id] = t.scheduled_delete_at
      }

      // Automatically permanently delete any trainings whose 7-day grace period has expired
      const now = Date.now()
      const expired = rawTrainings.filter(t => {
        const deleteAt = t.scheduled_delete_at || mergedMap[t.id]
        return deleteAt ? new Date(deleteAt).getTime() <= now : false
      })

      let activeList = rawTrainings
      if (expired.length > 0) {
        const deletedIds = new Set<string>()
        for (const t of expired) {
          const { error: delErr } = await supabase
            .from('trainings')
            .delete()
            .eq('id', t.id)
            .select('id')
            .single()

          if (!delErr) {
            deletedIds.add(t.id)
            delete mergedMap[t.id]
            await logAudit({
              action: 'training_deleted_after_grace_period',
              entity_type: 'training',
              entity_id: t.id,
              details: { name: t.name },
            })
          } else {
            const code = typeof delErr === 'object' && delErr !== null && 'code' in delErr ? String((delErr as { code?: unknown }).code) : ''
            if (code === '23503') {
              delete mergedMap[t.id]
              if (t.scheduled_delete_at) {
                await supabase.from('trainings').update({ scheduled_delete_at: null }).eq('id', t.id)
              }
              toast.warning(`"${t.name}" could not be auto-deleted after 7 days because schedules or records were linked to it.`)
            }
          }
        }

        if (deletedIds.size > 0) {
          activeList = rawTrainings.filter(t => !deletedIds.has(t.id))
          toast.success(
            `${deletedIds.size} training program${deletedIds.size === 1 ? '' : 's'} permanently deleted after the 7-day grace period.`
          )
        }
      }

      writeLocalScheduledDeletions(mergedMap)
      setScheduledDeletions(mergedMap)

      const nextUsage: Record<string, TrainingUsage> = {}
      const ensureEntry = (id: string) => {
        if (!nextUsage[id]) nextUsage[id] = { ...emptyUsage }
        return nextUsage[id]
      }

      for (const row of schedulesRes.data || []) {
        ensureEntry(row.training_id).schedules += 1
      }
      for (const row of historyRes.data || []) {
        ensureEntry(row.training_id).history += 1
      }
      for (const row of materialsRes.data || []) {
        ensureEntry(row.training_id).materials += 1
      }

      setTrainings(activeList)
      setUsageMap(nextUsage)
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to load trainings from database')
      setLoadError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  const duplicateNames = useMemo(() => {
    const counts = new Map<string, number>()
    for (const t of trainings) {
      const key = t.name.trim().toLowerCase()
      counts.set(key, (counts.get(key) || 0) + 1)
    }
    const dups = new Set<string>()
    for (const [key, count] of counts.entries()) {
      if (count > 1) dups.add(key)
    }
    return dups
  }, [trainings])

  const openCreate = () => {
    setEditing(null)
    setForm(defaultForm)
    setDialogOpen(true)
  }

  const openEdit = (t: Training) => {
    setEditing(t)
    setForm({
      name: t.name,
      description: t.description || '',
      frequency: t.frequency as TrainingFrequency,
      is_active: t.is_active,
    })
    setDialogOpen(true)
  }

  const handleSave = async (e?: FormEvent) => {
    e?.preventDefault()
    const trimmedName = form.name.trim()
    const trimmedDescription = form.description.trim()

    if (!trimmedName) {
      toast.error('Training name is required')
      return
    }

    const duplicate = trainings.find(
      t => t.id !== editing?.id && t.name.trim().toLowerCase() === trimmedName.toLowerCase()
    )
    if (duplicate) {
      toast.error(`A training program named "${duplicate.name}" already exists`)
      return
    }

    const payload = {
      name: trimmedName,
      description: trimmedDescription || null,
      frequency: form.frequency,
      is_active: form.is_active,
    }

    setSaving(true)
    try {
      if (editing) {
        const { data, error } = await supabase
          .from('trainings')
          .update(payload)
          .eq('id', editing.id)
          .select()
          .single()
        if (error) throw error
        await logAudit({
          action: 'training_updated',
          entity_type: 'training',
          entity_id: data.id,
          details: { name: data.name, frequency: data.frequency, is_active: data.is_active },
        })
        toast.success('Training updated successfully')
      } else {
        const { data, error } = await supabase
          .from('trainings')
          .insert(payload)
          .select()
          .single()
        if (error) throw error
        await logAudit({
          action: 'training_created',
          entity_type: 'training',
          entity_id: data.id,
          details: { name: data.name, frequency: data.frequency },
        })
        toast.success('Training created successfully')
      }
      setDialogOpen(false)
      await loadTrainings()
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to save training'))
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (t: Training) => {
    if (togglingId) return
    setTogglingId(t.id)
    try {
      const nextStatus = !t.is_active
      const { error } = await supabase
        .from('trainings')
        .update({ is_active: nextStatus })
        .eq('id', t.id)
        .select('id')
        .single()
      if (error) throw error
      await logAudit({
        action: nextStatus ? 'training_activated' : 'training_deactivated',
        entity_type: 'training',
        entity_id: t.id,
        details: { name: t.name },
      })
      toast.success(`"${t.name}" ${nextStatus ? 'activated' : 'deactivated'}`)
      await loadTrainings()
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update training status'))
    } finally {
      setTogglingId(null)
    }
  }

  const handleScheduleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      const deleteAtIso = new Date(Date.now() + DELETE_GRACE_DAYS * DAY_MS).toISOString()

      const { error: dbErr } = await supabase
        .from('trainings')
        .update({ is_active: false, scheduled_delete_at: deleteAtIso })
        .eq('id', deleteTarget.id)
        .select('id')
        .single()

      if (dbErr) {
        if (isMissingScheduledDeleteColumn(dbErr)) {
          const { error: fallbackErr } = await supabase
            .from('trainings')
            .update({ is_active: false })
            .eq('id', deleteTarget.id)
            .select('id')
            .single()
          if (fallbackErr) throw fallbackErr
        } else {
          throw dbErr
        }
      }

      const nextMap = { ...scheduledDeletions, [deleteTarget.id]: deleteAtIso }
      writeLocalScheduledDeletions(nextMap)
      setScheduledDeletions(nextMap)

      await logAudit({
        action: 'training_deletion_scheduled',
        entity_type: 'training',
        entity_id: deleteTarget.id,
        details: { name: deleteTarget.name, delete_after: deleteAtIso, grace_days: DELETE_GRACE_DAYS },
      })
      toast.success(
        `"${deleteTarget.name}" deactivated and scheduled for permanent deletion on ${formatDate(deleteAtIso)} (in ${DELETE_GRACE_DAYS} days).`
      )
      setDeleteTarget(null)
      await loadTrainings()
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to schedule training deletion'))
    } finally {
      setDeleting(false)
    }
  }

  const handleCancelScheduledDeletion = async (t: Training, closeEditDialog = false) => {
    if (togglingId) return
    setTogglingId(t.id)
    try {
      const { error: dbErr } = await supabase
        .from('trainings')
        .update({ is_active: true, scheduled_delete_at: null })
        .eq('id', t.id)
        .select('id')
        .single()

      if (dbErr) {
        if (isMissingScheduledDeleteColumn(dbErr)) {
          const { error: fallbackErr } = await supabase
            .from('trainings')
            .update({ is_active: true })
            .eq('id', t.id)
            .select('id')
            .single()
          if (fallbackErr) throw fallbackErr
        } else {
          throw dbErr
        }
      }

      const nextMap = { ...scheduledDeletions }
      delete nextMap[t.id]
      writeLocalScheduledDeletions(nextMap)
      setScheduledDeletions(nextMap)

      await logAudit({
        action: 'training_deletion_cancelled',
        entity_type: 'training',
        entity_id: t.id,
        details: { name: t.name },
      })
      toast.success(`Scheduled deletion cancelled and "${t.name}" restored to Active`)
      if (closeEditDialog) setDialogOpen(false)
      await loadTrainings()
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to cancel scheduled deletion'))
    } finally {
      setTogglingId(null)
    }
  }

  const handleDeactivateFromDelete = async () => {
    if (!deleteTarget) return
    const target = deleteTarget
    setDeleteTarget(null)
    if (target.is_active) {
      await toggleActive(target)
    }
  }

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return trainings.filter(t => {
      const deleteAt = t.scheduled_delete_at || scheduledDeletions[t.id] || null
      if (statusFilter === 'active' && (!t.is_active || deleteAt)) return false
      if (statusFilter === 'inactive' && (t.is_active || deleteAt)) return false
      if (statusFilter === 'pending_delete' && !deleteAt) return false
      if (frequencyFilter !== 'all' && t.frequency !== frequencyFilter) return false
      if (!query) return true
      return (
        t.name.toLowerCase().includes(query) ||
        (t.description || '').toLowerCase().includes(query)
      )
    })
  }, [trainings, scheduledDeletions, search, statusFilter, frequencyFilter])

  const hasActiveFilters = Boolean(search.trim()) || statusFilter !== 'all' || frequencyFilter !== 'all'

  const clearFilters = () => {
    setSearch('')
    setStatusFilter('all')
    setFrequencyFilter('all')
  }

  const handleExport = () => {
    const rows = filtered.map(t => {
      const usage = usageMap[t.id] || emptyUsage
      const deleteAt = getScheduledDeleteAt(t)
      return {
        name: t.name,
        description: t.description || '',
        frequency: t.frequency,
        status: deleteAt ? `Scheduled Delete (${formatDate(deleteAt)})` : t.is_active ? 'Active' : 'Inactive',
        schedules: usage.schedules,
        records: usage.history,
        materials: usage.materials,
        created_at: t.created_at,
      }
    })
    exportToExcel(
      rows,
      [
        { key: 'name', label: 'Training Name' },
        { key: 'description', label: 'Description' },
        { key: 'frequency', label: 'Frequency', formatter: v => getFrequencyLabel(v as string) },
        { key: 'status', label: 'Status' },
        { key: 'schedules', label: 'Schedules' },
        { key: 'records', label: 'Employee Records' },
        { key: 'materials', label: 'Materials' },
        { key: 'created_at', label: 'Created At', formatter: v => formatDate(v as string) },
      ],
      'trainings_export'
    )
  }

  const activeCount = trainings.filter(t => t.is_active && !getScheduledDeleteAt(t)).length
  const pendingDeleteCount = trainings.filter(t => Boolean(getScheduledDeleteAt(t))).length
  const deleteUsage = deleteTarget ? usageMap[deleteTarget.id] || emptyUsage : emptyUsage
  const isDeleteBlocked = deleteUsage.schedules > 0 || deleteUsage.history > 0
  const editingScheduledDeleteAt = editing ? getScheduledDeleteAt(editing) : null
  const previewDeleteDate = formatDate(new Date(Date.now() + DELETE_GRACE_DAYS * DAY_MS))

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">Training Master</h1>
          <p className="page-subtitle">
            {activeCount} active of {trainings.length} training program{trainings.length === 1 ? '' : 's'}
            {pendingDeleteCount > 0 && ` · ${pendingDeleteCount} scheduled for deletion`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 sm:gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
            disabled={loading || filtered.length === 0}
            className="flex-1 sm:flex-none"
          >
            <Download className="h-4 w-4" /> Export
          </Button>
          <Button size="sm" onClick={openCreate} className="flex-1 sm:flex-none">
            <Plus className="h-4 w-4" /> Add New Training
          </Button>
        </div>
      </div>

      {loadError && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 flex-shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button variant="outline" size="sm" onClick={loadTrainings}>
            Retry
          </Button>
        </div>
      )}

      <Card>
        <CardContent className="p-3.5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-4 sm:mb-6">
            <div className="relative flex-1 w-full sm:max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search trainings…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={statusFilter} onValueChange={v => setStatusFilter(v as StatusFilter)}>
                <SelectTrigger className="w-[165px]">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                  <SelectItem value="pending_delete">Pending Deletion</SelectItem>
                </SelectContent>
              </Select>
              <Select value={frequencyFilter} onValueChange={v => setFrequencyFilter(v as 'all' | TrainingFrequency)}>
                <SelectTrigger className="w-[160px]">
                  <SelectValue placeholder="All Frequencies" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Frequencies</SelectItem>
                  {FREQUENCIES.map(f => (
                    <SelectItem key={f.value} value={f.value}>
                      {f.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {hasActiveFilters && (
                <Button variant="ghost" size="sm" onClick={clearFilters}>
                  Clear
                </Button>
              )}
            </div>
          </div>

          {loading ? (
            <div className="flex justify-center py-16">
              <div className="h-8 w-8 rounded-full border-4 border-primary/30 border-t-primary animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <BookOpen className="h-12 w-12 text-muted-foreground/50 mb-3" />
              <p className="font-medium text-muted-foreground">
                {trainings.length === 0 ? 'No training programs yet' : 'No matching trainings'}
              </p>
              <p className="text-sm text-muted-foreground/70 mt-1">
                {trainings.length === 0
                  ? 'Use "Add New Training" above to create your first training program'
                  : 'Try adjusting your search or filter criteria'}
              </p>
              {hasActiveFilters && (
                <Button className="mt-4" variant="outline" size="sm" onClick={clearFilters}>
                  Clear Filters
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto w-full -mx-3.5 sm:mx-0 px-3.5 sm:px-0">
              <table className="data-table min-w-[600px]">
                <thead>
                  <tr>
                    <th>Training Name</th>
                    <th>Description</th>
                    <th>Frequency</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(t => {
                    const isDup = duplicateNames.has(t.name.trim().toLowerCase())
                    const deleteAt = getScheduledDeleteAt(t)
                    const daysLeft = deleteAt ? getDaysRemaining(deleteAt) : null
                    return (
                      <tr key={t.id}>
                        <td>
                          <div className="flex items-center gap-3">
                            <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                              <BookOpen className="h-4 w-4 text-primary" />
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-medium whitespace-nowrap">{t.name}</span>
                              {isDup && (
                                <Badge variant="warning" className="text-[10px]">
                                  Duplicate
                                </Badge>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="text-muted-foreground max-w-xs truncate" title={t.description || undefined}>
                          {t.description || '—'}
                        </td>
                        <td>
                          <Badge variant="info">{getFrequencyLabel(t.frequency)}</Badge>
                        </td>
                        <td>
                          {deleteAt ? (
                            <div className="space-y-0.5">
                              <Badge variant="destructive" className="gap-1">
                                <Clock className="h-3 w-3" />
                                Deletes in {daysLeft}d
                              </Badge>
                              <div className="text-[11px] text-muted-foreground whitespace-nowrap">
                                On {formatDate(deleteAt)}
                              </div>
                            </div>
                          ) : (
                            <Badge variant={t.is_active ? 'success' : 'secondary'}>
                              {t.is_active ? 'Active' : 'Inactive'}
                            </Badge>
                          )}
                        </td>
                        <td>
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => openEdit(t)}
                              title="Edit training"
                              aria-label={`Edit ${t.name}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            {deleteAt ? (
                              <Button
                                variant="ghost"
                                size="icon"
                                disabled={togglingId === t.id}
                                onClick={() => handleCancelScheduledDeletion(t)}
                                title="Cancel scheduled deletion & restore"
                                aria-label={`Cancel scheduled deletion for ${t.name}`}
                              >
                                <RotateCcw className="h-4 w-4 text-emerald-600" />
                              </Button>
                            ) : (
                              <Button
                                variant="ghost"
                                size="icon"
                                disabled={togglingId === t.id}
                                onClick={() => toggleActive(t)}
                                title={t.is_active ? 'Deactivate training' : 'Activate training'}
                                aria-label={`${t.is_active ? 'Deactivate' : 'Activate'} ${t.name}`}
                              >
                                <Power className={`h-4 w-4 ${t.is_active ? 'text-amber-600' : 'text-emerald-600'}`} />
                              </Button>
                            )}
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

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={open => !saving && setDialogOpen(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Training' : 'Add New Training'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            {editing && editingScheduledDeleteAt && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2">
                <Clock className="h-4 w-4 text-red-600 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium">
                    Scheduled for permanent deletion on {formatDate(editingScheduledDeleteAt)} (in{' '}
                    {getDaysRemaining(editingScheduledDeleteAt)} day
                    {getDaysRemaining(editingScheduledDeleteAt) === 1 ? '' : 's'})
                  </p>
                  <p className="mt-0.5 text-red-700">
                    Use <strong>Cancel Deletion</strong> below to restore this training before it is permanently removed.
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="t-name">
                Training Name <span className="text-red-500">*</span>
              </Label>
              <Input
                id="t-name"
                placeholder="e.g. Cyber Security Awareness"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="t-desc">Description</Label>
              <Textarea
                id="t-desc"
                placeholder="Brief description of this training program..."
                value={form.description}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                rows={3}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="t-freq">
                Frequency <span className="text-red-500">*</span>
              </Label>
              <Select
                value={form.frequency}
                onValueChange={v => setForm(f => ({ ...f, frequency: v as TrainingFrequency }))}
              >
                <SelectTrigger id="t-freq">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FREQUENCIES.map(f => (
                    <SelectItem key={f.value} value={f.value}>
                      {f.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {editing && !editingScheduledDeleteAt && (
              <div className="flex items-center gap-3">
                <Switch
                  id="t-active"
                  checked={form.is_active}
                  onCheckedChange={v => setForm(f => ({ ...f, is_active: v }))}
                />
                <Label htmlFor="t-active">Active</Label>
              </div>
            )}

            <DialogFooter
              className={
                editing
                  ? 'gap-2 pt-3 border-t flex-col-reverse sm:flex-row sm:justify-between'
                  : 'gap-2 pt-2'
              }
            >
              {editing && (
                editingScheduledDeleteAt ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                    disabled={saving || togglingId === editing.id}
                    onClick={() => handleCancelScheduledDeletion(editing, true)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Cancel Deletion
                  </Button>
                ) : (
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
                    <Trash2 className="h-3.5 w-3.5" /> Delete Training
                  </Button>
                )
              )}
              <div className="flex items-center justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Training'}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog (7-Day Grace Period) */}
      <Dialog open={!!deleteTarget} onOpenChange={open => !deleting && !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Training Program</DialogTitle>
          </DialogHeader>
          {deleteTarget && (
            <div className="space-y-3 text-sm">
              {isDeleteBlocked ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-amber-900 space-y-2">
                  <div className="flex items-center gap-2 font-medium">
                    <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0" />
                    <span>Cannot delete "{deleteTarget.name}"</span>
                  </div>
                  <p className="text-xs leading-relaxed text-amber-800">
                    This training is currently linked to{' '}
                    <strong>{deleteUsage.schedules}</strong> schedule(s) and{' '}
                    <strong>{deleteUsage.history}</strong> employee training record(s). Deleting it is blocked to preserve audit and compliance history.
                  </p>
                  <p className="text-xs text-amber-800">
                    {deleteTarget.is_active
                      ? 'Deactivate this training instead so it can no longer be newly scheduled while retaining past records.'
                      : 'This training is already inactive and preserved for historical compliance reporting.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-muted-foreground">
                    Are you sure you want to delete{' '}
                    <span className="font-semibold text-foreground">{deleteTarget.name}</span>?
                  </p>
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 space-y-1">
                    <div className="flex items-center gap-1.5 font-medium">
                      <Clock className="h-3.5 w-3.5 text-red-600 flex-shrink-0" />
                      <span>7-Day Scheduled Deletion</span>
                    </div>
                    <p className="text-red-700 leading-relaxed">
                      This training will be deactivated immediately and permanently deleted after{' '}
                      <strong>{DELETE_GRACE_DAYS} days</strong> (on <strong>{previewDeleteDate}</strong>). You can cancel and restore it anytime before then.
                    </p>
                  </div>
                  {deleteUsage.materials > 0 && (
                    <p className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
                      Note: {deleteUsage.materials} attached training material record(s) will also be removed once permanent deletion runs.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
          <DialogFooter className="gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              {isDeleteBlocked ? 'Close' : 'Cancel'}
            </Button>
            {isDeleteBlocked ? (
              deleteTarget?.is_active && (
                <Button type="button" onClick={handleDeactivateFromDelete}>
                  Deactivate Instead
                </Button>
              )
            ) : (
              <Button type="button" variant="destructive" onClick={handleScheduleDelete} disabled={deleting}>
                {deleting ? 'Scheduling…' : `Delete After ${DELETE_GRACE_DAYS} Days`}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
