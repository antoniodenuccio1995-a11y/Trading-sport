-- Registro dei lavori programmati: il database scrive una riga a ogni esecuzione (circa 2.900 al giorno, 190 MB l'anno) e non la toglie mai.
-- Ogni notte restano solo gli ultimi 7 giorni, che bastano per capire un guasto. I lavori di altre app non si toccano.
select cron.schedule('ta-cron-cleanup', '35 3 * * *', $$
  delete from cron.job_run_details d
  where d.start_time < now() - interval '7 days'
    and not exists (select 1 from cron.job j where j.jobid = d.jobid and j.jobname not like 'ta-%')$$);
