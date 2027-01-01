-- 1.42 · Momentum: tiri, tiri in porta e angoli di una partita, una riga ogni 5 minuti, per il grafico della diretta.
-- ta_live_log resta chiusa: questa funzione ne dà solo i numeri pubblici di una partita per volta. Nessun dato personale.
create or replace function public.ta_live_series(p_match bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('p', l.p, 'm5', l.m5,
           'sh', jsonb_build_array(l.sh_h, l.sh_a), 'sot', jsonb_build_array(l.sot_h, l.sot_a), 'co', jsonb_build_array(l.co_h, l.co_a)) order by l.p, l.m5), '[]'::jsonb)
  from public.ta_live_log l where l.match_id = p_match
$$;
revoke all on function public.ta_live_series(bigint) from public;
grant execute on function public.ta_live_series(bigint) to anon, authenticated;
