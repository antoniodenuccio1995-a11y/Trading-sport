-- Prove degli avvisi sui guasti dei dati, con partite inventate. Si lancia con tools/sql/run.sh.
-- Si parte da una situazione sana, poi si rompe una cosa per volta (ogni prova torna indietro da sola).
-- Tutto in una transazione annullata alla fine: le altre prove trovano il database com'era.
begin;
\o /dev/null
create temp table prova(nome text, ok boolean);
create table public.posta(body jsonb);
create or replace function net.http_post(url text, body jsonb default null, params jsonb default null, headers jsonb default null, timeout_milliseconds int default 1)
  returns bigint language sql as 'insert into public.posta values (body) returning 1::bigint';
truncate public.ta_matches, public.ta_sync_runs cascade;
insert into vault.decrypted_secrets values ('ta_sync_token', 'prova');
update public.ta_leagues set active = code in ('D1', 'I1');
insert into public.ta_teams(country, name) select c, 'Sq' || i from unnest(array['GER', 'ITA']) c, generate_series(1, 8) i;

create function pg_temp.sq(p_paese text, p_n int) returns int language sql as $$ select id from public.ta_teams where country = p_paese and name = 'Sq' || p_n $$;
create function pg_temp.partita(p_lega text, p_casa int, p_fuori int, p_giorni int, p_giocata boolean) returns bigint language sql as $$
  insert into public.ta_matches(league, season, match_date, kickoff, home_id, away_id, status, fthg, ftag)
  select p_lega, '2026/27', current_date + p_giorni, now() + p_giorni * interval '1 day', pg_temp.sq(l.country, p_casa), pg_temp.sq(l.country, p_fuori),
         case when p_giocata then 'finished' else 'scheduled' end, case when p_giocata then 1 end, case when p_giocata then 0 end
    from public.ta_leagues l where l.code = p_lega returning id $$;
create function pg_temp.giro(p_lega text, p_fonte text, p_tipo text, p_ore numeric, p_ok boolean, p_msg text default null) returns void language sql as $$
  insert into public.ta_sync_runs(league, season, source, kind, ok, message, at) values (p_lega, '2026/27', p_fonte, p_tipo, p_ok, p_msg, now() - p_ore * interval '1 hour') $$;
create function pg_temp.guasti() returns text language sql as $$ select coalesce(string_agg(codice, ',' order by codice), '') from public.ta_guasti() $$;
-- cambia i dati, legge i guasti e annulla il cambiamento
create function pg_temp.se(p_nome text, p_sql text, p_attesi text) returns void language plpgsql as $$
declare v text;
begin
  begin
    execute p_sql; v := pg_temp.guasti();
    raise exception using errcode = 'P0099';
  exception when sqlstate 'P0099' then null; end;
  insert into prova values (p_nome || case when v = p_attesi then '' else ' [trovati: ' || v || ']' end, v = p_attesi);
end $$;

select pg_temp.giro(l, f, t, ore, true) from unnest(array['D1', 'I1']) l, (values ('fd', 'results'), ('om', 'results'), ('om', 'fixtures'), ('fd', 'fixtures')) x(f, t), unnest(array[2, 13, 24]) ore;
select pg_temp.partita(l, 1, 2, -3, true), pg_temp.partita(l, 3, 4, -3, true), pg_temp.partita(l, 2, 1, 3, false) from unnest(array['D1', 'I1']) l;
insert into public.ta_meta(key, value, updated_at) values ('published', '{}', now()) on conflict (key) do update set updated_at = now();

insert into prova select 'tutto a posto: nessun avviso', pg_temp.guasti() = '';
select pg_temp.se('un errore solo non è un guasto', $$select pg_temp.giro('D1', 'fd', 'results', 1, false, 'HTTP 504')$$, '');
select pg_temp.se('due errori di fila sì', $$select pg_temp.giro('D1', 'fd', 'results', o, false, 'HTTP 504') from unnest(array[1, 0.5]) o$$, 'fonte:fd:D1');
select pg_temp.se('errore superato: a posto', $$select pg_temp.giro('D1', 'fd', 'results', o, o = 0.2, 'HTTP 504') from unnest(array[1, 0.5, 0.2]) o$$, '');
select pg_temp.se('fonte ferma da oltre 30 ore', $$delete from public.ta_sync_runs where league = 'I1' and source = 'om' and kind = 'results'; select pg_temp.giro('I1', 'om', 'results', 31, true)$$, 'fonte:om:I1');
select pg_temp.se('fonte ferma ma campionato in pausa', $$delete from public.ta_sync_runs where league = 'I1' and source = 'om'; select pg_temp.giro('I1', 'om', 'results', 31, true);
  update public.ta_matches set match_date = match_date - 40 where league = 'I1'$$, '');
select pg_temp.se('nomi cambiati, subito', $$select pg_temp.giro('D1', 'om', 'results', 1, false, '3 righe scartate, nomi di squadra mai visti: RB Sq1')$$, 'nomi:om:D1');
select pg_temp.se('ESPN: tre errori', $$select pg_temp.giro('D1', 'espn', 'results', o, false, 'HTTP 500') from unnest(array[1, 12, 23]) o$$, 'espn:D1');
select pg_temp.se('risultati che non arrivano', $$delete from public.ta_matches where league = 'D1'; select pg_temp.partita('D1', i, i + 4, -3, false) from generate_series(1, 3) i$$, 'risultati:D1');
select pg_temp.se('tre rinvii con le altre giocate: a posto', $$select pg_temp.partita('D1', i, i + 2, -3, false) from unnest(array[5, 6]) i; select pg_temp.partita('D1', 7, 8, -4, false)$$, '');
select pg_temp.se('partite doppie', $$select pg_temp.partita('D1', 1, 5, -3, true)$$, 'doppie:D1');
select pg_temp.se('quote ferme', $$update public.ta_sync_runs set at = at - interval '30 hours' where source = 'fd' and kind = 'fixtures'$$, 'quote');
select pg_temp.se('dati non pubblicati', $$update public.ta_meta set updated_at = now() - interval '31 hours' where key = 'published'$$, 'pubblicazione');
select pg_temp.se('diretta ferma', $$update public.ta_matches set match_date = (now() - interval '20 hours')::date, kickoff = now() - interval '20 hours' where status = 'finished'$$, 'diretta');
select pg_temp.se('diretta seguita', $$update public.ta_matches set match_date = (now() - interval '20 hours')::date, kickoff = now() - interval '20 hours' where status = 'finished';
  insert into public.ta_live_log(match_id, p, m5, min, h, a) select id, 1, 0, 1, 0, 0 from public.ta_matches where status = 'finished'$$, '');

-- le notifiche: una sola per guasto, e di nuovo se torna dopo essere finito
do $$
declare n1 int; n2 int; n3 int; n4 int;
begin
  n1 := public.ta_guasti_tick();
  perform pg_temp.giro('D1', 'om', 'results', 1, false, '3 righe scartate, nomi di squadra mai visti: RB Sq1');
  update public.ta_meta set updated_at = now() - interval '31 hours' where key = 'published';
  n2 := public.ta_guasti_tick(); n3 := public.ta_guasti_tick();
  insert into prova values ('tutto a posto: nessuna notifica', n1 = 0), ('due guasti nuovi, una notifica', n2 = 2 and (select count(*) from public.posta) = 1),
    ('guasto già avvisato: silenzio', n3 = 0),
    ('testo leggibile', (select body->>'text' from public.posta) = E'I dati nuovi non arrivano all''app.\nOpen Matchday ha cambiato i nomi delle squadre: Bundesliga.');
  update public.ta_meta set updated_at = now() where key = 'published';
  perform public.ta_guasti_tick();
  insert into prova values ('guasto finito: chiuso', (select count(*) from public.ta_guasti_log where fine is null) = 1);
  update public.ta_meta set updated_at = now() - interval '31 hours' where key = 'published';
  n4 := public.ta_guasti_tick();
  insert into prova values ('guasto tornato: nuova notifica', n4 = 1 and (select count(*) from public.posta) = 2);
end $$;
insert into prova select 'chi usa l''app non legge i guasti', not has_table_privilege('anon', 'public.ta_guasti_log', 'select') and not has_table_privilege('authenticated', 'public.ta_guasti_log', 'select')
  and not has_function_privilege('anon', 'public.ta_guasti_tick()', 'execute') and not has_function_privilege('authenticated', 'public.ta_guasti(timestamptz)', 'execute');

\o
select case when ok then 'ok' else 'ERRORE' end, nome from prova;
do $$ begin if exists (select 1 from prova where not ok) then raise exception 'prove dei guasti non passate'; end if; end $$;
rollback;
