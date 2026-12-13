-- Teams in a tournament: the team scorecard (20261213150000;
-- docs/design/home-cue-sports.md, step 6):
--
--   the win condition is the team size's: everybody plays everybody once
--   a fixture makes a team match, its lineups in their teams' order
--   a team's players changed before the frames are made change its lineup
--   the captains lock their own, the director either; the frames follow
--   a locked lineup's frames can be scored by the players in them
--   no approval: one signature settles and publishes it, and the draw moves on
--   the dispute window: both sign; sent back, neither signature stands
--   its result cleared, its lineups are to lock again
begin;
\ir _helpers.psql
select plan(26);

select tests.create_user('Tm Dee') as dee \gset
select tests.create_user('Tm Ann') as ann \gset
select tests.create_user('Tm Ben') as ben \gset
select tests.create_user('Tm Cat') as cat \gset
select tests.create_user('Tm Dan') as dan \gset
select tests.create_user('Tm Eve') as eve \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'ben') as pben \gset
select tests.player_of(:'cat') as pcat \gset
select tests.player_of(:'dan') as pdan \gset
select tests.player_of(:'eve') as peve \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Teams Night', tests.rules() || '{"approval_mode": "none"}') as t \gset
select public.tdc_set_sides(:'t', 2, 'singles', 1);
select public.tdc_add_side(:'t', 'Sharks', 'confirmed') as s1 \gset
select public.tdc_add_side(:'t', 'Jets', 'confirmed') as s2 \gset
select public.tdc_add_to_side(:'s1', x) from unnest(array[:'pann', :'pben', :'peve']::uuid[]) x;
select public.tdc_add_to_side(:'s2', x) from unnest(array[:'pcat', :'pdan']::uuid[]) x;
select public.tdc_set_side_captain(:'s1', :'pann', true);
select public.tdc_set_side_captain(:'s2', :'pcat', true);

-- ─── 1. The win condition ───
select is((select r ->> 'win_condition_type' || '/' || (r ->> 'win_condition_target') || '/' || (r ->> 'team_size') from private.tdc_rules_for_round(:'t', 'main', 1) r), 'fixed_frames/4/2', 'two a side: four frames, the most wins');
select public.tdc_generate_draw(:'t', true);
select fixture_id as f, home_entrant_id = :'s1' as sharks_home from public.tdc_tournament_draw(:'t') where round = 1 \gset
select case when :'sharks_home'::boolean then 'home' else 'away' end as sh, case when :'sharks_home'::boolean then 'away' else 'home' end as je \gset
select throws_ok(format('select public.tdc_set_fixture_rules(%L, ''{"win_condition_type":"race_to","win_condition_target":3}'')', :'f'), 'P0001',
	'A team match is everybody against everybody once, so its win condition follows the team size.', 'no match of it has another');

-- ─── 2. Its match ───
select public.tdc_update_tournament(:'t', p_status => 'in_progress');
select public.tdc_create_fixture_match(:'f') as m \gset
select is((select home_side_kind || '/' || away_side_kind || '/' || play || '/' || side_size from public.tbl_matches where id = :'m'), 'team/team/frame_by_frame/2', 'a team match');
select is((select string_agg(display_name, ', ' order by lineup_slot) from public.tdc_match_lineup(:'m') where side = :'sh'), 'Tm Ann, Tm Ben', 'a lineup starts as its team''s order, the reserve out');
select is((select count(*) from public.tbl_league_match_squad where match_id = :'m' and side = :'sh'), 3::bigint, 'and everybody on the team may play');
select tests.sign_out();
select is((select string_agg(distinct left(link, 10), ',') from public.tbl_notifications where match_id = :'m' and kind = 'match_ready'), '/match/?m=', 'its players are told, and sent to the team scorecard');
select tests.sign_in(:'dee');
select is((select string_agg(name || '/' || (tournament_id = :'t')::text || '/' || social::text, ', ' order by name) from public.tdc_match_teams(:'m')), 'Jets/true/false, Sharks/true/false', 'the page reads its teams and tournament');

select public.tdc_order_side(:'s1', array[:'peve', :'pann', :'pben']::uuid[]);
select is((select string_agg(display_name, ', ' order by lineup_slot) from public.tdc_match_lineup(:'m') where side = :'sh'), 'Tm Eve, Tm Ann', 'the team put in another order before it starts, its lineup with it');
select public.tdc_order_side(:'s1', array[:'pann', :'pben', :'peve']::uuid[]);

-- ─── 3. The lineups ───
select tests.sign_in(:'ben');
select is((select jsonb_build_array(my_side, i_run_it) from public.tdc_lineup_state(:'m')), '[null, false]'::jsonb, 'a player who is no captain sets no lineup');
select ok((select :'m' in (select x.id::text from public.tdc_my_matches() x where x.team_match)), 'but has the match under their own');
select tests.sign_in(:'ann');
select throws_ok(format('select public.tdc_submit_lineup(%L, %L, array[%L, %L]::uuid[], array[%L, %L]::uuid[])', :'m', :'sh', :'pann', :'pcat', :'pann', :'pcat'), 'P0001',
	'Everybody in a lineup has to be on that team.', 'nobody from the other team');
select is(public.tdc_submit_lineup(:'m', :'sh', array[:'pann', :'peve']::uuid[], array[:'pann', :'peve']::uuid[]), 0, 'a captain locks theirs, the reserve playing');
select tests.sign_out();
select is((select count(*) from public.tbl_notifications n where n.match_id = :'m' and n.kind = 'lineup_locked' and n.player_id = :'pcat' and n.link = '/match/?m=' || :'m'), 1::bigint, 'and the other captain is told');
select tests.sign_in(:'dee');
select is(public.tdc_lock_lineup(:'m', :'je'), 4, 'the director locks the other, as it stands: four frames');

-- ─── 4. Scored and settled ───
select tests.sign_in(:'eve');
select lives_ok(format('select public.tdc_record_frame(%L, (select frame_no from public.tdc_match_card(%L) where %L in (home_player_id, away_player_id) order by frame_no limit 1), jsonb_build_object(''status'', ''complete'', ''winner_side'', %L, ''result_event'', ''win''))', :'m', :'m', :'peve', :'sh'), 'a player scores their own frame, whoever locked the lineups');
select tests.sign_out();
select is((select count(*) from public.tbl_notifications where match_id = :'m' and kind = 'frame_changed'), 0::bigint, 'and nobody is told of each frame');
select tests.sign_in(:'ann');
select public.tdc_record_frame(:'m', frame_no, jsonb_build_object('status', 'complete', 'winner_side', case when frame_no = 4 then :'je' else :'sh' end, 'result_event', 'win'))
from public.tdc_match_card(:'m');
select is((select c ->> 'state' || '/' || (c ->> 'published') from public.tdc_submit_card(:'m', :'sh') c), 'agreed/true', 'no approval asked for: one signature settles and publishes it');
select is((select home_frames || '-' || away_frames || ' ' || (winner_entrant_id = :'s1')::text from public.tdc_tournament_draw(:'t') where fixture_id = :'f'),
	case when :'sharks_home'::boolean then '3-1 true' else '1-3 true' end, 'and the draw has its winner');

-- ─── 5. Cleared, and the dispute window ───
select tests.sign_in(:'dee');
select public.tdc_clear_fixture_result(:'f', false);
select is((select home_locked or away_locked from public.tdc_lineup_state(:'m')), false, 'cleared: its lineups are to lock again');
select tests.sign_out();
update public.tbl_matches set rules = rules || '{"approval_mode": "dispute_window", "dispute_window_hours": 24}' where id = :'m';
select tests.sign_in(:'dee');
select public.tdc_lock_lineup(:'m', 'home');
select public.tdc_lock_lineup(:'m', 'away');
select tests.sign_in(:'ann');
select public.tdc_record_frame(:'m', frame_no, jsonb_build_object('status', 'complete', 'winner_side', :'sh', 'result_event', 'win')) from public.tdc_match_card(:'m');
select is((select c ->> 'state' || '/' || (c ->> 'published') from public.tdc_submit_card(:'m', :'sh') c), 'awaiting/false', 'a window to dispute it: one signature waits for the other');
select tests.sign_in(:'cat');
select is((select c ->> 'state' || '/' || (c ->> 'published') from public.tdc_submit_card(:'m', :'je') c), 'agreed/true', 'both publish it');
select tests.sign_in(:'dee');
select is((select c ->> 'state' || '/' || (c ->> 'published') || '/' || (c ->> 'note') from public.tdc_reject_card(:'m', 'Frame 3 is wrong') c), 'in_progress/false/Frame 3 is wrong', 'sent back');
select tests.sign_in(:'cat');
select is((select c ->> 'state' from public.tdc_submit_card(:'m', :'je') c), 'awaiting', 'neither signature stands: one again still waits for the other');

-- ─── 6. Through a director's own score, and its players ───
select tests.sign_in(:'dee');
select is((select jsonb_array_length(public.tdc_my_active() -> 'matches') >= 0), true, 'the active list reads with it there');
select throws_ok(format('select public.tdc_take_off_side(%L, %L)', :'s1', :'pann'), 'P0001', 'Tm Ann has played for this team, so they stay on it.', 'a player who has played stays on their team');
select ok(not has_function_privilege('authenticated', 'private.tdc_fill_lineup(uuid, text)', 'execute'), 'the lineup''s filling is the database''s own');
select tests.sign_out();

select * from finish();
rollback;
