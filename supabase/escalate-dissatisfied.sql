-- Kalamkar Service Follow-up — CCE Dissatisfied -> Service Advisor escalation
-- Run once in Supabase SQL Editor (project: kalamkar-service).
--
-- What this does:
--   Adds public.escalate_dissatisfied(task_id, new_remark), a SECURITY DEFINER
--   RPC so an assigned CCE/PSF caller can escalate a psf_not_contacted task to
--   psf_dissatisfied and auto-assign it to an active 'advisor' in the same
--   branch. Direct table updates by team members stay blocked by RLS +
--   tasks_protect_fields exactly as before.
--
-- What this does NOT change:
--   * No RLS policy is added, removed, or altered.
--   * Due rules are untouched: due_date is never modified here
--     (PSF/Dissatisfied due = closure_date + 3; zero_bill review-only).
--   * Import factual-only upsert logic is untouched.
--
-- Trigger note: tasks_protect_fields() gains one narrow exception. It allows
-- the category psf_not_contacted -> psf_dissatisfied transition (plus
-- assigned_to) only when the transaction-local flag app.escalate_task_id
-- equals that task's id. Only this RPC sets that flag, after validating the
-- caller. Authenticated API users cannot set GUCs through PostgREST, so
-- direct updates gain no new ability; every other protected field must still
-- be unchanged for the exception to apply.

-- ============ 1. Narrow trigger exception for the RPC ============
create or replace function public.tasks_protect_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- manager kivha SQL editor/service context (auth.uid() null; anon la table grant nahiye)
  if public.is_manager() or auth.uid() is null then return new; end if;
  -- escalate_dissatisfied RPC context only: flag is set transaction-locally
  -- by the RPC after caller validation, for this one task and transition.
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
