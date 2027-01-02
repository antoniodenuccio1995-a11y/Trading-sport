-- Prove di ta_ingest e ta_snapshot con partite inventate. Si lancia con tools/sql/run.sh.
-- Orari in UTC: una partita delle 15:30 in Germania d'inverno è alle 14:30.
create temp table prova(nome text, ok boolean);
create function pg_temp.carica(lega text, fonte text, tipo text, riga jsonb) returns int language sql as $$
  select (public.ta_ingest(lega, '2026/27', fonte, tipo, jsonb_build_array(riga))->>'updated')::int $$;
create function pg_temp.partita(p_casa text) returns public.ta_matches language sql as $$
  select m.* from public.ta_matches m join public.ta_teams t on t.id = m.home_id where t.name = p_casa $$;

-- 1. due fonti che non vanno d'accordo (orario e cartellini), due giri di seguito
do $$
declare
  cal jsonb := '{"home":"Aaa","away":"Bbb","match_date":"2026-11-14","kickoff":"2026-11-14T14:30:00Z"}';
  om  jsonb := '{"home":"Aaa","away":"Bbb","match_date":"2026-11-14","kickoff":"2026-11-14T13:30:00Z","fthg":2,"ftag":1,"ye_h":5,"ye_a":1,"co_h":9,"co_a":3,"goal_min":"10h,20a,30h"}';
  fd  jsonb := '{"home":"Aaa","away":"Bbb","match_date":"2026-11-14","kickoff":"2026-11-14T14:30:00Z","fthg":2,"ftag":1,"ye_h":4,"ye_a":1,"c_h":1.9}';
  m public.ta_matches; n int;
begin
  perform pg_temp.carica('D1', 'om', 'fixtures', cal);
  perform pg_temp.carica('D1', 'om', 'results', om);
  m := pg_temp.partita('Aaa');
  insert into prova values ('prima di football-data resta l''ora del calendario', m.kickoff = '2026-11-14T14:30:00Z');
  perform pg_temp.carica('D1', 'fd', 'results', fd);
  perform pg_temp.carica('D1', 'om', 'results', om);
  m := pg_temp.partita('Aaa');
  insert into prova values
    ('orario di football-data', m.kickoff = '2026-11-14T14:30:00Z'),
    ('football-data vince dove le fonti non vanno d''accordo', m.ye_h = 4),
    ('Open Matchday riempie i campi che mancano', m.co_h = 9 and m.co_a = 3),
    ('i minuti dei gol di Open Matchday restano', m.goal_min = '10h,20a,30h'),
    ('le quote restano', m.c_h = 1.9);
  n := pg_temp.carica('D1', 'fd', 'results', fd) + pg_temp.carica('D1', 'om', 'results', om);
  insert into prova values ('secondo giro senza novità: nessuna riga riscritta', n = 0);
end $$;

-- 2. una partita già salvata con l'ora sbagliata si corregge da sola
do $$
declare
  om jsonb := '{"home":"Ccc","away":"Ddd","match_date":"2026-11-15","kickoff":"2026-11-15T13:30:00Z","fthg":0,"ftag":0}';
  fd jsonb := '{"home":"Ccc","away":"Ddd","match_date":"2026-11-15","kickoff":"2026-11-15T14:30:00Z","fthg":0,"ftag":0}';
begin
  perform pg_temp.carica('D1', 'fd', 'results', fd);
  update public.ta_matches set kickoff = '2026-11-15T13:30:00Z', src_result = 'fd+om' where id = (pg_temp.partita('Ccc')).id;
  perform pg_temp.carica('D1', 'fd', 'results', fd);
  perform pg_temp.carica('D1', 'om', 'results', om);
  insert into prova values ('ora sbagliata già in archivio: corretta al primo giro', (pg_temp.partita('Ccc')).kickoff = '2026-11-15T14:30:00Z');
end $$;

-- 3. campionato senza football-data (Croazia): l'ora del calendario è provvisoria, vale quella del risultato
do $$
begin
  perform pg_temp.carica('CRO', 'om', 'fixtures', '{"home":"Eee","away":"Fff","match_date":"2026-11-21","kickoff":"2026-11-21T16:00:00Z"}');
  perform pg_temp.carica('CRO', 'om', 'results', '{"home":"Eee","away":"Fff","match_date":"2026-11-21","kickoff":"2026-11-21T15:00:00Z","fthg":1,"ftag":0}');
  insert into prova values ('senza football-data vale l''ora del risultato', (pg_temp.partita('Eee')).kickoff = '2026-11-21T15:00:00Z');
end $$;

-- 4. file scaricati dall'app
do $$
declare s jsonb := public.ta_snapshot('2026/27')::jsonb;
begin
  insert into prova values
    ('le quote Pinnacle non vanno nei file dell''app', not s::text ~ '"(ph|pd|pa|po|pu|pch|pcd|pca|pco|pcu)":'),
    ('le altre quote ci sono', s::text ~ '"ch":' and s::text ~ '"bh":');
end $$;

select case when ok then 'ok    ' else 'ERRORE' end as esito, nome from prova;
do $$ begin if exists (select 1 from prova where ok is not true) then raise exception 'prove non superate'; end if; end $$;
