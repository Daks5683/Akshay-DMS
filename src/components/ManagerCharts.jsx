import React, { useMemo } from 'react'
import { CATEGORY_META, isTaskClosed, istDateISO } from '../lib/helpers.js'

const MAIN_BUCKETS = ['psf_not_contacted', 'psf_dissatisfied', 'not_invoiced', 'open_jc', 'zero_bill']

export function computeDashboardCharts(tasks = [], today, period, userMap = {}) {
  const bucketMap = new Map(MAIN_BUCKETS.map(key => [key, {
    key, label: CATEGORY_META[key]?.label || key, pending: 0, overdue: 0,
  }]))
  const age = { b1_3: 0, b4_7: 0, b8p: 0 }
  const psf = { satisfied: 0, dissatisfied: 0, pending: 0 }
  const users = new Map()
  const dailyClosed = new Map()
  const todayMs = new Date(`${today}T00:00:00`).getTime()

  for (const t of tasks) {
    const closed = isTaskClosed(t) // status done / not_interested only
    const cat = t.category || 'other'
    const dueRaw = (t.next_followup_date || t.due_date || '').slice(0, 10)
    const dueMs = dueRaw ? new Date(`${dueRaw}T00:00:00`).getTime() : null
    const overdueDays = !closed && cat !== 'zero_bill' && dueMs
      ? Math.floor((todayMs - dueMs) / 86400000) : 0
    const isOverdue = overdueDays > 0

    if (!closed) {
      if (!bucketMap.has(cat)) {
        bucketMap.set(cat, { key: cat, label: CATEGORY_META[cat]?.label || cat, pending: 0, overdue: 0 })
      }
      const b = bucketMap.get(cat)
      b.pending += 1
      if (isOverdue) b.overdue += 1
      if (overdueDays >= 1 && overdueDays <= 3) age.b1_3 += 1
      else if (overdueDays >= 4 && overdueDays <= 7) age.b4_7 += 1
      else if (overdueDays >= 8) age.b8p += 1
    } else {
      const doneDay = istDateISO(t.done_at) // UTC -> IST calendar day
      if (doneDay) dailyClosed.set(doneDay, (dailyClosed.get(doneDay) || 0) + 1)
    }

    // PSF Split reconciles: Satisfied (psf_not_contacted closed)
    // + Pending Call (psf_not_contacted open) + Dissatisfied
    // (psf_dissatisfied total, pending + closed — resolved cases stay visible).
    if (cat === 'psf_dissatisfied') psf.dissatisfied += 1
    else if (cat === 'psf_not_contacted' && closed) psf.satisfied += 1
    else if (cat === 'psf_not_contacted') psf.pending += 1

    const uid = t.assigned_to || 'unassigned'
    if (uid !== 'unassigned' && !userMap[uid]) continue // manager hidden from team progress
    const u = users.get(uid) || {
      id: uid,
      name: uid === 'unassigned' ? 'Unassigned' : (userMap[uid] || 'Team Member'),
      pending: 0, overdue: 0, closed: 0,
    }
    if (closed) u.closed += 1
    else { u.pending += 1; if (isOverdue) u.overdue += 1 }
    users.set(uid, u)
  }

  const buckets = [...bucketMap.values()]
    .filter(b => MAIN_BUCKETS.includes(b.key) || b.pending > 0)
  const team = [...users.values()]
    .sort((a, b) => b.overdue - a.overdue || b.pending - a.pending)

  const year = period?.year ?? Number(today.slice(0, 4))
  const month = period?.month ?? Number(today.slice(5, 7))
  const lastDay = new Date(year, month, 0).getDate()
  const startDay = period?.phase === 'phase2' ? 16 : 1
  const endDay = period?.phase === 'phase1' ? 15 : lastDay
  const prefix = `${year}-${String(month).padStart(2, '0')}-`
  const phaseSeries = []
  for (let d = startDay; d <= endDay; d++) {
    phaseSeries.push({ day: d, count: dailyClosed.get(`${prefix}${String(d).padStart(2, '0')}`) || 0 })
  }
  const phaseLabel = period?.phase === 'phase2' ? 'Phase 2' : period?.phase === 'all' ? 'Full Month' : 'Phase 1'

  return { buckets, age, psf, team, phaseSeries, phaseLabel, startDay, endDay }
}

export default function ManagerCharts({ tasks, today, period, userMap, onSelectCategory }) {
  const data = useMemo(
    () => computeDashboardCharts(tasks, today, period, userMap),
    [tasks, today, period, userMap],
  )
  const { buckets, age, psf, team, phaseSeries, phaseLabel, startDay, endDay } = data
  const maxBucket = Math.max(1, ...buckets.map(b => b.pending))
  const maxTeam = Math.max(1, ...team.map(u => u.pending + u.closed))
  const ageTotal = Math.max(1, age.b1_3 + age.b4_7 + age.b8p)
  const psfTotal = Math.max(1, psf.satisfied + psf.dissatisfied + psf.pending)
  const satPct = Math.round(psf.satisfied / psfTotal * 100)
  const dsPct = Math.round(psf.dissatisfied / psfTotal * 100)
  const r = 34, c = 2 * Math.PI * r
  const satDash = psf.satisfied / psfTotal * c
  const dsDash = psf.dissatisfied / psfTotal * c
  const peakPhase = phaseSeries.reduce((m, d) => Math.max(m, d.count), 0)
  const maxPhase = Math.max(1, peakPhase) // scaling only; label uses peakPhase
  const svgW = 600, svgH = 120
  const pts = phaseSeries.map((d, idx) => {
    const x = idx / Math.max(1, phaseSeries.length - 1) * (svgW - 36) + 18
    const y = svgH - 22 - d.count / maxPhase * (svgH - 42)
    return `${x},${y}`
  }).join(' ')

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* 1. Category Backlog stacked bar */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 lg:p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Category Backlog vs Overdue</h3>
              <p className="text-xs text-slate-500">Tap a bar to open its tasks; Zero Parts Billing never goes overdue</p>
            </div>
            <span className="text-[11px] font-semibold text-[#3730A3] bg-indigo-50 px-2 py-0.5 rounded-full">{phaseLabel}</span>
          </div>
          <div className="space-y-2.5">
            {buckets.map(b => (
              <button key={b.key} type="button" onClick={() => onSelectCategory?.(b.key)} className="min-h-[44px] w-full py-1 text-left group">
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-medium text-slate-700 group-hover:text-[#3730A3]">{b.label}</span>
                  <span className="font-semibold text-slate-900">
                    {b.pending} {b.overdue > 0 && <span className="text-[#DC2626]">({b.overdue} overdue)</span>}
                  </span>
                </div>
                <div className="h-2.5 lg:h-3 w-full bg-slate-100 rounded-full overflow-hidden flex">
                  <div className="bg-[#DC2626] h-full" style={{ width: `${Math.min(100, b.overdue / maxBucket * 100)}%` }} />
                  <div className="bg-[#3730A3] h-full" style={{ width: `${Math.max(0, (b.pending - b.overdue) / maxBucket * 100)}%` }} />
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* 2. Overdue Age + 3. PSF Donut */}
        <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 lg:p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900">Overdue Age</h3>
            <p className="text-xs text-slate-500 mb-3">Escalation priority — oldest first</p>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                ['1-3 days', age.b1_3, 'bg-amber-50 text-amber-800 border-amber-200'],
                ['4-7 days', age.b4_7, 'bg-orange-50 text-orange-800 border-orange-200'],
                ['8+ days', age.b8p, 'bg-red-50 text-[#DC2626] border-red-200'],
              ].map(([lbl, val, cls]) => (
                <div key={lbl} className={`rounded-xl border p-2.5 ${cls}`}>
                  <div className="text-lg lg:text-xl font-extrabold">{val}</div>
                  <div className="text-[11px] font-semibold">{lbl}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 h-2 w-full rounded-full overflow-hidden flex bg-slate-100">
              <div className="bg-amber-500" style={{ width: `${age.b1_3 / ageTotal * 100}%` }} />
              <div className="bg-orange-500" style={{ width: `${age.b4_7 / ageTotal * 100}%` }} />
              <div className="bg-[#DC2626]" style={{ width: `${age.b8p / ageTotal * 100}%` }} />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 lg:p-5 shadow-sm flex items-center gap-4">
            <svg viewBox="0 0 92 92" className="w-20 h-20 lg:w-24 lg:h-24 shrink-0 -rotate-90">
              <circle cx="46" cy="46" r={r} fill="none" stroke="#E2E8F0" strokeWidth="10" />
              <circle cx="46" cy="46" r={r} fill="none" stroke="#059669" strokeWidth="10" strokeDasharray={`${satDash} ${c}`} />
              <circle cx="46" cy="46" r={r} fill="none" stroke="#DC2626" strokeWidth="10" strokeDasharray={`${dsDash} ${c}`} strokeDashoffset={-satDash} />
            </svg>
            <div className="text-xs space-y-1">
              <h3 className="text-sm font-bold text-slate-900">PSF Split</h3>
              <div className="text-[#059669] font-semibold">Satisfied: {psf.satisfied} ({satPct}%)</div>
              <div className="text-[#DC2626] font-semibold">Dissatisfied (total): {psf.dissatisfied} ({dsPct}%)</div>
              <div className="text-slate-600">Pending Call: {psf.pending}</div>
              <div className="text-slate-500">Total PSF: {psf.satisfied + psf.dissatisfied + psf.pending}</div>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Team workload + 5. Phase closure trend */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-4 lg:p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Team Workload (Who Is Behind)</h3>
          {team.length === 0 ? <p className="text-xs text-slate-500">No assigned tasks for this period.</p> : (
            <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
              {team.map(u => (
                <div key={u.id}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-semibold text-slate-800 truncate">{u.name}</span>
                    <span className="text-slate-600 shrink-0">{u.pending} open • <strong className="text-[#DC2626]">{u.overdue} overdue</strong> • {u.closed} done</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden flex">
                    <div className="bg-[#DC2626]" style={{ width: `${u.overdue / maxTeam * 100}%` }} />
                    <div className="bg-[#3730A3]" style={{ width: `${Math.max(0, u.pending - u.overdue) / maxTeam * 100}%` }} />
                    <div className="bg-[#059669]" style={{ width: `${u.closed / maxTeam * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-4 lg:p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-bold text-slate-900">{phaseLabel} Closure Trend (Days {startDay}–{endDay})</h3>
            <span className="text-xs text-slate-500">Peak: {peakPhase}/day</span>
          </div>
          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-32 lg:h-44">
            <line x1="18" y1={svgH - 22} x2={svgW - 18} y2={svgH - 22} stroke="#E2E8F0" strokeWidth="1.5" />
            <polyline fill="none" stroke="#3730A3" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={pts} />
            {phaseSeries.map((d, idx) => {
              const x = idx / Math.max(1, phaseSeries.length - 1) * (svgW - 36) + 18
              const y = svgH - 22 - d.count / maxPhase * (svgH - 42)
              return (
                <g key={d.day}>
                  <circle cx={x} cy={y} r="3.5" fill={d.count > 0 ? '#059669' : '#94A3B8'} />
                  <text x={x} y={svgH - 6} textAnchor="middle" fontSize="10" fill="#64748B">{d.day}</text>
                </g>
              )
            })}
          </svg>
          <p className="text-[11px] text-slate-500">Tasks closed per day in this period.</p>
        </div>
      </div>
    </div>
  )
}
