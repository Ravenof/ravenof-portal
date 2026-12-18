-- ── Web pirkimai per Stripe (play.ravenof.lt) ────────────────────────────────
-- purchases.platform = 'web' (jau leidžiama), external_id = Stripe Checkout Session id (cs_…).
-- Rubinus suteikia edge fn stripe-webhook per rvn_grant_purchase (service role).
-- Grąžinimas / ginčas (chargeback) → rvn_revoke_purchase atima suteiktus rubinus
-- (balansas gali tapti neigiamas – tada nebegalima pirkti už rubinus, kol neatsistato).
-- Idempotentiška: saugu leisti pakartotinai.

-- 1) Stripe kaina kiekvienam paketui (price_… iš tools/stripe-setup.mjs)
alter table public.iap_products add column if not exists stripe_price_id text;

-- 2) purchases: mokėjimo nuoroda (Stripe payment_intent) ir grąžinimo žymės
alter table public.purchases add column if not exists payment_ref text;
alter table public.purchases add column if not exists revoked_at timestamptz;
alter table public.purchases add column if not exists revoke_reason text;
create index if not exists purchases_payment_ref_idx on public.purchases(payment_ref) where payment_ref is not null;
create index if not exists purchases_created_idx on public.purchases(created_at desc);

-- 3) Adminas mato visus pirkimus (/admin/purchases)
drop policy if exists "purchases: admin read" on public.purchases;
create policy "purchases: admin read" on public.purchases for select
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

-- 4) Atšaukimas (refund / dispute). Kviečia TIK service role (stripe-webhook).
create or replace function public.rvn_revoke_purchase(p_platform text, p_external text, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_row public.purchases%rowtype; el jsonb; v_cur text; v_amt int;
begin
  if auth.role() <> 'service_role' then raise exception 'service role only'; end if;
  update public.purchases set status = 'refunded', revoked_at = now(), revoke_reason = p_reason
    where platform = p_platform and external_id = p_external and status = 'granted'
    returning * into v_row;
  if v_row.id is null then return jsonb_build_object('ok', true, 'noop', true); end if;
  for el in select * from jsonb_array_elements(v_row.payload) loop
    if el->>'type' = 'currency' then
      v_cur := el->>'currency'; v_amt := coalesce((el->>'amount')::int, 0);
      if v_amt <> 0 then
        if    v_cur = 'rubies'  then update public.profiles set rubies  = rubies  - v_amt where id = v_row.user_id;
        elsif v_cur = 'silver'  then update public.profiles set gold    = gold    - v_amt where id = v_row.user_id;
        elsif v_cur = 'essence' then update public.profiles set essence = essence - v_amt where id = v_row.user_id;
        end if;
        insert into public.reward_transactions(user_id, source_type, source_id, reward_type, currency_type, amount, metadata)
          values (v_row.user_id, 'purchase_refund', v_row.id::text, 'currency', v_cur, -v_amt, jsonb_build_object('reason', p_reason, 'platform', p_platform));
      end if;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'purchase_id', v_row.id, 'user_id', v_row.user_id);
end $$;
revoke all on function public.rvn_revoke_purchase(text, text, text) from public, anon, authenticated;
