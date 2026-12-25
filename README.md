# Kalamkar Service Follow-up

User-wise service follow-up web app — Kalamkar Motors Phursungi.
Team login (mobile + 6-digit PIN) karun fakt swatacha data baghto; manager la sagala dashboard.

## Stack
React + Vite + Tailwind + PWA, Supabase (Postgres + Auth + RLS), Cloudflare Pages.
Database schema: `supabase/schema.sql` · Plan: `docs/BUILD-PLAN-FINAL.md` · Import mapping: `docs/IMPORT-CONFIG.md`

## Local run
```bash
npm install
cp .env.example .env.local   # VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY (publishable) taka
npm run dev
```

## Deploy (Cloudflare Pages)
- Build command: `npm run build` · Output: `dist`
- Env vars: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (fakt publishable/anon key; service_role kadhich nahi)
- `.env.local` git madhe jat nahi (.gitignore madhe aahe)

## Users
Phase 1: Supabase Dashboard → Authentication → Add User (`mobile@kalamkar.local` + 6-digit PIN),
mag `profiles` table madhe row (name, mobile, role, branch_id, dms_name_alias lowercase madhe).
PIN reset manager Supabase Dashboard madhun karel.
