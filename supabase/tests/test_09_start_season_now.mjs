// „Pradėti naują sezoną dabar" skriptas: 20 lygių sezonas baigiamas, tą pačią akimirką eina 50 lygių
export async function run(t) {
  const { q, psql, rpc, check, eq, truthy, DB } = t
  const U = '90000000-0000-4000-8000-000000000001', F = 'supabase/pradeti-nauja-sezona-dabar.sql'
  q(`insert into profiles(id, username, gold, rubies, essence) values ('${U}','s9a',0,5000,0) on conflict do nothing`)
  q(`delete from season_pass_seasons where levels = 50`)
  q(`update season_pass_seasons set starts_at = now() - interval '60 days', ends_at = now() + interval '9 days', settle_unclaimed = true where id = (select id from season_pass_seasons order by starts_at desc limit 1)`)
  const path = () => rpc(U, 'rvn_get_season_path_v2()')
  check('prieš skriptą eina 20 lygių', () => eq(path().levels, 20))
  q(`select rvn__add_pass_xp('${U}', 3000)`); rpc(U, `rvn_unlock_season_pass_v2('rubies', null)`)
  psql(['-d', DB, '-f', F]); psql(['-d', DB, '-f', F])
  check('po skripto (paleisto du kartus) – vienas 50 lygių 90 dienų sezonas, senas pasas išmokėtas', () => {
    eq(q(`select count(*) from season_pass_seasons where levels = 50`), 1)
    eq(q(`select ends_at - starts_at = interval '90 days' and ends_at > now() + interval '88 days' from season_pass_seasons where levels = 50`), 't')
    const s = path(); eq(s.levels, 50); eq(s.xp, 0); eq(s.hasPass, false); truthy(s.settled.length > 0, 'išmokėta')
  })
}
