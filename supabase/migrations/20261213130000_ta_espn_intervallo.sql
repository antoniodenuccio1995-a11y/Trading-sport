-- 1.20.1 · Risultato all'intervallo dai minuti ESPN dove la fonte principale non lo dà
-- (Austria, Danimarca: i file "new" di football-data non hanno il primo tempo).
-- ESPN distingue "45'+2'" (primo tempo) dal 47' del secondo, quindi il conto è sicuro.
create or replace function public.ta_set_goals(p_rows jsonb, p_source text)
returns int language plpgsql set search_path = public
as $$
declare n int := 0; r jsonb; m public.ta_matches; v_gm text; v_gb text; v_hh int; v_ha int;
  v_goals boolean; v_ht boolean;
begin
  for r in select value from jsonb_array_elements(p_rows) loop
    select * into m from public.ta_matches where id = (r->>'id')::bigint and status = 'finished' for update;
    if not found then continue; end if;
    v_gm := r->>'goal_min'; v_gb := nullif(r->>'goal_by', '');
    v_hh := (r->>'hthg')::int; v_ha := (r->>'htag')::int;
    if not public.ta_goal_complete(v_gm, m.fthg, m.ftag) then continue; end if;
    v_goals := true;
    if public.ta_goal_complete(m.goal_min, m.fthg, m.ftag) and m.goal_min ~ '[ha]' and (v_gm !~ '[ha]' or m.goal_by is not null) then v_goals := false; end if;
    if m.goal_min is not distinct from v_gm and m.goal_by is not distinct from v_gb then v_goals := false; end if;
    v_ht := m.hthg is null and m.htag is null and v_hh is not null and v_ha is not null
            and v_hh <= m.fthg and v_ha <= m.ftag;
    if not v_goals and not v_ht then continue; end if;
    update public.ta_matches set
      goal_min = case when v_goals then v_gm else goal_min end,
      goal_by = case when v_goals then v_gb else goal_by end,
      hthg = case when v_ht then v_hh else hthg end,
      htag = case when v_ht then v_ha else htag end,
      src_result = public.ta_src_add(src_result, p_source), updated_at = now()
     where id = m.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.ta_set_goals(jsonb, text) from public, anon, authenticated;
grant execute on function public.ta_set_goals(jsonb, text) to service_role;
