-- The BSA and SABF imports, named as their championship holds them (UV, 19 Dec):
-- each event takes the name its season had, and the season takes the date
-- that was in it. Read from the live database on 19 Dec:
--
--   Championship          Event (was)       Season (was)                   Event, Season now
--   SABF Nationals        SABF Nationals    Men’s 26                       Men’s, 2026
--   SABF Nationals        SABF Nationals    Men’s Opening Comp 26          Men’s Opening Comp, 2026
--   SABF Nationals        SABF Nationals    Men's Trials, Gauteng, 2025    Men's Trials, Gauteng, 2025
--   BSA GP Championship   BSA GP Champ…     Masters Singles 26/27          Masters Singles, 2026/27
--   BSA GP Championship   BSA GP Champ…     Men’s Singles 26/27            Men’s Singles, 2026/27
--   BSA GP Championship   BSA GP Champ…     Seniors Singles 26/27          Seniors Singles, 2026/27
--
-- The Gauteng trials, renamed SABF Nationals since 20261218210044 ran, join
-- that championship, Men's. Each row is its live id and its name as it was,
-- so anywhere else (a fresh local database) nothing changes. The seasons' names
-- stay their own (name_own), so a later save never puts the event's back.

create temporary table championship_names (id uuid, event_was text, season_was text, event text, season text, category text);
insert into championship_names values
	('39f16458-3449-4ae5-80b0-dd3663de7e28'::uuid, 'SABF Nationals', 'Men’s 26', 'Men’s', '2026', 'men'),
	('f059caff-f376-424b-8c96-e6be99eb00f2'::uuid, 'SABF Nationals', 'Men’s Opening Comp 26', 'Men’s Opening Comp', '2026', 'men'),
	('1c39f49a-efd9-4700-ac30-b8431e11bc86'::uuid, 'SABF Nationals', 'Men''s Trials, Gauteng, 2025', 'Men''s Trials, Gauteng', '2025', 'men'),
	('ac0850fb-158d-442c-8ade-228eefa0226e'::uuid, 'BSA GP Championship', 'Masters Singles 26/27', 'Masters Singles', '2026/27', 'masters'),
	('0bc44022-6ec2-4143-a8d5-8062003445e8'::uuid, 'BSA GP Championship', 'Men’s Singles 26/27', 'Men’s Singles', '2026/27', 'men'),
	('193c5f8c-d0ff-4ccd-aede-7da6ac2ef496'::uuid, 'BSA GP Championship', 'Seniors Singles 26/27', 'Seniors Singles', '2026/27', 'seniors');

-- Only a row still as it was read
delete from championship_names n
where not exists (select 1 from public.tbl_competitions c
	join public.tbl_series s on s.id = c.series_id
	where c.id = n.id and c.name = n.event_was and s.name = n.season_was);

update public.tbl_series s
set name = n.season,
	name_own = true,
	category = n.category,
	championship_id = coalesce(s.championship_id,
		(select ch.id from public.tbl_championships ch where ch.name = n.event_was order by ch.created_at limit 1))
from championship_names n
join public.tbl_competitions c on c.id = n.id
where s.id = c.series_id;

update public.tbl_competitions c
set name = n.event
from championship_names n
where c.id = n.id;

drop table championship_names;
