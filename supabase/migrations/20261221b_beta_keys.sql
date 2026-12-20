-- ── Uždaros beta užraktas: prieigos raktai (CD key) ──────────────────────────
-- Kas registravosi ravenof.lt/beta (beta_signups), adminas /admin/beta sugeneruoja
-- raktą ir išsiunčia el. paštu. Žaidėjas (paskyra ar svečias) raktą įveda žaidime –
-- raktas prisiriša prie jo paskyros (vienas raktas = viena paskyra).
-- Žaisti be rakto gali tik admin ir tester. Užraktas veikia naršyklėje ir Android'e
-- (klientas: src/components/digital/BetaGate.tsx); PC / Steam – be užrakto.
-- Užraktą galima išjungti visiems: app_config.flags.beta_gate = false (/admin/beta).

create table if not exists public.beta_keys (
  code         text primary key check (code ~ '^[A-Z2-9]{12}$'),   -- be brūkšnelių; rodoma RVN-XXXX-XXXX-XXXX
  signup_id    bigint references public.beta_signups(id) on delete set null,
  email        text,
  note         text,
  created_by   uuid,
  created_at   timestamptz not null default now(),
  redeemed_by  uuid references auth.users(id) on delete set null,
  redeemed_at  timestamptz,
  revoked_at   timestamptz
);
create index if not exists beta_keys_signup_idx on public.beta_keys (signup_id);
-- Viena galiojanti aktyvacija paskyrai
create unique index if not exists beta_keys_redeemed_uq on public.beta_keys (redeemed_by) where redeemed_by is not null and revoked_at is null;

alter table public.beta_keys enable row level security;
drop policy if exists "beta_keys: admin all" on public.beta_keys;
create policy "beta_keys: admin all" on public.beta_keys for all
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

-- Ar šis vartotojas gali žaisti?  { gate, access, role }
create or replace function public.rvn_beta_access()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_gate boolean;
  v_role text;
  v_key boolean;
begin
  select coalesce((flags->>'beta_gate')::boolean, true) into v_gate from public.app_config where id = 1;
  v_gate := coalesce(v_gate, true);
  if v_uid is null then return jsonb_build_object('gate', v_gate, 'access', not v_gate, 'role', null); end if;
  select role into v_role from public.profiles where id = v_uid;
  select exists (select 1 from public.beta_keys where redeemed_by = v_uid and revoked_at is null) into v_key;
  return jsonb_build_object('gate', v_gate, 'access', (not v_gate) or v_role in ('admin','tester') or v_key, 'role', v_role, 'key', v_key);
end $$;
revoke all on function public.rvn_beta_access() from public;
grant execute on function public.rvn_beta_access() to authenticated;

-- Rakto aktyvavimas: 'ok' | 'already' | 'invalid' | 'used' | 'revoked' | 'auth'
create or replace function public.rvn_beta_redeem(p_code text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_code text := regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g');
  k public.beta_keys%rowtype;
begin
  if v_uid is null then return 'auth'; end if;
  if left(v_code, 3) = 'RVN' and length(v_code) = 15 then v_code := substr(v_code, 4); end if;
  select * into k from public.beta_keys where code = v_code for update;
  if not found then return 'invalid'; end if;
  if k.revoked_at is not null then return 'revoked'; end if;
  if k.redeemed_by = v_uid then return 'already'; end if;
  if k.redeemed_by is not null then return 'used'; end if;
  if exists (select 1 from public.beta_keys where redeemed_by = v_uid and revoked_at is null) then return 'already'; end if;
  update public.beta_keys set redeemed_by = v_uid, redeemed_at = now() where code = v_code;
  return 'ok';
end $$;
revoke all on function public.rvn_beta_redeem(text) from public;
grant execute on function public.rvn_beta_redeem(text) to authenticated;

-- Admin: sukurti raktą (registracijai arba laisvą). Registracija jau turi galiojantį raktą → grąžina jį.
create or replace function public.rvn_admin_beta_issue_key(p_signup_id bigint default null, p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_alpha constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- 32 simboliai, be 0/O/1/I
  v_code text; v_bytes bytea; v_email text; i int;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then raise exception 'not admin'; end if;
  if p_signup_id is not null then
    select email into v_email from public.beta_signups where id = p_signup_id;
    if v_email is null then raise exception 'signup not found'; end if;
    select code into v_code from public.beta_keys where signup_id = p_signup_id and revoked_at is null order by created_at desc limit 1;
    if v_code is not null then return v_code; end if;
  end if;
  loop
    v_bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    v_code := '';
    for i in 0..11 loop v_code := v_code || substr(v_alpha, (get_byte(v_bytes, i) % 32) + 1, 1); end loop;
    exit when not exists (select 1 from public.beta_keys where code = v_code);
  end loop;
  insert into public.beta_keys (code, signup_id, email, note, created_by)
    values (v_code, p_signup_id, v_email, nullif(left(trim(coalesce(p_note, '')), 200), ''), auth.uid());
  if p_signup_id is not null then
    update public.beta_signups set status = 'invited', invited_at = coalesce(invited_at, now()) where id = p_signup_id;
  end if;
  return v_code;
end $$;
revoke all on function public.rvn_admin_beta_issue_key(bigint, text) from public;
grant execute on function public.rvn_admin_beta_issue_key(bigint, text) to authenticated;

-- Admin: atšaukti raktą (žaidėjas, kuris jį aktyvavo, vėl užrakinamas)
create or replace function public.rvn_admin_beta_revoke_key(p_code text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then raise exception 'not admin'; end if;
  update public.beta_keys set revoked_at = now() where code = p_code and revoked_at is null;
end $$;
revoke all on function public.rvn_admin_beta_revoke_key(text) from public;
grant execute on function public.rvn_admin_beta_revoke_key(text) to authenticated;

-- Admin: užraktą įjungti / išjungti visiems (app_config.flags.beta_gate)
create or replace function public.rvn_admin_beta_gate_set(p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then raise exception 'not admin'; end if;
  insert into public.app_config (id) values (1) on conflict (id) do nothing;
  update public.app_config set flags = coalesce(flags, '{}'::jsonb) || jsonb_build_object('beta_gate', coalesce(p_on, true)), updated_at = now() where id = 1;
end $$;
revoke all on function public.rvn_admin_beta_gate_set(boolean) from public;
grant execute on function public.rvn_admin_beta_gate_set(boolean) to authenticated;
