import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { cleanMobile, fmtDate, todayISO, waLink } from '../lib/helpers.js'

export const SLOTS = ['9–11 AM', '11 AM–1 PM', '2–4 PM', '4–6 PM']
const slotOf = (t) => SLOTS.find(s => (t.remark || '').includes(`Slot: ${s}`)) || null

export default function Appointments({ profile }) {
  const [date, setDate] = useState(todayISO())
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ customer_name: '', customer_mobile: '', regn_no: '', model_raw: '', date: todayISO(), slot: SLOTS[0], service_type: 'paid' })
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase.from('tasks').select('*')
      .eq('category', 'appointment_followup')
      .or(`next_followup_date.eq.${date},due_date.eq.${date}`)
      .order('created_at')
    if (error) setMsg(error.message)
    setRows(data || []); setLoading(false)
  }, [date])
  useEffect(() => { load() }, [load])

  const confirmed = useMemo(() => rows.filter(t => t.status === 'appointment_confirmed'), [rows])
  const slotCounts = useMemo(() => SLOTS.map(s => confirmed.filter(t => slotOf(t) === s).length), [confirmed])

  async function book(e) {
    e.preventDefault(); setMsg('')
    const mob = form.customer_mobile ? cleanMobile(form.customer_mobile) : null
    if (form.customer_mobile && !mob) { setMsg('Enter a valid 10-digit mobile number'); return }
    if (!form.customer_name.trim() && !mob) { setMsg('Enter customer name or mobile'); return }
    setBusy(true)
    const { error } = await supabase.from('tasks').insert({
      branch_id: profile.branch_id, assigned_to: profile.id, assigned_name_raw: profile.name,
      category: 'appointment_followup', status: 'appointment_confirmed',
      customer_name: form.customer_name.trim() || null, customer_mobile: mob,
      regn_no: form.regn_no.trim().toUpperCase() || null, model_raw: form.model_raw.trim() || null,
      service_type: form.service_type, due_date: form.date, next_followup_date: form.date,
      remark: `Appointment booked. Slot: ${form.slot}. Service: ${form.service_type}`,
      source_report: 'APPOINTMENT', followup_round: 1,
    })
    setBusy(false)
    if (error) { setMsg('Booking failed: ' + error.message); return }
    setMsg('Appointment booked ✓'); setDate(form.date)
    setForm({ ...form, customer_name: '', customer_mobile: '', regn_no: '', model_raw: '' })
    load()
  }

  async function update(task, status) {
    const { error } = await supabase.from('tasks').update({ status }).eq('id', task.id)
    if (error) { setMsg(error.message); return }
    load()
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">Appointments — {fmtDate(date)}</h2>
            <p className="text-xs text-slate-500">{confirmed.length} confirmed · {rows.length} total for the day</p>
          </div>
          <input type="date" value={date} onChange={e => setDate(e.target.value)} className="!w-auto" />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {SLOTS.map((s, i) => (
            <div key={s} className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-3.5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{s}</p>
              <p className="mt-1 text-3xl font-extrabold text-[#3730A3]">{slotCounts[i]}</p>
              <p className="text-[11px] text-slate-500">booked</p>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
          <h3 className="font-bold">Book Appointment</h3>
          <form onSubmit={book} className="mt-3 space-y-3">
            <label className="block text-sm font-semibold">Customer Name<input value={form.customer_name} onChange={e => set('customer_name', e.target.value)} /></label>
            <label className="block text-sm font-semibold">Mobile<input inputMode="numeric" maxLength="10" value={form.customer_mobile} onChange={e => set('customer_mobile', e.target.value.replace(/\D/g, ''))} /></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-sm font-semibold">Vehicle / Regn No<input value={form.regn_no} onChange={e => set('regn_no', e.target.value)} placeholder="MH14XX0000" /></label>
              <label className="block text-sm font-semibold">Model<input value={form.model_raw} onChange={e => set('model_raw', e.target.value)} placeholder="Jupiter 125" /></label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-sm font-semibold">Date<input type="date" value={form.date} onChange={e => set('date', e.target.value)} /></label>
              <label className="block text-sm font-semibold">Time Slot
                <select value={form.slot} onChange={e => set('slot', e.target.value)}>{SLOTS.map(s => <option key={s}>{s}</option>)}</select>
              </label>
            </div>
            <label className="block text-sm font-semibold">Service Type
              <select value={form.service_type} onChange={e => set('service_type', e.target.value)}>
                <option value="paid">Paid Service</option><option value="free">Free Service</option>
                <option value="running_repair">Running Repair</option><option value="accident">Accident</option><option value="other">Other</option>
              </select>
            </label>
            {msg && <p className={`rounded-xl p-3 text-sm font-semibold ${msg.includes('✓') ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>{msg}</p>}
            <button className="btn min-h-[44px] w-full bg-[#3730A3] text-base" disabled={busy}>{busy ? 'Booking…' : 'Book Appointment'}</button>
          </form>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-3">
          <h3 className="border-b border-slate-100 px-4 py-3 font-bold">Day List ({rows.length})</h3>
          {loading ? <p className="p-6 text-center text-sm text-slate-500">Loading…</p>
            : rows.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">No appointments for this date.</p>
            : <div className="divide-y divide-slate-100">{rows.map(t => {
                const wa = waLink(t); const slot = slotOf(t)
                return (
                  <div key={t.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold">{t.customer_name || 'Customer'}</span>
                      {slot && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-[#3730A3]">{slot}</span>}
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{t.status.replace(/_/g, ' ')}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{[t.regn_no, t.model_group || t.model_raw, t.customer_mobile].filter(Boolean).join(' · ')}</p>
                    {t.remark && <p className="mt-1 text-xs text-slate-600">{t.remark}</p>}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {t.customer_mobile && <a className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#3730A3] px-4 py-1.5 text-xs font-semibold text-white" href={`tel:+91${t.customer_mobile}`}>Call</a>}
                      {wa && <a className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
                      {t.status !== 'attended' && t.status !== 'done' && <button className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 px-4 py-1.5 text-xs font-semibold" onClick={() => update(t, 'attended')}>Mark Attended</button>}
                      {t.status !== 'done' && <button className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white" onClick={() => update(t, 'done')}>Done</button>}
                    </div>
                  </div>
                )
              })}</div>}
        </section>
      </div>
    </div>
  )
}
