export const CATEGORIES = {
  appointment_followup: 'Appointment Follow-up',
  psf_not_contacted: 'PSF Call Pending',
  psf_dissatisfied: 'Dissatisfied Customer',
  not_invoiced: 'Not Invoiced JC',
  open_jc: 'Open JC — Not Closed',
  zero_bill: 'Zero Parts Billing',
  paid_due: 'Paid Due',
  free_due: 'Free Due',
  repeat_job: 'Repeat Job',
  other: 'Other'
}
// Schema status values (supabase/schema.sql) — labels Roman Marathi + English
export const STATUSES = {
  pending: 'Pending',
  call_not_picked: 'Call Not Picked',
  appointment_confirmed: 'Appointment Confirmed',
  next_date: 'Next Date',
  attended: 'Attended',
  done: 'Done / Closed',
  not_interested: 'Not Interested'
}
// Business timezone is IST. done_at is stored in UTC, so convert before
// any day comparison/grouping (never slice the raw UTC timestamp).
export const istDateISO = (value) => {
  if (!value) return null
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return null
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(d)
  const get = (type) => parts.find(p => p.type === type)?.value
  return `${get('year')}-${get('month')}-${get('day')}`
}
export const todayISO = () => istDateISO(new Date())
export const addDaysISO = (iso, days) => {
  if (!iso) return null
  const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}
export const fmtDate = (iso) => iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '-'
export const fmtRs = (n) => (n === null || n === undefined || n === '') ? null : '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })
export const cleanMobile = (v) => {
  if (!v) return null
  const digits = String(v).replace(/\D/g, '')
  const m = digits.length > 10 ? digits.slice(-10) : digits
  return /^[6-9][0-9]{9}$/.test(m) ? m : null
}
export const normName = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ')
// Must match schema generated import_key exactly
export const computeImportKey = (t) => {
  const base = t.closure_date || t.due_date
  const days = Math.round((new Date(base + 'T00:00:00Z') - new Date('2000-01-01T00:00:00Z')) / 86400000)
  return `${t.branch_id}|${t.category}|${t.jc_no || t.customer_mobile || t.regn_no || ''}|${days}|${t.followup_round || 1}`
}
export const waLink = (task) => {
  const mob = cleanMobile(task.customer_mobile)
  if (!mob) return null
  const name = task.customer_name ? ` ${task.customer_name}` : ''
  const veh = task.regn_no ? ` (${task.regn_no})` : ''
  const msg = `Namaskar${name} ji, mi Kalamkar Motors Phursungi service madhun boltoy. Tumchya gadi${veh} baddal follow-up sathi message kela aahe. Krupaya soyichi vel sanga, aamhi appointment confirm karu. Dhanyavaad!`
  return `https://wa.me/91${mob}?text=${encodeURIComponent(msg)}`
}
export const downloadCSV = (rows, filename) => {
  if (!rows.length) return
  const cols = Object.keys(rows[0])
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }))
  a.download = filename; a.click(); URL.revokeObjectURL(a.href)
}

export const CATEGORY_ORDER = ['psf_not_contacted','psf_dissatisfied','not_invoiced','open_jc','zero_bill','appointment_followup','paid_due','free_due','repeat_job','other']
export const CATEGORY_META = {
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
}
export const isTaskClosed = (t) => t?.status === 'done' || t?.status === 'not_interested'
export const isTaskOverdue = (t, today) => {
  if (isTaskClosed(t) || t?.category === 'zero_bill') return false
  const due = (t?.next_followup_date || t?.due_date || '').slice(0, 10)
  return Boolean(due && due < today)
}
export const categoryLabel = (key) => CATEGORY_META[key]?.label || CATEGORIES[key] || key
export const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

export const isDueToday = (t, today) => {
  if (isTaskClosed(t) || t?.category === 'zero_bill') return false
  return (t?.due_date || '').slice(0, 10) === today || (t?.next_followup_date || '').slice(0, 10) === today
}

// CCE Dissatisfied -> Service Advisor escalation.
// Primary path: SECURITY DEFINER RPC escalate_dissatisfied (validates caller,
// auto-assigns an active 'advisor' in the same branch, due_date untouched).
// Fallback (RPC not applied in DB yet): direct update, which works for the
// manager; for team callers RLS/trigger will reject it and we surface a
// clear error instead of failing silently.
export async function escalateDissatisfied(supabase, task, remark, profiles = []) {
  const cleanRemark = ('Dissatisfied — Customer Voice: ' + (remark || '')).trim().slice(0, 2000)
  const { data, error } = await supabase.rpc('escalate_dissatisfied', {
    task_id: task.id, new_remark: cleanRemark,
  })
  if (!error) {
    const row = Array.isArray(data) ? data[0] : data
    return { assignedTo: row?.new_assigned_to || task.assigned_to || null, advisorAssigned: Boolean(row?.advisor_assigned), viaRpc: true }
  }
  const rpcMissing = error.code === 'PGRST202' ||
    /could not find.*escalate_dissatisfied|function.*escalate_dissatisfied.*does not exist|schema cache/i.test(error.message || '')
  if (!rpcMissing) throw new Error(error.message || 'Dissatisfied escalation failed.')
  const advisor = (profiles || [])
    .filter(x => x.role === 'advisor' && x.is_active !== false)
    .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')))[0]
  const upd = { category: 'psf_dissatisfied', status: 'pending', remark: cleanRemark }
  if (advisor) upd.assigned_to = advisor.id
  const { error: directError } = await supabase.from('tasks').update(upd).eq('id', task.id)
  if (directError) {
    throw new Error('Dissatisfied escalation failed. The database update (escalate_dissatisfied) may not be applied yet — ask the Manager to run supabase/escalate-dissatisfied.sql in Supabase. (' + directError.message + ')')
  }
  return { assignedTo: advisor?.id || task.assigned_to || null, advisorAssigned: Boolean(advisor), viaRpc: false }
}
