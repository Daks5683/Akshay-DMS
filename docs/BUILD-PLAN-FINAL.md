# Kalamkar Service Follow-up — Final Build Plan (Gemini review nantar)
Date: 25-12-2026

## Phase 1 MVP (lavkar live)
1. Supabase project + SQL v2 run (RLS, security_invoker views, audit, is_active check)
2. Users: manager + team, mobile + 6-digit PIN (common PIN band: 123456/000000/mobile che shevatche 6 nahi), dms_name_alias
3. Manager Excel Import AADHI (Team View chya aadhi — real data var UI test): S204, S904, S605, NPS, S704. SheetJS browser madhe, 100-100 batch, progress bar, safe upsert (status/remark/next_date/assigned_to overwrite NAHI)
4. Login + Team View: My Tasks overdue_days DESC, filters Today/Overdue/2nd Follow-up/Phase/Month, Call tel: + WhatsApp wa.me, status+remark save. Save fail zala tar clear error, remark clear hou dyaycha nahi. 3 wrong PIN nantar 30 sec frontend lock (workshop Wi-Fi IP block talayla)
5. Manager View: user-wise pending/done/overdue, category counts, reassign dropdown, dissatisfied attended/pending
6. Quick Add Task form (Priya/Sarika/PSF caller sathi, S106 detail list yeiparyant manual entry)
7. Cloudflare Pages deploy + PWA Add to Home Screen
8. Testing: RLS bypass test DevTools Console/Network madhun dusryacha task read/update try karun; duplicate import test; inactive user token test; mobile layout

## Phase 2
- Daily auto feed: Supabase Edge Function + secret header token (service_role key Mangu/frontend la nahi), fakt upsert + daily log, delete nahi. Toparyant Mangu manager import page varun roz feed karel.
- daily_append_log MTD charts, SA printable remark sheet, top complaints/concern vehicles analytics
- S106/PSF detail report automation (DMS madhe SMR/Service Reminder/Follow-up Detail report shodhaycha)
- Offline sync queue (Phase 1 madhe nahi)

## Notes
- Supabase free: ~1 lakh rows/varsha, 500MB 4-5 varsha purel. Risk fakt 7 divas inactivity pause — team roz vaparnar mhanun nahi. Varshatun ekda task_events CSV backup + clean.
- User sodla tar: profiles.is_active=false + Supabase Auth Ban/Disable donhi.
- Views sagale security_invoker=true (SQL v2 madhe already).

## Implementation decisions (Gemini round 2, 25-12-2026)
- Frontend: React + Vite + Tailwind + vite-plugin-pwa (registerType prompt, update banner, _headers no-cache)
- Folder: src/lib, src/parsers (importConfig, excelReader, normalize), src/pages, src/components
- Users Phase 1: Supabase Dashboard manual Add User + profiles insert; PIN reset manager dashboard madhun. Add User page Phase 2 Edge Function.
- Import: config-driven mapper, header auto-detect 15 rows, missing column alert+stop. Actual headers IMPORT-CONFIG.md madhe lock.
- Auto-assign: exact normalized alias, match nahi = Unassigned queue + red badge, fuzzy nahi.
- Lifecycle: done = pending view madhun gayab, Done Today tab madhe disel. due_date fixed SLA, effective_date=coalesce(next_followup_date,due_date) sort/filter sathi (SQL view update). 2nd follow-up manual button (detractor/no-answer var).
- Dashboard: KPI views + period filters, drill-down direct paginated query, audit UUID->name frontend map.
- Backup: Manager Download CSV/Excel button, dar Shaniwari Drive var date-wise save.
- Testing: RLS bypass DevTools test + 10 must-pass cases (BUILD plan madhe).
- Blank deploy login nantar lagech Cloudflare var, pratyek step phone var live test.
