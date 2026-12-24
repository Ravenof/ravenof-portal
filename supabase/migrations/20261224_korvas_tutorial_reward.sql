-- ════════════════════════════════════════════════════════════════════════════
-- KORVAS – MOKYMŲ ATLYGIS (v929)
--  • av_korvas nebe nemokamas visiems: atrakinamas tik įveikus VISUS mokymų skyrius (tut-v4-c*).
--    Praleidus mokymus neatsirakina; vėliau juos įveikus – atsirakina.
--  • Skiria trigeris ant tutorial_progress, todėl rvn_tutorial_complete nekeičiama.
--  • Kas jau turi teisę: įveikė naujus, V3 (l1–l3) arba pirmuosius (1–3) mokymus, taip pat senbuviai
--    (10+ kovų), kurie Korvą dabar naudoja – jie nieko nepraranda.
--  • Kiti, kurie Korvą buvo užsidėję, gauna numatytąjį avatarą (av_samdinys).
-- Idempotentiška.
-- ════════════════════════════════════════════════════════════════════════════
begin;

create or replace function public.rvn__korvas_earned(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tutorial_lessons where status = 'active' and seed_key like 'tut-v4-c%')
     and not exists (
       select 1 from public.tutorial_lessons l
        where l.status = 'active' and l.seed_key like 'tut-v4-c%'
          and not exists (select 1 from public.tutorial_progress p
                           where p.user_id = p_user and p.lesson_id = l.id and p.completed))
$$;
revoke all on function public.rvn__korvas_earned(uuid) from public, anon, authenticated;

create or replace function public.rvn__trg_korvas_after_tutorial()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.completed and public.rvn__korvas_earned(new.user_id) then
    insert into public.user_cosmetics (user_id, cosmetic_id) values (new.user_id, 'av_korvas') on conflict do nothing;
  end if;
  return null;
exception when others then
  return null;  -- atlygis niekada nelaužia pamokos užbaigimo
end $$;
revoke all on function public.rvn__trg_korvas_after_tutorial() from public, anon, authenticated;
drop trigger if exists trg_korvas_after_tutorial on public.tutorial_progress;
create trigger trg_korvas_after_tutorial after insert or update of completed on public.tutorial_progress
  for each row execute function public.rvn__trg_korvas_after_tutorial();

-- Jau įveikę mokymus (bet kurią versiją). SVARBU: prieš išjungiant owned_by_default.
insert into public.user_cosmetics (user_id, cosmetic_id)
select u.user_id, 'av_korvas' from (
  select p.user_id
    from public.tutorial_progress p join public.tutorial_lessons l on l.id = p.lesson_id
   where p.completed and l.seed_key in ('tut-v3-l1','tut-v3-l2','tut-v3-l3')
   group by p.user_id having count(distinct l.seed_key) = 3
  union
  select p.user_id
    from public.tutorial_progress p join public.tutorial_lessons l on l.id = p.lesson_id
   where p.completed and l.seed_key in ('tut-1-basics','tut-2-spells','tut-3-board')
   group by p.user_id having count(distinct l.seed_key) = 3
  union
  select d.user_id from (select distinct user_id from public.tutorial_progress where completed) d
   where public.rvn__korvas_earned(d.user_id)
) u
on conflict do nothing;

-- Senbuviai, kurie Korvą naudoja – tik pirmą kartą leidžiant (kol jis dar nemokamas visiems)
insert into public.user_cosmetics (user_id, cosmetic_id)
select p.id, 'av_korvas' from public.profiles p
 where exists (select 1 from public.cosmetics c where c.id = 'av_korvas' and c.owned_by_default)
   and (p.equipped_avatar = 'av_korvas'
        or exists (select 1 from public.decks d where d.user_id = p.id and d.bound_avatar = 'av_korvas'))
   and (select count(*) from public.matches m where m.user_id = p.id) >= 10
on conflict do nothing;

update public.cosmetics
   set owned_by_default = false, description = 'Varnų augintojas ir mokytojas. Atrakinamas įveikus mokymus.', updated_at = now()
 where id = 'av_korvas';
insert into public.content_translations (owner_type, owner_id, locale, field, value) values
  ('cosmetic','av_korvas','en','description','Raven-keeper and mentor. Unlocked by completing the tutorial.')
on conflict (owner_type, owner_id, locale, field) do update set value = excluded.value;

update public.profiles p set equipped_avatar = 'av_samdinys'
 where p.equipped_avatar = 'av_korvas'
   and not exists (select 1 from public.user_cosmetics u where u.user_id = p.id and u.cosmetic_id = 'av_korvas');
update public.decks d set bound_avatar = null
 where d.bound_avatar = 'av_korvas'
   and not exists (select 1 from public.user_cosmetics u where u.user_id = d.user_id and u.cosmetic_id = 'av_korvas');

do $$
declare v_def boolean; v_n int; v_l int;
begin
  select owned_by_default into v_def from public.cosmetics where id = 'av_korvas';
  select count(*) into v_n from public.user_cosmetics where cosmetic_id = 'av_korvas';
  select count(*) into v_l from public.tutorial_lessons where status = 'active' and seed_key like 'tut-v4-c%';
  if v_def is distinct from false then raise exception 'KORVAS: avataras nerastas arba vis dar nemokamas.'; end if;
  if v_l = 0 then raise exception 'KORVAS: aktyviu V4 mokymu nerasta – Korvo niekas negaletu atrakinti.'; end if;
  raise notice 'KORVAS: paruosta. Savininku %, mokymu skyriu %.', v_n, v_l;
end $$;
commit;
