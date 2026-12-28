-- Kalamkar Service Follow-up System — Database Design v1
-- Supabase (Postgres) madhe SQL Editor madhe paste karun Run karaycha.
-- Customer data ya file madhe NAHI. Fakt structure + security rules.
-- v2: Gemini review che 7 adjustments + daily auto-feed support.
-- Auth mapping: login email = mobile || '@kalamkar.local', password = 6-digit PIN.
-- Daily auto-feed: Mangu roz DMS export kadhun manager import page varun (kivha server-side
-- service_role ne, frontend var kadhich nahi) upsert karel; pratyek feed import_batches madhe log hoil.

create extension if not exists pgcrypto;

-- ============ 1. BRANCHES ============
create table public.branches (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,              -- 'phursungi'
  name text not null,                     -- 'Kalamkar Motors Phursungi'
  created_at timestamptz not null default now()
);
insert into public.branches (code, name)
values ('phursungi', 'Kalamkar Motors Phursungi')
on conflict (code) do nothing;

-- ============ 2. PROFILES (users) ============
-- id = Supabase Auth user id. Login: mobile@kalamkar.local + 6-digit PIN (password mhanun)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  name text not null,
  mobile text unique not null check (mobile ~ '^[6-9][0-9]{9}$'),
  role text not null check (role in
    ('manager','advisor','appointment_caller','psf_caller','technician','spare_parts')),
  dms_name_alias text[] not null default '{}',  -- DMS Excel spelling variations, auto-assign sathi
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============ 3. IMPORT BATCHES (pratyek Excel import cha record) ============
create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  source_report text not null,            -- S106 / S702 / S703 / S204 / S904 / S605 / NPS / S704 / MANUAL
  file_name text,
  period_from date,
  period_to date,
  rows_total int not null default 0,
  rows_inserted int not null default 0,
  rows_skipped_duplicate int not null default 0,
  feed_type text not null default 'manual' check (feed_type in ('manual','auto_daily')),
  status text not null default 'completed' check (status in ('running','completed','failed')),
  error_message text,
  imported_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

-- ============ 4. TASKS (mukhy table) ============
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  category text not null check (category in (
    'appointment_followup','psf_not_contacted','psf_dissatisfied',
    'not_invoiced','open_jc','zero_bill','paid_due','free_due','repeat_job','other')),
  job_type_raw text,                      -- DMS exact: '1st Free', 'PAID SERVICE', 'Running Repair'...
  service_type text check (service_type in ('free','paid','running_repair','psf','accident','other')),
  service_bucket text generated always as (
    case when lower(coalesce(job_type_raw,'')) like '%free%' or service_type = 'free'
           then 'free_service'
         when lower(coalesce(job_type_raw,'')) like '%paid%' or service_type = 'paid'
           then 'paid_service'
         when lower(coalesce(job_type_raw,'')) like '%running%' or service_type = 'running_repair'
           then 'running_repair'
         else coalesce(service_type,'other') end) stored,
  jc_no text,
  regn_no text,
  model_raw text,                         -- DMS madhil exact nav
  model_group text,                       -- merge kelela group, udaa. 'Jupiter 125'
  customer_name text,
  customer_mobile text check (customer_mobile is null or customer_mobile ~ '^[6-9][0-9]{9}$'),
  problem text,                           -- complaint / remark DMS madhun
  amount numeric(12,2),                   -- not-invoiced value / loss
  nps_score int check (nps_score between 0 and 10),
  nps_tag text generated always as (
    case when nps_score is null then null
         when nps_score <= 6 then 'detractor'
         when nps_score <= 8 then 'passive'
         else 'promoter' end) stored,
  oil_amt numeric(12,2),
  parts_amt_ex_oil numeric(12,2),         -- oil sodun parts amount
  -- Note: generated column dusrya generated column la reference karu shakat nahi,
  -- mhanun paid check ithe repeat kela aahe (service_bucket sarkhach logic).
  is_zero_parts_ex_oil boolean generated always as (
    (lower(coalesce(job_type_raw,'')) like '%paid%' or service_type = 'paid')
    and parts_amt_ex_oil is not null
    and parts_amt_ex_oil = 0) stored,
  closure_date date,                      -- JC closed date
  due_date date -- nullable: zero_bill review-only, due nahi,                 -- aapla internal due (PSF: closure+3)
  dms_due_date date,                      -- company due (PSF: closure+7)
  followup_round int not null default 1,  -- 1st, 2nd follow-up
  status text not null default 'pending' check (status in (
    'pending','call_not_picked','appointment_confirmed','next_date','attended','done','not_interested')),
  remark text,
  next_followup_date date,
  assigned_to uuid references public.profiles(id),
  assigned_name_raw text,                  -- DMS madhil nav, assign aadhi match sathi
  source_report text,
  import_batch_id uuid references public.import_batches(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  done_at timestamptz,
  period_year int generated always as
    (extract(year from coalesce(closure_date, due_date))::int) stored,
  period_month int generated always as
    (extract(month from coalesce(closure_date, due_date))::int) stored,
  phase int generated always as
    (case when extract(day from coalesce(closure_date, due_date)) <= 15 then 1 else 2 end) stored,
  -- Safe unique key: S106 appointment madhe jc_no null asu shakto, mhanun mobile fallback.
  import_key text generated always as (
    branch_id::text || '|' || category || '|' ||
    coalesce(jc_no, customer_mobile, regn_no, '') || '|' ||
    coalesce((closure_date - date '2000-01-01')::text, (due_date - date '2000-01-01')::text) || '|' ||
    followup_round::text) stored,
  unique (import_key)
);
create index tasks_assigned_status_due on public.tasks (assigned_to, status, due_date);
create index tasks_branch_category_status on public.tasks (branch_id, category, status);
create index tasks_due_date on public.tasks (due_date) where status <> 'done';
create index tasks_regn on public.tasks (regn_no);
create index tasks_customer_mobile on public.tasks (customer_mobile);
create index tasks_period_phase on public.tasks (period_year, period_month, phase, status);
create index tasks_alias_assign on public.profiles using gin (dms_name_alias);

-- ============ 5. TASK EVENTS (audit log) ============
create table public.task_events (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  actor_id uuid references public.profiles(id),
  field text not null,                    -- status / remark / assigned_to / next_followup_date
  old_value text,
  new_value text,
  created_at timestamptz not null default now()
);
create index task_events_task on public.task_events (task_id, created_at desc);

-- ============ 6. DAILY APPEND LOG (MTD snapshot) ============
create table public.daily_append_log (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  log_date date not null,
  metric text not null,                   -- total_inflow / paid / free / labour / parts / oil / express / amc
  mtd_value numeric(14,2) not null,
  source_report text,                     -- S401 / S602 / P401
  created_at timestamptz not null default now(),
  unique (branch_id, log_date, metric)
);

-- Model grouping: sagale Jupiter 125 Disc OBDIIB modes ekach group madhe, asech itar.
create or replace function public.normalize_model_group(raw text)
returns text language sql immutable as $$
  select case
    when raw is null then null
    when upper(raw) like '%JUPITER%125%' then 'Jupiter 125'
    when upper(raw) like '%JUPITER%' then 'Jupiter 110'
    when upper(raw) like '%IQUBE%' then 'iQube'
    when upper(raw) like '%NTORQ%' then 'NTORQ'
    when upper(raw) like '%APACHE%' then 'Apache'
    when upper(raw) like '%RAIDER%' then 'Raider'
    when upper(raw) like '%RONIN%' then 'Ronin'
    when upper(raw) like '%XL%100%' then 'XL100'
    else initcap(trim(raw)) end;
$$;

create or replace function public.tasks_model_group()
returns trigger language plpgsql as $$
begin
  if new.model_group is null then
    new.model_group := public.normalize_model_group(new.model_raw);
  end if;
  return new;
end $$;
create trigger tasks_model_group_trg before insert or update of model_raw on public.tasks
  for each row execute function public.tasks_model_group();

-- Auth email mapping helper (frontend login sathi)
create or replace function public.email_for_mobile(m text)
returns text language sql immutable as $$ select m || '@kalamkar.local' $$;

-- ============ HELPER FUNCTIONS ============
create or replace function public.is_manager()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role = 'manager' and is_active);
$$;

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and is_active);
$$;

create or replace function public.my_branch()
returns uuid language sql stable security definer set search_path = public as $$
  select branch_id from public.profiles where id = auth.uid() and is_active;
$$;

-- ============ TRIGGERS ============
-- updated_at + done_at auto
create or replace function public.tasks_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status = 'done' and old.status <> 'done' then
    new.done_at := now();
  elsif new.status <> 'done' then
    new.done_at := null;
  end if;
  return new;
end $$;
create trigger tasks_touch_trg before update on public.tasks
  for each row execute function public.tasks_touch();

-- Team member fakt status/remark/next_followup_date badlu shakto.
-- Customer data, assign, amount badlaycha adhikar fakt manager la.
create or replace function public.tasks_protect_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- manager kivha SQL editor/service context (auth.uid() null; anon la table grant nahiye)
  if public.is_manager() or auth.uid() is null then return new; end if;
  -- escalate_dissatisfied RPC context only: transaction-local flag set by the
  -- RPC after caller validation, for this one task/transition. Direct API
  -- updates cannot set GUCs, so they gain no new ability.
  if coalesce(current_setting('app.escalate_task_id', true), '') = old.id::text
     and old.category = 'psf_not_contacted'
     and new.category = 'psf_dissatisfied'
     and new.customer_name is not distinct from old.customer_name
     and new.customer_mobile is not distinct from old.customer_mobile
     and new.jc_no is not distinct from old.jc_no
     and new.regn_no is not distinct from old.regn_no
     and new.amount is not distinct from old.amount
     and new.oil_amt is not distinct from old.oil_amt
     and new.parts_amt_ex_oil is not distinct from old.parts_amt_ex_oil
     and new.due_date is not distinct from old.due_date then
    return new;
  end if;
  if new.customer_name is distinct from old.customer_name
     or new.customer_mobile is distinct from old.customer_mobile
     or new.jc_no is distinct from old.jc_no
     or new.regn_no is distinct from old.regn_no
     or new.amount is distinct from old.amount
     or new.oil_amt is distinct from old.oil_amt
     or new.parts_amt_ex_oil is distinct from old.parts_amt_ex_oil
     or new.assigned_to is distinct from old.assigned_to
     or new.category is distinct from old.category
     or new.due_date is distinct from old.due_date then
    raise exception 'Fakt status, remark aani next date badalta yeil';
  end if;
  return new;
end $$;
create trigger tasks_protect_trg before update on public.tasks
  for each row execute function public.tasks_protect_fields();

-- Audit log auto
create or replace function public.tasks_audit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    insert into public.task_events(task_id, actor_id, field, old_value, new_value)
    values (new.id, auth.uid(), 'status', old.status, new.status);
  end if;
  if new.remark is distinct from old.remark then
    insert into public.task_events(task_id, actor_id, field, old_value, new_value)
    values (new.id, auth.uid(), 'remark', old.remark, new.remark);
  end if;
  if new.assigned_to is distinct from old.assigned_to then
    insert into public.task_events(task_id, actor_id, field, old_value, new_value)
    values (new.id, auth.uid(), 'assigned_to', old.assigned_to::text, new.assigned_to::text);
  end if;
  if new.next_followup_date is distinct from old.next_followup_date then
    insert into public.task_events(task_id, actor_id, field, old_value, new_value)
    values (new.id, auth.uid(), 'next_followup_date',
            old.next_followup_date::text, new.next_followup_date::text);
  end if;
  return new;
end $$;
create trigger tasks_audit_trg after update on public.tasks
  for each row execute function public.tasks_audit();

-- ============ ROW LEVEL SECURITY ============
alter table public.branches enable row level security;
alter table public.profiles enable row level security;
alter table public.import_batches enable row level security;
alter table public.tasks enable row level security;
alter table public.task_events enable row level security;
alter table public.daily_append_log enable row level security;

-- Branches: sagale login users baghu shaktat
create policy branches_read on public.branches
  for select to authenticated using (true);

-- Profiles: swatacha profile sagalyanna; manager la sagale + badal
create policy profiles_read_own_or_manager on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_manager());
create policy profiles_manager_write on public.profiles
  for all to authenticated
  using (public.is_manager()) with check (public.is_manager());

-- Tasks: manager sagale (swatachya branch che); team fakt assigned_to = swata
create policy tasks_manager_all on public.tasks
  for all to authenticated
  using (public.is_manager() and branch_id = public.my_branch())
  with check (public.is_manager() and branch_id = public.my_branch());
-- is_active=false asalelya user cha juna token pan kaam karnar nahi.
-- Shivay manager ne Supabase Auth madhe user Ban/Disable pan karaycha.
create policy tasks_team_read_own on public.tasks
  for select to authenticated
  using (assigned_to = auth.uid() and public.is_active_user());
create policy tasks_team_update_own on public.tasks
  for update to authenticated
  using (assigned_to = auth.uid() and public.is_active_user())
  with check (assigned_to = auth.uid() and public.is_active_user());

-- Task events: manager sagale; team fakt swatachya task che
create policy events_manager_read on public.task_events
  for select to authenticated using (public.is_manager());
create policy events_team_read_own on public.task_events
  for select to authenticated
  using (public.is_active_user() and exists (select 1 from public.tasks t
                 where t.id = task_id and t.assigned_to = auth.uid()));

-- Import batches + daily log: fakt manager
create policy import_manager_all on public.import_batches
  for all to authenticated
  using (public.is_manager()) with check (public.is_manager());
create policy dailylog_manager_all on public.daily_append_log
  for all to authenticated
  using (public.is_manager()) with check (public.is_manager());

-- ============ MANAGER VIEWS (dashboard sathi) ============
create view public.v_user_progress with (security_invoker = true) as
select p.id, p.name, p.role,
  count(t.id) filter (where t.status <> 'done') as pending,
  count(t.id) filter (where t.status = 'done') as done,
  count(t.id) filter (where t.status <> 'done' and t.category <> 'zero_bill' and t.due_date < current_date) as overdue,
  count(t.id) filter (where t.done_at::date = current_date) as done_today,
  case when count(t.id) = 0 then 0
       else round(100.0 * count(t.id) filter (where t.status = 'done') / count(t.id), 1)
  end as progress_pct
from public.profiles p
left join public.tasks t on t.assigned_to = p.id
where p.is_active
group by p.id, p.name, p.role;

create view public.v_category_progress with (security_invoker = true) as
select branch_id, category,
  count(*) filter (where status <> 'done') as pending,
  count(*) filter (where status = 'done') as done,
  count(*) filter (where status <> 'done' and category <> 'zero_bill' and due_date < current_date) as overdue
from public.tasks
group by branch_id, category;

-- Paid zero-parts (ex-oil) KPI
create view public.v_zero_parts_kpi with (security_invoker = true) as
select branch_id,
  count(*) filter (where service_type = 'paid') as paid_jc,
  count(*) filter (where service_type = 'paid' and is_zero_parts_ex_oil) as paid_zero_parts,
  case when count(*) filter (where service_type = 'paid') = 0 then 0
       else round(100.0 * count(*) filter (where service_type = 'paid' and is_zero_parts_ex_oil)
                  / count(*) filter (where service_type = 'paid'), 1)
  end as zero_parts_pct
from public.tasks
where category in ('zero_bill','psf_not_contacted','psf_dissatisfied','appointment_followup')
group by branch_id;


-- Dissatisfied metrics (attended = done, green highlight sathi; SA-wise reconcile)
create view public.v_dissatisfied_metrics with (security_invoker = true) as
select branch_id, period_year, period_month, phase,
  count(*) as dissatisfied_total,
  count(*) filter (where status in ('attended','done')) as dissatisfied_attended,
  count(*) filter (where status not in ('attended','done')) as dissatisfied_pending,
  count(*) filter (where status not in ('attended','done') and due_date < current_date) as dissatisfied_overdue,
  count(*) filter (where status = 'done') as dissatisfied_closed
from public.tasks
where category = 'psf_dissatisfied'
group by branch_id, period_year, period_month, phase;

create view public.v_dissatisfied_by_sa with (security_invoker = true) as
select t.branch_id, t.period_year, t.period_month,
  coalesce(p.name, t.assigned_name_raw, 'Unassigned') as service_advisor,
  count(*) as dissatisfied_total,
  count(*) filter (where t.status in ('attended','done')) as dissatisfied_attended,
  count(*) filter (where t.status not in ('attended','done')) as dissatisfied_pending,
  count(*) filter (where t.status = 'done') as dissatisfied_closed
from public.tasks t
left join public.profiles p on p.id = t.assigned_to
where t.category = 'psf_dissatisfied'
group by t.branch_id, t.period_year, t.period_month,
         coalesce(p.name, t.assigned_name_raw, 'Unassigned');

-- Top complaints (manager dashboard)
create view public.v_top_complaints with (security_invoker = true) as
select branch_id, period_year, period_month, model_group,
  lower(trim(problem)) as complaint,
  count(*) as complaint_count,
  count(*) filter (where status <> 'done') as pending_count
from public.tasks
where problem is not null and trim(problem) <> ''
group by branch_id, period_year, period_month, model_group, lower(trim(problem));

-- Repeat / concern vehicles: ekach regn var 2+ tasks
create view public.v_concern_vehicles with (security_invoker = true) as
select branch_id, regn_no,
  max(customer_name) as customer_name,
  max(model_group) as model_group,
  count(*) as task_count,
  count(*) filter (where category = 'psf_dissatisfied') as dissatisfied_count,
  count(*) filter (where status <> 'done') as pending_count,
  max(closure_date) as last_closure_date
from public.tasks
where regn_no is not null
group by branch_id, regn_no
having count(*) >= 2;

-- Team task list: default sort overdue_days DESC, due_date ASC (frontend order by)
create view public.v_my_tasks with (security_invoker = true) as
select t.*,
  coalesce(t.next_followup_date, t.due_date) as effective_date,
  case when t.category = 'zero_bill' then 0 else greatest(current_date - coalesce(t.next_followup_date, t.due_date), 0) end as overdue_days,
  (t.category <> 'zero_bill' and t.status <> 'done' and coalesce(t.next_followup_date, t.due_date) < current_date) as is_overdue
from public.tasks t;



-- Team Quick Add: swata sathi, swatachya branch madhe task insert karu shakto.
create policy tasks_team_insert_own on public.tasks
  for insert to authenticated
  with check (assigned_to = auth.uid()
              and branch_id = public.my_branch()
              and public.is_active_user());


-- Data API grants (RLS rows restrict karel; grant nasel tar 42501 permission denied)
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.branches, public.profiles, public.tasks,
  public.task_events, public.import_batches, public.daily_append_log to authenticated;
grant select on public.v_user_progress, public.v_category_progress, public.v_zero_parts_kpi,
  public.v_dissatisfied_metrics, public.v_dissatisfied_by_sa, public.v_top_complaints,
  public.v_concern_vehicles, public.v_my_tasks to authenticated;

-- ============ SAFE UPSERT RULE (import sathi, sarvat mahatvacha) ============
-- ON CONFLICT (import_key) DO UPDATE kartana he columns KADHICH update karayche NAHIT:
--   status, remark, next_followup_date, assigned_to, done_at
-- Fakt DMS factual columns update karayche:
--   amount, nps_score, closure_date, dms_due_date, oil_amt, parts_amt_ex_oil,
--   problem, model_raw, customer_name, customer_mobile, assigned_name_raw
-- Import 100-100 rows chya batch madhe, progress dakhavun.
-- Daily auto-feed Phase 2: Supabase Edge Function + secret header token,
-- fakt tasks upsert + daily_append_log insert, delete permission nahi.
-- service_role key AI assistant / frontend la kadhich dyaychi nahi.

-- ============ CCE DISSATISFIED -> SA ESCALATION RPC ============
-- Same as supabase/escalate-dissatisfied.sql (run that file on the live DB;
-- included here so a fresh setup has it). No RLS policy change; due_date untouched.
-- ============ 2. Escalation RPC ============
create or replace function public.escalate_dissatisfied(task_id uuid, new_remark text)
returns table (escalated_task_id uuid, new_assigned_to uuid, advisor_assigned boolean)
language plpgsql security definer set search_path = public as $$
declare
  caller public.profiles%rowtype;
  t public.tasks%rowtype;
  advisor_id uuid;
  clean_remark text;
begin
  if auth.uid() is null then
    raise exception 'Login required';
  end if;

  select * into caller
  from public.profiles
  where id = auth.uid() and is_active;
  if not found then
    raise exception 'Active user profile not found';
  end if;

  select * into t
  from public.tasks
  where id = task_id
  for update;
  if not found then
    raise exception 'Task not found';
  end if;
  if t.category <> 'psf_not_contacted' then
    raise exception 'Only PSF Call Pending tasks can be escalated';
  end if;
  if t.status in ('done', 'not_interested') then
    raise exception 'Closed tasks cannot be escalated';
  end if;
  if caller.branch_id <> t.branch_id then
    raise exception 'Task belongs to another branch';
  end if;
  if caller.role <> 'manager' and t.assigned_to is distinct from auth.uid() then
    raise exception 'You can escalate only your assigned tasks';
  end if;

  clean_remark := left(trim(coalesce(new_remark, '')), 2000);
  if clean_remark = '' then
    clean_remark := 'Dissatisfied — Customer Voice:';
  end if;

  -- Deterministic pick: earliest-created active advisor in the same branch.
  -- No advisor yet -> keep current assignee; manager reassigns later.
  select p.id into advisor_id
  from public.profiles p
  where p.branch_id = t.branch_id
    and p.role = 'advisor'
    and p.is_active
  order by p.created_at asc, p.id asc
  limit 1;

  perform set_config('app.escalate_task_id', t.id::text, true);
  update public.tasks
  set category = 'psf_dissatisfied',
      status = 'pending',
      remark = clean_remark,
      assigned_to = coalesce(advisor_id, t.assigned_to)
  where id = t.id;
  perform set_config('app.escalate_task_id', '', true);

  return query select t.id, coalesce(advisor_id, t.assigned_to), advisor_id is not null;
end $$;

revoke all on function public.escalate_dissatisfied(uuid, text) from public;
revoke all on function public.escalate_dissatisfied(uuid, text) from anon;
grant execute on function public.escalate_dissatisfied(uuid, text) to authenticated;
