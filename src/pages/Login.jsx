import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase.js'

export default function Login() {
  const [mobile, setMobile] = useState('')
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [fails, setFails] = useState(0)
  const [lockTill, setLockTill] = useState(0)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t) }, [])
  const locked = Math.max(0, Math.ceil((lockTill - now) / 1000))

  async function submit(e) {
    e.preventDefault()
    if (locked > 0) return
    if (!/^[6-9][0-9]{9}$/.test(mobile)) { setError('Barobar 10-digit mobile number taka'); return }
    if (!/^[0-9]{6}$/.test(pin)) { setError('PIN 6-digit asava'); return }
    setBusy(true); setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: `${mobile}@kalamkar.local`, password: pin })
    setBusy(false)
    if (error) {
      const f = fails + 1; setFails(f)
      if (f >= 3) { setLockTill(Date.now() + 30000); setFails(0); setError('3 vela chukla. 30 second thamba, mag parat try kara.') }
      else setError('Mobile kivha PIN chukla. Parat check kara.')
    }
  }
  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-b from-[#0F3D7A] via-white to-blue-100">
      <form onSubmit={submit} className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl">
        <div className="text-center mb-5">
          <div className="mx-auto mb-2 flex h-16 w-16 items-center justify-center rounded-2xl bg-kred text-3xl font-black text-white">K</div>
          <h1 className="text-2xl font-black">KALAMKAR MOTORS</h1>
          <p className="text-sm font-semibold text-kblue">Phursungi Service • Follow-up</p>
        </div>
        <label className="block font-semibold">Mobile Number
          <input inputMode="numeric" autoComplete="username" maxLength="10" value={mobile}
            onChange={e => setMobile(e.target.value.replace(/\D/g, ''))} placeholder="10-digit mobile" />
        </label>
        <label className="mt-3 block font-semibold">6-Digit PIN
          <input type="password" inputMode="numeric" autoComplete="current-password" maxLength="6" value={pin}
            onChange={e => setPin(e.target.value.replace(/\D/g, ''))} placeholder="••••••" />
        </label>
        {error && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}
        <button className="btn bg-kred w-full mt-4 text-lg" disabled={busy || locked > 0}>
          {locked > 0 ? `Thamba… ${locked}s` : busy ? 'Login hotay…' : 'Login kara'}
        </button>
        <p className="mt-3 text-center text-xs text-slate-500">PIN visarla tar Manager la sanga.</p>
      </form>
    </main>
  )
}
