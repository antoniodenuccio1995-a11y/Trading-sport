-- 1.43 · Storico della diretta al minuto (prima ogni 5): serve al momentum minuto per minuto.
-- `m5` ora è il minuto, con il recupero sommato: (1, 47) = 45'+2', (2, 93) = 90'+3'. L'intervallo è (2, 45). Le righe già salvate restano valide.
alter table public.ta_live_log drop constraint if exists ta_live_log_m5_check;
alter table public.ta_live_log add constraint ta_live_log_m5_check check (m5 between 0 and 130);
comment on table public.ta_live_log is 'Trading Analytics: statistiche delle partite durante il gioco, una riga al minuto (fino alla 1.42 ogni 5), fonte ESPN';
comment on column public.ta_live_log.m5 is 'minuto con il recupero sommato (fino alla 1.42: inizio della fascia di 5 minuti)';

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
