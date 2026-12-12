-- Following an event and a club (migration follow_events_and_clubs, UV 12 Dec).
--
--   an event is followed by its series: followed from one season, it is followed in
--     the next one too, and stopping from either stops both; another event is not
--   saying what is already so is not an error; what is not on here is refused
--   private: the tables cannot be read, and each read answers only for the one asking
--   the merge carries both, once each
begin;
\ir _helpers.psql
select plan(27);

select tests.create_user('Fan Ann') as ann \gset
select tests.create_user('Fan Bob') as bob \gset
select tests.player_of(:'ann') as pann \gset

insert into public.tbl_venues (name, slug) values ('Fan Venue', 'fan-venue') returning id as v1 \gset
insert into public.tbl_venues (name, slug) values ('Fan Other', 'fan-other') returning id as v2 \gset
insert into public.tbl_series (name, called, recurring, rules) values ('Fan Singles', 'tournament', true, tests.rules()) returning id as s1 \gset
insert into public.tbl_series (name, called, rules) values ('Fan Other', 'tournament', tests.rules()) returning id as s2 \gset
insert into public.tbl_competitions (series_id, name) values (:'s1', 'Fan Singles 1') returning id as c1 \gset
insert into public.tbl_competitions (series_id, name) values (:'s1', 'Fan Singles 2') returning id as c2 \gset
insert into public.tbl_competitions (series_id, name) values (:'s2', 'Fan Other') returning id as c3 \gset

-- ─── An event ───

select tests.sign_in(:'ann');
select is(public.tdc_i_follow_event(:'c1'), false, 'no event is followed to begin with');
select is(public.tdc_set_follow_event(:'c1', true), true, 'following one says so');
select is(public.tdc_i_follow_event(:'c1'), true, 'and it is done at once');
select is(public.tdc_i_follow_event(:'c2'), true, 'its next edition is followed with it');
select is(public.tdc_i_follow_event(:'c3'), false, 'another event is not');
select lives_ok(format($$ select public.tdc_set_follow_event(%L, true) $$, :'c2'), 'following it again, from the next edition, is not an error');
select tests.sign_out();
select is((select count(*)::int from public.tbl_series_follows where follower_id = :'pann'), 1, 'and makes one row');
select tests.sign_in(:'ann');
select is(public.tdc_set_follow_event(:'c2', false), false, 'stopping from the next edition says so');
select is(public.tdc_i_follow_event(:'c1'), false, 'and stops it everywhere');
select lives_ok(format($$ select public.tdc_set_follow_event(%L, false) $$, :'c1'), 'stopping twice is not an error');
select throws_like(format($$ select public.tdc_set_follow_event(%L, true) $$, gen_random_uuid()), '%not on here%', 'not an event that is gone');

-- ─── A club ───

select is(public.tdc_i_follow_club(:'v1'), false, 'no club is followed to begin with');
select is(public.tdc_set_follow_club(:'v1', true), true, 'following one says so');
select is(public.tdc_i_follow_club(:'v1'), true, 'and it is done at once');
select is(public.tdc_i_follow_club(:'v2'), false, 'another club is not');
select lives_ok(format($$ select public.tdc_set_follow_club(%L, true) $$, :'v1'), 'following twice is not an error');
select is(public.tdc_set_follow_club(:'v1', false), false, 'stopping says so');
select is(public.tdc_i_follow_club(:'v1'), false, 'and it is done');
select throws_like(format($$ select public.tdc_set_follow_club(%L, true) $$, gen_random_uuid()), '%not on here%', 'not a club that is gone');

-- ─── Private ───

select public.tdc_set_follow_event(:'c1', true), public.tdc_set_follow_club(:'v1', true);
select tests.sign_in(:'bob');
select is(public.tdc_i_follow_event(:'c1') or public.tdc_i_follow_club(:'v1'), false, 'what somebody else follows is not mine, nor said');
select throws_like($$ select * from public.tbl_series_follows $$, '%permission denied%', 'a player cannot read who follows an event');
select throws_like($$ select * from public.tbl_venue_follows $$, '%permission denied%', 'nor who follows a club');
select tests.sign_out();
select ok(not has_function_privilege('anon', 'public.tdc_set_follow_event(uuid, boolean)', 'execute')
	and not has_function_privilege('anon', 'public.tdc_i_follow_event(uuid)', 'execute'), 'signed out, no event can be followed or asked about');
select ok(not has_function_privilege('anon', 'public.tdc_set_follow_club(uuid, boolean)', 'execute')
	and not has_function_privilege('anon', 'public.tdc_i_follow_club(uuid)', 'execute'), 'nor a club');

-- ─── The merge ───
-- Ann's signup record, about to become a walk-in's. Both follow the first event.

insert into public.tbl_players (display_name, player_type) values ('Fan Walk-in', 'walk_in') returning id as walkin \gset
insert into public.tbl_series_follows (follower_id, series_id) values (:'walkin', :'s1'), (:'pann', :'s2');
select private.tdc_merge_players(:'walkin', :'pann', :'ann');
select set_eq(
	format($$ select series_id from public.tbl_series_follows where follower_id = %L $$, :'walkin'),
	format($$ values (%L::uuid), (%L::uuid) $$, :'s1', :'s2'),
	'the events the account followed come with it, once each');
select set_eq(
	format($$ select venue_id from public.tbl_venue_follows where follower_id = %L $$, :'walkin'),
	format($$ values (%L::uuid) $$, :'v1'),
	'and the clubs');
select is((select count(*)::int from public.tbl_series_follows where follower_id = :'pann')
	+ (select count(*)::int from public.tbl_venue_follows where follower_id = :'pann'), 0, 'nothing is left on the signup record');

select * from finish();
rollback;
