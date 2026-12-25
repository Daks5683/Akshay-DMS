import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { CATEGORIES, todayISO } from '../lib/helpers.js'
import TaskCard from '../components/TaskCard.jsx'

const FILTERS = [
  ['pending', 'Pending'], ['today', 'Today'], ['overdue', 'Overdue'], ['done_today', 'Done Today']
]
export default function TeamTasks({ profile }) {
  const [tasks, setTasks] = useState([])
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
    const { data, error } = await supabase.from('v_my_tasks')
      .select('*').eq('assigned_to', profile.id)
      .order('overdue_days', { ascending: false })
      .order('effective_date', { ascending: true })
      .limit(500)
    setLoading(false)
    if (error) { setError(error.message); return }
    setError(''); setTasks(data || [])
  }, [profile.id])
  useEffect(() => { load() }, [load])

  const today = todayISO()
  // Default: current month + current phase chach data. Pending pan tyach period cha.
  const periodTasks = useMemo(() => tasks.filter(t =>
    (year === 'all' || t.period_year === +year) &&
    (month === 'all' || t.period_month === +month) &&
    (phase === 'all' || t.phase === +phase)), [tasks, year, month, phase])
  const counts = useMemo(() => ({
    pending: periodTasks.filter(t => t.status !== 'done').length,
    today: periodTasks.filter(t => t.status !== 'done' && t.effective_date <= today).length,
    overdue: periodTasks.filter(t => t.is_overdue).length,
    done_today: periodTasks.filter(t => t.status === 'done' && t.done_at?.slice(0, 10) === today).length
  }), [periodTasks, today])
  const categories = useMemo(() => [...new Set(periodTasks.map(t => t.category))], [periodTasks])
  const shown = periodTasks.filter(t => {
    if (filter === 'pending' && t.status === 'done') return false
    if (filter === 'today' && (t.status === 'done' || t.effective_date > today)) return false
    if (filter === 'overdue' && !t.is_overdue) return false
    if (filter === 'done_today' && !(t.status === 'done' && t.done_at?.slice(0, 10) === today)) return false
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
        <h2 className="text-xl font-black">Maze Tasks</h2>
        <button className="chip bg-white" onClick={load}>↻ Refresh</button>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-2 text-center">
        {FILTERS.map(([key, label]) => (
          <button key={key} onClick={() => setFilter(key)}
            className={`rounded-2xl p-2 ${filter === key ? 'bg-kblue text-white' : 'bg-white'}`}>
            <div className="text-xl font-black">{counts[key]}</div><div className="text-[11px] font-bold">{label}</div>
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <select value={year} onChange={e => setYear(e.target.value)}>
          <option value="all">Year: Sagale</option>
          {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <select value={month} onChange={e => setMonth(e.target.value)}>
          <option value="all">Month: Sagale</option>
          {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{new Date(2000, i).toLocaleString('en', { month: 'short' })}</option>)}
        </select>
        <select value={phase} onChange={e => setPhase(e.target.value)}>
          <option value="all">Phase: Sagale</option><option value="1">Phase 1 (1–15)</option><option value="2">Phase 2 (16–31)</option>
        </select>
      </div>
      <input className="mt-3" placeholder="Search: customer / JC / regn / mobile" value={search} onChange={e => setSearch(e.target.value)} />
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
        <button className={`chip ${category === 'all' ? 'bg-kred text-white border-kred' : 'bg-white'}`} onClick={() => setCategory('all')}>Sagale</button>
        {categories.map(c => (
          <button key={c} className={`chip ${category === c ? 'bg-kred text-white border-kred' : 'bg-white'}`} onClick={() => setCategory(c)}>
            {CATEGORIES[c] || c}
          </button>
        ))}
      </div>
      {loading && <p className="mt-6 text-center font-semibold">Tasks load hotayet…</p>}
      {error && <p className="mt-4 rounded-xl bg-red-50 p-3 font-semibold text-red-700">Error: {error}</p>}
      {!loading && shown.length === 0 && (
        <div className="mt-6 rounded-2xl bg-white p-6 text-center">
          <p className="text-lg font-bold">Itke tasks nahit 🎉</p>
          <p className="text-sm text-slate-500">Ya filter madhe kahich nahi.</p>
        </div>
      )}
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {shown.map(t => <TaskCard key={t.id + t.updated_at} task={t} onSaved={load} />)}
      </div>
    </section>
  )
}
