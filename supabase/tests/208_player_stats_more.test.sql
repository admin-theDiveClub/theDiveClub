-- The rest of the profile's statistics (migration 20261218170000_player_stats_more):
-- a match's race and a team night's place in the order, a frame's length and
-- its opponent, the field's middle frame length, and everybody a player has met.
begin;
\ir _helpers.psql
select plan(14);

select tests.create_user('Psm Dee') as dee \gset
select tests.create_user('Psm H1') as h1 \gset
select tests.create_user('Psm H2') as h2 \gset
select tests.create_user('Psm H3') as h3 \gset
select tests.create_user('Psm A1') as a1 \gset
select tests.create_user('Psm A2') as a2 \gset
select tests.create_user('Psm A3') as a3 \gset
select tests.player_of(:'h1') as ph1 \gset
select tests.player_of(:'h2') as ph2 \gset
select tests.player_of(:'h3') as ph3 \gset
select tests.player_of(:'a1') as pa1 \gset
select tests.player_of(:'a2') as pa2 \gset
select tests.player_of(:'a3') as pa3 \gset

-- ─── Signed in only ───
select tests.sign_in_anon();
select throws_ok(format($$ select public.tdc_player_opponents(%L) $$, :'ph1'), '42501', null, 'a visitor cannot read anybody''s opponents');
select tests.sign_out();

-- ─── A social race to 3: H1 beats H2 3-1, frame 1 played for 10 minutes with 1 paused ───
select tests.sign_in(:'h1');
select public.tdc_create_match(:'ph2', tests.rules('{"track_breaks": true, "break_determination": "lag_each_frame", "win_condition_type": "race_to", "win_condition_target": 3}')) as s \gset
select public.tdc_record_frame(:'s', 1, '{"status": "complete", "break_side": "home", "winner_side": "home", "result_event": "win"}'::jsonb);
select public.tdc_record_frame(:'s', 2, '{"status": "complete", "break_side": "away", "winner_side": "away", "result_event": "win"}'::jsonb);
select public.tdc_record_frame(:'s', 3, '{"status": "complete", "break_side": "home", "winner_side": "home", "result_event": "win"}'::jsonb);
select public.tdc_record_frame(:'s', 4, '{"status": "complete", "break_side": "away", "winner_side": "home", "result_event": "win"}'::jsonb);
select public.tdc_submit_card(:'s');
select tests.sign_out();
select is((select status from public.tbl_matches where id = :'s'), 'complete', 'the race is finished');
update public.tbl_frames set started_at = '2026-12-01 19:00+02', ended_at = '2026-12-01 19:10+02', paused_seconds = 60
where match_id = :'s' and frame_no = 1;
update public.tbl_frames set started_at = null, ended_at = null where match_id = :'s' and frame_no > 1;

select tests.sign_in(:'a1');
select is((select (m->>'race_to')::int from jsonb_array_elements(public.tdc_player_profile(:'ph1')->'matches') m where m->>'match_id' = :'s'), 3,
	'a race to 3 says so');
select is((select (f->>'secs')::int from jsonb_array_elements(public.tdc_player_profile(:'ph1')->'frames') f where f->>'match_id' = :'s' and (f->>'frame_no')::int = 1), 540,
	'a frame of 10 minutes with 1 paused was played for 540 seconds');
select ok((select f->'secs' = 'null'::jsonb from jsonb_array_elements(public.tdc_player_profile(:'ph1')->'frames') f where f->>'match_id' = :'s' and (f->>'frame_no')::int = 2),
	'a frame with no times has no length');
select ok((select bool_and(f->>'opponent_id' = :'ph2') from jsonb_array_elements(public.tdc_player_profile(:'ph1')->'frames') f where f->>'match_id' = :'s'),
	'each frame names who was across the table');
select ok((public.tdc_player_field()->>'frame_secs') ~ '^[0-9]+$', 'the field has a middle frame length, in whole seconds');

-- Everybody H1 has met: H2, with H2's own counts (4 frames, 1 won, broke twice)
select is(jsonb_array_length(public.tdc_player_opponents(:'ph1')->'opponents'), 1, 'H1 has met one player');
select is(public.tdc_player_opponents(:'ph1')->'opponents'->0->>'player_id', :'ph2', 'H2');
select is((select (o->>'fp')::int || ' ' || (o->>'fw')::int || ' ' || (o->>'b')::int from jsonb_array_elements(public.tdc_player_opponents(:'ph1')->'opponents') o), '4 1 2',
	'with H2''s own counts, as the field counts them');
select is(jsonb_array_length(public.tdc_player_opponents(:'pa1')->'opponents'), 0, 'somebody who has played nobody has met nobody');
select tests.sign_out();

-- ─── A team night: the place in the order, once the night is finished ───
select tests.sign_in(:'dee');
select public.tdc_create_league('Psm League', tests.rules('{"team_size": 3}')) as league \gset
select public.tdc_create_league_season(:'league', 'Spring') as season \gset
select public.tdc_create_team(:'season', 'Hosts') as th \gset
select public.tdc_create_team(:'season', 'Guests') as ta \gset
select public.tdc_add_league_entrant(:'season', :'ph1', :'th', true);
select public.tdc_add_league_entrant(:'season', :'ph2', :'th');
select public.tdc_add_league_entrant(:'season', :'ph3', :'th');
select public.tdc_add_league_entrant(:'season', :'pa1', :'ta', true);
select public.tdc_add_league_entrant(:'season', :'pa2', :'ta');
select public.tdc_add_league_entrant(:'season', :'pa3', :'ta');
select public.tdc_generate_league_fixtures(:'season');
select id as fx from public.tbl_league_fixtures where league_season_id = :'season' and away_team_id is not null order by round, position limit 1 \gset
select public.tdc_set_league_fixture(:'fx', p_home_team_id => :'th', p_away_team_id => :'ta');
select public.tdc_create_league_match(:'fx') as m \gset
select tests.sign_out();
select tests.sign_in(:'h1');
select public.tdc_submit_lineup(:'m', 'home', array[:'ph3', :'ph1', :'ph2']::uuid[], array[:'ph3', :'ph1', :'ph2']::uuid[]);
select tests.sign_out();
select tests.sign_in(:'a1');
select public.tdc_submit_lineup(:'m', 'away', array[:'pa1', :'pa2', :'pa3']::uuid[], array[:'pa1', :'pa2', :'pa3']::uuid[]);
select tests.sign_out();

select tests.sign_in(:'a2');
select ok((select m->'position' = 'null'::jsonb from jsonb_array_elements(public.tdc_player_profile(:'ph1')->'matches') m where m->>'match_id' = :'m'),
	'a night not finished keeps the order to itself');
select ok((select m->'race_to' = 'null'::jsonb from jsonb_array_elements(public.tdc_player_profile(:'ph1')->'matches') m where m->>'match_id' = :'m'),
	'a team night is no race');
select tests.sign_out();

update public.tbl_matches set status = 'complete' where id = :'m';
select tests.sign_in(:'a2');
select is((select (m->>'position')::int from jsonb_array_elements(public.tdc_player_profile(:'ph1')->'matches') m where m->>'match_id' = :'m'), 2,
	'finished, H1 played second in Hosts'' order');
select tests.sign_out();

select * from finish();
rollback;
