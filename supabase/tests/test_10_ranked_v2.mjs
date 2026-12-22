// Reitingo kova v2: saugi riba, serija, atlygiai, sezono pabaiga, topas
export async function run(t) {
  const { q, psql, rpc, check, eq, truthy, parallelRpc, DB } = t
  const F = 'supabase/migrations/20261223_ranked_v2.sql'
  const U = (n) => `a0000000-0000-4000-8000-00000000000${n}`, [A, B, X] = [U(1), U(2), U(3)]
  q(`create or replace function public.is_admin() returns boolean language sql as 'select true';
     create table if not exists public.pvp_matches(id uuid primary key default gen_random_uuid(), status text, is_public boolean, created_at timestamptz default now());
     create table if not exists public.friendships(id uuid primary key default gen_random_uuid(), requester_id uuid, addressee_id uuid, status text);
     create or replace function public.rvn__avatar_src(p uuid) returns text language sql as 'select null::text';
     drop function if exists public.rvn__check_level_rewards(uuid); create function public.rvn__check_level_rewards(p_user uuid) returns jsonb language sql as 'select ''[]''::jsonb';
     do $$ begin create publication supabase_realtime; exception when duplicate_object then null; end $$;`)
  psql(['-d', DB, '-f', 'supabase/migrations/20260620_ranked_mode.sql'])
  psql(['-d', DB, '-f', 'supabase/migrations/20260930_classic_format.sql'])
  q(`alter table xp_transactions drop constraint if exists xp_transactions_source_type_check`)   // produkcijoje 'match' leidžia 20260803
  for (const [id, n] of [[A, 'ra'], [B, 'rb'], [X, 'rx']]) q(`insert into profiles(id, username, gold, rubies, essence) values ('${id}','${n}',0,0,0) on conflict do nothing`)
  q(`insert into economy_config(key,value) values ('match_rewards','{"ranked":{"win":{"account_xp":80,"season_xp":30},"loss":{"account_xp":35,"season_xp":12}}}') on conflict (key) do update set value = economy_config.value || excluded.value;
     insert into economy_config(key,value) values ('account_xp_sources','{"firstWinOfDay":100}') on conflict (key) do update set value=excluded.value;
     update ranked_seasons set end_date = now() - interval '30 days';
     insert into friendships(requester_id, addressee_id, status) values ('${A}','${B}','accepted')`)
  // senoje sistemoje užbaigtas, bet neatsiimtas pasiekimas
  rpc(X, `to_jsonb(rvn_ensure_ranked_profile('zmk'))`)
  q(`insert into ranked_user_achievements(user_id, season_id, achievement_key, progress, completed) select '${X}', id, 'wins_5', 5, true from ranked_seasons where is_active and format='zmk'`)
  psql(['-d', DB, '-f', F]); psql(['-d', DB, '-f', F])

  let n = 0
  const play = (u, result, fmt = 'zmk') => rpc(u, `rvn_report_ranked_match('${JSON.stringify({ opponentKind: 'real', opponentId: 'z', opponentName: 'Z', result, format: fmt, clientMatchId: 'm' + ++n, stats: {} })}'::jsonb)`)
  const view = (u, f = 'zmk') => rpc(u, `rvn_get_ranked_overview('${f}')`)
  const set = (u, step, best = step, extra = '') => q(`update ranked_profiles set rank_step=${step}, best_rank_step=${best}, loss_counter=0, win_streak=0 ${extra} where user_id='${u}' and season_id=(select id from ranked_seasons where is_active and format='zmk')`)

  check('pasibaigęs sezonas pratęsiamas iki paso pabaigos, neatsiimtas pasiekimas išmokėtas vieną kartą', () => {
    eq(q(`select count(*) from ranked_seasons r where is_active and end_date = (select ends_at from season_pass_seasons where id = rvn__current_season())`), 2)
    eq(q(`select gold from profiles where id='${X}'`), 150)
  })
  check('50 mazgų, atlygiai kas 5 rangus ir viršūnėje', () => {
    const v = view(A); eq(v.nodes.length, 50); eq(v.nodes[4].rank, 45); eq(v.nodes[4].key, 'reach_45_bronze'); truthy(v.nodes[4].safe, 'riba')
    eq(v.nodes[49].medal, 'gold'); eq(v.nodes.filter((x) => x.key).length, 11); truthy(v.nodes.filter((x) => x.key).every((x) => x.rewards.length), 'atlygiai')
  })
  check('pergalė: +1, 80 XP + 100 už pirmą dienos pergalę, sezono XP; antra – be priedo', () => {
    const a = play(A, 'win'); eq(a.rankStepAfter, 1); eq(a.expGained, 180); eq(a.seasonXpGained, 30)
    eq(play(A, 'win').expGained, 80)
  })
  check('trečia pergalė iš eilės: +2 ir sidabras už naują rangą', () => {
    const r = play(A, 'win'); eq(r.streakBonus, true); eq(r.rankStepAfter, 4); eq(r.newRankNumberReached, 49); eq(r.goldGained, 100)
  })
  check('nuo 10 rango serija nebeduoda priedo', () => { set(A, 120); q(`update ranked_profiles set win_streak=5 where user_id='${A}'`); eq(play(A, 'win').rankStepAfter, 121) })
  check('du pralaimėjimai −1, bet žemiau saugios ribos nekrenta', () => {
    set(A, 31, 33); eq(play(A, 'loss').lossCounterAfter, 1); eq(play(A, 'loss').rankStepAfter, 30)
    for (let i = 0; i < 4; i++) { const r = play(A, 'loss'); eq(r.rankStepAfter, 30); eq(r.lossCounterAfter, 0); eq(r.hitFloor, true) }
  })
  check('riba peršokta su +2: atlygis atrakinamas', () => { set(A, 44, 44); q(`update ranked_profiles set win_streak=4 where user_id='${A}'`); const r = play(A, 'win'); eq(r.rankStepAfter, 46); eq(r.unlockedRewards[0].key, 'reach_35_bronze') })
  check('atsiimti viską: vieną kartą, pasirinkimai laukia', () => {
    const g0 = Number(q(`select gold from profiles where id='${A}'`)), r = rpc(A, `rvn_claim_ranked_reward('*','zmk')`)
    eq(Number(q(`select gold from profiles where id='${A}'`)) - g0, 900); eq(r.snapshot.nodes.filter((x) => x.claimable).length, 0)
    eq(q(`select count(*) from reward_choices where user_id='${A}' and source_type='ranked'`), 2)
    eq(rpc(A, `rvn_claim_ranked_reward('*','zmk')`).grantedRewards.length, 0)
  })
  check('topas: vienas bendras, be frakcijų; draugai – tik draugai', () => {
    play(B, 'win'); play(X, 'win')
    const all = rpc(A, `rvn_leaderboard_v2('zmk','all')`), fr = rpc(A, `rvn_leaderboard_v2('zmk','friends')`)
    eq(all.myPosition, all.rows.find((r) => r.isMe).position); truthy(!('main_faction' in all.rows[0]) && !('faction' in all.rows[0]), 'be frakcijos')
    eq(view(A).me.position, all.myPosition); eq(fr.rows.map((r) => r.name).join(), 'ra,rb')
  })
  // sezono pabaiga
  set(A, 122, 125); q(`update ranked_profiles set wins=30 where user_id='${A}'; update ranked_seasons set end_date=now() where is_active and format='zmk'`)
  const g = Number(q(`select gold from profiles where id='${A}'`))
  const race = await parallelRpc(A, `rvn_get_ranked_overview('zmk')`, 6)
  check('sezonui pasibaigus lygiagrečiai sukuriamas vienas naujas, rangas perkeliamas', () => {
    truthy(race.every((r) => !r.startsWith('ERR')), race.find((r) => r.startsWith('ERR')) ?? '')
    eq(q(`select count(*) from ranked_seasons where is_active and format='zmk' and end_date > now() + interval '7 days'`), 1)
    eq(view(A).me.rankStep, 60); eq(view(A).me.wins, 0)
  })
  check('sezono pabaigos ir neatsiimti rangų atlygiai išduoti vieną kartą', () => {
    // 30,25,20,15,10 rangai: 500+600+800+1000+1200; lyga 10–2: 1800
    eq(Number(q(`select gold from profiles where id='${A}'`)) - g, 5900)
    eq(q(`select sum(quantity) from user_inventory where user_id='${A}' and item_type='card_finish_kit' and item_id in ('silver','reverse','prism')`), 3)
  })
  check('naujame sezone be kovos rangų atlygių atsiimti negalima; žaidusiam < 10 kovų – be sezono atlygio', () => {
    eq(view(A).nodes.filter((x) => x.claimable).length, 0)
    const b0 = q(`select gold from profiles where id='${B}'`); view(B); eq(q(`select gold from profiles where id='${B}'`), b0)
  })
  check('Klasika atskira', () => { play(A, 'win', 'classic'); eq(view(A, 'classic').me.wins, 1); eq(view(A).me.wins, 0) })
}
