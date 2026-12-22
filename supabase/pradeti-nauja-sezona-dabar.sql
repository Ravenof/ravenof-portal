-- Einamas 20 lygių sezonas baigiamas dabar, iškart prasideda naujas 50 lygių (90 dienų).
-- Reikia, kad jau būtų paleista 20261222_season_pass_50.sql. Paleidus antrą kartą nieko nekeičia.
do $$
begin
  if not exists (select 1 from public.economy_config where key = 'season_pass_50_applied') then
    raise exception 'Pirma paleisk 20261222_season_pass_50.sql';
  end if;
  update public.season_pass_seasons set ends_at = now()
   where starts_at <= now() and (ends_at is null or ends_at > now()) and coalesce(levels, 20) < 50;
  perform public.rvn__current_season();
  -- Reitingo rangai nenumetami: reitingo sezonas tęsiasi iki naujo sezono pabaigos (jei 20261223_ranked_v2.sql jau paleista)
  if exists (select 1 from public.economy_config where key = 'ranked_v2_applied') then
    execute 'update public.ranked_seasons set end_date = (select ends_at from public.season_pass_seasons where id = public.rvn__current_season()) where is_active';
  end if;
end $$;
select title, starts_at, ends_at, levels, xp_per_level from public.season_pass_seasons order by starts_at desc limit 3;
