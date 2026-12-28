import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { CATEGORIES, computeImportKey, fmtDate, normName } from '../lib/helpers.js'
import { REPORTS, guessReport, missingColumns } from '../parsers/importConfig.js'
import { readSpreadsheet } from '../parsers/excelReader.js'

const FACTUAL = ['job_type_raw', 'service_type', 'jc_no', 'regn_no', 'model_raw', 'customer_name',
  'customer_mobile', 'problem', 'amount', 'nps_score', 'oil_amt', 'parts_amt_ex_oil',
  'closure_date', 'dms_due_date', 'assigned_name_raw', 'source_report']
const pick = (obj, keys) => Object.fromEntries(keys.filter(k => obj[k] !== undefined).map(k => [k, obj[k]]))

export default function ImportPage({ profile }) {
  const [profiles, setProfiles] = useState([])
  const [fileName, setFileName] = useState('')
  const [report, setReport] = useState('S204')
  const [parsed, setParsed] = useState(null) // {headers, rows}
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(null)
  const [result, setResult] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { supabase.from('profiles').select('*').then(({ data }) => setProfiles(data || [])) }, [])

  const aliasMap = useMemo(() => {
    const m = new Map()
    for (const p of profiles) {
      m.set(normName(p.name), p)
      for (const a of p.dms_name_alias || []) m.set(normName(a), p)
    }
    return m
  }, [profiles])

  const missing = parsed ? missingColumns(report, parsed.headers) : []
  const built = useMemo(() => {
    if (!parsed || missing.length) return { tasks: [], skipped: {}, dupInFile: 0 }
    const tasks = [], skipped = {}, seen = new Set(); let dupInFile = 0
    for (const row of parsed.rows) {
      let t
      try { t = REPORTS[report].transform(row) } catch { t = { skip: 'Row vachta aala nahi' } }
      if (!t || t.skip) { const r = t?.skip || 'Skip'; skipped[r] = (skipped[r] || 0) + 1; continue }
      const assigned = t.assigned_name_raw ? aliasMap.get(normName(t.assigned_name_raw)) : null
      const task = {
        ...t, branch_id: profile.branch_id, source_report: report,
        assigned_to: assigned?.id || profile.id, status: 'pending'
      }
      task._key = computeImportKey(task)
      task._assignedName = assigned?.name || null
      if (seen.has(task._key)) { dupInFile++; continue }
      seen.add(task._key); tasks.push(task)
    }
    return { tasks, skipped, dupInFile }
  }, [parsed, report, missing.length, aliasMap, profile.branch_id])

  async function onFile(e) {
    const file = e.target.files?.[0]; if (!file) return
    setError(''); setResult(''); setFileName(file.name)
    try {
      const p = await readSpreadsheet(file)
      if (!p.rows.length) { setError('File madhe data rows sapadle nahit. Barobar report export aahe ka check kara.'); setParsed(null); return }
      setParsed(p); setReport(guessReport(file.name, p.headers))
    } catch (err) { setError('File vachta aali nahi: ' + err.message); setParsed(null) }
  }

  async function doImport() {
    if (!built.tasks.length || missing.length) return
    setBusy(true); setResult(''); setError('')
    let batchId = null, inserted = 0, updated = 0
    try {
      const { data: batch, error: bErr } = await supabase.from('import_batches').insert({
        branch_id: profile.branch_id, source_report: report, file_name: fileName,
        rows_total: parsed.rows.length, feed_type: 'manual', status: 'running', imported_by: profile.id
      }).select().single()
      if (bErr) throw bErr
      batchId = batch.id
      const total = built.tasks.length
      for (let i = 0; i < total; i += 100) {
        const chunk = built.tasks.slice(i, i + 100)
        const { data: existing, error: eErr } = await supabase.from('tasks')
          .select('id, import_key').in('import_key', chunk.map(t => t._key))
        if (eErr) throw eErr
        const existMap = new Map((existing || []).map(r => [r.import_key, r.id]))
        const fresh = chunk.filter(t => !existMap.has(t._key))
          .map(({ _key, _assignedName, ...t }) => ({ ...t, import_batch_id: batchId }))
        if (fresh.length) {
          const { error } = await supabase.from('tasks').insert(fresh)
          if (error) throw error
          inserted += fresh.length
        }
        // Existing: fakt factual fields update — status/remark/next date/assigned kadhich nahi
        for (const t of chunk.filter(t => existMap.has(t._key))) {
          const { error } = await supabase.from('tasks')
            .update(pick(t, FACTUAL)).eq('id', existMap.get(t._key))
          if (error) throw error
          updated++
        }
        setProgress(Math.min(100, Math.round(100 * Math.min(i + 100, total) / total)))
      }
      await supabase.from('import_batches').update({
        status: 'completed', rows_inserted: inserted,
        rows_skipped_duplicate: updated + built.dupInFile
      }).eq('id', batchId)
      setResult(`Import zala ✓ Navin tasks: ${inserted}, aadhi aslele factual update: ${updated} (team cha status/remark safe), file madhe duplicate: ${built.dupInFile}`)
    } catch (err) {
      setError('Import madhe error: ' + err.message)
      if (batchId) await supabase.from('import_batches')
        .update({ status: 'failed', error_message: err.message, rows_inserted: inserted }).eq('id', batchId)
    } finally { setBusy(false) }
  }

  const unassignedCount = built.tasks.filter(t => !t.assigned_to).length
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-black">DMS Report Import</h2>
      <div className="rounded-2xl bg-white p-4 shadow-sm space-y-3">
        <label className="block font-semibold">Report nivda
          <select value={report} onChange={e => setReport(e.target.value)}>
            {Object.entries(REPORTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
        <label className="block font-semibold">Excel / CSV / TSV file
          <input type="file" accept=".xlsx,.xls,.csv,.tsv,.txt" onChange={onFile} />
        </label>
        <p className="text-xs text-slate-500">S204, S904, S605, NPS, S703, S704 export taka. Header auto-detect hoil. Same file parat takla tari duplicate honar nahi, team cha status/remark badalnar nahi.</p>
      </div>

      {error && <p className="rounded-xl bg-red-50 p-3 font-semibold text-red-700">{error}</p>}
      {parsed && missing.length > 0 && (
        <p className="rounded-xl bg-red-600 p-3 font-bold text-white">
          ⚠ Missing columns: {missing.join(', ')} — import thambavla. Barobar report aani barobar export aahe ka check kara.
        </p>
      )}
      {parsed && !missing.length && (
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <h3 className="font-black">Preview — {fileName}</h3>
          <p className="text-sm">
            Ekun rows: <b>{parsed.rows.length}</b> • Tasks banatil: <b>{built.tasks.length}</b> •
            Unassigned: <b className={unassignedCount ? 'text-red-700' : ''}>{unassignedCount}</b>
            {Object.entries(built.skipped).map(([r, n]) => <span key={r}> • {r}: {n}</span>)}
            {built.dupInFile > 0 && <span> • File duplicate: {built.dupInFile}</span>}
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="text-left text-slate-500"><th className="py-1">Customer</th><th>JC/Regn</th><th>Category</th><th>Due</th><th>Assign</th></tr></thead>
              <tbody>
                {built.tasks.slice(0, 10).map((t, i) => (
                  <tr key={i} className="border-t">
                    <td className="py-1 font-semibold">{t.customer_name || '-'}</td>
                    <td>{t.jc_no || ''} {t.regn_no || ''}</td>
                    <td>{CATEGORIES[t.category]}</td><td>{fmtDate(t.due_date)}</td>
                    <td>{t._assignedName || <span className="font-bold text-red-700">Unassigned</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {progress !== null && busy && (
            <div className="mt-3"><div className="h-3 rounded bg-slate-200"><div className="h-3 rounded bg-kblue transition-all" style={{ width: progress + '%' }} /></div>
            <p className="text-sm font-bold">{progress}%</p></div>
          )}
          {result && <p className="mt-3 rounded-xl bg-green-50 p-3 font-semibold text-green-800">{result}</p>}
          <button className="btn bg-kred w-full mt-3 text-lg" disabled={busy || !built.tasks.length} onClick={doImport}>
            {busy ? 'Import hotay…' : `Import kara (${built.tasks.length} tasks)`}
          </button>
        </div>
      )}
    </section>
  )
}
