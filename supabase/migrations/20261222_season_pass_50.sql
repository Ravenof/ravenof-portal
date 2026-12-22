-- ════════════════════════════════════════════════════════════════════════════
--  SEZONO PASAS: 50 LYGIŲ, TIK KOSMETIKA UŽ PAYWALL, SEZONAS KAS 90 DIENŲ (v920)
--  Donato sprendimai 2026-12-22:
--   • pase – tik kosmetika ir kortų efektų rinkiniai; visa kita nemokamai visiems
--   • 50 lygių po 900 XP
--   • sezono kosmetika gaunama ir iš parduotuvės, ir iš paso; pirmam sezonui – esama
--   • naujas sezonas prasideda automatiškai kas 90 dienų
--  Einamas sezonas baigiasi 2027-01-01 00:00 UTC ir lieka su SENAIS 20 lygių / 1500 XP.
--  Bazės: rvn__grant_rewards_v2, rvn_get_season_path_v2 – 20260846;
--         rvn__claim_season_level, ensure/resolve/refresh – 20260843; rvn__current_season – 20260814.
--  Idempotentiška.
-- ════════════════════════════════════════════════════════════════════════════

-- ─── 1) Sezonui užšaldomi lygiai / XP / kosmetika ────────────────────────────
alter table public.season_pass_seasons add column if not exists title_en text;
alter table public.season_pass_seasons add column if not exists levels int;
alter table public.season_pass_seasons add column if not exists xp_per_level int;
-- Konkretaus sezono kosmetika, pvz. {"frame1":"af_...","avatar":"av_..."}. Tuščia → numatytoji iš config'o.
alter table public.season_pass_seasons add column if not exists cosmetics jsonb not null default '{}'::jsonb;
-- Ar sezonui pasibaigus pirkusiems pasą automatiškai išduoti neatsiimtus atlygius.
alter table public.season_pass_seasons add column if not exists settle_unclaimed boolean not null default true;

do $$
begin
  if exists (select 1 from public.economy_config where key = 'season_pass_50_applied') then return; end if;
  -- Visi iki šiol sukurti sezonai lieka su sena forma
  update public.season_pass_seasons s
     set levels = coalesce(s.levels, (c.value->>'levels')::int, 20),
         xp_per_level = coalesce(s.xp_per_level, (c.value->>'xp_per_level')::int, 1500)
    from public.economy_config c where c.key = 'season_path_v2';
  update public.season_pass_seasons set settle_unclaimed = false where ends_at is not null and ends_at < now();
  -- Einamas sezonas (taip pat ir sukurtas BE pabaigos datos – toks niekada nesibaigtų)
  update public.season_pass_seasons
     set ends_at = greatest(timestamptz '2027-01-01 00:00:00+00', now())
   where starts_at <= now() and (ends_at is null or ends_at >= now());
  insert into public.economy_config(key, value) values ('season_pass_50_applied', jsonb_build_object('at', now()));
end $$;

-- ─── 2) 50 lygių lentelė ─────────────────────────────────────────────────────
insert into public.economy_config(key, value) values ('season_path_v2', $j$
{
  "xp_per_level": 900,
  "levels": 50,
  "total_xp": 45000,
  "season_days": 90,
  "season_cosmetics": {
    "frame1": "af_salcio_karuna", "back1": "rare_card_back", "frame2": "af_arkanos_antspaudas",
    "back2": "cb_audros_smaigalys", "back3": "cb_arkanos_antspaudas", "avatar": "av_varnu_pranase"
  },
  "rewards": {
    "1": {"free":[{"type":"silver","amount":150}],"pass":[{"type":"avatar_frame","cosmeticId":"$frame1"}]},
    "2": {"free":[{"type":"essence","amount":40}],"pass":[]},
    "3": {"free":[{"type":"silver","amount":150}],"pass":[]},
    "4": {"free":[{"type":"silver","amount":100}],"pass":[]},
    "5": {"free":[{"type":"faction_booster_choice","quantity":1}],"pass":[{"type":"card_finish_kit","finish":"silver","quantity":1}]},
    "6": {"free":[{"type":"silver","amount":200}],"pass":[]},
    "7": {"free":[{"type":"essence","amount":50}],"pass":[]},
    "8": {"free":[{"type":"silver","amount":200}],"pass":[{"type":"card_finish_kit","finish":"silver","quantity":1}]},
    "9": {"free":[{"type":"silver","amount":150}],"pass":[]},
    "10": {"free":[{"type":"faction_booster_choice","quantity":1}],"pass":[{"type":"card_back","cosmeticId":"$back1"}]},
    "11": {"free":[{"type":"silver","amount":250}],"pass":[]},
    "12": {"free":[{"type":"essence","amount":60}],"pass":[]},
    "13": {"free":[{"type":"silver","amount":250}],"pass":[{"type":"card_finish_kit","finish":"silver","quantity":1}]},
    "14": {"free":[{"type":"silver","amount":200}],"pass":[]},
    "15": {"free":[{"type":"faction_booster_choice","quantity":1}],"pass":[{"type":"card_finish_kit","finish":"gold","quantity":1}]},
    "16": {"free":[{"type":"silver","amount":300}],"pass":[]},
    "17": {"free":[{"type":"essence","amount":70}],"pass":[]},
    "18": {"free":[{"type":"silver","amount":300}],"pass":[{"type":"card_finish_kit","finish":"silver","quantity":1}]},
    "19": {"free":[{"type":"silver","amount":250}],"pass":[]},
    "20": {"free":[{"type":"card_choice","rarity":"rare"}],"pass":[{"type":"avatar_frame","cosmeticId":"$frame2"}]},
    "21": {"free":[{"type":"silver","amount":350}],"pass":[]},
    "22": {"free":[{"type":"essence","amount":80}],"pass":[]},
    "23": {"free":[{"type":"silver","amount":350}],"pass":[{"type":"card_finish_kit","finish":"gold","quantity":1}]},
    "24": {"free":[{"type":"silver","amount":300}],"pass":[]},
    "25": {"free":[{"type":"faction_booster_choice","quantity":1},{"type":"card_finish_kit","finish":"silver","quantity":1}],"pass":[{"type":"card_finish_kit","finish":"reverse","quantity":1}]},
    "26": {"free":[{"type":"silver","amount":400}],"pass":[]},
    "27": {"free":[{"type":"essence","amount":90}],"pass":[]},
    "28": {"free":[{"type":"silver","amount":400}],"pass":[{"type":"card_finish_kit","finish":"silver","quantity":1}]},
    "29": {"free":[{"type":"silver","amount":350}],"pass":[]},
    "30": {"free":[{"type":"faction_booster_choice","quantity":2}],"pass":[{"type":"card_back","cosmeticId":"$back2"}]},
    "31": {"free":[{"type":"silver","amount":450}],"pass":[]},
    "32": {"free":[{"type":"essence","amount":100}],"pass":[]},
    "33": {"free":[{"type":"silver","amount":450}],"pass":[{"type":"card_finish_kit","finish":"gold","quantity":1}]},
    "34": {"free":[{"type":"silver","amount":400}],"pass":[]},
    "35": {"free":[{"type":"card_choice","rarity":"epic"}],"pass":[{"type":"card_finish_kit","finish":"holo","quantity":1}]},
    "36": {"free":[{"type":"silver","amount":500}],"pass":[]},
    "37": {"free":[{"type":"essence","amount":110}],"pass":[]},
    "38": {"free":[{"type":"silver","amount":500}],"pass":[{"type":"card_finish_kit","finish":"silver","quantity":1}]},
    "39": {"free":[{"type":"silver","amount":450}],"pass":[]},
    "40": {"free":[{"type":"faction_booster_choice","quantity":2}],"pass":[{"type":"card_back","cosmeticId":"$back3"}]},
    "41": {"free":[{"type":"silver","amount":550}],"pass":[]},
    "42": {"free":[{"type":"essence","amount":120}],"pass":[]},
    "43": {"free":[{"type":"silver","amount":550}],"pass":[{"type":"card_finish_kit","finish":"gold","quantity":1}]},
    "44": {"free":[{"type":"silver","amount":500}],"pass":[]},
    "45": {"free":[{"type":"faction_booster_choice","quantity":2}],"pass":[{"type":"card_finish_kit","finish":"prism","quantity":1}]},
    "46": {"free":[{"type":"silver","amount":600}],"pass":[]},
    "47": {"free":[{"type":"essence","amount":130}],"pass":[]},
    "48": {"free":[{"type":"silver","amount":600}],"pass":[{"type":"card_finish_kit","finish":"reverse","quantity":1}]},
    "49": {"free":[{"type":"silver","amount":550}],"pass":[]},
    "50": {"free":[{"type":"card_choice","rarity":"legendary"}],"pass":[{"type":"player_avatar","cosmeticId":"$avatar"}]}
  }
}
$j$::jsonb)
on conflict (key) do update set value = excluded.value, updated_at = now();

-- ─── 3) Sezonas kas 90 dienų ─────────────────────────────────────────────────
--  Naujas sezonas prasideda ten, kur baigėsi ankstesnis, ir trunka lygiai season_days.
--  Kuriamas pirmo žaidėjo veiksmo metu (sezono ekranas, pradžia, XP už kovą ar užduotį) –
--  admin'ui nieko spausti nereikia. Užraktas saugo nuo dviejų sezonų vienu metu.
create or replace function public.rvn__current_season()
returns uuid language plpgsql security definer set search_path = public set timezone = 'UTC' as $$
declare
  v_sid uuid; v_cfg jsonb; v_len interval; v_prev timestamptz; v_start timestamptz; v_end timestamptz;
  v_mid timestamptz; v_q int; v_lt text; v_en text; v_theme text;
begin
  select id into v_sid from public.season_pass_seasons
    where starts_at <= now() and (ends_at is null or ends_at > now()) order by starts_at desc limit 1;
  if v_sid is not null then return v_sid; end if;

  perform pg_advisory_xact_lock(hashtext('rvn_season_pass_rollover'));
  select id into v_sid from public.season_pass_seasons
    where starts_at <= now() and (ends_at is null or ends_at > now()) order by starts_at desc limit 1;
  if v_sid is not null then return v_sid; end if;

  select value into v_cfg from public.economy_config where key = 'season_path_v2';
  v_len := make_interval(days => greatest(1, coalesce((v_cfg->>'season_days')::int, 90)));
  select max(ends_at) into v_prev from public.season_pass_seasons where ends_at <= now();
  -- pabaiga 23:59:59 apvalinama į kitą vidurnaktį (UTC)
  v_start := date_trunc('day', coalesce(v_prev, now()) + interval '1 second', 'UTC');
  -- jei ilgai niekas nežaidė, praleisti pilni ciklai peršokami, ritmas lieka tas pats
  while v_start + v_len <= now() loop v_start := v_start + v_len; end loop;
  v_end := v_start + v_len;

  -- pavadinimas pagal sezono vidurį
  v_mid := (v_start + v_len / 2) at time zone 'UTC';
  v_q := (extract(month from v_mid)::int - 1) / 3 + 1;
  v_theme := (array['Žiemos','Pavasario','Vasaros','Rudens'])[v_q];
  v_lt := v_theme || ' sezonas ' || extract(year from v_mid)::int;
  v_en := (array['Winter','Spring','Summer','Autumn'])[v_q] || ' Season ' || extract(year from v_mid)::int;

  update public.season_pass_seasons set is_active = false where is_active;
  insert into public.season_pass_seasons(title, title_en, theme, starts_at, ends_at, grace_end_date, is_active,
                                         pass_price_silver, levels, xp_per_level)
    values (v_lt, v_en, v_theme, v_start, v_end, v_end + interval '7 days', true, 0,
            coalesce((v_cfg->>'levels')::int, 50), coalesce((v_cfg->>'xp_per_level')::int, 900))
    returning id into v_sid;
  return v_sid;
end $$;

-- ─── 4) Sezono atlygiai: kosmetikos vietos ───────────────────────────────────
create or replace function public.rvn__resolve_season_rewards(p_season uuid, p_rewards jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare el jsonb; v_out jsonb := '[]'::jsonb; v_s record; v_def jsonb; v_id text;
begin
  select * into v_s from public.season_pass_seasons where id = p_season;
  select value->'season_cosmetics' into v_def from public.economy_config where key = 'season_path_v2';
  for el in select * from jsonb_array_elements(p_rewards) loop
    if el->>'type' in ('card_back','player_avatar','avatar_frame') then
      v_id := el->>'cosmeticId';
      if v_id = '$season_card_back' then v_id := v_s.card_back_cosmetic_id;
      elsif v_id = '$season_player_avatar' then v_id := v_s.avatar_cosmetic_id;
      elsif left(v_id, 1) = '$' then
        v_id := coalesce(v_s.cosmetics->>substr(v_id, 2), v_def->>substr(v_id, 2));
      end if;
      if v_id is null or not exists (select 1 from public.cosmetics where id = v_id) then
        perform public.rvn__log_content_gap('season_cosmetic', p_season::text || ':' || (el->>'cosmeticId'),
          jsonb_build_object('reward', el, 'reason', 'sezonui nepriskirta esama kosmetika'));
        continue;
      end if;
      v_out := v_out || jsonb_build_array(jsonb_build_object('type', el->>'type', 'cosmeticId', v_id));
    else
      v_out := v_out || jsonb_build_array(el);
    end if;
  end loop;
  return v_out;
end $$;

create or replace function public.rvn__ensure_season_rewards(p_season uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_cfg jsonb; v_ver int := public.rvn__economy_version(); v_lvls int;
begin
  if p_season is null then return; end if;
  if exists (select 1 from public.season_reward_defs where season_id = p_season) then return; end if;
  select value into v_cfg from public.economy_config where key = 'season_path_v2';
  if v_cfg is null then return; end if;
  update public.season_pass_seasons
     set economy_version = coalesce(economy_version, v_ver),
         levels = coalesce(levels, (v_cfg->>'levels')::int, 50),
         xp_per_level = coalesce(xp_per_level, (v_cfg->>'xp_per_level')::int, 900)
   where id = p_season returning levels into v_lvls;
  insert into public.season_reward_defs(season_id, level, track, rewards, economy_version)
    select p_season, l, tr, public.rvn__resolve_season_rewards(p_season, coalesce(v_cfg->'rewards'->(l::text)->tr, '[]'::jsonb)), v_ver
      from generate_series(1, v_lvls) l cross join (values ('free'), ('pass')) x(tr)
    on conflict do nothing;
end $$;

-- Admin: pakeitus sezono kosmetiką ar lentelę, atnaujina dar niekieno neatsiimtus atlygius
create or replace function public.rvn_admin_refresh_season_rewards(p_season uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cfg jsonb; v_ver int := public.rvn__economy_version(); v_upd int := 0;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    return jsonb_build_object('error','forbidden');
  end if;
  select value into v_cfg from public.economy_config where key = 'season_path_v2';
  if (select levels from public.season_pass_seasons where id = p_season) is distinct from (v_cfg->>'levels')::int then
    return jsonb_build_object('error','season_shape_differs');  -- senas 20 lygių sezonas neliečiamas
  end if;
  update public.season_reward_defs d
     set rewards = public.rvn__resolve_season_rewards(p_season, coalesce(v_cfg->'rewards'->(d.level::text)->d.track, '[]'::jsonb)),
         economy_version = v_ver
   where d.season_id = p_season
     and not exists (select 1 from public.user_season_reward_claims c
                      where c.season_id = d.season_id and c.level = d.level and c.track = d.track);
  get diagnostics v_upd = row_count;
  return jsonb_build_object('ok', true, 'season', p_season, 'updated', v_upd);
end $$;

-- ─── 5) Atlygių išdavimas: rėmeliai, efektų rinkiniai, dublikatai ────────────
--  Jei paso kosmetiką žaidėjas jau turi, gauna efekto rinkinį pagal daikto kainą.
create or replace function public.rvn__season_duplicate_kit(p_cosmetic text)
returns text language sql stable security definer set search_path = public as $$
  select case when coalesce(price_gold, 0) >= 900 then 'holo'
              when coalesce(price_gold, 0) >= 360 then 'reverse'
              else 'gold' end
    from public.cosmetics where id = p_cosmetic
$$;

create or replace function public.rvn__grant_rewards_v2(
  p_user uuid, p_rewards jsonb, p_source_type text, p_source_id text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  el jsonb; v_amt int; v_type text; v_ver int := public.rvn__economy_version();
  v_granted jsonb := '[]'::jsonb; v_pending jsonb := '[]'::jsonb;
  v_seq int; v_i int; v_cid text; v_new int; v_fin text; v_kit_qty int; v_dup text; v_choice public.reward_choices%rowtype; v_pool jsonb;
begin
  if p_user is null or p_rewards is null then
    return jsonb_build_object('granted','[]'::jsonb,'pendingChoices','[]'::jsonb);
  end if;
  select coalesce(max(seq),0) into v_seq from public.reward_choices
    where user_id=p_user and source_type=p_source_type and source_id=p_source_id;

  for el in select * from jsonb_array_elements(p_rewards) loop
    v_type := el->>'type';
    if v_type in ('silver','essence','rubies') then
      v_amt := coalesce((el->>'amount')::int, 0);
      if v_amt > 0 then
        if    v_type = 'silver'  then update public.profiles set gold    = gold    + v_amt where id = p_user;
        elsif v_type = 'rubies'  then update public.profiles set rubies  = rubies  + v_amt where id = p_user;
        else                          update public.profiles set essence = essence + v_amt where id = p_user;
        end if;
        insert into public.reward_transactions(user_id, source_type, source_id, reward_type, currency_type, amount)
          values (p_user, p_source_type, p_source_id, 'currency', v_type, v_amt);
        insert into public.progression_reward_grants(user_id, source_type, source_id, reward_type, amount, economy_version)
          values (p_user, p_source_type, p_source_id, v_type, v_amt, v_ver);
        v_granted := v_granted || jsonb_build_array(jsonb_build_object('type', v_type, 'amount', v_amt));
      end if;

    elsif v_type = 'season_xp' then
      v_amt := coalesce((el->>'amount')::int, 0);
      if v_amt > 0 then
        perform public.rvn__add_pass_xp(p_user, v_amt);
        insert into public.reward_transactions(user_id, source_type, source_id, reward_type, amount)
          values (p_user, p_source_type, p_source_id, 'season_xp', v_amt);
        insert into public.progression_reward_grants(user_id, source_type, source_id, reward_type, amount, economy_version)
          values (p_user, p_source_type, p_source_id, 'season_xp', v_amt, v_ver);
        v_granted := v_granted || jsonb_build_array(jsonb_build_object('type','season_xp','amount',v_amt));
      end if;

    elsif v_type in ('card_back','player_avatar','avatar_frame','card_finish_kit') then
      v_fin := null; v_dup := null; v_kit_qty := 1;
      if v_type = 'card_finish_kit' then
        v_fin := el->>'finish'; v_kit_qty := greatest(1, coalesce((el->>'quantity')::int, 1));
      else
        v_cid := el->>'cosmeticId';
        if v_cid is not null and exists (select 1 from public.cosmetics where id = v_cid) then
          insert into public.user_cosmetics(user_id, cosmetic_id) values (p_user, v_cid) on conflict do nothing;
          get diagnostics v_new = row_count;
          if v_new = 0 and p_source_type = 'season' then
            -- Jau turi (pvz., pirko parduotuvėje) → vietoj dublikato efekto rinkinys
            v_dup := v_cid; v_fin := public.rvn__season_duplicate_kit(v_cid);
          else
            insert into public.reward_transactions(user_id, source_type, source_id, reward_type, item_type, item_id, quantity)
              values (p_user, p_source_type, p_source_id, 'item', v_type, v_cid, 1);
            insert into public.progression_reward_grants(user_id, source_type, source_id, reward_type, cosmetic_id, economy_version)
              values (p_user, p_source_type, p_source_id, v_type, v_cid, v_ver);
            v_granted := v_granted || jsonb_build_array(jsonb_build_object('type', v_type, 'cosmeticId', v_cid));
          end if;
        end if;
      end if;
      if v_fin in ('silver','gold','reverse','holo','prism') then
        insert into public.user_inventory(user_id, item_type, item_id, quantity)
          values (p_user, 'card_finish_kit', v_fin, v_kit_qty)
          on conflict (user_id, item_type, item_id)
          do update set quantity = public.user_inventory.quantity + excluded.quantity, updated_at = now();
        insert into public.reward_transactions(user_id, source_type, source_id, reward_type, item_type, item_id, quantity)
          values (p_user, p_source_type, p_source_id, 'item', 'card_finish_kit', v_fin, v_kit_qty);
        insert into public.progression_reward_grants(user_id, source_type, source_id, reward_type, amount, economy_version)
          values (p_user, p_source_type, p_source_id, 'card_finish_kit', v_kit_qty, v_ver);
        v_granted := v_granted || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
          'type','card_finish_kit','finish', v_fin,'quantity', v_kit_qty,'duplicateOf', v_dup)));
      end if;

    elsif v_type = 'faction_booster_choice' then
      for v_i in 1..greatest(1, coalesce((el->>'quantity')::int, 1)) loop
        v_seq := v_seq + 1;
        insert into public.reward_choices(user_id, source_type, source_id, seq, choice_type, choice_pool, economy_version)
          values (p_user, p_source_type, p_source_id, v_seq, 'faction_booster',
                  public.rvn__selectable_factions_for(p_user), v_ver)
          on conflict (user_id, source_type, source_id, seq) do nothing
          returning * into v_choice;
        if v_choice.id is not null then
          v_pending := v_pending || jsonb_build_array(public.rvn__choice_json(v_choice));
        end if;
      end loop;

    elsif v_type = 'card_choice' then
      v_seq := v_seq + 1;
      v_pool := public.rvn__build_card_choice_pool(p_user, coalesce(el->>'rarity','rare'));
      insert into public.reward_choices(user_id, source_type, source_id, seq, choice_type, rarity_code, choice_pool, economy_version)
        values (p_user, p_source_type, p_source_id, v_seq, 'card', coalesce(el->>'rarity','rare'), v_pool, v_ver)
        on conflict (user_id, source_type, source_id, seq) do nothing
        returning * into v_choice;
      if v_choice.id is not null then
        v_pending := v_pending || jsonb_build_array(public.rvn__choice_json(v_choice));
      end if;
    end if;
  end loop;

  return jsonb_build_object('granted', v_granted, 'pendingChoices', v_pending);
end $$;

create or replace function public.rvn__claim_season_level(p_uid uuid, p_sid uuid, p_level int, p_track text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_per int; v_xp int; v_haspass boolean; v_rewards jsonb; v_ins int; v_grant jsonb;
begin
  select xp_per_level into v_per from public.season_pass_seasons where id = p_sid;
  select coalesce(xp,0), coalesce(has_season_pass,false) into v_xp, v_haspass
    from public.user_season_pass where user_id=p_uid and season_id=p_sid;
  v_xp := coalesce(v_xp,0); v_haspass := coalesce(v_haspass,false);
  if v_xp < p_level * v_per then return jsonb_build_object('error','level_not_reached'); end if;
  if p_track = 'pass' and not v_haspass then return jsonb_build_object('error','no_pass'); end if;

  select rewards into v_rewards from public.season_reward_defs
    where season_id=p_sid and level=p_level and track=p_track;
  if v_rewards is null or jsonb_array_length(v_rewards) = 0 then return jsonb_build_object('error','no_reward_definition'); end if;

  insert into public.user_season_reward_claims(user_id, season_id, level, track)
    values (p_uid, p_sid, p_level, p_track) on conflict do nothing;
  get diagnostics v_ins = row_count;
  if v_ins = 0 then return jsonb_build_object('error','already_claimed'); end if;

  v_grant := public.rvn__grant_rewards_v2(p_uid, v_rewards, 'season',
                p_sid::text || ':' || p_level || ':' || p_track);
  return jsonb_build_object('ok', true, 'level', p_level, 'track', p_track,
                            'granted', v_grant->'granted', 'pending', v_grant->'pendingChoices');
end $$;

-- ─── 6) Pasibaigęs sezonas: pirkusiems pasą neatsiimti paso atlygiai ─────────
create or replace function public.rvn__settle_past_seasons(p_uid uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; v_one jsonb; v_out jsonb := '[]'::jsonb;
begin
  for r in
    select d.season_id, d.level
      from public.user_season_pass u
      join public.season_pass_seasons s on s.id = u.season_id and s.settle_unclaimed and s.ends_at <= now()
      join public.season_reward_defs d on d.season_id = s.id and d.track = 'pass'
       and d.level * s.xp_per_level <= u.xp and jsonb_array_length(d.rewards) > 0
     where u.user_id = p_uid and u.has_season_pass
       and not exists (select 1 from public.user_season_reward_claims c
                        where c.user_id = p_uid and c.season_id = d.season_id and c.level = d.level and c.track = 'pass')
     order by s.ends_at, d.level
  loop
    v_one := public.rvn__claim_season_level(p_uid, r.season_id, r.level, 'pass');
    if not (v_one ? 'error') then v_out := v_out || coalesce(v_one->'granted', '[]'::jsonb); end if;
  end loop;
  return v_out;
end $$;

create or replace function public.rvn_get_season_path_v2()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_sid uuid; v_xp int; v_haspass boolean;
  v_per int; v_lvls int; v_level int; v_s record; v_rows jsonb; v_settled jsonb;
begin
  if v_uid is null then return jsonb_build_object('error','no_auth'); end if;
  v_sid := public.rvn__current_season();
  perform public.rvn__ensure_season_rewards(v_sid);
  v_settled := public.rvn__settle_past_seasons(v_uid);
  select levels, xp_per_level into v_lvls, v_per from public.season_pass_seasons where id=v_sid;
  select coalesce(xp,0), coalesce(has_season_pass,false) into v_xp, v_haspass
    from public.user_season_pass where user_id=v_uid and season_id=v_sid;
  v_xp := coalesce(v_xp,0); v_haspass := coalesce(v_haspass,false);
  v_level := least(v_lvls, v_xp / v_per);
  select * into v_s from public.season_pass_seasons where id=v_sid;

  select coalesce(jsonb_agg(jsonb_build_object(
      'level', l.level,
      'xpRequired', l.level * v_per,
      'reached', v_xp >= l.level * v_per,
      'free', jsonb_build_object(
        'rewards', coalesce(df.rewards, '[]'::jsonb),
        'claimed', cf.level is not null,
        'claimable', v_xp >= l.level * v_per and cf.level is null and jsonb_array_length(coalesce(df.rewards,'[]'::jsonb)) > 0),
      'pass', jsonb_build_object(
        'rewards', coalesce(dp.rewards, '[]'::jsonb),
        'claimed', cp.level is not null,
        'claimable', v_haspass and v_xp >= l.level * v_per and cp.level is null and jsonb_array_length(coalesce(dp.rewards,'[]'::jsonb)) > 0,
        'locked', not v_haspass)
    ) order by l.level), '[]'::jsonb) into v_rows
  from (select distinct level from public.season_reward_defs where season_id = v_sid) l
  left join public.season_reward_defs df on df.season_id=v_sid and df.level=l.level and df.track='free'
  left join public.season_reward_defs dp on dp.season_id=v_sid and dp.level=l.level and dp.track='pass'
  left join public.user_season_reward_claims cf
    on cf.user_id=v_uid and cf.season_id=v_sid and cf.level=l.level and cf.track='free'
  left join public.user_season_reward_claims cp
    on cp.user_id=v_uid and cp.season_id=v_sid and cp.level=l.level and cp.track='pass';

  return jsonb_build_object(
    'season', jsonb_build_object('id', v_sid, 'title', v_s.title, 'titleEn', v_s.title_en, 'theme', v_s.theme,
                                 'startsAt', v_s.starts_at, 'endsAt', v_s.ends_at,
                                 'economyVersion', coalesce(v_s.economy_version, public.rvn__economy_version())),
    'xp', v_xp, 'level', v_level, 'levels', v_lvls, 'xpPerLevel', v_per,
    'totalXp', v_lvls * v_per,
    'xpIntoLevel', case when v_level >= v_lvls then v_per else v_xp - v_level * v_per end,
    'xpForNextLevel', v_per,
    'hasPass', v_haspass,
    'passPrice', jsonb_build_object('silver', v_s.pass_price_silver, 'rubies', v_s.pass_price_rubies),
    'rows', v_rows,
    'settled', v_settled,
    'pendingChoices', public.rvn__pending_choices(v_uid),
    'balances', public.rvn__balances(v_uid),
    'serverTime', now()
  );
end $$;

-- ─── 7) Teisės ───────────────────────────────────────────────────────────────
revoke execute on function public.rvn__season_duplicate_kit(text) from public, anon, authenticated;
revoke execute on function public.rvn__settle_past_seasons(uuid) from public, anon, authenticated;
revoke execute on function public.rvn__current_season() from public, anon, authenticated;
grant execute on function public.rvn_get_season_path_v2() to authenticated;
grant execute on function public.rvn_admin_refresh_season_rewards(uuid) to authenticated;
-- v1 kelias (UI jo nebenaudoja) dalijo rubinus ir pakuotes pagal seną lentelę
do $$
begin
  if to_regprocedure('public.rvn_claim_season_reward(integer,text)') is not null then
    execute 'revoke execute on function public.rvn_claim_season_reward(integer,text) from public, anon, authenticated';
  end if;
end $$;

-- ─── Patikra: kada baigiasi einamas sezonas ─────────────────────────────────
select title, starts_at, ends_at, levels, xp_per_level from public.season_pass_seasons order by starts_at desc limit 3;
