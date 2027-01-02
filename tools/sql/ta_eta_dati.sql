-- Prove della data vera dei dati, con giri inventati. Si lancia con tools/sql/run.sh.
-- Tutto in una transazione annullata alla fine: le altre prove trovano il database com'era.
begin;
\o /dev/null
create temp table prova(nome text, ok boolean);
truncate public.ta_matches, public.ta_sync_runs cascade;
update public.ta_leagues set active = code in ('D1', 'E0', 'I1');
insert into public.ta_teams(country, name) select country, 'Eta' || i from public.ta_leagues, generate_series(1, 2) i where code in ('D1', 'E0', 'I1');

create function pg_temp.giro(p_lega text, p_fonte text, p_ore numeric, p_ok boolean) returns void language sql as $$
  insert into public.ta_sync_runs(league, season, source, kind, ok, at) values (p_lega, '2026/27', p_fonte, 'results', p_ok, now() - p_ore * interval '1 hour') $$;
-- "at" e "late" scritti corti: ore fa | campionato:fonte:ore fa
create function pg_temp.eta() returns text language sql as $$
  select coalesce(round(extract(epoch from now() - (e ->> 'at')::timestamptz) / 3600, 1)::text, 'mai') || '|' ||
         coalesce((select string_agg((x ->> 'lg') || ':' || (x ->> 'src') || ':' || coalesce(round(extract(epoch from now() - (x ->> 'at')::timestamptz) / 3600, 1)::text, 'mai'), ',' order by n)
                     from jsonb_array_elements(e -> 'late') with ordinality a(x, n)), '')
    from public.ta_eta_dati() e $$;
create function pg_temp.se(p_nome text, p_sql text, p_attesa text) returns void language plpgsql as $$
declare v text;
begin
  begin
    execute p_sql; v := pg_temp.eta();
    raise exception using errcode = 'P0099';
  exception when sqlstate 'P0099' then null; end;
  insert into prova values (p_nome || case when v = p_attesa then '' else ' [trovato: ' || v || ']' end, v = p_attesa);
end $$;

-- due giri completi: 6,5 e 0,5 ore fa; la prima lega del giro risponde qualche minuto prima
select pg_temp.giro(l, f, ore + case l when 'D1' then 0.2 else 0 end, true) from unnest(array['D1', 'E0', 'I1']) l, unnest(array['fd', 'om']) f, unnest(array[6.5, 0.5]) ore;
insert into public.ta_matches(league, season, match_date, home_id, away_id, status)
  select l.code, '2026/27', current_date + 3, h.id, a.id, 'scheduled' from public.ta_leagues l
    join public.ta_teams h on h.country = l.country and h.name = 'Eta1' join public.ta_teams a on a.country = l.country and a.name = 'Eta2' where l.active;

select pg_temp.se('tutto a posto: l''ora del giro, dalla prima risposta', 'select 1', '0.7|');
select pg_temp.se('una fonte non risponde: gli altri restano freschi', $$delete from public.ta_sync_runs where league = 'E0' and source = 'fd' and at > now() - interval '1 hour'; select pg_temp.giro('E0', 'fd', 0.5, false)$$, '0.7|E0:fd:6.5');
select pg_temp.se('errore superato: a posto', $$select pg_temp.giro('E0', 'fd', 0.6, false)$$, '0.7|');
select pg_temp.se('giro saltato senza errore', $$delete from public.ta_sync_runs where league = 'I1' and at > now() - interval '1 hour'$$, '0.7|I1:fd:6.5,I1:om:6.5');
select pg_temp.se('campionato in pausa: non è indietro e non invecchia la data', $$delete from public.ta_sync_runs where league = 'I1' and at > now() - interval '1 hour'; delete from public.ta_matches where league = 'I1'$$, '0.7|');
select pg_temp.se('un campionato scaricato a mano non cambia la data', $$select pg_temp.giro('D1', f, 0.1, true) from unnest(array['fd', 'om']) f$$, '0.5|');
select pg_temp.se('un giro fallito per tutti: resta la data di prima', $$update public.ta_sync_runs set ok = false where at > now() - interval '1 hour'$$, '6.5|D1:fd:6.7,D1:om:6.7,E0:fd:6.5,E0:om:6.5,I1:fd:6.5,I1:om:6.5');
select pg_temp.se('tutto fermo senza errori: la data è vecchia', $$delete from public.ta_sync_runs where at > now() - interval '1 hour'$$, '6.7|');
select pg_temp.se('una fonte mai riuscita', $$delete from public.ta_sync_runs where league = 'E0' and source = 'om'; select pg_temp.giro('E0', 'om', 0.5, false)$$, '0.7|E0:om:mai');
select pg_temp.se('campionato spento: non conta', $$update public.ta_leagues set active = false where code = 'E0'; update public.ta_sync_runs set ok = false where league = 'E0'$$, '0.7|');
select pg_temp.se('nessun giro registrato', $$delete from public.ta_sync_runs$$, 'mai|');
insert into prova select 'i visitatori non la leggono', not has_function_privilege('anon', 'public.ta_eta_dati(timestamptz)', 'execute') and not has_function_privilege('authenticated', 'public.ta_eta_dati(timestamptz)', 'execute');
insert into prova select 'ta-sync la legge', has_function_privilege('service_role', 'public.ta_eta_dati(timestamptz)', 'execute');
\o
select case when ok then 'ok' else 'ERRORE' end, nome from prova;
do $$ begin if exists (select 1 from prova where ok is not true) then raise exception 'prove della data dei dati non passate'; end if; end $$;
rollback;
