import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { supabase } from '../lib/supabase.js'
import {
  CATEGORY_ORDER, CATEGORY_META, todayISO, istDateISO, isTaskClosed, isTaskOverdue, isDueToday,
} from '../lib/helpers.js'
import PeriodControls from '../components/PeriodControls.jsx'
import ManagerCharts from '../components/ManagerCharts.jsx'

const isDoneToday = (t, today) => isTaskClosed(t) && istDateISO(t?.done_at) === today

function Skeleton() {
  return (
    <div className="animate-pulse space-y-6">
      <div className="h-10 bg-white rounded-2xl border border-slate-200" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[0, 1, 2, 3].map(i => <div key={i} className="h-24 bg-white rounded-2xl border border-slate-200" />)}</div>
      <div className="grid grid-cols-2 md:grid-cols-4 2xl:grid-cols-7 gap-3">{[0, 1, 2, 3, 4, 5, 6].map(i => <div key={i} className="h-28 bg-white rounded-2xl border border-slate-200" />)}</div>
      <div className="h-52 bg-white rounded-2xl border border-slate-200" />
    </div>
  )
}
// Clicking a card opens the Tasks page filtered via onOpenCategory.
export default function ManagerDashboard({ profile, period, setPeriod, onOpenCategory }) {
  const today = useMemo(() => todayISO(), [])
  const [tasks, setTasks] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const fetchData = useCallback(async () => {
    setLoading(true); setError('')
    try {
      let q = supabase.from('tasks').select('*')
        .eq('period_year', period.year).eq('period_month', period.month)
        .order('due_date', { ascending: true, nullsFirst: false }).limit(10000)
      if (period.phase === 'phase1') q = q.eq('phase', 1)
      if (period.phase === 'phase2') q = q.eq('phase', 2)
      const [tasksRes, usersRes] = await Promise.all([
        q,
        supabase.from('profiles').select('id,name,role,mobile').order('name', { ascending: true }),
      ])
      if (tasksRes.error) throw tasksRes.error
      setTasks(tasksRes.data || [])
      if (!usersRes.error) setUsers(usersRes.data || [])
    } catch (e) { setError(e?.message || 'Unable to load dashboard data.') }
    finally { setLoading(false) }
  }, [period.year, period.month, period.phase])

  useEffect(() => { fetchData() }, [fetchData])

  const userMap = useMemo(() => Object.fromEntries(users.filter(u => u.role !== 'manager').map(u => [u.id, u.name || u.mobile || 'Staff'])), [users])

  const metrics = useMemo(() => {
    let pending = 0, overdue = 0, doneToday = 0, completedTotal = 0, dsPending = 0, dueToday = 0
    const categoryPending = Object.fromEntries(CATEGORY_ORDER.map(c => [c, 0]))
    const categoryOverdue = Object.fromEntries(CATEGORY_ORDER.map(c => [c, 0]))
    const categoryCompleted = Object.fromEntries(CATEGORY_ORDER.map(c => [c, 0]))
    tasks.forEach(t => {
      if (isTaskClosed(t)) { completedTotal++; categoryCompleted[CATEGORY_ORDER.includes(t.category) ? t.category : 'other']++; if (isDoneToday(t, today)) doneToday++ }
      else {
        pending++
        const cat = CATEGORY_ORDER.includes(t.category) ? t.category : 'other'
        categoryPending[cat]++
        if (isTaskOverdue(t, today)) { overdue++; categoryOverdue[cat]++ }
        if (t.category === 'psf_dissatisfied') dsPending++
        if (isDueToday(t, today)) dueToday++
      }
    })
    const total = tasks.length
    return {
      pending, overdue, doneToday, completedTotal, total, dsPending, dueToday, categoryPending, categoryOverdue, categoryCompleted,
      phaseCompletePct: total ? Math.round(completedTotal / total * 100) : 0,
    }
  }, [tasks, today])


  if (loading && tasks.length === 0) return <Skeleton />

  const open = (category, status = 'all') => onOpenCategory?.(category, status)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PeriodControls period={period} setPeriod={setPeriod} />
        <button onClick={fetchData} className="inline-flex min-h-[44px] items-center justify-center px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700">Refresh</button>
      </div>
      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

      {/* KPI */}
      <section>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
          <button onClick={() => open('all')} className="text-left bg-white rounded-2xl border border-slate-200 p-4 shadow-sm hover:border-indigo-300">
            <p className="text-xs font-semibold text-slate-500 uppercase">Pending Tasks</p>
            <p className="mt-2 text-3xl font-extrabold">{metrics.pending}</p>
            <p className="mt-1 text-xs text-slate-500">Out of {metrics.total} total • Tap to open</p>
          </button>
          <button onClick={() => open('all', 'overdue')} className="text-left bg-white rounded-2xl border border-red-200 p-4 shadow-sm hover:border-red-400">
            <p className="text-xs font-semibold text-[#DC2626] uppercase">Overdue</p>
            <p className="mt-2 text-3xl font-extrabold text-[#DC2626]">{metrics.overdue}</p>
            <p className="mt-1 text-xs text-red-600/80">Needs immediate action</p>
          </button>
          <button onClick={() => open('completed')} className="text-left bg-white rounded-2xl border border-emerald-200 p-4 shadow-sm hover:border-emerald-400">
            <p className="text-xs font-semibold text-[#059669] uppercase">Done Today</p>
            <p className="mt-2 text-3xl font-extrabold text-[#059669]">{metrics.doneToday}</p>
            <p className="mt-1 text-xs text-emerald-700/80">Phase: {metrics.phaseCompletePct}% complete</p>
          </button>
          <button onClick={() => open('psf_dissatisfied')} className="text-left bg-white rounded-2xl border border-rose-200 p-4 shadow-sm hover:border-rose-400">
            <p className="text-xs font-semibold text-rose-700 uppercase">DS Pending</p>
            <p className="mt-2 text-3xl font-extrabold text-[#DC2626]">{metrics.dsPending}</p>
            <p className="mt-1 text-xs text-slate-500">Dissatisfied escalations</p>
          </button>
        </div>
      </section>

      {/* Category thumbnails */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-slate-800">Task Categories (Pending)</h2>
          <span className="text-[11px] text-slate-500">Tap a card to open its tasks</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 2xl:grid-cols-7 gap-3 lg:gap-4">
          {CATEGORY_ORDER.filter(k => metrics.categoryPending[k] > 0 || ['psf_not_contacted', 'psf_dissatisfied', 'not_invoiced', 'open_jc', 'zero_bill'].includes(k)).map(key => {
            const meta = CATEGORY_META[key]
            return (
              <button key={key} onClick={() => open(key)}
                className={`min-h-[112px] text-left p-4 rounded-2xl border shadow-sm bg-white hover:ring-2 hover:ring-[#3730A3] ${meta.accent}`}>
                <div className="flex items-start gap-1.5"><span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${meta.dot}`} />
                  <span className="text-xs font-semibold leading-snug">{meta.label}</span></div>
                <p className="mt-2 text-3xl font-extrabold text-[#0F172A]">{metrics.categoryPending[key] || 0}</p>
                <span className="text-[11px] font-medium text-slate-600">
                  {key === 'zero_bill' ? 'Review only' : metrics.categoryOverdue[key] > 0 ? `${metrics.categoryOverdue[key]} overdue` : 'On track'}
                </span>
              </button>
            )
          })}
          <button onClick={() => open('all', 'due_today')}
            className="min-h-[112px] text-left p-4 rounded-2xl border shadow-sm bg-amber-50/70 border-amber-200 hover:ring-2 hover:ring-amber-500">
            <div className="flex items-start gap-1.5"><span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-amber-600" />
              <span className="text-xs font-semibold leading-snug text-amber-800">Due Today</span></div>
            <p className="mt-2 text-3xl font-extrabold text-amber-700">{metrics.dueToday}</p>
            <span className="text-[11px] font-semibold text-amber-700">Action needed today • Tap to open</span>
          </button>
          <button onClick={() => open('completed')}
            className="col-span-2 min-h-[112px] text-left p-4 rounded-2xl border shadow-sm bg-emerald-50/60 border-emerald-200 hover:ring-2 hover:ring-[#059669] md:col-span-1">
            <div className="flex items-start gap-1.5"><span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#059669]" />
              <span className="text-xs font-semibold leading-snug text-emerald-800">Completed</span></div>
            <p className="mt-2 text-3xl font-extrabold text-[#059669]">{metrics.completedTotal}</p>
            <span className="text-[11px] font-semibold text-emerald-700">{metrics.phaseCompletePct}% of phase • Today: {metrics.doneToday}</span>
          </button>
        </div>
      </section>


      {/* Gemini 5 charts */}
      <ManagerCharts tasks={tasks} today={today} period={period} userMap={userMap}
        onSelectCategory={(cat) => open(cat)} />
    </div>
  )
}
