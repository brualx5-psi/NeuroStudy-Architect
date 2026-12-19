-- Public traffic is stored only as daily counters. Account milestones use one row
-- per account and event, so retries and concurrent operations do not inflate totals.
create table public.funnel_public_daily (
  day date not null default (timezone('America/Sao_Paulo', now())::date),
  event text not null check (event in ('visit', 'start_click')),
  total bigint not null default 1,
  primary key (day, event)
);

create table public.funnel_account_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  event text not null check (event in ('signup', 'first_source', 'first_roadmap', 'payment')),
  occurred_at timestamptz not null default now(),
  primary key (user_id, event)
);

alter table public.funnel_public_daily enable row level security;
alter table public.funnel_account_events enable row level security;
revoke all on public.funnel_public_daily, public.funnel_account_events from anon, authenticated;
grant select on public.funnel_public_daily to service_role;
grant select, insert on public.funnel_account_events to service_role;

create function public.count_funnel_visit(p_event text)
returns void language sql security definer set search_path = ''
as $$
  insert into public.funnel_public_daily (event) values (p_event)
  on conflict (day, event) do update set total = public.funnel_public_daily.total + 1;
$$;

revoke all on function public.count_funnel_visit(text) from public, anon, authenticated;
grant execute on function public.count_funnel_visit(text) to service_role;

create function public.capture_funnel_signup()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.email_confirmed_at is not null then
    return new;
  end if;

  insert into public.funnel_account_events (user_id, event)
  values (new.id, 'signup') on conflict do nothing;
  return new;
exception when others then
  raise warning 'NeuroStudy funnel signup: %', SQLSTATE;
  return new;
end;
$$;

-- Confirmation covers email OTP and OAuth, including deployments where the
-- OAuth row is created with email_confirmed_at set in the initial insert.
create trigger neurostudy_funnel_signup
after insert or update of email_confirmed_at on auth.users
for each row when (new.email_confirmed_at is not null)
execute function public.capture_funnel_signup();

create function public.capture_funnel_study()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.funnel_account_events where user_id = new.user_id and event = 'signup') then
    return new;
  end if;

  insert into public.funnel_account_events (user_id, event)
  select new.user_id, event.name
    from (values ('first_source'), ('first_roadmap')) as event(name)
    where not exists (
      select 1 from public.funnel_account_events existing
      where existing.user_id = new.user_id and existing.event = event.name
    )
    and exists (
      select 1
      from jsonb_array_elements(coalesce(new.content->'studies', '[]'::jsonb)) as s(study)
      where (s.study->>'isExample') is distinct from 'true'
      and case event.name
        when 'first_source' then jsonb_typeof(s.study->'sources') = 'array' and s.study->'sources' <> '[]'::jsonb
        else jsonb_typeof(s.study->'guide') = 'object'
      end
    )
    on conflict do nothing;
  return new;
exception when others then
  raise warning 'NeuroStudy funnel study: %', SQLSTATE;
  return new;
end;
$$;

create trigger neurostudy_funnel_study
after insert or update of content on public.user_data
for each row execute function public.capture_funnel_study();

revoke all on function public.capture_funnel_signup(), public.capture_funnel_study()
from public, anon, authenticated;

create function public.record_funnel_payment(p_user_id uuid)
returns void language sql security definer set search_path = ''
as $$
  insert into public.funnel_account_events (user_id, event)
  select user_id, 'payment'
  from public.funnel_account_events
  where user_id = p_user_id and event = 'signup'
  on conflict do nothing;
$$;

revoke all on function public.record_funnel_payment(uuid) from public, anon, authenticated;
grant execute on function public.record_funnel_payment(uuid) to service_role;

-- The first two steps are tab sessions; the remaining steps are unique accounts.
create view public.funnel_daily with (security_invoker = true) as
select day, event, total from public.funnel_public_daily
union all
select (occurred_at at time zone 'America/Sao_Paulo')::date, event, count(*)
from public.funnel_account_events
group by (occurred_at at time zone 'America/Sao_Paulo')::date, event;

revoke all on public.funnel_daily from public, anon, authenticated;
grant select on public.funnel_daily to service_role;
