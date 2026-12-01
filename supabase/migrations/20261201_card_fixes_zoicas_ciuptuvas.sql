-- ════════════════════════════════════════════════════════════════════════════
-- Kortų pataisos (851): Rizikūnas Zoics'as ir Krakeno čiuptuvas.
-- REIKIA kliento 851 (naujas efektas `attackDamageMod` ir trigerio filtras
-- `triggerKillerName`) – senesnis klientas šių mapinimų nesupranta (kortos tiesiog
-- neturės efekto), todėl leisti kartu su 851 išleidimu. Idempotentiška.
--
--  • Rizikūnas Zoics'as – puldamas meta monetą:
--      žalia   → šios atakos žala ×2;
--      raudona → taikiniui pusė žalos (apvalinama į viršų), likusią dalį gauna pats.
--    Seni coinFlip mapinimai pakeičiami vienu nauju; kiti kortos mapinimai neliečiami.
--  • Krakeno čiuptuvas – +1/+1 gauna, kai priešo padarą sunaikina SAVAS „Krakenas"
--    (buvo: kai sunaikina pats čiuptuvas, trigeris onDestroy).
-- ════════════════════════════════════════════════════════════════════════════

do $$
declare
  r record; v_new jsonb; v_keep jsonb; v_n int := 0; v_conv int;
  v_zoicas constant jsonb := '{
    "trigger": "onAttack", "effect": "coinFlip", "target": "self",
    "coinGreen": [{"trigger": "onAttack", "effect": "attackDamageMod", "target": "self", "attackMult": 2}],
    "coinRed":   [{"trigger": "onAttack", "effect": "attackDamageMod", "target": "self", "attackMult": 0.5, "attackSplitSelf": true}],
    "note": "851: puldamas meta monetą – žalia ×2, raudona pusė žalos taikiniui ir pusė sau"
  }'::jsonb;
begin
  -- ── Rizikūnas Zoics'as ──
  for r in select id, name, gameplay from public.cards where name ilike 'Rizik_nas Zoic%' loop
    select coalesce(jsonb_agg(e), '[]'::jsonb) into v_keep
      from jsonb_array_elements(case when jsonb_typeof(r.gameplay->'effectMappings') = 'array' then r.gameplay->'effectMappings' else '[]'::jsonb end) e
     where e->>'effect' <> 'coinFlip';
    v_new := jsonb_set(coalesce(r.gameplay, '{}'::jsonb), '{effectMappings}', v_keep || jsonb_build_array(v_zoicas));
    update public.cards set gameplay = v_new where id = r.id;
    v_n := v_n + 1;
    raise notice 'ZOICAS: „%" – buvo: %', r.name, coalesce((r.gameplay->'effectMappings')::text, '(nieko)');
    raise notice 'ZOICAS: „%" – dabar: %', r.name, (v_new->'effectMappings')::text;
  end loop;
  if v_n = 0 then raise exception 'ZOICAS: korta „Rizikūnas Zoics''as" nerasta – nieko nepakeista.'; end if;

  -- ── Krakeno čiuptuvas ──
  v_n := 0;
  for r in select id, name, gameplay from public.cards where name ilike 'Krakeno _iuptuv%' loop
    v_n := v_n + 1;
    if jsonb_typeof(r.gameplay->'effectMappings') <> 'array' then
      raise notice 'CIUPTUVAS: „%" neturi mapinimų – praleista.', r.name; continue;
    end if;
    select count(*) into v_conv from jsonb_array_elements(r.gameplay->'effectMappings') e where e->>'trigger' = 'onDestroy';
    select jsonb_agg(
             case when e->>'trigger' = 'onDestroy' then
               (e - 'requiresSelection' - 'allowRandomTarget' - 'targetSelect')
               || jsonb_build_object('trigger', 'onAnyDeath', 'triggerSide', 'enemy', 'triggerKillerName', 'Krakenas')
               || case when e->>'effect' in ('buffAttack', 'buffHealth') then jsonb_build_object('target', 'selfUnit') else '{}'::jsonb end
             else e end)
      into v_new
      from jsonb_array_elements(r.gameplay->'effectMappings') e;
    if v_conv = 0 then
      raise notice 'CIUPTUVAS: „%" – onDestroy mapinimų nėra (gal jau pataisyta). Dabar: %', r.name, (r.gameplay->'effectMappings')::text;
    else
      update public.cards set gameplay = jsonb_set(r.gameplay, '{effectMappings}', v_new) where id = r.id;
      raise notice 'CIUPTUVAS: „%" – pakeista % mapinim. Buvo: %', r.name, v_conv, (r.gameplay->'effectMappings')::text;
      raise notice 'CIUPTUVAS: „%" – dabar: %', r.name, v_new::text;
    end if;
  end loop;
  if v_n = 0 then raise exception 'CIUPTUVAS: korta „Krakeno čiuptuvas" nerasta – nieko nepakeista.'; end if;
end $$;
