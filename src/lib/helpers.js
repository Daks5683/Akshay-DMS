export const CATEGORIES = {
  appointment_followup: 'Appointment Follow-up',
  psf_not_contacted: 'PSF Not Contacted',
  psf_dissatisfied: 'Dissatisfied Customer',
  not_invoiced: 'Not Invoiced JC',
  open_jc: 'Open JC',
  zero_bill: 'Zero Bill',
  paid_due: 'Paid Due',
  free_due: 'Free Due',
  repeat_job: 'Repeat Job',
  other: 'Other'
}
// Schema status values (supabase/schema.sql) — labels Roman Marathi + English
export const STATUSES = {
  pending: 'Pending',
  call_not_picked: 'Call nahi uchalla',
  appointment_confirmed: 'Appointment Confirm',
  next_date: 'Customer yeinar / Next Date',
  attended: 'Attended (Customer aala)',
  done: 'Done / Closed',
  not_interested: 'Not Interested'
}
export const todayISO = () => {
  const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 10)
}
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
