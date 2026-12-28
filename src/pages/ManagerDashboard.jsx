import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../lib/supabase.js';
import { CATEGORIES, STATUSES, downloadCSV, todayISO, waLink } from '../lib/helpers.js';

const PAGE_SIZE = 15;
const CATEGORY_ORDER = ['psf_not_contacted','psf_dissatisfied','not_invoiced','open_jc','zero_bill','appointment_followup','paid_due','free_due','repeat_job','other'];
const CATEGORY_META = {
  appointment_followup: { label: 'Appointment Follow-up', accent: 'border-indigo-200 bg-indigo-50/40 text-indigo-700', dot: 'bg-indigo-600' },
  psf_not_contacted: { label: 'PSF Call Pending', accent: 'border-sky-200 bg-sky-50/40 text-sky-700', dot: 'bg-sky-600' },
  psf_dissatisfied: { label: 'Dissatisfied — SA Attend', accent: 'border-red-200 bg-red-50/40 text-red-700', dot: 'bg-red-600' },
  not_invoiced: { label: 'JC Not Invoiced', accent: 'border-amber-200 bg-amber-50/40 text-amber-700', dot: 'bg-amber-600' },
  open_jc: { label: 'Open JC — Not Closed', accent: 'border-orange-200 bg-orange-50/40 text-orange-700', dot: 'bg-orange-600' },
  zero_bill: { label: 'Zero Parts Billing (Review)', accent: 'border-slate-200 bg-slate-100/70 text-slate-700', dot: 'bg-slate-500' },
  paid_due: { label: 'Paid Service Due', accent: 'border-teal-200 bg-teal-50/40 text-teal-700', dot: 'bg-teal-600' },
  free_due: { label: 'Free Service Due', accent: 'border-cyan-200 bg-cyan-50/40 text-cyan-700', dot: 'bg-cyan-600' },
  repeat_job: { label: 'Repeat Job', accent: 'border-rose-200 bg-rose-50/40 text-rose-700', dot: 'bg-rose-600' },
  other: { label: 'Other', accent: 'border-slate-200 bg-slate-50 text-slate-600', dot: 'bg-slate-400' },
};
const isTaskClosed = (t) => t?.status === 'done' || t?.status === 'not_interested';
const isTaskOverdue = (t, today) => {
  if (isTaskClosed(t) || t?.category === 'zero_bill') return false;
  const due = (t?.next_followup_date || t?.due_date || '').slice(0, 10);
  return Boolean(due && due < today);
};
const isDoneToday = (t, today) => isTaskClosed(t) && (t?.done_at || '').slice(0, 10) === today;
const getCategoryLabel = (key) => CATEGORY_META[key]?.label || CATEGORIES[key] || key;
const statusOptions = Object.entries(STATUSES).map(([value, label]) => ({ value, label }));
const fmtShort = (s) => !s ? '-' : new Date(s).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function Skeleton() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] p-4 lg:p-6 animate-pulse">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="h-16 bg-white rounded-2xl border border-slate-200" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[0,1,2,3].map(i => <div key={i} className="h-24 bg-white rounded-2xl border border-slate-200" />)}</div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">{[0,1,2,3,4,5].map(i => <div key={i} className="h-24 bg-white rounded-2xl border border-slate-200" />)}</div>
        <div className="h-52 bg-white rounded-2xl border border-slate-200" />
      </div>
    </div>
  );
}

export default function ManagerDashboard({ profile }) {
  const today = useMemo(() => todayISO(), []);
  const now = useMemo(() => new Date(), []);
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [phase, setPhase] = useState('phase1');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('none');
  const [statusFilter, setStatusFilter] = useState('all');
  const [mobileTab, setMobileTab] = useState('overview');
  const [expandedId, setExpandedId] = useState(null);
  const [page, setPage] = useState(1);
  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [drafts, setDrafts] = useState({});
  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2500); };

  const fetchData = useCallback(async () => {
    setLoading(true); setError('');
    try {
      let q = supabase.from('tasks').select('*')
        .eq('period_year', year).eq('period_month', month)
        .order('due_date', { ascending: true, nullsFirst: false }).limit(10000);
      if (phase === 'phase1') q = q.eq('phase', 1);
      if (phase === 'phase2') q = q.eq('phase', 2);
      const [tasksRes, usersRes] = await Promise.all([
        q,
        supabase.from('profiles').select('id,name,role,mobile').order('name', { ascending: true }),
      ]);
      if (tasksRes.error) throw tasksRes.error;
      setTasks(tasksRes.data || []);
      if (!usersRes.error) setUsers(usersRes.data || []);
    } catch (e) { setError(e?.message || 'Unable to load dashboard data.'); }
    finally { setLoading(false); }
  }, [year, month, phase]);

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => { setPage(1); }, [categoryFilter, statusFilter, search, year, month, phase]);

  const userMap = useMemo(() => Object.fromEntries(users.map(u => [u.id, u.name || u.mobile || 'Staff'])), [users]);
  const getUserName = useCallback((id) => !id ? 'Unassigned' : (userMap[id] || 'Team Member'), [userMap]);

  const metrics = useMemo(() => {
    let pending = 0, overdue = 0, doneToday = 0, completedTotal = 0, dsPending = 0;
    const categoryPending = Object.fromEntries(CATEGORY_ORDER.map(c => [c, 0]));
    tasks.forEach(t => {
      if (isTaskClosed(t)) { completedTotal++; if (isDoneToday(t, today)) doneToday++; }
      else {
        pending++;
        if (isTaskOverdue(t, today)) overdue++;
        categoryPending[CATEGORY_ORDER.includes(t.category) ? t.category : 'other']++;
        if (t.category === 'psf_dissatisfied') dsPending++;
      }
    });
    const total = tasks.length;
    return { pending, overdue, doneToday, completedTotal, total, dsPending, categoryPending,
      phaseCompletePct: total ? Math.round(completedTotal / total * 100) : 0 };
  }, [tasks, today]);

  const userProgress = useMemo(() => {
    const stats = {};
    tasks.forEach(t => {
      const key = t.assigned_to || 'unassigned';
      stats[key] ||= { id: key, name: key === 'unassigned' ? 'Unassigned' : getUserName(key), pending: 0, overdue: 0, completed: 0, total: 0 };
      stats[key].total++;
      if (isTaskClosed(t)) stats[key].completed++;
      else { stats[key].pending++; if (isTaskOverdue(t, today)) stats[key].overdue++; }
    });
    return Object.values(stats)
      .map(u => ({ ...u, pct: u.total ? Math.round(u.completed / u.total * 100) : 0 }))
      .sort((a, b) => b.overdue - a.overdue || b.pending - a.pending);
  }, [tasks, today, getUserName]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter(t => {
      const closed = isTaskClosed(t);
      if (categoryFilter === 'completed') { if (!closed) return false; }
      else if (categoryFilter !== 'all') { if (closed || (t.category || 'other') !== categoryFilter) return false; }
      if (statusFilter === 'overdue') { if (!isTaskOverdue(t, today)) return false; }
      else if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (q) {
        const hay = [t.customer_name, t.customer_mobile, t.regn_no, t.model_group, t.model_raw, t.jc_no, t.remark, getUserName(t.assigned_to)]
          .filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, categoryFilter, statusFilter, search, today, getUserName]);

  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filteredTasks.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const toggleExpand = (task) => {
    if (expandedId === task.id) { setExpandedId(null); return; }
    setExpandedId(task.id);
    setDrafts(p => ({ ...p, [task.id]: {
      status: task.status || 'pending',
      remark: task.remark || '',
      next_followup_date: (task.next_followup_date || '').slice(0, 10),
      assigned_to: task.assigned_to || '',
    } }));
  };
  const updateDraft = (id, f, v) => setDrafts(p => ({ ...p, [id]: { ...(p[id] || {}), [f]: v } }));

  const handleSave = async (task) => {
    const d = drafts[task.id]; if (!d) return;
    setSavingId(task.id);
    try {
      const updates = { status: d.status, remark: d.remark || null,
        next_followup_date: d.next_followup_date || null, assigned_to: d.assigned_to || null };
      const { error: e } = await supabase.from('tasks').update(updates).eq('id', task.id);
      if (e) throw e;
      setTasks(prev => prev.map(t => t.id === task.id ? { ...t, ...updates } : t));
      showToast('Task updated successfully'); setExpandedId(null);
    } catch (e) { showToast(e?.message || 'Failed to save task'); }
    finally { setSavingId(null); }
  };

  const exportCSV = () => downloadCSV(filteredTasks.map(t => ({
    Customer: t.customer_name || '', Mobile: t.customer_mobile || '', Vehicle: t.regn_no || '',
    Model: t.model_group || t.model_raw || '', JC: t.jc_no || '',
    Category: getCategoryLabel(t.category || 'other'), Status: t.status || '',
    AssignedTo: getUserName(t.assigned_to), DueDate: (t.due_date || '').slice(0, 10),
    CustomerVoice: t.remark || '',
  })), `kalamkar-tasks-${year}-${month}-${phase}.csv`);

  const cardClick = (key) => {
    setCategoryFilter(prev => prev === key ? 'all' : key);
    setMobileTab(key === 'completed' ? 'completed' : 'tasks');
    document.getElementById('task-list-section')?.scrollIntoView({ behavior: 'smooth' });
  };

  if (loading && tasks.length === 0) return <Skeleton />;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] pb-24 lg:pb-10">
      {toast && <div className="fixed top-4 right-4 z-50 bg-[#0F172A] text-white text-sm font-medium px-4 py-2.5 rounded-xl shadow-lg">{toast}</div>}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 lg:px-6 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h1 className="text-base lg:text-lg font-bold tracking-tight">Kalamkar Motors — Service Manager</h1>
            <p className="text-xs text-slate-500">Phursungi TVS Workshop • Welcome, {profile?.name || 'Manager'}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={year} onChange={e => setYear(Number(e.target.value))} className="!w-auto text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
              {[2025,2026,2027].map(y => <option key={y} value={y}>{y}</option>)}
            </select>
            <select value={month} onChange={e => setMonth(Number(e.target.value))} className="!w-auto text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
            <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              {[['phase1','Phase 1 (1-15)'],['phase2','Phase 2 (16-31)'],['all','Full Month']].map(([id, label]) => (
                <button key={id} onClick={() => setPhase(id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md ${phase === id ? 'bg-[#3730A3] text-white shadow-sm' : 'text-slate-600'}`}>{label}</button>
              ))}
            </div>
            <button onClick={exportCSV} className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-indigo-200 bg-indigo-50 text-[#3730A3]">Export CSV</button>
            <button onClick={fetchData} className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700">Refresh</button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 lg:px-6 pt-5 space-y-6">
        {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}

        <section >
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500 uppercase">Pending Tasks</p>
              <p className="mt-2 text-3xl font-extrabold">{metrics.pending}</p>
              <p className="mt-1 text-xs text-slate-500">Out of {metrics.total} total</p>
            </div>
            <button onClick={() => { setCategoryFilter('all'); setStatusFilter(statusFilter === 'overdue' ? 'all' : 'overdue'); setMobileTab('tasks'); }}
              className="text-left bg-white rounded-2xl border border-red-200 p-4 shadow-sm">
              <p className="text-xs font-semibold text-[#DC2626] uppercase">Overdue</p>
              <p className="mt-2 text-3xl font-extrabold text-[#DC2626]">{metrics.overdue}</p>
              <p className="mt-1 text-xs text-red-600/80">Needs immediate action</p>
            </button>
            <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-sm">
              <p className="text-xs font-semibold text-[#059669] uppercase">Done Today</p>
              <p className="mt-2 text-3xl font-extrabold text-[#059669]">{metrics.doneToday}</p>
              <p className="mt-1 text-xs text-emerald-700/80">Phase: {metrics.phaseCompletePct}% complete</p>
            </div>
            <button onClick={() => cardClick('psf_dissatisfied')} className="text-left bg-white rounded-2xl border border-rose-200 p-4 shadow-sm">
              <p className="text-xs font-semibold text-rose-700 uppercase">DS Pending</p>
              <p className="mt-2 text-3xl font-extrabold text-[#DC2626]">{metrics.dsPending}</p>
              <p className="mt-1 text-xs text-slate-500">Dissatisfied escalations</p>
            </button>
          </div>
        </section>

        <section >
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-800">Task Categories (Pending)</h2>
            {categoryFilter !== 'all' && <button onClick={() => setCategoryFilter('all')} className="text-xs font-semibold text-[#3730A3]">Clear Filter</button>}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {CATEGORY_ORDER.filter(k => metrics.categoryPending[k] > 0 || ['psf_not_contacted','psf_dissatisfied','not_invoiced','open_jc','zero_bill'].includes(k)).map(key => {
              const meta = CATEGORY_META[key]; const active = categoryFilter === key;
              return (
                <button key={key} onClick={() => cardClick(key)}
                  className={`text-left p-3.5 rounded-2xl border shadow-sm ${active ? 'ring-2 ring-[#3730A3] border-[#3730A3] bg-indigo-50/40' : `bg-white ${meta.accent}`}`}>
                  <div className="flex items-center gap-1.5"><span className={`w-2 h-2 rounded-full ${meta.dot}`} />
                    <span className="text-[11px] font-semibold truncate">{meta.label}</span></div>
                  <p className="mt-2 text-2xl font-extrabold text-[#0F172A]">{metrics.categoryPending[key] || 0}</p>
                  {key === 'zero_bill' && <span className="text-[10px] font-medium text-slate-500">Review only</span>}
                </button>
              );
            })}
            <button onClick={() => cardClick('completed')}
              className={`text-left p-3.5 rounded-2xl border shadow-sm ${categoryFilter === 'completed' ? 'ring-2 ring-[#059669] border-[#059669] bg-emerald-50' : 'bg-emerald-50/60 border-emerald-200'}`}>
              <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-[#059669]" />
                <span className="text-[11px] font-semibold text-emerald-800">Completed</span></div>
              <p className="mt-2 text-2xl font-extrabold text-[#059669]">{metrics.completedTotal}</p>
              <span className="text-[10px] font-semibold text-emerald-700">{metrics.phaseCompletePct}% of phase • Today: {metrics.doneToday}</span>
            </button>
          </div>
        </section>

        <section >
          <div className="bg-white rounded-2xl border border-slate-200 p-4 lg:p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold text-slate-800">Team Progress (Who is Behind)</h2>
              <span className="text-xs text-slate-500">{userProgress.length} members</span>
            </div>
            {userProgress.length === 0 ? <p className="text-xs text-slate-500">No assigned tasks for this period.</p> : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {userProgress.map(u => {
                  const behind = u.overdue > 0;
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
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {categoryFilter !== 'none' && (
        <section id="task-list-section">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center gap-2.5 justify-between">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold">{categoryFilter === 'completed' ? 'Completed Tasks' : categoryFilter === 'all' ? 'All Tasks' : getCategoryLabel(categoryFilter)}</h2>
                <span className="text-xs font-semibold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{filteredTasks.length}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, phone, vehicle..."
                  className="!w-full sm:!w-52 text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5" />
                <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} className="!w-auto text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                  <option value="all">All Categories</option>
                  <option value="completed">Completed Tasks</option>
                  {CATEGORY_ORDER.map(c => <option key={c} value={c}>{getCategoryLabel(c)}</option>)}
                </select>
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="!w-auto text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                  <option value="all">All Statuses</option>
                  <option value="overdue">Overdue Only</option>
                  {statusOptions.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {paginated.length === 0 ? <div className="p-8 text-center text-sm text-slate-500">No tasks match the selected filters.</div> :
              paginated.map(task => {
                const expanded = expandedId === task.id;
                const closed = isTaskClosed(task);
                const overdue = isTaskOverdue(task, today);
                const phone = task.customer_mobile || '';
                const draft = drafts[task.id] || {};
                return (
                  <div key={task.id} className={overdue ? 'bg-red-50/20' : 'bg-white'}>
                    <button type="button" onClick={() => toggleExpand(task)} className="w-full text-left px-4 py-3 hover:bg-slate-50 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold truncate">{task.customer_name || 'Unknown Customer'}</span>
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{getCategoryLabel(task.category || 'other')}</span>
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
                            <a href={`tel:${phone}`} className="px-3 py-1.5 rounded-lg bg-[#3730A3] text-white text-xs font-semibold">Call</a>
                            <a href={waLink(task)} target="_blank" rel="noreferrer"
                              className="px-3 py-1.5 rounded-lg bg-[#059669] text-white text-xs font-semibold">WhatsApp</a>
                          </div>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div><label className="block text-[11px] font-semibold text-slate-600 mb-1">Status</label>
                            <select value={draft.status || 'pending'} onChange={e => updateDraft(task.id, 'status', e.target.value)}
                              className="text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-2">
                              {statusOptions.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                            </select></div>
                          <div><label className="block text-[11px] font-semibold text-slate-600 mb-1">Next Follow-up Date</label>
                            <input type="date" value={draft.next_followup_date || ''} onChange={e => updateDraft(task.id, 'next_followup_date', e.target.value)}
                              className="text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-2" /></div>
                          <div><label className="block text-[11px] font-semibold text-slate-600 mb-1">Assign To</label>
                            <select value={draft.assigned_to || ''} onChange={e => updateDraft(task.id, 'assigned_to', e.target.value)}
                              className="text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-2">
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
                            <button type="button" className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white" onClick={async () => { const { error } = await supabase.from('tasks').update({ status: 'done', remark: ('Satisfied: ' + (draft.remark || '')).trim() }).eq('id', task.id); if (!error) { showToast('Satisfied — Closed'); fetchData(); } }}>✓ Satisfied</button>
                            <button type="button" className="rounded-lg bg-[#DC2626] px-3 py-2 text-xs font-semibold text-white" onClick={async () => { const sa = users.find(u => u.role === 'service_advisor'); const upd = { category: 'psf_dissatisfied', status: 'pending', remark: ('Dissatisfied — Customer Voice: ' + (draft.remark || '')).trim() }; if (sa) upd.assigned_to = sa.id; const { error } = await supabase.from('tasks').update(upd).eq('id', task.id); if (!error) { showToast('Dissatisfied — sent to Service Advisor'); fetchData(); } }}>✗ Dissatisfied → SA</button>
                          </div>
                        )}
                        <div className="flex justify-end gap-2">
                          <button onClick={() => setExpandedId(null)} className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white">Cancel</button>
                          <button disabled={savingId === task.id} onClick={() => handleSave(task)}
                            className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#3730A3] text-white disabled:opacity-50">
                            {savingId === task.id ? 'Saving...' : 'Save Update'}</button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
                <span className="text-xs text-slate-500">Page {safePage} of {totalPages} ({filteredTasks.length} tasks)</span>
                <div className="flex gap-2">
                  <button disabled={safePage <= 1} onClick={() => setPage(p => Math.max(1, p - 1))} className="px-3 py-1 text-xs font-semibold rounded-lg border border-slate-300 bg-white disabled:opacity-40">Previous</button>
                  <button disabled={safePage >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))} className="px-3 py-1 text-xs font-semibold rounded-lg border border-slate-300 bg-white disabled:opacity-40">Next</button>
                </div>
              </div>
            )}
          </div>
        </section>
        )}
      </main>

    </div>
  );
}
