-- Add to Championship (migration 20261220101537_add_to_championship): from an
-- event's Details card, the site owner puts a tournament or a league into a
-- championship as an event and a season, or takes it out.
begin;
\ir _helpers.psql
select plan(22);

select tests.create_user('Atc Owner') as owner \gset
select tests.create_user('Atc Dee') as dee \gset
insert into public.tbl_venue_staff (venue_id, user_id, role)
select id, :'owner', 'owner' from public.tbl_venues where slug = 'the-dive-club';

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Atc Import', tests.rules()) as t \gset
select public.tdc_create_league_with_season('Atc League', tests.rules('{"team_size": 1}')) as l \gset
select tests.sign_out();
select series_id as ts from public.tbl_competitions where id = :'t' \gset
select series_id as ls from public.tbl_competitions where id = :'l' \gset

select tests.sign_in(:'owner');
select public.tdc_create_championship('Atc Nationals') as ch \gset
select public.tdc_create_championship('Atc GP') as gp \gset
select tests.sign_out();
-- An event already in it: Atc Knockout, 2025
select tests.sign_in(:'owner');
select public.tdc_create_tournament('Atc Knockout', tests.rules()) as k \gset
select tests.sign_out();
update public.tbl_series set championship_id = :'ch', name = '2025', name_own = true
where id = (select series_id from public.tbl_competitions where id = :'k');
update public.tbl_competitions set starts_on = current_date - 400 where id = :'k';

-- ─── Who may ───
select tests.sign_in(:'dee');
select is(public.tdc_event_championship(:'t'), '{"may": false}'::jsonb, 'a director may not: the button is greyed');
select throws_ok(format($$ select public.tdc_set_event_championship(%L, %L, 'Men''s', '2026') $$, :'t', :'ch'),
	'P0001', 'Only the site owner puts an event in a championship.', 'and is refused');
select tests.sign_out();
select tests.sign_in_anon();
select throws_ok(format($$ select public.tdc_event_championship(%L) $$, :'t'), '42501', null, 'a visitor cannot read it');
select tests.sign_out();

-- ─── The read ───
select tests.sign_in(:'owner');
select public.tdc_event_championship(:'t') as r \gset
select is((:'r'::jsonb)->>'may', 'true', 'the owner may');
select is(((:'r'::jsonb)->>'kind') || ' ' || ((:'r'::jsonb)->>'event') || ' [' || ((:'r'::jsonb)->>'season') || '] '
	|| coalesce((:'r'::jsonb)->>'championship_id', 'none'), 'tournament Atc Import [] none', 'where it is now: its name, no season of its own, in none');
select is((select (c->'events') || (c->'seasons') from jsonb_array_elements((:'r'::jsonb)->'championships') c where c->>'championship_id' = :'ch'),
	'["Atc Knockout", "2025"]'::jsonb, 'each championship''s events and seasons by name');
select is(jsonb_array_length((:'r'::jsonb)->'championships'), jsonb_array_length(public.tdc_championships()), 'every championship');

-- ─── A tournament: an existing event, a new season ───
select throws_ok(format($$ select public.tdc_set_event_championship(%L, %L, ' ', '2026') $$, :'t', :'ch'),
	'P0001', 'The event''s name is 2 to 120 characters.', 'an event is named');
select throws_ok(format($$ select public.tdc_set_event_championship(%L, %L, 'Atc Knockout', '') $$, :'t', :'ch'),
	'P0001', 'The season''s name is 2 to 120 characters.', 'and a season');
select throws_ok(format($$ select public.tdc_set_event_championship(%L, gen_random_uuid(), 'Atc Knockout', '2026') $$, :'t'),
	'P0001', null, 'no championship that is not there');
select lives_ok(format($$ select public.tdc_set_event_championship(%L, %L, ' Atc Knockout ', '2026 ') $$, :'t', :'ch'), 'added');
select tests.sign_out();
select is((select c.name || ' · ' || s.name || ' · ' || s.name_own || ' · ' || (s.championship_id = :'ch') || ' · ' || coalesce(s.category, 'no category')
	from public.tbl_competitions c join public.tbl_series s on s.id = c.series_id where c.id = :'t'),
	'Atc Knockout · 2026 · true · true · no category', 'the tournament is the event, its series the season, in the championship');
select tests.sign_in(:'owner');
select is((select (c->'events') || (c->'seasons') from jsonb_array_elements(public.tdc_event_championship(:'t')->'championships') c where c->>'championship_id' = :'ch'),
	'["Atc Knockout", "2026", "2025"]'::jsonb, 'the event once, the seasons newest first');
select is(public.tdc_championship_view(:'ch')->'series' @> jsonb_build_array(jsonb_build_object('series_id', :'ts', 'name', '2026')), true, 'its page has it');

-- ─── A league: its name the event, its season's name the season ───
select lives_ok(format($$ select public.tdc_set_event_championship(%L, %L, 'Atc Team League', '2026/27') $$, :'l', :'gp'), 'a league added');
select tests.sign_out();
select is((select s.name || ' · ' || c.name || ' · ' || (s.championship_id = :'gp') from public.tbl_competitions c join public.tbl_series s on s.id = c.series_id where c.id = :'l'),
	'Atc Team League · 2026/27 · true', 'the league renamed as the event, its season as the season');
select tests.sign_in(:'owner');
select is((public.tdc_event_championship(:'l')->>'kind') || ' ' || (public.tdc_event_championship(:'l')->>'event') || ' ' || (public.tdc_event_championship(:'l')->>'season'),
	'league Atc Team League 2026/27', 'read back where it is');

-- ─── Moved, then taken out with its names ───
select lives_ok(format($$ select public.tdc_set_event_championship(%L, %L, 'Atc Knockout', '2026') $$, :'t', :'gp'), 'moved to another');
select lives_ok(format($$ select public.tdc_set_event_championship(%L, null) $$, :'t'), 'taken out');
select tests.sign_out();
select is((select c.name || ' · ' || s.name || ' · ' || coalesce(s.championship_id::text, 'none') from public.tbl_competitions c join public.tbl_series s on s.id = c.series_id where c.id = :'t'),
	'Atc Knockout · 2026 · none', 'out of it, its names kept');

-- ─── A league night's own tournament goes with its league ───
insert into public.tbl_stages (competition_id, position, name, format)
	select :'l', coalesce(max(position), 0) + 1, 'Night 1', 'round_robin' from public.tbl_stages where competition_id = :'l'
	returning id as night \gset
update public.tbl_competitions set night_stage_id = :'night' where id = :'t';
select tests.sign_in(:'owner');
select is(public.tdc_event_championship(:'t'), '{"may": false}'::jsonb, 'a night''s tournament: greyed');
select throws_ok(format($$ select public.tdc_set_event_championship(%L, %L, 'Atc Knockout', '2026') $$, :'t', :'ch'),
	'P0001', 'A league night''s own tournament goes with its league. Add the league instead.', 'and refused');
select tests.sign_out();

select * from finish();
rollback;
