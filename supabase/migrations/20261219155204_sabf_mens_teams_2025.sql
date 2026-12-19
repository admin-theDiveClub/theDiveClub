-- SABF Men's Teams 2025 (UV, 19 Dec): the team event just imported from
-- CueScore, into SABF Nationals with its names. Read from the live database:
--
--   CueScore (56037703)                      League (was)                            Season (was)    now
--   SABF Mens National Championships 2025    SABF Mens National Championships 2025   the same        Men’s Teams, 2025
--
-- A team import is a league: its event is the series' name and its season the
-- competition's. Category Men's. Only while the row is still as it was read,
-- so anywhere else (a fresh local database) nothing changes.

create temporary table sabf_teams (competition_id uuid, series_id uuid);
insert into sabf_teams
select c.id, c.series_id
from public.tbl_competitions c
join public.tbl_series s on s.id = c.series_id and s.called = 'league'
where c.id = '9fc17f19-f5b1-439f-b03b-df2309ad7247'
	and c.name = 'SABF Mens National Championships 2025'
	and s.name = 'SABF Mens National Championships 2025';

update public.tbl_series s
set name = 'Men’s Teams',
	name_own = true,
	category = 'men',
	championship_id = coalesce(s.championship_id,
		(select ch.id from public.tbl_championships ch where ch.name = 'SABF Nationals' order by ch.created_at limit 1))
from sabf_teams t
where s.id = t.series_id;

update public.tbl_competitions c
set name = '2025'
from sabf_teams t
where c.id = t.competition_id;

drop table sabf_teams;
