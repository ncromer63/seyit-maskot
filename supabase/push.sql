-- Run in the project's SQL Editor, after schema.sql. Web Push bildirimleri (namaz, vazife, son teslim).
-- Önce Dashboard > Database > Extensions bölümünden pg_cron ve pg_net'i açınız.
create table if not exists public.seyit_push_subs (
  user_id uuid references auth.users not null default auth.uid(),
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, endpoint)
);
alter table public.seyit_push_subs enable row level security;
revoke all on public.seyit_push_subs from anon;
grant select, insert, update, delete on public.seyit_push_subs to authenticated;
drop policy if exists own_select on public.seyit_push_subs;
drop policy if exists own_insert on public.seyit_push_subs;
drop policy if exists own_update on public.seyit_push_subs;
drop policy if exists own_delete on public.seyit_push_subs;
create policy own_select on public.seyit_push_subs for select to authenticated using (user_id = auth.uid());
create policy own_insert on public.seyit_push_subs for insert to authenticated with check (user_id = auth.uid());
-- Güncelleme: istemcinin eşitleme isteği "merge-duplicates" kullandığından aynı aboneliği yeniden yazabilmeli.
create policy own_update on public.seyit_push_subs for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_delete on public.seyit_push_subs for delete to authenticated using (user_id = auth.uid());

-- Bildirim tercihleri ve uygulamanın yüklediği namaz vakitleri (sunucu dış siteye çıkmaz).
create table if not exists public.seyit_push_prefs (
  user_id uuid primary key references auth.users default auth.uid(),
  prefs jsonb not null default '{"prayerAtTime":true,"prayerBefore30":false,"tasks":true,"deadlines":true}'::jsonb,
  times jsonb not null default '{}'::jsonb check (pg_column_size(times) < 65536),
  updated_at timestamptz default now()
);
alter table public.seyit_push_prefs alter column prefs set default '{"prayerAtTime":true,"prayerBefore30":false,"tasks":true,"deadlines":true}'::jsonb;
alter table public.seyit_push_prefs enable row level security;
revoke all on public.seyit_push_prefs from anon;
grant select, insert, update, delete on public.seyit_push_prefs to authenticated;
drop policy if exists own_select on public.seyit_push_prefs;
drop policy if exists own_insert on public.seyit_push_prefs;
drop policy if exists own_update on public.seyit_push_prefs;
drop policy if exists own_delete on public.seyit_push_prefs;
create policy own_select on public.seyit_push_prefs for select to authenticated using (user_id = auth.uid());
create policy own_insert on public.seyit_push_prefs for insert to authenticated with check (user_id = auth.uid());
create policy own_update on public.seyit_push_prefs for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_delete on public.seyit_push_prefs for delete to authenticated using (user_id = auth.uid());

-- VAPID anahtar çifti: fonksiyon ilk çalışmada üretir. Hiçbir role policy verilmez; yalnız service role erişir.
create table if not exists public.seyit_push_keys (
  id int primary key default 1 check (id = 1),
  public_key text not null,
  private_key text not null
);
alter table public.seyit_push_keys enable row level security;
revoke all on public.seyit_push_keys from anon, authenticated;

-- Gönderim defteri, abonelik başına. sent_at boşsa üstlenilmiş ama bitmemiştir. Policy yok; yalnız service role.
create table if not exists public.seyit_push_log (
  user_id uuid not null,
  key text not null,
  endpoint text not null,
  claimed_at timestamptz not null default now(),
  sent_at timestamptz,
  primary key (user_id, key, endpoint)
);
alter table public.seyit_push_log enable row level security;
revoke all on public.seyit_push_log from anon, authenticated;

-- Zamanlayıcının gizli değeri burada üretilir; hiçbir role gösterilmez. İşlev bunu taşımayan POST'u reddeder.
create table if not exists public.seyit_push_cron (
  id int primary key default 1 check (id = 1),
  secret text not null default (gen_random_uuid()::text || gen_random_uuid()::text)
);
alter table public.seyit_push_cron enable row level security;
revoke all on public.seyit_push_cron from anon, authenticated;
insert into public.seyit_push_cron (id) values (1) on conflict do nothing;

grant select, insert, update, delete on public.seyit_push_subs, public.seyit_push_prefs, public.seyit_push_keys, public.seyit_push_log, public.seyit_push_cron to service_role;
-- İşlev vazifeleri okur; bu yetki yoksa hiçbir bildirim gitmez.
grant select on public.seyit_kv to service_role;

-- Her dakika; yalnız en az bir abonelik varsa çağırır. Fonksiyon verify_jwt=false ile dağıtılır.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('seyit-deadline-push') where exists (select 1 from cron.job where jobname = 'seyit-deadline-push');
select cron.unschedule('seyit-push') where exists (select 1 from cron.job where jobname = 'seyit-push');
-- PROJE_REF yerine kendi Supabase proje kimliğinizi yazınız.
select cron.schedule('seyit-push', '* * * * *', $$
  select net.http_post(url := 'https://PROJE_REF.supabase.co/functions/v1/deadline-push', headers := jsonb_build_object('Content-Type', 'application/json', 'x-seyit-cron', (select secret from public.seyit_push_cron where id = 1)), body := '{}'::jsonb)
  where exists (select 1 from public.seyit_push_subs);
$$);
