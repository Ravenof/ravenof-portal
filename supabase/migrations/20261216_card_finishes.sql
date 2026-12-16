-- ════════════════════════════════════════════════════════════════════════
-- KORTŲ EFEKTAI (silver / gold / reverse holo / holo / prism) — v865.
-- Donato sprendimai 2026-12-16:
--   • efektas iškrenta iš boosterių TIK Unikalus / Epiškas / Legendinis kortoms
--   • RETUMO ŠANSAI NEKEIČIAMI: v4 kviečia esamą rvn_open_pack_v3 ir tik PO to
--     kiekvienai Unikalus+ kortai meta atskirą efekto kauliuką
--   • efektas atrakinamas KORTAI (visoms jos kopijoms); žaidėjas renkasi iš turimų
--   • parduotuvėje – efektų rinkiniai TIK už rubinus; dedami tik ant Unikalus+ kortų
-- Idempotentiška. Nieko esamo nekeičia, išskyrus du parduotuvės kainų sargus
-- (pridėtas tipas card_finish_kit; bazė: 20261120c ir 20261120_avatar_frames).
-- ════════════════════════════════════════════════════════════════════════

-- ─── 1) Lentelė ──────────────────────────────────────────────────────────────
create table if not exists public.user_card_finishes (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  card_id    uuid not null references public.cards(id) on delete cascade,
  finish     text not null check (finish in ('silver','gold','reverse','holo','prism')),
  equipped   boolean not null default false,
  source     text not null default 'pack',      -- pack | kit | admin | event
  created_at timestamptz not null default now(),
  primary key (user_id, card_id, finish)
);
create unique index if not exists user_card_finishes_one_equipped
  on public.user_card_finishes (user_id, card_id) where equipped;
alter table public.user_card_finishes enable row level security;
drop policy if exists ucf_own on public.user_card_finishes;
create policy ucf_own on public.user_card_finishes for select using (user_id = auth.uid());

-- ─── 2) Konfigas (redaguojamas per /admin/economy) ───────────────────────────
insert into public.economy_config (key, value) values ('card_finishes', '{
  "enabled": true,
  "min_rarity_sort": 3,
  "chance_pct": 5,
  "weights":     {"silver": 50, "gold": 27, "reverse": 13, "holo": 8, "prism": 2},
  "dup_essence": {"silver": 50, "gold": 100, "reverse": 200, "holo": 300, "prism": 600}
}'::jsonb)
on conflict (key) do nothing;

create or replace function public.rvn__card_finish_cfg()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select value from public.economy_config where key = 'card_finishes'), '{}'::jsonb)
$$;

-- Atsitiktinis efektas pagal svorius (null, jei svorių nėra).
create or replace function public.rvn__roll_card_finish(p_cfg jsonb)
returns text language plpgsql volatile as $$
declare v_total numeric := 0; v_roll numeric; v_acc numeric := 0; k text; w numeric;
begin
  for k in select unnest(array['silver','gold','reverse','holo','prism']) loop
    v_total := v_total + greatest(0, coalesce((p_cfg->'weights'->>k)::numeric, 0));
  end loop;
  if v_total <= 0 then return null; end if;
  v_roll := random() * v_total;
  for k in select unnest(array['silver','gold','reverse','holo','prism']) loop
    w := greatest(0, coalesce((p_cfg->'weights'->>k)::numeric, 0));
    v_acc := v_acc + w;
    if w > 0 and v_roll < v_acc then return k; end if;
  end loop;
  return 'silver';
end $$;

-- ─── 3) Boosterio atplėšimas v4 = v3 (retumas kaip buvo) + efekto kauliukas ──
create or replace function public.rvn_open_pack_v4(p_pack_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_ids uuid[]; v_id uuid; v_cfg jsonb; v_min int; v_chance numeric;
  v_so int; v_fin text; v_dup boolean; v_ess int; v_rows int;
  v_out jsonb := '[]'::jsonb;
begin
  -- Visa esama logika (inventorius, retumo slotai, frakcijos, kolekcija) – nepakeista.
  v_ids := public.rvn_open_pack_v3(p_pack_id);
  v_cfg := public.rvn__card_finish_cfg();
  v_min := coalesce((v_cfg->>'min_rarity_sort')::int, 3);
  v_chance := case when coalesce((v_cfg->>'enabled')::boolean, true)
                   then coalesce((v_cfg->>'chance_pct')::numeric, 0) else 0 end;

  foreach v_id in array coalesce(v_ids, '{}'::uuid[]) loop
    v_fin := null; v_dup := false; v_ess := 0;
    if v_uid is not null and v_chance > 0 then
      select r.sort_order into v_so
        from public.cards c join public.rarities r on r.id = c.rarity_id where c.id = v_id;
      if coalesce(v_so, 0) >= v_min and random() * 100 < v_chance then
        v_fin := public.rvn__roll_card_finish(v_cfg);
        if v_fin is not null then
          insert into public.user_card_finishes (user_id, card_id, finish, equipped, source)
          values (v_uid, v_id, v_fin,
                  not exists (select 1 from public.user_card_finishes f
                               where f.user_id = v_uid and f.card_id = v_id and f.equipped),
                  'pack')
          on conflict (user_id, card_id, finish) do nothing;
          get diagnostics v_rows = row_count;
          if v_rows = 0 then
            -- Šį efektą šiai kortai jau turi → esencija
            v_dup := true;
            v_ess := greatest(0, coalesce((v_cfg->'dup_essence'->>v_fin)::int, 0));
            if v_ess > 0 then
              update public.profiles set essence = essence + v_ess where id = v_uid;
              insert into public.reward_transactions (user_id, source_type, source_id, reward_type, currency_type, amount)
              values (v_uid, 'card_finish_dup', v_id::text, 'currency', 'essence', v_ess);
            end if;
          end if;
        end if;
      end if;
    end if;
    v_out := v_out || jsonb_build_object('card_id', v_id, 'finish', v_fin, 'dup', v_dup, 'essence', v_ess);
  end loop;
  return v_out;
end $$;
grant execute on function public.rvn_open_pack_v4(uuid) to authenticated;

-- ─── 4) Kliento RPC ──────────────────────────────────────────────────────────
-- Mano efektai + turimi rinkiniai.
create or replace function public.rvn_get_card_finishes()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'owned', coalesce((select jsonb_agg(jsonb_build_object('card_id', f.card_id, 'finish', f.finish, 'equipped', f.equipped))
                         from public.user_card_finishes f where f.user_id = auth.uid()), '[]'::jsonb),
    'kits',  coalesce((select jsonb_object_agg(i.item_id, i.quantity)
                         from public.user_inventory i
                        where i.user_id = auth.uid() and i.item_type = 'card_finish_kit' and i.quantity > 0), '{}'::jsonb),
    'min_rarity_sort', coalesce((public.rvn__card_finish_cfg()->>'min_rarity_sort')::int, 3)
  )
$$;
grant execute on function public.rvn_get_card_finishes() to authenticated;

-- Kito žaidėjo UŽDĖTI efektai (kosmetika – PvP varžovas juos mato lauke).
create or replace function public.rvn_get_equipped_finishes(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_object_agg(f.card_id, f.finish)
                     from public.user_card_finishes f where f.user_id = p_user and f.equipped), '{}'::jsonb)
$$;
grant execute on function public.rvn_get_equipped_finishes(uuid) to authenticated;

-- Pasirinkti kortai vieną iš TURIMŲ efektų (p_finish null arba 'none' = paprasta).
create or replace function public.rvn_set_card_finish(p_card_id uuid, p_finish text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return jsonb_build_object('error','no_auth'); end if;
  if p_finish is null or p_finish = 'none' then
    update public.user_card_finishes set equipped = false where user_id = v_uid and card_id = p_card_id and equipped;
    return jsonb_build_object('ok', true, 'finish', null);
  end if;
  if not exists (select 1 from public.user_card_finishes where user_id = v_uid and card_id = p_card_id and finish = p_finish) then
    return jsonb_build_object('error','not_owned');
  end if;
  update public.user_card_finishes set equipped = false where user_id = v_uid and card_id = p_card_id and equipped and finish <> p_finish;
  update public.user_card_finishes set equipped = true  where user_id = v_uid and card_id = p_card_id and finish = p_finish;
  return jsonb_build_object('ok', true, 'finish', p_finish);
end $$;
grant execute on function public.rvn_set_card_finish(uuid, text) to authenticated;

-- Sunaudoti rinkinį: efektas atrakinamas kortai ir iškart uždedamas.
create or replace function public.rvn_apply_card_finish_kit(p_card_id uuid, p_finish text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_so int; v_min int; v_qty int;
begin
  if v_uid is null then return jsonb_build_object('error','no_auth'); end if;
  if p_finish is null or p_finish not in ('silver','gold','reverse','holo','prism') then
    return jsonb_build_object('error','bad_finish');
  end if;
  if not exists (select 1 from public.user_collections where user_id = v_uid and card_id = p_card_id and quantity > 0) then
    return jsonb_build_object('error','card_not_owned');
  end if;
  v_min := coalesce((public.rvn__card_finish_cfg()->>'min_rarity_sort')::int, 3);
  select r.sort_order into v_so from public.cards c join public.rarities r on r.id = c.rarity_id where c.id = p_card_id;
  if coalesce(v_so, 0) < v_min then return jsonb_build_object('error','rarity_too_low'); end if;
  if exists (select 1 from public.user_card_finishes where user_id = v_uid and card_id = p_card_id and finish = p_finish) then
    return jsonb_build_object('error','already_owned');
  end if;
  select quantity into v_qty from public.user_inventory
   where user_id = v_uid and item_type = 'card_finish_kit' and item_id = p_finish for update;
  if coalesce(v_qty, 0) < 1 then return jsonb_build_object('error','no_kit'); end if;

  update public.user_inventory set quantity = quantity - 1, updated_at = now()
   where user_id = v_uid and item_type = 'card_finish_kit' and item_id = p_finish;
  update public.user_card_finishes set equipped = false where user_id = v_uid and card_id = p_card_id and equipped;
  insert into public.user_card_finishes (user_id, card_id, finish, equipped, source)
  values (v_uid, p_card_id, p_finish, true, 'kit');
  return jsonb_build_object('ok', true, 'finish', p_finish, 'kits_left', v_qty - 1);
end $$;
grant execute on function public.rvn_apply_card_finish_kit(uuid, text) to authenticated;

-- Adminui (testavimui): duoti žaidėjui kortos efektą be rinkinio.
create or replace function public.rvn_admin_grant_card_finish(p_user uuid, p_card_id uuid, p_finish text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    return jsonb_build_object('error','forbidden');
  end if;
  insert into public.user_card_finishes (user_id, card_id, finish, equipped, source)
  values (p_user, p_card_id, p_finish,
          not exists (select 1 from public.user_card_finishes f where f.user_id = p_user and f.card_id = p_card_id and f.equipped),
          'admin')
  on conflict (user_id, card_id, finish) do nothing;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.rvn_admin_grant_card_finish(uuid, uuid, text) to authenticated;

-- ─── 5) Parduotuvė: rinkiniai = kosmetika (tik rubinai) ──────────────────────
-- Sargai (bazė: 20261120c_cosmetics_rubies_only.sql ir 20261120_avatar_frames.sql) + card_finish_kit.
create or replace function public.rvn__shop_price_guard()
returns trigger language plpgsql as $$
declare v_type text; v_cos boolean;
begin
  if new.is_active and new.currency_type in ('rubies', 'silver') then
    select item_type into v_type from public.shop_items where id = new.shop_item_id;
    v_cos := coalesce(v_type, '') in ('card_back', 'player_avatar', 'avatar_frame', 'card_finish_kit');
    if (new.currency_type = 'rubies' and not v_cos) or (new.currency_type = 'silver' and v_cos) then
      new.is_active := false;
    end if;
  end if;
  return new;
end $$;

create or replace function public.rvn__shop_item_type_guard()
returns trigger language plpgsql as $$
begin
  if new.item_type is distinct from old.item_type and new.item_type not in ('card_back', 'player_avatar', 'avatar_frame', 'card_finish_kit') then
    update public.shop_item_prices set is_active = false
     where shop_item_id = new.id and currency_type = 'rubies' and is_active;
  end if;
  return new;
end $$;

insert into public.shop_items (slug, item_type, name, description, rarity, payload, sort_order) values
  ('finish_kit_silver',  'card_finish_kit', 'Sidabrinis efekto rinkinys',   'Uždeda sidabrinį efektą vienai tavo Unikaliai ar retesnei kortai.',      null, '[{"type":"item","item_type":"card_finish_kit","item_id":"silver","quantity":1}]',  610),
  ('finish_kit_gold',    'card_finish_kit', 'Auksinis efekto rinkinys',     'Uždeda auksinį efektą vienai tavo Unikaliai ar retesnei kortai.',        null, '[{"type":"item","item_type":"card_finish_kit","item_id":"gold","quantity":1}]',    620),
  ('finish_kit_reverse', 'card_finish_kit', 'Reverse holo efekto rinkinys', 'Uždeda reverse holo efektą vienai tavo Unikaliai ar retesnei kortai.',   null, '[{"type":"item","item_type":"card_finish_kit","item_id":"reverse","quantity":1}]', 630),
  ('finish_kit_holo',    'card_finish_kit', 'Holo efekto rinkinys',         'Uždeda holo efektą vienai tavo Unikaliai ar retesnei kortai.',           null, '[{"type":"item","item_type":"card_finish_kit","item_id":"holo","quantity":1}]',    640),
  ('finish_kit_prism',   'card_finish_kit', 'Prizminis efekto rinkinys',    'Uždeda prizminį efektą vienai tavo Unikaliai ar retesnei kortai.',       null, '[{"type":"item","item_type":"card_finish_kit","item_id":"prism","quantity":1}]',   650)
on conflict (slug) do nothing;

insert into public.shop_item_prices (shop_item_id, currency_type, amount)
select s.id, 'rubies', v.amount
  from (values ('finish_kit_silver', 80), ('finish_kit_gold', 160), ('finish_kit_reverse', 280),
               ('finish_kit_holo', 400), ('finish_kit_prism', 600)) as v(slug, amount)
  join public.shop_items s on s.slug = v.slug
on conflict (shop_item_id, currency_type) do nothing;

-- EN vertimai (parduotuvės turinys verčiamas per content_translations)
insert into public.content_translations (owner_type, owner_id, locale, field, value) values
  ('shop_item','finish_kit_silver','en','name','Silver Finish Kit'),        ('shop_item','finish_kit_silver','en','description','Applies the silver finish to one of your Unique or rarer cards.'),
  ('shop_item','finish_kit_gold','en','name','Gold Finish Kit'),            ('shop_item','finish_kit_gold','en','description','Applies the gold finish to one of your Unique or rarer cards.'),
  ('shop_item','finish_kit_reverse','en','name','Reverse Holo Finish Kit'), ('shop_item','finish_kit_reverse','en','description','Applies the reverse holo finish to one of your Unique or rarer cards.'),
  ('shop_item','finish_kit_holo','en','name','Holo Finish Kit'),            ('shop_item','finish_kit_holo','en','description','Applies the holo finish to one of your Unique or rarer cards.'),
  ('shop_item','finish_kit_prism','en','name','Prism Finish Kit'),          ('shop_item','finish_kit_prism','en','description','Applies the prism finish to one of your Unique or rarer cards.')
on conflict (owner_type, owner_id, locale, field) do update set value = excluded.value, updated_at = now();

-- ─── Patikra ────────────────────────────────────────────────────────────────
select s.slug, p.currency_type, p.amount, p.is_active
  from public.shop_items s join public.shop_item_prices p on p.shop_item_id = s.id
 where s.item_type = 'card_finish_kit' order by s.sort_order;
