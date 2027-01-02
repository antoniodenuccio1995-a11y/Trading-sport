-- Prove della copia automatica (20270102180000_ta_copia_notturna.sql) con account inventati. Si lancia con tools/sql/run.sh.
-- Tutto in una transazione annullata alla fine; si ferma al primo errore.
begin;
\o /dev/null
\set A '''00000000-0000-0000-0000-0000000000ca'''
\set B '''00000000-0000-0000-0000-0000000000cb'''
create function pg_temp.atteso(cosa text, avuto text, voluto text) returns text language plpgsql as $$
begin if avuto is distinct from voluto then raise exception '%: atteso %, avuto %', cosa, voluto, avuto; end if; return 'ok  ' || cosa; end $$;
create function pg_temp.prova(p_role text, p_uid text, p_sql text) returns text language plpgsql as $$
declare n bigint; r text;
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid, ''), true);
  execute format('set local role %I', p_role);
  begin execute p_sql; get diagnostics n = row_count; r := 'ok ' || n; exception when others then r := sqlstate; end;
  reset role;
  return r;
end $$;
create function pg_temp.giorni(p_uid text) returns text language sql as $$
  select coalesce(string_agg(to_char(day, 'DD/MM'), ' ' order by day desc), '') from public.ta_user_backup where user_id = p_uid::uuid $$;
delete from public.ta_user_data; delete from public.ta_user_backup;
insert into auth.users(id) values (:A), (:B);
insert into public.ta_user_data(user_id, kind, key, value) values
  (:A, 'trade', '1', '{"id":1,"s":10.5,"q":2.50,"m":"Città – Über"}'), (:A, 'trade', '2', '{"id":2,"n":null,"v":[1,{"a":true}]}'), (:A, 'quote', 'match:9', '{"snaps":[]}'),
  (:A, 'alert', 'xg', '{"m":{}}'), (:A, 'settings', 'copia', '{"at":"x"}'), (:B, 'trade', '1', '{"id":1,"s":99}');
create temp table originale as select user_id, kind, key, value from public.ta_user_data where not (kind = 'alert' and key = 'xg') and not (kind = 'settings' and key = 'copia');
\o
select pg_temp.atteso('prima sera: una copia per account', public.ta_backup_run('2027-01-04')::text, '2');
select pg_temp.atteso('la copia è identica ai dati, account per account', (select count(*)::text from (
    (table originale except select b.user_id, r.* from public.ta_user_backup b, jsonb_to_recordset(b.data) r(kind text, key text, value jsonb))
    union all (select b.user_id, r.* from public.ta_user_backup b, jsonb_to_recordset(b.data) r(kind text, key text, value jsonb) except table originale)) d), '0');
select pg_temp.atteso('conta gli elementi, senza quelli che si ricalcolano', (select items::text from public.ta_user_backup where user_id = :A), '3');
select pg_temp.atteso('niente di nuovo: nessuna copia', public.ta_backup_run('2027-01-05')::text, '0');
update public.ta_user_data set value = '{"m":{"1":2}}' where key = 'xg';
select pg_temp.atteso('nemmeno se cambiano solo i gol attesi', public.ta_backup_run('2027-01-05')::text, '0');
update public.ta_user_data set value = value || '{"s":20}' where user_id = :A and key = '1';
select pg_temp.atteso('cambia un trade: copia solo di quell''account', public.ta_backup_run('2027-01-05')::text, '1');
select pg_temp.atteso('e quella di ieri resta com''era', (select r->'value'->>'s' from public.ta_user_backup, jsonb_array_elements(data) r where user_id = :A and day = '2027-01-04' and r->>'kind' = 'trade' and r->>'key' = '1'), '10.5');
update public.ta_user_data set value = value || '{"s":30}' where user_id = :A and key = '1';
select pg_temp.atteso('due giri lo stesso giorno: vale il primo', public.ta_backup_run('2027-01-05')::text, '0');

-- permessi
select pg_temp.atteso('A legge solo le sue', pg_temp.prova('authenticated', :A, 'select 1 from public.ta_user_backup'), 'ok 2');
select pg_temp.atteso('B solo la sua', pg_temp.prova('authenticated', :B, 'select 1 from public.ta_user_backup'), 'ok 1');
select pg_temp.atteso('senza accesso niente', pg_temp.prova('anon', null, 'select 1 from public.ta_user_backup'), '42501');
select pg_temp.atteso('dall''app non si può: ' || c, pg_temp.prova('authenticated', :A, c), '42501') from unnest(array[
  'delete from public.ta_user_backup', 'update public.ta_user_backup set items = 0', 'truncate public.ta_user_backup',
  'insert into public.ta_user_backup values (auth.uid(), current_date, 0, ''[]'')', 'select public.ta_backup_run()']) c;

-- quante se ne tengono: cento giorni di modifiche
do $$ begin for i in 0..99 loop
  update public.ta_user_data set value = value || jsonb_build_object('s', i) where user_id = '00000000-0000-0000-0000-0000000000ca' and key = '1';
  perform public.ta_backup_run(date '2027-01-06' + i);
end loop; end $$;
select pg_temp.atteso('ultimi 7 giorni e l''ultima di ogni settimana', pg_temp.giorni(:A), '15/04 14/04 13/04 12/04 11/04 10/04 09/04 04/04 28/03 21/03');
select pg_temp.atteso('chi non cambia niente tiene la sua, anche vecchia', pg_temp.giorni(:B), '04/01');
do $$ begin for i in 100..102 loop
  update public.ta_user_data set value = value || jsonb_build_object('s', i) where user_id = '00000000-0000-0000-0000-0000000000ca' and key = '1';
  perform public.ta_backup_run(date '2027-01-06' + i);
end loop; end $$;
select pg_temp.atteso('di domenica sono al massimo: 11', (select count(*)::text from public.ta_user_backup where user_id = :A), '11');

-- account svuotato: le copie buone restano
create temp table prima as select * from public.ta_user_backup;
delete from public.ta_user_data where user_id = :A;
do $$ begin for i in 0..59 loop perform public.ta_backup_run(date '2027-04-19' + i); end loop; end $$;
select pg_temp.atteso('account svuotato da due mesi: copie ancora tutte lì', (select count(*)::text from (table prima except table public.ta_user_backup) d), '0');

-- tetto di spazio: dati che non si comprimono, circa 12 MB a copia
insert into public.ta_user_data(user_id, kind, key, value)
  select :A, 'quote', g::text, to_jsonb((select string_agg(md5(random()::text), '') from generate_series(1, 3000))) from generate_series(1, 120) g;
do $$ begin for i in 0..4 loop
  insert into public.ta_user_data(user_id, kind, key, value) values ('00000000-0000-0000-0000-0000000000ca', 'trade', 't' || i, '{}');
  perform public.ta_backup_run(date '2027-07-01' + i);
end loop; end $$;
select pg_temp.atteso('account pesante: meno copie, mai oltre 30 MB, l''ultima sempre', (select (sum(pg_column_size(data)) <= 30 * 1048576 and count(*) >= 2 and max(day) = '2027-07-05')::text from public.ta_user_backup where user_id = :A), 'true');

-- se si ferma, arriva l'avviso
select pg_temp.atteso('copia fatta: nessun avviso', (select count(*)::text from public.ta_guasti() where codice = 'copia'), '0');
update public.ta_meta set updated_at = now() - interval '31 hours' where key = 'backup';
select pg_temp.atteso('ferma da 31 ore: avviso', (select cosa from public.ta_guasti() where codice = 'copia'), 'la copia automatica dei tuoi dati non riesce');
delete from public.ta_meta where key = 'backup';
select pg_temp.atteso('mai accesa: nessun avviso', (select count(*)::text from public.ta_guasti() where codice = 'copia'), '0');

delete from auth.users where id = :A;
select pg_temp.atteso('account eliminato: via anche le sue copie', pg_temp.giorni(:A), '');
rollback;
