-- A director's score wherever a match's score is shown (migration 20261128144852).
--
-- UV, 28 Nov: a tournament match scored on the draw has no frames, so it read
-- 0-0 everywhere but the draw. Its score is now the director's, and on the
-- profile a published one counts as that many frames for the star and rating.
begin;
\ir _helpers.psql
select plan(14);

select tests.create_user('Dse Dee') as dee \gset
select tests.create_user('Dse Ann') as ann \gset
select tests.create_user('Dse Bob') as bob \gset
select tests.create_user('Dse Cat') as cat \gset
select tests.create_user('Dse Dan') as dan \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Dse Cup', tests.rules()) as t \gset
select public.tdc_add_entrant(:'t', tests.player_of(:'ann'), 'confirmed');
select public.tdc_add_entrant(:'t', tests.player_of(:'bob'), 'confirmed');
select public.tdc_add_entrant(:'t', tests.player_of(:'cat'), 'confirmed');
select public.tdc_add_entrant(:'t', tests.player_of(:'dan'), 'confirmed');
select public.tdc_generate_draw(:'t', p_replace => true);  -- made by seed over the draw that made itself (20261128155859)
select fixture_id as f1 from public.tdc_tournament_draw(:'t') where round = 1 and position = 1 \gset
select fixture_id as f2 from public.tdc_tournament_draw(:'t') where round = 1 and position = 2 \gset
select public.tdc_create_fixture_match(:'f1') as m1 \gset
select public.tdc_create_fixture_match(:'f2') as m2 \gset
select home_player_id as h1, away_player_id as a1 from public.tbl_matches where id = :'m1' \gset
select home_player_id as h2 from public.tbl_matches where id = :'m2' \gset

-- m1: both scores in, 3-5 to the away player. m2: one score only, a draft.
select public.tdc_set_match_override(:'m1', 3, 5, 'Entered on the draw', 'final');
select public.tdc_set_match_override(:'m2', 2, 0, 'Entered on the draw', 'draft');
select tests.sign_out();

-- ─── The score, read by the home player of m1 ───
select tests.sign_in((select user_id from public.tbl_players where id = :'h1'));
select is((select my_frames || '-' || their_frames from public.tdc_my_matches() where id = :'m1'), '3-5',
	'My matches shows the director''s score, not 0-0');
select is((select m->>'mine' || '-' || (m->>'theirs')
	from jsonb_array_elements(public.tdc_player_profile(:'h1')->'matches') m where m->>'match_id' = :'m1'), '3-5',
	'the profile''s match row shows it too');

-- ─── Counted on the profile as frames: 8 entered, 3 won ───
select is((select count(*)::int from jsonb_array_elements(public.tdc_player_profile(:'h1')->'frames') f
	where f->>'match_id' = :'m1'), 8, 'a published 3-5 counts as 8 frames');
select is((select count(*)::int from jsonb_array_elements(public.tdc_player_profile(:'h1')->'frames') f
	where f->>'match_id' = :'m1' and (f->>'won')::boolean), 3, 'the home player won 3 of them');
select is((select count(*)::int from jsonb_array_elements(public.tdc_player_profile(:'a1')->'frames') f
	where f->>'match_id' = :'m1' and (f->>'won')::boolean), 5, 'the away player won 5');
select ok((select bool_and(f->'broke' = 'null'::jsonb and (f->>'entered')::boolean)
	from jsonb_array_elements(public.tdc_player_profile(:'h1')->'frames') f where f->>'match_id' = :'m1'),
	'who broke is unknown, and each is marked entered');
-- The loser's frames run lost last: their streak ends on the result.
select is((select (f->>'won')::boolean from jsonb_array_elements(public.tdc_player_profile(:'h1')->'frames') f
	where f->>'match_id' = :'m1' order by (f->>'frame_no')::int desc limit 1), false,
	'the loser''s last entered frame is a loss');

-- ─── Not counted: a draft, or a player moved through on the draw ───
select is((select count(*)::int from jsonb_array_elements(public.tdc_player_profile(:'h2')->'frames') f
	where f->>'match_id' = :'m2'), 0, 'a draft score counts no frames');
select is((select m->>'mine' || '-' || (m->>'theirs')
	from jsonb_array_elements(public.tdc_player_profile(:'h2')->'matches') m where m->>'match_id' = :'m2'), '2-0',
	'but its row shows the score entered');
select tests.sign_out();

select tests.sign_in(:'dee');
select public.tdc_set_match_override(:'m2', 5, 0, 'Moved through on the draw', 'final');
select tests.sign_out();
select tests.sign_in((select user_id from public.tbl_players where id = :'h2'));
select is((select count(*)::int from jsonb_array_elements(public.tdc_player_profile(:'h2')->'frames') f
	where f->>'match_id' = :'m2'), 0, 'a player moved through on the draw counts no frames');
select tests.sign_out();

-- ─── The feed, for someone following the home player of m1 ───
select tests.sign_in(:'dee');
select public.tdc_set_follow(:'h1', true);
select is((select r->>'home_frames' || '-' || (r->>'away_frames')
	from jsonb_array_elements(public.tdc_my_feed()->'rows') r where r->>'id' = :'m1'), '3-5',
	'the feed shows the director''s score');
select tests.sign_out();

-- ─── A match with frames is counted from its frames, as before ───
select tests.sign_in((select user_id from public.tbl_players where id = :'h1'));
select public.tdc_create_match(:'a1', tests.rules()) as s \gset
select public.tdc_record_frame(:'s', 1, '{"status": "complete", "winner_side": "home", "result_event": "win"}'::jsonb);
select public.tdc_record_frame(:'s', 2, '{"status": "complete", "winner_side": "away", "result_event": "win"}'::jsonb);
select is((select my_frames || '-' || their_frames from public.tdc_my_matches() where id = :'s'), '1-1',
	'a social match still reads its frames');
select public.tdc_submit_card(:'s');
select tests.sign_out();
select tests.sign_in((select user_id from public.tbl_players where id = :'a1'));
select public.tdc_answer_card(:'s', true);
select is((select count(*)::int from jsonb_array_elements(public.tdc_player_profile(:'a1')->'frames') f
	where f->>'match_id' = :'s'), 2, 'its two frames are counted');
select ok((select bool_and(f->'entered' is null) from jsonb_array_elements(public.tdc_player_profile(:'a1')->'frames') f
	where f->>'match_id' = :'s'), 'and none is marked entered');
select tests.sign_out();

select * from finish();
rollback;
