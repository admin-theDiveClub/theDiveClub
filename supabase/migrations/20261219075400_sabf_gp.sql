-- SABF GP (UV, 19 Dec): the Gauteng men's trials out of SABF Nationals, where
-- they gave false results in the combined views, into a championship of their
-- own. Read from the live database on 19 Dec:
--
--   Event (was)              Season   Championship (was)      now
--   Men's Trials, Gauteng    2025     SABF Nationals          Men's Provincial Trials, 2025, SABF GP
--
-- The season and its category, Men's, stay. Only while the row is still as it
-- was read, so anywhere else (a fresh local database) nothing is made.

create temporary table sabf_gp (competition_id uuid, series_id uuid);
insert into sabf_gp
select c.id, c.series_id
from public.tbl_competitions c
join public.tbl_series s on s.id = c.series_id
join public.tbl_championships ch on ch.id = s.championship_id and ch.name = 'SABF Nationals'
where c.id = '1c39f49a-efd9-4700-ac30-b8431e11bc86'
	and c.name = 'Men''s Trials, Gauteng' and s.name = '2025';

insert into public.tbl_championships (name)
select 'SABF GP'
where exists (select 1 from sabf_gp)
	and not exists (select 1 from public.tbl_championships where name = 'SABF GP');

update public.tbl_series s
set championship_id = (select ch.id from public.tbl_championships ch where ch.name = 'SABF GP' order by ch.created_at limit 1)
from sabf_gp g
where s.id = g.series_id;

update public.tbl_competitions c
set name = 'Men''s Provincial Trials'
from sabf_gp g
where c.id = g.competition_id;

drop table sabf_gp;
