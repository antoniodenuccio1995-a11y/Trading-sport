-- Protezioni: ogni ruolo ha solo i permessi che l'app usa, e ogni account ha un tetto a dispositivi e dati.
-- Le regole per riga (RLS) restano com'erano: questo si aggiunge. service_role (sincronizzazione e avvisi) non cambia.

-- 1. Permessi: archivio delle partite in sola lettura
revoke all on public.ta_leagues, public.ta_matches, public.ta_teams, public.ta_team_aliases, public.ta_goal_events,
  public.ta_meta, public.ta_odds_hist, public.ta_sync_runs from anon, authenticated;
grant select on public.ta_leagues, public.ta_matches, public.ta_teams, public.ta_team_aliases, public.ta_goal_events,
  public.ta_meta, public.ta_odds_hist, public.ta_sync_runs to anon, authenticated;

-- dati personali: solo chi ha fatto l'accesso
revoke all on public.ta_user_data, public.ta_push_subs, public.ta_alerts_sent, public.ta_admins from anon, authenticated;
grant select, insert, update, delete on public.ta_user_data, public.ta_push_subs to authenticated;
grant select on public.ta_alerts_sent, public.ta_admins to authenticated;

-- contatori: li usa solo il server
revoke all on sequence public.ta_goal_events_id_seq, public.ta_matches_id_seq, public.ta_odds_hist_id_seq,
  public.ta_sync_runs_id_seq, public.ta_teams_id_seq from anon, authenticated;

-- 2. Notifiche: solo i servizi dei browser (Chrome, Edge, Firefox, Safari) e misure massime
alter table public.ta_push_subs drop constraint if exists ta_push_subs_valid;
alter table public.ta_push_subs add constraint ta_push_subs_valid check (
  endpoint ~ '^https://(fcm\.googleapis\.com/|([a-z0-9-]+\.)+google\.com/fcm/|([a-z0-9-]+\.)+push\.services\.mozilla\.com/|([a-z0-9-]+\.)+push\.apple\.com/|([a-z0-9-]+\.)+notify\.windows\.com/)'
  and length(endpoint) <= 1000 and length(p256dh) <= 200 and length(auth) <= 100 and (device is null or length(device) <= 60));

-- al massimo 10 dispositivi per account: restano i più recenti
create or replace function public.ta_push_subs_cap() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from public.ta_push_subs p using (
    select s.endpoint, row_number() over (partition by s.user_id order by s.created_at desc, s.endpoint) n
    from public.ta_push_subs s where s.user_id in (select a.user_id from aggiunte a)) o
  where p.endpoint = o.endpoint and o.n > 10;
  return null;
end $$;
drop trigger if exists ta_push_subs_cap on public.ta_push_subs;
create trigger ta_push_subs_cap after insert on public.ta_push_subs
  referencing new table as aggiunte for each statement execute function public.ta_push_subs_cap();

-- 3. Dati personali: al massimo 20.000 elementi e 20 MB per account (oggi se ne usano poche centinaia)
create or replace function public.ta_user_data_cap() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.ta_user_data d where d.user_id in (select a.user_id from aggiunte a)
    group by d.user_id having count(*) > 20000 or sum(pg_column_size(d.value)) > 20 * 1024 * 1024)
  then raise exception 'Spazio dell''account pieno: massimo 20.000 elementi o 20 MB.'; end if;
  return null;
end $$;
drop trigger if exists ta_user_data_cap_ins on public.ta_user_data;
create trigger ta_user_data_cap_ins after insert on public.ta_user_data
  referencing new table as aggiunte for each statement execute function public.ta_user_data_cap();
drop trigger if exists ta_user_data_cap_upd on public.ta_user_data;
create trigger ta_user_data_cap_upd after update on public.ta_user_data
  referencing new table as aggiunte for each statement execute function public.ta_user_data_cap();

revoke all on function public.ta_push_subs_cap(), public.ta_user_data_cap() from public, anon, authenticated;
