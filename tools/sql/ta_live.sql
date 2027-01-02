-- Momentum al minuto (1.47): righe salvate dalla diretta e numeri che escono per il grafico. Partita inventata.
begin;
insert into public.ta_leagues(code, name, country, country_name) values ('ZZ', 'Prova', 'ZZ', 'Prova') on conflict do nothing;
do $$
declare v_h bigint; v_a bigint; m bigint; s jsonb; r jsonb; function_ok boolean;
begin
  insert into public.ta_teams(country, name) values ('ZZ', 'Casa Prova') returning id into v_h;
  insert into public.ta_teams(country, name) values ('ZZ', 'Ospiti Prova') returning id into v_a;
  insert into public.ta_matches(league, season, match_date, kickoff, home_id, away_id) values ('ZZ', '2026/27', current_date, now(), v_h, v_a) returning id into m;
  -- minuti 3', 45'+2', intervallo, 46', e due volte lo stesso minuto
  for r in select * from jsonb_array_elements('[
    {"st":"in","period":1,"clock":"3''","poss":60,"sh":1},
    {"st":"in","period":1,"clock":"45''+2''","poss":55,"sh":4},
    {"st":"in","period":1,"clock":"45''","ht":true,"poss":55,"sh":5},
    {"st":"in","period":2,"clock":"46''","poss":54.5,"sh":5},
    {"st":"in","period":2,"clock":"46''","poss":54.4,"sh":6},
    {"st":"post","period":2,"clock":"90''","poss":50,"sh":9}]') loop
    perform public.ta_live_log_save(jsonb_build_object('at', now(), 'm', jsonb_build_object(m::text, jsonb_build_object('st', r->'st', 'period', r->'period', 'clock', r->'clock', 'ht', coalesce(r->'ht', 'false'), 'h', 0, 'a', 0,
      'sh', jsonb_build_object('sh', r->'sh', 'sot', 0, 'co', 0, 'poss', r->'poss', 'fo', 0), 'sa', jsonb_build_object('sh', 0, 'sot', 0, 'co', 0, 'poss', 0, 'fo', 0)))));
  end loop;
  s := public.ta_live_series(m);
  assert (select jsonb_agg(jsonb_build_array(x->'p', x->'m5', x->'sh'->0, x->'poss', x->'da')) from jsonb_array_elements(s) x)
    = '[[1,3,1,60,null],[1,47,4,55,null],[2,45,5,55,null],[2,46,6,54.4,null]]', 'righe al minuto: ' || s;
  insert into public.ta_live_da(match_id, n, da) values (m, 900, '[[1,2,1,0],[1,3,0,1],[1,46,2,0],[2,46,0,3],[2,47,9,9]]');
  s := public.ta_live_series(m);
  assert (select jsonb_agg(x->'da') from jsonb_array_elements(s) x) = '[[1,1],[3,1],[3,1],[3,4]]', 'attacchi sommati: ' || s;
  update public.ta_live_da set da = null where match_id = m;
  assert (select bool_and(x->'da' = 'null') from jsonb_array_elements(public.ta_live_series(m)) x), 'senza azioni gli attacchi non si sanno';
  -- pulizia: dopo un anno restano le righe ogni 5 minuti e il recupero; prima non si tocca niente
  insert into public.ta_live_log(match_id, p, m5, min, h, a) values (m, 1, 10, 10, 0, 0);
  update public.ta_matches set kickoff = now() - interval '364 days' where id = m;
  update public.ta_live_log set at = now() - interval '364 days' where match_id = m;
  insert into public.ta_meta(key, value) values ('live_log', '{"id":1}') on conflict (key) do update set value = excluded.value;
  perform public.ta_live_log_tick();
  assert (select count(*) from public.ta_live_log where match_id = m) = 5, 'prima di un anno non si cancella niente';
  update public.ta_live_log set at = now() - interval '366 days' where match_id = m;
  insert into public.ta_meta(key, value) values ('live_log', '{"id":1}') on conflict (key) do update set value = excluded.value;
  perform public.ta_live_log_tick();
  assert (select array_agg(array[p, m5] order by p, m5) from public.ta_live_log where match_id = m) = array[[1,10],[1,47],[2,45]]::smallint[], 'pulizia: ' || (select string_agg(p || '/' || m5, ' ' order by p, m5) from public.ta_live_log where match_id = m);
  function_ok := has_function_privilege('anon', 'public.ta_live_series(bigint)', 'execute') and not has_function_privilege('anon', 'public.ta_live_log_tick()', 'execute')
    and not has_function_privilege('anon', 'public.ta_live_log_save(jsonb)', 'execute') and not has_function_privilege('anon', 'public.ta_live_tick()', 'execute')
    and not has_table_privilege('anon', 'public.ta_live_da', 'select') and not has_table_privilege('authenticated', 'public.ta_live_da', 'select') and has_table_privilege('service_role', 'public.ta_live_da', 'insert');
  assert function_ok, 'permessi';
  -- ogni minuto servono tutte e tre le chiamate: la 1.47 stava per perdere quella degli avvisi
  assert (select prosrc like '%"live"%ta_call_alerts()%"attacks"%' from pg_proc where oid = 'public.ta_live_tick()'::regprocedure), 'ta_live_tick: diretta, avvisi, attacchi';
end $$;
rollback;
select 'ok', 'momentum al minuto: righe, somme, pulizia, permessi';
