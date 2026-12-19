-- BSA Nationals (UV, 19 Dec): the two BSA blackball men's singles imports in a
-- championship of their own, one event over two seasons. Read from the live
-- database on 19 Dec:
--
--   Event, Season (was, both the same)                    now
--   2024/2025 BSA Blackball Mens Singles Championship     Men’s Singles, 2024/2025, BSA Nationals
--   2025/2026 BSA Blackball Mens Singles Championship     Men’s Singles, 2025/2026, BSA Nationals
--
-- Category Men's, as the other men's events. The seasons' names are their own
-- (name_own), so a later save keeps them. Each row is its live id and its names
-- as read, so a row changed since, and a fresh local database, are left alone.

create temporary table bsa_names (id uuid, event_was text, event text, season text);
insert into bsa_names values
	('d684df0b-abd3-4c7e-9edb-019a373d7ddb'::uuid, '2024/2025 BSA Blackball Mens Singles Championship', 'Men’s Singles', '2024/2025'),
	('8588bce5-7e1a-4a34-9d20-b2b761c561df'::uuid, '2025/2026 BSA Blackball Mens Singles Championship', 'Men’s Singles', '2025/2026');

-- Only a row still as it was read
delete from bsa_names n
where not exists (select 1 from public.tbl_competitions c
	join public.tbl_series s on s.id = c.series_id
	where c.id = n.id and c.name = n.event_was and s.name = n.event_was
		and s.championship_id is null);

-- The championship, once, and only where there is something to put in it
insert into public.tbl_championships (name)
select 'BSA Nationals'
where exists (select 1 from bsa_names)
	and not exists (select 1 from public.tbl_championships where name = 'BSA Nationals');

update public.tbl_series s
set championship_id = (select ch.id from public.tbl_championships ch where ch.name = 'BSA Nationals' order by ch.created_at limit 1),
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
