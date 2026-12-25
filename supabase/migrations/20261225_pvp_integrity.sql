-- ════════════════════════════════════════════════════════════════════════════
--  PvP IR REITINGO SĄŽININGUMAS (939)
--  Peržiūra: projekto doc claude/pvp-mastelio-ir-saugumo-review-2026-12-25.md
--   1) reitingo eilė: tik gyvi žaidėjai, viena kova žaidėjui, svetimų eilučių keisti nebegalima
--   2) pvp_matches: svetimų kovų nematyti, kaladė tik sava, prisijungimas atominis
--   3) reitingo rezultatas: prieš žmogų – pagal ABIEJŲ pranešimus, prieš botą – pagal bilietą;
--      nutylėtas pralaimėjimas įrašomas, sidabrą duoda serveris
--   4) privatus Realtime kanalas (jei abu klientai jį moka)
--   5) turnyro ginčas kartojamas; uždaryti seni RPC (rvn_report_match, mainai, turgus)
--  Suderinama su senu klientu: kol bent vienas žaidėjas turi seną versiją, rezultatas
--  įrašomas kaip anksčiau, bet tik jei tokia kova tikrai buvo.
--  Idempotentiška. Paleisti PO 20261223b_bot_avatars_v2.sql.
-- ════════════════════════════════════════════════════════════════════════════
do $$ begin
  if not exists (select 1 from public.economy_config where key = 'ranked_v2_applied') then
    raise exception 'Pirma paleisk 20261223_ranked_v2.sql';
  end if;
end $$;

-- ─── 1) Schema ──────────────────────────────────────────────────────────────
alter table public.ranked_queue add column if not exists last_poll_at timestamptz not null default now();
alter table public.ranked_queue add column if not exists client int not null default 0;

alter table public.pvp_matches add column if not exists ranked boolean not null default false;
alter table public.pvp_matches add column if not exists host_client int not null default 0;    -- 1 = moka ping / privatų kanalą
alter table public.pvp_matches add column if not exists guest_client int not null default 0;
alter table public.pvp_matches add column if not exists host_seen timestamptz;
alter table public.pvp_matches add column if not exists guest_seen timestamptz;
alter table public.pvp_matches add column if not exists public_channel boolean not null default false;  -- atsarginis kelias, jei privatus kanalas neveikia
alter table public.pvp_matches add column if not exists on_server boolean not null default false;       -- žaidžiama per apps/server
alter table public.pvp_matches add column if not exists settled_at timestamptz;
alter table public.dig_tourney_matches add column if not exists replays int not null default 0;

-- Vieno žaidėjo pranešimas apie vieną kovą; outcome = ką jam grąžino serveris
create table if not exists public.ranked_reports (
  match_id   uuid not null references public.pvp_matches(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  result     text not null check (result in ('win','loss')),
  source     text not null default 'client' check (source in ('client','server','silent')),
  payload    jsonb not null default '{}',
  outcome    jsonb,
  created_at timestamptz not null default now(),
  primary key (match_id, user_id)
);
create index if not exists ranked_reports_user_idx on public.ranked_reports(user_id, created_at desc);
alter table public.ranked_reports enable row level security;      -- politikų nėra: tik per RPC
drop policy if exists ranked_reports_admin on public.ranked_reports;
create policy ranked_reports_admin on public.ranked_reports for select to authenticated using (public.is_admin());

create table if not exists public.ranked_bot_tickets (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  bot_slug   text not null,
  format     text not null default 'zmk',
  created_at timestamptz not null default now(),
  used_at    timestamptz,
  result     text
);
create index if not exists ranked_bot_tickets_open_idx on public.ranked_bot_tickets(user_id, created_at desc) where used_at is null;
alter table public.ranked_bot_tickets enable row level security;

create index if not exists ranked_queue_live_idx on public.ranked_queue(season_id, enqueued_at) where match_id is null;
create index if not exists pvp_matches_unsettled_host_idx on public.pvp_matches(host_id) where ranked and settled_at is null;
create index if not exists pvp_matches_unsettled_guest_idx on public.pvp_matches(guest_id) where ranked and settled_at is null;

insert into public.economy_config(key, value) values ('pvp_integrity', $j$
{ "bot_min_win_seconds": 60, "bot_wins_per_day": 60, "pair_wins_per_day": 5,
  "min_win_age_seconds": 90, "opponent_silent_seconds": 45, "claim_max_minutes": 30 }
$j$::jsonb) on conflict (key) do nothing;

create or replace function public.rvn__pvp_cfg(p_key text, p_default int)
returns int language sql stable security definer set search_path = public as $$
  select coalesce((select (value->>p_key)::int from public.economy_config where key = 'pvp_integrity'), p_default)
$$;

-- ─── 2) Prieiga ─────────────────────────────────────────────────────────────
-- Eilė: rašo tik SECURITY DEFINER RPC (iki šiol bet kas galėjo pakeisti svetimą eilutę)
drop policy if exists ranked_queue_ins  on public.ranked_queue;
drop policy if exists ranked_queue_upd  on public.ranked_queue;
drop policy if exists ranked_queue_del  on public.ranked_queue;
drop policy if exists ranked_queue_read on public.ranked_queue;
create policy ranked_queue_read on public.ranked_queue for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- Kovos: laukiančius kambarius mato visi, vykstančias – tik jų dalyviai
drop policy if exists pvp_select on public.pvp_matches;
create policy pvp_select on public.pvp_matches for select to authenticated
  using (auth.uid() = host_id or auth.uid() = guest_id or (status = 'waiting' and guest_id is null) or public.is_admin());
drop policy if exists pvp_delete on public.pvp_matches;
create policy pvp_delete on public.pvp_matches for delete to authenticated using (auth.uid() = host_id and not ranked);

-- Tiesioginiai kliento rašymai (PostgREST) negali liesti rezultatui svarbių laukų
create or replace function public.rvn__pvp_client_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if tg_op = 'INSERT' then
    new.ranked := false; new.host_seen := null; new.guest_seen := null; new.guest_client := 0;
    new.on_server := false; new.public_channel := false; new.settled_at := null;
    return new;
  end if;
  if old.ranked then raise exception 'pvp_matches: reitingo kova keičiama tik serveryje' using errcode = '42501'; end if;
  if new.host_id is distinct from old.host_id or new.host_deck_id is distinct from old.host_deck_id
     or new.ranked is distinct from old.ranked or new.host_client is distinct from old.host_client
     or new.host_seen is distinct from old.host_seen or new.guest_seen is distinct from old.guest_seen
     or new.on_server is distinct from old.on_server or new.settled_at is distinct from old.settled_at
     or (old.guest_id is not null and new.guest_id is distinct from old.guest_id and new.guest_id is not null)
     or (old.guest_id is not null and new.guest_id is not null and new.guest_deck_id is distinct from old.guest_deck_id)
  then raise exception 'pvp_matches: protected column change not allowed' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists pvp_matches_client_guard on public.pvp_matches;
create trigger pvp_matches_client_guard before insert or update on public.pvp_matches
  for each row execute function public.rvn__pvp_client_guard();

-- Kaladė priklauso žaidėjui ir visos kortos yra kolekcijoje (ta pati taisyklė kaip kliente; testeriams / adminams netaikoma)
create or replace function public.rvn__deck_owned_ok(p_deck uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.decks d where d.id = p_deck and d.user_id = p_user)
     and (exists (select 1 from public.profiles p where p.id = p_user and p.role in ('tester', 'admin'))
       or not exists (
         select 1 from public.deck_cards dc
           left join public.user_collections uc on uc.user_id = p_user and uc.card_id = dc.card_id
          where dc.deck_id = p_deck and coalesce(uc.quantity, 0) < dc.quantity))
$$;

create or replace function public.rvn__pvp_deck_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.host_deck_id is not null
     and (tg_op = 'INSERT' or new.host_deck_id is distinct from old.host_deck_id)
     and not public.rvn__deck_size_ok(new.host_deck_id) then
    raise exception 'deck_size_invalid: host kaladė turi turėti 30–40 kortų';
  end if;
  if new.guest_deck_id is not null
     and (tg_op = 'INSERT' or new.guest_deck_id is distinct from old.guest_deck_id)
     and not public.rvn__deck_size_ok(new.guest_deck_id) then
    raise exception 'deck_size_invalid: guest kaladė turi turėti 30–40 kortų';
  end if;
  -- 939: kaladė privalo būti paties žaidėjo ir iš turimų kortų
  -- (serverio sukurtos kovos – reitingas, turnyras – jau patikrintos registruojantis, jų čia nestabdom)
  if tg_op = 'INSERT' and new.status = 'waiting' and new.host_deck_id is not null
     and not public.rvn__deck_owned_ok(new.host_deck_id, new.host_id) then raise exception 'deck_not_owned: host'; end if;
  if tg_op = 'UPDATE' and new.guest_deck_id is not null and new.guest_deck_id is distinct from old.guest_deck_id
     and not public.rvn__deck_owned_ok(new.guest_deck_id, new.guest_id) then raise exception 'deck_not_owned: guest'; end if;
  return new;
end $$;

-- ─── 3) Draugiška / greita kova: prisijungimas atominis ──────────────────────
-- (senas klientas tikrino tik klaidą, tad du svečiai galėjo „prisijungti" prie to paties kambario)
create or replace function public.rvn_pvp_join(p_match uuid, p_deck uuid, p_name text default null, p_client int default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); m public.pvp_matches;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  update public.pvp_matches set guest_id = v_uid, guest_deck_id = p_deck, guest_name = left(p_name, 40), status = 'ready', guest_client = p_client
   where id = p_match and guest_id is null and status = 'waiting' and host_id <> v_uid returning * into m;
  if m.id is null then return null; end if;
  return to_jsonb(m);
end $$;
grant execute on function public.rvn_pvp_join(uuid, uuid, text, int) to authenticated;

create or replace function public.rvn_pvp_unjoin(p_match uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.pvp_matches set guest_id = null, guest_deck_id = null, guest_name = null, guest_client = 0, status = 'waiting'
   where id = p_match and guest_id = auth.uid() and not ranked and guest_seen is null;
end $$;
grant execute on function public.rvn_pvp_unjoin(uuid) to authenticated;

-- Host'ui: varžovo kaladė TIESIAI iš DB (ne iš varžovo kliento atsiųstų kortų)
create or replace function public.rvn_pvp_opponent_deck(p_match uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare m public.pvp_matches;
begin
  select * into m from public.pvp_matches where id = p_match and host_id = auth.uid() and guest_id is not null;
  if m.id is null or m.guest_deck_id is null then return null; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('card_id', dc.card_id, 'quantity', dc.quantity, 'is_side_deck', coalesce(dc.is_side_deck, false))), '[]'::jsonb)
            from public.deck_cards dc where dc.deck_id = m.guest_deck_id);
end $$;
grant execute on function public.rvn_pvp_opponent_deck(uuid) to authenticated;

-- Gyvybės ženklas (klientas kas ~15 s) + kovos būsena
create or replace function public.rvn_pvp_ping(p_match uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); m public.pvp_matches; v_opp timestamptz;
begin
  update public.pvp_matches set host_seen  = case when host_id  = v_uid then now() else host_seen end,
                                guest_seen = case when guest_id = v_uid then now() else guest_seen end
   where id = p_match and (host_id = v_uid or guest_id = v_uid) returning * into m;
  if m.id is null then
    -- turnyro stebėtojas: tik kanalo rūšis
    select x.* into m from public.pvp_matches x join public.dig_tourney_matches t on t.pvp_match_id = x.id where x.id = p_match limit 1;
    if m.id is null then return jsonb_build_object('status', 'gone'); end if;
    return jsonb_build_object('status', 'spectate', 'private', least(m.host_client, m.guest_client) >= 1 and not m.public_channel);
  end if;
  v_opp := case when m.host_id = v_uid then m.guest_seen else m.host_seen end;
  return jsonb_build_object('status', m.status, 'private', least(m.host_client, m.guest_client) >= 1 and not m.public_channel,
    'oppSeenAgo', extract(epoch from now() - v_opp)::int, 'settled', m.settled_at is not null);
end $$;
grant execute on function public.rvn_pvp_ping(uuid) to authenticated;

-- Varžovas taip ir nepasirodė: kova atšaukiama be rezultato. Jei bent kartą pasirodė – nebegalima (tai būtų pabėgimas).
create or replace function public.rvn_pvp_cancel(p_match uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); m public.pvp_matches; v_opp timestamptz;
begin
  select * into m from public.pvp_matches where id = p_match and (host_id = v_uid or guest_id = v_uid) for update;
  if m.id is null then return false; end if;
  if m.status = 'cancelled' then return true; end if;
  v_opp := case when m.host_id = v_uid then m.guest_seen else m.host_seen end;
  if v_opp is not null or m.settled_at is not null or m.created_at > now() - interval '15 seconds'
     or exists (select 1 from public.ranked_reports where match_id = p_match) then return false; end if;
  update public.pvp_matches set status = 'cancelled', settled_at = now() where id = p_match;
  return true;
end $$;
grant execute on function public.rvn_pvp_cancel(uuid) to authenticated;

create or replace function public.rvn_pvp_channel_fallback(p_match uuid)
returns void language sql security definer set search_path = public as $$
  update public.pvp_matches set public_channel = true where id = p_match and (host_id = auth.uid() or guest_id = auth.uid())
$$;
grant execute on function public.rvn_pvp_channel_fallback(uuid) to authenticated;

-- Ar kitas žaidėjas dar „gyvas" (tada jo pranešimo laukiam ilgiau, bet ne be galo)
create or replace function public.rvn__pvp_other_alive(p_match uuid, p_other uuid, p_claimed timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (case when m.host_id = p_other then m.host_seen else m.guest_seen end)
                            > now() - make_interval(secs => public.rvn__pvp_cfg('opponent_silent_seconds', 45))
                          and p_claimed > now() - make_interval(mins => public.rvn__pvp_cfg('claim_max_minutes', 30))
                     from public.pvp_matches m where m.id = p_match), false)
$$;

-- ─── 4) Privatus Realtime kanalas ───────────────────────────────────────────
-- Tema „pvp-<uuid>": skaito dalyviai (ir turnyro stebėtojai), rašo tik dalyviai.
create or replace function public.rvn__pvp_topic_ok(p_topic text, p_write boolean)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_id uuid;
begin
  if p_topic is null or p_topic !~ '^pvp-[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$' then return false; end if;
  v_id := substr(p_topic, 5)::uuid;
  return exists (select 1 from public.pvp_matches where id = v_id and auth.uid() in (host_id, guest_id))
      or (not p_write and auth.uid() is not null and exists (select 1 from public.dig_tourney_matches where pvp_match_id = v_id));
end $$;
do $$ begin
  if to_regclass('realtime.messages') is null then raise notice 'realtime.messages nėra – privatus kanalas praleistas'; return; end if;
  execute 'drop policy if exists rvn_pvp_read on realtime.messages';
  execute 'create policy rvn_pvp_read on realtime.messages for select to authenticated using (public.rvn__pvp_topic_ok(realtime.topic(), false))';
  execute 'drop policy if exists rvn_pvp_write on realtime.messages';
  execute 'create policy rvn_pvp_write on realtime.messages for insert to authenticated with check (public.rvn__pvp_topic_ok(realtime.topic(), true))';
exception when others then raise notice 'Privataus kanalo politikos nesukurtos (%): kovos eis per seną kanalą', sqlerrm;
end $$;

-- ─── 5) Eilė ────────────────────────────────────────────────────────────────
drop function if exists public.rvn_queue_join(uuid);
drop function if exists public.rvn_queue_join(uuid, text);
create or replace function public.rvn_queue_join(p_deck_id uuid, p_format text default 'zmk', p_client int default 0)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_season public.ranked_seasons; v_p public.ranked_profiles;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from public.decks where id=p_deck_id and user_id=v_uid) then raise exception 'invalid deck'; end if;
  if not public.rvn__deck_size_ok(p_deck_id) then
    raise exception 'deck_size_invalid: leidžiama 30–40 kortų (dabar %)', public.rvn__deck_main_count(p_deck_id);
  end if;
  if not public.rvn__deck_owned_ok(p_deck_id, v_uid) then raise exception 'deck_not_owned'; end if;
  perform public.rvn_ranked_settle();          -- ankstesnės nebaigtos kovos užskaitomos prieš naują
  v_season := public.rvn_active_season(p_format);
  v_p := public.rvn_ensure_ranked_profile(p_format);
  insert into public.ranked_queue (user_id, season_id, rank_step, deck_id, client)
    values (v_uid, v_season.id, v_p.rank_step, p_deck_id, p_client)
    on conflict (user_id) do update set season_id=excluded.season_id, rank_step=excluded.rank_step, deck_id=excluded.deck_id, client=excluded.client,
      enqueued_at=now(), last_poll_at=now(), matched_with=null, match_id=null;
  -- Šiukšlės: užlūžusių klientų eilutės ir seni kambariai (retkarčiais, kad nereikėtų cron)
  if random() < 0.02 then
    delete from public.ranked_queue where last_poll_at < now() - interval '10 minutes';
    delete from public.pvp_matches where (status = 'waiting' and created_at < now() - interval '1 day')
                                      or (created_at < now() - interval '30 days' and not exists (select 1 from public.dig_tourney_matches t where t.pvp_match_id = pvp_matches.id));
  end if;
end $$;
grant execute on function public.rvn_queue_join(uuid, text, int) to authenticated;

create or replace function public.rvn_queue_poll(p_range int default 3)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_me public.ranked_queue;
  v_opp public.ranked_queue;
  v_match_id uuid;
  v_host uuid; v_guest uuid; v_host_deck uuid; v_guest_deck uuid;
  v_host_name text; v_guest_name text;
  v_is_host boolean; v_format text;
  v_other_fmt text; v_other_season uuid; v_other_step int; v_other_n int := 0;
  v_range int := least(greatest(p_range, 0), 30);   -- daugiausia 10 rangų skirtumas
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  -- 939: savo eilutė užrakinama – kitaip per piką tas pats žaidėjas galėjo patekti į dvi kovas
  update public.ranked_queue set last_poll_at = now() where user_id = v_uid returning * into v_me;
  if v_me.user_id is null then return jsonb_build_object('status','left'); end if;

  if v_me.match_id is not null then
    select host_id into v_host from public.pvp_matches where id = v_me.match_id;
    return jsonb_build_object('status','matched', 'matchId', v_me.match_id::text,
      'isHost', (v_host = v_uid), 'opponent', v_me.matched_with::text);
  end if;

  select * into v_opp from public.ranked_queue
    where user_id <> v_uid and matched_with is null and match_id is null
      and season_id = v_me.season_id
      and last_poll_at > now() - interval '10 seconds'          -- tik gyvi (užlūžęs klientas nebelaiko eilės)
      and abs(rank_step - v_me.rank_step) <= v_range
    order by enqueued_at asc
    for update skip locked
    limit 1;

  if v_opp.user_id is null then
    -- Kitas formatas: ar ten kas nors laukia mano tenykščio rango spindulyje?
    select coalesce(format,'zmk') into v_format from public.ranked_seasons where id = v_me.season_id;
    v_other_fmt := case when v_format = 'classic' then 'zmk' else 'classic' end;
    select id into v_other_season from public.ranked_seasons where is_active and format = v_other_fmt limit 1;
    if v_other_season is not null then
      select rank_step into v_other_step from public.ranked_profiles where user_id = v_uid and season_id = v_other_season;
      v_other_step := coalesce(v_other_step, 0);
      select count(*) into v_other_n from public.ranked_queue
        where user_id <> v_uid and matched_with is null and match_id is null
          and season_id = v_other_season and last_poll_at > now() - interval '10 seconds'
            and abs(rank_step - v_other_step) <= v_range;
    end if;
    return jsonb_build_object('status','waiting',
      'otherFormat', case when v_other_n > 0 then jsonb_build_object('format', v_other_fmt, 'waiting', v_other_n) else null end);
  end if;

  select coalesce(format, 'zmk') into v_format from public.ranked_seasons where id = v_me.season_id;

  v_host := v_opp.user_id; v_host_deck := v_opp.deck_id;
  v_guest := v_uid;        v_guest_deck := v_me.deck_id;
  select coalesce(display_name, username, 'Žaidėjas') into v_host_name from public.profiles where id = v_host;
  select coalesce(display_name, username, 'Žaidėjas') into v_guest_name from public.profiles where id = v_guest;

  insert into public.pvp_matches (is_public, status, host_id, host_deck_id, host_name, guest_id, guest_deck_id, guest_name, format, ranked, host_client, guest_client)
    values (true, 'ready', v_host, v_host_deck, v_host_name, v_guest, v_guest_deck, v_guest_name, coalesce(v_format, 'zmk'), true, v_opp.client, v_me.client)
    returning id into v_match_id;

  update public.ranked_queue set matched_with = v_guest, match_id = v_match_id where user_id = v_host;
  update public.ranked_queue set matched_with = v_host,  match_id = v_match_id where user_id = v_guest;

  v_is_host := (v_host = v_uid);
  return jsonb_build_object('status','matched', 'matchId', v_match_id::text,
    'isHost', v_is_host, 'opponent', v_opp.user_id::text);
end $$;
grant execute on function public.rvn_queue_poll(int) to authenticated;

create or replace function public.rvn_queue_switch(p_to_format text, p_range int default 3)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_me public.ranked_queue; v_opp public.ranked_queue;
  v_fmt text := case when p_to_format = 'classic' then 'classic' else 'zmk' end;
  v_season public.ranked_seasons; v_p public.ranked_profiles;
  v_match_id uuid; v_host uuid; v_host_name text; v_guest_name text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  -- 1) mano eilutė (užrakinta): jei mane jau suporavo — grąžinam matched, nieko nekeičiam
  select * into v_me from public.ranked_queue where user_id = v_uid for update;
  if v_me.user_id is null then return jsonb_build_object('status','left'); end if;
  if v_me.match_id is not null then
    select host_id into v_host from public.pvp_matches where id = v_me.match_id;
    return jsonb_build_object('status','matched', 'matchId', v_me.match_id::text,
      'isHost', (v_host = v_uid), 'opponent', v_me.matched_with::text);
  end if;
  -- 2) kito formato sezonas + mano profilis jame (rangas ten)
  v_season := public.rvn_active_season(v_fmt);
  if v_season.id = v_me.season_id then return jsonb_build_object('status','same'); end if;
  v_p := public.rvn_ensure_ranked_profile(v_fmt);
  -- 3) konkretus kandidatas kitame sezone (užrakinam; lenktynėse laukiam, o ne praleidžiam)
  select * into v_opp from public.ranked_queue
    where user_id <> v_uid and matched_with is null and match_id is null
      and season_id = v_season.id
      and last_poll_at > now() - interval '10 seconds'
      and abs(rank_step - v_p.rank_step) <= least(greatest(p_range, 0), 30)
    order by enqueued_at asc
    for update
    limit 1;
  if v_opp.user_id is null then return jsonb_build_object('status','gone'); end if;
  -- 4) perkeliam mane į kitą sezoną ir suporuojam su juo (jis = host, aš = guest)
  update public.ranked_queue set season_id = v_season.id, rank_step = v_p.rank_step, enqueued_at = now(), last_poll_at = now() where user_id = v_uid;
  select coalesce(display_name, username, 'Žaidėjas') into v_host_name from public.profiles where id = v_opp.user_id;
  select coalesce(display_name, username, 'Žaidėjas') into v_guest_name from public.profiles where id = v_uid;
  insert into public.pvp_matches (is_public, status, host_id, host_deck_id, host_name, guest_id, guest_deck_id, guest_name, format, ranked, host_client, guest_client)
    values (true, 'ready', v_opp.user_id, v_opp.deck_id, v_host_name, v_uid, v_me.deck_id, v_guest_name, v_fmt, true, v_opp.client, v_me.client)
    returning id into v_match_id;
  update public.ranked_queue set matched_with = v_uid,         match_id = v_match_id where user_id = v_opp.user_id;
  update public.ranked_queue set matched_with = v_opp.user_id, match_id = v_match_id where user_id = v_uid;
  return jsonb_build_object('status','matched', 'matchId', v_match_id::text, 'isHost', false,
    'opponent', v_opp.user_id::text, 'format', v_fmt);
end $$;
grant execute on function public.rvn_queue_switch(text, int) to authenticated;

create or replace function public.rvn_pick_bot(p_format text default 'zmk')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_p public.ranked_profiles; v_bot public.ranked_bots; v_last text[];
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  v_p := public.rvn_ensure_ranked_profile(p_format);
  v_last := v_p.last_opponent_ids;
  select * into v_bot from public.ranked_bots
    where active and format = (case when p_format = 'classic' then 'classic' else 'zmk' end) and not (slug = any(v_last[1:2]))
    order by abs(rank_step - v_p.rank_step), random() limit 1;
  if v_bot.slug is null then
    select * into v_bot from public.ranked_bots where active and format = (case when p_format = 'classic' then 'classic' else 'zmk' end)
      order by abs(rank_step - v_p.rank_step), random() limit 1;
  end if;
  if v_bot.slug is null then raise exception 'no bots available'; end if;
  -- 939: kovos bilietas – be jo rezultatas prieš botą nepriimamas
  insert into public.ranked_bot_tickets(user_id, bot_slug, format)
    values (v_uid, v_bot.slug, case when p_format = 'classic' then 'classic' else 'zmk' end);
  return jsonb_build_object(
    'slug', v_bot.slug, 'name', v_bot.name, 'avatar', v_bot.avatar,
    'faction', v_bot.faction, 'faction_slug', v_bot.faction_slug,
    'rank_step', v_bot.rank_step, 'difficulty', v_bot.difficulty
  );
end $$;
grant execute on function public.rvn_pick_bot(text) to authenticated;

-- ─── 6) Reitingo rezultatas ─────────────────────────────────────────────────
-- Pats skaičiavimas (buvęs rvn_report_ranked_match kūnas) – dabar vidinis, bet kuriam žaidėjui
create or replace function public.rvn__ranked_apply(p_uid uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := p_uid; v_flat int;
  v_season public.ranked_seasons; v_p public.ranked_profiles; v_cfg jsonb; v_mr jsonb;
  v_kind text := p_payload->>'opponentKind'; v_opp_id text := p_payload->>'opponentId';
  v_result text := p_payload->>'result'; v_won boolean := (p_payload->>'result' = 'win');
  v_stats jsonb := coalesce(p_payload->'stats', '{}'::jsonb);
  v_cmid text := p_payload->>'clientMatchId';
  v_format text := case when p_payload->>'format' = 'classic' then 'classic' else 'zmk' end;
  v_is_real boolean := (p_payload->>'opponentKind' = 'real');
  v_before int; v_after int; v_best int; v_floor int; v_lb int; v_la int; v_change text; v_streak int; v_bonus boolean := false;
  v_exp int; v_sxp int; v_first int := 0; v_gold int := 0; v_new int[]; v_xp0 bigint; v_xp1 bigint; v_levels jsonb;
  v_match_id uuid; v_unlocked text[]; v_last text[];
  v_ck int := coalesce((v_stats->>'creaturesKilled')::int, 0); v_cl int := coalesce((v_stats->>'creaturesLost')::int, 0);
  v_chk int := coalesce((v_stats->>'championsKilled')::int, 0); v_chl int := coalesce((v_stats->>'championsLost')::int, 0);
  v_tk int := coalesce((v_stats->>'totalKills')::int, 0); v_td int := coalesce((v_stats->>'totalDeaths')::int, 0);
  v_dd int := coalesce((v_stats->>'damageDealtToEnemyPlayer')::int, 0); v_dt int := coalesce((v_stats->>'damageTaken')::int, 0);
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if v_result not in ('win','loss') then raise exception 'invalid result'; end if;
  if v_kind not in ('bot','real') then raise exception 'invalid opponent kind'; end if;

  v_season := public.rvn_active_season(v_format);
  insert into public.ranked_profiles(user_id, season_id) values (v_uid, v_season.id) on conflict (user_id, season_id) do nothing;
  select * into v_p from public.ranked_profiles where user_id = v_uid and season_id = v_season.id for update;
  if v_cmid is not null and exists (select 1 from public.ranked_matches where player_id = v_uid and client_match_id = v_cmid) then
    raise exception 'duplicate match submission';
  end if;
  select value into v_cfg from public.economy_config where key = 'ranked_v2';
  select value->'ranked'->(case when v_won then 'win' else 'loss' end) into v_mr from public.economy_config where key = 'match_rewards';

  -- 939: pastovus sidabras už reitingo kovą (iki šiol jį klientas pasiimdavo atskiru rvn_award_gold)
  v_flat := case when v_won then 80 else 25 end;

  -- Žingsniai
  v_before := v_p.rank_step; v_lb := v_p.loss_counter; v_la := 0;
  v_floor := public.rvn__ranked_floor(v_p.best_rank_step);
  if v_won then
    v_streak := v_p.win_streak + 1;
    v_bonus := v_streak >= coalesce((v_cfg->>'streak_from')::int, 3) and v_before < coalesce((v_cfg->>'streak_max_step')::int, 120);
    v_after := least(v_before + case when v_bonus then 2 else 1 end, 149);
  else
    v_streak := 0;
    if v_before <= v_floor then v_after := v_before;                    -- saugi riba: nekrenta ir skaitiklis neauga
    elsif v_lb + 1 >= 2 then v_after := v_before - 1;
    else v_after := v_before; v_la := v_lb + 1; end if;
  end if;
  v_change := case when v_after > v_before then 'up' when v_after < v_before then 'down' else 'same' end;
  v_best := greatest(v_p.best_rank_step, v_after);

  -- Sidabras už pirmą kartą pasiektą rangą
  select coalesce(array_agg(n), '{}') into v_new
    from (select distinct public.rvn_rank_number(s) n from generate_series(v_before + 1, v_after) s) x
   where not (n = any(v_p.reached_numbers)) and n < public.rvn_rank_number(v_p.best_rank_step);
  v_gold := cardinality(v_new) * coalesce((v_cfg->>'rank_silver')::int, 0);

  -- XP: tiek, kiek rodo paskyros lygių ekranas; pirma dienos pergalė – bet kuriame režime.
  -- (rvn_record_ranked_match tą pačią kovą į matches gali įrašyti sekunde anksčiau – todėl 60 s langas)
  v_exp := coalesce((v_mr->>'account_xp')::int, 0); v_sxp := coalesce((v_mr->>'season_xp')::int, 0);
  if v_won
     and not exists (select 1 from public.matches where user_id = v_uid and result = 'win' and valid_for_rewards
                      and created_at >= date_trunc('day', now()) and created_at < now() - interval '60 seconds')
     and not exists (select 1 from public.ranked_matches where player_id = v_uid and result = 'win' and created_at >= date_trunc('day', now())) then
    select coalesce((value->>'firstWinOfDay')::int, 0) into v_first from public.economy_config where key = 'account_xp_sources';
    v_first := coalesce(v_first, 0); v_exp := v_exp + v_first;
  end if;

  v_last := (array[coalesce(v_opp_id, '')] || v_p.last_opponent_ids);
  if array_length(v_last, 1) > 3 then v_last := v_last[1:3]; end if;

  update public.ranked_profiles set
    rank_step = v_after, loss_counter = v_la, best_rank_step = v_best,
    wins = wins + (case when v_won then 1 else 0 end), losses = losses + (case when v_won then 0 else 1 end),
    wins_vs_real = wins_vs_real + (case when v_won and v_is_real then 1 else 0 end),
    losses_vs_real = losses_vs_real + (case when not v_won and v_is_real then 1 else 0 end),
    win_streak = v_streak, best_win_streak = greatest(best_win_streak, v_streak),
    reached_numbers = reached_numbers || v_new,
    portal_exp_earned = portal_exp_earned + v_exp, ranked_gold_earned = ranked_gold_earned + v_gold,
    creatures_killed = creatures_killed + v_ck, creatures_lost = creatures_lost + v_cl,
    champions_killed = champions_killed + v_chk, champions_lost = champions_lost + v_chl,
    total_kills = total_kills + v_tk, total_deaths = total_deaths + v_td,
    total_damage_dealt = total_damage_dealt + v_dd, total_damage_taken = total_damage_taken + v_dt,
    main_faction = coalesce(p_payload->>'playerFaction', main_faction), last_opponent_ids = v_last
  where user_id = v_uid and season_id = v_season.id;

  insert into public.ranked_matches(season_id, player_id, opponent_kind, opponent_id, opponent_name, opponent_rank_step,
    player_faction, opponent_faction, result, rank_step_before, rank_step_after, loss_counter_before, loss_counter_after,
    rank_change, reason, duration_seconds, turns_played, player_stats, exp_gained, gold_gained, client_match_id)
  values (v_season.id, v_uid, v_kind, v_opp_id, coalesce(p_payload->>'opponentName', 'Priešininkas'), coalesce((p_payload->>'opponentRankStep')::int, 0),
    p_payload->>'playerFaction', p_payload->>'opponentFaction', v_result, v_before, v_after, v_lb, v_la, v_change,
    case when v_bonus then 'win_streak' when v_change = 'down' then 'second_loss' when not v_won and v_before <= v_floor then 'safe_floor' else 'match' end,
    coalesce((p_payload->>'durationSeconds')::int, 0), coalesce((p_payload->>'turnsPlayed')::int, 0), v_stats, v_exp, v_gold, v_cmid)
  returning id into v_match_id;

  select coalesce(xp_total, 0) into v_xp0 from public.profiles where id = v_uid;
  perform public.rvn__grant_reward_payload(v_uid, jsonb_build_array(
    jsonb_build_object('type','account_xp','amount',v_exp), jsonb_build_object('type','season_xp','amount',v_sxp),
    jsonb_build_object('type','currency','currency','silver','amount',v_gold + v_flat)), 'match', v_match_id::text);
  v_levels := public.rvn__check_level_rewards(v_uid);
  select coalesce(xp_total, 0) into v_xp1 from public.profiles where id = v_uid;

  if v_kind = 'bot' and v_opp_id is not null then
    update public.ranked_bots set
      wins = wins + (case when v_won then 0 else 1 end), losses = losses + (case when v_won then 1 else 0 end),
      wins_vs_real = wins_vs_real + (case when v_won then 0 else 1 end), losses_vs_real = losses_vs_real + (case when v_won then 1 else 0 end),
      creatures_killed = creatures_killed + v_cl, creatures_lost = creatures_lost + v_ck,
      total_kills = total_kills + v_td, total_deaths = total_deaths + v_tk,
      total_damage_dealt = total_damage_dealt + v_dt, total_damage_taken = total_damage_taken + v_dd
    where slug = v_opp_id;
  end if;

  -- tik šia kova pasiekti rangų atlygiai
  select coalesce(array_agg(reward_key order by required_rank_step), '{}') into v_unlocked
    from public.ranked_rewards where active and required_rank_step > v_p.best_rank_step and required_rank_step <= v_best;

  return jsonb_build_object(
    'rankStepBefore', v_before, 'rankStepAfter', v_after, 'rankChange', v_change,
    'lossCounterBefore', v_lb, 'lossCounterAfter', v_la,
    'hitFloor', (not v_won and v_before <= v_floor), 'hitCeiling', (v_won and v_before = 149),
    'streak', v_streak, 'streakBonus', v_bonus, 'floorStep', public.rvn__ranked_floor(v_best),
    'expGained', v_exp, 'seasonXpGained', v_sxp, 'firstWinBonus', v_first, 'goldGained', v_gold,
    'newRankNumberReached', (select min(n) from unnest(v_new) n),
    'unlockedRewardKeys', to_jsonb(v_unlocked),
    'unlockedRewards', (select coalesce(jsonb_agg(jsonb_build_object('key', reward_key, 'step', required_rank_step, 'rewards', rewards) order by required_rank_step), '[]'::jsonb)
                          from public.ranked_rewards where reward_key = any(v_unlocked)),
    'completedAchievementKeys', '[]'::jsonb,
    'accountXpBefore', v_xp0, 'accountXpAfter', greatest(v_xp1, v_xp0 + v_exp), 'levelRewards', coalesce(v_levels, '[]'::jsonb),
    'matchId', v_match_id);
end $$;

-- Ginčų skaičius per 30 d. (abu tvirtino laimėję)
create or replace function public.rvn__ranked_disputes(p_uid uuid)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.ranked_reports where user_id = p_uid and created_at > now() - interval '30 days' and outcome->>'status' = 'disputed'
$$;

-- Vienos kovos užskaitymas. Kviečiama kiekvieno pranešimo / tikrinimo metu.
create or replace function public.rvn__ranked_resolve(p_match uuid)
returns void language plpgsql security definer set search_path = public as $$
declare m public.pvp_matches; h public.ranked_reports; g public.ranked_reports; r public.ranked_reports;
        v_win uuid; v_lose uuid; v_status text; u uuid; v_other uuid; v_pay jsonb; v_res text; v_name text; v_step int; v_out jsonb;
begin
  select * into m from public.pvp_matches where id = p_match for update;
  if m.id is null or not m.ranked or m.settled_at is not null or m.guest_id is null then return; end if;
  select * into h from public.ranked_reports where match_id = p_match and user_id = m.host_id;
  select * into g from public.ranked_reports where match_id = p_match and user_id = m.guest_id;
  if h.user_id is null and g.user_id is null then return; end if;
  if m.on_server and coalesce(h.source, g.source) <> 'server' and m.created_at > now() - interval '3 hours' then return; end if;   -- rezultatą praneš PvP serveris

  if h.source = 'server' or g.source = 'server' then
    v_win := case when coalesce(h.result, case when g.result = 'win' then 'loss' else 'win' end) = 'win' then m.host_id else m.guest_id end;
  elsif h.result = 'loss' and (g.result is distinct from 'loss' or h.created_at <= g.created_at) then v_win := m.guest_id;
  elsif g.result = 'loss' then v_win := m.host_id;
  elsif h.result = 'win' and g.result = 'win' then
    -- Abu tvirtina laimėję: niekam nieko, nebent vienas tokių ginčų turi gerokai daugiau
    v_status := 'disputed';
    if public.rvn__ranked_disputes(m.host_id) >= public.rvn__ranked_disputes(m.guest_id) + 2 then v_win := m.guest_id; v_status := null;
    elsif public.rvn__ranked_disputes(m.guest_id) >= public.rvn__ranked_disputes(m.host_id) + 2 then v_win := m.host_id; v_status := null; end if;
  else
    -- Praneša tik laimėtojas
    r := case when h.user_id is not null then h else g end;
    v_other := case when r.user_id = m.host_id then m.guest_id else m.host_id end;
    if least(m.host_client, m.guest_client) < 1 then
      -- senas klientas: užskaitom tik pranešusiam; kitas praneš pats (jei irgi „win" – bus ginčas)
      if r.outcome is null then
        select rank_step into v_step from public.ranked_profiles p join public.ranked_seasons s on s.id = p.season_id
          where p.user_id = v_other and s.is_active and s.format = m.format;
        update public.ranked_reports set outcome = public.rvn__ranked_apply(r.user_id, r.payload || jsonb_build_object('opponentKind', 'real', 'opponentId', v_other,
               'result', 'win', 'format', m.format, 'clientMatchId', p_match::text, 'opponentRankStep', coalesce(v_step, 0)))
         where match_id = p_match and user_id = r.user_id;
      end if;
      return;
    end if;
    if m.created_at > now() - make_interval(secs => public.rvn__pvp_cfg('min_win_age_seconds', 90))
       or public.rvn__pvp_other_alive(p_match, v_other, r.created_at) then return; end if;   -- laukiam varžovo
    v_win := r.user_id;
  end if;

  if v_win is not null then
    v_lose := case when v_win = m.host_id then m.guest_id else m.host_id end;
    -- Susitarti žaidimai: tos pačios poros reitingas per dieną ribotas
    if (select count(*) from public.ranked_matches where player_id = v_win and opponent_kind = 'real' and opponent_id = v_lose::text
          and result = 'win' and created_at > now() - interval '24 hours') >= public.rvn__pvp_cfg('pair_wins_per_day', 5) then v_status := 'limited'; end if;
  end if;

  foreach u in array array[m.host_id, m.guest_id] loop
    v_other := case when u = m.host_id then m.guest_id else m.host_id end;
    r := case when u = m.host_id then h else g end;
    continue when r.outcome is not null;                         -- jau užskaityta (senas klientas)
    v_res := case when v_win is null then coalesce(r.result, 'win') when u = v_win then 'win' else 'loss' end;
    if v_status is not null then v_out := jsonb_build_object('status', v_status);
    else
      v_name := case when u = m.host_id then m.guest_name else m.host_name end;
      select rank_step into v_step from public.ranked_profiles p join public.ranked_seasons s on s.id = p.season_id
        where p.user_id = v_other and s.is_active and s.format = m.format;
      v_pay := coalesce(r.payload, '{}'::jsonb) || jsonb_build_object('opponentKind', 'real', 'opponentId', v_other, 'opponentName', coalesce(v_name, 'Žaidėjas'),
        'opponentRankStep', coalesce(v_step, 0), 'result', v_res, 'format', m.format, 'clientMatchId', p_match::text);
      v_out := public.rvn__ranked_apply(u, v_pay);
    end if;
    insert into public.ranked_reports(match_id, user_id, result, source, outcome) values (p_match, u, v_res, 'silent', v_out)
      on conflict (match_id, user_id) do update set outcome = excluded.outcome;
  end loop;
  update public.pvp_matches set settled_at = now(), status = 'finished',
         winner = case when v_win = host_id then 'host' when v_win = guest_id then 'guest' end where id = p_match;
end $$;

create or replace function public.rvn_report_ranked_match(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); m public.pvp_matches; v_id uuid; v_tk public.ranked_bot_tickets; v_out jsonb;
        v_result text := p_payload->>'result'; v_kind text := p_payload->>'opponentKind';
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if v_result not in ('win','loss') then raise exception 'invalid result'; end if;

  if v_kind = 'bot' then
    perform pg_advisory_xact_lock(hashtext('rvn_ranked_bot'), hashtext(v_uid::text));
    if exists (select 1 from public.ranked_matches where player_id = v_uid and client_match_id = p_payload->>'clientMatchId') then
      raise exception 'duplicate match submission';
    end if;
    select * into v_tk from public.ranked_bot_tickets where user_id = v_uid and used_at is null and bot_slug = p_payload->>'opponentId'
      order by created_at desc limit 1 for update;
    if v_tk.id is null then raise exception 'match_not_found'; end if;
    if v_result = 'win' and v_tk.created_at > now() - make_interval(secs => public.rvn__pvp_cfg('bot_min_win_seconds', 60)) then raise exception 'match_too_short'; end if;
    if v_result = 'win' and (select count(*) from public.ranked_matches where player_id = v_uid and opponent_kind = 'bot' and result = 'win'
         and created_at > now() - interval '24 hours') >= public.rvn__pvp_cfg('bot_wins_per_day', 60) then raise exception 'daily_limit'; end if;
    update public.ranked_bot_tickets set used_at = now(), result = v_result where id = v_tk.id;
    return public.rvn__ranked_apply(v_uid, p_payload || jsonb_build_object('format', v_tk.format));
  elsif v_kind <> 'real' or v_kind is null then raise exception 'invalid opponent kind';
  end if;

  begin v_id := (p_payload->>'clientMatchId')::uuid; exception when others then raise exception 'match_not_found'; end;
  select * into m from public.pvp_matches where id = v_id and ranked and v_uid in (host_id, guest_id);
  if m.id is null then raise exception 'match_not_found'; end if;
  if m.status = 'cancelled' then return jsonb_build_object('status', 'cancelled'); end if;
  -- pirmas pranešimas galioja; kartotinis kvietimas = „ar jau užskaityta?"
  if m.settled_at is null then
    insert into public.ranked_reports(match_id, user_id, result, payload) values (v_id, v_uid, v_result, p_payload) on conflict do nothing;
    perform public.rvn__ranked_resolve(v_id);
  end if;
  select outcome into v_out from public.ranked_reports where match_id = v_id and user_id = v_uid;
  return coalesce(v_out, jsonb_build_object('status', 'pending'));
end $$;
grant execute on function public.rvn_report_ranked_match(jsonb) to authenticated;

-- Nebaigti reikalai: kovos, kurių rezultatas laukia, ir paliktos kovos prieš botą (= pralaimėjimas)
create or replace function public.rvn_ranked_settle()
returns int language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_id uuid; b public.ranked_bot_tickets; v_n int := 0; v_bot public.ranked_bots;
begin
  if v_uid is null then return 0; end if;
  for v_id in select id from public.pvp_matches where ranked and settled_at is null and (host_id = v_uid or guest_id = v_uid)
               and exists (select 1 from public.ranked_reports x where x.match_id = pvp_matches.id) order by created_at limit 20 loop
    perform public.rvn__ranked_resolve(v_id); v_n := v_n + 1;
  end loop;
  perform pg_advisory_xact_lock(hashtext('rvn_ranked_bot'), hashtext(v_uid::text));
  for b in select * from public.ranked_bot_tickets where user_id = v_uid and used_at is null order by created_at for update loop
    update public.ranked_bot_tickets set used_at = now(), result = 'abandoned' where id = b.id;
    select * into v_bot from public.ranked_bots where slug = b.bot_slug;
    perform public.rvn__ranked_apply(v_uid, jsonb_build_object('opponentKind', 'bot', 'opponentId', b.bot_slug, 'opponentName', coalesce(v_bot.name, 'Priešininkas'),
      'opponentRankStep', coalesce(v_bot.rank_step, 0), 'result', 'loss', 'format', b.format, 'clientMatchId', b.id::text));
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
grant execute on function public.rvn_ranked_settle() to authenticated;

-- ─── 7) PvP serveris (apps/server, tik service_role) ─────────────────────────
create or replace function public.rvn_server_begin_match(p_match uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m public.pvp_matches;
begin
  update public.pvp_matches set on_server = true where id = p_match and guest_id is not null and status in ('ready', 'active') and settled_at is null returning * into m;
  if m.id is null then return null; end if;
  return jsonb_build_object('host', m.host_id, 'guest', m.guest_id, 'format', m.format, 'ranked', m.ranked,
    'turnSeconds', case when exists (select 1 from public.dig_tourney_matches where pvp_match_id = m.id) then 60 else 120 end,
    'hostDeck',  (select coalesce(jsonb_agg(jsonb_build_object('card_id', card_id, 'quantity', quantity, 'is_side_deck', coalesce(is_side_deck, false))), '[]'::jsonb) from public.deck_cards where deck_id = m.host_deck_id),
    'guestDeck', (select coalesce(jsonb_agg(jsonb_build_object('card_id', card_id, 'quantity', quantity, 'is_side_deck', coalesce(is_side_deck, false))), '[]'::jsonb) from public.deck_cards where deck_id = m.guest_deck_id));
end $$;
create or replace function public.rvn_server_report_match(p_match uuid, p_host_won boolean, p_turns int default 0)
returns void language plpgsql security definer set search_path = public as $$
declare m public.pvp_matches; v_pay jsonb := jsonb_build_object('turnsPlayed', p_turns, 'durationSeconds', p_turns * 30);
begin
  select * into m from public.pvp_matches where id = p_match for update;
  if m.id is null or m.settled_at is not null then return; end if;
  if not m.ranked then update public.pvp_matches set status = 'finished', settled_at = now(), winner = case when p_host_won then 'host' else 'guest' end where id = p_match; return; end if;
  insert into public.ranked_reports(match_id, user_id, result, source, payload)
    values (p_match, m.host_id, case when p_host_won then 'win' else 'loss' end, 'server', v_pay),
           (p_match, m.guest_id, case when p_host_won then 'loss' else 'win' end, 'server', v_pay)
    on conflict (match_id, user_id) do update set result = excluded.result, source = 'server';
  perform public.rvn__ranked_resolve(p_match);
end $$;

-- ─── 8) Turnyras: ginčas kartojamas ─────────────────────────────────────────
create or replace function public.rvn__tourney_tick(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_t public.dig_tournaments; v_cfg jsonb; m record; a public.dig_tourney_entrants; b public.dig_tourney_entrants;
        v_changed boolean; v_i int := 0; v_pa numeric; v_ra int; v_rb int; v_w uuid;
begin
  select * into v_t from public.dig_tournaments where id = p_id for update;
  if not found or v_t.status <> 'running' then return; end if;
  v_cfg := public.rvn__tourney_cfg();
  loop
    v_i := v_i + 1; v_changed := false;
    exit when v_i > 64;
    for m in select * from public.dig_tourney_matches where tournament_id = p_id and status in ('waiting', 'ready_check', 'live')
                and entrant_a is not null and entrant_b is not null order by bracket, round, idx loop
      select * into a from public.dig_tourney_entrants where id = m.entrant_a;
      select * into b from public.dig_tourney_entrants where id = m.entrant_b;
      -- pasitraukęs žaidėjas pralaimi techniškai
      if a.status = 'left' or b.status = 'left' then
        perform public.rvn__tourney_resolve(m.id, case when a.status = 'left' and b.status <> 'left' then b.id else a.id end, 'forfeit');
        v_changed := true; continue;
      end if;
      if m.status = 'waiting' then
        if a.bot_slug is not null and b.bot_slug is not null then
          -- botas prieš botą: tikimybė pagal rangą (0.2–0.8)
          select coalesce(rank_step, 0) into v_ra from public.ranked_bots where slug = a.bot_slug;
          select coalesce(rank_step, 0) into v_rb from public.ranked_bots where slug = b.bot_slug;
          v_pa := greatest(0.2, least(0.8, 0.5 + (coalesce(v_ra, 0) - coalesce(v_rb, 0)) / 200.0));
          v_w := case when random() < v_pa then a.id else b.id end;
          perform public.rvn__tourney_resolve(m.id, v_w, 'sim');
        else
          update public.dig_tourney_matches
             set status = 'ready_check', ready_a = (a.bot_slug is not null), ready_b = (b.bot_slug is not null),
                 ready_deadline = now() + make_interval(secs => coalesce((v_cfg->>'ready_seconds')::int, 60)), updated_at = now()
           where id = m.id;
        end if;
        v_changed := true;
      elsif m.status = 'ready_check' then
        if m.ready_a and m.ready_b then
          perform public.rvn__tourney_go_live(m.id); v_changed := true;
        elsif m.ready_deadline is not null and now() > m.ready_deadline then
          -- nepasiruošęs pralaimi; abu – pralaimi aukštesnio seed numerio (žemesnės vietos) žaidėjas
          v_w := case when m.ready_a and not m.ready_b then a.id
                      when m.ready_b and not m.ready_a then b.id
                      when coalesce(a.seed, 0) <= coalesce(b.seed, 0) then a.id else b.id end;
          perform public.rvn__tourney_resolve(m.id, v_w, 'no_show'); v_changed := true;
        end if;
      elsif m.status = 'live' then
        if m.report_a is not null and m.report_b is not null and m.report_a <> m.report_b and m.replays < 1 then
          -- 939: rezultatai nesutampa → kova kartojama (iki šiol visada laimėdavo A pusė)
          update public.dig_tourney_matches
             set status = 'ready_check', ready_a = (a.bot_slug is not null), ready_b = (b.bot_slug is not null), replays = replays + 1,
                 report_a = null, report_b = null, first_report_at = null, pvp_match_id = null, started_at = null,
                 ready_deadline = now() + make_interval(secs => coalesce((v_cfg->>'ready_seconds')::int, 60)), updated_at = now()
           where id = m.id;
          v_changed := true;
        elsif m.report_a is not null and m.report_b is not null then
          perform public.rvn__tourney_resolve(m.id, case when m.report_a = m.report_b or random() < 0.5 then m.report_a else m.report_b end, case when m.report_a = m.report_b then 'played' else 'disputed' end); v_changed := true;
        elsif m.first_report_at is not null and now() > m.first_report_at + make_interval(secs => coalesce((v_cfg->>'report_confirm_seconds')::int, 60))
              and not public.rvn__pvp_other_alive(m.pvp_match_id, case when m.report_a is not null then b.user_id else a.user_id end, m.first_report_at) then
          perform public.rvn__tourney_resolve(m.id, coalesce(m.report_a, m.report_b), 'played'); v_changed := true;
        elsif now() > m.started_at + make_interval(mins => coalesce((v_cfg->>'match_timeout_minutes')::int, 45)) then
          perform public.rvn__tourney_resolve(m.id, case when random() < 0.5 then a.id else b.id end, 'timeout'); v_changed := true;
        end if;
      end if;
    end loop;
    exit when not v_changed;
    select * into v_t from public.dig_tournaments where id = p_id;
    exit when v_t.status <> 'running';
  end loop;
end $$;

-- ─── 9) Uždaromi seni keliai ────────────────────────────────────────────────
-- Sidabrą už reitingo kovą dabar duoda rvn__ranked_apply. Senas klientas šį RPC dar kviečia –
-- grąžinam balansą, bet nieko nebeduodam (iki šiol buvo galima kviesti be ribos).
create or replace function public.rvn_award_gold(p_reason text, p_amount int)
returns int language sql stable security definer set search_path = public as $$
  select gold from public.profiles where id = auth.uid()
$$;

create or replace function public.rvn_report_match_v2(
  p_client_match_id uuid, p_mode text, p_result text,
  p_duration_seconds integer default 0, p_turns integer default 0,
  p_player_actions integer default 0, p_opponent_actions integer default 0,
  p_opponent_id uuid default null, p_opponent_type text default 'human',
  p_difficulty text default null, p_opponent_deck text default null, p_format text default 'zmk')
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_cfg jsonb; v_val jsonb; v_streak jsonb; v_mode jsonb; v_side jsonb;
  v_won boolean := (p_result = 'win');
  v_valid boolean; v_minA int; v_axp int; v_sxp int; v_slv int; v_lvl int;
  v_cap int; v_cnt int; v_after jsonb; v_streakCount int := 0; v_delta int := 0;
  v_xp0 bigint; v_xp1 bigint; v_payload jsonb; v_bonus jsonb; v_levelRewards jsonb := '[]'::jsonb;
  v_evt jsonb; v_base jsonb;
  v_fw int := 0; v_firstWin int := 0;
begin
  if v_uid is null then return jsonb_build_object('error','no auth'); end if;
  -- 939: reitingo atlygį duoda tik rvn_report_ranked_match (šis režimas neturi dienos ribos)
  if p_mode = 'ranked' then return jsonb_build_object('error','use rvn_report_ranked_match'); end if;
  if p_client_match_id is not null and exists (select 1 from public.matches where user_id=v_uid and client_match_id=p_client_match_id) then
    select jsonb_build_object('valid', valid_for_rewards, 'duplicate', true,
      'rewards', jsonb_build_object('account_xp',account_xp_reward,'season_xp',season_xp_reward,'silver',silver_reward))
      into v_payload from public.matches where user_id=v_uid and client_match_id=p_client_match_id limit 1;
    return v_payload;
  end if;

  select value into v_cfg    from public.economy_config where key='match_rewards';
  select value into v_val    from public.economy_config where key='match_validity';
  select value into v_streak from public.economy_config where key='win_streak_bonus';
  v_mode := v_cfg->p_mode;
  if v_mode is null then return jsonb_build_object('error','unknown mode'); end if;

  v_minA := coalesce((v_val->>'min_actions')::int,3);
  v_valid := p_duration_seconds >= coalesce((v_val->>'min_duration_seconds')::int,180)
          or p_turns            >= coalesce((v_val->>'min_turns')::int,5)
          or (p_player_actions >= v_minA and p_opponent_actions >= v_minA);

  if not v_valid then
    insert into public.matches(user_id, client_match_id, opponent_id, opponent_type, mode, result,
      duration_seconds, turns_played, player_actions_count, opponent_actions_count, valid_for_rewards, difficulty, opponent_deck, format)
      values (v_uid, p_client_match_id, p_opponent_id, p_opponent_type, p_mode, p_result,
      p_duration_seconds, p_turns, p_player_actions, p_opponent_actions, false, p_difficulty, p_opponent_deck, case when p_format='classic' then 'classic' else 'zmk' end);
    if v_won is not true and p_mode='ranked' then update public.profiles set ranked_win_streak=0 where id=v_uid; end if;
    return jsonb_build_object('valid', false);
  end if;

  v_side := v_mode->(case when v_won then 'win' else 'loss' end);
  v_axp := coalesce((v_side->>'account_xp')::int,0);
  v_sxp := coalesce((v_side->>'season_xp')::int,0);
  v_slv := coalesce((v_side->>'silver')::int,0);

  -- PvE: sidabras pagal sudėtingumą × varžovo kaladę (bot.silver_by_level), jei nustatyta
  if p_mode = 'bot' and p_difficulty is not null and p_opponent_deck is not null then
    v_lvl := (v_mode->'silver_by_level'->p_opponent_deck->>p_difficulty)::int;
    if v_lvl is not null then
      v_slv := case when v_won then v_lvl else floor(v_lvl * 0.25) end;
    end if;
  end if;

  v_cap := coalesce((v_mode->>'daily_cap')::int, 0);
  if v_cap > 0 then
    select count(*) into v_cnt from public.matches
      where user_id=v_uid and mode=p_mode and valid_for_rewards and created_at >= date_trunc('day', now());
    if v_cnt >= v_cap then
      v_after := v_mode->'after_cap';
      v_axp := floor(v_axp * coalesce((v_after->>'account_xp_pct')::numeric,100) / 100.0);
      v_sxp := floor(v_sxp * coalesce((v_after->>'season_xp_pct')::numeric,100) / 100.0);
      v_slv := floor(v_slv * coalesce((v_after->>'silver_pct')::numeric,100) / 100.0);
    end if;
  end if;

  -- LIVE EVENTAI: daugikliai (po dienos ribos, prieš serijos bonusą)
  v_base := jsonb_build_object('account_xp', v_axp, 'season_xp', v_sxp, 'silver', v_slv);
  v_evt := public.rvn__event_match_multipliers(v_uid, p_mode, v_won);
  if v_evt is not null then
    v_axp := floor(v_axp * (v_evt->>'account_xp')::numeric);
    v_sxp := floor(v_sxp * (v_evt->>'season_xp')::numeric);
    v_slv := floor(v_slv * (v_evt->>'silver')::numeric);
    v_evt := v_evt || jsonb_build_object('bonus', jsonb_build_object(
      'account_xp', v_axp - (v_base->>'account_xp')::int,
      'season_xp',  v_sxp - (v_base->>'season_xp')::int,
      'silver',     v_slv - (v_base->>'silver')::int));
  end if;

  -- (848) PIRMA DIENOS PERGALĖ: papildomas paskyros XP kartą per dieną (UTC), bet kuriame režime.
  --  Skaičiuojama po eventų daugiklių, kad bonusas nebūtų dauginamas.
  if v_won then
    select coalesce((value->>'firstWinOfDay')::int, 0) into v_fw from public.economy_config where key = 'account_xp_sources';
    if coalesce(v_fw, 0) > 0 and not exists (
      select 1 from public.matches
       where user_id = v_uid and result = 'win' and valid_for_rewards
         and created_at >= date_trunc('day', now())) then
      v_firstWin := v_fw;
      v_axp := v_axp + v_firstWin;
    end if;
  end if;

  if p_mode='ranked' then
    if v_won then
      update public.profiles set ranked_win_streak = ranked_win_streak + 1 where id=v_uid returning ranked_win_streak into v_streakCount;
      if v_streakCount >= 5 then v_bonus := v_streak->'5';
      elsif v_streakCount >= 3 then v_bonus := v_streak->'3'; end if;
      if v_bonus is not null then
        v_sxp := v_sxp + coalesce((v_bonus->>'season_xp')::int,0);
        v_slv := v_slv + coalesce((v_bonus->>'silver')::int,0);
      end if;
    else
      update public.profiles set ranked_win_streak = 0 where id=v_uid;
    end if;
    v_delta := coalesce((v_mode->>(case when v_won then 'ranked_step_win' else 'ranked_step_loss' end))::int, 0);
  end if;

  select coalesce(xp_total,0) into v_xp0 from public.profiles where id=v_uid;

  v_payload := jsonb_build_array(
    jsonb_build_object('type','account_xp','amount',v_axp),
    jsonb_build_object('type','season_xp','amount',v_sxp),
    jsonb_build_object('type','currency','currency','silver','amount',v_slv)
  );
  perform public.rvn__grant_reward_payload(v_uid, v_payload, 'match', p_client_match_id::text);

  v_levelRewards := public.rvn__check_level_rewards(v_uid);

  insert into public.matches(user_id, client_match_id, opponent_id, opponent_type, mode, result,
    duration_seconds, turns_played, player_actions_count, opponent_actions_count, valid_for_rewards,
    account_xp_reward, season_xp_reward, silver_reward, ranked_progress_delta, difficulty, opponent_deck, format)
    values (v_uid, p_client_match_id, p_opponent_id, p_opponent_type, p_mode, p_result,
    p_duration_seconds, p_turns, p_player_actions, p_opponent_actions, true,
    v_axp, v_sxp, v_slv, v_delta, p_difficulty, p_opponent_deck, case when p_format='classic' then 'classic' else 'zmk' end);

  select coalesce(xp_total,0) into v_xp1 from public.profiles where id=v_uid;
  v_xp1 := greatest(v_xp1, v_xp0 + v_axp);

  return jsonb_build_object(
    'valid', true, 'result', p_result,
    'rewards', jsonb_build_object('account_xp',v_axp,'season_xp',v_sxp,'silver',v_slv),
    'streak', v_streakCount, 'rankedDelta', v_delta,
    'accountXpBefore', v_xp0, 'accountXpAfter', v_xp1,
    'levelRewards', v_levelRewards,
    'firstWinBonus', v_firstWin,
    'event', v_evt,
    'balances', (select jsonb_build_object('silver',gold,'rubies',rubies,'essence',essence) from public.profiles where id=v_uid)
  );
end $function$;
grant execute on function public.rvn_report_match_v2(uuid, text, text, integer, integer, integer, integer, uuid, text, text, text, text) to authenticated;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (
              p.proname in ('rvn_report_match', 'rvn_list_card', 'rvn_buy_listing')
              or p.proname like 'rvn\_trade\_%'
              or p.proname in ('rvn__pvp_cfg', 'rvn__deck_owned_ok', 'rvn__pvp_other_alive', 'rvn__ranked_apply', 'rvn__ranked_disputes',
                               'rvn__ranked_resolve', 'rvn__tourney_tick', 'rvn_server_begin_match', 'rvn_server_report_match')) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname like 'rvn\_server\_%' then execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
end $$;
-- politikai reikalinga funkcija
grant execute on function public.rvn__pvp_topic_ok(text, boolean) to authenticated;

-- ─── 10) Perėjimas ──────────────────────────────────────────────────────────
-- Šią akimirką vykstančios reitingo kovos: kad jų rezultatas dar būtų priimtas
do $$ begin
  if exists (select 1 from public.economy_config where key = 'pvp_integrity_applied') then return; end if;
  update public.pvp_matches set ranked = true where status = 'ready' and is_public and guest_id is not null and created_at > now() - interval '2 hours'
     and id in (select match_id from public.ranked_queue where match_id is not null);
  insert into public.economy_config(key, value) values ('pvp_integrity_applied', jsonb_build_object('at', now()));
end $$;

select 'OK: 20261225_pvp_integrity' as rezultatas;
