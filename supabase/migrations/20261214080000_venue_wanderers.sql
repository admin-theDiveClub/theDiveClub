-- A new venue: The Wanderers Club, Illovo (UV, 14 Dec).
--
-- From what UV sent: the Google Maps listing (address, phone) and the club's
-- own snooker page, https://www.thewanderersclub.co.za/pages/sports-snooker
-- (tables, hours, league nights, the words in About). The hours are the snooker
-- room's, not the whole club's.
--
-- No owner or staff, on purpose: UV adds Rafique Limbada, the club's Head of
-- Snooker, as its owner once he has made his account. Until then nobody but the
-- site owner can tie a competition to it, list it as played at or edit it
-- (docs/systems/foundations.md, "Venues"). His own phone and email are on the
-- club's page but are left off here: they are his, not the club's.

insert into public.tbl_venues (name, slug, description, address, area, city, maps_url, table_count, table_note, phone, website_url, hours_note) values
	('The Wanderers Club', 'the-wanderers-club',
		'The snooker room has 11 full-size tables, including tournament-spec tables, with electronic scoring and live-stream capability. Complimentary tuition is offered to new young players.',
		'21 North St', 'Illovo', 'Johannesburg',
		'https://maps.app.goo.gl/THeC29s2sQERLYY78', 11, 'Full-size snooker', '011 788 5010',
		'https://www.thewanderersclub.co.za/pages/sports-snooker',
		'The snooker room''s hours. League Monday to Thursday, 19:00 to 23:00.');

insert into public.tbl_venue_hours (venue_id, day_of_week, opens_at, closes_at)
select v.id, h.day_of_week, time '07:00', h.closes_at
from public.tbl_venues v
cross join (values
	(1, time '23:00'),
	(2, time '23:00'),
	(3, time '23:00'),
	(4, time '23:00'),
	(5, time '23:00'),
	(6, time '23:00'),
	(7, time '21:00')
) as h(day_of_week, closes_at)
where v.slug = 'the-wanderers-club';
