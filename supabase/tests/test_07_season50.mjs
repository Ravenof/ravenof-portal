// Sezono pasas v920: 50 lygių, tik kosmetika pase, sezonas kas 90 dienų
export async function run(t) {
  const { q, psql, rpc, check, eq, truthy, parallelRpc, DB } = t
  const U = '70000000-0000-4000-8000-000000000001', V = '70000000-0000-4000-8000-000000000002'
  const F = 'supabase/migrations/20261222_season_pass_50.sql'
  for (const [id, n] of [[U, 's50a'], [V, 's50b']])
    q(`insert into profiles(id, username, gold, rubies, essence) values ('${id}','${n}',0,5000,0) on conflict do nothing`)
  q(`insert into cosmetics(id, kind, name, price_gold) values
     ('af_salcio_karuna','avatar_frame','a',220),('rare_card_back','card_back','b',220),('af_arkanos_antspaudas','avatar_frame','c',360),
     ('cb_audros_smaigalys','card_back','d',220),('cb_arkanos_antspaudas','card_back','e',360),('av_varnu_pranase','avatar','f',900) on conflict do nothing`)
  const path = (u = U) => rpc(u, 'rvn_get_season_path_v2()')

  // V turi pasą sename sezone ir neatsiimtų atlygių
  path(V); q(`select rvn__add_pass_xp('${V}', 3000)`); rpc(V, `rvn_unlock_season_pass_v2('rubies', null)`)
  q(`update season_pass_seasons set ends_at = null`)           // seed'as be pabaigos datos
  psql(['-d', DB, '-f', F]); psql(['-d', DB, '-f', F])          // idempotentiška

  check('einamas sezonas gauna pabaigos datą ir lieka 20 lygių', () => {
    const s = path()
    eq(s.levels, 20, 'lygių'); eq(s.rows.length, 20, 'eilučių'); truthy(s.season.endsAt, 'pabaiga')
  })
  // sezonas pasibaigė šiandien
  q(`update season_pass_seasons set starts_at = now() - interval '60 days', ends_at = date_trunc('day', now(), 'UTC') - interval '1 second'`)
  const racers = await parallelRpc(U, 'rvn_get_season_path_v2()', 8)
  check('lygiagrečiai sukuriamas tik vienas naujas sezonas', () => {
    truthy(racers.every((r) => !r.startsWith('ERR')), racers.find((r) => r.startsWith('ERR')) ?? '')
    eq(q(`select count(*) from season_pass_seasons where levels = 50`), 1, 'naujų sezonų')
  })
  check('naujas sezonas: lygiai 90 dienų, 50 × 900 XP, prasideda ten, kur baigėsi senas', () => {
    eq(q(`select extract(epoch from ends_at - starts_at)/86400 = 90 and starts_at = date_trunc('day', now(), 'UTC') from season_pass_seasons where levels=50`), 't')
    const s = path(); eq(s.levels, 50); eq(s.xpPerLevel, 900); eq(s.xp, 0, 'XP nuo nulio'); eq(s.hasPass, false)
    truthy(/Season 20/.test(s.season.titleEn), 'EN pavadinimas')
  })
  check('pase tik kosmetika ir rinkiniai, 20 atlygių; nieko nedingo', () => {
    const s = path(), p = s.rows.flatMap((r) => r.pass.rewards)
    eq(p.length, 20); truthy(p.every((r) => ['card_back', 'player_avatar', 'avatar_frame', 'card_finish_kit'].includes(r.type)), 'tipai')
    truthy(s.rows.every((r) => r.free.rewards.length > 0), 'nemokamas kiekviename lygyje')
    const f = s.rows.flatMap((r) => r.free.rewards), sum = (ty, k) => f.filter((r) => r.type === ty).reduce((a, r) => a + r[k], 0)
    eq(sum('silver', 'amount'), 10750); eq(sum('essence', 'amount'), 850); eq(sum('faction_booster_choice', 'quantity'), 10)
  })
  check('pirkusiam seną pasą neatsiimti atlygiai išduodami vieną kartą', () => {
    const e0 = Number(q(`select essence+gold from profiles where id='${V}'`))
    path(V); const e1 = Number(q(`select essence+gold from profiles where id='${V}'`))
    truthy(e1 > e0, 'išduota'); path(V); eq(Number(q(`select essence+gold from profiles where id='${V}'`)), e1, 'be pakartojimo')
  })
  check('jau turima kosmetika virsta rinkiniu, neturima – išduodama', () => {
    q(`insert into user_cosmetics(user_id, cosmetic_id) values ('${U}','af_salcio_karuna')`)
    q(`select rvn__add_pass_xp('${U}', 9000)`)
    eq(rpc(U, `rvn_claim_season_reward_v2(1,'pass',null)`).error, 'no_pass')
    eq(rpc(U, `rvn_unlock_season_pass_v2('rubies', null)`).status, 'completed')
    const a = rpc(U, `rvn_claim_season_reward_v2(1,'pass',null)`).grantedRewards[0]
    eq(a.type, 'card_finish_kit'); eq(a.finish, 'gold'); eq(a.duplicateOf, 'af_salcio_karuna')
    eq(rpc(U, `rvn_claim_season_reward_v2(10,'pass',null)`).grantedRewards[0].cosmeticId, 'rare_card_back')
    eq(rpc(U, `rvn_claim_season_reward_v2(2,'pass',null)`).error, 'no_reward_definition', 'lygis be paso atlygio')
    eq(path().rows[1].pass.claimable, false)
    rpc(U, `rvn_claim_season_reward_v2(5,'pass',null)`)
    eq(q(`select string_agg(item_id||quantity, ',' order by item_id) from user_inventory where user_id='${U}' and item_type='card_finish_kit'`), 'gold1,silver1')
  })
  check('po 90 dienų – dar vienas sezonas; ilgai nežaidus ritmas išlieka', () => {
    q(`update season_pass_seasons set starts_at = starts_at - interval '200 days', ends_at = ends_at - interval '200 days' where levels = 50`)
    q(`update season_pass_seasons set ends_at = ends_at - interval '200 days', starts_at = starts_at - interval '200 days' where levels = 20`)
    path()
    eq(q(`select count(*) from season_pass_seasons where levels = 50`), 2)
    eq(q(`select (max(starts_at) - min(starts_at)) = interval '180 days' from season_pass_seasons where levels = 50`), 't')
    eq(q(`select count(*) from season_pass_seasons where is_active`), 1, 'aktyvus vienas')
  })
}
