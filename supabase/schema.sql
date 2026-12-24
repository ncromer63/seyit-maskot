-- Run in the project's SQL Editor. No service-role key is used by Seyit.
create table if not exists public.seyit_kv (
  user_id uuid references auth.users not null default auth.uid(),
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.seyit_kv enable row level security;
revoke all on public.seyit_kv from anon;
grant select, insert, update, delete on public.seyit_kv to authenticated;
drop policy if exists own_select on public.seyit_kv;
drop policy if exists own_insert on public.seyit_kv;
drop policy if exists own_update on public.seyit_kv;
drop policy if exists own_delete on public.seyit_kv;
create policy own_select on public.seyit_kv for select to authenticated using (user_id = auth.uid());
create policy own_insert on public.seyit_kv for insert to authenticated with check (user_id = auth.uid());
create policy own_update on public.seyit_kv for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_delete on public.seyit_kv for delete to authenticated using (user_id = auth.uid());
