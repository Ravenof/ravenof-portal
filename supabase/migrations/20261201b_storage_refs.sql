-- ════════════════════════════════════════════════════════════════════════════
-- Storage valymo pagalbininkas (852): grąžina VISUS Storage kelius („bucket/kelias“),
-- į kuriuos rodo bet kuris public schemos tekstinis / JSON stulpelis.
-- Naudoja tools/storage-cleanup.mjs, kad žinotų, kurių failų trinti NEGALIMA.
-- Tik skaito; kviesti gali tik service_role. Idempotentiška.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.rvn_admin_storage_refs()
returns setof text
language plpgsql
security definer
set search_path = public
as $fn$
declare c record;
begin
  for c in
    select col.table_name, col.column_name
      from information_schema.columns col
      join information_schema.tables t on t.table_schema = col.table_schema and t.table_name = col.table_name
     where col.table_schema = 'public' and t.table_type = 'BASE TABLE'
       and col.data_type in ('text', 'character varying', 'json', 'jsonb', 'ARRAY')
  loop
    return query execute format(
      $q$select distinct m[1]
           from public.%I x,
                lateral regexp_matches(x.%I::text, '/storage/v1/(?:object|render/image)/public/([^"''\s?#)\\,}\]]+)', 'g') m
          where x.%I::text like '%%/storage/v1/%%'$q$,
      c.table_name, c.column_name, c.column_name);
  end loop;
end
$fn$;
revoke all on function public.rvn_admin_storage_refs() from public;
revoke all on function public.rvn_admin_storage_refs() from anon, authenticated;
grant execute on function public.rvn_admin_storage_refs() to service_role;

do $$
declare v_n int;
begin
  select count(*) into v_n from (select distinct r from public.rvn_admin_storage_refs() r) s;
  raise notice 'STORAGE REFS: duomenų bazė rodo į % skirtingų Storage failų.', v_n;
end $$;
