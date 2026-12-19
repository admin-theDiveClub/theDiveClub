-- The SABF men's national championship, two years of it (UV, 19 Dec: "This is
-- now the 2026 season of the tournament we already have"). Read from the live
-- database on 19 Dec:
--
--   CueScore                                                 Event, Season (was)                                  now
--   SABF Mens Singles National Championships 2025 (56061907)  Men’s Knockout, 2026                                Men’s Knockout, 2025
--   SABF - MENS SINGLES NATIONAL CHAMPIONSHIP 2026 (80491657) SABF - MENS SINGLES NATIONAL CHAMPIONSHIP 2026, the same   Men’s Knockout, 2026
--
-- Both under SABF Nationals, Men's. Each row is its live id and its names as
-- read, so a row changed since, and a fresh local database, are left alone.
-- The seasons' names are their own (name_own), so a later save keeps them.

create temporary table sabf_names (id uuid, event_was text, season_was text, event text, season text);
insert into sabf_names values
	('39f16458-3449-4ae5-80b0-dd3663de7e28'::uuid, 'Men’s Knockout', '2026', 'Men’s Knockout', '2025'),
	('ff4ef137-8276-4f45-9f22-dda1c346b865'::uuid, 'SABF - MENS SINGLES NATIONAL CHAMPIONSHIP 2026', 'SABF - MENS SINGLES NATIONAL CHAMPIONSHIP 2026', 'Men’s Knockout', '2026');

-- Only a row still as it was read
delete from sabf_names n
where not exists (select 1 from public.tbl_competitions c
	join public.tbl_series s on s.id = c.series_id
	where c.id = n.id and c.name = n.event_was and s.name = n.season_was);

update public.tbl_series s
set name = n.season,
	name_own = true,
	category = 'men',
	championship_id = coalesce(s.championship_id,
		(select ch.id from public.tbl_championships ch where ch.name = 'SABF Nationals' order by ch.created_at limit 1))
from sabf_names n
join public.tbl_competitions c on c.id = n.id
where s.id = c.series_id;

update public.tbl_competitions c
set name = n.event
from sabf_names n
where c.id = n.id;

drop table sabf_names;
