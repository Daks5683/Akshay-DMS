import { useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { CATEGORIES, cleanMobile, todayISO } from '../lib/helpers.js'

export default function QuickAdd({ profile }) {
  const [form, setForm] = useState({ customer_name: '', customer_mobile: '', regn_no: '', model_raw: '', category: 'appointment_followup', problem: '', due_date: todayISO() })
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  async function submit(e) {
    e.preventDefault(); setMsg('')
    const mob = form.customer_mobile ? cleanMobile(form.customer_mobile) : null
    if (form.customer_mobile && !mob) { setMsg('Mobile number barobar taka (10-digit)'); return }
    if (!form.customer_name.trim() && !mob && !form.regn_no.trim()) { setMsg('Customer nav, mobile kivha regn — kahitari taka'); return }
    setBusy(true)
    const { error } = await supabase.from('tasks').insert({
      branch_id: profile.branch_id, assigned_to: profile.id, assigned_name_raw: profile.name,
      category: form.category, customer_name: form.customer_name.trim() || null, customer_mobile: mob,
      regn_no: form.regn_no.trim().toUpperCase() || null, model_raw: form.model_raw.trim() || null,
      problem: form.problem.trim() || null, due_date: form.category === 'zero_bill' ? null : (form.due_date || todayISO()),
      source_report: 'MANUAL', followup_round: 1
    })
    setBusy(false)
    if (error) { setMsg('Add zala nahi: ' + error.message); return }
    setMsg('Task add zala ✓ Maze Tasks madhe disel.')
    setForm({ customer_name: '', customer_mobile: '', regn_no: '', model_raw: '', category: form.category, problem: '', due_date: todayISO() })
  }
  return (
    <section className="mx-auto max-w-lg rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="text-xl font-black">+ Quick Add Task</h2>
      <p className="text-sm text-slate-500">Call list madhun direct entry kara. Task tumchya navavar yeil.</p>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <label className="block font-semibold">Customer Nav<input value={form.customer_name} onChange={e => set('customer_name', e.target.value)} /></label>
        <label className="block font-semibold">Mobile<input inputMode="numeric" maxLength="10" value={form.customer_mobile} onChange={e => set('customer_mobile', e.target.value.replace(/\D/g, ''))} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block font-semibold">Regn No<input value={form.regn_no} onChange={e => set('regn_no', e.target.value)} placeholder="MH14XX0000" /></label>
          <label className="block font-semibold">Model<input value={form.model_raw} onChange={e => set('model_raw', e.target.value)} placeholder="Jupiter 125" /></label>
        </div>
        <label className="block font-semibold">Category
          <select value={form.category} onChange={e => set('category', e.target.value)}>
            {Object.entries(CATEGORIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="block font-semibold">Problem / Note<textarea rows="2" value={form.problem} onChange={e => set('problem', e.target.value)} /></label>
        <label className="block font-semibold">Due Date<input type="date" value={form.due_date} onChange={e => set('due_date', e.target.value)} /></label>
        {msg && <p className={`rounded-xl p-3 font-semibold ${msg.includes('✓') ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{msg}</p>}
        <button className="btn bg-kred w-full text-lg" disabled={busy}>{busy ? 'Add hotay…' : 'Task Add kara'}</button>
      </form>
    </section>
  )
}
