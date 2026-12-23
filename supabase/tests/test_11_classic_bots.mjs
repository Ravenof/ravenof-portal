// 922: atskiri botai ŽMK ir Klasikai, nauji avatarai (po test_10 – ta pati DB)
export async function run(t) {
  const { q, psql, rpc, check, eq, truthy, DB } = t
  const A = 'a0000000-0000-4000-8000-000000000001', M = 'supabase/migrations/'
  q(`create or replace function public.rvn__avatar_src(p uuid) returns text language sql as 'select null::text'`)
  q(`create schema if not exists auth; create table if not exists auth.users(id uuid primary key)`)
  psql(['-d', DB, '-f', M + '20261003_tournaments.sql'])
  q(`update ranked_bots set rank_step = 100, wins = 30, losses = 10 where slug = 'rankgremlin'`)
  psql(['-d', DB, '-f', M + '20261223b_bot_avatars_v2.sql']); psql(['-d', DB, '-f', M + '20261223b_bot_avatars_v2.sql'])

  check('po 20 botų formatui, kiekvieno avataras tope unikalus', () => {
    eq(q(`select string_agg(format || ':' || n || ':' || a, ',' order by format) from (select format, count(*) n, count(distinct avatar) a from ranked_bots where active group by 1) x`), 'classic:20:20,zmk:20:20')
    eq(q(`select count(*) from ranked_bots where avatar not like '/avatars/v2/%'`), 0)
  })
  check('topai neturi bendrų botų', () => {
    const top = (f) => rpc(A, `rvn_leaderboard_v2('${f}', 'all')`).rows.map((r) => r.id).filter((x) => x.length < 30)
    const z = top('zmk'), c = top('classic')
    eq(z.length, 20); eq(c.length, 20); eq(z.filter((x) => c.includes(x)).length, 0)
  })
  check('varžovas parenkamas iš savo formato', () => {
    for (const f of ['zmk', 'classic']) for (let i = 0; i < 6; i++) {
      eq(q(`select format from ranked_bots where slug = '${rpc(A, `rvn_pick_bot('${f}')`).slug}'`), f)
      eq(q(`select format from ranked_bots where slug = '${rpc(A, `rvn_pick_friendly_bot('${f}')`).slug}'`), f)
    }
    truthy(rpc(A, `rvn_pick_friendly_bot()`).slug)
  })
  check('sezono pabaiga perkrauna tik savo formato botus; simuliacija nemaišo formatų', () => {
    q(`update ranked_bots set rank_step = 100; update ranked_seasons set end_date = now() where is_active and format = 'classic'`)
    rpc(A, `to_jsonb(rvn_active_season('classic'))`)
    eq(q(`select string_agg(format || ':' || s, ',' order by format) from (select format, max(rank_step) s from ranked_bots group by 1) x`), 'classic:45,zmk:100')
    eq(q(`select rvn_simulate_bot_matches(1)`), 20)
    eq(q(`select sum(wins) from ranked_bots where format = 'classic'`), 10)
  })
}
