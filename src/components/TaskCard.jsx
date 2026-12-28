import { useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { CATEGORIES, STATUSES, fmtDate, fmtRs, waLink, cleanMobile } from '../lib/helpers.js'

export default function TaskCard({ task, onSaved, profiles, onReassign }) {
  const [status, setStatus] = useState(task.status || 'pending')
  const [remark, setRemark] = useState(task.remark || '')
  const [nextDate, setNextDate] = useState(task.next_followup_date || '')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const [open, setOpen] = useState(false)
  const mob = cleanMobile(task.customer_mobile)
  const wa = waLink(task)
  const isReviewOnly = task.category === 'zero_bill'
  const overdue = !isReviewOnly && (task.is_overdue ?? (task.status !== 'done' && !!task.due_date && (task.effective_date || task.due_date) < new Date().toISOString().slice(0, 10)))

  async function save() {
    setSaving(true); setMsg('')
    const { error } = await supabase.from('tasks')
      .update({ status, remark: remark.trim() || null, next_followup_date: nextDate || null })
      .eq('id', task.id)
    setSaving(false)
    if (error) { setMsg('Save zala nahi — network weak asel. Remark tasach aahe, parat Save daba. (' + error.message + ')'); return }
    setMsg('Saved ✓')
    onSaved?.()
  }

  return (
    <article className="rounded-2xl bg-white p-4 shadow-sm border border-slate-200">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-bold text-lg leading-tight">{task.customer_name || 'Customer nav nahi'}</h3>
          <p className="text-sm text-slate-600">
            {[task.regn_no, task.model_group || task.model_raw, task.jc_no && `JC ${task.jc_no}`].filter(Boolean).join(' • ') || '-'}
          </p>
        </div>
        {isReviewOnly && task.status !== 'done'
          ? <span className="shrink-0 rounded-full bg-slate-100 text-slate-700 px-2 py-1 text-xs font-bold">Review</span>
          : overdue && task.status !== 'done'
          ? <span className="shrink-0 rounded-full bg-red-100 text-red-800 px-2 py-1 text-xs font-bold">{task.overdue_days ? `${task.overdue_days} divas overdue` : 'Overdue'}</span>
          : task.status === 'done'
            ? <span className="shrink-0 rounded-full bg-green-100 text-green-800 px-2 py-1 text-xs font-bold">Done ✓</span>
            : <span className="shrink-0 rounded-full bg-blue-100 text-blue-800 px-2 py-1 text-xs font-bold">Due {fmtDate(task.effective_date || task.due_date)}</span>}
      </div>

      <div className="mt-2 flex flex-wrap gap-1 text-xs">
        <span className="rounded-full bg-slate-100 px-2 py-1 font-semibold">{CATEGORIES[task.category] || task.category}</span>
        {task.job_type_raw && <span className="rounded-full bg-slate-100 px-2 py-1">{task.job_type_raw}</span>}
        {fmtRs(task.amount) && <span className="rounded-full bg-amber-100 text-amber-900 px-2 py-1 font-bold">{fmtRs(task.amount)}</span>}
        {task.nps_score !== null && task.nps_score !== undefined && <span className="rounded-full bg-red-100 text-red-800 px-2 py-1 font-bold">NPS {task.nps_score}</span>}
        {task.is_zero_parts_ex_oil && <span className="rounded-full bg-orange-100 text-orange-900 px-2 py-1 font-bold">Zero Parts</span>}
      </div>

      {task.problem && <p className="mt-2 text-sm bg-slate-50 rounded-xl p-2">{task.problem}</p>}
      <p className="mt-1 text-xs text-slate-500">{isReviewOnly ? 'Fakt review sathi — due/overdue nahi' : `Due: ${fmtDate(task.due_date)}`}{task.dms_due_date ? ` • Company due: ${fmtDate(task.dms_due_date)}` : ''}{task.next_followup_date ? ` • Next: ${fmtDate(task.next_followup_date)}` : ''}</p>

      <div className="mt-3 grid grid-cols-2 gap-2">
        {mob
          ? <a className="btn bg-kblue" href={`tel:+91${mob}`}>📞 Call</a>
          : <span className="btn bg-slate-300 text-slate-600">Mobile nahi</span>}
        {wa
          ? <a className="btn bg-green-600" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>
          : <span className="btn bg-slate-300 text-slate-600">WhatsApp nahi</span>}
      </div>

      <button className="mt-3 w-full rounded-xl bg-slate-100 py-2 text-sm font-bold text-slate-700" onClick={() => setOpen(!open)}>{open ? '▲ Close' : '▼ Update Status / Remark'}</button>
      {open && <>
      {task.category === 'psf_not_contacted' && (
        <div className="mt-3 rounded-xl bg-blue-50 p-3">
          <p className="text-sm font-bold text-[#0F3D7A]">Customer Voice</p>
          <textarea rows="2" className="mt-1" value={remark} onChange={e => setRemark(e.target.value)} placeholder="Customer kay mhnala? Voice / problem liha" />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button className="btn bg-emerald-600" disabled={saving} onClick={async () => { setSaving(true); const { error } = await supabase.from('tasks').update({ status: 'done', remark: ('Satisfied: ' + remark).trim() }).eq('id', task.id); setSaving(false); if (error) setMsg(error.message); else { setMsg('Satisfied — Closed ✓'); onSaved?.(); } }}>✓ Satisfied</button>
            <button className="btn bg-[#C8102E]" disabled={saving} onClick={async () => { setSaving(true); const sa = (profiles || []).find(x => x.role === 'service_advisor' && x.is_active); const upd = { category: 'psf_dissatisfied', status: 'pending', remark: ('Dissatisfied — Customer Voice: ' + remark).trim() }; if (sa) upd.assigned_to = sa.id; const { error } = await supabase.from('tasks').update(upd).eq('id', task.id); setSaving(false); if (error) setMsg(error.message); else { setMsg(sa ? 'Dissatisfied — Service Advisor kade gela ✓' : 'Dissatisfied — Manager kade, SA assign kara'); onSaved?.(); } }}>✗ Dissatisfied → SA</button>
          </div>
        </div>
      )}
      <label className="mt-3 block text-sm font-semibold">Status
        <select value={status} onChange={e => setStatus(e.target.value)}>
          {Object.entries(STATUSES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <label className="mt-2 block text-sm font-semibold">Remark
        <textarea rows="2" value={remark} onChange={e => setRemark(e.target.value)} placeholder="Customer kay mhnala? Ithe liha" />
      </label>
      <label className="mt-2 block text-sm font-semibold">Next follow-up date
        <input type="date" value={nextDate} onChange={e => setNextDate(e.target.value)} />
      </label>
      {profiles && onReassign && (
        <label className="mt-2 block text-sm font-semibold">Assign / Reassign
          <select value={task.assigned_to || ''} onChange={e => onReassign(task, e.target.value || null)}>
            <option value="">— Unassigned —</option>
            {profiles.filter(p => p.is_active).map(p => <option key={p.id} value={p.id}>{p.name} ({p.role})</option>)}
          </select>
        </label>
      )}
      {msg && <p className={`mt-2 text-sm font-semibold ${msg.startsWith('Save zala') ? 'text-green-700' : 'text-red-700'}`}>{msg}</p>}
      <button className="btn bg-kred w-full mt-3" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </>}
    </article>
  )
}
