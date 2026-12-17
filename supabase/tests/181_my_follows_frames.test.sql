-- The frames behind the rating of each player I follow (tdc_my_follows_frames, UV 13 Dec).
--
--   one row a player followed, its frames those their profile gives
--   nobody I do not follow; nothing for anon
begin;
\ir _helpers.psql
select plan(5);

select tests.create_user('Frames Ann') as ann \gset
select tests.create_user('Frames Bob') as bob \gset
select tests.create_user('Frames Cas') as cas \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset
select tests.player_of(:'cas') as pcas \gset

insert into public.tbl_matches (id, created_by, home_side_kind, home_player_id, away_side_kind, away_player_id, rules, status)
values ('11111111-1111-4111-8111-111111111111', :'bob', 'player', :'pbob', 'player', :'pcas', tests.rules4(), 'complete');
insert into public.tbl_frames (id, match_id, frame_no, break_side, winner_side, result_event, status)
values ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', 1, 'home', 'home', 'win', 'complete');
insert into public.tbl_frame_participants (frame_id, side, player_id)
values ('22222222-2222-4222-8222-222222222222', 'home', :'pbob'), ('22222222-2222-4222-8222-222222222222', 'away', :'pcas');

select tests.sign_in(:'ann');
select is((select count(*) from public.tdc_my_follows_frames()), 0::bigint, 'nobody followed, no rows');
select public.tdc_set_follow(:'pbob', true);
select is((select array_agg(player_id) from public.tdc_my_follows_frames()), array[:'pbob'::uuid], 'whom I follow alone');
select is((select jsonb_array_length(frames) from public.tdc_my_follows_frames()),
	jsonb_array_length(public.tdc_player_profile(:'pbob') -> 'frames'), 'as many frames as their profile');
select is((select frames -> 0 ->> 'won' || '/' || (frames -> 0 ->> 'broke') from public.tdc_my_follows_frames()), 'true/true', 'won and broke as they were');
select tests.sign_out();
select ok(not has_function_privilege('anon', 'public.tdc_my_follows_frames()', 'execute'), 'anon may not call it');

select * from finish();
rollback;
