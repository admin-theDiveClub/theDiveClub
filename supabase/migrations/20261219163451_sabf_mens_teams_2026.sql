-- SABF Men's Teams 2026 (UV, 19 Dec): the team event just imported from
-- CueScore, into SABF Nationals beside 2025's. Read from the live database:
--
--   CueScore (80461798)                       League (was)                             Season (was)   now
--   SABF - MENS NATIONAL CHAMPIONSHIP 2026    SABF - MENS NATIONAL CHAMPIONSHIP 2026   the same       Men’s Teams, 2026
--
-- A team import is a league: its event is the series' name and its season the
-- competition's. Category Men's. Only while the row is still as it was read,
-- so anywhere else (a fresh local database) nothing changes.

create temporary table sabf_teams_2026 (competition_id uuid, series_id uuid);
insert into sabf_teams_2026
select c.id, c.series_id
from public.tbl_competitions c
join public.tbl_series s on s.id = c.series_id and s.called = 'league'
where c.id = '7acf3b64-2c5d-45e7-ac8b-876f013e580c'
	and c.name = 'SABF - MENS NATIONAL CHAMPIONSHIP 2026'
	and s.name = 'SABF - MENS NATIONAL CHAMPIONSHIP 2026';

update public.tbl_series s
set name = 'Men’s Teams',
	name_own = true,
	category = 'men',
	championship_id = coalesce(s.championship_id,
		(select ch.id from public.tbl_championships ch where ch.name = 'SABF Nationals' order by ch.created_at limit 1))
from sabf_teams_2026 t
where s.id = t.series_id;

update public.tbl_competitions c
set name = '2026'
from sabf_teams_2026 t
where c.id = t.competition_id;

drop table sabf_teams_2026;
