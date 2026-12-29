-- 1.38 · Storico della diretta: una fotografia ogni 5 minuti di gioco (punteggio, espulsioni, tiri, angoli, possesso, falli).
-- Finora questi numeri si perdevano a fine partita: servono per studiare quando entrare e uscire.
-- Legge il file pubblico v1/live.json, già scritto ogni minuto da ta-sync: la Edge Function non cambia. Nessun dato personale.
create table if not exists public.ta_live_log (
  match_id bigint not null references public.ta_matches(id) on delete cascade,
  p     smallint not null check (p in (1, 2)),            -- tempo; l'intervallo aggiorna la riga (1, 45)
  m5    smallint not null check (m5 between 0 and 90),    -- inizio della fascia di 5 minuti; 45 e 90 = recupero
  min   smallint not null,                                -- minuto mostrato quando è stata presa
  h     smallint not null, a smallint not null,
  rh    smallint not null default 0, ra smallint not null default 0,
  sh_h  smallint, sh_a smallint, sot_h smallint, sot_a smallint, co_h smallint, co_a smallint, fo_h smallint, fo_a smallint,
  poss_h real,
  at    timestamptz not null default now(),
  primary key (match_id, p, m5)
);
comment on table public.ta_live_log is 'Trading Analytics 1.38: statistiche delle partite durante il gioco, una riga ogni 5 minuti (fonte ESPN)';
-- nessuna regola di lettura: la usa solo il server
alter table public.ta_live_log enable row level security;
revoke all on public.ta_live_log from anon, authenticated;

create or replace function public.ta_live_log_save(p_live jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with g as (
    select e.key::bigint as id, e.value as v, substring(e.value->>'clock' from '^\d{1,3}')::int as c, (e.value->>'period')::int as p,
           coalesce((e.value->>'ht')::boolean, false) as ht
    from jsonb_each(coalesce(p_live->'m', '{}'::jsonb)) e
    where e.key ~ '^\d+$' and e.value->>'st' = 'in' and e.value->>'period' in ('1', '2')
  ), r as (
    select g.id, g.p, case when g.ht then 45 when g.p = 1 then least(g.c, 45) else least(greatest(g.c, 45), 90) end as c, g.v
    from g join public.ta_matches m on m.id = g.id
    where g.ht or g.c is not null
  )
  insert into public.ta_live_log as l (match_id, p, m5, min, h, a, rh, ra, sh_h, sh_a, sot_h, sot_a, co_h, co_a, fo_h, fo_a, poss_h, at)
  select id, p, (c / 5) * 5, c, (v->>'h')::int, (v->>'a')::int, coalesce((v->>'rh')::int, 0), coalesce((v->>'ra')::int, 0),
         (v#>>'{sh,sh}')::int, (v#>>'{sa,sh}')::int, (v#>>'{sh,sot}')::int, (v#>>'{sa,sot}')::int, (v#>>'{sh,co}')::int, (v#>>'{sa,co}')::int,
         (v#>>'{sh,fo}')::int, (v#>>'{sa,fo}')::int, (v#>>'{sh,poss}')::real, coalesce((p_live->>'at')::timestamptz, now())
  from r
  -- la prima fotografia della fascia resta; nel recupero vale l'ultima (numeri di fine tempo)
  on conflict (match_id, p, m5) do update set
    min = excluded.min, h = excluded.h, a = excluded.a, rh = excluded.rh, ra = excluded.ra, sh_h = excluded.sh_h, sh_a = excluded.sh_a,
    sot_h = excluded.sot_h, sot_a = excluded.sot_a, co_h = excluded.co_h, co_a = excluded.co_a, fo_h = excluded.fo_h, fo_a = excluded.fo_a,
    poss_h = excluded.poss_h, at = excluded.at
  where (l.p = 1 and l.m5 = 45) or l.m5 = 90;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.ta_live_log_save(jsonb) from public, anon, authenticated;

-- Ogni minuto di diretta: salva la risposta chiesta il minuto prima, poi ne chiede un'altra (pg_net risponde dopo).
create or replace function public.ta_live_log_tick() returns void
language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_txt text;
begin
  select (value->>'id')::bigint into v_id from public.ta_meta where key = 'live_log';
  if v_id is not null then
    select content into v_txt from net._http_response where id = v_id and status_code = 200;
    if v_txt is not null and (v_txt::jsonb->>'at')::timestamptz > now() - interval '6 minutes' then
      perform public.ta_live_log_save(v_txt::jsonb);
    end if;
  end if;
  if public.ta_live_due() then
    select net.http_get(url := 'https://cqfxjvrpspvycocvxghv.supabase.co/storage/v1/object/public/ta-data/v1/live.json',
      params := jsonb_build_object('t', extract(epoch from now())::bigint::text), timeout_milliseconds := 20000) into v_id;
    insert into public.ta_meta(key, value, updated_at) values ('live_log', jsonb_build_object('id', v_id), now())
      on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  elsif v_id is not null then
    delete from public.ta_meta where key = 'live_log';
  end if;
end $$;
revoke all on function public.ta_live_log_tick() from public, anon, authenticated;

select cron.schedule('ta-live-log', '* * * * *', $$select public.ta_live_log_tick()$$);
