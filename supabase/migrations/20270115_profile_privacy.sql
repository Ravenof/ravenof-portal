-- LEISTI TIK KAI VISI ŽAIDĖJAI TURI 946 AR NAUJESNĘ VERSIJĄ (senesnis klientas balansą skaito tiesiogiai ir rodytų 0).
-- Svetimo žaidėjo sidabro, rubinų, esencijos, nustatymų ir paskutinio prisijungimo nebemato niekas; savo – per rvn_get_my_profile().
-- Nauji profiles stulpeliai po šios migracijos klientui bus nematomi, kol nepridėsi: grant select (stulpelis) on public.profiles to anon, authenticated;
do $$ declare v_cols text; begin
  select string_agg(quote_ident(attname), ', ') into v_cols from pg_attribute
    where attrelid = 'public.profiles'::regclass and attnum > 0 and not attisdropped
      and attname not in ('gold', 'rubies', 'essence', 'event_tokens', 'digital_settings', 'last_seen_at', 'last_platform', 'last_app_version');
  revoke select on public.profiles from anon, authenticated;
  execute format('grant select (%s) on public.profiles to anon, authenticated', v_cols);
end $$;
select 'OK: 20270115_profile_privacy' as rezultatas, has_column_privilege('authenticated', 'public.profiles', 'gold', 'select') as matomas_sidabras, has_column_privilege('authenticated', 'public.profiles', 'username', 'select') as matomas_vardas;
