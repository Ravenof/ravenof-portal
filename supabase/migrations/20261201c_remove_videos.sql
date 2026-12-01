-- ════════════════════════════════════════════════════════════════════════════
-- Video intarpų nebebus (Donato sprendimas 2026-12-01): iš DB išimamos visos nuorodos į
-- video failus, kad žaidimas jų nebebandytų rodyti, o failus būtų galima ištrinti iš Storage
-- (tools/storage-cleanup.mjs --delete-videos). Komikso intarpai, balsai ir plakatai NELIEČIAMI.
--   • cards.gameplay.summonCinematic            → enabled=false, be webm / mp4
--   • cards.gameplay.championSkillConfig.skills[].cinematic → enabled=false, be webm / mp4
--   • cosmetics.videos (avatarų idle video)     → []
-- Kliento keisti nereikia. Idempotentiška.
-- ════════════════════════════════════════════════════════════════════════════
do $$
declare v_sum int; v_skill int; v_cos int;
begin
  update public.cards
     set gameplay = jsonb_set(gameplay, '{summonCinematic}', ((gameplay->'summonCinematic') - 'webm' - 'mp4') || '{"enabled": false}'::jsonb)
   where jsonb_typeof(gameplay->'summonCinematic') = 'object'
     and ((gameplay->'summonCinematic') ?| array['webm', 'mp4'] or coalesce((gameplay->'summonCinematic'->>'enabled')::boolean, false));
  get diagnostics v_sum = row_count;

  update public.cards c
     set gameplay = jsonb_set(c.gameplay, '{championSkillConfig,skills}', (
           select jsonb_agg(case when jsonb_typeof(s->'cinematic') = 'object'
                                 then jsonb_set(s, '{cinematic}', ((s->'cinematic') - 'webm' - 'mp4') || '{"enabled": false}'::jsonb)
                                 else s end order by ord)
             from jsonb_array_elements(c.gameplay->'championSkillConfig'->'skills') with ordinality t(s, ord)))
   where jsonb_typeof(c.gameplay->'championSkillConfig'->'skills') = 'array'
     and exists (select 1 from jsonb_array_elements(c.gameplay->'championSkillConfig'->'skills') s
                  where jsonb_typeof(s->'cinematic') = 'object'
                    and ((s->'cinematic') ?| array['webm', 'mp4'] or coalesce((s->'cinematic'->>'enabled')::boolean, false)));
  get diagnostics v_skill = row_count;

  update public.cosmetics set videos = '[]'::jsonb
   where videos is not null and jsonb_typeof(videos) = 'array' and jsonb_array_length(videos) > 0;
  get diagnostics v_cos = row_count;

  raise notice 'VIDEO ISIMTI: iskvietimo video – % kortu, cempionu gebejimu video – % kortu, avataru video – % kosmetikos irasu.', v_sum, v_skill, v_cos;
end $$;
