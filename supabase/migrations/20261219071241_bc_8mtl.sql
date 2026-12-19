-- BC 8MTL (UV, 19 Dec): the 8-Ball Mainstream league and both Annual Scotch
-- Doubles in one championship, every season 2026/27. Read from the live
-- database on 19 Dec:
--
--   What                                 Event (was)            Season (was)                  now
--   The league (series b4601f93)         8-Ball Mainstream      2026-27 (its season)          Team League, 2026/27
--   Scotch doubles, Rivonia (720e29e4)   Annual Scotch Doubles  Annual Scotch Doubles         Scotch Doubles, 2026/27
--   Scotch doubles, Randpark (b4a165b4)  Annual Scotch Doubles  (the same series)             Scotch Doubles 2.0, 2026/27
--
-- A league's name is its series and its season the competition; a tournament's
-- the other way round, so each is set where its page reads it. The two scotch
-- doubles are one recurring series, so they share one season name. No category.
-- Each row is its live id and its names as read, so a row changed since, and
-- a fresh local database, are left alone.

create temporary table bc_names (competition_id uuid, event_was text, season_was text, event text, season text);
insert into bc_names values
	('4e1881d2-2988-441b-a6cb-e8647d2d4b33'::uuid, '8-Ball Mainstream', '2026-27', 'Team League', '2026/27'),
	('720e29e4-fddc-400d-936e-02a9c79c7a30'::uuid, 'Annual Scotch Doubles', 'Annual Scotch Doubles', 'Scotch Doubles', '2026/27'),
	('b4a165b4-d904-468b-b2c9-5d66b9dae948'::uuid, 'Annual Scotch Doubles', 'Annual Scotch Doubles', 'Scotch Doubles 2.0', '2026/27');

-- Only a row still as it was read: a league's event is its series' name, a tournament's its own
delete from bc_names n
where not exists (select 1 from public.tbl_competitions c
	join public.tbl_series s on s.id = c.series_id
	where c.id = n.competition_id
		and case s.called when 'league' then s.name = n.event_was and c.name = n.season_was
			else c.name = n.event_was and s.name = n.season_was end);

-- The championship, once, and only where there is something to put in it
insert into public.tbl_championships (name)
select 'BC 8MTL'
where exists (select 1 from bc_names)
	and not exists (select 1 from public.tbl_championships where name = 'BC 8MTL');

-- The series: in it, and its name (a league's event, a tournament's season)
update public.tbl_series s
set championship_id = (select ch.id from public.tbl_championships ch where ch.name = 'BC 8MTL' order by ch.created_at limit 1),
	name = case s.called when 'league' then n.event else n.season end,
	name_own = true
from bc_names n
join public.tbl_competitions c on c.id = n.competition_id
where s.id = c.series_id;

-- The competitions: a league's season, a tournament's event
update public.tbl_competitions c
set name = case s.called when 'league' then n.season else n.event end
from bc_names n, public.tbl_series s
where c.id = n.competition_id and s.id = c.series_id;

drop table bc_names;
