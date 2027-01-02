-- Pulizia del registro dei lavori programmati: esegue il comando vero della migrazione su righe inventate. Si lancia con tools/sql/run.sh.
begin;
\o /dev/null
create table cron.job_run_details(jobid bigint, prova text, start_time timestamptz);
insert into cron.job(jobid, jobname) values (901, 'ta-live'), (902, 'altra-app');
insert into cron.job_run_details values
  (901, 'nostra, vecchia', now() - interval '8 days'), (901, 'nostra, recente', now() - interval '6 days'), (901, 'nostra, in partenza', null),
  (902, 'altra app, vecchia', now() - interval '90 days'), (903, 'lavoro che non esiste piu''', now() - interval '30 days');
select command from cron.job where jobname = 'ta-cron-cleanup' \gexec
\o
select case when array_agg(prova order by prova) = array['altra app, vecchia', 'nostra, in partenza', 'nostra, recente']
  then 'ok  restano le righe recenti e quelle delle altre app' else 'ERRORE ' || coalesce(array_agg(prova)::text, 'vuoto') end from cron.job_run_details;
rollback;
