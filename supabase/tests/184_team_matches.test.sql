-- A team match anybody can make (UV, 13 Dec; docs/design/home-cue-sports.md,
-- step 4): two teams made for it, everybody against everybody once.
--
--   it starts with one player; the frames come when each team has one and either two
--   the teams need not be level: a missing player's frames end as walkovers
--   its players change until a frame is played, never after
--   its maker runs it, playing or not; a player enters their own frame only
--   one signature settles it
--   it is in its players' lists, under the other team's name
--   a league's match cannot name a team that is not there, nor lose its team
begin;
\ir _helpers.psql
select plan(34);

select tests.create_user('Team Ann') as ann \gset
select tests.create_user('Team Bob') as bob \gset
select tests.create_user('Team Cas') as cas \gset
select tests.create_user('Team Dee') as dee \gset
select tests.create_user('Team Eve') as eve \gset
select tests.create_user('Team Fay') as fay \gset
select tests.player_of(:'fay') as pfay \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset
select tests.player_of(:'cas') as pcas \gset
select tests.player_of(:'dee') as pdee \gset
select tests.player_of(:'eve') as peve \gset

-- ─── Started with one player, by somebody not in it ───
select tests.sign_in(:'ann');
select public.tdc_start_match(array[:'pbob'::uuid], array[]::uuid[], 'team', tests.rules() || '{"approval_mode":"none"}', null, null, 'The Breakers', null) as m \gset
select is((select string_agg(side || ' ' || name, ', ' order by side) from public.tdc_match_teams(:'m')), 'away Away, home The Breakers', 'two named teams, Away where none was given');
select is((select count(*) from public.tbl_frames where match_id = :'m'), 0::bigint, 'no frames while a team is empty');
select is((select referee_player_id from public.tbl_matches where id = :'m'), :'pann'::uuid, 'its maker, not playing, referees it');
select ok((select i_run_it from public.tdc_lineup_state(:'m')), 'and runs it');
select ok(public.tdc_may_delete_match(:'m') and public.tdc_may_change_match(:'m') and public.tdc_may_edit_match(:'m'), 'and may do everything to it');
select throws_ok(format($$ select public.tdc_start_match(array[]::uuid[], array[]::uuid[], 'team', tests.rules()) $$), null, null, 'nobody at all is refused');
select throws_ok(format($$ select public.tdc_start_match(array[%L::uuid], array[%L::uuid], 'team', tests.rules()) $$, :'pbob', :'pbob'), 'A player can only be on one of the teams, once.', 'nobody is on both');

-- ─── Filled ───
select public.tdc_set_match_sides(:'m', array[:'pbob'::uuid], array[:'pdee'::uuid], 'team');
select is((select count(*) from public.tbl_frames where match_id = :'m'), 0::bigint, 'one against one is not a team match yet');
select public.tdc_set_match_sides(:'m', array[:'pbob'::uuid, :'pcas'], array[:'pdee'::uuid], 'team');
select is((select count(*) from public.tbl_frames where match_id = :'m'), 4::bigint, 'two against one is ready, a place a side for each of the two');
select public.tdc_set_match_sides(:'m', array[:'pbob'::uuid, :'pcas'], array[:'pdee'::uuid, :'peve'], 'team', null, 'The Runouts');
select is((select name from public.tdc_match_teams(:'m') where side = 'away'), 'The Runouts', 'a team renamed');
select is((select name from public.tdc_match_teams(:'m') where side = 'home'), 'The Breakers', 'the other keeps its name');
select is((select count(*) from public.tbl_frames where match_id = :'m'), 4::bigint, 'two against two is four frames');
select is((select count(distinct (h.player_id, a.player_id)) from public.tbl_frames f
	join public.tbl_frame_participants h on h.frame_id = f.id and h.side = 'home'
	join public.tbl_frame_participants a on a.frame_id = f.id and a.side = 'away' where f.match_id = :'m'), 4::bigint, 'everybody against everybody once');
select is((select status || ' ' || side_size || ' ' || play from public.tbl_matches where id = :'m'), 'scheduled 2 frame_by_frame', 'and it has not started');
select throws_ok(format($$ select public.tdc_set_match_sides(%L, array[%L::uuid], array[%L::uuid], 'singles') $$, :'m', :'pbob', :'pdee'), null, null, 'it is never made a 1 : 1');
select tests.sign_out();

-- ─── Its players ───
select tests.sign_in(:'cas');
select is((select opponent from public.tdc_my_matches() where id = :'m'), 'The Runouts', 'it is in a player''s list');
select is((select count(*) from jsonb_array_elements(public.tdc_my_active()->'matches') x where x->>'id' = :'m'), 1::bigint, 'and on their home page');
select is(public.tdc_may_delete_match(:'m'), false, 'a player cannot delete it');
select throws_ok(format($$ select public.tdc_record_frame(%L, %s, '{"status":"complete","winner_side":"home","result_event":"win"}') $$, :'m',
	(select f.frame_no from public.tbl_frames f join public.tbl_frame_participants p on p.frame_id = f.id and p.player_id = :'pbob' where f.match_id = :'m' order by 1 limit 1)), null, null, 'nor enter somebody else''s frame');
select lives_ok(format($$ select public.tdc_record_frame(%L, %s, '{"status":"complete","winner_side":"home","result_event":"win"}') $$, :'m',
	(select f.frame_no from public.tbl_frames f join public.tbl_frame_participants p on p.frame_id = f.id and p.player_id = :'pcas' where f.match_id = :'m' order by 1 limit 1)), 'their own they may');
select throws_ok(format($$ select public.tdc_submit_card(%L) $$, :'m'), null, null, 'nor sign for a team they do not captain');
select tests.sign_out();
select is((select status from public.tbl_matches where id = :'m'), 'in_progress', 'the first frame starts it');

-- ─── After a frame ───
select tests.sign_in(:'ann');
select throws_ok(format($$ select public.tdc_set_match_sides(%L, array[%L::uuid], array[%L::uuid], 'team') $$, :'m', :'pbob', :'pdee'), null, null, 'who plays stays once a frame is in');
select is(public.tdc_submit_card(:'m', 'home')->>'state', 'agreed', 'one signature settles it');
select is((select status from public.tbl_matches where id = :'m'), 'complete', 'and it is finished');
select throws_ok(format($$ select public.tdc_record_frame(%L, 1, '{"status":"complete","winner_side":"away","result_event":"win"}') $$, :'m'), 'This scorecard is settled and can no longer be changed.', 'nothing changes after');
select public.tdc_start_match(array[:'pann'::uuid, :'pbob', :'pcas'], array[:'pdee'::uuid, :'peve', :'pfay'], 'team', tests.rules()) as m2 \gset
select is((select count(*) from public.tbl_frames where match_id = :'m2'), 9::bigint, 'three against three, started full, is nine');
select public.tdc_delete_match(:'m2');
select tests.sign_out();
select is((select summary from public.tbl_deleted_matches where match_id = :'m2'), 'Home 0 – Away 0, 9 frames', 'deleted under its teams'' names');

-- ─── Uneven to the end (UV, 14 Dec) ───
select tests.sign_in(:'ann');
select public.tdc_start_match(array[:'pann'::uuid, :'pbob', :'pcas'], array[:'pdee'::uuid, :'peve'], 'team', tests.rules()) as m3 \gset
select is((select count(*) || ' frames, ' || count(*) filter (where n = 1) || ' with one player' from (select (select count(*) from public.tbl_frame_participants p where p.frame_id = f.id) as n
	from public.tbl_frames f where f.match_id = :'m3') x), '9 frames, 3 with one player', 'three against two is nine, three of them waiting for a player');
select public.tdc_record_frame(:'m3', f.frame_no, '{"status":"complete","winner_side":"away","result_event":"win"}')
	from public.tbl_frames f where f.match_id = :'m3' and (select count(*) from public.tbl_frame_participants p where p.frame_id = f.id) = 2;
select is((select status from public.tbl_matches where id = :'m3'), 'in_progress', 'the six with two players are played');
select is(public.tdc_submit_card(:'m3', 'home')->>'state', 'agreed', 'and the card is submitted');
select is((select string_agg(winner_side || ' ' || result_event || ' ' || n, ', ' order by winner_side) from (select winner_side, result_event, count(*) as n from public.tbl_frames where match_id = :'m3' group by 1, 2) x),
	'away win 6, home default 3', 'the missing player''s three are walkovers to the other team');
select tests.sign_out();

-- ─── A league's teams, as before ───
select throws_ok($$ insert into public.tbl_matches (home_side_kind, home_team_id, away_side_kind, away_team_id, rules)
	values ('team', gen_random_uuid(), 'team', gen_random_uuid(), tests.rules4()) $$, '23503', null, 'a match cannot name a team that is not there');
select ok(exists (select 1 from pg_trigger where tgname = 'tbl_teams_in_a_match'), 'a league''s team in a match is held');

select * from finish();
rollback;
