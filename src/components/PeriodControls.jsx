import { MONTHS } from '../lib/helpers.js'

export default function PeriodControls({ period, setPeriod }) {
  const { year, month, phase } = period
  const set = (patch) => setPeriod(p => ({ ...p, ...patch }))
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select value={year} onChange={e => set({ year: Number(e.target.value) })}
        className="!w-auto min-h-[44px] text-xs font-medium bg-white border border-slate-200 rounded-lg px-2.5 py-2">
        {[year - 1, year, year + 1].map(y => <option key={y} value={y}>{y}</option>)}
      </select>
      <select value={month} onChange={e => set({ month: Number(e.target.value) })}
        className="!w-auto min-h-[44px] text-xs font-medium bg-white border border-slate-200 rounded-lg px-2.5 py-2">
        {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
      </select>
      <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
        {[['phase1', 'Phase 1 (1-15)'], ['phase2', 'Phase 2 (16-31)'], ['all', 'Full Month']].map(([id, label]) => (
          <button key={id} onClick={() => set({ phase: id })}
            className={`inline-flex min-h-[44px] items-center justify-center px-3 py-1.5 text-xs font-semibold rounded-md ${phase === id ? 'bg-[#3730A3] text-white shadow-sm' : 'text-slate-600'}`}>{label}</button>
        ))}
      </div>
    </div>
  )
}
