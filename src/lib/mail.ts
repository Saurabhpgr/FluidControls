import { supabase } from '@/lib/supabase'
import { formatDate } from '@/lib/utils'
import type { Employee, Quiz, TrainingMaterial } from '@/types'

export type MailProvider = 'gmail' | 'outlook' | 'mailto'

const MAIL_PROVIDER_STORAGE_KEY = 'fluidcontrol_mail_provider'

export function getSavedMailProvider(): MailProvider {
  try {
    const saved = localStorage.getItem(MAIL_PROVIDER_STORAGE_KEY)
    if (saved === 'gmail' || saved === 'outlook' || saved === 'mailto') return saved
  } catch {
    // Ignore storage errors
  }
  return 'gmail'
}

export function saveMailProvider(provider: MailProvider): void {
  try {
    localStorage.setItem(MAIL_PROVIDER_STORAGE_KEY, provider)
  } catch {
    // Ignore storage errors
  }
}

export function getMailProviderLabel(provider: MailProvider): string {
  if (provider === 'gmail') return 'Gmail'
  if (provider === 'outlook') return 'Outlook Web'
  return 'Mail App'
}

export function isDirectEmailConfigured(): boolean {
  return Boolean(
    import.meta.env.VITE_EMAILJS_SERVICE_ID &&
    import.meta.env.VITE_EMAILJS_TEMPLATE_ID &&
    import.meta.env.VITE_EMAILJS_PUBLIC_KEY
  )
}

export function buildMailtoUrl(to: string, bcc: string, subject: string, body: string): string {
  const cleanTo = to ? to.trim() : ''
  const buildQs = (bodyText: string) => {
    const params: string[] = []
    if (bcc) params.push(`bcc=${encodeURIComponent(bcc)}`)
    if (subject) params.push(`subject=${encodeURIComponent(subject)}`)
    if (bodyText) params.push(`body=${encodeURIComponent(bodyText)}`)
    return params.length > 0 ? `?${params.join('&')}` : ''
  }

  let url = `mailto:${cleanTo}${buildQs(body)}`
  // Windows/browsers silently drop mailto: URLs longer than ~2000 chars
  if (url.length > 1900 && body.length > 200) {
    try {
      navigator.clipboard?.writeText(body)
    } catch {
      // Ignore clipboard errors
    }
    const suffix = '\n\n[Full message copied to clipboard — press Ctrl+V if truncated]'
    let trimmedBody = body.slice(0, 700)
    url = `mailto:${cleanTo}${buildQs(trimmedBody + suffix)}`
    while (url.length > 1900 && trimmedBody.length > 100) {
      trimmedBody = trimmedBody.slice(0, Math.floor(trimmedBody.length * 0.7))
      url = `mailto:${cleanTo}${buildQs(trimmedBody + suffix)}`
    }
  }
  return url
}

export function buildWebmailUrl(
  provider: 'gmail' | 'outlook',
  to: string,
  bcc: string,
  subject: string,
  body: string
): string {
  const cleanTo = to ? to.trim() : ''
  const params = new URLSearchParams()

  if (provider === 'gmail') {
    params.set('view', 'cm')
    params.set('fs', '1')
    if (cleanTo) params.set('to', cleanTo)
    if (bcc) params.set('bcc', bcc)
    if (subject) params.set('su', subject)
    if (body) params.set('body', body)
    return `https://mail.google.com/mail/?${params.toString()}`
  }

  if (cleanTo) params.set('to', cleanTo)
  if (bcc) params.set('bcc', bcc)
  if (subject) params.set('subject', subject)
  if (body) params.set('body', body)
  return `https://outlook.office.com/mail/deeplink/compose?${params.toString()}`
}

export function dispatchEmail(
  provider: MailProvider,
  to: string,
  bcc: string,
  subject: string,
  body: string
): boolean {
  if (provider === 'mailto') {
    const url = buildMailtoUrl(to, bcc, subject, body)
    const link = document.createElement('a')
    link.href = url
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    return true
  }

  const webUrl = buildWebmailUrl(provider, to, bcc, subject, body)
  const opened = window.open(webUrl, '_blank', 'noopener,noreferrer')
  if (!opened) {
    const link = document.createElement('a')
    link.href = webUrl
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    return false
  }
  return true
}

export function buildTrainingInvitationEmail(ctx: {
  employeeName: string
  trainingName: string
  scheduledDate: string
  trainerName: string
  notes?: string | null
  quiz?: Quiz | null
  materials?: TrainingMaterial[]
}): { subject: string; body: string } {
  const formattedDate = formatDate(ctx.scheduledDate)
  const materialsText =
    ctx.materials && ctx.materials.length > 0
      ? ctx.materials
          .map((m, idx) => `  ${idx + 1}. ${m.title} [${m.resource_type.toUpperCase()}]: ${m.file_url}`)
          .join('\n')
      : `  • Portal materials: ${window.location.origin}/materials`

  const quizText = ctx.quiz
    ? `  • Quiz Title: ${ctx.quiz.title}\n  • Assessment Link: ${ctx.quiz.form_link}`
    : '  • Assessment quiz link will be provided during/after the training session.'

  const notesBlock = ctx.notes?.trim() ? `\nSession Notes / Venue:\n  • ${ctx.notes.trim()}\n` : ''

  return {
    subject: `[FluidControl] Training Invitation: ${ctx.trainingName} (${formattedDate})`,
    body: `Dear ${ctx.employeeName},

You have been enrolled by HR in the upcoming company training session:

Training Program: ${ctx.trainingName}
Scheduled Date: ${formattedDate}
Trainer: ${ctx.trainerName}${notesBlock}

Reference Study Materials:
${materialsText}

Assessment Information:
${quizText}

Please mark this date on your calendar and ensure timely attendance.
For any scheduling conflicts, please contact HR immediately.

Best regards,
FluidControl HR & Training Division`,
  }
}

export interface AutoNotifyResult {
  mode: 'emailjs' | 'webmail' | 'logged'
  totalEmployees: number
  emailCount: number
  sentCount: number
  failedCount: number
  opened: boolean
  emails: string[]
  subject: string
  body: string
}

export async function dispatchAutomaticScheduleNotifications(params: {
  scheduleId: string
  trainingId: string
  trainingName: string
  scheduledDate: string
  trainerName: string
  notes?: string | null
  employees: Employee[]
  mailProvider: MailProvider
  sendEmails: boolean
}): Promise<AutoNotifyResult> {
  const { scheduleId, trainingId, trainingName, scheduledDate, trainerName, notes, employees, mailProvider, sendEmails } = params

  const [{ data: matRows }, { data: quizRow }] = await Promise.all([
    supabase.from('training_materials').select('*').eq('training_id', trainingId),
    supabase.from('quizzes').select('*').eq('schedule_id', scheduleId).maybeSingle(),
  ])

  const materials = (matRows || []) as TrainingMaterial[]
  const quiz = (quizRow || null) as Quiz | null

  const recipients = employees.filter(e => Boolean(e.email?.trim()))
  const emails = Array.from(new Set(recipients.map(e => e.email.trim())))

  const recipientLabel = recipients.length === 1 ? recipients[0].name : 'Team Member'
  const { subject, body } = buildTrainingInvitationEmail({
    employeeName: recipientLabel,
    trainingName,
    scheduledDate,
    trainerName,
    notes,
    quiz,
    materials,
  })

  if (employees.length === 0) {
    return { mode: 'logged', totalEmployees: 0, emailCount: 0, sentCount: 0, failedCount: 0, opened: false, emails: [], subject, body }
  }

  // Option A: Automated background API dispatch when EmailJS credentials are configured
  if (sendEmails && isDirectEmailConfigured() && recipients.length > 0) {
    const serviceId = import.meta.env.VITE_EMAILJS_SERVICE_ID as string
    const templateId = import.meta.env.VITE_EMAILJS_TEMPLATE_ID as string
    const publicKey = import.meta.env.VITE_EMAILJS_PUBLIC_KEY as string

    let sentCount = 0
    let failedCount = 0
    const notificationRows: {
      type: 'new_training_assigned'
      schedule_id: string
      employee_id: string
      message: string
      sent_at: string | null
      status: 'sent' | 'failed'
    }[] = []

    await Promise.all(
      recipients.map(async emp => {
        const personalMsg = buildTrainingInvitationEmail({
          employeeName: emp.name,
          trainingName,
          scheduledDate,
          trainerName,
          notes,
          quiz,
          materials,
        })
        try {
          const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              service_id: serviceId,
              template_id: templateId,
              user_id: publicKey,
              template_params: {
                to_email: emp.email.trim(),
                to_name: emp.name,
                subject: personalMsg.subject,
                message: personalMsg.body,
                training_name: trainingName,
                scheduled_date: formatDate(scheduledDate),
                trainer_name: trainerName,
              },
            }),
          })
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          sentCount += 1
          notificationRows.push({
            type: 'new_training_assigned',
            schedule_id: scheduleId,
            employee_id: emp.id,
            message: `Training invitation emailed automatically to ${emp.name} (${emp.email}) for "${trainingName}" on ${formatDate(scheduledDate)}`,
            sent_at: new Date().toISOString(),
            status: 'sent',
          })
        } catch {
          failedCount += 1
          notificationRows.push({
            type: 'new_training_assigned',
            schedule_id: scheduleId,
            employee_id: emp.id,
            message: `Automatic email failed for ${emp.name} (${emp.email}) for "${trainingName}" on ${formatDate(scheduledDate)}`,
            sent_at: null,
            status: 'failed',
          })
        }
      })
    )

    if (notificationRows.length > 0) {
      await supabase.from('notifications').insert(notificationRows)
    }

    return {
      mode: 'emailjs',
      totalEmployees: employees.length,
      emailCount: emails.length,
      sentCount,
      failedCount,
      opened: true,
      emails,
      subject,
      body,
    }
  }

  // Option B: Client-side mail dispatch (Gmail / Outlook Web / Mail App) + Supabase notification log
  const nowIso = new Date().toISOString()
  const rowsToInsert = employees.map(emp => ({
    type: 'new_training_assigned' as const,
    schedule_id: scheduleId,
    employee_id: emp.id,
    message: `Training invitation for "${trainingName}" on ${formatDate(scheduledDate)} (${emp.email || 'no email'})`,
    sent_at: sendEmails && emp.email ? nowIso : null,
    status: (sendEmails && emp.email ? 'sent' : 'pending') as 'sent' | 'pending',
  }))

  await supabase.from('notifications').insert(rowsToInsert)

  if (!sendEmails || emails.length === 0) {
    return {
      mode: 'logged',
      totalEmployees: employees.length,
      emailCount: emails.length,
      sentCount: 0,
      failedCount: 0,
      opened: false,
      emails,
      subject,
      body,
    }
  }

  const to = emails.length === 1 ? emails[0] : ''
  const bcc = emails.length > 1 ? emails.join(',') : ''
  const opened = dispatchEmail(mailProvider, to, bcc, subject, body)

  return {
    mode: 'webmail',
    totalEmployees: employees.length,
    emailCount: emails.length,
    sentCount: emails.length,
    failedCount: 0,
    opened,
    emails,
    subject,
    body,
  }
}
