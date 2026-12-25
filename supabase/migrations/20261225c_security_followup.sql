-- ════════════════════════════════════════════════════════════════════════════
--  SAUGUMAS, TĘSINYS (941) – pagal 20261225b patikros sąrašą
--  Svarbiausia: create_notification buvo kviečiama net neprisijungus – bet kas galėjo
--  bet kuriam žaidėjui išsiųsti pranešimą, atrodantį kaip oficialus.
--  Leisti PO 20261225b. Galima leisti kelis kartus.
-- ════════════════════════════════════════════════════════════════════════════

-- ─── 1) Senos portalo funkcijos, kurių joks klientas nekviečia ───────────────
-- Neprisijungusiems – visai uždaryta. Prisijungusiems teisė lieka tik jei funkciją kviečia
-- ne SECURITY DEFINER trigeris ar funkcija (kitaip nustotų veikti jos kvietėjas).
do $$ declare f record; r text; v_need boolean; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace s on s.oid = p.pronamespace
            where s.nspname = 'public' and p.prokind = 'f'
              and p.proname in ('create_notification', 'handle_collection_milestone_xp', 'recalculate_user_progress') loop
    select exists (select 1 from pg_proc q join pg_namespace n on n.oid = q.pronamespace
                    where n.nspname = 'public' and not q.prosecdef and q.proname <> f.proname and q.prosrc ~ ('\m' || f.proname || '\M')) into v_need;
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    foreach r in array array['service_role', 'supabase_auth_admin'] loop
      if exists (select 1 from pg_roles where rolname = r) then execute format('grant execute on function %s to %I', f.sig, r); end if;
    end loop;
    if v_need then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;

-- ─── 2) Pranešimai: klientas tiesiogiai sukurti negali, tik trigeriai ir RPC ─
create or replace function public.rvn__notification_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_ctx text; v_outer text;
begin
  if coalesce(auth.role(), '') not in ('authenticated', 'anon') or public.is_admin() then return new; end if;
  get diagnostics v_ctx = pg_context;
  v_outer := (regexp_match(v_ctx, '^.*function "?(?:public\.)?"?([a-z_0-9]+)', 's'))[1];
  if v_outer is null or v_outer in ('rvn__notification_guard', 'create_notification') then
    raise exception 'notifications: neleidžiama' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists trg_notification_guard on public.notifications;
create trigger trg_notification_guard before insert on public.notifications for each row execute function public.rvn__notification_guard();

-- ─── 3) Profilis ir pakuočių žurnalas: kuria tik DB, ne klientas ─────────────
-- (profilio UPDATE jau saugomas; INSERT leistų susikurti profilį su norima role ar rubinais)
do $$ declare t text; begin
  foreach t in array array['profiles', 'user_pack_openings'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop trigger if exists trg_client_insert_guard on public.%I', t);
    execute format('create trigger trg_client_insert_guard before insert on public.%I for each row execute function public.rvn__client_write_guard()', t);
  end loop;
end $$;

-- ─── 4) Renginiai: žaidėjas gali tik registruotis ir atšaukti ────────────────
-- („dalyvavo" žymi administratorius ar moderatorius)
create or replace function public.rvn__event_reg_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user not in ('authenticated', 'anon') or public.is_admin() or public.is_event_moderator() then return new; end if;
  if new.status::text not in ('registered', 'cancelled') then raise exception 'event_registrations: neleidžiama būsena' using errcode = '42501'; end if;
  if tg_op = 'UPDATE' then
    if new.event_id <> old.event_id or new.user_id <> old.user_id then raise exception 'event_registrations: neleidžiama' using errcode = '42501'; end if;
    if old.status::text = 'attended' then return old; end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_event_reg_guard on public.event_registrations;
create trigger trg_event_reg_guard before insert or update on public.event_registrations for each row execute function public.rvn__event_reg_guard();

-- ─── 5) Renginio turnyras: laimėtojas tik sutapus abiejų žaidėjų ataskaitoms ─
create or replace function public.rvn__event_match_guard()
returns trigger language plpgsql set search_path = public as $$
declare v_extra jsonb; v_ok boolean;
begin
  if current_user not in ('authenticated', 'anon') or public.is_admin() or public.is_event_moderator() then return new; end if;
  v_extra := (to_jsonb(new) - array['status', 'winner_id', 'loser_id', 'completed_at', 'advanced_at', 'updated_at']);
  if v_extra is distinct from (to_jsonb(old) - array['status', 'winner_id', 'loser_id', 'completed_at', 'advanced_at', 'updated_at']) then
    raise exception 'tournament_matches: neleidžiama' using errcode = '42501';
  end if;
  if new.status::text is not distinct from old.status::text and new.winner_id is not distinct from old.winner_id and new.loser_id is not distinct from old.loser_id then return new; end if;
  if old.status::text in ('confirmed', 'admin_resolved', 'completed') then raise exception 'tournament_matches: rezultatas jau patvirtintas' using errcode = '42501'; end if;
  if new.status::text in ('reported_by_one', 'disputed') and new.winner_id is not distinct from old.winner_id and new.loser_id is not distinct from old.loser_id then return new; end if;
  if new.status::text = 'confirmed' then
    select count(*) = 2 into v_ok from public.tournament_match_reports r join public.tournament_players p on p.id = r.tournament_player_id and p.user_id = r.reported_by_user_id
     where r.match_id = new.id and ((r.tournament_player_id = new.winner_id and r.claimed_result::text = 'win') or (r.tournament_player_id = new.loser_id and r.claimed_result::text = 'loss'));
    if v_ok and new.winner_id <> new.loser_id and new.winner_id in (new.player1_id, new.player2_id) and new.loser_id in (new.player1_id, new.player2_id) then return new; end if;
  end if;
  raise exception 'tournament_matches: neleidžiama' using errcode = '42501';
end $$;
drop trigger if exists trg_event_match_guard on public.tournament_matches;
create trigger trg_event_match_guard before update on public.tournament_matches for each row execute function public.rvn__event_match_guard();

-- ─── 6) Kaladės balai: tik iš balsų ─────────────────────────────────────────
create or replace function public.rvn__deck_score_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if tg_op = 'INSERT' then new.score := 0; else new.score := old.score; end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_deck_score_guard on public.decks;
create trigger trg_deck_score_guard before insert or update on public.decks for each row execute function public.rvn__deck_score_guard();

-- ─── 6b) Turnyrų XP ir ženkliukus skiria ir renginių moderatorius (20261225b leido tik adminui) ─
create or replace function public.rvn__award_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_ctx text; v_outer text; v_key text;
begin
  if coalesce(auth.role(), '') not in ('authenticated', 'anon') or public.is_admin() or public.is_event_moderator() then return new; end if;
  get diagnostics v_ctx = pg_context;
  -- išorinė (pirmoji) funkcija kvietimų grandinėje
  v_outer := (regexp_match(v_ctx, '^.*function "?(?:public\.)?"?([a-z_0-9]+)', 's'))[1];
  if v_outer = 'award_tournament_xp_once' then raise exception 'neleidžiama' using errcode = '42501'; end if;
  if v_outer = 'try_award_badge' then
    if new.user_id is distinct from auth.uid() then raise exception 'neleidžiama' using errcode = '42501'; end if;
    if tg_table_name = 'user_badges' then
      select to_jsonb(b)->>'badge_key' into v_key from public.badges b where b.id = new.badge_id;
      if v_key is distinct from 'secret_strategist' then raise exception 'neleidžiama' using errcode = '42501'; end if;
    end if;
  end if;
  return new;
end $$;

-- ─── 7) Avatarų saugykla: tik paveikslėliai iki 2 MB (kaip formoje) ──────────
update storage.buckets set file_size_limit = 2 * 1024 * 1024, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'] where id = 'avatars';

revoke execute on function public.rvn__notification_guard(), public.rvn__event_reg_guard(), public.rvn__event_match_guard(), public.rvn__deck_score_guard() from public, anon, authenticated;

-- ─── Patikra: visas rezultatas – Export → Copy as Markdown → atsiųsti Claude ─
select 'OK: 20261225c_security_followup' as kas, '' as detale
union all
select 'gali kviesti prisijungęs', p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in ('create_notification', 'handle_collection_milestone_xp', 'recalculate_user_progress') and has_function_privilege('authenticated', p.oid, 'execute')
union all
select 'saugykla', id || ' | vieša: ' || public || ' | limitas: ' || coalesce(file_size_limit::text, 'NĖRA') || ' | tipai: ' || coalesce(array_to_string(allowed_mime_types, ','), 'VISI') from storage.buckets
union all
select 'politika ' || tablename || ' ' || cmd, policyname || ' | using: ' || coalesce(qual, '-') || ' | check: ' || coalesce(with_check, '-') from pg_policies
 where (schemaname = 'public' and cmd <> 'SELECT' and tablename in ('notifications', 'user_collections', 'event_registrations', 'deck_votes', 'deck_comments', 'deck_comment_votes', 'tournament_matches', 'tournament_match_reports', 'ranked_queue', 'pvp_matches'))
    or (schemaname = 'storage' and policyname ilike any (array['avatars%', 'bug_reports%']))
union all
select 'funkcija', pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in ('get_public_user_collection', 'award_user_badges', 'handle_collection_milestone_xp', 'recalculate_user_progress');
