import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { supabase, envReady } from './lib/supabase.js'
import { LOGO_URL } from './lib/logo.js'
import Login from './pages/Login.jsx'
import TeamTasks from './pages/TeamTasks.jsx'
import TasksPage from './pages/TasksPage.jsx'
import QuickAdd from './pages/QuickAdd.jsx'
import ManagerDashboard from './pages/ManagerDashboard.jsx'
import ImportPage from './pages/ImportPage.jsx'
import Users from './pages/Users.jsx'
import Appointments from './pages/Appointments.jsx'

function UpdateBanner() {
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW()
  if (!needRefresh) return null
  return (
    <div className="fixed bottom-20 lg:bottom-3 left-3 right-3 z-50 flex items-center justify-between gap-2 rounded-2xl bg-slate-900 p-3 text-white shadow-xl sm:left-auto sm:right-4 sm:w-96">
      <span className="font-semibold text-sm">New update available</span>
      <button className="btn bg-[#3730A3] !py-2" onClick={() => updateServiceWorker(true)}>Refresh</button>
    </div>
  )
}

const Icon = ({ d }) => (
  <svg className="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
    <path strokeLinecap="round" strokeLinejoin="round" d={d} />
  </svg>
)
const ICONS = {
  dashboard: 'M4 5a1 1 0 011-1h4v6H5a1 1 0 01-1-1V5zm11-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4V4zM4 14a1 1 0 011-1h4v6H5a1 1 0 01-1-1v-4zm11-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4v-6z',
  tasks: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  completed: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
  users: 'M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 015-3.87m6-1.13a4 4 0 10-4-4m4 4a4 4 0 01-4-4m4 4v.01',
  import: 'M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M12 4v12m0 0l-4-4m4 4l4-4',
  quick: 'M12 5v14M5 12h14',
  appointments: 'M8 7V3m8 4V3M4 11h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z',
}

export default function App() {
  const [session, setSession] = useState(undefined)
  const [profile, setProfile] = useState(undefined)
  const [tab, setTab] = useState(null)
  const now = new Date()
  // Shared period: dashboard counts and task list always match. Phase 1 default.
  const [period, setPeriod] = useState({ year: now.getFullYear(), month: now.getMonth() + 1, phase: 'phase1' })
  // Filter handed from dashboard thumbnail to Tasks page; nonce forces a fresh page.
  const [taskFilter, setTaskFilter] = useState({ category: 'all', status: 'all', nonce: 0 })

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
        <h1 className="text-xl font-black text-[#3730A3]">Setup Pending</h1>
        <p className="mt-2 text-sm">Supabase URL / anon key is not set. Set
        <code> VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in <code>.env.local</code> (or hosting env), then rebuild/deploy.
        <code> .env.example</code> has the format.</p>
      </div>
    </main>
  )
  if (session === undefined || (session && profile === undefined))
    return <main className="min-h-screen flex items-center justify-center font-bold">Loading…</main>
  if (!session) return <><Login /><UpdateBanner /></>
  if (!profile) return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="max-w-md rounded-3xl bg-white p-6 shadow text-center">
        <h1 className="text-xl font-black text-[#3730A3]">Profile Not Found</h1>
        <p className="mt-2 text-sm">Logged in, but no profile record found or account is inactive. Contact the manager.</p>
        <button className="btn bg-[#3730A3] mt-4" onClick={() => supabase.auth.signOut()}>Logout</button>
      </div>
    </main>
  )

  const isManager = profile.role === 'manager'
  // [key, full label (sidebar), short label (mobile bottom nav)]
  const nav = isManager
    ? [['dashboard', 'Dashboard', 'Home'], ['appointments', 'Appointments', 'Appts'], ['tasks', 'Tasks', 'Tasks'], ['completed', 'Completed', 'Done'], ['users', 'Users', 'Users'], ['import', 'Import', 'Import'], ['quick', 'Quick Add', 'Add']]
    : [['appointments', 'Appointments', 'Appts'], ['tasks', 'My Tasks', 'Tasks'], ['quick', 'Quick Add', 'Add']]
  const titles = {
    dashboard: 'Dashboard', tasks: isManager ? 'Tasks' : 'My Tasks', completed: 'Completed Tasks',
    users: 'Users', import: 'Import', quick: 'Quick Add', appointments: 'Appointments',
  }

  const go = (key) => {
    if (key === 'tasks') setTaskFilter(f => ({ category: 'all', status: 'all', nonce: f.nonce + 1 }))
    if (key === 'completed') setTaskFilter(f => ({ category: 'completed', status: 'all', nonce: f.nonce + 1 }))
    setTab(key)
    window.scrollTo({ top: 0 })
  }
  const openCategory = (category, status = 'all') => {
    setTaskFilter(f => ({ category, status, nonce: f.nonce + 1 }))
    setTab(category === 'completed' ? 'completed' : 'tasks')
    window.scrollTo({ top: 0 })
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] lg:flex">
      {/* Sidebar (PC) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:h-screen lg:sticky lg:top-0 bg-white border-r border-slate-200">
        <div className="px-5 py-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <img src={LOGO_URL} alt="Kalamkar Motors" className="h-10 w-10 rounded-xl object-cover border border-slate-200" />
            <div>
              <div className="font-black leading-tight">KALAMKAR MOTORS</div>
              <div className="text-[11px] text-slate-500">Phursungi Service Follow-up</div>
            </div>
          </div>
        </div>
        <nav className="flex-1 space-y-1 px-3 py-4">
          {nav.map(([key, label]) => (
            <button key={key} onClick={() => go(key)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold ${tab === key ? 'bg-indigo-50 text-[#3730A3]' : 'text-slate-600 hover:bg-slate-50'}`}>
              <Icon d={ICONS[key]} />{label}
            </button>
          ))}
        </nav>
        <div className="border-t border-slate-100 px-5 py-4">
          <div className="text-sm font-bold truncate">{profile.name}</div>
          <div className="text-[11px] capitalize text-slate-500">{profile.role.replace(/_/g, ' ')}</div>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex-1 min-w-0">
        <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
          <div className="flex items-center justify-between gap-3 px-4 lg:px-6 py-3">
            <div className="min-w-0">
              <h1 className="text-base lg:text-lg font-bold tracking-tight truncate">{titles[tab] || 'Kalamkar Motors'}</h1>
              <p className="text-[11px] text-slate-500 lg:hidden">Kalamkar Motors • Phursungi</p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="hidden sm:block text-right">
                <div className="text-sm font-bold leading-tight">{profile.name}</div>
                <div className="text-[11px] capitalize text-slate-500">{profile.role.replace(/_/g, ' ')}</div>
              </div>
              <button className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                onClick={() => supabase.auth.signOut()}>Logout</button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl p-4 lg:p-6 pb-24 lg:pb-8">
          {tab === 'dashboard' && isManager &&
            <ManagerDashboard profile={profile} period={period} setPeriod={setPeriod} onOpenCategory={openCategory} />}
          {(tab === 'tasks' || tab === 'completed') && isManager &&
            <TasksPage key={`${tab}-${taskFilter.nonce}`} profile={profile} period={period} setPeriod={setPeriod}
              initialCategory={taskFilter.category} initialStatus={taskFilter.status} />}
          {tab === 'tasks' && !isManager && <TeamTasks profile={profile} />}
          {tab === 'import' && isManager && <ImportPage profile={profile} />}
          {tab === 'users' && isManager && <Users profile={profile} />}
          {tab === 'quick' && <QuickAdd profile={profile} />}
          {tab === 'appointments' && <Appointments profile={profile} />}
        </main>
      </div>

      {/* Bottom nav (mobile) */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 flex overflow-x-auto bg-white border-t border-slate-200 shadow-[0_-2px_12px_rgba(0,0,0,.08)] lg:hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {nav.map(([key, , shortLabel]) => (
          <button key={key} onClick={() => go(key)} aria-label={shortLabel}
            className={`flex min-w-[52px] flex-1 flex-col items-center gap-0.5 whitespace-nowrap px-1 py-2 text-[10px] font-bold ${tab === key ? 'text-[#3730A3]' : 'text-slate-500'}`}>
            <Icon d={ICONS[key]} />{shortLabel}
          </button>
        ))}
      </nav>
      <UpdateBanner />
    </div>
  )
}
