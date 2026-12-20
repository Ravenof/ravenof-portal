-- ── Uždaros beta registracija (ravenof.lt/beta) ──────────────────────────────
-- Forma WordPress svetainėje kviečia rvn_beta_signup (anon). Lentelės tiesiogiai
-- skaityti / rašyti anon negali – tik per funkciją. Adminas mato /admin/beta.
create table if not exists public.beta_signups (
  id          bigserial primary key,
  email       text not null,
  name        text,
  platforms   text[] not null default '{}',
  lang        text,
  consent     boolean not null default false,
  status      text not null default 'new' check (status in ('new','invited','declined')),
  created_at  timestamptz not null default now(),
  invited_at  timestamptz
);
create unique index if not exists beta_signups_email_uq on public.beta_signups (lower(email));
alter table public.beta_signups enable row level security;
drop policy if exists "beta_signups: admin all" on public.beta_signups;
create policy "beta_signups: admin all" on public.beta_signups for all
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

create or replace function public.rvn_beta_signup(p_email text, p_name text, p_platforms text[], p_lang text, p_consent boolean)
returns text language plpgsql security definer set search_path = public as $$
declare v_email text := lower(trim(coalesce(p_email, ''))); v_id bigint;
begin
  if p_consent is not true then return 'consent'; end if;
  if length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return 'invalid'; end if;
  insert into public.beta_signups (email, name, platforms, lang, consent)
    values (v_email, nullif(left(trim(coalesce(p_name, '')), 80), ''),
            coalesce((select array_agg(x) from unnest(p_platforms) x where x in ('android','pc','web')), '{}'),
            case when p_lang in ('lt','en') then p_lang else 'lt' end, true)
    on conflict ((lower(email))) do nothing
    returning id into v_id;
  return case when v_id is null then 'exists' else 'ok' end;
end $$;
revoke all on function public.rvn_beta_signup(text, text, text[], text, boolean) from public;
grant execute on function public.rvn_beta_signup(text, text, text[], text, boolean) to anon, authenticated;
