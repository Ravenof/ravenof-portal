-- Botai nešioja tik naujus avatarus (922). Seni paveikslėliai likę iš 20260925. Idempotentiška.
-- Veidrodis: src/lib/ranked/bots.ts (BOT_AVATAR_SLUG).
with v(slug, face) as (values
  ('shadowrook', 'nekronautas'),
  ('lootgoblin69', 'pelkiu-ziniuone'),
  ('silvertilt', 'ausros-riteris'),
  ('nomananocry', 'stygu-mage'),
  ('cursedealer', 'zariju-kalvis'),
  ('piratewifi', 'kapitone'),
  ('sneak-exe', 'seseliu-kisenvagis'),
  ('healmepls', 'varpu-gydytoja'),
  ('topdecktomas', 'samdinys'),
  ('graveyardenjoyer', 'kapu-giedotoja'),
  ('tauntpolice', 'vyriausiasis-teisejas'),
  ('laggywizard', 'tylos-mokinys'),
  ('pactenjoyer', 'sutarciu-ragana'),
  ('faceisplace', 'gaujos-vadas'),
  ('critkestas', 'marso-bugnininkas'),
  ('buffdaddylt', 'arenos-cempionas'),
  ('deckgoblin', 'zvalge'),
  ('whispermain', 'varnu-pranase'),
  ('afk-baron', 'taktike'),
  ('rankgremlin', 'gelezine-sesuo')
)
update public.ranked_bots b set avatar = '/avatars/v2/' || v.face || '/face-neutral.webp' from v where b.slug = v.slug;

-- Turnyruose jau užregistruoti botai
do $$ begin
  if to_regclass('public.dig_tourney_entrants') is not null then
    update public.dig_tourney_entrants e set avatar = b.avatar from public.ranked_bots b where e.bot_slug = b.slug;
  end if;
end $$;


-- ═══ Klasika (be ŽMK) gauna savo 20 botų ═════════════════════════════════════
-- Iki šiol tie patys 20 botų stovėjo abiejuose topuose. Paleisti PO 20261223_ranked_v2.sql.
alter table public.ranked_bots add column if not exists format text not null default 'zmk' check (format in ('zmk', 'classic'));

-- Pradinė vieta ir rezultatai – pagal tos pačios eilės ŽMK botą (su nedideliu skirtumu), kad topas iškart atrodytų gyvas.
with v(pos, slug, name, avatar, faction_slug, faction, strategy, aggression, control_p, trade_p, risk, difficulty, personality, deck) as (values
  (5, 'miglagg', 'MiglaGG', '/avatars/v2/varnu-pranase/face-neutral.webp', 'mistikos-melodija', 'Mistikos melodija', 'control', 'medium', 'high', 'medium', 'medium', 'hard', 'Kantri burtininkė, laukia tavo klaidos.', 'Migla ir ledas'),
  (18, 'vilkolakis88', 'Vilkolakis88', '/avatars/v2/gaujos-vadas/face-neutral.webp', 'vryhioko-gauja', 'Goblinų Gauja', 'aggro', 'very_high', 'low', 'low', 'very_high', 'easy', 'Puola nuo pirmo ėjimo.', 'Gauja į priekį'),
  (10, 'onemoreturn', 'OneMoreTurn', '/avatars/v2/tylos-mokinys/face-neutral.webp', 'sviesos-pulkas', 'Šviesos pulkas', 'defensive', 'low', 'high', 'high', 'low', 'hard', 'Ilgos kovos, viską ištveria.', 'Dar vienas ėjimas'),
  (13, 'skersvejis', 'Skersvėjis', '/avatars/v2/seseliu-kisenvagis/face-neutral.webp', 'plesiku-naktis', 'Plėšikų naktis', 'tempo', 'high', 'medium', 'medium', 'medium', 'normal', 'Greitas ir įžūlus.', 'Greitos rankos'),
  (19, 'kavospuodelis', 'KavosPuodelis', '/avatars/v2/taktike/face-neutral.webp', 'inkvizicijos-legionas', 'Inkvizicijos legionas', 'midrange', 'medium', 'medium', 'high', 'low', 'easy', 'Ramiai žaidžia prie kavos.', 'Rytinė kreivė'),
  (3, 'norngpls', 'NoRngPls', '/avatars/v2/zariju-kalvis/face-neutral.webp', 'demonu-orda', 'Demonų orda', 'control', 'medium', 'high', 'medium', 'low', 'hard', 'Skaičiuoja kiekvieną ėjimą.', 'Jokio atsitiktinumo'),
  (4, 'senaskrankys', 'SenasKrankys', '/avatars/v2/nekronautas/face-neutral.webp', 'mirties-marsas', 'Mirties maršas', 'control', 'low', 'high', 'high', 'low', 'hard', 'Lėtas, bet atkaklus.', 'Senos kapinės'),
  (7, 'juodvarnis', 'Juodvarnis_', '/avatars/v2/kapu-giedotoja/face-neutral.webp', 'mirties-marsas', 'Mirties maršas', 'midrange', 'medium', 'medium', 'medium', 'medium', 'hard', 'Mėgsta kapinyną.', 'Varnų laukas'),
  (2, 'quietstorm', 'QuietStorm', '/avatars/v2/ausros-riteris/face-neutral.webp', 'sviesos-pulkas', 'Šviesos pulkas', 'midrange', 'medium', 'medium', 'high', 'low', 'hard', 'Tvarkingi, aiškūs ėjimai.', 'Tyli audra'),
  (17, 'pienex', 'Pienė_x', '/avatars/v2/pelkiu-ziniuone/face-neutral.webp', 'vryhioko-gauja', 'Goblinų Gauja', 'tempo', 'high', 'medium', 'medium', 'high', 'easy', 'Mėgsta mažus padarus ir daug jų.', 'Pelkės tempas'),
  (20, 'grybautojas', 'Grybautojas', '/avatars/v2/samdinys/face-neutral.webp', null, 'Universalus', 'midrange', 'medium', 'medium', 'medium', 'medium', 'easy', 'Žaidžia tuo, ką rado.', 'Kas rasta'),
  (9, 'matasontop', 'MatasOnTop', '/avatars/v2/arenos-cempionas/face-neutral.webp', 'inkvizicijos-legionas', 'Inkvizicijos legionas', 'aggro', 'high', 'low', 'medium', 'high', 'hard', 'Nori laimėti greitai.', 'Tiesus smūgis'),
  (8, 'lastcardlina', 'LastCardLina', '/avatars/v2/zvalge/face-neutral.webp', 'plesiku-naktis', 'Plėšikų naktis', 'stealth', 'medium', 'medium', 'low', 'low', 'hard', 'Taupo kortas paskutiniam ėjimui.', 'Paskutinė korta'),
  (11, 'perkunelis', 'Perkūnėlis', '/avatars/v2/stygu-mage/face-neutral.webp', 'mistikos-melodija', 'Mistikos melodija', 'tempo', 'high', 'medium', 'medium', 'high', 'normal', 'Burtai tiesiai į žaidėją.', 'Žaibų rinkinys'),
  (6, 'tiksliranka', 'TiksliRanka', '/avatars/v2/marso-bugnininkas/face-neutral.webp', 'mirties-marsas', 'Mirties maršas', 'stealth', 'medium', 'medium', 'low', 'low', 'hard', 'Laukia progos pribaigti.', 'Vienas šūvis'),
  (14, 'bebras2000', 'Bebras2000', '/avatars/v2/vyriausiasis-teisejas/face-neutral.webp', 'sviesos-pulkas', 'Šviesos pulkas', 'defensive', 'low', 'high', 'high', 'low', 'normal', 'Stato sieną ir laukia.', 'Užtvanka'),
  (12, 'zeroluck', 'ZeroLuck', '/avatars/v2/sutarciu-ragana/face-neutral.webp', 'demonu-orda', 'Demonų orda', 'curse', 'medium', 'high', 'medium', 'medium', 'normal', 'Skundžiasi kortomis, bet laimi.', 'Juoda diena'),
  (16, 'rytaslt', 'Rytas_LT', '/avatars/v2/varpu-gydytoja/face-neutral.webp', 'inkvizicijos-legionas', 'Inkvizicijos legionas', 'defensive', 'low', 'medium', 'high', 'low', 'easy', 'Gydo ir stiprina savus.', 'Ryto malda'),
  (15, 'dustydeck', 'DustyDeck', '/avatars/v2/kapitone/face-neutral.webp', 'plesiku-naktis', 'Plėšikų naktis', 'midrange', 'medium', 'medium', 'medium', 'medium', 'normal', 'Sena kaladė, seni įpročiai.', 'Dulkėta kaladė'),
  (1, 'siaurys', 'Šiaurys', '/avatars/v2/gelezine-sesuo/face-neutral.webp', null, 'Universalus', 'control', 'medium', 'high', 'high', 'low', 'hard', 'Vienas stipriausių Klasikos žaidėjų.', 'Šiaurės vėjas')
), z as (
  select rank_step, wins, losses, total_kills, total_deaths, row_number() over (order by rank_step desc, slug) as pos
    from public.ranked_bots where active and format = 'zmk'
)
insert into public.ranked_bots (slug, name, avatar, format, season_id, rank_step, wins, losses, total_kills, total_deaths,
    faction_slug, faction, strategy_type, aggression, control_preference, trade_preference, risk_tolerance, difficulty, personality)
select v.slug, v.name, v.avatar, 'classic', (select id from public.ranked_seasons where is_active and format = 'classic' limit 1),
       greatest(0, least(149, coalesce(z.rank_step, 60 - v.pos * 2) + (v.pos % 5) - 3)),
       greatest(0, coalesce(z.wins, 0) + (v.pos * 7 % 9) - 4), greatest(0, coalesce(z.losses, 0) + (v.pos * 5 % 9) - 4),
       greatest(0, coalesce(z.total_kills, 0) + (v.pos * 11 % 17) - 8), greatest(0, coalesce(z.total_deaths, 0) + (v.pos * 3 % 17) - 8),
       v.faction_slug, v.faction, v.strategy, v.aggression, v.control_p, v.trade_p, v.risk, v.difficulty, v.personality
  from v left join z on z.pos = v.pos
on conflict (slug) do update set name = excluded.name, avatar = excluded.avatar, format = excluded.format;

insert into public.ranked_bot_decks (bot_owner_id, deck_name, faction_slug, strategy_type, preferred_play_pattern, difficulty_modifier, cards)
select b.id, b.name, b.faction_slug, b.strategy_type, b.strategy_type, b.difficulty, '[]'::jsonb
  from public.ranked_bots b where b.format = 'classic'
   and not exists (select 1 from public.ranked_bot_decks d where d.bot_owner_id = b.id);

-- Topas ir sezono pabaigos vietos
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
       and b.format = (select s.format from public.ranked_seasons s where s.id = p_season)
  )
  select row_number() over (order by rank_step desc, wins_vs_real desc, wins desc,
           (case when wins + losses > 0 then wins::numeric / (wins + losses) else 0 end) desc, updated_at asc, entity_id),
         is_bot, entity_id, rank_step, best_rank_step, wins, losses, wins_vs_real, win_streak, main_faction, kills, deaths, bot_name, bot_avatar
    from r
$$;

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

  -- kiekvienas formatas turi savo botus (922), todėl perkraunami su savo sezonu
  update public.ranked_bots set season_id = v_new.id, rank_step = public.rvn__ranked_reset_step(rank_step),
    wins = 0, losses = 0, wins_vs_real = 0, losses_vs_real = 0, total_kills = 0, total_deaths = 0,
    creatures_killed = 0, creatures_lost = 0 where active and format = v_old.format;
  return v_new;
end $$;

-- Senas topas (dar neatsinaujinusiems klientams)
create or replace function public.rvn_leaderboard(p_limit int default 100, p_offset int default 0, p_format text default 'zmk')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_season public.ranked_seasons; v_out jsonb;
begin
  v_season := public.rvn_active_season(p_format);
  with rows as (
    select
      false as is_bot, rp.user_id::text as entity_id,
      coalesce(pr.display_name, pr.username, 'Žaidėjas') as name,
      public.rvn__avatar_src(rp.user_id) as avatar,
      rp.rank_step, rp.wins, rp.losses, rp.wins_vs_real, rp.win_streak,
      rp.best_rank_step, rp.main_faction, rp.total_kills, rp.total_deaths, rp.updated_at,
      (rp.user_id = v_uid) as is_me
    from public.ranked_profiles rp
    join public.profiles pr on pr.id = rp.user_id
    where rp.season_id = v_season.id and (rp.wins + rp.losses) > 0
    union all
    select
      true as is_bot, b.slug as entity_id, b.name, b.avatar,
      b.rank_step, b.wins, b.losses, b.wins_vs_real, 0 as win_streak,
      greatest(b.rank_step, b.rank_step) as best_rank_step, b.faction as main_faction,
      b.total_kills, b.total_deaths, b.updated_at, false as is_me
    from public.ranked_bots b
    where b.active and b.format = v_season.format
  ), ranked as (
    select *,
      case when (wins+losses) > 0 then round(wins::numeric/(wins+losses), 4) else 0 end as win_rate,
      case when total_deaths > 0 then round(total_kills::numeric/total_deaths, 2)
           else total_kills::numeric end as kd_ratio,
      row_number() over (order by
        rank_step desc, wins_vs_real desc, wins desc,
        (case when (wins+losses)>0 then wins::numeric/(wins+losses) else 0 end) desc,
        (case when total_deaths>0 then total_kills::numeric/total_deaths else total_kills end) desc,
        win_streak desc, (wins+losses) desc, updated_at asc
      ) as position
    from rows
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'position', position, 'is_bot', is_bot, 'entity_id', entity_id,
    'name', name, 'avatar', avatar, 'rank_step', rank_step,
    'rank_number', public.rvn_rank_number(rank_step), 'medal_tier', public.rvn_medal_tier(rank_step),
    'wins', wins, 'losses', losses, 'win_rate', win_rate, 'kd_ratio', kd_ratio,
    'wins_vs_real', wins_vs_real, 'win_streak', win_streak, 'best_rank_step', best_rank_step,
    'main_faction', main_faction, 'is_me', is_me
  ) order by position), '[]'::jsonb) into v_out
  from ranked where position > p_offset and position <= p_offset + p_limit;
  return v_out;
end $$;

-- Varžovo parinkimas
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
  return jsonb_build_object(
    'slug', v_bot.slug, 'name', v_bot.name, 'avatar', v_bot.avatar,
    'faction', v_bot.faction, 'faction_slug', v_bot.faction_slug,
    'rank_step', v_bot.rank_step, 'difficulty', v_bot.difficulty
  );
end $$;

drop function if exists public.rvn_pick_friendly_bot();
create or replace function public.rvn_pick_friendly_bot(p_format text default 'zmk')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_bot public.ranked_bots;
begin
  select * into v_bot from public.ranked_bots where active and format = (case when p_format = 'classic' then 'classic' else 'zmk' end) order by random() limit 1;
  if v_bot.slug is null then return null; end if;
  return jsonb_build_object(
    'slug', v_bot.slug, 'name', v_bot.name, 'avatar', v_bot.avatar,
    'faction', v_bot.faction, 'faction_slug', v_bot.faction_slug,
    'rank_step', v_bot.rank_step, 'difficulty', v_bot.difficulty
  );
end $$;
grant execute on function public.rvn_pick_friendly_bot(text) to authenticated;

-- Turnyrai pildomi to formato botais
create or replace function public.rvn_tourney_fill_bots(p_id uuid)
returns int language plpgsql security definer set search_path = public as $$
declare v_t public.dig_tournaments; v_n int; v_need int; b record; v_added int := 0; v_f int;
begin
  select * into v_t from public.dig_tournaments where id = p_id for update;
  if not found or v_t.host_id <> auth.uid() or v_t.status <> 'lobby' then raise exception 'tourney_not_host'; end if;
  select count(*) into v_n from public.dig_tourney_entrants where tournament_id = p_id;
  v_need := v_t.size - v_n;
  if v_need <= 0 then return 0; end if;
  for b in
    select rb.* from public.ranked_bots rb
     where rb.active and rb.format = v_t.format
       and not exists (select 1 from public.dig_tourney_entrants e where e.tournament_id = p_id and e.bot_slug = rb.slug)
     order by random() limit v_need
  loop
    v_f := null;
    if b.faction_slug is not null then select id into v_f from public.factions where slug = b.faction_slug; end if;
    if v_f is null then select id into v_f from public.factions where slug <> 'universalus' and id <> 14 order by random() limit 1; end if;
    insert into public.dig_tourney_entrants (tournament_id, bot_slug, name, avatar, faction_id)
      values (p_id, b.slug, b.name, b.avatar, v_f);
    v_added := v_added + 1;
  end loop;
  update public.dig_tournaments set updated_at = now() where id = p_id;
  return v_added;
end $$;

-- Botų tarpusavio kovos
create or replace function public.rvn_simulate_bot_matches(p_rounds int default 1)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_round int; ids uuid[]; i int; a uuid; b uuid; ra record; rb record;
  a_win boolean; v_played int := 0; v_chance numeric;
  a_k int; a_d int; b_k int; b_d int; a_dmg int; b_dmg int;
begin
  for v_round in 1..greatest(1, p_rounds) loop
    select array_agg(id order by format, random()) into ids from public.ranked_bots where active;
    if ids is null then return v_played; end if;
    i := 1;
    while i + 1 <= array_length(ids, 1) loop
      a := ids[i]; b := ids[i+1];
      select * into ra from public.ranked_bots where id = a;
      select * into rb from public.ranked_bots where id = b;
      if ra.format <> rb.format then i := i + 1; continue; end if;   -- skirtingi formatai tarpusavyje nežaidžia
      v_chance := 0.5
        + (case ra.difficulty when 'hard' then 0.12 when 'easy' then -0.10 else 0 end)
        - (case rb.difficulty when 'hard' then 0.12 when 'easy' then -0.10 else 0 end)
        + greatest(-0.2, least(0.2, (ra.rank_step - rb.rank_step) * 0.01));
      a_win := random() < v_chance;
      if a_win then
        a_k := 3 + floor(random()*4)::int; a_d := floor(random()*3)::int;
        b_k := 1 + floor(random()*3)::int; b_d := 3 + floor(random()*4)::int;
      else
        b_k := 3 + floor(random()*4)::int; b_d := floor(random()*3)::int;
        a_k := 1 + floor(random()*3)::int; a_d := 3 + floor(random()*4)::int;
      end if;
      a_dmg := 20 + floor(random()*30)::int; b_dmg := 20 + floor(random()*30)::int;

      update public.ranked_bots set
        wins = wins + (case when a_win then 1 else 0 end),
        losses = losses + (case when a_win then 0 else 1 end),
        total_kills = total_kills + a_k, total_deaths = total_deaths + a_d,
        creatures_killed = creatures_killed + a_k, creatures_lost = creatures_lost + a_d,
        total_damage_dealt = total_damage_dealt + a_dmg, total_damage_taken = total_damage_taken + b_dmg,
        rank_step = case when a_win then least(rank_step+1,149)
                         when random() < 0.5 then greatest(rank_step-1,0) else rank_step end
      where id = a;

      update public.ranked_bots set
        wins = wins + (case when a_win then 0 else 1 end),
        losses = losses + (case when a_win then 1 else 0 end),
        total_kills = total_kills + b_k, total_deaths = total_deaths + b_d,
        creatures_killed = creatures_killed + b_k, creatures_lost = creatures_lost + b_d,
        total_damage_dealt = total_damage_dealt + b_dmg, total_damage_taken = total_damage_taken + a_dmg,
        rank_step = case when not a_win then least(rank_step+1,149)
                         when random() < 0.5 then greatest(rank_step-1,0) else rank_step end
      where id = b;

      v_played := v_played + 1;
      i := i + 2;
    end loop;
  end loop;
  return v_played;
end $$;

select format, count(*) as botu, max(rank_step) as auksciausias_zingsnis from public.ranked_bots where active group by format order by format;
