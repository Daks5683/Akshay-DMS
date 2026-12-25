import * as XLSX from 'xlsx'
import { normHeader } from './importConfig.js'

const KEYWORDS = ['jc', 'job card', 'jobcard', 'regn', 'registration', 'customer', 'mobile', 'employee', 'attend', 'nps']
export function detectHeaderRow(aoa) {
  let best = { idx: 0, score: -1 }
  aoa.slice(0, 15).forEach((row, idx) => {
    const cells = (row || []).map(c => normHeader(c)).filter(Boolean)
    const score = cells.filter(c => KEYWORDS.some(k => c === k || c.includes(k))).length
    if (score > best.score) best = { idx, score }
  })
  return best
}
export async function readSpreadsheet(file) {
  const buf = await file.arrayBuffer()
  let aoa = []
  try {
    const wb = XLSX.read(buf, { type: 'array', cellDates: true })
    const ws = wb.Sheets[wb.SheetNames[0]]
    aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true })
  } catch { aoa = [] }
  if (!aoa || aoa.filter(r => r.some(c => String(c).trim())).length < 2) {
    // .xls nav asun aat TSV/CSV text asel tar
    const text = new TextDecoder().decode(buf)
    const lines = text.split(/\r?\n/).filter(l => l.trim())
    const delim = lines[0]?.includes('\t') ? '\t' : ','
    aoa = lines.map(l => l.split(delim).map(c => c.replace(/^"|"$/g, '').trim()))
  }
  const { idx, score } = detectHeaderRow(aoa)
  const headers = (aoa[idx] || []).map(h => String(h ?? '').trim())
  const rows = aoa.slice(idx + 1)
    .filter(r => r.some(c => String(c ?? '').trim() !== ''))
    .map(r => Object.fromEntries(headers.map((h, i) => [normHeader(h), r[i] ?? ''])))
  return { headers, rows, headerRowIndex: idx, headerScore: score }
}
