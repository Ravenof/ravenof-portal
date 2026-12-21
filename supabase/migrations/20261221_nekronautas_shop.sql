-- ════════════════════════════════════════════════════════════════════════════
-- Nekronautas į parduotuvę (v881): av_nekronautas nebe nemokamas – epic, 500 rubinų,
-- kaip kiti epic avatarai. Numatytasis (fallback) avataras nuo šiol av_samdinys.
-- Kas jau buvo užsidėjęs Nekronautą – gauna jį į nuosavybę (nieko nepraranda).
-- Idempotentiška.
-- ════════════════════════════════════════════════════════════════════════════

-- 1) Kas Nekronautą naudoja dabar – lieka jų
insert into public.user_cosmetics(user_id, cosmetic_id)
select p.id, 'av_nekronautas' from public.profiles p
 where p.equipped_avatar = 'av_nekronautas'
on conflict do nothing;

-- 2) Avataras – mokamas epic. INSERT, nes prod'e cosmetics eilutės nebuvo (v817 ją tik atnaujino) –
--    be jos parduotuvėje nebuvo vaizdo, o įsigijus nebuvo galima užsidėti.
insert into public.cosmetics (id, kind, name, description, price_gold, css, emoji, sort_order,
                              is_active, image_url, rarity, status, owned_by_default, emotions, portrait_fit, videos)
values ('av_nekronautas', 'avatar', 'Morvydas, Nekronautas', 'Ramus kaulų valdovas.', 500, null, '💀', 9,
        true, '/avatars/v2/nekronautas/face-neutral.webp', 'epic', 'active', false,
        '{"angry": "/avatars/v2/nekronautas/face-angry.webp", "happy": "/avatars/v2/nekronautas/face-happy.webp", "sad": "/avatars/v2/nekronautas/face-sad.webp", "shock": "/avatars/v2/nekronautas/face-shock.webp", "wounded": "/avatars/v2/nekronautas/face-wounded.webp", "smug": "/avatars/v2/nekronautas/face-smug.webp"}'::jsonb,
        '{"x":50,"y":42,"zoom":155}'::jsonb, '[]'::jsonb)
on conflict (id) do update
  set owned_by_default = false, price_gold = 500, rarity = 'epic', is_active = true, status = 'active',
      image_url = excluded.image_url, emotions = excluded.emotions, portrait_fit = excluded.portrait_fit,
      sort_order = 9, updated_at = now();

-- 3) Parduotuvės prekė + kaina
do $$
declare v_id bigint;
begin
  select id into v_id from public.shop_items where slug = 'av_nekronautas';
  if v_id is null then
    insert into public.shop_items(slug, item_type, name, description, rarity, payload, sort_order)
      values ('av_nekronautas', 'player_avatar', 'Morvydas, Nekronautas', 'Ramus kaulų valdovas.', 'epic',
        jsonb_build_array(jsonb_build_object('type','item','item_type','player_avatar','item_id','av_nekronautas','quantity',1)), 209)
      returning id into v_id;
  else
    update public.shop_items set is_active = true, name = 'Morvydas, Nekronautas', rarity = 'epic', updated_at = now() where id = v_id;
  end if;
  insert into public.shop_item_prices(shop_item_id, currency_type, amount)
    values (v_id, 'rubies', 500)
    on conflict (shop_item_id, currency_type) do update set amount = excluded.amount, is_active = true;
end $$;

update public.cosmetics set description = 'Ramus kaulų valdovas.', updated_at = now() where id = 'av_nekronautas';
insert into public.content_translations (owner_type, owner_id, locale, field, value) values
  ('cosmetic','av_nekronautas','en','description','A calm lord of bones.')
on conflict (owner_type, owner_id, locale, field) do update set value = excluded.value;

-- 4) Numatytasis avataras → av_samdinys (visa kita rvn_get_cosmetics nekeista)
create or replace function public.rvn_get_cosmetics()
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  v_uid uuid := auth.uid();
  v_list jsonb; v_owned jsonb; v_cb text; v_bd text; v_av text;
  v_active_av text; v_active_cb text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select jsonb_agg(jsonb_build_object(
           'id', c.id, 'kind', c.kind, 'name', c.name, 'description', c.description,
           'priceGold', c.price_gold, 'css', c.css, 'emoji', c.emoji, 'imageUrl', c.image_url,
           'rarity', c.rarity, 'ownedByDefault', c.owned_by_default,
           'videos', coalesce(c.videos, '[]'::jsonb), 'portraitFit', c.portrait_fit,
           'emotions', c.emotions
         ) order by c.sort_order, c.name)
    into v_list
    from public.cosmetics c
   where (
           (c.is_active and coalesce(c.status,'active') = 'active'
            and (not coalesce(c.is_shop_exclusive,false)
                 or exists (select 1 from public.user_cosmetics u where u.user_id=v_uid and u.cosmetic_id=c.id)))
           or exists (select 1 from public.user_cosmetics u where u.user_id=v_uid and u.cosmetic_id=c.id)
           or c.owned_by_default
         );

  select coalesce(jsonb_agg(x.id), '[]'::jsonb) into v_owned from (
    select cosmetic_id as id from public.user_cosmetics where user_id = v_uid
    union
    select id from public.cosmetics where owned_by_default
  ) x;

  select equipped_card_back, equipped_board, equipped_avatar
    into v_cb, v_bd, v_av from public.profiles where id = v_uid;

  v_active_av := coalesce((
    select c.id from public.cosmetics c
     where c.id = v_av and c.kind = 'avatar'
       and (c.owned_by_default or exists (select 1 from public.user_cosmetics u where u.user_id=v_uid and u.cosmetic_id=c.id))
  ), 'av_samdinys');
  v_active_cb := coalesce((
    select c.id from public.cosmetics c
     where c.id = v_cb and c.kind = 'card_back'
       and (c.owned_by_default or exists (select 1 from public.user_cosmetics u where u.user_id=v_uid and u.cosmetic_id=c.id))
  ), 'cb_default');

  return jsonb_build_object(
    'items', coalesce(v_list, '[]'::jsonb),
    'owned', v_owned,
    'equippedCardBack', v_cb, 'equippedBoard', v_bd, 'equippedAvatar', v_av,
    'active', jsonb_build_object('avatar', v_active_av, 'cardBack', v_active_cb),
    'defaults', jsonb_build_object('avatar', 'av_samdinys', 'cardBack', 'cb_default')
  );
end $function$;
