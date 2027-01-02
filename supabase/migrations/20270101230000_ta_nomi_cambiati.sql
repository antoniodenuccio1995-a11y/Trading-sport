-- Partite doppie in Danimarca e Austria (e in parte Champions) dal 20 dicembre 2026.
-- Causa: Open Matchday ha cambiato i nomi delle squadre a stagione in corso ("Salzburg" → "RB Salzburg") e per la Danimarca
-- scrive alcune partite due volte nello stesso file. ta_ingest ha creato squadre nuove e una seconda copia delle partite.
--  1. copia di sicurezza di quello che si tocca (ta_backup_nomi, solo per il server; si può cancellare dopo qualche settimana);
--  2. ta_ingest: a campionato iniziato un nome mai visto si segnala (riga rossa in "Stato dei dati") e non crea copie;
--     la stessa partita scritta due volte nel file aggiorna una riga sola;
--  3. ta_merge_team toglie le copie anche nei campionati con più incontri uguali (finora solo negli altri);
--  4. unione delle 17 squadre. I tiri delle copie tolte tornano con la sincronizzazione successiva.
create table if not exists public.ta_backup_nomi as
select 'ta_matches'::text as tab, to_jsonb(m) as riga, now() as at
  from public.ta_matches m where m.league in ('DNK', 'AUT', 'CL') and m.season = '2026/27'
union all
select 'ta_teams', to_jsonb(t), now() from public.ta_teams t where t.country in ('DNK', 'AUT', 'UEFA');
alter table public.ta_backup_nomi enable row level security;
revoke all on public.ta_backup_nomi from anon, authenticated;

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

create or replace function public.ta_merge_team(p_from integer, p_into integer)
returns jsonb language plpgsql
set search_path = public
as $$
declare n_dup int; n_tmp int; n_h int; n_a int; v_from text; v_into text; v_country text;
begin
  if p_from = p_into then raise exception 'stessa squadra'; end if;
  select name, country into v_from, v_country from public.ta_teams where id = p_from;
  select name into v_into from public.ta_teams where id = p_into;
  if v_from is null or v_into is null then raise exception 'squadra inesistente'; end if;

  delete from public.ta_matches m using public.ta_leagues l
   where l.code = m.league and not l.multi_meeting and (m.home_id = p_from or m.away_id = p_from)
     and exists (select 1 from public.ta_matches o
                  where o.league = m.league and o.season = m.season and o.id <> m.id
                    and o.home_id = case when m.home_id = p_from then p_into else m.home_id end
                    and o.away_id = case when m.away_id = p_from then p_into else m.away_id end);
  get diagnostics n_dup = row_count;
  update public.ta_matches set home_id = p_into, updated_at = now() where home_id = p_from;
  get diagnostics n_h = row_count;
  update public.ta_matches set away_id = p_into, updated_at = now() where away_id = p_from;
  get diagnostics n_a = row_count;
  -- campionati con più incontri uguali: sono copie solo se distano al massimo due giorni.
  -- Resta la partita giocata, poi quella con football-data (quote), poi la più vecchia (i trade collegati puntano lì).
  delete from public.ta_matches m using public.ta_matches o
   where (m.home_id = p_into or m.away_id = p_into)
     and o.league = m.league and o.season = m.season and o.home_id = m.home_id and o.away_id = m.away_id and o.id <> m.id
     and abs(o.match_date - m.match_date) <= 2
     and (o.status = 'finished', coalesce(o.src_result, o.src_fixture, '') like '%fd%', -o.id)
       > (m.status = 'finished', coalesce(m.src_result, m.src_fixture, '') like '%fd%', -m.id);
  get diagnostics n_tmp = row_count; n_dup := n_dup + n_tmp;
  delete from public.ta_teams where id = p_from;
  -- il vecchio nome resta come alias, così le prossime sincronizzazioni lo riconoscono
  insert into public.ta_team_aliases(scope, alias_norm, alias, team_country, team_name, note)
  select v_country, public.ta_norm(v_from), v_from, t.country, t.name, 'unione ' || now()::date
    from public.ta_teams t where t.id = p_into
  on conflict (scope, alias_norm) do update set team_country = excluded.team_country, team_name = excluded.team_name, note = excluded.note;
  return jsonb_build_object('from', v_from, 'into', v_into, 'duplicates_removed', n_dup, 'moved', n_h + n_a);
end $$;

do $$
declare p record; v_from int; v_into int;
begin
  for p in select * from (values
    ('AUT', 'Austria Lustenau', 'AUT', 'A. Lustenau'), ('AUT', 'LASK Linz', 'AUT', 'LASK'), ('AUT', 'RB Salzburg', 'AUT', 'Salzburg'),
    ('AUT', 'Rapid Vienna', 'AUT', 'SK Rapid'), ('AUT', 'SC Rheindorf Altach', 'AUT', 'Altach'), ('AUT', 'SV Josko Ried', 'AUT', 'Ried'),
    ('AUT', 'TSV Hartberg', 'AUT', 'Hartberg'), ('AUT', 'WSG Swarovski Tirol', 'AUT', 'Tirol'),
    ('DNK', 'AGF', 'DNK', 'Aarhus'), ('DNK', 'Brøndby IF', 'DNK', 'Brondby'), ('DNK', 'F.C. København', 'DNK', 'FC Copenhagen'),
    ('DNK', 'Lyngby Boldklub', 'DNK', 'Lyngby'), ('DNK', 'Odense Boldklub', 'DNK', 'Odense'), ('DNK', 'Silkeborg IF', 'DNK', 'Silkeborg'),
    ('DNK', 'Sønderjyske Fodbold', 'DNK', 'Sonderjyske'), ('DNK', 'Viborg FF', 'DNK', 'Viborg'),
    ('UEFA', 'Slavia Prague', 'CZE', 'Slavia Praha')) as v(from_country, from_name, into_country, into_name)
  loop
    select id into v_from from public.ta_teams where country = p.from_country and name = p.from_name;
    select id into v_into from public.ta_teams where country = p.into_country and name = p.into_name;
    if v_from is not null and v_into is not null then perform public.ta_merge_team(v_from, v_into); end if;
  end loop;
end $$;
