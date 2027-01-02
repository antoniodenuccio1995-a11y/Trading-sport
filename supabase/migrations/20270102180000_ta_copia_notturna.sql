-- Copia automatica dei dati personali: ogni notte, dentro il database, una copia per account (solo se qualcosa è cambiato).
-- Protegge da cancellazioni ed errori nell'app, non dalla perdita dell'intero progetto: la copia scaricata resta necessaria.
-- Si ripristina dall'app (Impostazioni → Account), con la stessa anteprima della copia da file. Nessuno la può cambiare dall'app.

create table if not exists public.ta_user_backup (
  user_id uuid not null references auth.users(id) on delete cascade,
  day     date not null,
  items   int  not null,
  data    jsonb not null, -- [{kind, key, value}, …]
  primary key (user_id, day)
);
alter table public.ta_user_backup enable row level security;
revoke all on public.ta_user_backup from anon, authenticated;
grant select on public.ta_user_backup to authenticated;
drop policy if exists ta_user_backup_read on public.ta_user_backup;
create policy ta_user_backup_read on public.ta_user_backup for select to authenticated using (user_id = (select auth.uid()));

-- Un giro: copia chi è cambiato, poi tiene le ultime 7 copie e l'ultima di ognuna delle ultime 5 settimane (al massimo 11).
-- Un account svuotato non produce copie, quindi non spinge fuori quelle buone. Restituisce quante copie ha fatto.
create or replace function public.ta_backup_run(p_day date default (now() at time zone 'Europe/Rome')::date) returns integer
language plpgsql set search_path = '' as $$
declare v_n int;
begin
  -- a database quasi pieno meglio saltare: ta_guasti avvisa già dello spazio, e dopo 30 ore anche della copia
  if pg_database_size(current_database()) > 450 * 1048576::bigint then return -1; end if;

  insert into public.ta_user_backup(user_id, day, items, data)
  select o.user_id, p_day, o.items, o.data
    from (select d.user_id, count(*)::int as items,
                 jsonb_agg(jsonb_build_object('kind', d.kind, 'key', d.key, 'value', d.value) order by d.kind, d.key) as data
            from public.ta_user_data d
           -- come nella copia da file: i gol attesi si ricalcolano da soli, la data dell'ultima copia non è un dato
           where not (d.kind = 'alert' and d.key = 'xg') and not (d.kind = 'settings' and d.key = 'copia')
           group by d.user_id
          having sum(octet_length(d.value::text)) <= 50 * 1048576) o
   where o.data is distinct from (select b.data from public.ta_user_backup b where b.user_id = o.user_id order by b.day desc limit 1)
  on conflict do nothing;
  get diagnostics v_n = row_count;

  delete from public.ta_user_backup b using (
    select x.user_id, x.day,
           row_number() over (partition by x.user_id order by x.day desc) as n,
           row_number() over (partition by x.user_id, date_trunc('week', x.day::timestamp) order by x.day desc) as nella_settimana,
           dense_rank() over (partition by x.user_id order by date_trunc('week', x.day::timestamp) desc) as settimana,
           sum(pg_column_size(x.data)) over (partition by x.user_id order by x.day desc) as peso
      from public.ta_user_backup x) k
   where b.user_id = k.user_id and b.day = k.day and k.n > 1
     and (k.n > 7 and not (k.nella_settimana = 1 and k.settimana <= 5) or k.peso > 30 * 1048576);

  insert into public.ta_meta(key, value, updated_at) values ('backup', '{}', now())
  on conflict (key) do update set updated_at = excluded.updated_at;
  return v_n;
end $$;
revoke all on function public.ta_backup_run(date) from public, anon, authenticated;

-- Avvisi sui guasti: come prima, più la copia automatica ferma da oltre 30 ore (ultima riga).
create or replace function public.ta_guasti(p_ora timestamptz default now())
returns table(codice text, cosa text, dove text)
language sql stable set search_path = '' as $$
  with giri as (
    select r.*, row_number() over (partition by r.league, r.source, r.kind order by r.at desc) as n
      from public.ta_sync_runs r
     where r.at between p_ora - interval '30 days' and p_ora
       and (r.source = 'om' or r.source = 'fd' and r.kind = 'results')
  ), stato as (
    select g.league, g.source, g.kind, max(g.at) filter (where g.ok) as buono,
           count(*) filter (where g.n <= 2 and not g.ok) = 2 as due_errori,
           coalesce(bool_or(g.n = 1 and g.message like '%nomi di squadra mai visti%'), false) as nomi
      from giri g group by 1, 2, 3
  ), leghe as (
    -- le fonti possono tacere nelle pause: contano solo i campionati con partite nei dieci giorni intorno
    select l.*, exists (select 1 from public.ta_matches m where m.league = l.code
                         and m.match_date between p_ora::date - 10 and p_ora::date + 10) as in_corso
      from public.ta_leagues l where l.active
  ), recenti as (
    select m.league, m.status, m.match_date, m.kickoff,
           exists (select 1 from public.ta_live_log g where g.match_id = m.id) as seguita
      from public.ta_matches m where m.match_date between p_ora::date - 6 and p_ora::date
  )
  select distinct 'nomi:' || s.source || ':' || l.code,
         case s.source when 'om' then 'Open Matchday' else 'football-data' end || ' ha cambiato i nomi delle squadre', l.name
    from stato s join leghe l on l.code = s.league where s.nomi
  union all
  select distinct 'fonte:' || s.source || ':' || l.code,
         case s.source when 'om' then 'Open Matchday' else 'football-data' end || ' non si aggiorna', l.name
    from stato s join leghe l on l.code = s.league
   where not s.nomi and (s.due_errori or l.in_corso and coalesce(s.buono, '-infinity') < p_ora - interval '30 hours')
  union all
  -- ESPN scrive solo gli errori: tre giri su tre falliti
  select 'espn:' || l.code, 'ESPN non risponde', l.name
    from public.ta_sync_runs r join leghe l on l.code = r.league
   where r.source = 'espn' and not r.ok and r.at between p_ora - interval '30 hours' and p_ora
   group by l.code, l.name having count(*) >= 3
  union all
  -- i file arrivano ma i risultati no
  select 'risultati:' || l.code, 'i risultati non arrivano', l.name
    from recenti r join leghe l on l.code = r.league where r.match_date <= p_ora::date - 2
   group by l.code, l.name having count(*) filter (where r.status = 'scheduled') >= 3 and count(*) filter (where r.status = 'finished') = 0
  union all
  select 'doppie:' || l.code, 'una squadra risulta in campo due volte lo stesso giorno', l.name
    from leghe l
   where exists (select 1 from public.ta_matches m, unnest(array[m.home_id, m.away_id]) t
                  where m.league = l.code and m.match_date > p_ora::date - 300 group by t, m.match_date having count(*) > 1)
  union all
  select 'quote', 'le quote non si aggiornano', null
   where exists (select 1 from public.ta_matches m join leghe l on l.code = m.league
                  where l.fd_code is not null and m.status = 'scheduled' and m.match_date between p_ora::date and p_ora::date + 5)
     and not exists (select 1 from public.ta_sync_runs r where r.source = 'fd' and r.kind = 'fixtures' and r.ok
                      and r.at between p_ora - interval '30 hours' and p_ora)
  union all
  select 'pubblicazione', 'i dati nuovi non arrivano all''app', null
   where not exists (select 1 from public.ta_meta where key = 'published' and updated_at > p_ora - interval '30 hours')
  union all
  select 'diretta', 'la diretta non ha seguito le ultime partite', null
    from recenti r join leghe l on l.code = r.league
   where l.espn_slug is not null and r.status = 'finished' and r.kickoff between p_ora - interval '30 hours' and p_ora - interval '3 hours'
  having count(*) >= 3 and count(*) filter (where r.seguita) * 2 < count(*)
  union all
  -- il piano gratuito si ferma a 500 MB: oltre, il database diventa di sola lettura
  select 'spazio', 'il database è quasi pieno (limite 500 MB)', null where pg_database_size(current_database()) > 400 * 1048576::bigint
  union all
  select 'copia', 'la copia automatica dei tuoi dati non riesce', null
   where exists (select 1 from public.ta_meta where key = 'backup' and updated_at < p_ora - interval '30 hours');
$$;
revoke all on function public.ta_guasti(timestamptz) from public, anon, authenticated;

-- la prima copia subito, poi ogni notte alle 2:40 UTC: prima delle pulizie delle 3:15, 3:25 e 3:35
select public.ta_backup_run();
select cron.schedule('ta-backup', '40 2 * * *', $$select public.ta_backup_run()$$);
