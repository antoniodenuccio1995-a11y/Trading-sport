-- Prove di 20270102130000_ta_protezioni.sql: permessi, isolamento tra account, limiti. Si ferma al primo errore.
-- L'account simulato è quello scritto in request.jwt.claim.sub, come su Supabase.
\set QUIET on
insert into auth.users(id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');

-- esegue un comando con un ruolo e un account e dice com'è andata: 'ok <righe>' o il codice dell'errore
create function pg_temp.prova(p_role text, p_uid text, p_sql text) returns text language plpgsql as $$
declare n bigint; r text;
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid, ''), true);
  execute format('set local role %I', p_role);
  begin execute p_sql; get diagnostics n = row_count; r := 'ok ' || n; exception when others then r := sqlstate; end;
  reset role;
  return r;
end $$;
create function pg_temp.atteso(cosa text, avuto text, voluto text) returns text language plpgsql as $$
begin if avuto is distinct from voluto then raise exception '%: atteso %, avuto %', cosa, voluto, avuto; end if; return 'ok  ' || cosa; end $$;
\set A '''00000000-0000-0000-0000-00000000000a'''
\set B '''00000000-0000-0000-0000-00000000000b'''

-- archivio: tutti leggono, nessuno scrive
select pg_temp.atteso('anonimo legge ' || t, left(pg_temp.prova('anon', null, 'select 1 from public.' || t || ' limit 1'), 2), 'ok')
  from unnest(array['ta_leagues','ta_matches','ta_teams','ta_team_aliases','ta_goal_events','ta_meta','ta_odds_hist','ta_sync_runs']) t;
select pg_temp.atteso(r || ' non ' || c || ' ' || t, pg_temp.prova(r, null, case c when 'svuota' then 'truncate public.' || t || ' cascade' else 'delete from public.' || t end), '42501')
  from unnest(array['ta_leagues','ta_matches','ta_meta','ta_admins','ta_alerts_sent']) t, unnest(array['anon','authenticated']) r, unnest(array['svuota','cancella']) c;

-- dati personali: l'anonimo non arriva nemmeno alla tabella, ogni account vede e scrive solo il suo
select pg_temp.atteso('anonimo non legge ' || t, pg_temp.prova('anon', null, 'select 1 from public.' || t), '42501')
  from unnest(array['ta_user_data','ta_push_subs','ta_alerts_sent','ta_admins']) t;
select pg_temp.atteso('A scrive un trade', pg_temp.prova('authenticated', :A, 'insert into public.ta_user_data(user_id,kind,key,value) values (auth.uid(),''trade'',''1'',''{}'')'), 'ok 1');
select pg_temp.atteso('A lo riscrive (come fa l''app)', pg_temp.prova('authenticated', :A, 'insert into public.ta_user_data(user_id,kind,key,value) values (auth.uid(),''trade'',''1'',''{"s":5}'') on conflict (user_id,kind,key) do update set value=excluded.value'), 'ok 1');
select pg_temp.atteso('A lo lascia com''era (ripristino)', pg_temp.prova('authenticated', :A, 'insert into public.ta_user_data(user_id,kind,key,value) values (auth.uid(),''trade'',''1'',''{"s":9}'') on conflict (user_id,kind,key) do nothing'), 'ok 0');
select pg_temp.atteso('A legge il suo', pg_temp.prova('authenticated', :A, 'select 1 from public.ta_user_data where value->>''s'' = ''5'''), 'ok 1');
select pg_temp.atteso('B non vede A', pg_temp.prova('authenticated', :B, 'select 1 from public.ta_user_data'), 'ok 0');
select pg_temp.atteso('B non cancella A', pg_temp.prova('authenticated', :B, 'delete from public.ta_user_data'), 'ok 0');
select pg_temp.atteso('B non scrive per A', pg_temp.prova('authenticated', :B, 'insert into public.ta_user_data(user_id,kind,key,value) values (''00000000-0000-0000-0000-00000000000a'',''trade'',''2'',''{}'')'), '42501');
select pg_temp.atteso('nessun account svuota la tabella', pg_temp.prova('authenticated', :A, 'truncate public.ta_user_data'), '42501');

-- notifiche: servizi dei browser sì, altri indirizzi no
select pg_temp.atteso('notifiche ' || left(e, 60), pg_temp.prova('authenticated', :A, format('insert into public.ta_push_subs(endpoint,user_id,p256dh,auth,device) values (%L,auth.uid(),''k'',''a'',''Prova'')', e)), v)
  from (values ('https://fcm.googleapis.com/fcm/send/x:1','ok 1'), ('https://jmt17.google.com/fcm/send/x','ok 1'), ('https://updates.push.services.mozilla.com/wpush/v2/x','ok 1'),
    ('https://web.push.apple.com/x','ok 1'), ('https://wns2-par02p.notify.windows.com/w/?token=x','ok 1'),
    ('http://fcm.googleapis.com/x','23514'), ('https://example.com/x','23514'), ('https://fcm.googleapis.com.example.com/x','23514'), ('https://fcm.googleapis.com@example.com/x','23514'),
    ('https://example.com/?https://fcm.googleapis.com/','23514'), ('https://fcm.googleapis.com:8443/x','23514'), ('https://localhost/x','23514'), ('https://docs.google.com/x','23514'),
    ('https://fcm.googleapis.com/' || repeat('x', 1000),'23514')) x(e, v);
delete from public.ta_push_subs;
insert into public.ta_push_subs(endpoint,user_id,p256dh,auth,created_at) values ('https://fcm.googleapis.com/b', :B, 'k', 'a', '2020-01-01');
select pg_temp.atteso('A aggiunge 15 dispositivi', pg_temp.prova('authenticated', :A, 'insert into public.ta_push_subs(endpoint,user_id,p256dh,auth,created_at) select ''https://fcm.googleapis.com/'' || g, auth.uid(), ''k'', ''a'', now() - g * interval ''1 day'' from generate_series(1,15) g'), 'ok 15');
select pg_temp.atteso('restano i 10 più recenti di A e quello di B', (select string_agg(replace(endpoint,'https://fcm.googleapis.com/',''), ',' order by created_at desc) from public.ta_push_subs), '1,2,3,4,5,6,7,8,9,10,b');

-- tetto ai dati
select pg_temp.atteso('fino a 20.000 elementi', pg_temp.prova('authenticated', :A, 'insert into public.ta_user_data(user_id,kind,key,value) select auth.uid(),''quote'',g::text,''{}'' from generate_series(1,19999) g'), 'ok 19999');
select pg_temp.atteso('il 20.001 no', pg_temp.prova('authenticated', :A, 'insert into public.ta_user_data(user_id,kind,key,value) values (auth.uid(),''quote'',''x'',''{}'')'), 'P0001');
select pg_temp.atteso('ma si può ancora modificare', pg_temp.prova('authenticated', :A, 'update public.ta_user_data set value=''{"a":1}'' where key=''5'''), 'ok 1');
select pg_temp.atteso('e cancellare', pg_temp.prova('authenticated', :A, 'delete from public.ta_user_data where kind=''quote'''), 'ok 19999');
select pg_temp.atteso('oltre 20 MB no', pg_temp.prova('authenticated', :A, 'insert into public.ta_user_data(user_id,kind,key,value) select auth.uid(),''quote'',g::text, to_jsonb((select string_agg(md5(g||''-''||i), '''') from generate_series(1,6000) i)) from generate_series(1,115) g'), 'P0001');
select pg_temp.atteso('il pieno di A non tocca B', pg_temp.prova('authenticated', :B, 'insert into public.ta_user_data(user_id,kind,key,value) values (auth.uid(),''trade'',''1'',''{}'')'), 'ok 1');

-- il server lavora come prima
select pg_temp.atteso('il server scrive ' || t, left(pg_temp.prova('service_role', null, 'update public.' || t || ' set ' || c || '=' || c), 2), 'ok')
  from (values ('ta_matches','id'), ('ta_meta','key'), ('ta_user_data','value'), ('ta_push_subs','auth'), ('ta_alerts_sent','user_id')) x(t, c);
