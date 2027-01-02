-- Avvisi sui guasti dei dati: due volte al giorno si controlla che fonti, nomi, risultati, quote, diretta e spazio siano a posto.
-- Ogni guasto nuovo manda una notifica sola ai dispositivi del proprietario (ta_admins), tramite ta-alerts.
-- Nato dalle partite doppie di dicembre 2026, rimaste due settimane senza che nessuno se ne accorgesse.

-- Elenco dei guasti aperti al momento p_ora (di norma adesso; un'altra data serve per le prove).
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
  select 'spazio', 'il database è quasi pieno (limite 500 MB)', null where pg_database_size(current_database()) > 400 * 1048576::bigint;
$$;
revoke all on function public.ta_guasti(timestamptz) from public, anon, authenticated;

-- Storia dei guasti: una riga aperta (fine vuota) finché dura. La legge e la scrive solo il server.
create table if not exists public.ta_guasti_log (
  id     bigint generated always as identity primary key,
  codice text not null, cosa text not null, dove text,
  inizio timestamptz not null default now(), fine timestamptz
);
create unique index if not exists ta_guasti_log_aperti on public.ta_guasti_log (codice) where fine is null;
alter table public.ta_guasti_log enable row level security;
revoke all on public.ta_guasti_log from anon, authenticated;

-- Un giro: chiude i guasti finiti, apre quelli nuovi e li manda in una notifica sola. Restituisce quanti sono nuovi.
create or replace function public.ta_guasti_tick() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_token text; v_testo text; v_n int;
begin
  update public.ta_guasti_log l set fine = now()
   where l.fine is null and not exists (select 1 from public.ta_guasti() g where g.codice = l.codice);
  with nuovi as (
    insert into public.ta_guasti_log(codice, cosa, dove) select g.codice, g.cosa, g.dove from public.ta_guasti() g
    on conflict (codice) where fine is null do nothing returning cosa, dove
  ), righe as (
    select cosa, count(*) as n, count(dove) as posti, string_agg(dove, ', ' order by dove) as elenco from nuovi group by cosa
  )
  select string_agg(upper(left(cosa, 1)) || substr(cosa, 2) || case when posti = 0 then '' when posti <= 3 then ': ' || elenco
                    else ' in ' || posti || ' campionati' end || '.', E'\n' order by lower(cosa)), coalesce(sum(n), 0)
    into v_testo, v_n from righe;
  if v_testo is null then return 0; end if;
  select decrypted_secret into v_token from vault.decrypted_secrets where name = 'ta_sync_token';
  if v_token is null then raise exception 'token ta_sync_token mancante nel Vault'; end if;
  perform net.http_post(
    url := 'https://cqfxjvrpspvycocvxghv.supabase.co/functions/v1/ta-alerts',
    body := jsonb_build_object('mode', 'guasti', 'text', v_testo),
    headers := jsonb_build_object('content-type', 'application/json', 'x-ta-token', v_token),
    timeout_milliseconds := 30000);
  return v_n;
end $$;
revoke all on function public.ta_guasti_tick() from public, anon, authenticated;

-- dopo i giri delle 6:30 e delle 17:30 (in Italia 8:05 e 19:05 d'inverno, un'ora dopo d'estate): mai di notte
select cron.schedule('ta-guasti', '5 7,18 * * *', $$select public.ta_guasti_tick()$$);
