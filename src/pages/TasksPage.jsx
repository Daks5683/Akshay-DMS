import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { supabase } from '../lib/supabase.js'
import {
  STATUSES, CATEGORY_ORDER, downloadCSV, todayISO, waLink, istDateISO,
  isTaskClosed, isTaskOverdue, isDueToday, categoryLabel, escalateDissatisfied,
} from '../lib/helpers.js'
import PeriodControls from '../components/PeriodControls.jsx'

const PAGE_SIZE = 15
const statusOptions = Object.entries(STATUSES).map(([value, label]) => ({ value, label }))
const fmtShort = (s) => { const iso = istDateISO(s); return !iso ? '-' : new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) }

// Manager task list. Completed view = this page with initialCategory 'completed'.
export default function TasksPage({ profile, period, setPeriod, initialCategory = 'all', initialStatus = 'all' }) {
  const today = useMemo(() => todayISO(), [])
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState(initialCategory)
  const [statusFilter, setStatusFilter] = useState(initialStatus)
  const [expandedId, setExpandedId] = useState(null)
  const [page, setPage] = useState(1)
  const [tasks, setTasks] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState(null)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [drafts, setDrafts] = useState({})
  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2500) }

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
        supabase.from('profiles').select('id,name,role,mobile,is_active,created_at').order('name', { ascending: true }),
      ])
      if (tasksRes.error) throw tasksRes.error
      setTasks(tasksRes.data || [])
      if (!usersRes.error) setUsers(usersRes.data || [])
    } catch (e) { setError(e?.message || 'Unable to load tasks.') }
    finally { setLoading(false) }
  }, [period.year, period.month, period.phase])

  useEffect(() => { fetchData() }, [fetchData])
  useEffect(() => { setPage(1) }, [categoryFilter, statusFilter, search, period])

  const userMap = useMemo(() => Object.fromEntries(users.map(u => [u.id, u.name || u.mobile || 'Staff'])), [users])
  const getUserName = useCallback((id) => !id ? 'Unassigned' : (userMap[id] || 'Team Member'), [userMap])

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase()
    return tasks.filter(t => {
      const closed = isTaskClosed(t)
      if (categoryFilter === 'completed') { if (!closed) return false }
      else if (categoryFilter !== 'all') { if (closed || (t.category || 'other') !== categoryFilter) return false }
      if (statusFilter === 'overdue') { if (!isTaskOverdue(t, today)) return false }
      else if (statusFilter === 'due_today') { if (!isDueToday(t, today)) return false }
      else if (statusFilter !== 'all' && t.status !== statusFilter) return false
      if (q) {
        const hay = [t.customer_name, t.customer_mobile, t.regn_no, t.model_group, t.model_raw, t.jc_no, t.remark, getUserName(t.assigned_to)]
          .filter(Boolean).join(' ').toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [tasks, categoryFilter, statusFilter, search, today, getUserName])

  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paginated = filteredTasks.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const toggleExpand = (task) => {
    if (expandedId === task.id) { setExpandedId(null); return }
    setExpandedId(task.id)
    setDrafts(p => ({ ...p, [task.id]: {
      status: task.status || 'pending',
      remark: task.remark || '',
      next_followup_date: (task.next_followup_date || '').slice(0, 10),
      assigned_to: task.assigned_to || '',
    } }))
  }
  const updateDraft = (id, f, v) => setDrafts(p => ({ ...p, [id]: { ...(p[id] || {}), [f]: v } }))

  const handleSave = async (task) => {
    const d = drafts[task.id]; if (!d) return
    setSavingId(task.id)
    try {
      const updates = { status: d.status, remark: d.remark || null,
        next_followup_date: d.next_followup_date || null, assigned_to: d.assigned_to || null }
      const { error: e } = await supabase.from('tasks').update(updates).eq('id', task.id)
      if (e) throw e
      setTasks(prev => prev.map(t => t.id === task.id ? { ...t, ...updates } : t))
      showToast('Task updated successfully'); setExpandedId(null)
    } catch (e) { showToast(e?.message || 'Failed to save task') }
    finally { setSavingId(null) }
  }

  const cceAction = async (task, draft, dissatisfied) => {
    try {
      if (dissatisfied) {
        const res = await escalateDissatisfied(supabase, task, draft.remark || '', users)
        showToast(res.advisorAssigned
          ? 'Dissatisfied — sent to Service Advisor'
          : 'Dissatisfied recorded — Manager will assign to Service Advisor')
      } else {
        const { error: e } = await supabase.from('tasks')
          .update({ status: 'done', remark: ('Satisfied: ' + (draft.remark || '')).trim() })
          .eq('id', task.id)
        if (e) throw e
        showToast('Satisfied — Closed')
      }
      setExpandedId(null); fetchData()
    } catch (e) { showToast(e?.message || 'Action failed. Please try again.') }
  }

  const exportCSV = () => downloadCSV(filteredTasks.map(t => ({
    Customer: t.customer_name || '', Mobile: t.customer_mobile || '', Vehicle: t.regn_no || '',
    Model: t.model_group || t.model_raw || '', JC: t.jc_no || '',
    Category: categoryLabel(t.category || 'other'), Status: t.status || '',
    AssignedTo: getUserName(t.assigned_to), DueDate: (t.due_date || '').slice(0, 10),
    CustomerVoice: t.remark || '',
  })), `kalamkar-tasks-${period.year}-${period.month}-${period.phase}.csv`)

  const title = statusFilter === 'due_today' ? 'Due Today Tasks'
    : categoryFilter === 'completed' ? 'Completed Tasks'
    : categoryFilter === 'all' ? 'All Tasks' : categoryLabel(categoryFilter)

  return (
    <div className="space-y-4">
      {toast && <div className="fixed top-4 right-4 z-50 bg-[#0F172A] text-white text-sm font-medium px-4 py-2.5 rounded-xl shadow-lg">{toast}</div>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PeriodControls period={period} setPeriod={setPeriod} />
        <div className="flex gap-2">
          <button onClick={exportCSV} className="inline-flex min-h-[44px] items-center justify-center px-4 py-2 text-xs font-semibold rounded-lg border border-indigo-200 bg-indigo-50 text-[#3730A3]">Export CSV</button>
          <button onClick={fetchData} className="inline-flex min-h-[44px] items-center justify-center px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700">Refresh</button>
        </div>
      </div>
      {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center gap-2.5 justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold">{title}</h2>
            <span className="text-xs font-semibold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{filteredTasks.length}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, phone, vehicle..."
              className="!w-full min-h-[44px] sm:!w-52 text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2" />
            <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} className="!w-auto min-h-[44px] text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2">
              <option value="all">All Categories</option>
              <option value="completed">Completed Tasks</option>
              {CATEGORY_ORDER.map(c => <option key={c} value={c}>{categoryLabel(c)}</option>)}
            </select>
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="!w-auto min-h-[44px] text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2">
              <option value="all">All Statuses</option>
              <option value="overdue">Overdue Only</option>
              <option value="due_today">Due Today</option>
              {statusOptions.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {loading && tasks.length === 0
            ? <div className="p-8 text-center text-sm text-slate-500">Loading tasks…</div>
            : paginated.length === 0
            ? <div className="p-8 text-center text-sm text-slate-500">No tasks match the selected filters.</div>
            : paginated.map(task => {
              const expanded = expandedId === task.id
              const closed = isTaskClosed(task)
              const overdue = isTaskOverdue(task, today)
              const phone = task.customer_mobile || ''
              const draft = drafts[task.id] || {}
              return (
                <div key={task.id} className={overdue ? 'bg-red-50/20' : 'bg-white'}>
                  <button type="button" onClick={() => toggleExpand(task)} className="w-full text-left px-4 py-3 hover:bg-slate-50 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold truncate">{task.customer_name || 'Unknown Customer'}</span>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{categoryLabel(task.category || 'other')}</span>
                        {overdue && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-[#DC2626]">OVERDUE</span>}
                        {closed && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-[#059669]">CLOSED</span>}
                      </div>
                      <div className="mt-1 flex items-center gap-3 text-xs text-slate-500 flex-wrap">
                        <span>{task.regn_no || 'No Reg'} • {task.model_group || task.model_raw || 'TVS'} • JC {task.jc_no || '-'}</span>
                        {phone && <span>{phone}</span>}
                        <span>Assigned: <strong className="text-slate-700">{getUserName(task.assigned_to)}</strong></span>
                        {closed
                          ? <span className="text-emerald-700">Done on {fmtShort(task.done_at)}</span>
                          : <span>Due: {fmtShort(task.next_followup_date || task.due_date)}</span>}
                      </div>
                      {task.remark && <p className="mt-1 text-xs text-slate-600 line-clamp-1">Voice: {task.remark}</p>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="hidden sm:inline-block text-xs font-semibold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg">{STATUSES[task.status] || task.status || 'Pending'}</span>
                      <span className="text-slate-400 text-xs">{expanded ? '▲' : '▼'}</span>
                    </div>
                  </button>
                  {expanded && (
                    <div className="px-4 pb-4 pt-2 bg-slate-50 border-t border-slate-100 space-y-3">
                      {phone && (
                        <div className="flex gap-2">
                          <a href={`tel:${phone}`} className="inline-flex min-h-[44px] items-center justify-center px-4 py-1.5 rounded-lg bg-[#3730A3] text-white text-xs font-semibold">Call</a>
                          <a href={waLink(task)} target="_blank" rel="noreferrer"
                            className="inline-flex min-h-[44px] items-center justify-center px-4 py-1.5 rounded-lg bg-[#059669] text-white text-xs font-semibold">WhatsApp</a>
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div><label className="block text-[11px] font-semibold text-slate-600 mb-1">Status</label>
                          <select value={draft.status || 'pending'} onChange={e => updateDraft(task.id, 'status', e.target.value)}
                            className="min-h-[44px] text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-2">
                            {statusOptions.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                          </select></div>
                        <div><label className="block text-[11px] font-semibold text-slate-600 mb-1">Next Follow-up Date</label>
                          <input type="date" value={draft.next_followup_date || ''} onChange={e => updateDraft(task.id, 'next_followup_date', e.target.value)}
                            className="min-h-[44px] text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-2" /></div>
                        <div><label className="block text-[11px] font-semibold text-slate-600 mb-1">Assign To</label>
                          <select value={draft.assigned_to || ''} onChange={e => updateDraft(task.id, 'assigned_to', e.target.value)}
                            className="min-h-[44px] text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-2">
                            <option value="">Unassigned</option>
                            {users.map(u => <option key={u.id} value={u.id}>{u.name || u.mobile} ({u.role || 'Staff'})</option>)}
                          </select></div>
                      </div>
                      <div><label className="block text-[11px] font-semibold text-slate-600 mb-1">Customer Voice / Remark</label>
                        <textarea rows={2} value={draft.remark || ''} onChange={e => updateDraft(task.id, 'remark', e.target.value)}
                          placeholder="Enter customer voice or action taken..."
                          className="text-xs bg-white border border-slate-300 rounded-lg px-3 py-2" /></div>
                      {task.category === 'psf_not_contacted' && (
                        <div className="grid grid-cols-2 gap-2">
                          <button type="button" className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white" onClick={() => cceAction(task, draft, false)}>✓ Satisfied</button>
                          <button type="button" className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white" onClick={() => cceAction(task, draft, true)}>✗ Dissatisfied → SA</button>
                        </div>
                      )}
                      <div className="flex justify-end gap-2">
                        <button onClick={() => setExpandedId(null)} className="inline-flex min-h-[44px] items-center justify-center px-4 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">Cancel</button>
                        <button disabled={savingId === task.id} onClick={() => handleSave(task)}
                          className="inline-flex min-h-[44px] items-center justify-center px-5 py-1.5 text-xs font-semibold rounded-lg bg-[#3730A3] text-white disabled:opacity-50">
                          {savingId === task.id ? 'Saving...' : 'Save Update'}</button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
        </div>

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
            <span className="text-xs text-slate-500">Page {safePage} of {totalPages} ({filteredTasks.length} tasks)</span>
            <div className="flex gap-2">
              <button disabled={safePage <= 1} onClick={() => setPage(p => Math.max(1, p - 1))} className="inline-flex min-h-[44px] items-center justify-center px-4 py-1 text-xs font-semibold rounded-lg border border-slate-300 bg-white disabled:opacity-40">Previous</button>
              <button disabled={safePage >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))} className="inline-flex min-h-[44px] items-center justify-center px-4 py-1 text-xs font-semibold rounded-lg border border-slate-300 bg-white disabled:opacity-40">Next</button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
