// Manager-only user creation. Public sign-up stays OFF.
// Caller must be an active manager profile. Service role key is
// provided automatically by Supabase Edge Functions runtime.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const authHeader = req.headers.get('Authorization') || ''

  // Identify caller from their JWT
  const callerClient = createClient(url, anon, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: { user: caller }, error: callerErr } = await callerClient.auth.getUser()
  if (callerErr || !caller) return json({ error: 'Not signed in' }, 401)

  const admin = createClient(url, service)

  // Caller must be an active manager
  const { data: profile, error: profErr } = await admin
    .from('profiles')
    .select('id, branch_id, role, is_active')
    .eq('id', caller.id)
    .single()
  if (profErr || !profile || profile.role !== 'manager' || !profile.is_active) {
    return json({ error: 'Only an active manager can create users' }, 403)
  }

  const body = await req.json().catch(() => ({}))
  const name = String(body.name || '').trim()
  const mobile = String(body.mobile || '').replace(/\D/g, '').slice(-10)
  const pin = String(body.pin || '')
  const role = String(body.role || 'advisor')
  const aliasInput = String(body.alias || '')
  const ROLES = ['manager', 'advisor', 'appointment_caller', 'psf_caller', 'technician', 'spare_parts']

  if (!name) return json({ error: 'Name required' }, 400)
  if (!/^[6-9][0-9]{9}$/.test(mobile)) return json({ error: 'Mobile must be 10 digits' }, 400)
  if (!/^[0-9]{6}$/.test(pin)) return json({ error: 'PIN must be 6 digits' }, 400)
  if (['123456', '000000', '111111'].includes(pin) || pin === mobile.slice(-6)) {
    return json({ error: 'This PIN is too simple, choose another' }, 400)
  }
  if (!ROLES.includes(role)) return json({ error: 'Invalid role' }, 400)

  const { data: existing } = await admin.from('profiles').select('id').eq('mobile', mobile).maybeSingle()
  if (existing) return json({ error: 'This mobile already exists as a user' }, 409)

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: `${mobile}@kalamkar.local`,
    password: pin,
    email_confirm: true,
  })
  if (createErr || !created?.user) {
    return json({ error: createErr?.message || 'User creation failed' }, 400)
  }

  const aliases = [...new Set([
    name.toLowerCase(),
    name.toLowerCase().split(' ')[0],
    ...aliasInput.split(',').map((a: string) => a.trim().toLowerCase()).filter(Boolean),
  ])]

  const { error: insertErr } = await admin.from('profiles').insert({
    id: created.user.id,
    branch_id: profile.branch_id,
    name,
    mobile,
    role,
    dms_name_alias: aliases,
    is_active: true,
  })
  if (insertErr) {
    await admin.auth.admin.deleteUser(created.user.id)
    return json({ error: 'Profile save failed: ' + insertErr.message }, 400)
  }

  return json({ ok: true, id: created.user.id, name, mobile, role })
})
