-- 1.47 · Momentum al minuto, con possesso palla e attacchi pericolosi. Nessun dato personale.
-- 1) Storico della diretta: una riga al minuto (prima ogni 5).
-- `m5` ora è il minuto, con il recupero sommato: (1, 47) = 45'+2', (2, 93) = 90'+3'. L'intervallo è (2, 45). Le righe già salvate restano valide.
alter table public.ta_live_log drop constraint if exists ta_live_log_m5_check;
alter table public.ta_live_log add constraint ta_live_log_m5_check check (m5 between 0 and 130);
comment on table public.ta_live_log is 'Trading Analytics: statistiche delle partite durante il gioco, una riga al minuto (fino alla 1.46 ogni 5), fonte ESPN';
comment on column public.ta_live_log.m5 is 'minuto con il recupero sommato (fino alla 1.46: inizio della fascia di 5 minuti)';

create or replace function public.ta_live_log_save(p_live jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with g as (
    select e.key::bigint as id, e.value as v, substring(e.value->>'clock' from '^\d{1,3}')::int as c,
           coalesce(substring(e.value->>'clock' from '\+\s*(\d{1,2})')::int, 0) as x,
           (e.value->>'period')::int as p, coalesce((e.value->>'ht')::boolean, false) as ht
    from jsonb_each(coalesce(p_live->'m', '{}'::jsonb)) e
    where e.key ~ '^\d+$' and e.value->>'st' = 'in' and e.value->>'period' in ('1', '2')
  ), r as (
    select g.id, case when g.ht then 2 else g.p end as p,
           case when g.ht then 45 when g.p = 1 then least(g.c, 45) + g.x else least(greatest(g.c, 45), 90) + g.x end as m, g.v
    from g join public.ta_matches m on m.id = g.id
    where g.ht or g.c is not null
  )
  insert into public.ta_live_log as l (match_id, p, m5, min, h, a, rh, ra, sh_h, sh_a, sot_h, sot_a, co_h, co_a, fo_h, fo_a, poss_h, at)
  select id, p, m, m, (v->>'h')::int, (v->>'a')::int, coalesce((v->>'rh')::int, 0), coalesce((v->>'ra')::int, 0),
         (v#>>'{sh,sh}')::int, (v#>>'{sa,sh}')::int, (v#>>'{sh,sot}')::int, (v#>>'{sa,sot}')::int, (v#>>'{sh,co}')::int, (v#>>'{sa,co}')::int,
         (v#>>'{sh,fo}')::int, (v#>>'{sa,fo}')::int, (v#>>'{sh,poss}')::real, coalesce((p_live->>'at')::timestamptz, now())
  from r
  -- due fotografie nello stesso minuto: vale l'ultima, più completa
  on conflict (match_id, p, m5) do update set
    min = excluded.min, h = excluded.h, a = excluded.a, rh = excluded.rh, ra = excluded.ra, sh_h = excluded.sh_h, sh_a = excluded.sh_a,
    sot_h = excluded.sot_h, sot_a = excluded.sot_a, co_h = excluded.co_h, co_a = excluded.co_a, fo_h = excluded.fo_h, fo_a = excluded.fo_a,
    poss_h = excluded.poss_h, at = excluded.at;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.ta_live_log_save(jsonb) from public, anon, authenticated;

-- Ogni minuto di diretta: salva la risposta chiesta il minuto prima, poi ne chiede un'altra (pg_net risponde dopo).
-- 1.47: finita la giornata, delle partite di oltre 30 giorni fa resta una riga ogni 5 minuti (più il recupero): una al minuto occuperebbe circa 80 MB l'anno.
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
    delete from public.ta_live_log where at < now() - interval '30 days' and m5 % 5 <> 0 and m5 < p * 45;
  end if;
end $$;
revoke all on function public.ta_live_log_tick() from public, anon, authenticated;

-- 2) Attacchi pericolosi minuto per minuto, scritti da ta-sync (modalità 'attacks') per i campionati con tutte le azioni.
create table if not exists public.ta_live_da (
  match_id bigint primary key references public.ta_matches(id) on delete cascade,
  n   integer not null,                -- azioni ESPN lette finora: la volta dopo si rilegge solo la fine
  da  jsonb,                           -- [[tempo, minuto, casa, ospiti], …]; null = ESPN non dà le azioni di questa partita
  fin boolean not null default false,  -- partita finita: non si rilegge più
  at  timestamptz not null default now()
);
comment on table public.ta_live_da is 'Trading Analytics 1.47: attacchi pericolosi al minuto (possessi arrivati nell''ultimo 30% del campo), fonte ESPN';
-- nessuna regola di lettura: la usa solo il server
alter table public.ta_live_da enable row level security;
revoke all on public.ta_live_da from anon, authenticated;
grant select, insert, update on public.ta_live_da to service_role;

-- La diretta resta com'è; gli attacchi sono una chiamata a parte, così se falliscono non la fermano.
create or replace function public.ta_live_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.ta_live_due() then
    perform public.ta_call_sync('{"mode":"live"}'::jsonb);
    perform public.ta_call_alerts();
    perform public.ta_call_sync('{"mode":"attacks"}'::jsonb);
  end if;
end;
$$;
revoke all on function public.ta_live_tick() from public, anon, authenticated;

-- 3) I numeri per il grafico: totali dall'inizio della partita fino a quel minuto. `poss` è la percentuale della squadra di casa.
create or replace function public.ta_live_series(p_match bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('p', l.p, 'm5', l.m5,
           'sh', jsonb_build_array(l.sh_h, l.sh_a), 'sot', jsonb_build_array(l.sot_h, l.sot_a), 'co', jsonb_build_array(l.co_h, l.co_a),
           'poss', l.poss_h, 'da', x.da) order by l.p, l.m5), '[]'::jsonb)
  from public.ta_live_log l
  left join public.ta_live_da d on d.match_id = l.match_id and d.da is not null
  left join lateral (
    select jsonb_build_array(coalesce(sum((e->>2)::int), 0), coalesce(sum((e->>3)::int), 0)) as da
    from jsonb_array_elements(d.da) e where ((e->>0)::int, (e->>1)::int) <= (l.p::int, l.m5::int)
  ) x on d.match_id is not null
  where l.match_id = p_match
$$;
revoke all on function public.ta_live_series(bigint) from public;
grant execute on function public.ta_live_series(bigint) to anon, authenticated;
