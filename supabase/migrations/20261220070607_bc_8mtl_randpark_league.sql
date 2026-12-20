-- BC 8MTL's second league (UV, 20 Dec): Randpark's team league, imported from
-- CueScore (90115741) and named on its page, into the BC 8MTL championship
-- beside Rivonia's 8BMTL and both Scotch Doubles. Read from the live database:
--
--   Series (league)   Season    Competition                              Championship (was)   now
--   8BMTL 2.0         2026/27   18ead46a-5b13-4953-982d-dbf72f42e887     none                 BC 8MTL
--
-- Names stay as they are. Only while the row is still as it was read, and only
-- into a BC 8MTL that exists, so anywhere else (a fresh local database) nothing
-- changes.

update public.tbl_series s
set championship_id = (select ch.id from public.tbl_championships ch where ch.name = 'BC 8MTL' order by ch.created_at limit 1)
from public.tbl_competitions c
where c.series_id = s.id
	and c.id = '18ead46a-5b13-4953-982d-dbf72f42e887'
	and c.cuescore_id = 90115741
	and c.name = '2026/27'
	and s.called = 'league'
	and s.name = '8BMTL 2.0'
	and s.championship_id is null
	and exists (select 1 from public.tbl_championships ch where ch.name = 'BC 8MTL');
