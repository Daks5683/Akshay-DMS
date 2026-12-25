import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY
export const envReady = Boolean(url && anon && !anon.includes('PASTE_'))
export const supabase = envReady ? createClient(url, anon) : null
// Manager navin user banavtana vegala client, jenekarun manager cha session badalnar nahi
export const createSignupClient = () => createClient(url, anon, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
})
