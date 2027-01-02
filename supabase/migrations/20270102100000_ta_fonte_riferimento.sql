-- Trading Analytics · football-data è la fonte di riferimento per le partite finite, e file più leggeri per l'app.
-- Va applicata dopo 20270101230000_ta_nomi_cambiati.sql: ta_ingest parte da quella versione.
--  1. football-data e Open Matchday si riscrivevano a vicenda circa 1.160 partite a ogni giro (orario, tiri, cartellini):
--     l'app riscaricava la stagione tre volte al giorno anche senza novità. Ora le altre fonti riempiono solo i campi vuoti.
--  2. Dal 25 ottobre (ora solare) le partite finite di 11 campionati erano un'ora indietro: lì i risultati di Open Matchday
--     hanno l'ora inglese, letta come UTC+1. Si correggono da sole al primo giro di football-data dopo questa migrazione.
--  3. Le quote Pinnacle (ps_*, pc_*) restano nel database ma non vanno più nei file scaricati: l'app non le mostrava
--     ed erano un quarto del peso. Dopo la migrazione serve una pubblicazione forzata: {"mode":"publish","force":true}.
-- Prove: tools/sql/run.sh

create or replace function public.ta_ingest(
  p_league text, p_season text, p_source text, p_kind text, p_rows jsonb, p_replace boolean default false)
returns jsonb language plpgsql
set search_path = public, extensions
as $$
declare
  lg public.ta_leagues%rowtype;
  r jsonb;
  x public.ta_matches;
  m public.ta_matches;
  nm public.ta_matches;
  v_h int; v_a int; v_id bigint; v_fin boolean; v_canon boolean;
  touched bigint[] := '{}';
  v_teams int[]; v_unknown text[] := '{}';
  n_in int := 0; n_ins int := 0; n_upd int := 0; n_rem int := 0; n_skip int := 0; n_tmp int;
begin
  perform pg_advisory_xact_lock(hashtext('ta_ingest'), hashtext(p_league || p_season));
  select * into lg from public.ta_leagues where code = p_league;
  if not found then raise exception 'campionato % sconosciuto', p_league; end if;
  if p_kind not in ('results','fixtures') then raise exception 'tipo % non valido', p_kind; end if;
  -- la fonte di riferimento per i nomi è football-data; dove manca, Open Matchday
  v_canon := p_source like 'fd%' or lg.fd_kind is null;
  -- a campionato iniziato una squadra mai vista è una squadra già presente scritta in un altro modo:
  -- si segnala invece di creare copie (football-data può aggiungerne: spareggi con squadre di un'altra serie)
  if p_source not like 'fd%' and lg.kind <> 'cup'
     and (select count(*) from public.ta_matches where league = p_league and season = p_season and status = 'finished') >= 30 then
    select array_agg(distinct t) into v_teams
      from public.ta_matches, unnest(array[home_id, away_id]) t where league = p_league and season = p_season;
  end if;

  for r in select value from jsonb_array_elements(p_rows) loop
    n_in := n_in + 1;
    v_h := public.ta_resolve_team(lg.country, r->>'home', v_canon);
    v_a := public.ta_resolve_team(lg.country, r->>'away', v_canon);
    if v_h = v_a then n_skip := n_skip + 1; continue; end if;
    if v_teams is not null and not (v_teams @> array[v_h, v_a]) then
      if not v_h = any(v_teams) then v_unknown := v_unknown || (r->>'home'); end if;
      if not v_a = any(v_teams) then v_unknown := v_unknown || (r->>'away'); end if;
      n_skip := n_skip + 1; continue;
    end if;
    x := jsonb_populate_record(null::public.ta_matches, r);
    if x.match_date is null then n_skip := n_skip + 1; continue; end if;
    v_fin := p_kind = 'results' and x.fthg is not null and x.ftag is not null;
    if p_kind = 'results' and not v_fin then n_skip := n_skip + 1; continue; end if;

    v_id := null;
    if lg.multi_meeting then
      select id into v_id from public.ta_matches
       where league = p_league and season = p_season and home_id = v_h and away_id = v_a
         and abs(match_date - x.match_date) <= 10
         -- la stessa partita scritta due volte nel file (due fonti, nomi diversi) aggiorna la stessa riga
         and (not (id = any(touched)) or abs(match_date - x.match_date) <= 2)
       order by abs(match_date - x.match_date) limit 1;
      -- rinvio lontano: il file delle quote ha ancora la data vecchia, il calendario di Open Matchday quella nuova
      if v_id is null and not v_fin and p_source like 'fd%' then
        select min(id) into v_id from public.ta_matches
         where league = p_league and season = p_season and home_id = v_h and away_id = v_a
           and status = 'scheduled' and src_fixture like '%om%' and not (id = any(touched))
        having count(*) = 1;
      end if;
    else
      select id into v_id from public.ta_matches
       where league = p_league and season = p_season and home_id = v_h and away_id = v_a
       order by (status = 'finished') desc, abs(match_date - x.match_date) limit 1;
      if v_id is not null then
        -- copie residue della stessa partita (es. rinvio salvato con due date)
        delete from public.ta_matches
         where league = p_league and season = p_season and home_id = v_h and away_id = v_a and id <> v_id;
        get diagnostics n_tmp = row_count; n_rem := n_rem + n_tmp;
      end if;
    end if;

    if v_id is null then
      insert into public.ta_matches(
        league, season, match_date, kickoff, home_id, away_id, status,
        fthg, ftag, hthg, htag, sh_h, sh_a, sot_h, sot_a, fo_h, fo_a, co_h, co_a, ye_h, ye_a, re_h, re_a,
        o_h, o_d, o_a, o_o25, o_u25, c_h, c_d, c_a, c_o25, c_u25, bf_h, bf_d, bf_a, goal_min, goal_by,
        ps_h, ps_d, ps_a, ps_o25, ps_u25, pc_h, pc_d, pc_a, pc_o25, pc_u25,
        src_result, src_fixture)
      values (
        p_league, p_season, x.match_date, x.kickoff, v_h, v_a, case when v_fin then 'finished' else 'scheduled' end,
        case when v_fin then x.fthg end, case when v_fin then x.ftag end,
        case when v_fin then x.hthg end, case when v_fin then x.htag end,
        x.sh_h, x.sh_a, x.sot_h, x.sot_a, x.fo_h, x.fo_a, x.co_h, x.co_a, x.ye_h, x.ye_a, x.re_h, x.re_a,
        x.o_h, x.o_d, x.o_a, x.o_o25, x.o_u25, x.c_h, x.c_d, x.c_a, x.c_o25, x.c_u25, x.bf_h, x.bf_d, x.bf_a,
        case when v_fin then x.goal_min end, case when v_fin then x.goal_by end,
        x.ps_h, x.ps_d, x.ps_a, x.ps_o25, x.ps_u25, x.pc_h, x.pc_d, x.pc_a, x.pc_o25, x.pc_u25,
        case when v_fin then p_source end, case when not v_fin then p_source end)
      returning id into v_id;
      n_ins := n_ins + 1;
    else
      select * into m from public.ta_matches where id = v_id for update;
      nm := m;
      if m.status = 'finished' and not v_fin then touched := touched || v_id; continue; end if;
      if v_fin and p_source not like 'fd%' then
        if 'fd' = any(string_to_array(coalesce(m.src_result, ''), '+')) then
          -- football-data è il riferimento: le altre fonti riempiono solo i campi vuoti (i minuti dei gol hanno le loro regole, sotto)
          x := jsonb_populate_record(x, jsonb_strip_nulls(to_jsonb(m)) - array['goal_min', 'goal_by']);
        elsif lg.fd_kind = 'main' and m.kickoff = x.kickoff + interval '1 hour' then
          -- in quasi tutti questi campionati i risultati di Open Matchday hanno l'ora inglese, il calendario UTC+1: vale il calendario
          x.kickoff := m.kickoff;
        end if;
      end if;
      if v_fin or not (p_source like 'fd%' and coalesce(m.src_fixture,'') like '%om%') then
        nm.match_date := x.match_date;
        nm.kickoff := coalesce(x.kickoff, case when x.match_date = m.match_date then m.kickoff end);
      else
        nm.kickoff := coalesce(m.kickoff, case when x.match_date = m.match_date then x.kickoff end);
      end if;
      if v_fin then
        nm.status := 'finished'; nm.fthg := x.fthg; nm.ftag := x.ftag;
        nm.hthg := coalesce(x.hthg, m.hthg); nm.htag := coalesce(x.htag, m.htag);
        nm.src_result := public.ta_src_add(m.src_result, p_source);
      else
        nm.src_fixture := public.ta_src_add(m.src_fixture, p_source);
      end if;
      nm.sh_h := coalesce(x.sh_h, m.sh_h);   nm.sh_a := coalesce(x.sh_a, m.sh_a);
      nm.sot_h := coalesce(x.sot_h, m.sot_h); nm.sot_a := coalesce(x.sot_a, m.sot_a);
      nm.fo_h := coalesce(x.fo_h, m.fo_h);   nm.fo_a := coalesce(x.fo_a, m.fo_a);
      nm.co_h := coalesce(x.co_h, m.co_h);   nm.co_a := coalesce(x.co_a, m.co_a);
      nm.ye_h := coalesce(x.ye_h, m.ye_h);   nm.ye_a := coalesce(x.ye_a, m.ye_a);
      nm.re_h := coalesce(x.re_h, m.re_h);   nm.re_a := coalesce(x.re_a, m.re_a);
      nm.o_h := coalesce(x.o_h, m.o_h); nm.o_d := coalesce(x.o_d, m.o_d); nm.o_a := coalesce(x.o_a, m.o_a);
      nm.o_o25 := coalesce(x.o_o25, m.o_o25); nm.o_u25 := coalesce(x.o_u25, m.o_u25);
      nm.c_h := coalesce(x.c_h, m.c_h); nm.c_d := coalesce(x.c_d, m.c_d); nm.c_a := coalesce(x.c_a, m.c_a);
      nm.c_o25 := coalesce(x.c_o25, m.c_o25); nm.c_u25 := coalesce(x.c_u25, m.c_u25);
      nm.bf_h := coalesce(x.bf_h, m.bf_h); nm.bf_d := coalesce(x.bf_d, m.bf_d); nm.bf_a := coalesce(x.bf_a, m.bf_a);
      nm.ps_h := coalesce(x.ps_h, m.ps_h); nm.ps_d := coalesce(x.ps_d, m.ps_d); nm.ps_a := coalesce(x.ps_a, m.ps_a);
      nm.ps_o25 := coalesce(x.ps_o25, m.ps_o25); nm.ps_u25 := coalesce(x.ps_u25, m.ps_u25);
      nm.pc_h := coalesce(x.pc_h, m.pc_h); nm.pc_d := coalesce(x.pc_d, m.pc_d); nm.pc_a := coalesce(x.pc_a, m.pc_a);
      nm.pc_o25 := coalesce(x.pc_o25, m.pc_o25); nm.pc_u25 := coalesce(x.pc_u25, m.pc_u25);
      if v_fin then
        -- i minuti con la squadra (es. "12h,49a") prevalgono su quelli senza
        -- i minuti completi (es. da ESPN) non si sostituiscono con minuti incompleti di un'altra fonte
        if public.ta_goal_complete(m.goal_min, nm.fthg, nm.ftag) and not public.ta_goal_complete(x.goal_min, nm.fthg, nm.ftag) then
          null;
        elsif public.ta_goal_complete(m.goal_min, nm.fthg, nm.ftag) and m.goal_min ~ '[ha]' and coalesce(x.goal_min, '') !~ '[ha]' then
          null;
        else
          nm.goal_min := case when x.goal_min ~ '[ha]' or m.goal_min is null or m.goal_min !~ '[ha]' then coalesce(x.goal_min, m.goal_min) else m.goal_min end;
          nm.goal_by := coalesce(x.goal_by, m.goal_by);
        end if;
      end if;

      if nm is distinct from m then
        update public.ta_matches set
          match_date = nm.match_date, kickoff = nm.kickoff, status = nm.status,
          fthg = nm.fthg, ftag = nm.ftag, hthg = nm.hthg, htag = nm.htag,
          sh_h = nm.sh_h, sh_a = nm.sh_a, sot_h = nm.sot_h, sot_a = nm.sot_a, fo_h = nm.fo_h, fo_a = nm.fo_a,
          co_h = nm.co_h, co_a = nm.co_a, ye_h = nm.ye_h, ye_a = nm.ye_a, re_h = nm.re_h, re_a = nm.re_a,
          o_h = nm.o_h, o_d = nm.o_d, o_a = nm.o_a, o_o25 = nm.o_o25, o_u25 = nm.o_u25,
          c_h = nm.c_h, c_d = nm.c_d, c_a = nm.c_a, c_o25 = nm.c_o25, c_u25 = nm.c_u25,
          bf_h = nm.bf_h, bf_d = nm.bf_d, bf_a = nm.bf_a, goal_min = nm.goal_min, goal_by = nm.goal_by,
          ps_h = nm.ps_h, ps_d = nm.ps_d, ps_a = nm.ps_a, ps_o25 = nm.ps_o25, ps_u25 = nm.ps_u25,
          pc_h = nm.pc_h, pc_d = nm.pc_d, pc_a = nm.pc_a, pc_o25 = nm.pc_o25, pc_u25 = nm.pc_u25,
          src_result = nm.src_result, src_fixture = nm.src_fixture, updated_at = now()
        where id = v_id;
        n_upd := n_upd + 1;
      end if;
    end if;
    touched := touched || v_id;
  end loop;

  -- con nomi sconosciuti il calendario letto è incompleto: non si cancella niente
  if p_replace and p_kind = 'fixtures' and v_unknown = '{}' then
    select count(*) into n_tmp from public.ta_matches where league = p_league and season = p_season and status = 'scheduled' and match_date >= current_date;
    if n_tmp >= 20 and n_in < n_tmp / 2 then raise exception 'calendario sospetto: % righe contro % in archivio', n_in, n_tmp; end if;
    delete from public.ta_matches
     where league = p_league and season = p_season and status = 'scheduled'
       and p_source = any(string_to_array(coalesce(src_fixture, ''), '+'))
       and not (id = any(touched));
    get diagnostics n_tmp = row_count; n_rem := n_rem + n_tmp;
    -- partite mai giocate da oltre 14 giorni e senza nuova data: slot obsoleti
    delete from public.ta_matches
     where league = p_league and season = p_season and status = 'scheduled'
       and match_date < current_date - 14 and not (id = any(touched));
    get diagnostics n_tmp = row_count; n_rem := n_rem + n_tmp;
  end if;

  insert into public.ta_sync_runs(league, season, source, kind, ok, rows_in, inserted, updated, removed, message)
  values (p_league, p_season, p_source, p_kind, v_unknown = '{}', n_in, n_ins, n_upd, n_rem,
          case when v_unknown <> '{}' then left(n_skip || ' righe scartate, nomi di squadra mai visti: '
                 || (select string_agg(distinct n, ', ') from unnest(v_unknown) n), 500)
               when n_skip > 0 then n_skip || ' righe scartate' end);

  return jsonb_build_object('rows', n_in, 'inserted', n_ins, 'updated', n_upd, 'removed', n_rem, 'skipped', n_skip);
end $$;

create or replace function public.ta_snapshot(p_season text) returns json
language sql stable set search_path = public
as $$
  with s as (
    select * from public.ta_matches where season = p_season
    order by match_date, kickoff nulls last, id
  )
  select json_build_object(
    'v', 1, 'season', p_season, 'n', count(*),
    'updatedAt', max(updated_at),
    'id',  coalesce(json_agg(id), '[]'),
    'lg',  coalesce(json_agg(league), '[]'),
    'd',   coalesce(json_agg(match_date - date '1970-01-01'), '[]'),
    'ko',  coalesce(json_agg((extract(epoch from kickoff) / 60)::int), '[]'),
    'h',   coalesce(json_agg(home_id), '[]'),
    'a',   coalesce(json_agg(away_id), '[]'),
    'fh',  coalesce(json_agg(fthg), '[]'),  'fa', coalesce(json_agg(ftag), '[]'),
    'hh',  coalesce(json_agg(hthg), '[]'),  'ha', coalesce(json_agg(htag), '[]'),
    'shh', coalesce(json_agg(sh_h), '[]'),  'sha', coalesce(json_agg(sh_a), '[]'),
    'soh', coalesce(json_agg(sot_h), '[]'), 'soa', coalesce(json_agg(sot_a), '[]'),
    'coh', coalesce(json_agg(co_h), '[]'),  'coa', coalesce(json_agg(co_a), '[]'),
    'yeh', coalesce(json_agg(ye_h), '[]'),  'yea', coalesce(json_agg(ye_a), '[]'),
    'reh', coalesce(json_agg(re_h), '[]'),  'rea', coalesce(json_agg(re_a), '[]'),
    'oh',  coalesce(json_agg(o_h), '[]'),   'od', coalesce(json_agg(o_d), '[]'),  'oa', coalesce(json_agg(o_a), '[]'),
    'oo',  coalesce(json_agg(o_o25), '[]'), 'ou', coalesce(json_agg(o_u25), '[]'),
    'ch',  coalesce(json_agg(c_h), '[]'),   'cd', coalesce(json_agg(c_d), '[]'),  'ca', coalesce(json_agg(c_a), '[]'),
    'co',  coalesce(json_agg(c_o25), '[]'), 'cu', coalesce(json_agg(c_u25), '[]'),
    'gm',  coalesce(json_agg(goal_min), '[]'),
    'gb',  coalesce(json_agg(goal_by), '[]'),
    'bh',  coalesce(json_agg(bf_h), '[]'),  'bd', coalesce(json_agg(bf_d), '[]'), 'ba', coalesce(json_agg(bf_a), '[]')
  ) from s;
$$;
