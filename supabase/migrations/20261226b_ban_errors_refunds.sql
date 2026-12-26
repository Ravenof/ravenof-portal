-- 946: (1) užblokuotas žaidėjas nebegali žaisti, (2) automatinis klaidų rinkimas, (3) Google Play grąžinimų patikros grafikas,
--      (4) savo paskyros duomenys per funkciją (pasiruošimas paslėpti svetimą balansą – žr. 20270115_profile_privacy.sql).
-- Leisti PRIEŠ release. Veikia ir su senu klientu. Galima leisti kelis kartus.

-- ─── 1) Blokavimas ──────────────────────────────────────────────────────────
-- Iki šiol rolė „banned" uždarydavo tik portalą. Dabar: paskyra blokuojama prisijungimo lygyje (nebegalima nei prisijungti,
-- nei pratęsti sesijos), o jau išduotas raktas (galioja iki 1 h) nebeleidžia pradėti kovos ar rašyti žinučių.
create or replace function public.rvn__ban_sync()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'banned' and old.role is distinct from 'banned' then
    begin
      update auth.users set banned_until = '2999-01-01' where id = new.id;
      delete from auth.sessions where user_id = new.id;
    exception when insufficient_privilege or undefined_table or undefined_column then
      raise warning 'ban: auth lentelė nepasiekiama (%), lieka tik žaidimo užraktas', sqlerrm;
    end;
    delete from public.ranked_queue where user_id = new.id;
  elsif old.role = 'banned' and new.role is distinct from 'banned' then
    begin
      update auth.users set banned_until = null where id = new.id;
    exception when insufficient_privilege or undefined_column then raise warning 'unban: %', sqlerrm;
    end;
  end if;
  return null;
end $$;
revoke execute on function public.rvn__ban_sync() from public, anon, authenticated;
drop trigger if exists trg_ban_sync on public.profiles;
create trigger trg_ban_sync after update of role on public.profiles for each row execute function public.rvn__ban_sync();

create or replace function public.rvn__ban_gate()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and exists (select 1 from public.profiles where id = auth.uid() and role = 'banned') then
    raise exception 'account banned' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.rvn__ban_gate() from public, anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['ranked_queue','ranked_bot_tickets','ranked_matches','matches','pvp_matches','friend_messages','friend_challenges','friendships','decks'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop trigger if exists trg_ban_gate on public.%I', t);
    execute format('create trigger trg_ban_gate before insert on public.%I for each row execute function public.rvn__ban_gate()', t);
  end loop;
end $$;
-- jau užblokuotos paskyros
do $$ begin
  update auth.users set banned_until = '2999-01-01' where id in (select id from public.profiles where role = 'banned');
exception when insufficient_privilege or undefined_column then raise warning 'ban: %', sqlerrm; end $$;

-- ─── 2) Klaidų rinkimas ─────────────────────────────────────────────────────
create table if not exists public.client_errors (
  fp text primary key, message text not null, stack text, route text, platform text,
  first_version text, last_version text, resolved_version text,
  hits int not null default 1, users int not null default 0,
  status text not null default 'new' check (status in ('new', 'resolved', 'ignored')),
  first_seen timestamptz not null default now(), last_seen timestamptz not null default now()
);
create table if not exists public.client_error_users (
  fp text not null references public.client_errors(fp) on delete cascade, user_id uuid not null, primary key (fp, user_id)
);
create index if not exists client_errors_last_idx on public.client_errors(last_seen desc);
alter table public.client_errors enable row level security;
alter table public.client_error_users enable row level security;
revoke all on public.client_errors, public.client_error_users from public, anon, authenticated;
grant select on public.client_errors to authenticated;
drop policy if exists "client_errors: admin read" on public.client_errors;
create policy "client_errors: admin read" on public.client_errors for select to authenticated using (public.is_admin());

-- Vienodos klaidos sudedamos į vieną eilutę (skaičiai ir ID tekste nesvarbūs). Ribos: iki 60 naujų klaidų per valandą, iki 1000 eilučių.
create or replace function public.rvn_log_client_error(p_message text, p_stack text default null, p_route text default null, p_platform text default null, p_version text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_msg text := left(trim(coalesce(p_message, '')), 500); v_fp text; v_new int;
begin
  if v_msg = '' then return; end if;
  v_fp := md5(regexp_replace(lower(v_msg), '[0-9a-f]{8}-[0-9a-f-]{27}|[0-9]+', '#', 'g'));
  update public.client_errors set hits = least(hits + 1, 1000000), last_seen = now(), last_version = left(coalesce(p_version, last_version), 20),
      stack = coalesce(left(p_stack, 3000), stack), route = coalesce(left(p_route, 120), route), platform = coalesce(left(p_platform, 20), platform),
      status = case when status = 'resolved' and left(coalesce(p_version, ''), 20) is distinct from resolved_version and p_version is not null then 'new' else status end
    where fp = v_fp;
  if not found then
    select count(*) into v_new from public.client_errors where first_seen > now() - interval '1 hour';
    if v_new >= 60 or (select count(*) from public.client_errors) >= 1000 then return; end if;
    insert into public.client_errors(fp, message, stack, route, platform, first_version, last_version)
      values (v_fp, v_msg, left(p_stack, 3000), left(p_route, 120), left(p_platform, 20), left(p_version, 20), left(p_version, 20)) on conflict (fp) do nothing;
  end if;
  if auth.uid() is not null then
    insert into public.client_error_users(fp, user_id) select v_fp, auth.uid() where exists (select 1 from public.client_errors where fp = v_fp) on conflict do nothing;
    if found then update public.client_errors set users = users + 1 where fp = v_fp; end if;
  end if;
end $$;
revoke execute on function public.rvn_log_client_error(text, text, text, text, text) from public;
grant execute on function public.rvn_log_client_error(text, text, text, text, text) to anon, authenticated;

create or replace function public.rvn_admin_error_status(p_fp text, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  update public.client_errors set status = p_status, resolved_version = case when p_status = 'resolved' then last_version end where fp = p_fp;
  delete from public.client_errors where last_seen < now() - interval '90 days';
end $$;
revoke execute on function public.rvn_admin_error_status(text, text) from public, anon;
grant execute on function public.rvn_admin_error_status(text, text) to authenticated;

-- ─── 3) Google Play grąžinimai ──────────────────────────────────────────────
-- Kvitų funkcija (verify-receipt) kartą per valandą pasiima iš Google grąžintų pirkinių sąrašą ir atima rubinus (rvn_revoke_purchase).
create or replace function public.rvn_play_refunds_due(p_minutes int default 60)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'service role only' using errcode = '42501'; end if;
  insert into public.economy_config(key, value) values ('play_refunds_checked', to_jsonb('1970-01-01'::text)) on conflict (key) do nothing;
  update public.economy_config set value = to_jsonb(now()::text)
    where key = 'play_refunds_checked' and (value #>> '{}')::timestamptz < now() - make_interval(mins => p_minutes);
  get diagnostics v_n = row_count;
  return v_n > 0;
end $$;
revoke execute on function public.rvn_play_refunds_due(int) from public, anon, authenticated;
grant execute on function public.rvn_play_refunds_due(int) to service_role;

-- ─── 4) Savo paskyra ────────────────────────────────────────────────────────
create or replace function public.rvn_get_my_profile()
returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(p) from public.profiles p where p.id = auth.uid();
$$;
revoke execute on function public.rvn_get_my_profile() from public, anon;
grant execute on function public.rvn_get_my_profile() to authenticated;
create or replace function public.rvn_admin_users_private(p_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_object_agg(p.id, jsonb_build_object('gold', p.gold, 'rubies', p.rubies, 'essence', p.essence, 'last_seen_at', p.last_seen_at, 'last_platform', p.last_platform, 'last_app_version', p.last_app_version)), '{}'::jsonb)
    from public.profiles p where p.id = any(p_ids));
end $$;
revoke execute on function public.rvn_admin_users_private(uuid[]) from public, anon;
grant execute on function public.rvn_admin_users_private(uuid[]) to authenticated;

select 'OK: 20261226b_ban_errors_refunds' as rezultatas,
  (select count(*) from pg_trigger where tgname = 'trg_ban_gate') as uzrakintos_lenteles,
  has_table_privilege('postgres', 'auth.users', 'UPDATE') as blokuoja_prisijungima,
  (select count(*) from public.profiles where role = 'banned') as uzblokuota_dabar;
