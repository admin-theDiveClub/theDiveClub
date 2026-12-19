-- Championships (migration 20261218210044_championships): the site owner's
-- parent of series, a category on a series, and the read of who won what.
begin;
\ir _helpers.psql
select plan(28);

select tests.create_user('Champ Owner') as owner \gset
select tests.create_user('Champ Dee') as dee \gset
select tests.create_user('Champ Ann') as ann \gset
select tests.create_user('Champ Bob') as bob \gset
select tests.player_of(:'ann') as pa \gset
select tests.player_of(:'bob') as pb \gset
insert into public.tbl_venue_staff (venue_id, user_id, role)
select id, :'owner', 'owner' from public.tbl_venues where slug = 'the-dive-club';

-- ─── A tournament of two, 15-10 to Ann ───
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Champ Seniors 2026', tests.rules()) as t \gset
select public.tdc_add_entrant(:'t', :'pa', 'confirmed');
select public.tdc_add_entrant(:'t', :'pb', 'confirmed');
select public.tdc_generate_draw(:'t', p_replace => true);
select fixture_id as f1 from public.tdc_tournament_draw(:'t') where round = 1 and position = 1 \gset
select public.tdc_create_fixture_match(:'f1') as m1 \gset
select case when home_player_id = :'pa' then 'home' else 'away' end as ann_side from public.tbl_matches where id = :'m1' \gset
select public.tdc_set_match_override(:'m1',
	case when :'ann_side' = 'home' then 15 else 10 end,
	case when :'ann_side' = 'home' then 10 else 15 end, 'Entered on the draw', 'final');
select tests.sign_out();
select series_id as s from public.tbl_competitions where id = :'t' \gset

-- ─── The site owner's alone ───
select tests.sign_in(:'dee');
select throws_ok($$ select public.tdc_create_championship('Champ Nationals') $$,
	'P0001', 'Only the site owner makes a championship.', 'a director cannot make one');
select tests.sign_out();
select tests.sign_in_anon();
select throws_ok($$ select public.tdc_create_championship('Champ Nationals') $$,
	'42501', null, 'nor a visitor');
select tests.sign_out();

select tests.sign_in(:'owner');
select throws_ok($$ select public.tdc_create_championship(' X ') $$,
	'P0001', 'A championship''s name is 2 to 120 characters.', 'a name of 2 to 120');
select public.tdc_create_championship('  Champ Nationals ') as ch \gset
select tests.sign_out();
select is((select name from public.tbl_championships where id = :'ch'), 'Champ Nationals', 'made, its name trimmed');
select tests.sign_in(:'owner');
select lives_ok(format($$ select public.tdc_set_championship_name(%L, 'Champ Nationals SA') $$, :'ch'), 'renamed');

-- ─── A series in it, with a category ───
select lives_ok(format($$ select public.tdc_set_series_championship(%L, %L) $$, :'s', :'ch'), 'the series put in it');
select throws_ok(format($$ select public.tdc_set_series_category(%L, 'veterans') $$, :'s'),
	'P0001', 'TDC (Error): no category veterans. It is one of men, ladies, seniors, masters, juniors, open.', 'only a listed category');
select lives_ok(format($$ select public.tdc_set_series_category(%L, 'seniors') $$, :'s'), 'Seniors');
select tests.sign_out();
select is((select category || ' ' || (championship_id = :'ch') from public.tbl_series where id = :'s'), 'seniors true', 'kept on the series');
select tests.sign_in(:'owner');
select throws_ok(format($$ select public.tdc_set_series_championship(%L, gen_random_uuid()) $$, :'s'),
	'P0001', null, 'no championship that is not there');
select tests.sign_out();

select tests.sign_in(:'dee');
select throws_ok(format($$ select public.tdc_set_series_category(%L, null) $$, :'s'),
	'P0001', 'Only the site owner sets a series'' category.', 'a director cannot change it');
select throws_ok(format($$ select public.tdc_set_series_championship(%L, null) $$, :'s'),
	'P0001', 'Only the site owner puts a series in a championship.', 'nor take it out');
select tests.sign_out();

-- ─── The read ───
select tests.sign_in(:'bob');
select public.tdc_championship_view(:'ch') as v \gset
select is((:'v'::jsonb)->'championship'->>'name', 'Champ Nationals SA', 'its name');
select is((:'v'::jsonb)->'series'->0->>'category', 'seniors', 'the series and its category');
select is(((:'v'::jsonb)->'series'->0->'events'->0->>'year')::int,
	extract(year from now())::int, 'the event and its year');
select is((:'v'::jsonb)->'series'->0->'events'->0->'places'->0->>'player_id', :'pa', 'Ann won it');
select is(((:'v'::jsonb)->'series'->0->'events'->0->'places'->1->>'place')::int, 2, 'Bob second');
select is(((:'v'::jsonb)->'championship'->>'i_run_it')::boolean, false, 'Bob does not run it');
select ok(public.tdc_championships() @> jsonb_build_array(jsonb_build_object('championship_id', :'ch', 'events', 1)), 'listed');
-- The lists say it (migration 20261219062452_championships_on_lists)
select is((select championship from public.tdc_competitions_list(200) where id = :'t'), 'Champ Nationals SA', 'the list of events says its championship');
select is(public.tdc_player_events(:'pa')->'championships'->0->>'championship', 'Champ Nationals SA', 'as do a player''s events');
select tests.sign_out();

-- ─── Signed out: the listed events only, places only where players are shown ───
select tests.sign_in_anon();
select is(public.tdc_championship_view(:'ch'), null, 'nothing listed: a visitor sees nothing');
select tests.sign_out();
update public.tbl_competitions set is_listed = true, public_shows_players = false where id = :'t';
select tests.sign_in_anon();
select is(public.tdc_championship_view(:'ch')->'series'->0->'events'->0->'places', 'null'::jsonb, 'listed: the event, not its players');
select tests.sign_out();
update public.tbl_competitions set public_shows_players = true where id = :'t';
select tests.sign_in_anon();
select is(jsonb_array_length(public.tdc_championship_view(:'ch')->'series'->0->'events'->0->'places'), 2, 'and its places once players are shown');
select ok(position(:'pa' in public.tdc_championship_view(:'ch')::text) = 0, 'with no player''s id');
select tests.sign_out();

-- ─── Deleting it leaves the series ───
select tests.sign_in(:'owner');
select is((select championship from public.tdc_owner_events() where id = :'t'), 'Champ Nationals SA', 'and the owner''s events');
select lives_ok(format($$ select public.tdc_delete_championship(%L) $$, :'ch'), 'deleted');
select tests.sign_out();
select is((select championship_id from public.tbl_series where id = :'s'), null, 'the series stays, in none');

select * from finish();
rollback;
