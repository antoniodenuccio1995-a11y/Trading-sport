-- 1.20 · tipi di competizione, minuti dei gol da ESPN, Austria e Belgio, coppe preparate.
--
-- kind: 'league' (campionato con classifica), 'cup' (coppa nazionale), 'europe' (coppe UEFA).
-- espn_slug: codice del campionato nell'API pubblica di ESPN (minuti dei gol completi, con squadra e marcatore).
alter table public.ta_leagues add column if not exists kind text not null default 'league';
alter table public.ta_leagues drop constraint if exists ta_leagues_kind_check;
alter table public.ta_leagues add constraint ta_leagues_kind_check check (kind in ('league', 'cup', 'europe'));
alter table public.ta_leagues add column if not exists espn_slug text;

update public.ta_leagues set kind = 'europe' where code = 'CL';
update public.ta_leagues l set espn_slug = v.slug from (values
  ('I1', 'ita.1'), ('I2', 'ita.2'), ('CL', 'uefa.champions'), ('E0', 'eng.1'), ('E1', 'eng.2'), ('E2', 'eng.3'),
  ('SP1', 'esp.1'), ('SP2', 'esp.2'), ('F1', 'fra.1'), ('F2', 'fra.2'), ('D1', 'ger.1'), ('D2', 'ger.2'),
  ('N1', 'ned.1'), ('P1', 'por.1'), ('DNK', 'den.1'), ('B1', 'bel.1'), ('SC0', 'sco.1'), ('T1', 'tur.1'), ('G1', 'gre.1')
) as v(code, slug) where l.code = v.code;

-- Belgio (già preparato, ora acceso) e Austria (nuova): dopo la split i gironi si ripetono.
update public.ta_leagues set active = true, multi_meeting = true where code = 'B1';
insert into public.ta_leagues (code, name, country, country_name, tier, fd_kind, fd_code, om_folder, multi_meeting, sort, active, kind, espn_slug)
values ('AUT', 'Bundesliga Austria', 'AUT', 'Austria', 1, 'extra', 'AUT', 'AUT_1_bundesliga', true, 85, true, 'league', 'aut.1')
on conflict (code) do update set active = true, espn_slug = excluded.espn_slug, multi_meeting = true;

-- Preparate e spente: altre coppe europee e coppe nazionali (si accendono con active = true
-- quando l'app saprà trattarle: niente classifica, turni a eliminazione).
insert into public.ta_leagues (code, name, country, country_name, tier, fd_kind, fd_code, om_folder, multi_meeting, sort, active, kind, espn_slug)
values
  ('EL',   'Europa League',     'UEFA', 'Europa',      0, null, null, 'UEFA_1_europa-league',      true, 6,   false, 'europe', 'uefa.europa'),
  ('ECL',  'Conference League', 'UEFA', 'Europa',      0, null, null, 'UEFA_1_conference-league',  true, 7,   false, 'europe', 'uefa.europa.conf'),
  ('CI',   'Coppa Italia',      'ITA',  'Italia',      0, null, null, 'ITA_CUP_coppa-italia',      true, 3,   false, 'cup', 'ita.coppa_italia'),
  ('FAC',  'FA Cup',            'ENG',  'Inghilterra', 0, null, null, 'ENG_CUP_fa-cup',            true, 13,  false, 'cup', 'eng.fa'),
  ('LC',   'Carabao Cup',       'ENG',  'Inghilterra', 0, null, null, 'ENG_CUP_efl-cup',           true, 14,  false, 'cup', 'eng.league_cup'),
  ('CDR',  'Copa del Rey',      'ESP',  'Spagna',      0, null, null, 'ESP_CUP_copa-del-rey',      true, 22,  false, 'cup', 'esp.copa_del_rey'),
  ('CDF',  'Coupe de France',   'FRA',  'Francia',     0, null, null, 'FRA_CUP_coupe-de-france',   true, 32,  false, 'cup', 'fra.coupe_de_france'),
  ('DFB',  'DFB-Pokal',         'GER',  'Germania',    0, null, null, 'GER_CUP_dfb-pokal',         true, 42,  false, 'cup', 'ger.dfb_pokal'),
  ('KNVB', 'KNVB Beker',        'NED',  'Paesi Bassi', 0, null, null, 'NED_CUP_knvb-beker',        true, 51,  false, 'cup', 'ned.cup'),
  ('TDP',  'Taça de Portugal',  'POR',  'Portogallo',  0, null, null, 'POR_CUP_taca-de-portugal',  true, 61,  false, 'cup', 'por.taca.portugal')
on conflict (code) do nothing;

-- Il tipo arriva all'app con l'elenco dei campionati.
create or replace function public.ta_reference_snapshot()
returns json language sql stable set search_path to 'public'
as $$
  select json_build_object(
    'v', 1,
    'leagues', (select coalesce(json_agg(json_build_object(
                  'code', code, 'name', name, 'country', country, 'countryName', country_name,
                  'tier', tier, 'sort', sort, 'kind', kind) order by sort, code), '[]')
                from public.ta_leagues where active),
    'teams', (select coalesce(json_agg(json_build_array(id, country, name, status, logo) order by id), '[]')
              from public.ta_teams)
  );
$$;

-- Minuti completi: tanti quanti i gol (o "" per lo 0-0).
create or replace function public.ta_goal_complete(p_gm text, p_fh int, p_fa int)
returns boolean language sql immutable set search_path = ''
as $$
  select p_gm is not null and p_fh is not null and p_fa is not null and (
    (p_gm = '' and p_fh + p_fa = 0) or
    (p_gm <> '' and array_length(string_to_array(p_gm, ','), 1) = p_fh + p_fa));
$$;

-- Scrive i minuti di una fonte esterna (ESPN) sulle partite già abbinate.
-- Non tocca i minuti già completi e con la squadra (es. Bundesliga da OpenLigaDB).
create or replace function public.ta_set_goals(p_rows jsonb, p_source text)
returns int language plpgsql set search_path = public
as $$
declare n int := 0; r jsonb; m public.ta_matches; v_gm text; v_gb text;
begin
  for r in select value from jsonb_array_elements(p_rows) loop
    select * into m from public.ta_matches where id = (r->>'id')::bigint and status = 'finished' for update;
    if not found then continue; end if;
    v_gm := r->>'goal_min'; v_gb := nullif(r->>'goal_by', '');
    if not public.ta_goal_complete(v_gm, m.fthg, m.ftag) then continue; end if;
    if public.ta_goal_complete(m.goal_min, m.fthg, m.ftag) and m.goal_min ~ '[ha]' and v_gm !~ '[ha]' then continue; end if;
    if public.ta_goal_complete(m.goal_min, m.fthg, m.ftag) and m.goal_min ~ '[ha]' and m.goal_by is not null then continue; end if;
    if m.goal_min is not distinct from v_gm and m.goal_by is not distinct from v_gb then continue; end if;
    update public.ta_matches set goal_min = v_gm, goal_by = v_gb,
      src_result = public.ta_src_add(src_result, p_source), updated_at = now()
     where id = m.id;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on function public.ta_goal_complete(text, int, int) from public, anon, authenticated;
revoke execute on function public.ta_set_goals(jsonb, text) from public, anon, authenticated;
grant execute on function public.ta_goal_complete(text, int, int) to service_role;
grant execute on function public.ta_set_goals(jsonb, text) to service_role;

-- Importazione: i minuti completi restano anche se un'altra fonte ne ha meno (Open Matchday spesso ne perde).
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
  n_in int := 0; n_ins int := 0; n_upd int := 0; n_rem int := 0; n_skip int := 0; n_tmp int;
begin
  select * into lg from public.ta_leagues where code = p_league;
  if not found then raise exception 'campionato % sconosciuto', p_league; end if;
  if p_kind not in ('results','fixtures') then raise exception 'tipo % non valido', p_kind; end if;
  -- la fonte di riferimento per i nomi è football-data; dove manca, Open Matchday
  v_canon := p_source like 'fd%' or lg.fd_kind is null;

  for r in select value from jsonb_array_elements(p_rows) loop
    n_in := n_in + 1;
    v_h := public.ta_resolve_team(lg.country, r->>'home', v_canon);
    v_a := public.ta_resolve_team(lg.country, r->>'away', v_canon);
    if v_h = v_a then n_skip := n_skip + 1; continue; end if;
    x := jsonb_populate_record(null::public.ta_matches, r);
    if x.match_date is null then n_skip := n_skip + 1; continue; end if;
    v_fin := p_kind = 'results' and x.fthg is not null and x.ftag is not null;
    if p_kind = 'results' and not v_fin then n_skip := n_skip + 1; continue; end if;

    v_id := null;
    if lg.multi_meeting then
      select id into v_id from public.ta_matches
       where league = p_league and season = p_season and home_id = v_h and away_id = v_a
         and abs(match_date - x.match_date) <= 10 and not (id = any(touched))
       order by abs(match_date - x.match_date) limit 1;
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
        src_result, src_fixture)
      values (
        p_league, p_season, x.match_date, x.kickoff, v_h, v_a, case when v_fin then 'finished' else 'scheduled' end,
        case when v_fin then x.fthg end, case when v_fin then x.ftag end,
        case when v_fin then x.hthg end, case when v_fin then x.htag end,
        x.sh_h, x.sh_a, x.sot_h, x.sot_a, x.fo_h, x.fo_a, x.co_h, x.co_a, x.ye_h, x.ye_a, x.re_h, x.re_a,
        x.o_h, x.o_d, x.o_a, x.o_o25, x.o_u25, x.c_h, x.c_d, x.c_a, x.c_o25, x.c_u25, x.bf_h, x.bf_d, x.bf_a,
        case when v_fin then x.goal_min end, case when v_fin then x.goal_by end,
        case when v_fin then p_source end, case when not v_fin then p_source end)
      returning id into v_id;
      n_ins := n_ins + 1;
    else
      select * into m from public.ta_matches where id = v_id for update;
      nm := m;
      if v_fin or m.status <> 'finished' then
        nm.match_date := x.match_date;
        nm.kickoff := coalesce(x.kickoff, m.kickoff);
      else
        nm.kickoff := coalesce(m.kickoff, x.kickoff);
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
          src_result = nm.src_result, src_fixture = nm.src_fixture, updated_at = now()
        where id = v_id;
        n_upd := n_upd + 1;
      end if;
    end if;
    touched := touched || v_id;
  end loop;

  if p_replace and p_kind = 'fixtures' then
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
  values (p_league, p_season, p_source, p_kind, true, n_in, n_ins, n_upd, n_rem,
          case when n_skip > 0 then n_skip || ' righe scartate' end);

  return jsonb_build_object('rows', n_in, 'inserted', n_ins, 'updated', n_upd, 'removed', n_rem, 'skipped', n_skip);
end $$;

-- Austria e Belgio entrano nei giri automatici (un campionato al minuto dalle :30, 19 campionati: fino alle :48).
select public.ta_schedule_leagues();
