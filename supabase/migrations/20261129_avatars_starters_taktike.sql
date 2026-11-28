-- ════════════════════════════════════════════════════════════════════════════
-- 3 NAUJI AVATARAI (850): du baziniai ir 10 paskyros lygio atlygis.
--   • av_samdinys, av_zvalge – baziniai, priklauso visiems (owned_by_default);
--     naujokas pradžioje (onboarding) pasirenka, kurį užsidėti.
--   • av_taktike – neparduodama, duodama už 10 paskyros lygį (lygių kelias v4);
--     kas 10 lygio atlygį jau atsiėmė – gauna iškart.
-- Nekronautas ir Korvas NELIEČIAMI (lieka nemokami).
-- Failai: public/avatars/v2/<vardas>/face-*.webp ir vo/<lt|en>/*.mp3. Idempotentiška.
-- ════════════════════════════════════════════════════════════════════════════

insert into public.cosmetics (id, kind, name, description, price_gold, css, emoji, sort_order,
                              is_active, image_url, rarity, status, owned_by_default, emotions, portrait_fit, videos) values
  ('av_samdinys', 'avatar', 'Samdinys', 'Jaunas samdinys, atvykęs į Varnagradą užsidirbti vardo. Bazinis avataras.', 0, null, '⚔️', 3,
   true, '/avatars/v2/samdinys/face-neutral.webp', 'common', 'active', true, '{"angry": "/avatars/v2/samdinys/face-angry.webp", "happy": "/avatars/v2/samdinys/face-happy.webp", "sad": "/avatars/v2/samdinys/face-sad.webp", "shock": "/avatars/v2/samdinys/face-shock.webp", "wounded": "/avatars/v2/samdinys/face-wounded.webp", "smug": "/avatars/v2/samdinys/face-smug.webp"}'::jsonb, '{"x":50,"y":36,"zoom":160}'::jsonb, '[]'::jsonb),
  ('av_zvalge', 'avatar', 'Žvalgė', 'Pasienio žvalgė, pažįstanti kiekvieną kelią į Varnagradą. Bazinis avataras.', 0, null, '🏹', 4,
   true, '/avatars/v2/zvalge/face-neutral.webp', 'common', 'active', true, '{"angry": "/avatars/v2/zvalge/face-angry.webp", "happy": "/avatars/v2/zvalge/face-happy.webp", "sad": "/avatars/v2/zvalge/face-sad.webp", "shock": "/avatars/v2/zvalge/face-shock.webp", "wounded": "/avatars/v2/zvalge/face-wounded.webp", "smug": "/avatars/v2/zvalge/face-smug.webp"}'::jsonb, '{"x":51,"y":35,"zoom":160}'::jsonb, '[]'::jsonb),
  ('av_taktike', 'avatar', 'Taktikė', 'Karo stalo strategė, laiminti mūšius dar prieš jiems prasidedant. 10 paskyros lygio atlygis.', 0, null, '♟️', 5,
   true, '/avatars/v2/taktike/face-neutral.webp', 'epic', 'active', false, '{"angry": "/avatars/v2/taktike/face-angry.webp", "happy": "/avatars/v2/taktike/face-happy.webp", "sad": "/avatars/v2/taktike/face-sad.webp", "shock": "/avatars/v2/taktike/face-shock.webp", "wounded": "/avatars/v2/taktike/face-wounded.webp", "smug": "/avatars/v2/taktike/face-smug.webp"}'::jsonb, '{"x":50,"y":30,"zoom":155}'::jsonb, '[]'::jsonb)
on conflict (id) do update
  set name = excluded.name, description = excluded.description, price_gold = excluded.price_gold,
      image_url = excluded.image_url, rarity = excluded.rarity, status = 'active', is_active = true,
      owned_by_default = excluded.owned_by_default, emotions = excluded.emotions,
      portrait_fit = excluded.portrait_fit, sort_order = excluded.sort_order, updated_at = now();

insert into public.content_translations (owner_type, owner_id, locale, field, value) values
  ('cosmetic','av_samdinys','en','name','The Sellsword'),
  ('cosmetic','av_samdinys','en','description','A young sellsword who came to Varnagrad to make his name. A starter avatar.'),
  ('cosmetic','av_zvalge','en','name','The Scout'),
  ('cosmetic','av_zvalge','en','description','A borderland scout who knows every road into Varnagrad. A starter avatar.'),
  ('cosmetic','av_taktike','en','name','The Tactician'),
  ('cosmetic','av_taktike','en','description','A war-table strategist who wins battles before they begin. Account level 10 reward.')
on conflict (owner_type, owner_id, locale, field) do update set value = excluded.value;

-- 10 lygio atlygis: prie esamų pridedamas Taktikės avataras
update public.economy_config
   set value = jsonb_set(value, '{levels,10}',
         coalesce(value->'levels'->'10', '[]'::jsonb) || '[{"type": "player_avatar", "cosmeticId": "av_taktike"}]'::jsonb)
 where key = 'account_level_rewards_v4'
   and not coalesce(value->'levels'->'10', '[]'::jsonb) @> '[{"cosmeticId": "av_taktike"}]'::jsonb;

-- Jau atsiėmusiems 10 lygio atlygį
insert into public.user_cosmetics (user_id, cosmetic_id)
select c.user_id, 'av_taktike'
  from public.user_level_reward_claims c
 where c.level = 10 and c.reward_group = 'level_v3'
on conflict do nothing;

-- Patikra
do $$
declare v_cfg text; v_n int; v_av int;
begin
  select (value->'levels'->'10')::text into v_cfg from public.economy_config where key = 'account_level_rewards_v4';
  select count(*) into v_av from public.cosmetics where id in ('av_samdinys','av_zvalge','av_taktike') and kind = 'avatar' and is_active;
  select count(*) into v_n from public.user_cosmetics where cosmetic_id = 'av_taktike';
  if v_av <> 3 or v_cfg is null or v_cfg not like '%av_taktike%' then
    raise exception 'NAUJI AVATARAI: nepavyko (avataru %, 10 lygis %).', v_av, v_cfg;
  end if;
  raise notice 'NAUJI AVATARAI: paruosta, avataru 3, 10 lygis = %, Taktikes savininku %', v_cfg, v_n;
end $$;
