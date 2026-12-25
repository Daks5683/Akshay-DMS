import { useCallback, useEffect, useState } from 'react'
import { supabase, createSignupClient } from '../lib/supabase.js'

const ROLES = {
  manager: 'Manager',
  advisor: 'Service Advisor',
  appointment_caller: 'Appointment Caller',
  psf_caller: 'CCE / PSF Caller',
  technician: 'Technician',
  spare_parts: 'Spare Parts'
}

export default function Users({ profile }) {
  const [users, setUsers] = useState([])
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [role, setRole] = useState('advisor')
  const [pin, setPin] = useState('')
  const [alias, setAlias] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('profiles').select('*').order('name')
    if (error) { setError(error.message); return }
    setUsers(data || [])
  }, [])
  useEffect(() => { load() }, [load])

  async function addUser() {
    setMsg(''); setError('')
    const cleanMobile = mobile.replace(/\D/g, '').slice(-10)
    if (!name.trim()) return setError('Nav taka')
    if (!/^[6-9][0-9]{9}$/.test(cleanMobile)) return setError('Mobile number barobar taka (10 digit)')
    if (!/^[0-9]{6}$/.test(pin)) return setError('PIN 6 digit cha pahije')
    if (['123456', '000000', '111111'].includes(pin) || pin === cleanMobile.slice(-6))
      return setError('Ha PIN khup sopa aahe, dusra taka')
    if (users.some(u => u.mobile === cleanMobile)) return setError('Ha mobile already user madhe aahe')
    setBusy(true)
    try {
      // Vegala client: manager cha login session badalnar nahi
      const signup = createSignupClient()
      const { data, error: signErr } = await signup.auth.signUp({
        email: `${cleanMobile}@kalamkar.local`,
        password: pin
      })
      if (signErr) throw new Error(signErr.message)
      const uid = data?.user?.id
      if (!uid || (data.user.identities && data.user.identities.length === 0))
        throw new Error('Ha mobile already registered aahe. Dusra mobile vapra kivha manager la sanga.')
      const aliases = [...new Set([
        name.trim().toLowerCase(),
        name.trim().toLowerCase().split(' ')[0],
        ...alias.split(',').map(a => a.trim().toLowerCase()).filter(Boolean)
      ])]
      const { error: profErr } = await supabase.from('profiles').insert({
        id: uid,
        branch_id: profile.branch_id,
        name: name.trim(),
        mobile: cleanMobile,
        role,
        dms_name_alias: aliases,
        is_active: true
      })
      if (profErr) throw new Error('Login banla pan profile save zala nahi: ' + profErr.message)
      setMsg(`${name.trim()} cha login banla ✓ Mobile ${cleanMobile} + PIN ne login karaycha. PIN tyala sanga, ithe save hot nahi.`)
      setName(''); setMobile(''); setPin(''); setAlias('')
      load()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function toggleActive(u) {
    if (u.id === profile.id) return
    const { error } = await supabase.from('profiles').update({ is_active: !u.is_active }).eq('id', u.id)
    if (error) { setError(error.message); return }
    setMsg(`${u.name} ${u.is_active ? 'inactive kela — ata login/data access band' : 'active kela ✓'}`)
    load()
  }

  return (
    <section className="space-y-4">
      <h2 className="text-xl font-black">Users</h2>

      <div className="rounded-2xl bg-white p-4 shadow-sm space-y-3">
        <h3 className="font-black">+ Navin User Add Kara</h3>
        <input placeholder="Purna nav (udaa. Siddhu Dhobi)" value={name} onChange={e => setName(e.target.value)} />
        <input placeholder="Mobile number (10 digit)" inputMode="numeric" maxLength={10}
          value={mobile} onChange={e => setMobile(e.target.value.replace(/\D/g, ''))} />
        <select value={role} onChange={e => setRole(e.target.value)}>
          {Object.entries(ROLES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <input placeholder="6-digit PIN (user la sangaycha)" inputMode="numeric" maxLength={6} type="password"
          value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} />
        <input placeholder="DMS madhe nav vegale asel tar (optional, comma ne vegale)" value={alias}
          onChange={e => setAlias(e.target.value)} />
        <button className="btn bg-kred w-full" disabled={busy} onClick={addUser}>
          {busy ? 'User banavto aahe…' : 'User Add Kara'}
        </button>
        <p className="text-xs text-slate-500">
          User fakt mobile + PIN ne login karel. Tyala fakt tyala assign kelele tasks distil.
          PIN visarla tar manager la Supabase madhun reset karava lagel.
        </p>
        {msg && <p className="rounded-xl bg-green-50 p-3 font-semibold text-green-800">{msg}</p>}
        {error && <p className="rounded-xl bg-red-50 p-3 font-semibold text-red-700">{error}</p>}
      </div>

      <div className="rounded-2xl bg-white p-4 shadow-sm">
        <h3 className="font-black mb-2">Team ({users.length})</h3>
        {users.map(u => (
          <div key={u.id} className="flex items-center justify-between gap-2 border-t py-3">
            <div>
              <div className="font-bold">{u.name} {!u.is_active && <span className="text-red-600 text-xs">INACTIVE</span>}</div>
              <div className="text-sm text-slate-500">{ROLES[u.role] || u.role} • {u.mobile}</div>
            </div>
            {u.id !== profile.id && (
              <button className={`chip ${u.is_active ? 'bg-red-50 text-red-700 border-red-200' : 'bg-green-50 text-green-700 border-green-200'}`}
                onClick={() => toggleActive(u)}>
                {u.is_active ? 'Inactive kara' : 'Active kara'}
              </button>
            )}
          </div>
        ))}
        {users.length === 0 && <p className="text-sm text-slate-500">Users load hotayet…</p>}
      </div>
    </section>
  )
}
