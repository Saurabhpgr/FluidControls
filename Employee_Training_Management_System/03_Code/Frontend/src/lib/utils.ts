import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDate(date: string | Date | null | undefined): string {
  if (!date) return '—'
  const d = new Date(date)
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function toLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function computeDueDate(scheduledDate: string, offsetDays = 7): string {
  const d = new Date(scheduledDate)
  d.setDate(d.getDate() + offsetDays)
  return toLocalDateString(d)
}

export function isHistoryOverdue(
  status: string,
  dueDate: string | null | undefined,
  todayStr: string
): boolean {
  return status === 'overdue' || (status === 'pending' && Boolean(dueDate) && (dueDate as string) < todayStr)
}

export function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message
    if (typeof msg === 'string' && msg.trim()) return msg
  }
  return fallback
}

export function getStatusColor(status: string): string {
  switch (status?.toLowerCase()) {
    case 'planned': return 'badge-planned'
    case 'ongoing': return 'badge-ongoing'
    case 'completed': return 'badge-completed'
    case 'cancelled': return 'badge-cancelled'
    case 'overdue': return 'badge-overdue'
    case 'pending': return 'badge-pending'
    case 'rescheduled': return 'badge-rescheduled'
    case 'present': return 'badge-completed'
    case 'absent': return 'badge-cancelled'
    case 'pass': return 'badge-completed'
    case 'fail': return 'badge-cancelled'
    case 'pending_review': return 'badge-pending'
    default: return 'badge-pending'
  }
}

export function getFrequencyLabel(frequency: string): string {
  switch (frequency) {
    case 'one_time': return 'One Time'
    case 'monthly': return 'Monthly'
    case 'quarterly': return 'Quarterly'
    case 'half_yearly': return 'Half Yearly'
    case 'yearly': return 'Yearly'
    case 'as_required': return 'As Required'
    default: return frequency
  }
}
