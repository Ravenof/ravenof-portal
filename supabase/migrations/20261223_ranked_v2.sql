-- ════════════════════════════════════════════════════════════════════════════
--  REITINGO KOVA V2 (921) – progresas, atlygiai, topas, sezono pabaiga
--  Progresas (150 žingsnių, 50 rangų × 3 medaliai) nesikeičia, pridėta:
--   • saugi riba kas 5 rangus (45, 40, … 5): pasiekus žemiau jos sezone nebekrentama
--   • pergalių serija: nuo 3-ios pergalės iš eilės +2 žingsniai (iki 10 rango)
--  Atlygiai: nauja lentelė (ranked_rewards.rewards, tas pats formatas kaip sezono pasas),
--   sezono pabaigos atlygiai pagal geriausią rangą ir vietą tope, neatsiimti išduodami patys.
--  Sezonas: baigiasi kartu su sezono pasu ir pats prasideda naujas (iki šiol niekada nepasibaigdavo).
--  XP: kaip rodo paskyros lygių ekranas (match_rewards.ranked) + sezono XP + pirma dienos pergalė.
--  Topas: vienas bendras, be frakcijų (rvn_leaderboard_v2: visi / draugai).
--  Reitingo pasiekimų sąrašas išimtas (sprendimas 2026-12-17): užbaigti neatsiimti išmokami čia.
--  Bazės: 20260930_classic_format.sql, 20260620_ranked_mode.sql, 20261222_season_pass_50.sql.
--  Idempotentiška.
-- ════════════════════════════════════════════════════════════════════════════
do $$ begin
  if not exists (select 1 from public.economy_config where key = 'season_pass_50_applied') then
    raise exception 'Pirma paleisk 20261222_season_pass_50.sql';
  end if;
end $$;

-- ─── 1) Schema ──────────────────────────────────────────────────────────────
alter table public.ranked_rewards add column if not exists rewards jsonb not null default '[]'::jsonb;
alter table public.ranked_season_history add column if not exists settled_at timestamptz;
alter table public.ranked_season_history add column if not exists games int not null default 0;

-- ─── 2) Atlygiai už rangus (raktai seni – jau atsiimti lieka atsiimti) ───────
update public.ranked_rewards r set rewards = v.rewards::jsonb
  from (values
    ('reach_45_bronze', '[{"type":"silver","amount":200},{"type":"faction_booster_choice","quantity":1}]'),
    ('reach_40_bronze', '[{"type":"silver","amount":300},{"type":"essence","amount":60}]'),
    ('reach_35_bronze', '[{"type":"silver","amount":400},{"type":"faction_booster_choice","quantity":1}]'),
    ('reach_30_bronze', '[{"type":"card_choice","rarity":"rare"},{"type":"silver","amount":500}]'),
    ('reach_25_bronze', '[{"type":"silver","amount":600},{"type":"faction_booster_choice","quantity":2}]'),
    ('reach_20_bronze', '[{"type":"card_finish_kit","finish":"silver","quantity":1},{"type":"silver","amount":800}]'),
    ('reach_15_bronze', '[{"type":"silver","amount":1000},{"type":"faction_booster_choice","quantity":2}]'),
    ('reach_10_bronze', '[{"type":"card_choice","rarity":"epic"},{"type":"silver","amount":1200}]'),
    ('reach_5_bronze',  '[{"type":"card_finish_kit","finish":"gold","quantity":1},{"type":"silver","amount":1500}]'),
    ('reach_1_bronze',  '[{"type":"silver","amount":2000},{"type":"faction_booster_choice","quantity":3}]'),
    ('reach_1_gold',    '[{"type":"card_choice","rarity":"legendary"},{"type":"card_finish_kit","finish":"holo","quantity":1},{"type":"silver","amount":3000}]')
  ) v(key, rewards) where r.reward_key = v.key;

insert into public.economy_config(key, value) values ('ranked_v2', $j$
{
  "rank_silver": 100,
  "streak_from": 3,
  "streak_max_step": 120,
  "season_end": {
    "min_games": 10,
    "leagues": [
      {"min_step": 30,  "rewards": [{"type":"silver","amount":400},{"type":"essence","amount":50}]},
      {"min_step": 60,  "rewards": [{"type":"card_finish_kit","finish":"silver","quantity":1},{"type":"silver","amount":800},{"type":"essence","amount":100}]},
      {"min_step": 90,  "rewards": [{"type":"card_finish_kit","finish":"gold","quantity":1},{"type":"silver","amount":1200},{"type":"essence","amount":150}]},
      {"min_step": 120, "rewards": [{"type":"card_finish_kit","finish":"reverse","quantity":1},{"type":"silver","amount":1800},{"type":"essence","amount":250}]},
      {"min_step": 147, "rewards": [{"type":"card_finish_kit","finish":"holo","quantity":1},{"type":"silver","amount":2500},{"type":"essence","amount":400}]}
    ],
    "top": [
      {"from": 1, "to": 1,  "rewards": [{"type":"card_finish_kit","finish":"prism","quantity":1}]},
      {"from": 2, "to": 3,  "rewards": [{"type":"card_finish_kit","finish":"holo","quantity":1}]},
      {"from": 4, "to": 10, "rewards": [{"type":"card_finish_kit","finish":"gold","quantity":1}]}
    ]
  }
}
$j$::jsonb)
on conflict (key) do nothing;

-- ─── 3) Bendras rikiavimas (topas, mano vieta, sezono pabaiga – tas pats) ────
create or replace function public.rvn__ranked_rows(p_season uuid)
returns table (pos bigint, is_bot boolean, entity_id text, rank_step int, best_rank_step int, wins int, losses int,
               wins_vs_real int, win_streak int, main_faction text, kills int, deaths int, bot_name text, bot_avatar text)
language sql stable security definer set search_path = public as $$
  with r as (
    select false as is_bot, rp.user_id::text as entity_id, rp.rank_step, rp.best_rank_step, rp.wins, rp.losses,
           rp.wins_vs_real, rp.win_streak, rp.main_faction, rp.total_kills as kills, rp.total_deaths as deaths,
           null::text as bot_name, null::text as bot_avatar, rp.updated_at
      from public.ranked_profiles rp where rp.season_id = p_season and rp.wins + rp.losses > 0
    union all
    select true, b.slug, b.rank_step, b.rank_step, b.wins, b.losses, b.wins_vs_real, 0, b.faction,
           b.total_kills, b.total_deaths, b.name, b.avatar, b.updated_at
      from public.ranked_bots b where b.active
  )
  select row_number() over (order by rank_step desc, wins_vs_real desc, wins desc,
           (case when wins + losses > 0 then wins::numeric / (wins + losses) else 0 end) desc, updated_at asc, entity_id),
         is_bot, entity_id, rank_step, best_rank_step, wins, losses, wins_vs_real, win_streak, main_faction, kills, deaths, bot_name, bot_avatar
    from r
$$;

-- Naujo sezono pradžia pagal galutinį žingsnį
create or replace function public.rvn__ranked_reset_step(p_step int)
returns int language sql immutable as $$
  select case when p_step <= 29 then 0 when p_step <= 59 then 15 when p_step <= 89 then 30 when p_step <= 119 then 45 else 60 end
$$;
-- Saugi riba: paskutinis pasiektas 5 rangų slenkstis (45, 40, … 5 rangas = 15, 30, … 135 žingsnis)
create or replace function public.rvn__ranked_floor(p_best int)
returns int language sql immutable as $$ select least(135, (greatest(0, p_best) / 15) * 15) $$;

-- ─── 4) Sezono keitimas ─────────────────────────────────────────────────────
create or replace function public.rvn__ranked_new_season(p_format text, p_name text default null)
returns public.ranked_seasons language plpgsql security definer set search_path = public as $$
declare v_pass public.season_pass_seasons; v_new public.ranked_seasons; v_end timestamptz; v_name text;
begin
  select * into v_pass from public.season_pass_seasons where id = public.rvn__current_season();
  -- Reitingas ir sezono pasas baigiasi kartu. Jei iki paso pabaigos liko mažiau nei savaitė – iki kito paso pabaigos.
  v_end := case when v_pass.ends_at > now() + interval '7 days' then v_pass.ends_at
                else coalesce(v_pass.ends_at, now()) + interval '90 days' end;
  v_name := coalesce(p_name, v_pass.title, 'Sezonas ' || to_char(now(), 'YYYY-MM'));
  insert into public.ranked_seasons(name, start_date, end_date, is_active, format)
    values (v_name, now(), v_end, true, p_format) returning * into v_new;
  return v_new;
end $$;

create or replace function public.rvn__ranked_rollover(p_old uuid, p_name text default null)
returns public.ranked_seasons language plpgsql security definer set search_path = public as $$
declare v_old public.ranked_seasons; v_new public.ranked_seasons;
begin
  select * into v_old from public.ranked_seasons where id = p_old;
  -- istorija su vieta tope; atlygius žaidėjas gauna kitą kartą atidaręs reitingą (settled_at)
  insert into public.ranked_season_history(user_id, season_id, final_rank_step, best_rank_step, leaderboard_position,
                                           wins, losses, win_rate, kd_ratio, rewards_earned, games)
  select r.entity_id::uuid, v_old.id, r.rank_step, r.best_rank_step, r.pos, r.wins, r.losses,
         round(r.wins::numeric / (r.wins + r.losses), 4),
         case when r.deaths > 0 then round(r.kills::numeric / r.deaths, 2) else r.kills end,
         coalesce((select array_agg(c.reward_key) from public.ranked_rewards_claimed c
                    where c.user_id = r.entity_id::uuid and c.season_id = v_old.id), '{}'),
         r.wins + r.losses
    from public.rvn__ranked_rows(v_old.id) r where not r.is_bot
  on conflict (user_id, season_id) do nothing;

  update public.ranked_seasons set is_active = false, reset_completed = true, updated_at = now() where id = v_old.id;
  delete from public.ranked_queue where season_id = v_old.id;
  v_new := public.rvn__ranked_new_season(v_old.format, p_name);

  insert into public.ranked_profiles(user_id, season_id, rank_step, best_rank_step, main_faction, locked_deck_id)
  select user_id, v_new.id, public.rvn__ranked_reset_step(rank_step), public.rvn__ranked_reset_step(rank_step), main_faction, locked_deck_id
    from public.ranked_profiles where season_id = v_old.id
  on conflict (user_id, season_id) do nothing;

  -- Botai bendri abiem formatams, todėl perkraunami tik su ŽMK sezonu – kitaip naujo sezono tope iškart būtų aukščiausiai
  if v_old.format = 'zmk' then
    update public.ranked_bots set season_id = v_new.id, rank_step = public.rvn__ranked_reset_step(rank_step),
      wins = 0, losses = 0, wins_vs_real = 0, losses_vs_real = 0, total_kills = 0, total_deaths = 0,
      creatures_killed = 0, creatures_lost = 0 where active;
  end if;
  return v_new;
end $$;

create or replace function public.rvn_active_season(p_format text default 'zmk')
returns public.ranked_seasons language plpgsql security definer set search_path = public as $$
declare v_s public.ranked_seasons; v_fmt text := case when p_format = 'classic' then 'classic' else 'zmk' end;
begin
  select * into v_s from public.ranked_seasons where is_active and format = v_fmt limit 1;
  if v_s.id is not null and v_s.end_date > now() then return v_s; end if;
  perform pg_advisory_xact_lock(hashtext('rvn_ranked_rollover'));
  select * into v_s from public.ranked_seasons where is_active and format = v_fmt limit 1;
  if v_s.id is null then return public.rvn__ranked_new_season(v_fmt); end if;
  if v_s.end_date <= now() then return public.rvn__ranked_rollover(v_s.id); end if;
  return v_s;
end $$;
grant execute on function public.rvn_active_season(text) to authenticated;

drop function if exists public.rvn_admin_end_season(text);
create or replace function public.rvn_admin_end_season(p_new_name text default null, p_format text default 'zmk')
returns public.ranked_seasons language plpgsql security definer set search_path = public as $$
declare v_s public.ranked_seasons;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  perform pg_advisory_xact_lock(hashtext('rvn_ranked_rollover'));
  select * into v_s from public.ranked_seasons where is_active and format = case when p_format = 'classic' then 'classic' else 'zmk' end limit 1;
  if v_s.id is null then raise exception 'no active season'; end if;
  return public.rvn__ranked_rollover(v_s.id, p_new_name);
end $$;
grant execute on function public.rvn_admin_end_season(text, text) to authenticated;

-- ─── 5) Atlygių atsiėmimas ──────────────────────────────────────────────────
create or replace function public.rvn__claim_ranked_key(p_uid uuid, p_season uuid, p_key text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_r public.ranked_rewards; v_p public.ranked_profiles; v_n int;
begin
  select * into v_r from public.ranked_rewards where reward_key = p_key and active;
  select * into v_p from public.ranked_profiles where user_id = p_uid and season_id = p_season;
  if v_r.reward_key is null then return jsonb_build_object('error', 'not_found'); end if;
  if v_p.user_id is null or v_p.best_rank_step < v_r.required_rank_step then return jsonb_build_object('error', 'not_reached'); end if;
  if v_p.wins + v_p.losses = 0 then return jsonb_build_object('error', 'play_first'); end if;
  insert into public.ranked_rewards_claimed(user_id, season_id, reward_key) values (p_uid, p_season, p_key) on conflict do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then return jsonb_build_object('error', 'already_claimed'); end if;
  return public.rvn__grant_rewards_v2(p_uid, v_r.rewards, 'ranked', p_season::text || ':' || p_key);
end $$;

-- Pasibaigę sezonai: neatsiimti rangų atlygiai + sezono pabaigos atlygiai (vieną kartą)
create or replace function public.rvn__settle_ranked(p_uid uuid, p_format text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare h record; k text; v_g jsonb; v_cfg jsonb; v_out jsonb := '[]'::jsonb; v_seasons jsonb := '[]'::jsonb; v_n int; v_rw jsonb;
begin
  select value->'season_end' into v_cfg from public.economy_config where key = 'ranked_v2';
  for h in select sh.*, s.name from public.ranked_season_history sh join public.ranked_seasons s on s.id = sh.season_id
            where sh.user_id = p_uid and sh.settled_at is null and s.format = p_format order by sh.created_at loop
    update public.ranked_season_history set settled_at = now() where user_id = p_uid and season_id = h.season_id and settled_at is null;
    get diagnostics v_n = row_count;
    continue when v_n = 0;
    for k in select reward_key from public.ranked_rewards where active and required_rank_step <= h.best_rank_step order by required_rank_step loop
      v_g := public.rvn__claim_ranked_key(p_uid, h.season_id, k);
      v_out := v_out || coalesce(v_g->'granted', '[]'::jsonb);
    end loop;
    if h.games >= coalesce((v_cfg->>'min_games')::int, 10) then
      select coalesce((select l->'rewards' from jsonb_array_elements(v_cfg->'leagues') l
                        where (l->>'min_step')::int <= h.best_rank_step order by (l->>'min_step')::int desc limit 1), '[]'::jsonb)
          || coalesce((select x->'rewards' from jsonb_array_elements(v_cfg->'top') x
                        where h.leaderboard_position between (x->>'from')::int and (x->>'to')::int limit 1), '[]'::jsonb)
        into v_rw;
      v_g := public.rvn__grant_rewards_v2(p_uid, v_rw, 'ranked_season', h.season_id::text);
      v_out := v_out || coalesce(v_g->'granted', '[]'::jsonb);
    end if;
    v_seasons := v_seasons || jsonb_build_array(jsonb_build_object('name', h.name, 'finalStep', h.final_rank_step, 'bestStep', h.best_rank_step, 'position', h.leaderboard_position));
  end loop;
  return jsonb_build_object('rewards', v_out, 'seasons', v_seasons);
end $$;

-- ─── 6) Visas reitingo ekranas vienu kvietimu ───────────────────────────────
create or replace function public.rvn_get_ranked_overview(p_format text default 'zmk')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_s public.ranked_seasons; v_p public.ranked_profiles; v_cfg jsonb; v_pos bigint; v_nodes jsonb; v_settled jsonb; v_g int;
begin
  if v_uid is null then return jsonb_build_object('error', 'no_auth'); end if;
  v_s := public.rvn_active_season(p_format);
  v_p := public.rvn_ensure_ranked_profile(p_format);
  v_settled := public.rvn__settle_ranked(v_uid, v_s.format);
  select value into v_cfg from public.economy_config where key = 'ranked_v2';
  v_g := v_p.wins + v_p.losses;
  if v_g > 0 then select pos into v_pos from public.rvn__ranked_rows(v_s.id) where entity_id = v_uid::text and not is_bot; end if;

  -- 49 rangas … 1 rangas (bronza) ir 1 rangas (auksas): 10 puslapių po 5
  select jsonb_agg(jsonb_build_object(
      'index', n.i, 'step', n.step, 'rank', public.rvn_rank_number(n.step), 'medal', public.rvn_medal_tier(n.step),
      'key', r.reward_key, 'rewards', coalesce(r.rewards, '[]'::jsonb),
      'silver', case when n.i <= 49 then coalesce((v_cfg->>'rank_silver')::int, 0) else 0 end,
      'safe', n.step % 15 = 0 and n.step <= 135,
      'reached', v_p.best_rank_step >= n.step,
      'claimed', c.reward_key is not null,
      'claimable', r.reward_key is not null and c.reward_key is null and v_p.best_rank_step >= n.step and v_g > 0
    ) order by n.i) into v_nodes
  from (select i, case when i <= 49 then i * 3 else 149 end as step from generate_series(1, 50) i) n
  left join public.ranked_rewards r on r.active and r.required_rank_step = n.step
  left join public.ranked_rewards_claimed c on c.user_id = v_uid and c.season_id = v_s.id and c.reward_key = r.reward_key;

  return jsonb_build_object(
    'season', jsonb_build_object('id', v_s.id, 'name', v_s.name, 'endsAt', v_s.end_date, 'format', v_s.format),
    'me', jsonb_build_object('rankStep', v_p.rank_step, 'bestRankStep', v_p.best_rank_step, 'lossCounter', v_p.loss_counter,
      'wins', v_p.wins, 'losses', v_p.losses, 'winStreak', v_p.win_streak, 'bestWinStreak', v_p.best_win_streak,
      'position', v_pos, 'floorStep', public.rvn__ranked_floor(v_p.best_rank_step), 'resetStep', public.rvn__ranked_reset_step(v_p.rank_step)),
    'rules', jsonb_build_object('streakFrom', (v_cfg->>'streak_from')::int, 'streakMaxStep', (v_cfg->>'streak_max_step')::int, 'lossesToDrop', 2),
    'nodes', v_nodes,
    'seasonEnd', v_cfg->'season_end',
    'settled', v_settled,
    'pendingChoices', public.rvn__pending_choices(v_uid),
    'serverTime', now());
end $$;
grant execute on function public.rvn_get_ranked_overview(text) to authenticated;

drop function if exists public.rvn_claim_ranked_reward(text, text);
create or replace function public.rvn_claim_ranked_reward(p_key text, p_format text default 'zmk')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_s public.ranked_seasons; v_g jsonb; v_all jsonb := '[]'::jsonb; k text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  v_s := public.rvn_active_season(p_format);
  perform public.rvn_ensure_ranked_profile(p_format);
  if p_key = '*' then
    for k in select r.reward_key from public.ranked_rewards r join public.ranked_profiles p on p.user_id = v_uid and p.season_id = v_s.id
              where r.active and r.required_rank_step <= p.best_rank_step order by r.required_rank_step loop
      v_g := public.rvn__claim_ranked_key(v_uid, v_s.id, k);
      v_all := v_all || coalesce(v_g->'granted', '[]'::jsonb);
    end loop;
  else
    v_g := public.rvn__claim_ranked_key(v_uid, v_s.id, p_key);
    if v_g ? 'error' then raise exception '%', v_g->>'error'; end if;
    v_all := coalesce(v_g->'granted', '[]'::jsonb);
  end if;
  return jsonb_build_object('grantedRewards', v_all, 'snapshot', public.rvn_get_ranked_overview(p_format));
end $$;
grant execute on function public.rvn_claim_ranked_reward(text, text) to authenticated;

-- ─── 7) Topas: vienas bendras (be frakcijų) ─────────────────────────────────
create or replace function public.rvn_leaderboard_v2(p_format text default 'zmk', p_scope text default 'all')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_s public.ranked_seasons; v_out jsonb;
begin
  if v_uid is null then return jsonb_build_object('error', 'no_auth'); end if;
  v_s := public.rvn_active_season(p_format);
  with base as (
    select * from public.rvn__ranked_rows(v_s.id) r
     where p_scope <> 'friends' or (not r.is_bot and (r.entity_id = v_uid::text or exists (
       select 1 from public.friendships f where f.status = 'accepted'
          and ((f.requester_id = v_uid and f.addressee_id::text = r.entity_id) or (f.addressee_id = v_uid and f.requester_id::text = r.entity_id)))))
  ), numbered as (select *, row_number() over (order by pos) as p, (entity_id = v_uid::text and not is_bot) as is_me from base),
  mine as (select p from numbered where is_me),
  picked as (select n.* from numbered n where n.p <= 100 or n.p between (select p - 4 from mine) and (select p + 4 from mine))
  select jsonb_build_object('total', (select count(*) from numbered), 'myPosition', (select p from mine),
    'rows', coalesce(jsonb_agg(jsonb_build_object(
      'position', k.p, 'id', k.entity_id, 'name', coalesce(k.bot_name, pr.display_name, pr.username, 'Žaidėjas'),
      'avatar', case when k.is_bot then k.bot_avatar else public.rvn__avatar_src(pr.id) end,
      'rankStep', k.rank_step, 'wins', k.wins, 'losses', k.losses, 'isMe', k.is_me) order by k.p), '[]'::jsonb))
    into v_out
  from picked k left join public.profiles pr on not k.is_bot and pr.id::text = k.entity_id;
  return v_out;
end $$;
grant execute on function public.rvn_leaderboard_v2(text, text) to authenticated;

-- ─── 8) Kovos rezultatas ────────────────────────────────────────────────────
create or replace function public.rvn_report_ranked_match(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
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
  perform public.rvn_ensure_ranked_profile(v_format);
  select * into v_p from public.ranked_profiles where user_id = v_uid and season_id = v_season.id for update;
  if v_cmid is not null and exists (select 1 from public.ranked_matches where player_id = v_uid and client_match_id = v_cmid) then
    raise exception 'duplicate match submission';
  end if;
  select value into v_cfg from public.economy_config where key = 'ranked_v2';
  select value->'ranked'->(case when v_won then 'win' else 'loss' end) into v_mr from public.economy_config where key = 'match_rewards';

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
    jsonb_build_object('type','currency','currency','silver','amount',v_gold)), 'match', v_match_id::text);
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
grant execute on function public.rvn_report_ranked_match(jsonb) to authenticated;

revoke execute on function public.rvn__ranked_new_season(text, text) from public, anon, authenticated;
revoke execute on function public.rvn__ranked_rollover(uuid, text) from public, anon, authenticated;
revoke execute on function public.rvn__claim_ranked_key(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.rvn__settle_ranked(uuid, text) from public, anon, authenticated;
revoke execute on function public.rvn__ranked_rows(uuid) from public, anon, authenticated;

-- ─── 9) Vienkartinis perėjimas ──────────────────────────────────────────────
do $$
declare a record; v_end timestamptz;
begin
  if exists (select 1 from public.economy_config where key = 'ranked_v2_applied') then return; end if;
  -- Dabartiniai rangai niekur nedingsta: einamas sezonas tęsiasi iki sezono paso pabaigos
  select ends_at into v_end from public.season_pass_seasons where id = public.rvn__current_season();
  update public.ranked_seasons set end_date = coalesce(v_end, now() + interval '90 days') where is_active;
  update public.ranked_season_history set settled_at = now() where settled_at is null;
  -- Reitingo pasiekimai: užbaigti, bet neatsiimti – išmokami, sąrašas išjungiamas
  for a in select ua.user_id, ua.season_id, ua.achievement_key, ra.reward_payload
             from public.ranked_user_achievements ua join public.ranked_achievements ra using (achievement_key)
            where ua.completed and not ua.claimed loop
    update public.ranked_user_achievements set claimed = true, claimed_at = now()
     where user_id = a.user_id and season_id = a.season_id and achievement_key = a.achievement_key;
    perform public.rvn__grant_payload(a.user_id, a.reward_payload, 'ranked_achievement');
  end loop;
  update public.ranked_achievements set active = false;
  insert into public.economy_config(key, value) values ('ranked_v2_applied', jsonb_build_object('at', now()));
end $$;

select name, format, start_date, end_date from public.ranked_seasons where is_active;
