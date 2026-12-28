import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { LOGO_URL } from '../lib/logo.js'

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
    if (!/^[6-9][0-9]{9}$/.test(mobile)) { setError('Enter a valid 10-digit mobile number'); return }
    if (!/^[0-9]{6}$/.test(pin)) { setError('PIN must be 6 digits'); return }
    setBusy(true); setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: `${mobile}@kalamkar.local`, password: pin })
    setBusy(false)
    if (error) {
      const f = fails + 1; setFails(f)
      if (f >= 3) { setLockTill(Date.now() + 30000); setFails(0); setError('3 failed attempts. Wait 30 seconds, then try again.') }
      else setError('Mobile or PIN is incorrect. Please check again.')
    }
  }
  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-b from-[#0F3D7A] via-white to-blue-100">
      <form onSubmit={submit} className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl">
        <div className="text-center mb-5">
          <img src={LOGO_URL} alt="Kalamkar Motors" className="mx-auto mb-2 h-20 w-20 rounded-2xl object-cover border border-slate-200" />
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
          {locked > 0 ? `Wait… ${locked}s` : busy ? 'Logging in…' : 'Login'}
        </button>
        <p className="mt-3 text-center text-xs text-slate-500">Forgot PIN? Contact the manager.</p>
      </form>
    </main>
  )
}
