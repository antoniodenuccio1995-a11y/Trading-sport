-- La data vera dei dati: a che ora hanno risposto le fonti, non a che ora è stato pubblicato l'indice.
-- ta-sync la mette nel manifest a ogni pubblicazione; l'app la mostra in "Dati del …".
--   at    l'ora della risposta più vecchia dell'ultimo giro: tutto quello che non è in "late" è aggiornato almeno a quell'ora
--   late  campionato e fonte rimasti indietro, con l'ultima risposta buona (null = nessuna in 30 giorni):
--         l'ultimo tentativo è fallito, oppure il giro degli altri è passato e qui, a campionato in corso, non è arrivato niente
create or replace function public.ta_eta_dati(p_ora timestamptz default now()) returns jsonb
language sql stable set search_path = '' as $$
  with fonti as (
    select r.league, r.source, max(r.at) filter (where r.ok) as buono, max(r.at) as ultimo
      from public.ta_sync_runs r join public.ta_leagues l on l.code = r.league and l.active
     where r.kind = 'results' and r.source in ('fd', 'om') and r.at between p_ora - interval '30 days' and p_ora
     group by 1, 2
  ), giro as (
    -- la mediana: un campionato scaricato a mano da solo non fa sembrare indietro gli altri
    select percentile_disc(0.5) within group (order by buono) - interval '1 hour' as inizio from fonti
  ), stato as (
    select f.*, g.inizio, coalesce(f.buono < f.ultimo, true) or f.buono < g.inizio and exists (
             select 1 from public.ta_matches m where m.league = f.league and m.match_date between p_ora::date - 10 and p_ora::date + 10) as indietro
      from fonti f cross join giro g
  )
  select jsonb_build_object(
    'at', coalesce(min(buono) filter (where not indietro and buono >= inizio), max(buono)),
    'late', coalesce(jsonb_agg(jsonb_build_object('lg', league, 'src', source, 'at', buono) order by league, source) filter (where indietro), '[]'))
    from stato;
$$;
revoke all on function public.ta_eta_dati(timestamptz) from public, anon, authenticated;
grant execute on function public.ta_eta_dati(timestamptz) to service_role;
