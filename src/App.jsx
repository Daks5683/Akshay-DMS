import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { supabase, envReady } from './lib/supabase.js'
import Login from './pages/Login.jsx'
import TeamTasks from './pages/TeamTasks.jsx'
import QuickAdd from './pages/QuickAdd.jsx'
import ManagerDashboard from './pages/ManagerDashboard.jsx'
import ImportPage from './pages/ImportPage.jsx'
import Users from './pages/Users.jsx'

function UpdateBanner() {
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW()
  if (!needRefresh) return null
  return (
    <div className="fixed bottom-3 left-3 right-3 z-50 flex items-center justify-between gap-2 rounded-2xl bg-slate-900 p-3 text-white shadow-xl sm:left-auto sm:right-4 sm:w-96">
      <span className="font-semibold text-sm">Navin update available aahe</span>
      <button className="btn bg-kred !py-2" onClick={() => updateServiceWorker(true)}>Refresh kara</button>
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState(undefined)
  const [profile, setProfile] = useState(undefined)
  const [tab, setTab] = useState(null)

  useEffect(() => {
    if (!envReady) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) { setProfile(null); return }
    setProfile(undefined)
    supabase.from('profiles').select('*').eq('id', session.user.id).single()
      .then(({ data, error }) => {
        setProfile(error ? null : data)
        if (data) setTab(data.role === 'manager' ? 'dashboard' : 'tasks')
      })
  }, [session])

  if (!envReady) return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="max-w-md rounded-3xl bg-white p-6 shadow">
        <h1 className="text-xl font-black text-kred">Setup baki aahe</h1>
        <p className="mt-2 text-sm">Supabase URL / anon key set kelela nahi. <code>.env.local</code> madhe (kivha Cloudflare Pages env madhe)
        <code> VITE_SUPABASE_URL</code> aani <code>VITE_SUPABASE_ANON_KEY</code> taka, mag parat build/deploy kara.
        <code> .env.example</code> madhe format aahe.</p>
      </div>
    </main>
  )
  if (session === undefined || (session && profile === undefined))
    return <main className="min-h-screen flex items-center justify-center font-bold">Load hotay…</main>
  if (!session) return <><Login /><UpdateBanner /></>
  if (!profile) return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="max-w-md rounded-3xl bg-white p-6 shadow text-center">
        <h1 className="text-xl font-black text-kred">Profile sapadla nahi</h1>
        <p className="mt-2 text-sm">Login zala, pan profiles table madhe tumcha record nahi kivha account inactive aahe. Manager la sanga.</p>
        <button className="btn bg-kred mt-4" onClick={() => supabase.auth.signOut()}>Logout</button>
      </div>
    </main>
  )

  const isManager = profile.role === 'manager'
  const tabs = isManager
    ? [['dashboard', 'Dashboard'], ['users', 'Users'], ['import', 'Import'], ['tasks', 'Maze Tasks'], ['quick', '+ Quick Add']]
    : [['tasks', 'Maze Tasks'], ['quick', '+ Quick Add']]

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 bg-gradient-to-r from-kred to-kblue text-white shadow">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3">
          <div>
            <div className="font-black leading-tight">KALAMKAR MOTORS</div>
            <div className="text-xs opacity-90">{profile.name} • {profile.role.replace('_', ' ')}</div>
          </div>
          <button className="rounded-xl bg-white/20 px-3 py-2 font-bold" onClick={() => supabase.auth.signOut()}>Logout</button>
        </div>
        <nav className="mx-auto hidden max-w-7xl gap-1 overflow-x-auto px-3 pb-2 sm:flex">
          {tabs.map(([key, label]) => (
            <button key={key} onClick={() => setTab(key)}
              className={`whitespace-nowrap rounded-full px-4 py-2 font-bold ${tab === key ? 'bg-white text-kred' : 'bg-white/20 text-white'}`}>
              {label}
            </button>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-7xl p-3 pb-24 sm:pb-16">
        {tab === 'dashboard' && isManager && <ManagerDashboard profile={profile} />}
        {tab === 'import' && isManager && <ImportPage profile={profile} />}
        {tab === 'users' && isManager && <Users profile={profile} />}
        {tab === 'tasks' && <TeamTasks profile={profile} />}
        {tab === 'quick' && <QuickAdd profile={profile} />}
      </main>
      <nav className="fixed bottom-0 left-0 right-0 z-40 grid bg-white shadow-[0_-2px_12px_rgba(0,0,0,.12)] sm:hidden" style={{gridTemplateColumns:`repeat(${tabs.length},1fr)`}}>
        {tabs.map(([key,label])=>(
          <button key={key} onClick={()=>setTab(key)} className={`py-3 text-[11px] font-bold ${tab===key?'text-kred border-t-4 border-kred':'text-slate-500 border-t-4 border-transparent'}`}>{label.replace('+ ','')}</button>
        ))}
      </nav>
      <UpdateBanner />
    </div>
  )
}
