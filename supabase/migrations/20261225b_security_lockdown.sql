-- ════════════════════════════════════════════════════════════════════════════
--  SAUGUMAS (939) – vidinės funkcijos ir tiesioginiai rašymai
--  Svarbiausia: vidinės rvn__* funkcijos (pvz. rvn__grant_reward_payload) buvo kviečiamos
--  iš interneto net neprisijungus – bet kas galėjo duoti ar ATIMTI rubinus bet kuriai paskyrai.
--  Veikia ir su senu klientu; nuo kitų 939 migracijų nepriklauso; galima leisti kelis kartus.
-- ════════════════════════════════════════════════════════════════════════════

-- ─── 1) Vidinės funkcijos: tik pačiai DB (jas kviečia SECURITY DEFINER RPC) ──
do $$ declare f record; n int := 0; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace s on s.oid = p.pronamespace
            where s.nspname = 'public' and p.prokind = 'f'
              and (p.proname like 'rvn\_\_%' or p.proname in ('rvn_simulate_bot_matches', 'rvn_open_pack', 'rvn_open_pack_v2'))
              and p.proname <> 'rvn__pvp_topic_ok' loop                    -- šią kviečia Realtime politika
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    n := n + 1;
  end loop;
  raise notice 'Uždaryta vidinių funkcijų: %', n;
end $$;

-- ─── 2) Profilis: eventų žetonai ir uždėta kosmetika keičiami tik per RPC ─────
create or replace function public.rvn__profiles_guard()
returns trigger language plpgsql as $$
begin
  -- Tik tiesioginiai kliento (PostgREST, rolė authenticated/anon) atnaujinimai.
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if new.role is distinct from old.role
       or new.gold is distinct from old.gold
       or new.rubies is distinct from old.rubies
       or new.essence is distinct from old.essence
       or new.event_tokens is distinct from old.event_tokens
       or new.xp_total is distinct from old.xp_total
       or new.level is distinct from old.level
       or new.rank_key is distinct from old.rank_key
       or new.ranked_win_streak is distinct from old.ranked_win_streak
       or new.welcome_reward_claimed is distinct from old.welcome_reward_claimed
       or new.player_id is distinct from old.player_id
       or new.equipped_avatar is distinct from old.equipped_avatar
       or new.equipped_avatar_frame is distinct from old.equipped_avatar_frame
       or new.equipped_card_back is distinct from old.equipped_card_back
       or new.equipped_board is distinct from old.equipped_board
       -- vardas keičiamas tik per rvn_change_name()
       or new.username is distinct from old.username
       or new.display_name is distinct from old.display_name
       or new.username_changed_at is distinct from old.username_changed_at
       or new.previous_username is distinct from old.previous_username
       or new.previous_username_visible_until is distinct from old.previous_username_visible_until
       or new.previous_display_name is distinct from old.previous_display_name
    then
      raise exception 'profiles: protected column change not allowed' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

-- ─── 3) Kolekcija ir XP: tiesiogiai per REST pridėti nebegalima ──────────────
-- (portalo „Mano kortos" kiekį mažinti ir trinti dar leidžia; prideda tik RPC ir adminas)
create or replace function public.rvn__client_write_guard()
returns trigger language plpgsql as $$
begin
  if current_user not in ('authenticated', 'anon') or public.is_admin() then return new; end if;
  if tg_table_name = 'user_collections' and tg_op = 'UPDATE' then
    if new.user_id = old.user_id and new.card_id = old.card_id and new.quantity <= old.quantity then return new; end if;
  end if;
  raise exception '%: tiesioginis rašymas neleidžiamas', tg_table_name using errcode = '42501';
end $$;
do $$ declare t text; begin
  foreach t in array array['user_collections', 'xp_transactions', 'user_pack_inventory', 'user_cosmetics', 'user_inventory', 'user_card_finishes',
                           'reward_transactions', 'purchases', 'matches', 'ranked_profiles', 'ranked_matches', 'user_season_pass'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop trigger if exists trg_client_write_guard on public.%I', t);
    execute format('create trigger trg_client_write_guard before insert or update on public.%I for each row execute function public.rvn__client_write_guard()', t);
  end loop;
end $$;

-- ─── 4) Dvigubas pirkimas vienu metu: balansas ir pakuotės negali tapti neigiami ──
-- (kelios vienalaikės užklausos matydavo tą patį balansą). Grąžinus pirkinį (service_role) minusas leidžiamas.
create or replace function public.rvn__no_overdraft()
returns trigger language plpgsql as $$
begin
  if coalesce(auth.role(), '') not in ('authenticated', 'anon') then return new; end if;
  if tg_table_name = 'profiles' then
    if (new.gold < 0 and new.gold < old.gold) or (new.rubies < 0 and new.rubies < old.rubies)
       or (new.essence < 0 and new.essence < old.essence) or (new.event_tokens < 0 and new.event_tokens < old.event_tokens) then
      raise exception 'not enough';
    end if;
  elsif new.quantity < 0 and new.quantity < old.quantity then raise exception 'no pack to open';
  end if;
  return new;
end $$;
drop trigger if exists trg_no_overdraft on public.profiles;
create trigger trg_no_overdraft before update of gold, rubies, essence, event_tokens on public.profiles
  for each row execute function public.rvn__no_overdraft();
drop trigger if exists trg_no_overdraft on public.user_pack_inventory;
create trigger trg_no_overdraft before update of quantity on public.user_pack_inventory
  for each row execute function public.rvn__no_overdraft();

-- ─── 5) rvn_quest_event: sezono XP be ribos ─────────────────────────────────
-- Klientas praneša „laimėjau" ir gaudavo +15 / +30 sezono XP kiekvienu kvietimu. Dabar – ne daugiau kaip 30 pergalių per parą.
create or replace function public.rvn_quest_event(p_event text, p_amount int default 1)
returns setof public.user_daily_quests language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_today date := current_date; v_amt int := least(greatest(coalesce(p_amount,1),1), 20); v_xp int;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  perform public.rvn_get_daily_quests();
  update public.user_daily_quests
    set progress = least(target, progress + v_amt)
    where user_id = v_uid and quest_date = v_today and not claimed
      and (event_type = p_event or (event_type = 'win' and p_event in ('pve_win','pvp_win')));
  if p_event in ('pve_win','pvp_win') then
    perform pg_advisory_xact_lock(hashtext('rvn_quest_event'), hashtext(v_uid::text));
    if (select count(*) from public.reward_transactions where user_id = v_uid and source_type = 'quest_event' and created_at > now() - interval '24 hours') < 30 then
      v_xp := case when p_event='pvp_win' then 30 else 15 end;
      perform public.rvn__add_pass_xp(v_uid, v_xp);
      insert into public.reward_transactions(user_id, source_type, source_id, reward_type, amount) values (v_uid, 'quest_event', p_event, 'season_xp', v_xp);
    end if;
  end if;
  return query select * from public.user_daily_quests where user_id = v_uid and quest_date = v_today order by quest_key;
end $$;

-- ─── 6) Vaizdai (view) apeidavo RLS: neprisijungę matė neaktyvias kortas ─────
do $$ declare v text; begin
  foreach v in array array['card_translation_status', 'localized_audio_status', 'content_translation_status', 'rvn_curse_cards_health'] loop
    if to_regclass('public.' || v) is not null then execute format('alter view public.%I set (security_invoker = true)', v); end if;
  end loop;
end $$;

-- ─── 7) Nebenaudojami senos sistemos atlygiai ───────────────────────────────
-- Žaidimas juos pakeitė v2 funkcijomis, bet senosios liko kviečiamos – per scenarijų buvo galima imti dvigubus atlygius.
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace s on s.oid = p.pronamespace
            where s.nspname = 'public' and p.prokind = 'f' and p.proname in (
              'rvn_login_checkin', 'rvn_claim_monthly_login', 'rvn_claim_daily_task', 'rvn_reroll_daily_task', 'rvn_claim_daily_chest',
              'rvn_claim_pass_tier', 'rvn_unlock_season_pass', 'rvn_claim_season_reward', 'rvn_claim_quest', 'rvn_claim_ranked_achievement',
              'rvn_campaign_complete_node', 'rvn_buy_pack', 'rvn_buy_cosmetic') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

-- ─── 8) Portalo ženkliukai ir turnyrų XP: bet kas galėjo skirti bet kam ──────
-- Neprisijungę nebegali kviesti; prisijungęs ne adminas tiesiogiai gauti gali tik „secret_strategist" sau
-- (privatumo nustatymai). Turnyrų XP skiria adminas. Kvietimai iš trigerių ir kitų funkcijų nesikeičia.
do $$ declare f record; r text; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace s on s.oid = p.pronamespace
            where s.nspname = 'public' and p.prokind = 'f' and p.proname in ('try_award_badge', 'award_user_badges', 'award_tournament_xp_once') loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    foreach r in array array['authenticated', 'service_role', 'supabase_auth_admin'] loop
      if exists (select 1 from pg_roles where rolname = r) then execute format('grant execute on function %s to %I', f.sig, r); end if;
    end loop;
  end loop;
end $$;
create or replace function public.rvn__award_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_ctx text; v_outer text; v_key text;
begin
  if coalesce(auth.role(), '') not in ('authenticated', 'anon') or public.is_admin() then return new; end if;
  get diagnostics v_ctx = pg_context;
  -- išorinė (pirmoji) funkcija kvietimų grandinėje
  v_outer := (regexp_match(v_ctx, '^.*function "?(?:public\.)?"?([a-z_0-9]+)', 's'))[1];
  if v_outer = 'award_tournament_xp_once' then raise exception 'neleidžiama' using errcode = '42501'; end if;
  if v_outer = 'try_award_badge' then
    if new.user_id is distinct from auth.uid() then raise exception 'neleidžiama' using errcode = '42501'; end if;
    if tg_table_name = 'user_badges' then
      select to_jsonb(b)->>'badge_key' into v_key from public.badges b where b.id = new.badge_id;
      if v_key is distinct from 'secret_strategist' then raise exception 'neleidžiama' using errcode = '42501'; end if;
    end if;
  end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['user_badges', 'xp_transactions'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop trigger if exists trg_award_guard on public.%I', t);
    execute format('create trigger trg_award_guard before insert on public.%I for each row execute function public.rvn__award_guard()', t);
  end loop;
end $$;

-- ─── 9) Draugų kvietimai: blokavimas galioja ir čia, iki 30 per parą ─────────
create or replace function public.rvn__friend_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') not in ('authenticated', 'anon') then return new; end if;
  if exists (select 1 from public.user_blocks where (blocker_id = new.addressee_id and blocked_id = new.requester_id) or (blocker_id = new.requester_id and blocked_id = new.addressee_id)) then
    raise exception 'užklausos išsiųsti negalima';
  end if;
  if (select count(*) from public.friendships where requester_id = new.requester_id and status = 'pending' and created_at > now() - interval '24 hours') >= 30 then
    raise exception 'per daug užklausų – pabandyk rytoj';
  end if;
  return new;
end $$;
drop trigger if exists trg_friend_guard on public.friendships;
create trigger trg_friend_guard before insert on public.friendships for each row execute function public.rvn__friend_guard();

-- ─── 10) Pranešimai telefone: tas pats telefonas – tik paskutinei paskyrai ───
create or replace function public.rvn__push_token_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if length(new.token) > 4096 then raise exception 'bad token'; end if;
  new.platform := left(new.platform, 20);
  delete from public.user_push_tokens where token = new.token and user_id <> new.user_id;
  return new;
end $$;
drop trigger if exists trg_push_token_guard on public.user_push_tokens;
create trigger trg_push_token_guard before insert on public.user_push_tokens for each row execute function public.rvn__push_token_guard();

-- ─── 11) Ribos: DB nebegalima užpildyti šiukšlėmis ──────────────────────────
create or replace function public.rvn_save_digital_settings(p_settings jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if octet_length(coalesce(p_settings, '{}'::jsonb)::text) > 32768 then raise exception 'settings too large'; end if;
  update public.profiles set digital_settings = coalesce(p_settings, '{}'::jsonb) where id = auth.uid();
end $$;
create or replace function public.rvn_heartbeat_v2(p_platform text default null, p_version text default null)
returns void language sql security definer set search_path = public as $$
  update public.profiles
     set last_seen_at = now(),
         last_platform = coalesce(left(p_platform, 20), last_platform),
         last_app_version = coalesce(left(p_version, 40), last_app_version)
   where id = auth.uid();
$$;
create or replace function public.rvn__flood_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') not in ('authenticated', 'anon') then return new; end if;
  if tg_table_name = 'tutorial_events' then
    new.lesson_slug := left(new.lesson_slug, 80); new.step_id := left(new.step_id, 80); new.event_type := left(new.event_type, 40);
    if octet_length(new.meta::text) > 4096 then new.meta := '{}'::jsonb; end if;
    if new.user_id is null then
      if (select count(*) from public.tutorial_events where user_id is null and created_at > now() - interval '1 hour') >= 5000 then return null; end if;
    elsif (select count(*) from public.tutorial_events where user_id = new.user_id and created_at > now() - interval '1 hour') >= 1000 then return null; end if;
  elsif (select count(*) from public.beta_signups where created_at > now() - interval '1 hour') >= 500 then
    raise exception 'per daug registracijų – pabandyk vėliau';
  end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['tutorial_events', 'beta_signups'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop trigger if exists trg_flood_guard on public.%I', t);
    execute format('create trigger trg_flood_guard before insert on public.%I for each row execute function public.rvn__flood_guard()', t);
  end loop;
end $$;
create index if not exists tutorial_events_created_idx on public.tutorial_events (created_at desc);

-- ─── 12) Vienkartiniai atlygiai: dvi vienalaikės užklausos nebegauna dvigubai ─
do $$ declare d text; begin
  d := pg_get_functiondef('public.rvn_claim_welcome_reward()'::regprocedure);
  if d !~* 'for update' then
    execute replace(d, 'from public.profiles where id = v_uid;', 'from public.profiles where id = v_uid for update;');
  end if;
  d := pg_get_functiondef('public.rvn_claim_starter_deck(uuid)'::regprocedure);
  if d !~ 'perform 1 from public.profiles' then
    execute replace(d, 'select * into v_s from public.starter_decks', 'perform 1 from public.profiles where id = v_uid for update;' || chr(10) || '  select * into v_s from public.starter_decks');
  end if;
  if pg_get_functiondef('public.rvn_claim_welcome_reward()'::regprocedure) !~* 'for update'
     or pg_get_functiondef('public.rvn_claim_starter_deck(uuid)'::regprocedure) !~ 'perform 1 from public.profiles' then
    raise warning 'Vienkartinių atlygių užraktas neįdėtas – funkcijos tekstas kitoks, nei tikėtasi';
  end if;
end $$;

-- ─── Naujos vidinės funkcijos irgi tik DB viduje (trigeriams teisių nereikia) ─
revoke execute on function public.rvn__award_guard(), public.rvn__friend_guard(), public.rvn__push_token_guard(), public.rvn__flood_guard(),
  public.rvn__client_write_guard(), public.rvn__no_overdraft() from public, anon, authenticated;

-- ─── 13) Patikra: ką dar verta peržiūrėti (atsiųsti Claude ekrano nuotrauką) ──
select 'OK: 20261225b_security_lockdown' as kas, '' as detale
union all
select 'ISSUE vidinė funkcija dar atvira', p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname like 'rvn\_\_%' and p.proname <> 'rvn__pvp_topic_ok' and p.prorettype <> 'trigger'::regtype and has_function_privilege('anon', p.oid, 'execute')
union all
select 'sena funkcija' || case when p.prosecdef then ' (DEFINER)' else '' end, p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.prokind = 'f' and p.proname not like 'rvn%' and p.prorettype <> 'trigger'::regtype and has_function_privilege('authenticated', p.oid, 'execute')
   and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
union all
select 'be RLS', c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
union all
select 'rašymo politika: ' || cmd, tablename || ' / ' || policyname from pg_policies
 where schemaname = 'public' and cmd <> 'SELECT' and coalesce(qual, '') || coalesce(with_check, '') not ilike '%admin%'
union all
select 'failų saugyklos politika: ' || cmd, policyname || ' / ' || array_to_string(roles, ',') from pg_policies
 where schemaname = 'storage' and coalesce(qual, '') || coalesce(with_check, '') not ilike '%admin%'
union all
select 'atlygių užraktas neįdėtas', p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in ('rvn_claim_welcome_reward', 'rvn_claim_starter_deck') and p.prosrc !~* 'where id = v_uid for update';
