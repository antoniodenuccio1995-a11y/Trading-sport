-- 1.47 · La diretta minuto per minuto si tiene un anno intero (prima 30 giorni), poi una riga ogni 5 minuti. Nessun dato personale.
-- Serve a studiare in quali momenti conviene entrare: da ESPN i minuti passati non si riscaricano. Circa 5.600 partite e 80-120 MB l'anno.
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
    delete from public.ta_live_log where at < now() - interval '365 days' and m5 % 5 <> 0 and m5 < p * 45;
  end if;
end $$;
revoke all on function public.ta_live_log_tick() from public, anon, authenticated;
