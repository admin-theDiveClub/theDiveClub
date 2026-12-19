-- BSA Nationals' team event (UV, 19 Dec: "add the tournament I just added to the BSA
-- championship and update event and season names"): the 2025/2026 BSA blackball men's team
-- championships, imported from CueScore 78051763, named as the singles were (20261219083524).
-- Read from the live database on 19 Dec:
--
--   Event, Season (was, both the same)                              now
--   2025/2026 BSA Blackball Mens Championships                      Men’s Teams, 2025/2026, BSA Nationals
--   2025/2026 BSA Blackball Mens Championships · Round 1            Men’s Teams · Round 1, 2025/2026
--
-- Round 1 (each team playing itself) is renamed to match but kept out of the championship, so
-- its frames are not in BSA Nationals' standings (UV, 19 Dec: "Sometimes they include the stats
-- in final rankings and sometimes they don't"). Category Men's; the seasons' names are their own
-- (name_own). Each row is its live id and its names as read, so a row changed since, and a fresh
-- local database, are left alone.

create temporary table bsa_names (id uuid, event_was text, event text, season text, in_championship boolean);
insert into bsa_names values
	('00c767a4-b4a8-4d4c-aaa3-9c1d4b68e1ac'::uuid, '2025/2026 BSA Blackball Mens Championships', 'Men’s Teams', '2025/2026', true),
	('47402bda-2e43-49a5-9da4-5ce0abad28ca'::uuid, '2025/2026 BSA Blackball Mens Championships · Round 1', 'Men’s Teams · Round 1', '2025/2026', false);

-- Only a row still as it was read
delete from bsa_names n
where not exists (select 1 from public.tbl_competitions c
	join public.tbl_series s on s.id = c.series_id
	where c.id = n.id and c.name = n.event_was and s.name = n.event_was
		and s.championship_id is null);

update public.tbl_series s
set championship_id = case when n.in_championship
		then (select ch.id from public.tbl_championships ch where ch.name = 'BSA Nationals' order by ch.created_at limit 1) end,
	name = n.season,
	name_own = true,
	category = 'men'
from bsa_names n
join public.tbl_competitions c on c.id = n.id
where s.id = c.series_id;

update public.tbl_competitions c
set name = n.event
from bsa_names n
where c.id = n.id;

drop table bsa_names;
