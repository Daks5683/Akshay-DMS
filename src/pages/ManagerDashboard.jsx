import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { CATEGORIES, STATUSES, downloadCSV, todayISO } from '../lib/helpers.js'
import TaskCard from '../components/TaskCard.jsx'

const PAGE = 15
export default function ManagerDashboard({ profile }) {
  const now = new Date()
  const [year, setYear] = useState(String(now.getFullYear())); const [month, setMonth] = useState(String(now.getMonth() + 1)); const [phase, setPhase] = useState('1') // Phase 1 complete karaycha aahe, mhanun default Phase 1
  const [profiles, setProfiles] = useState([])
  const [userRows, setUserRows] = useState([]); const [catRows, setCatRows] = useState([])
  const [diss, setDiss] = useState(null); const [unassigned, setUnassigned] = useState([])
  const [tasks, setTasks] = useState([]); const [page, setPage] = useState(0); const [total, setTotal] = useState(0)
  const [search, setSearch] = useState(''); const [cat, setCat] = useState('all'); const [status, setStatus] = useState('pending')
  const [error, setError] = useState(''); const [msg, setMsg] = useState(''); const [loading, setLoading] = useState(true)
  const periodActive = year !== 'all' || month !== 'all' || phase !== 'all'

  const loadSummary = useCallback(async () => {
    const { data: profs } = await supabase.from('profiles').select('*').order('name')
    setProfiles(profs || [])
    // Dissatisfied view has period columns
    let dq = supabase.from('v_dissatisfied_metrics').select('*')
    if (year !== 'all') dq = dq.eq('period_year', +year)
    if (month !== 'all') dq = dq.eq('period_month', +month)
    if (phase !== 'all') dq = dq.eq('phase', +phase)
    const { data: drows } = await dq
    setDiss((drows || []).reduce((a, r) => ({
      total: a.total + +r.dissatisfied_total, attended: a.attended + +r.dissatisfied_attended,
      pending: a.pending + +r.dissatisfied_pending, overdue: a.overdue + +r.dissatisfied_overdue,
      closed: a.closed + +(r.dissatisfied_closed || 0)
    }), { total: 0, attended: 0, pending: 0, overdue: 0, closed: 0 }))

    if (!periodActive) {
      const [{ data: u }, { data: c }] = await Promise.all([
        supabase.from('v_user_progress').select('*'),
        supabase.from('v_category_progress').select('*')
      ])
      setUserRows((u || []).sort((a, b) => b.pending - a.pending))
      setCatRows(c || [])
    } else {
      // v_user_progress / v_category_progress madhe period columns nahit,
      // mhanun period filter asel tar tasks varun aggregate karto.
      let q = supabase.from('tasks').select('assigned_to,category,status,due_date,done_at').limit(10000)
      if (year !== 'all') q = q.eq('period_year', +year)
      if (month !== 'all') q = q.eq('period_month', +month)
      if (phase !== 'all') q = q.eq('phase', +phase)
      const { data } = await q
      const today = todayISO()
      const byUser = {}, byCat = {}
      for (const t of data || []) {
        const u = byUser[t.assigned_to] ||= { pending: 0, done: 0, overdue: 0, done_today: 0, total: 0 }
        const c = byCat[t.category] ||= { category: t.category, pending: 0, done: 0, overdue: 0 }
        for (const o of [u, c]) {
          if (t.status === 'done') o.done++; else { o.pending++; if (t.category !== 'zero_bill' && t.due_date && t.due_date < today) o.overdue++ }
        }
        u.total++; if (t.done_at?.slice(0, 10) === today) u.done_today++
      }
      setUserRows((profs || []).filter(p => p.is_active).map(p => {
        const u = byUser[p.id] || { pending: 0, done: 0, overdue: 0, done_today: 0, total: 0 }
        return { id: p.id, name: p.name, role: p.role, ...u, progress_pct: u.total ? Math.round(1000 * u.done / u.total) / 10 : 0 }
      }).sort((a, b) => b.pending - a.pending))
      setCatRows(Object.values(byCat))
    }
    let uq = supabase.from('v_my_tasks').select('*')
      .is('assigned_to', null).neq('status', 'done')
    if (year !== 'all') uq = uq.eq('period_year', +year)
    if (month !== 'all') uq = uq.eq('period_month', +month)
    if (phase !== 'all') uq = uq.eq('phase', +phase)
    const { data: un } = await uq.order('overdue_days', { ascending: false }).limit(100)
    setUnassigned(un || []); setLoading(false)
  }, [year, month, phase, periodActive])

  const loadTasks = useCallback(async () => {
    let q = supabase.from('v_my_tasks').select('*', { count: 'exact' })
      .order('overdue_days', { ascending: false }).order('effective_date', { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1)
    if (year !== 'all') q = q.eq('period_year', +year)
    if (month !== 'all') q = q.eq('period_month', +month)
    if (phase !== 'all') q = q.eq('phase', +phase)
    if (cat !== 'all') q = q.eq('category', cat)
    if (status === 'pending') q = q.neq('status', 'done')
    else if (status !== 'all') q = q.eq('status', status)
    if (search) q = q.or(`customer_name.ilike.%${search}%,jc_no.ilike.%${search}%,regn_no.ilike.%${search}%,customer_mobile.ilike.%${search}%`)
    const { data, count, error } = await q
    if (error) { setError(error.message); return }
    setError(''); setTasks(data || []); setTotal(count || 0)
  }, [page, cat, status, search, year, month, phase])

  useEffect(() => { loadSummary() }, [loadSummary])
  useEffect(() => { loadTasks() }, [loadTasks])

  async function reassign(task, userId) {
    const { error } = await supabase.from('tasks').update({ assigned_to: userId }).eq('id', task.id)
    if (error) { setMsg('Reassign zala nahi: ' + error.message); return }
    setMsg('Assign zala ✓'); loadSummary(); loadTasks()
  }
  async function backup() {
    const { data, error } = await supabase.from('tasks').select('*').order('created_at').limit(10000)
    if (error) { setMsg('Backup error: ' + error.message); return }
    downloadCSV(data || [], `kalamkar-tasks-backup-${todayISO()}.csv`)
    setMsg(`Backup download zala (${data?.length || 0} tasks) ✓`)
  }
  const kpi = useMemo(() => ({
    pending: userRows.reduce((a, r) => a + +r.pending, 0),
    overdue: userRows.reduce((a, r) => a + +r.overdue, 0),
    doneToday: userRows.reduce((a, r) => a + +r.done_today, 0)
  }), [userRows])

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-black">Manager Dashboard</h2>
        <button className="btn bg-kblue !py-2" onClick={backup}>⬇ Backup CSV</button>
      </div>
      {loading && <div className="grid grid-cols-3 gap-2 animate-pulse">{[1,2,3].map(i=><div key={i} className="rounded-2xl bg-slate-200 p-3 h-20" />)}</div>}
      {!loading && <>
      <div className="grid grid-cols-3 gap-2 md:grid-cols-4">
        <div className="rounded-2xl bg-white p-3 text-center shadow-sm border border-slate-200"><div className="text-3xl font-black">{kpi.pending}</div><div className="text-xs font-bold">Pending</div></div>
        <div className="rounded-2xl bg-red-50 p-3 text-center"><div className="text-2xl font-black text-red-700">{kpi.overdue}</div><div className="text-xs font-bold">Overdue</div></div>
        <div className="rounded-2xl bg-green-50 p-3 text-center"><div className="text-2xl font-black text-green-700">{kpi.doneToday}</div><div className="text-xs font-bold">Done Today</div></div>
        <button onClick={() => { setCat(cat === 'psf_dissatisfied' ? 'all' : 'psf_dissatisfied'); setPage(0) }} className="hidden rounded-2xl border border-red-200 bg-red-50 p-3 text-center md:block"><div className="text-2xl font-black text-[#C8102E]">{diss?.pending ?? 0}</div><div className="text-xs font-bold text-[#C8102E]">DS Pending</div></button>
      </div>
      {diss?.pending > 0 && <button onClick={() => { setCat(cat === 'psf_dissatisfied' ? 'all' : 'psf_dissatisfied'); setPage(0) }} className="flex w-full items-center justify-between rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs md:hidden"><span className="font-bold text-[#C8102E]">Dissatisfied: {diss.pending} pending · {diss.overdue} overdue</span><span className="font-semibold text-[#0F3D7A]">{cat === 'psf_dissatisfied' ? 'All dakhva' : 'Filter'}</span></button>}
      {unassigned.length > 0 && (
        <p className="rounded-2xl bg-red-600 p-3 font-bold text-white">⚠ {unassigned.length} Unassigned Tasks — khali assign kara</p>
      )}
      <div className="grid grid-cols-3 gap-2">
        <select value={year} onChange={e => { setYear(e.target.value); setPage(0) }}>
          <option value="all">Year: Sagale</option>
          {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <select value={month} onChange={e => { setMonth(e.target.value); setPage(0) }}>
          <option value="all">Month: Sagale</option>
          {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{new Date(2000, i).toLocaleString('en', { month: 'short' })}</option>)}
        </select>
        <select value={phase} onChange={e => { setPhase(e.target.value); setPage(0) }}>
          <option value="all">Phase: Sagale</option><option value="1">Phase 1 (1–15)</option><option value="2">Phase 2 (16–31)</option>
        </select>
      </div>
      </>}
      {msg && <p className="rounded-xl bg-blue-50 p-3 font-semibold text-blue-800">{msg}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 font-semibold text-red-700">{error}</p>}

      <div className="rounded-2xl bg-white p-3 shadow-sm overflow-x-auto">
        <h3 className="font-black mb-2">User-wise Progress</h3>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-slate-500"><th className="py-1">Nav</th><th>Pending</th><th>Overdue</th><th>Done</th><th className="hidden sm:table-cell">Done Today</th><th>Progress</th></tr></thead>
          <tbody>
            {userRows.map(r => (
              <tr key={r.id} className="border-t">
                <td className="py-2 font-semibold">{r.name}<span className="block text-xs font-normal text-slate-500">{r.role}</span></td>
                <td className="font-bold">{r.pending}</td>
                <td className={+r.overdue ? 'font-bold text-red-700' : ''}>{r.overdue}</td>
                <td>{r.done}</td><td className="hidden sm:table-cell">{r.done_today}</td>
                <td><div className="h-2 w-16 rounded bg-slate-200"><div className="h-2 rounded bg-green-600" style={{ width: `${Math.min(100, +r.progress_pct || 0)}%` }} /></div>{r.progress_pct}%</td>
              </tr>
            ))}
            {userRows.length === 0 && <tr><td colSpan="6" className="py-3 text-slate-500">Data nahi</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-2xl bg-white p-3 shadow-sm">
          <h3 className="font-black mb-2">Category-wise <span className="text-xs font-normal text-slate-500">(tap = filter)</span></h3>
          {catRows.sort((a, b) => b.pending - a.pending).map(r => (
            <button key={r.category} onClick={() => { setCat(cat === r.category ? 'all' : r.category); setPage(0) }} className={`w-full border-t py-2 text-left text-sm rounded-lg px-2 ${cat === r.category ? 'bg-blue-50 ring-1 ring-kblue' : ''}`}>
              <span className="flex justify-between"><span className="font-semibold">{CATEGORIES[r.category] || r.category}</span><span>Pending <b>{r.pending}</b> • <span className="text-red-700 font-bold">Overdue {r.overdue}</span> • Done {r.done}</span></span>
              <span className="mt-1 block h-2 rounded bg-slate-200"><span className="block h-2 rounded bg-kred" style={{ width: `${r.pending ? Math.round(100 * r.overdue / r.pending) : 0}%` }} /></span>
            </button>
          ))}
          {catRows.length === 0 && <p className="text-sm text-slate-500">Data nahi</p>}
        </div>
        <div className="rounded-2xl bg-white p-3 shadow-sm">
          <h3 className="font-black mb-2">Dissatisfied Customers</h3>
          {diss ? (
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-slate-50 p-3"><div className="text-2xl font-black">{diss.total}</div><div className="text-xs font-bold">Total</div></div>
              <div className="rounded-xl bg-green-50 p-3"><div className="text-2xl font-black text-green-700">{diss.attended}</div><div className="text-xs font-bold">Attended ✓</div></div>
              <div className="rounded-xl bg-amber-50 p-3"><div className="text-2xl font-black text-amber-700">{diss.pending}</div><div className="text-xs font-bold">Pending</div></div>
              <div className="rounded-xl bg-red-50 p-3"><div className="text-2xl font-black text-red-700">{diss.overdue}</div><div className="text-xs font-bold">Overdue</div></div>
              <div className="rounded-xl bg-blue-50 p-3"><div className="text-2xl font-black text-blue-700">{diss.closed}</div><div className="text-xs font-bold">Closed ✓</div></div>
            </div>
          ) : <p className="text-sm text-slate-500">Load hotay…</p>}
        </div>
      </div>

      {unassigned.length > 0 && (
        <div>
          <h3 className="font-black text-red-700">Unassigned Tasks ({unassigned.length})</h3>
          <div className="mt-2 grid gap-3 md:grid-cols-2">
            {unassigned.map(t => <TaskCard key={t.id} task={t} profiles={profiles} onReassign={reassign} onSaved={() => { loadSummary(); loadTasks() }} />)}
          </div>
        </div>
      )}

      <div>
        <h3 className="font-black">Tasks ({total}) <span className="text-sm text-slate-500">— current month + phase default</span></h3>
        <input className="mt-2" placeholder="Search customer / JC / regn / mobile" value={search}
          onChange={e => { setSearch(e.target.value); setPage(0) }} />
        <div className="mt-2 grid grid-cols-2 gap-2">
          <select value={cat} onChange={e => { setCat(e.target.value); setPage(0) }}>
            <option value="all">Category: Sagale</option>
            {Object.entries(CATEGORIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select value={status} onChange={e => { setStatus(e.target.value); setPage(0) }}>
            <option value="pending">Status: Pending</option>
            <option value="all">Status: Sagale</option>
            {Object.entries(STATUSES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {tasks.map(t => <TaskCard key={t.id + t.updated_at} task={t} profiles={profiles} onReassign={reassign} onSaved={() => { loadSummary(); loadTasks() }} />)}
        </div>
        {tasks.length === 0 && <p className="mt-4 rounded-2xl bg-white p-5 text-center font-semibold">Tasks nahit</p>}
        <div className="mt-3 flex items-center justify-between">
          <button className="btn bg-slate-700 !py-2" disabled={page === 0} onClick={() => setPage(p => p - 1)}>← Mage</button>
          <span className="text-sm font-bold">Page {page + 1} / {Math.max(1, Math.ceil(total / PAGE))}</span>
          <button className="btn bg-slate-700 !py-2" disabled={(page + 1) * PAGE >= total} onClick={() => setPage(p => p + 1)}>Pudhe →</button>
        </div>
      </div>
    </section>
  )
}
