-- Diretta (1.24): ogni minuto, solo se c'è una partita in corso o in partenza in un campionato con fonte ESPN,
-- la Edge Function scrive v1/live.json (punteggio, minuto, gol, espulsioni, tiri). Nessun dato personale.
create index if not exists ta_matches_kickoff_idx on public.ta_matches (kickoff);

create or replace function public.ta_live_due() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.ta_matches m join public.ta_leagues l on l.code = m.league
    where l.active and l.espn_slug is not null
      and m.kickoff between now() - interval '150 minutes' and now() + interval '10 minutes'
  );
$$;
revoke all on function public.ta_live_due() from public, anon, authenticated;

create or replace function public.ta_live_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.ta_live_due() then
    perform public.ta_call_sync('{"mode":"live"}'::jsonb);
  end if;
end;
$$;
revoke all on function public.ta_live_tick() from public, anon, authenticated;

select cron.schedule('ta-live', '* * * * *', $$select public.ta_live_tick()$$);
