-- Three unfinished events at once for anybody (20261214071500; UV, 14 Dec):
--
--   anyone signed in makes a tournament or a league; the fourth is refused in
--     words, whichever way it is made: new, a recurring one's next, a season
--   finished and cancelled ones are not counted; a league with no season is one
--   opening a finished or cancelled one again is refused over three, an owner's
--     opening of it is not
--   no limit for a venue's owner or the site owner; staff and admins have it
--   a demo is never refused, and the page reads the same words
begin;
\ir _helpers.psql
select plan(30);

select tests.create_user('El Dee') as dee \gset
select tests.create_user('El Two') as two \gset
select tests.create_user('El Owner') as owner \gset
select tests.create_user('El Site') as site \gset
select tests.create_user('El Staff') as staff \gset
select tests.create_user('El Admin') as admin \gset
insert into public.tbl_venues (name, slug) values ('El Club', 'el-club') returning id as club \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'club', :'owner', 'owner'), (:'club', :'admin', 'admin');
insert into public.tbl_venue_staff (venue_id, user_id, role)
select v.id, u.id, u.role from public.tbl_venues v, (values (:'site'::uuid, 'owner'), (:'staff'::uuid, 'staff')) u(id, role) where v.slug = 'the-dive-club';
\set full '''You have 3 events that are not finished, the most at once. Finish one to start another.'''
\set reopen '''You have 3 other events that are not finished, the most at once. Finish one to open this again.'''

-- ─── Three, then no more ───
select tests.sign_in(:'dee');
select is(public.tdc_event_limit(), null, 'nothing made: nothing to say');
select public.tdc_create_tournament('El One', tests.rules(), p_starts_at => now() + interval '1 day') as t1 \gset
select public.tdc_create_tournament('El Two', tests.rules()) as t2 \gset
select is(public.tdc_event_limit(), null, 'two: one more');
select lives_ok($$ select public.tdc_create_league_with_season('El League', tests.rules('{"team_size": 1}')) $$, 'the third, a league with its season, is one event');
select tests.sign_out();
select id as s from public.tbl_competitions where created_by = :'dee' and id not in (:'t1', :'t2') \gset
select series_id as l from public.tbl_competitions where id = :'s' \gset
select tests.sign_in(:'dee');
select is(public.tdc_event_limit(), :full, 'three: the page is given the words');
select throws_ok($$ select public.tdc_create_tournament('El Four', tests.rules()) $$, 'P0001', :full, 'a fourth, a tournament, is refused');
select throws_ok($$ select public.tdc_create_league_with_season('El Four', tests.rules('{"team_size": 1}')) $$, 'P0001', :full, 'a league with its season too');
select throws_ok($$ select public.tdc_create_league('El Four', tests.rules('{"team_size": 1}')) $$, 'P0001', :full, 'and a league alone');
select throws_ok(format($$ select public.tdc_create_league_season(%L, 'Next') $$, :'l'), 'P0001', :full, 'a new season is an event');
select public.tdc_set_tournament_recurring(:'t1', true);
select throws_ok(format($$ select public.tdc_next_tournament(%L) $$, :'t1'), 'P0001', :full, 'and so is a recurring one''s next');

-- ─── Finished and cancelled free a place ───
select public.tdc_update_tournament(:'t1', p_status => 'complete');
select is(public.tdc_event_limit(), null, 'one finished: a place again');
select lives_ok($$ select public.tdc_create_tournament('El Four', tests.rules()) $$, 'and another is made');
select is(public.tdc_event_limit(), :full, 'three again');
select throws_ok(format($$ select public.tdc_update_tournament(%L, p_status => 'open') $$, :'t1'), 'P0001', :reopen, 'the finished one is not opened by hand');
select throws_ok(format($$ select public.tdc_update_tournament(%L, p_auto_status => true) $$, :'t1'), 'P0001', :reopen, 'nor put back on Automatic, which would open it');
select tests.sign_out();
select is((select status from public.tbl_competitions where id = :'t1'), 'complete', 'and stays finished');
select tests.sign_in(:'dee');
select lives_ok(format($$ select public.tdc_update_tournament(%L, p_status => 'cancelled') $$, :'t1'), 'finished to cancelled is no opening');
select throws_ok(format($$ select public.tdc_update_tournament(%L, p_auto_status => true) $$, :'t1'), 'P0001', :reopen, 'nor is a cancelled one uncancelled');
select lives_ok(format($$ select public.tdc_update_tournament(%L, p_status => 'in_progress') $$, :'t2'), 'one not finished keeps its status changes');
select lives_ok(format($$ select public.tdc_set_league_season_status(%L, 'finished') $$, :'s'), 'the season finished');
select isnt(public.tdc_create_league('El Bare', tests.rules('{"team_size": 1}')), null, 'its place taken by a league with no season');
select tests.sign_out();
select id as bare from public.tbl_series where name = 'El Bare' \gset
select tests.sign_in(:'dee');
select is(public.tdc_event_limit(), :full, 'which is counted');
select lives_ok(format($$ select public.tdc_create_league_season(%L, 'First') $$, :'bare'), 'and its first season takes no second place');
select throws_ok(format($$ select public.tdc_set_league_season_status(%L, 'running') $$, :'s'), 'P0001', :reopen, 'a finished season is not opened again');

-- ─── A demo ───
select is(public.tdc_demo('[]', jsonb_build_array(jsonb_build_object('n', 1, 'fn', 'tdc_create_tournament', 'args', jsonb_build_object('p_name', 'El Demo', 'p_rules', tests.rules())))) #> '{answers,0,error}',
	null, 'a demo is never refused');

-- ─── Who has no limit ───
select tests.sign_in(:'site');
select lives_ok(format($$ select public.tdc_update_tournament(%L, p_status => 'open') $$, :'t1'), 'the site owner may open anybody''s again');
select lives_ok($$ select public.tdc_create_tournament('El S' || n, tests.rules()) from generate_series(1, 5) n $$, 'and makes as many as it likes');
select tests.sign_in(:'owner');
select lives_ok($$ select public.tdc_create_tournament('El O' || n, tests.rules()) from generate_series(1, 5) n $$, 'so does a venue''s owner');
select tests.sign_in(:'admin');
select throws_ok($$ select public.tdc_create_tournament('El A' || n, tests.rules()) from generate_series(1, 4) n $$, 'P0001', :full, 'a venue''s admin has the limit');
select tests.sign_in(:'staff');
select throws_ok($$ select public.tdc_create_tournament('El F' || n, tests.rules()) from generate_series(1, 4) n $$, 'P0001', :full, 'and The Dive Club''s staff');

-- ─── Whose it counts as ───
select tests.sign_in(:'dee');
select public.tdc_add_competition_role(:'t2', tests.player_of(:'two'), 'director');
select tests.sign_in(:'two');
select is(public.tdc_event_limit(), null, 'added to run somebody''s takes none of your places');

select * from finish();
rollback;
