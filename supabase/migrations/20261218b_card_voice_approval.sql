-- Kortų iškvietimo balsų PATVIRTINIMAS (883). Idempotentiška.
--   • localized_audio.approved – įrašas grojamas žaidime tik patvirtintas (kortoms).
--   • Avatarų įrašų tai neliečia (jie pažymimi patvirtintais).
--   • Kortų įrašai pradžioje NEPATVIRTINTI → kol admine nepatvirtinsi, iškvietimo balso nėra.
alter table public.localized_audio add column if not exists approved boolean not null default false;
alter table public.localized_audio add column if not exists approved_at timestamptz;

update public.localized_audio set approved = true where owner_type = 'avatar' and not approved;

-- Seni LT įrašai, likę tik cards.gameplay.voiceLines (jei kurių dar nėra lentelėje) – kad matytųsi tikrinimo ekrane
insert into public.localized_audio (owner_type, owner_id, locale, trigger, url, sort_order)
select 'card', c.id::text, 'lt', 'summon', v.url, (v.ord - 1)::int
from public.cards c
cross join lateral jsonb_array_elements_text(coalesce(c.gameplay->'voiceLines', '[]'::jsonb))
     with ordinality as v(url, ord)
where coalesce(c.gameplay->'voiceLines', '[]'::jsonb) <> '[]'::jsonb
on conflict (owner_type, owner_id, locale, trigger, url) do nothing;

create or replace function public.rvn_get_localized_audio(
  p_owner_type text, p_ids text[], p_locale text
) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(t.owner_id, t.triggers), '{}'::jsonb)
  from (
    select a.owner_id, jsonb_object_agg(a.trigger, a.clips) as triggers
    from (
      select owner_id, trigger,
             jsonb_agg(jsonb_build_object('url', url, 'weight', weight, 'transcript', transcript)
                       order by sort_order, created_at) as clips
      from public.localized_audio
      where enabled and (owner_type <> 'card' or approved)
        and owner_type = p_owner_type and locale = p_locale and owner_id = any(p_ids)
      group by owner_id, trigger
    ) a
    group by a.owner_id
  ) t;
$$;
grant execute on function public.rvn_get_localized_audio(text, text[], text) to anon, authenticated;
