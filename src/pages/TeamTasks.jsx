import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { CATEGORIES, todayISO, istDateISO, isTaskClosed } from '../lib/helpers.js'
import TaskCard from '../components/TaskCard.jsx'

const FILTERS = [
  ['pending', 'Pending'], ['today', 'Today'], ['overdue', 'Overdue'], ['done_today', 'Done Today'], ['completed', 'Completed']
]
export default function TeamTasks({ profile }) {
  const [tasks, setTasks] = useState([])
  const [profiles, setProfiles] = useState([])
  const now = new Date()
  const [year, setYear] = useState(String(now.getFullYear()))
  const [month, setMonth] = useState(String(now.getMonth() + 1))
  const [phase, setPhase] = useState('1') // Phase 1 complete karaycha aahe, mhanun default Phase 1
  const [filter, setFilter] = useState('pending')
  const [category, setCategory] = useState('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    const [tasksRes, profilesRes] = await Promise.all([
      supabase.from('v_my_tasks')
        .select('*').eq('assigned_to', profile.id)
        .order('overdue_days', { ascending: false })
        .order('effective_date', { ascending: true })
        .limit(500),
      // Team RLS may return only own profile; that is fine — the
      // escalate_dissatisfied RPC assigns the advisor server-side.
      supabase.from('profiles').select('id,name,role,is_active,created_at'),
    ])
    setLoading(false)
    if (tasksRes.error) { setError(tasksRes.error.message); return }
    setError(''); setTasks(tasksRes.data || [])
    setProfiles(profilesRes.error ? [] : (profilesRes.data || []))
  }, [profile.id])
  useEffect(() => { load() }, [load])

  const today = todayISO()
  // Default: current month + current phase chach data. Pending pan tyach period cha.
  const periodTasks = useMemo(() => tasks.filter(t =>
    (year === 'all' || t.period_year === +year) &&
    (month === 'all' || t.period_month === +month) &&
    (phase === 'all' || t.phase === +phase)), [tasks, year, month, phase])
  const counts = useMemo(() => ({
    pending: periodTasks.filter(t => !isTaskClosed(t)).length,
    today: periodTasks.filter(t => !isTaskClosed(t) && t.effective_date <= today).length,
    overdue: periodTasks.filter(t => t.is_overdue).length,
    done_today: periodTasks.filter(t => isTaskClosed(t) && istDateISO(t.done_at) === today).length,
    completed: periodTasks.filter(t => isTaskClosed(t)).length
  }), [periodTasks, today])
  const categories = useMemo(() => [...new Set(periodTasks.map(t => t.category))], [periodTasks])
  const shown = periodTasks.filter(t => {
    if (filter === 'pending' && isTaskClosed(t)) return false
    if (filter === 'today' && (isTaskClosed(t) || t.effective_date > today)) return false
    if (filter === 'overdue' && !t.is_overdue) return false
    if (filter === 'done_today' && !(isTaskClosed(t) && istDateISO(t.done_at) === today)) return false
    if (filter === 'completed' && !isTaskClosed(t)) return false
    if (category !== 'all' && t.category !== category) return false
    if (search) {
      const s = search.toLowerCase()
      return [t.customer_name, t.jc_no, t.regn_no, t.customer_mobile, t.model_raw]
        .some(v => String(v || '').toLowerCase().includes(s))
    }
    return true
  })

  return (
    <section>
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-black">My Tasks</h2>
        <button className="chip min-h-[44px] bg-white" onClick={load}>↻ Refresh</button>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center sm:grid-cols-5">
        {FILTERS.map(([key, label]) => (
          <button key={key} onClick={() => setFilter(key)}
            className={`min-h-[44px] rounded-2xl p-2 ${filter === key ? 'bg-kblue text-white' : 'bg-white'}`}>
            <div className="text-xl font-black">{counts[key]}</div><div className="text-[11px] font-bold">{label}</div>
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <select className="min-h-[44px]" value={year} onChange={e => setYear(e.target.value)}>
          <option value="all">Year: All</option>
          {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <select className="min-h-[44px]" value={month} onChange={e => setMonth(e.target.value)}>
          <option value="all">Month: All</option>
          {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{new Date(2000, i).toLocaleString('en', { month: 'short' })}</option>)}
        </select>
        <select className="min-h-[44px]" value={phase} onChange={e => setPhase(e.target.value)}>
          <option value="all">Phase: All</option><option value="1">Phase 1 (1–15)</option><option value="2">Phase 2 (16–31)</option>
        </select>
      </div>
      <input className="mt-3" placeholder="Search: customer / JC / regn / mobile" value={search} onChange={e => setSearch(e.target.value)} />
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
        <button className={`chip ${category === 'all' ? 'bg-kred text-white border-kred' : 'bg-white'}`} onClick={() => setCategory('all')}>All</button>
        {categories.map(c => (
          <button key={c} className={`chip ${category === c ? 'bg-kred text-white border-kred' : 'bg-white'}`} onClick={() => setCategory(c)}>
            {CATEGORIES[c] || c}
          </button>
        ))}
      </div>
      {loading && <p className="mt-6 text-center font-semibold">Loading tasks…</p>}
      {error && <p className="mt-4 rounded-xl bg-red-50 p-3 font-semibold text-red-700">Error: {error}</p>}
      {!loading && shown.length === 0 && (
        <div className="mt-6 rounded-2xl bg-white p-6 text-center">
          <p className="text-lg font-bold">No tasks here 🎉</p>
          <p className="text-sm text-slate-500">Nothing in this filter.</p>
        </div>
      )}
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {shown.map(t => <TaskCard key={t.id + t.updated_at} task={t} onSaved={load} profiles={profiles} />)}
      </div>
    </section>
  )
}
