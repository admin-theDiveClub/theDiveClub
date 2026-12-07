-- A league's nights and running them (migration 20261207140411;
-- docs/design/new-ui.md §5.3, §5.5 to §5.7, chunk P4).
--
--   the season's schedule settings take the tables in use and tables a match
--   tdc_make_league_schedule: from the kept settings, the first night on the
--     night of the week, skipped nights jumped, the time, the tables in use;
--     refuses a second time without replace; only whoever runs it
--   the nights in tdc_competition_view (stages)
--   tdc_league_draw: the fixtures with their night and the director's score
--   a night's own rules: laid over the season's when its match is made, and
--     onto matches made and untouched; never the sport
--   a director's score on a league match: only whoever runs the league; a
--     draft counts for nothing, a published one counts in the standings, a
--     walkover's frames as walkovers; cleared, it counts no more
--   tdc_set_league_night, tdc_start_league_night, tdc_remove_league_night
--   the public standings say who is still in the league
--   tdc_competition_kind; tdc_create_league_with_season
begin;
\ir _helpers.psql
select plan(52);

select tests.create_user('Ln Dee') as dee \gset
select tests.create_user('Ln Ann') as ann \gset
select tests.create_user('Ln Bob') as bob \gset
select tests.create_user('Ln Cy') as cy \gset
select tests.create_user('Ln Dan') as dan \gset
select tests.player_of(:'dee') as pdee \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset
select tests.player_of(:'cy') as pcy \gset
select tests.player_of(:'dan') as pdan \gset

insert into public.tbl_venues (name, slug) values ('Ln One', 'ln-one') returning id as one \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'one', :'dee', 'admin');

select tests.sign_in(:'dee');
select public.tdc_create_league('Ln Singles', tests.rules('{"team_size": 1}')) as league \gset
-- 4 Jan 2027 is a Monday
select public.tdc_create_league_season(:'league', 'Summer', p_starts_on => '2027-01-04', p_ends_on => '2027-03-29') as season \gset
select public.tdc_set_league_season_venues(:'season', array[:'one']::uuid[]);
select public.tdc_update_league_season(:'season', p_is_listed => true);
select public.tdc_add_league_entrant(:'season', :'pann');
select public.tdc_add_league_entrant(:'season', :'pbob');
select public.tdc_add_league_entrant(:'season', :'pcy');
select public.tdc_add_league_entrant(:'season', :'pdan');
select public.tdc_create_tournament('Ln Cup', tests.rules()) as cup \gset
select (public.tdc_league_season_info(:'season')).rules ->> 'win_condition_target' as target \gset

-- ─── The schedule settings: the tables ───

select throws_like(format($$ select public.tdc_set_league_season_schedule(%L, '{"tables": [0]}') $$, :'season'),
	'%Tables are numbered 1 to 999.%', 'a table numbered 0 is refused');
select throws_like(format($$ select public.tdc_set_league_season_schedule(%L, '{"tables_per_match": 21}') $$, :'season'),
	'%up to 20 tables%', 'more than 20 tables a match is refused');
select lives_ok(format($$ select public.tdc_set_league_season_schedule(%L,
	'{"meets": 1, "per_night": 1, "weekday": 2, "every": 1, "time": "19:30", "skipped": ["2027-01-13"], "tables": [3, 4], "tables_per_match": 1}') $$, :'season'),
	'the schedule settings kept, the tables in use and tables a match among them');

-- ─── Make the schedule ───

select tests.sign_in(:'ann');
select throws_like(format($$ select public.tdc_make_league_schedule(%L) $$, :'season'),
	'Only the people running this league can make its schedule.', 'a player cannot make the schedule');
select tests.sign_in(:'dee');
select is(public.tdc_make_league_schedule(:'season'), 6, 'four players, each pair once: six fixtures');
select is((select jsonb_array_length((public.tdc_competition_view(:'season'))->'stages')), 3, 'three nights, in the view''s stages');
select is((select string_agg(to_char((e->>'starts_at')::timestamptz at time zone 'Africa/Johannesburg', 'YYYY-MM-DD HH24:MI'), ' | ' order by (e->>'position')::int)
		from jsonb_array_elements((public.tdc_competition_view(:'season'))->'stages') e),
	'2027-01-06 19:30 | 2027-01-20 19:30 | 2027-01-27 19:30',
	'the first Wednesday on or after the first date, at the time, the skipped night jumped');
select is((select string_agg(e->>'fixtures', ',' order by (e->>'position')::int)
		from jsonb_array_elements((public.tdc_competition_view(:'season'))->'stages') e), '2,2,2', 'each night holding its two fixtures');
select is((select string_agg(array_to_string(table_numbers, '+'), ',' order by position) from public.tdc_league_draw(:'season') where night = 1),
	'3,4', 'the tables in use handed to the night''s matches, by their own numbers');
select throws_like(format($$ select public.tdc_make_league_schedule(%L) $$, :'season'),
	'This season already has fixtures%', 'a second time needs to be told to replace');
select is(public.tdc_make_league_schedule(:'season', true), 6, 'replaced when told to');
select throws_like(format($$ select public.tdc_make_league_schedule(%L) $$, :'cup'),
	'TDC (Error): league season % not found.', 'not a tournament');

-- ─── The draw read ───

select is((select count(*)::int from public.tdc_league_draw(:'season')), 6, 'the draw read: every fixture');
select is((select count(distinct stage_id)::int from public.tdc_league_draw(:'season')), 3, 'each with its night''s stage');
select is((select bool_or(overridden or published) from public.tdc_league_draw(:'season')), false, 'nothing scored or published yet');
select tests.sign_in_anon();
select throws_ok(format($$ select * from public.tdc_league_draw(%L) $$, :'season'), '42501', null, 'signed out, the draw read is not offered');
select tests.sign_in(:'dee');

select stage_id as n1 from public.tdc_league_draw(:'season') where night = 1 limit 1 \gset
select stage_id as n2 from public.tdc_league_draw(:'season') where night = 2 limit 1 \gset
select stage_id as n3 from public.tdc_league_draw(:'season') where night = 3 limit 1 \gset
select fixture_id as f1 from public.tdc_league_draw(:'season') where night = 1 and position = 1 \gset
select fixture_id as f2 from public.tdc_league_draw(:'season') where night = 1 and position = 2 \gset
select fixture_id as f3 from public.tdc_league_draw(:'season') where night = 2 and position = 1 \gset

-- ─── A night's own rules ───

select tests.sign_in(:'ann');
select throws_like(format($$ select public.tdc_set_league_night_rules(%L, '{"win_condition_target": 3}') $$, :'n1'),
	'Only the people running this league can change a night''s rules.', 'a player cannot set a night''s rules');
select throws_like(format($$ select public.tdc_start_league_night(%L) $$, :'n1'),
	'Only the people running this league can start a night.', 'nor start a night');
select tests.sign_in(:'dee');
select throws_like(format($$ select public.tdc_set_league_night_rules(%L, '{"sport": "darts"}') $$, :'n1'),
	'%a night cannot change the sport%', 'a night never changes the sport');
select throws_like(format($$ select public.tdc_set_league_night_rules(%L, '{}') $$, :'cup'),
	'TDC (Error): night % not found.', 'not a stage that is no league night');
select lives_ok(format($$ select public.tdc_set_league_night_rules(%L, '{"win_condition_target": 3}') $$, :'n1'), 'the night''s own win condition kept');
select is((public.tdc_competition_view(:'season'))->'stages'->0->'rules', '{"win_condition_target": 3}'::jsonb, 'shown on the night in the view');
select is(public.tdc_start_league_night(:'n1'), 2, 'Start all: the night''s two matches made');
select is(public.tdc_start_league_night(:'n1'), 0, 'a second time makes none');
select match_id as m1 from public.tdc_league_draw(:'season') where fixture_id = :'f1' \gset
select match_id as m2 from public.tdc_league_draw(:'season') where fixture_id = :'f2' \gset
select is((select rules->>'win_condition_target' from public.tbl_matches where id = :'m1'), '3', 'a match of the night frozen with the night''s rule');
select public.tdc_create_league_match(:'f3') as m3 \gset
select is((select rules->>'win_condition_target' from public.tbl_matches where id = :'m3'), :'target', 'another night''s match keeps the season''s');
select is((public.tdc_set_league_night_rules(:'n1', '{"win_condition_target": 4}'))->>'matches_updated', '2',
	'the night''s rule changed: its untouched matches frozen again');
select is((select rules->>'win_condition_target' from public.tbl_matches where id = :'m1'), '4', 'with the new rule');
select is((select rules->>'win_condition_target' from public.tbl_matches where id = :'m3'), :'target', 'the other night''s match still the season''s');

-- ─── A director's score ───

select tests.sign_in(:'ann');
select throws_like(format($$ select public.tdc_set_match_override(%L, 4, 1, 'Entered on the draw', 'draft') $$, :'m1'),
	'Only the people running the competition%', 'a player cannot set a league match''s score');
select tests.sign_in(:'dee');
select lives_ok(format($$ select public.tdc_set_match_override(%L, 4, 1, 'Entered on the draw', 'draft') $$, :'m1'),
	'whoever runs the league can');
select is((public.tdc_league_standings(:'season', true))->>'matches_counted', '0', 'a draft counts for nothing');
select is((select overridden::text || ' ' || published::text || ' ' || home_frames || '-' || away_frames from public.tdc_league_draw(:'season') where fixture_id = :'f1'),
	'true false 4-1', 'the draw read: a director''s score, not published');
select public.tdc_set_match_override(:'m1', 4, 1, 'Entered on the draw', 'final');
select is((select published from public.tdc_league_draw(:'season') where fixture_id = :'f1'), true, 'published');
select is((public.tdc_league_standings(:'season'))->>'matches_counted', '1', 'a published score counts');
select home_team_id as t1h, away_team_id as t1a from public.tdc_league_draw(:'season') where fixture_id = :'f1' \gset
select is((select string_agg((p->'stats'->>'matches_won') || '/' || (p->'stats'->>'matches_lost') || ' ' || (p->'stats'->>'frames_won') || '-' || (p->'stats'->>'frames_lost'), ' | '
			order by (p->>'team_id') = :'t1h' desc)
		from jsonb_array_elements((public.tdc_league_standings(:'season'))->'players') p where p->>'team_id' in (:'t1h', :'t1a')),
	'1/0 4-1 | 0/1 1-4', 'the two players'' matches and frames, from the score');
select is((select (t->'stats'->>'matches_won') || ' ' || (t->'stats'->>'frames_won') from jsonb_array_elements((public.tdc_league_standings(:'season'))->'teams') t
		where t->>'team_id' = :'t1h'), '1 4', 'and the winner''s side''s');

select public.tdc_set_match_override(:'m2', 0, 4, 'Walkover', 'final');
select away_team_id as t2a from public.tdc_league_draw(:'season') where fixture_id = :'f2' \gset
select is((select (p->'stats'->>'walkovers_won') || ' ' || (p->'stats'->>'matches_won') from jsonb_array_elements((public.tdc_league_standings(:'season'))->'players') p
		where p->>'team_id' = :'t2a'), '4 1', 'a walkover''s frames counted as walkovers');
select is((select override_reason from public.tdc_league_draw(:'season') where fixture_id = :'f2'), 'Walkover', 'the draw read says why');

select public.tdc_clear_match_override(:'m1');
select public.tdc_reset_league_match(:'f1');
select is((public.tdc_league_standings(:'season', true))->>'matches_counted', '1', 'cleared and reset, the first counts no more');

-- ─── The public standings: who is still in the league ───

select public.tdc_set_league_entrant((select entrant_id from public.tdc_league_season_entrants(:'season') where team_id = :'t2a'), p_status => 'withdrawn');
select tests.sign_in_anon();
select is((select count(*)::int from jsonb_array_elements((public.tdc_public_league_standings(:'season'))->'players') p where (p->>'in_league')::boolean),
	3, 'a stranger: three still in the league');
select is((select count(*)::int from jsonb_array_elements((public.tdc_public_league_standings(:'season'))->'players') p where not (p->>'in_league')::boolean),
	1, 'and the one who played and left, marked as no longer in it');

-- ─── A night moved, and removed ───

select tests.sign_in(:'ann');
select throws_like(format($$ select public.tdc_set_league_night(%L, '2027-02-03 19:30+02') $$, :'n3'),
	'Only the people running this league can move a night.', 'a player cannot move a night');
select throws_like(format($$ select public.tdc_remove_league_night(%L) $$, :'n3'),
	'Only the people running this league can remove a night.', 'nor remove one');
select tests.sign_in(:'dee');
select is(public.tdc_set_league_night(:'n3', '2027-02-03 20:00+02'), 2, 'the night moved: its two fixtures');
select is((select to_char((e->>'starts_at')::timestamptz at time zone 'Africa/Johannesburg', 'YYYY-MM-DD HH24:MI')
		from jsonb_array_elements((public.tdc_competition_view(:'season'))->'stages') e where e->>'stage_id' = :'n3'),
	'2027-02-03 20:00', 'to the new date and time');
select throws_like(format($$ select public.tdc_set_league_night(%L) $$, :'n3'), 'TDC (Error): nothing to change on the night.', 'a move needs something to change');
select is(public.tdc_remove_league_night(:'n3'), 2, 'Remove night: its two fixtures off the schedule');
select is((select jsonb_array_length((public.tdc_competition_view(:'season'))->'stages')), 2, 'and the empty night with them');
select is(public.tdc_remove_league_night(:'n1'), 0, 'a night whose fixtures all have matches loses none');

-- ─── What an id is; a league with its first season ───

select tests.sign_in_anon();
select is(public.tdc_competition_kind(:'season') || ' ' || public.tdc_competition_kind(:'cup') || ' ' || coalesce(public.tdc_competition_kind(gen_random_uuid()), 'neither'),
	'league tournament neither', 'what an id is, for anyone');
select tests.sign_in(:'ann');
select public.tdc_create_league_with_season('Ln Made', tests.rules('{"team_size": 1}')) as made \gset
select is((public.tdc_competition_view(:'made'))->'series'->>'name' || ' ' || ((public.tdc_competition_view(:'made'))->'series'->>'called')
	|| ' ' || ((public.tdc_competition_view(:'made'))->'competition'->>'name') || ' ' || ((public.tdc_competition_view(:'made'))->'competition'->>'i_run_it')
	|| ' ' || ((public.tdc_competition_view(:'made'))->'competition'->'settings'->>'entry_mode'),
	'Ln Made league ' || to_char(now() at time zone 'Africa/Johannesburg', 'YYYY') || ' true self_confirm',
	'a league made with its first season, named for the year, its maker running it, players joining straight away');

select * from finish();
rollback;
