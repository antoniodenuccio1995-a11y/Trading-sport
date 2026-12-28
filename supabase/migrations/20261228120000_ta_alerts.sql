-- Avvisi sulle partite (1.26): dispositivi con le notifiche attive e avvisi già mandati.
-- Le strategie stanno in ta_user_data (kind 'alert', key 'rules'); la Edge Function ta-alerts le controlla ogni minuto di diretta.

create table if not exists public.ta_push_subs (
  endpoint   text primary key,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  device     text,
  created_at timestamptz not null default now()
);
create index if not exists ta_push_subs_user_idx on public.ta_push_subs (user_id);
alter table public.ta_push_subs enable row level security;
create policy ta_push_subs_select on public.ta_push_subs for select to authenticated using ((select auth.uid()) = user_id);
create policy ta_push_subs_insert on public.ta_push_subs for insert to authenticated with check ((select auth.uid()) = user_id);
create policy ta_push_subs_update on public.ta_push_subs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy ta_push_subs_delete on public.ta_push_subs for delete to authenticated using ((select auth.uid()) = user_id);

create table if not exists public.ta_alerts_sent (
  user_id   uuid not null references auth.users(id) on delete cascade,
  rule_id   text not null,
  match_id  bigint not null,
  rule_name text not null,
  text      text not null,
  sent_at   timestamptz not null default now(),
  primary key (user_id, rule_id, match_id)
);
create index if not exists ta_alerts_sent_time_idx on public.ta_alerts_sent (user_id, sent_at desc);
alter table public.ta_alerts_sent enable row level security;
-- chi usa l'app vede solo i suoi avvisi; li scrive solo il server
create policy ta_alerts_sent_select on public.ta_alerts_sent for select to authenticated using ((select auth.uid()) = user_id);

-- Chiamata alla Edge Function ta-alerts con lo stesso token del Vault di ta-sync.
create or replace function public.ta_call_alerts()
returns bigint language plpgsql security definer
set search_path = ''
as $$
declare v_token text; v_id bigint;
begin
  if not exists (select 1 from public.ta_push_subs) then return null; end if;
  select decrypted_secret into v_token from vault.decrypted_secrets where name = 'ta_sync_token';
  if v_token is null then raise exception 'token ta_sync_token mancante nel Vault'; end if;
  select net.http_post(
    url := 'https://cqfxjvrpspvycocvxghv.supabase.co/functions/v1/ta-alerts',
    body := '{"mode":"tick","wait":25}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-ta-token', v_token),
    timeout_milliseconds := 90000
  ) into v_id;
  return v_id;
end $$;
revoke all on function public.ta_call_alerts() from public, anon, authenticated;

-- Il giro della diretta (1.24) chiama anche gli avvisi, solo quando si gioca.
create or replace function public.ta_live_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.ta_live_due() then
    perform public.ta_call_sync('{"mode":"live"}'::jsonb);
    perform public.ta_call_alerts();
  end if;
end;
$$;
revoke all on function public.ta_live_tick() from public, anon, authenticated;

-- Pulizia: avvisi più vecchi di 60 giorni.
select cron.schedule('ta-alerts-cleanup', '25 3 * * *', $$delete from public.ta_alerts_sent where sent_at < now() - interval '60 days'$$);

-- Chiave privata delle notifiche (Web Push): sta nel Vault col nome 'ta_vapid_private', inserita a mano
-- (select vault.create_secret('<chiave>', 'ta_vapid_private');), mai nel repository. La legge solo la Edge Function.
create or replace function public.ta_vapid_private() returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'ta_vapid_private' limit 1;
$$;
revoke all on function public.ta_vapid_private() from public, anon, authenticated;
grant execute on function public.ta_vapid_private() to service_role;
