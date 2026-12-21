-- Admin vartotojo trynimas (v913): profilis + auth.users. Jau paleista prod'e 2026-12-21.
create or replace function public.rvn_admin_delete_user(p_target uuid)
returns void language plpgsql security definer set search_path = public, auth as $f$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'Neturi admin teisiu';
  end if;
  if p_target = auth.uid() then raise exception 'Negali istrinti savo paskyros'; end if;
  delete from public.profiles where id = p_target;
  delete from auth.users where id = p_target;
end $f$;
revoke all on function public.rvn_admin_delete_user(uuid) from public, anon;
grant execute on function public.rvn_admin_delete_user(uuid) to authenticated;
