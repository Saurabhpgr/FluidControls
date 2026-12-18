import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BookOpen, CalendarDays, Users, AlertTriangle, TrendingUp,
  CheckCircle, Clock, Plus, ChevronRight, Activity, RefreshCw
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { formatDate, getStatusColor, isHistoryOverdue, toLocalDateString, extractErrorMessage } from '@/lib/utils'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, PieChart, Pie, Cell, Legend
} from 'recharts'
import { toast } from 'sonner'
import type { TrainingSchedule } from '@/types'

interface Stats {
  totalTrainings: number
  totalEmployees: number
  scheduledThisQuarter: number
  completionRate: number
  overdueCount: number
  upcomingCount: number
}

const COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6']

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats>({
    totalTrainings: 0, totalEmployees: 0, scheduledThisQuarter: 0,
    completionRate: 0, overdueCount: 0, upcomingCount: 0
  })
  const [upcomingSchedules, setUpcomingSchedules] = useState<TrainingSchedule[]>([])
  const [completionTrend, setCompletionTrend] = useState<{ month: string; completed: number; pending: number }[]>([])
  const [deptCompliance, setDeptCompliance] = useState<{ name: string; rate: number }[]>([])
  const [trainingParticipation, setTrainingParticipation] = useState<{ name: string; value: number }[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    loadDashboard()
  }, [])

  const loadDashboard = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      // Sync overdue statuses before reading history (non-blocking if RPC is unavailable)
      const { error: rpcErr } = await supabase.rpc('refresh_overdue_training_statuses')
      if (rpcErr) {
        console.warn('Overdue status refresh skipped:', rpcErr.message)
      }

      const now = new Date()
      const quarterStart = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1)
      const quarterEnd = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3 + 3, 0)
      const next7Days = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7)

      const todayStr = toLocalDateString(now)
      const quarterStartStr = toLocalDateString(quarterStart)
      const quarterEndStr = toLocalDateString(quarterEnd)
      const next7DaysStr = toLocalDateString(next7Days)

      const [
        trainingsRes,
        employeesRes,
        quarterRes,
        historyRes,
        upcomingRes,
        departmentsRes,
      ] = await Promise.all([
        supabase.from('trainings').select('id, name, is_active'),
        supabase.from('employees').select('id, department_id, is_active'),
        supabase
          .from('training_schedules')
          .select('status')
          .gte('scheduled_date', quarterStartStr)
          .lte('scheduled_date', quarterEndStr),
        supabase
          .from('employee_training_history')
          .select('employee_id, training_id, status, completed_on, due_date, training_schedules(status)'),
        supabase
          .from('training_schedules')
          .select('*, trainings(name)')
          .in('status', ['planned', 'ongoing'])
          .gte('scheduled_date', todayStr)
          .lte('scheduled_date', next7DaysStr)
          .order('scheduled_date'),
        supabase.from('departments').select('id, name').order('name'),
      ])

      const firstError =
        trainingsRes.error ||
        employeesRes.error ||
        quarterRes.error ||
        historyRes.error ||
        upcomingRes.error ||
        departmentsRes.error

      if (firstError) {
        throw firstError
      }

      const allTrainings = trainingsRes.data || []
      const allEmployees = employeesRes.data || []
      const quarterSchedules = (quarterRes.data || []).filter(s => s.status !== 'cancelled')
      const historyData = (historyRes.data || []) as unknown as {
        employee_id: string
        training_id: string
        status: string
        completed_on: string | null
        due_date: string | null
        training_schedules?: { status?: string } | null
      }[]
      const allUpcoming = upcomingRes.data || []
      const departments = departmentsRes.data || []

      const activeTrainingsCount = allTrainings.filter(t => t.is_active).length
      const activeEmployees = allEmployees.filter(e => e.is_active)

      const activeHistory = historyData.filter(
        h => h.status !== 'rescheduled' && h.training_schedules?.status !== 'cancelled'
      )
      const completed = activeHistory.filter(h => h.status === 'completed').length
      const total = activeHistory.length
      const overdue = activeHistory.filter(h => isHistoryOverdue(h.status, h.due_date, todayStr)).length

      setStats({
        totalTrainings: activeTrainingsCount,
        totalEmployees: activeEmployees.length,
        scheduledThisQuarter: quarterSchedules.length,
        completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
        overdueCount: overdue,
        upcomingCount: allUpcoming.length,
      })

      setUpcomingSchedules(allUpcoming.slice(0, 5) as unknown as TrainingSchedule[])

      // Build completion trend (last 6 calendar months without day-31 month-overflow bug)
      const months: { month: string; completed: number; pending: number }[] = []
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
        const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
        const monthLabel = d.toLocaleString('en', { month: 'short' })
        const monthCompleted = activeHistory.filter(
          h => h.status === 'completed' && h.completed_on?.startsWith(monthKey)
        ).length
        const monthPending = activeHistory.filter(
          h => (h.status === 'pending' || h.status === 'overdue') && h.due_date?.startsWith(monthKey)
        ).length
        months.push({ month: monthLabel, completed: monthCompleted, pending: monthPending })
      }
      setCompletionTrend(months)

      // Department compliance (computed in memory without N+1 queries)
      const deptData = departments.map(dept => {
        const activeDeptEmpIds = new Set(
          activeEmployees.filter(e => e.department_id === dept.id).map(e => e.id)
        )
        if (activeDeptEmpIds.size === 0) return { name: dept.name, rate: 0 }
        const deptHistory = activeHistory.filter(h => activeDeptEmpIds.has(h.employee_id))
        const deptCompleted = deptHistory.filter(h => h.status === 'completed').length
        return {
          name: dept.name,
          rate: deptHistory.length > 0 ? Math.round((deptCompleted / deptHistory.length) * 100) : 0,
        }
      })
      setDeptCompliance(deptData)

      // Training participation across all courses (excluding superseded rescheduled rows)
      const participation = allTrainings
        .map(t => ({
          name: t.name,
          value: activeHistory.filter(h => h.training_id === t.id).length,
        }))
        .filter(t => t.value > 0)
      setTrainingParticipation(participation)
    } catch (err: unknown) {
      console.error('Dashboard load error:', err)
      const msg = extractErrorMessage(err, 'Failed to load dashboard data from Supabase')
      setLoadError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  const statCards = [
    { label: 'Active Trainings', value: stats.totalTrainings, icon: BookOpen, color: 'gradient-primary', link: '/trainings' },
    { label: 'Active Employees', value: stats.totalEmployees, icon: Users, color: 'bg-emerald-500', link: '/employees' },
    { label: 'Quarterly Sessions', value: stats.scheduledThisQuarter, icon: CalendarDays, color: 'bg-violet-500', link: '/schedules' },
    { label: 'Completion Rate', value: `${stats.completionRate}%`, icon: TrendingUp, color: 'bg-amber-500', link: '/reports' },
    { label: 'Overdue Training', value: stats.overdueCount, icon: AlertTriangle, color: 'bg-red-500', link: '/reports' },
    { label: 'Upcoming (7 days)', value: stats.upcomingCount, icon: Clock, color: 'bg-sky-500', link: '/schedules' },
  ]

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-8 w-8 rounded-full border-4 border-primary/30 border-t-primary animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title text-gradient">Dashboard</h1>
          <p className="page-subtitle">FluidControl Employee Training Management System</p>
        </div>
        <div className="flex flex-wrap gap-2 sm:gap-3">
          <Button variant="outline" size="sm" onClick={loadDashboard} className="flex-shrink-0" title="Refresh Dashboard">
            <RefreshCw className="h-4 w-4" />
          </Button>
          <Button asChild variant="outline" size="sm" className="flex-1 sm:flex-none">
            <Link to="/trainings"><Plus className="h-4 w-4" /> New Training</Link>
          </Button>
          <Button asChild size="sm" className="flex-1 sm:flex-none">
            <Link to="/schedules"><CalendarDays className="h-4 w-4" /> Schedule Training</Link>
          </Button>
        </div>
      </div>

      {/* Error banner if database fetch failed */}
      {loadError && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 sm:p-4 bg-amber-50 border border-amber-200 rounded-xl">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 flex-shrink-0" />
            <div>
              <p className="text-sm font-semibold text-amber-900">Unable to load some dashboard metrics</p>
              <p className="text-xs text-amber-700 mt-0.5">{loadError}</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={loadDashboard} className="border-amber-300 text-amber-900 hover:bg-amber-100">
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Retry
          </Button>
        </div>
      )}

      {/* Overdue alert banner */}
      {stats.overdueCount > 0 && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 sm:p-4 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-xl">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-red-600 flex-shrink-0" />
            <div>
              <p className="text-sm font-semibold text-red-800 dark:text-red-300">
                {stats.overdueCount} overdue training record{stats.overdueCount !== 1 ? 's' : ''} require attention
              </p>
              <p className="text-xs text-red-600 dark:text-red-400 mt-0.5">Employees have missed their training deadlines</p>
            </div>
          </div>
          <Button asChild variant="destructive" size="sm" className="w-full sm:w-auto flex-shrink-0">
            <Link to="/reports">View Overdue</Link>
          </Button>
        </div>
      )}

      {/* Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-4">
        {statCards.map(({ label, value, icon: Icon, color, link }) => (
          <Link key={label} to={link} className="stat-card p-3 sm:p-5 group">
            <div className={`h-8 w-8 sm:h-10 sm:w-10 rounded-xl ${color} flex items-center justify-center mb-2 sm:mb-3 shadow-md group-hover:scale-110 transition-transform`}>
              <Icon className="h-4 w-4 sm:h-5 sm:w-5 text-white" />
            </div>
            <p className="text-xl sm:text-2xl font-bold text-foreground">{value}</p>
            <p className="text-[11px] sm:text-xs text-muted-foreground mt-1 leading-tight">{label}</p>
          </Link>
        ))}
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Completion trend */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4 text-primary" />
              Completion Trend (6 Months)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={completionTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="completed" stroke="#10B981" strokeWidth={2} dot={{ fill: '#10B981' }} name="Completed" />
                <Line type="monotone" dataKey="pending" stroke="#F59E0B" strokeWidth={2} dot={{ fill: '#F59E0B' }} name="Pending / Overdue" />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Training participation pie */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Training Participation</CardTitle>
          </CardHeader>
          <CardContent>
            {trainingParticipation.length > 0 ? (
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie data={trainingParticipation} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={70} label={false}>
                    {trainingParticipation.map((_, idx) => (
                      <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex items-center justify-center h-[200px] text-muted-foreground text-sm">No data yet</div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Dept compliance + Upcoming */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Department compliance */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Department Compliance</CardTitle>
          </CardHeader>
          <CardContent>
            {deptCompliance.length > 0 ? (
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={deptCompliance} barSize={36}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip formatter={(v) => [`${v}%`, 'Compliance']} />
                  <Bar dataKey="rate" fill="#3B82F6" radius={[4, 4, 0, 0]} name="Compliance %" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex items-center justify-center h-[180px] text-muted-foreground text-sm">No data yet</div>
            )}
          </CardContent>
        </Card>

        {/* Upcoming trainings */}
        <Card>
          <CardHeader className="pb-2 flex-row items-center justify-between">
            <CardTitle className="text-base">Upcoming Trainings (7 days)</CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link to="/schedules" className="text-xs">View all <ChevronRight className="h-3 w-3" /></Link>
            </Button>
          </CardHeader>
          <CardContent>
            {upcomingSchedules.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <CheckCircle className="h-10 w-10 text-emerald-400 mb-3" />
                <p className="text-sm font-medium text-muted-foreground">No trainings scheduled in the next 7 days</p>
              </div>
            ) : (
              <div className="space-y-3">
                {upcomingSchedules.map((s) => (
                  <div key={s.id} className="flex items-center gap-3 p-3 rounded-xl bg-muted/40 hover:bg-muted/70 transition-colors">
                    <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                      <BookOpen className="h-4 w-4 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{(s as unknown as { trainings: { name: string } }).trainings?.name}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(s.scheduled_date)}</p>
                    </div>
                    <span className={`status-badge ${getStatusColor(s.status)}`}>
                      {s.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
