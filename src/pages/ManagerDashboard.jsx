import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { supabase } from '../lib/supabase.js'
import {
  CATEGORY_ORDER, CATEGORY_META, todayISO, isTaskClosed, isTaskOverdue, isDueToday,
} from '../lib/helpers.js'
import PeriodControls from '../components/PeriodControls.jsx'

const isDoneToday = (t, today) => isTaskClosed(t) && (t?.done_at || '').slice(0, 10) === today

function Skeleton() {
  return (
    <div className="animate-pulse space-y-6">
      <div className="h-10 bg-white rounded-2xl border border-slate-200" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[0, 1, 2, 3].map(i => <div key={i} className="h-24 bg-white rounded-2xl border border-slate-200" />)}</div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">{[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="h-24 bg-white rounded-2xl border border-slate-200" />)}</div>
      <div className="h-52 bg-white rounded-2xl border border-slate-200" />
    </div>
  )
}

// Progress only: KPI + category thumbnails + completed + team progress.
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

  const userMap = useMemo(() => Object.fromEntries(users.map(u => [u.id, u.name || u.mobile || 'Staff'])), [users])
  const getUserName = useCallback((id) => !id ? 'Unassigned' : (userMap[id] || 'Team Member'), [userMap])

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

  const userProgress = useMemo(() => {
    const stats = {}
    tasks.forEach(t => {
      const key = t.assigned_to || 'unassigned'
      stats[key] ||= { id: key, name: key === 'unassigned' ? 'Unassigned' : getUserName(key), pending: 0, overdue: 0, completed: 0, total: 0 }
      stats[key].total++
      if (isTaskClosed(t)) stats[key].completed++
      else { stats[key].pending++; if (isTaskOverdue(t, today)) stats[key].overdue++ }
    })
    return Object.values(stats)
      .map(u => ({ ...u, pct: u.total ? Math.round(u.completed / u.total * 100) : 0 }))
      .sort((a, b) => b.overdue - a.overdue || b.pending - a.pending)
  }, [tasks, today, getUserName])

  if (loading && tasks.length === 0) return <Skeleton />

  const open = (category, status = 'all') => onOpenCategory?.(category, status)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PeriodControls period={period} setPeriod={setPeriod} />
        <button onClick={fetchData} className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700">Refresh</button>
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
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {CATEGORY_ORDER.filter(k => metrics.categoryPending[k] > 0 || ['psf_not_contacted', 'psf_dissatisfied', 'not_invoiced', 'open_jc', 'zero_bill'].includes(k)).map(key => {
            const meta = CATEGORY_META[key]
            return (
              <button key={key} onClick={() => open(key)}
                className={`text-left p-3.5 rounded-2xl border shadow-sm bg-white hover:ring-2 hover:ring-[#3730A3] ${meta.accent}`}>
                <div className="flex items-center gap-1.5"><span className={`w-2 h-2 rounded-full ${meta.dot}`} />
                  <span className="text-[11px] font-semibold truncate">{meta.label}</span></div>
                <p className="mt-2 text-2xl font-extrabold text-[#0F172A]">{metrics.categoryPending[key] || 0}</p>
                <span className="text-[10px] font-medium text-slate-500">
                  {key === 'zero_bill' ? 'Review only' : metrics.categoryOverdue[key] > 0 ? `${metrics.categoryOverdue[key]} overdue` : 'On track'}
                </span>
              </button>
            )
          })}
          <button onClick={() => open('all', 'due_today')}
            className="text-left p-3.5 rounded-2xl border shadow-sm bg-amber-50/70 border-amber-200 hover:ring-2 hover:ring-amber-500">
            <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-600" />
              <span className="text-[11px] font-semibold text-amber-800">Due Today</span></div>
            <p className="mt-2 text-2xl font-extrabold text-amber-700">{metrics.dueToday}</p>
            <span className="text-[10px] font-semibold text-amber-700">Action needed today • Tap to open</span>
          </button>
          <button onClick={() => open('completed')}
            className="text-left p-3.5 rounded-2xl border shadow-sm bg-emerald-50/60 border-emerald-200 hover:ring-2 hover:ring-[#059669]">
            <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-[#059669]" />
              <span className="text-[11px] font-semibold text-emerald-800">Completed</span></div>
            <p className="mt-2 text-2xl font-extrabold text-[#059669]">{metrics.completedTotal}</p>
            <span className="text-[10px] font-semibold text-emerald-700">{metrics.phaseCompletePct}% of phase • Today: {metrics.doneToday}</span>
          </button>
        </div>
      </section>


      {/* Progress chart */}
      <section>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 lg:p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <h2 className="text-sm font-bold text-slate-800">Progress Chart</h2>
            <div className="flex items-center gap-3">
              <svg width="64" height="64" viewBox="0 0 64 64" className="-rotate-90">
                <circle cx="32" cy="32" r="26" fill="none" stroke="#E2E8F0" strokeWidth="8" />
                <circle cx="32" cy="32" r="26" fill="none" stroke="#059669" strokeWidth="8" strokeLinecap="round"
                  strokeDasharray={`${2 * Math.PI * 26}`} strokeDashoffset={`${2 * Math.PI * 26 * (1 - metrics.phaseCompletePct / 100)}`} />
              </svg>
              <div>
                <p className="text-2xl font-extrabold text-[#059669]">{metrics.phaseCompletePct}%</p>
                <p className="text-[11px] text-slate-500">Phase complete<br />{metrics.completedTotal} of {metrics.total} done</p>
              </div>
            </div>
          </div>
          <div className="mb-3 flex items-center gap-4 text-[11px] font-semibold text-slate-600">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-[#3730A3]" />Pending</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-[#059669]" />Completed</span>
          </div>
          <div className="space-y-3">
            {CATEGORY_ORDER.filter(k => metrics.categoryPending[k] > 0 || metrics.categoryCompleted[k] > 0).map(k => {
              const pend = metrics.categoryPending[k] || 0
              const done = metrics.categoryCompleted[k] || 0
              const max = Math.max(1, ...CATEGORY_ORDER.map(c => Math.max(metrics.categoryPending[c] || 0, metrics.categoryCompleted[c] || 0)))
              return (
                <div key={k}>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-700 truncate">{CATEGORY_META[k].label}</span>
                    <span className="shrink-0 text-slate-500">{pend} pending • {done} done</span>
                  </div>
                  <div className="space-y-1">
                    <div className="h-2.5 w-full rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#3730A3]" style={{ width: `${Math.round(pend / max * 100)}%` }} /></div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#059669]" style={{ width: `${Math.round(done / max * 100)}%` }} /></div>
                  </div>
                </div>
              )
            })}
            {metrics.total === 0 && <p className="text-xs text-slate-500">No tasks in this period.</p>}
          </div>
        </div>
      </section>

      {/* Team progress */}
      <section>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 lg:p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-800">Team Progress (Who is Behind)</h2>
            <span className="text-xs text-slate-500">{userProgress.length} members</span>
          </div>
          {userProgress.length === 0 ? <p className="text-xs text-slate-500">No assigned tasks for this period.</p> : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {userProgress.map(u => {
                const behind = u.overdue > 0
                return (
                  <div key={u.id} className={`p-3 rounded-xl border ${behind ? 'border-red-200 bg-red-50/30' : 'border-slate-200 bg-slate-50/50'}`}>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-bold truncate">{u.name}</span>
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${behind ? 'bg-red-100 text-[#DC2626]' : 'bg-emerald-100 text-[#059669]'}`}>{u.pct}%</span>
                    </div>
                    <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden mb-2">
                      <div className={`h-full rounded-full ${behind ? 'bg-[#DC2626]' : 'bg-[#059669]'}`} style={{ width: `${u.pct}%` }} />
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-600">
                      <span>Pending: <strong>{u.pending}</strong></span>
                      <span className={u.overdue ? 'text-[#DC2626] font-semibold' : ''}>Overdue: {u.overdue}</span>
                      <span className="text-[#059669] font-medium">Done: {u.completed}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
