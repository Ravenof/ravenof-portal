-- 943: kol žaidėjų mažai, po 40 s paieškos suporuojami bet kokie rangai (939 leido daugiausia 10 rangų skirtumą).
-- Klientas nesikeičia: pirmas 20 s ±1 rangas, iki 40 s ±3 rangai, po to – max_rank_gap_steps (150 = visi rangai, 30 = 10 rangų).
-- Kai žaidėjų bus daugiau: update economy_config set value = value || '{"max_rank_gap_steps": 30}' where key = 'pvp_integrity';
update public.economy_config set value = value || '{"max_rank_gap_steps": 150}'::jsonb where key = 'pvp_integrity';

do $$ declare f regprocedure; d text; begin
  foreach f in array array['public.rvn_queue_poll(int)'::regprocedure, 'public.rvn_queue_switch(text,int)'::regprocedure] loop
    d := pg_get_functiondef(f);
    if d ~ 'max_rank_gap_steps' then continue; end if;
    if position('least(greatest(p_range, 0), 30)' in d) = 0 then raise exception '% – kitoks tekstas, nei tikėtasi (atsiųsk Claude)', f; end if;
    d := replace(d, 'least(greatest(p_range, 0), 30)', '(case when p_range >= 30 then public.rvn__pvp_cfg(''max_rank_gap_steps'', 30) else greatest(p_range, 0) end)');
    -- iš tinkamų pirmiau artimiausio rango žaidėjas
    d := replace(d, 'and abs(rank_step - v_me.rank_step) <= v_range' || chr(10) || '    order by enqueued_at asc', 'and abs(rank_step - v_me.rank_step) <= v_range' || chr(10) || '    order by abs(rank_step - v_me.rank_step), enqueued_at asc');
    execute d;
  end loop;
end $$;

select 'OK: 20261226_match_range' as rezultatas, value->>'max_rank_gap_steps' as didziausias_skirtumas from public.economy_config where key = 'pvp_integrity';
