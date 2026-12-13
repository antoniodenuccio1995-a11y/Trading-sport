-- Belgio acceso nella 1.20: Open Matchday scrive i nomi delle squadre in modo diverso da football-data.
-- Si uniscono le copie (il nome di Open Matchday resta come alias) e si tolgono le partite doppie
-- della stagione in corso (il campionato ha i play-off, quindi l'unione non le toglie da sola):
-- resta la riga di football-data, che la sincronizzazione successiva completa con l'altra fonte.
do $$
declare p record;
begin
  for p in select * from (values
    ('Cercle Brugge KSV', 'Cercle Brugge'), ('KAA Gent', 'Gent'), ('KV Kortrijk', 'Kortrijk'),
    ('KV Mechelen', 'Mechelen'), ('KVC Westerlo', 'Westerlo'), ('OH Leuven', 'Oud-Heverlee Leuven'),
    ('Racing Genk', 'Genk'), ('Royal Charleroi SC', 'Charleroi'), ('Sint-Truidense', 'St Truiden'),
    ('Standard Liege', 'Standard'), ('Union St.-Gilloise', 'St. Gilloise'), ('Waasland-Beveren', 'Beveren'),
    ('Zulte-Waregem', 'Waregem')) as v(from_name, into_name)
  loop
    if exists (select 1 from public.ta_teams where country = 'BEL' and name = p.from_name)
       and exists (select 1 from public.ta_teams where country = 'BEL' and name = p.into_name) then
      perform public.ta_merge_team(
        (select id from public.ta_teams where country = 'BEL' and name = p.from_name),
        (select id from public.ta_teams where country = 'BEL' and name = p.into_name));
    end if;
  end loop;
end $$;

delete from public.ta_matches m
 where m.league = 'B1' and m.season = '2026/27' and coalesce(m.src_result, m.src_fixture) not like '%fd%'
   and exists (select 1 from public.ta_matches o
                where o.league = m.league and o.season = m.season and o.id <> m.id
                  and o.home_id = m.home_id and o.away_id = m.away_id
                  and abs(o.match_date - m.match_date) <= 3
                  and coalesce(o.src_result, o.src_fixture) like '%fd%');
