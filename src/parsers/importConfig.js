import { addDaysISO, cleanMobile, todayISO } from '../lib/helpers.js'

export const normHeader = (h) => String(h ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export const get = (row, aliases) => {
  for (const a of aliases) { const v = row[normHeader(a)]; if (v !== undefined && v !== null && String(v).trim() !== '') return v }
  return null
}
export const parseNum = (v) => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(String(v).replace(/[₹,\s]/g, ''))
  return Number.isFinite(n) ? n : null
}
export const parseDate = (v) => {
  if (!v) return null
  if (v instanceof Date && !isNaN(v)) { const d = new Date(v); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10) }
  if (typeof v === 'number' && v > 20000 && v < 80000) { // Excel serial
    return new Date(Date.UTC(1899, 11, 30) + v * 86400000).toISOString().slice(0, 10)
  }
  const s = String(v).trim()
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/) // DD/MM/YYYY (DMS India)
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` }
  const d = new Date(s); return isNaN(d) ? null : d.toISOString().slice(0, 10)
}
const serviceType = (job) => {
  const j = String(job || '').toLowerCase()
  if (j.includes('free')) return 'free'
  if (j.includes('paid')) return 'paid'
  if (j.includes('running')) return 'running_repair'
  if (j.includes('accident')) return 'accident'
  return 'other'
}
const base = (row, extra) => ({
  jc_no: get(row, ['JC No', 'Job Card No', 'JobCardNo', 'Jobcard No', 'JC Number']) ? String(get(row, ['JC No', 'Job Card No', 'JobCardNo', 'Jobcard No', 'JC Number'])).trim() : null,
  regn_no: get(row, ['Registration No', 'RegnNo', 'Regn No', 'REG No', 'Reg No']) ? String(get(row, ['Registration No', 'RegnNo', 'Regn No', 'REG No', 'Reg No'])).trim().toUpperCase() : null,
  customer_name: get(row, ['Customer', 'Customer Name']),
  customer_mobile: cleanMobile(get(row, ['Mobile No 1', 'Mobile', 'Mobile No', 'Customer Mobile', 'Contact No', 'Phone'])),
  model_raw: get(row, ['Model', 'Vehicle Model', 'Model Name']),
  job_type_raw: get(row, ['Job Type', 'JobType']),
  followup_round: 1,
  ...extra
})
const withService = (t) => ({ ...t, service_type: serviceType(t.job_type_raw) })

export const REPORTS = {
  S204: {
    label: 'S204 — Job Completed Not Invoiced', category: 'not_invoiced',
    required: [['JC No', 'Job Card No'], ['Registration No', 'Regn No'], ['Amount']],
    transform: (row) => {
      const closure = parseDate(get(row, ['Completed date', 'Completed Date', 'JC Date']))
      return withService(base(row, {
        category: 'not_invoiced', closure_date: closure, due_date: addDaysISO(todayISO(), 1),
        amount: parseNum(get(row, ['Amount'])),
        parts_amt_ex_oil: parseNum(get(row, ['Parts Value'])),
        problem: 'Job completed, invoice pending' + (get(row, ['Labour Value']) ? ` | Labour ₹${get(row, ['Labour Value'])}` : ''),
        assigned_name_raw: get(row, ['Service Advisor', 'Serv Adv name', 'Supervisor'])
      }))
    }
  },
  S904: {
    label: 'S904 — Delivery / Open JC (fakt non-closed)', category: 'open_jc',
    required: [['JobCardNo', 'JC No', 'Job Card No'], ['JcStatus', 'JC Status', 'Status'], ['RegnNo', 'Regn No']],
    transform: (row) => {
      const status = String(get(row, ['JcStatus', 'JC Status', 'Status']) || '').toLowerCase()
      if (status.includes('closed') || status.includes('cancel')) return { skip: 'Closed/Cancel JC' }
      const days = get(row, ['NoOfDaysPending'])
      return withService(base(row, {
        category: 'open_jc', closure_date: parseDate(get(row, ['JobCardDate', 'Job Card Date', 'JC Date'])), due_date: todayISO(),
        problem: [status && `Status: ${get(row, ['JcStatus', 'JC Status', 'Status'])}`, days !== null && `${days} days pending`,
          get(row, ['pendingReason', 'Pending Reason']), get(row, ['remarks', 'Remarks'])].filter(Boolean).join(' | '),
        assigned_name_raw: get(row, ['Service Advisor', 'Serv Adv name', 'Supervisor'])
      }))
    }
  },
  S605: {
    label: 'S605 — Job Card Details (fakt Paid zero-parts)', category: 'zero_bill',
    required: [['Job Card No', 'JC No'], ['Job Type'],
      ['Invoiced Parts', 'Parts Amount', 'Parts Value', 'Total Parts', 'Parts Amt', 'Invoiced Parts Amount']],
    transform: (row) => {
      const job = String(get(row, ['Job Type']) || '')
      if (!job.toLowerCase().includes('paid')) return { skip: 'Paid JC nahi' }
      const parts = parseNum(get(row, ['Invoiced Parts', 'Parts Amount', 'Parts Value', 'Total Parts', 'Parts Amt', 'Invoiced Parts Amount']))
      const oil = parseNum(get(row, ['Oil Amount', 'Oil Amt', 'Invoiced Oil', 'Oil Value'])) || 0
      if (parts === null) return { skip: 'Parts amount blank' }
      const exOil = Math.max(parts - oil, 0)
      if (exOil !== 0) return { skip: 'Parts bill zala aahe' }
      const labour = parseNum(get(row, ['Invoiced Labour', 'Labour Amount', 'Labour Value', 'Total Labour']))
      const closure = parseDate(get(row, ['Job Card Date', 'JC Date']))
      return withService(base(row, {
        category: 'zero_bill', closure_date: closure, due_date: null, // zero-bill fakt review sathi, due/overdue kadhich nahi (Akshay)
        oil_amt: oil || null, parts_amt_ex_oil: 0, amount: labour,
        problem: `Paid JC madhe parts (oil sodun) ₹0 — zero-bill review${get(row, ['Mechanic']) ? ` | Mechanic: ${get(row, ['Mechanic'])}` : ''}`,
        assigned_name_raw: get(row, ['Supervisor', 'Service Advisor', 'Mechanic'])
      }))
    }
  },
  NPS: {
    label: 'NPS — Dissatisfied Customers', category: 'psf_dissatisfied',
    required: [['Jobcard No', 'JC No', 'Job Card No'], ['Customer Name', 'Customer'], ['NPS Rating']],
    transform: (row) => {
      const closure = parseDate(get(row, ['Jobcard Date', 'Job Card Date', 'JC Date']))
      const remarks = Object.entries(row)
        .filter(([k, v]) => k.includes('remarks') && v && String(v).trim() && !['no', 'yes'].includes(String(v).trim().toLowerCase()))
        .map(([, v]) => String(v).trim())
      const score = parseNum(get(row, ['NPS Rating', 'Rating']))
      return withService(base(row, {
        category: 'psf_dissatisfied', closure_date: closure,
        due_date: closure ? addDaysISO(closure, 3) : addDaysISO(todayISO(), 3),
        dms_due_date: closure ? addDaysISO(closure, 7) : null,
        nps_score: score === null ? null : Math.min(10, Math.max(0, Math.round(score))),
        problem: [get(row, ['L1 Drivers']), get(row, ['L2 Drivers']), ...remarks,
          get(row, ['Technician']) && `Technician: ${get(row, ['Technician'])}`].filter(Boolean).join(' | ') || 'Dissatisfied customer — recovery call',
        assigned_name_raw: get(row, ['Service Advisor', 'Serv Adv name'])
      }))
    }
  },
  S703: {
    label: 'S703 — PSF Register (not-contacted + dissatisfied)', category: 'psf_not_contacted',
    required: [['Jobcard No', 'JC No', 'Job Card No'], ['Customer Name', 'Customer'], ['Satisfied /Dissatified', 'Satisfied']],
    transform: (row) => {
      const status = String(get(row, ['Satisfied /Dissatified', 'Satisfied/Dissatisfied', 'Satisfied']) || '').trim().toLowerCase()
      const closure = parseDate(get(row, ['Jobcard Date', 'Job Card Date', 'JC Date']))
      if (status.includes('satisfied') && !status.includes('dissatisfied')) return { skip: 'Satisfied customer' }
      const dissatisfied = status.includes('dissatisfied')
      if (!dissatisfied) {
        const cutoff = addDaysISO(todayISO(), -7)
        if (!closure || closure > cutoff) return { skip: 'PSF ajun due nahi (7 divas)' }
      }
      const score = parseNum(get(row, ['NPS Rating', 'Rating']))
      return withService(base(row, {
        category: dissatisfied ? 'psf_dissatisfied' : 'psf_not_contacted', closure_date: closure,
        due_date: closure ? addDaysISO(closure, 3) : addDaysISO(todayISO(), 3),
        dms_due_date: closure ? addDaysISO(closure, 7) : null,
        nps_score: score === null ? null : Math.min(10, Math.max(0, Math.round(score))),
        problem: dissatisfied
          ? ([get(row, ['Reason for Dissatisfaction']), get(row, ['L1 Drivers']), get(row, ['Technician']) && `Technician: ${get(row, ['Technician'])}`].filter(Boolean).join(' | ') || 'Dissatisfied customer — recovery call')
          : 'PSF feedback call pending — CCE call kara',
        assigned_name_raw: dissatisfied ? get(row, ['Service Advisor', 'Serv Adv name']) : 'CCE'
      }))
    }
  },
  S704: {
    label: 'S704 — Dissatisfied Tracking (Attend blank fakt)', category: 'psf_dissatisfied',
    required: [['Customer', 'Customer Name'], ['Reg No', 'Regn No'], ['Attend on']],
    transform: (row) => {
      if (get(row, ['Attend on'])) return { skip: 'Attend zala aahe' }
      const jcDate = parseDate(get(row, ['JC Date', 'Job Card Date']))
      const follow = parseDate(get(row, ['Followup Date', 'Follow-up Date']))
      return withService(base(row, {
        category: 'psf_dissatisfied', jc_no: null, closure_date: jcDate,
        due_date: jcDate ? addDaysISO(jcDate, 3) : (follow || addDaysISO(todayISO(), 3)), // CCE feedback/dissatisfied: due = closed JC date + 3 (Akshay rule, fakt yach categories sathi)
        dms_due_date: jcDate ? addDaysISO(jcDate, 7) : null,
        problem: [get(row, ['Problem Mentioned By Customer during followup', 'Problem Mentioned By Customer', 'Problem']),
          get(row, ['Mech Name']) && `Mechanic: ${get(row, ['Mech Name'])}`].filter(Boolean).join(' | ') || 'Dissatisfied — attend pending',
        assigned_name_raw: get(row, ['Serv Adv name', 'Service Advisor'])
      }))
    }
  }
}

export const missingColumns = (reportKey, headers) => {
  const have = new Set(headers.map(normHeader))
  return REPORTS[reportKey].required
    .filter(group => !group.some(a => have.has(normHeader(a))))
    .map(group => group[0])
}
export const guessReport = (fileName, headers) => {
  const f = String(fileName || '').toUpperCase(), h = headers.map(normHeader).join(' ')
  if (f.includes('S204')) return 'S204'
  if (f.includes('S904')) return 'S904'
  if (f.includes('S605')) return 'S605'
  if (f.includes('S704')) return 'S704'
  if (f.includes('S703')) return 'S703'
  if (f.includes('NPS')) return 'NPS'
  if (h.includes('jcstatus')) return 'S904'
  if (h.includes('attend on')) return 'S704'
  if (h.includes('nps rating')) return 'NPS'
  if (h.includes('parts value') && h.includes('amount')) return 'S204'
  if (h.includes('vehicle model')) return 'S605'
  return 'S204'
}
