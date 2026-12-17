-- Store only the removed items, independently of the rolling history.
create table public.study_trash (
  user_id uuid not null references auth.users(id) on delete cascade,
  revision integer not null,
  deleted_at timestamptz not null default now(),
  content jsonb not null,
  primary key (user_id, revision)
);
alter table public.study_trash enable row level security;
revoke all on public.study_trash from public, anon, authenticated;
grant select on public.study_trash to authenticated;
create policy read_own_recent_deletions on public.study_trash for select to authenticated
  using (user_id = (select auth.uid()) and deleted_at > now() - interval '30 days');

create function private.capture_study_deletions() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  removed_studies jsonb;
  removed_folders jsonb;
begin
  select coalesce(jsonb_agg(item), '[]'::jsonb) into removed_studies
    from jsonb_array_elements(old.content->'studies') item
    where not exists (select from jsonb_array_elements(new.content->'studies') kept where kept->>'id' = item->>'id');
  select coalesce(jsonb_agg(item), '[]'::jsonb) into removed_folders
    from jsonb_array_elements(old.content->'folders') item
    where not exists (select from jsonb_array_elements(new.content->'folders') kept where kept->>'id' = item->>'id');
  if removed_studies <> '[]'::jsonb or removed_folders <> '[]'::jsonb then
    insert into public.study_trash(user_id,revision,content) values
      (old.user_id, old.study_revision, jsonb_build_object('studies',removed_studies,'folders',removed_folders));
  end if;
  -- RLS expires access immediately at day 30. Clean this account on its next write.
  delete from public.study_trash where user_id = old.user_id and deleted_at <= now() - interval '30 days';
  return new;
end;
$$;
revoke all on function private.capture_study_deletions() from public, anon, authenticated;
create trigger capture_study_deletions after update on public.user_data
  for each row when (old.study_revision is distinct from new.study_revision)
  execute function private.capture_study_deletions();
