begin;
set local lock_timeout = '5s';

alter table public.user_usage_monthly enable row level security;
alter table public.coupons enable row level security;
alter table public.asaas_webhook_events enable row level security;

-- RLS does not cover TRUNCATE. Regrant only necessary operations.
revoke all privileges on table public.user_usage_monthly, public.coupons, public.asaas_webhook_events
  from public, anon, authenticated;
grant select, insert, update, delete on table public.user_usage_monthly, public.coupons, public.asaas_webhook_events
  to service_role;
grant select on table public.user_usage_monthly to authenticated;
create policy owner_select on public.user_usage_monthly for select to authenticated
  using (user_id = (select auth.uid()));

-- Usage is enforced server-side. Coupons and raw webhook payloads are internal.
commit;