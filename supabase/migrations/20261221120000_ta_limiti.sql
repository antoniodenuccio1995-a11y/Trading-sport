-- Trading Analytics v1.21 · limiti contro l'abuso (database condiviso con altre app).
-- 1) Un singolo dato personale non può superare 200 KB (un trade ne occupa meno di 1).
--    "not valid": vale per le scritture nuove, i dati già presenti non vengono toccati.
alter table public.ta_user_data drop constraint if exists ta_user_data_size;
alter table public.ta_user_data add constraint ta_user_data_size
  check (octet_length(value::text) <= 200000 and length(key) <= 300) not valid;

-- 2) Pulsante "Aggiorna": oltre ai 10 minuti di attesa, al massimo 24 aggiornamenti al giorno per tutti.
create or replace function public.ta_request_refresh()
returns jsonb language plpgsql security definer
set search_path = ''
as $$
declare v_last timestamptz; v_val jsonb; v_wait int; v_n int; v_day text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD');
begin
  -- due richieste nello stesso istante: la seconda aspetta la prima
  perform pg_advisory_xact_lock(hashtext('ta_request_refresh'));
  select updated_at, value into v_last, v_val from public.ta_meta where key = 'manual_refresh';
  if v_last is not null and v_last > now() - interval '10 minutes' then
    v_wait := extract(epoch from (v_last + interval '10 minutes' - now()))::int;
    return jsonb_build_object('ok', false, 'started_at', v_last, 'wait_seconds', v_wait);
  end if;
  v_n := case when jsonb_typeof(v_val) = 'object' and v_val->>'day' = v_day then (v_val->>'n')::int else 0 end;
  if v_n >= 24 then
    v_wait := extract(epoch from (date_trunc('day', now() at time zone 'UTC') + interval '1 day' - (now() at time zone 'UTC')))::int;
    return jsonb_build_object('ok', false, 'started_at', v_last, 'wait_seconds', v_wait);
  end if;
  insert into public.ta_meta(key, value, updated_at) values ('manual_refresh', jsonb_build_object('day', v_day, 'n', v_n + 1), now())
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  perform public.ta_call_sync('{"mode":"refresh"}'::jsonb);
  return jsonb_build_object('ok', true, 'started_at', now());
end $$;
revoke execute on function public.ta_request_refresh() from public;
grant execute on function public.ta_request_refresh() to anon, authenticated;
