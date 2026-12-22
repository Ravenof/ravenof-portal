// Prisijungimo dovanos: langelių tiek, kiek mėnuo turi dienų; 1 d. iš naujo; praleidus dieną finalas nepasiekiamas
export async function run(t) {
  const { q, psql, rpc, check, eq, truthy, DB } = t
  psql(['-d', DB, '-f', 'supabase/migrations/20260914_login_month_reset_pack_choice.sql'])
  const setDay = (d) => q(`create or replace function public.rvn__utc_date() returns date language sql stable as $$ select date '${d}' $$`)
  const user = (n) => { const id = `80000000-0000-4000-8000-00000000000${n}`; q(`insert into profiles(id, username, gold, rubies, essence) values ('${id}','m${n}',0,0,0) on conflict do nothing`); return id }
  const st = (u) => rpc(u, 'rvn_get_login_cycle()'), claim = (u) => rpc(u, 'rvn_claim_login_reward(null)')
  const day = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const A = user(1), B = user(2)

  for (const [y, m, n] of [[2027, 1, 31], [2027, 2, 28], [2028, 2, 29], [2027, 4, 30]])
    check(`${y}-${m}: lygiai ${n} langeliai (-ių), be tarpų ir dublikatų`, () => {
      setDay(day(y, m, 1)); const s = st(A)
      eq(s.cycleLength, n); eq(s.rewards.map((r) => r.day).join(), Array.from({ length: n }, (_, i) => i + 1).join())
      truthy(s.rewards[n - 1].rewards.some((r) => r.type === 'faction_booster_choice' && r.quantity === 2), 'paskutinė diena = finalas')
    })
  check('prisijungus kiekvieną dieną pasiekiamas finalas', () => {
    let last; for (let d = 1; d <= 31; d++) { setDay(day(2027, 1, d)); last = claim(A).claimedDay }
    eq(last, 31); eq(st(A).cycleCompleted, true)
  })
  check('praleidus vieną dieną paskutinio langelio pasiekti nebeįmanoma', () => {
    let last; for (let d = 1; d <= 31; d++) { if (d === 10) continue; setDay(day(2027, 1, d)); last = claim(B).claimedDay }
    eq(last, 30); eq(st(B).cycleCompleted, false); eq(claim(B).error, 'already_claimed_today')
  })
  check('mėnesio 1 dieną abu pradeda nuo 1 langelio', () => {
    setDay('2027-02-01')
    for (const u of [A, B]) { const s = st(u); eq(s.cyclePosition, 0); eq(s.claimableDay, 1); eq(s.cycleLength, 28); eq(claim(u).claimedDay, 1) }
  })
}
