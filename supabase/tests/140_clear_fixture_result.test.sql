-- Clear result (migrations 20261202123901 and 20261202125705, UV 2 Dec): a
-- match's result undone and the progression with it. In round 1 the match
-- reopens empty in place; whoever it put through comes out of every later
-- slot it fed, and the matches there are deleted; a slot placed by hand later
-- in the draw stays; tables are handed again; the score entered again moves
-- everything forward as before. Past round 1 it steps back: its players out,
-- the matches that sent them reopened, a bye kept, a slot placed by hand wired
-- back. A slot with a match on it can be rewired; the walkover's Undo only
-- goes forward.
begin;
\ir _helpers.psql
select plan(48);

select tests.create_user('Cl Dee') as dee \gset
select tests.create_user('Cl Stranger') as stranger \gset

-- ─── Eight players, auto-progress, tables 1-4 ───
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Clear Night', tests.rules()) as t \gset
select count(*) from public.tdc_add_walk_in_entrants(:'t', array['Ann', 'Ben', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t', true);
select tests.sign_out();
-- Tables need a venue (UV, 3 Dec): the tournament is played at one.
insert into public.tbl_venues (name, slug) values ('Cl Club', 'cl-club') returning id as venue \gset
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'t', :'venue', 1);
-- As test 138: round 2 cleared of anybody the draw placed there (STATUS 4fp).
update public.tbl_fixtures set home_entry_id = null where stage_id = private.tdc_tournament_stage(:'t') and round > 1 and home_source_type = 'winner_of';
update public.tbl_fixtures set away_entry_id = null where stage_id = private.tdc_tournament_stage(:'t') and round > 1 and away_source_type = 'winner_of';

select f.id as q1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 1 \gset
select f.id as q2 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 2 \gset
select f.id as q3 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 3 \gset
select f.id as q4 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 4 \gset
select f.id as s1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 2 and f.position = 1 \gset
select f.id as s2 from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 2 and f.position = 2 \gset
select f.id as fin from public.tbl_tournament_fixtures f where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 3 and f.position = 1 \gset

-- ─── Played through to a started final ───
select tests.sign_in(:'dee');
select public.tdc_set_tournament_tables(:'t', array[1, 2, 3, 4]);
select public.tdc_create_fixture_match(:'q1') as m1 \gset
select public.tdc_create_fixture_match(:'q2') as m2 \gset
select public.tdc_create_fixture_match(:'q3') as m3 \gset
select public.tdc_create_fixture_match(:'q4') as m4 \gset
select public.tdc_set_match_override(:'m1', 5, 2, 'Entered on the draw', 'final');
select public.tdc_set_match_override(:'m2', 5, 3, 'Entered on the draw', 'final');
select public.tdc_set_match_override(:'m3', 5, 1, 'Entered on the draw', 'final');
select public.tdc_set_match_override(:'m4', 2, 5, 'Entered on the draw', 'final');
select public.tdc_resolve_draw(:'t');
select match_id as ms1 from public.tbl_tournament_fixtures where id = :'s1' \gset
select match_id as ms2 from public.tbl_tournament_fixtures where id = :'s2' \gset
-- Semi-final 1 by frames, as the players would score it; semi-final 2 by hand.
select public.tdc_record_frame(:'ms1', 1, '{"status": "complete", "winner_side": "home", "result_event": "win"}'::jsonb);
select public.tdc_set_match_override(:'ms1', 5, 0, 'Entered on the draw', 'final');
select public.tdc_set_match_override(:'ms2', 5, 4, 'Entered on the draw', 'final');
select public.tdc_resolve_draw(:'t');
select match_id as mfin from public.tbl_tournament_fixtures where id = :'fin' \gset
-- The final's table set in advance.
select public.tdc_set_fixture_table(:'fin', 4);
select home_entrant_id as s1_home from public.tbl_tournament_fixtures where id = :'s1' \gset
select away_entrant_id as s1_away from public.tbl_tournament_fixtures where id = :'s1' \gset
select away_entrant_id as fin_away from public.tbl_tournament_fixtures where id = :'fin' \gset
select card_version as m1_version from public.tbl_matches where id = :'m1' \gset

select ok(:'mfin'::text <> '', 'set-up: the final has started');

-- ─── 1. Clearing quarter-final 1 ───
select is(public.tdc_clear_fixture_result(:'q1'),
	'{"slots_emptied": 2, "matches_deleted": 2, "reopened": 0, "rewired": 0}'::jsonb,
	'clearing says two later slots emptied and two matches deleted');

select tests.sign_out();
select is((select match_id from public.tbl_tournament_fixtures where id = :'q1'), :'m1'::uuid,
	'the match stays on its fixture, the same match');
select ok(not exists (select 1 from public.tbl_match_result_override where match_id = :'m1'),
	'its score set by hand is gone');
select is((select status from public.tbl_matches where id = :'m1'), 'scheduled',
	'and it is back to started, unplayed');
select ok((select card_version from public.tbl_matches where id = :'m1') > :m1_version,
	'its card version moves on, so nothing sent from before is accepted');
select is((select home_entrant_id from public.tbl_tournament_fixtures where id = :'s1'), null,
	'its winner comes out of semi-final 1');
select is((select away_entrant_id from public.tbl_tournament_fixtures where id = :'s1'), :'s1_away'::uuid,
	'the other semi-finalist stays');
select ok(not exists (select 1 from public.tbl_matches where id = :'ms1'),
	'semi-final 1''s match is deleted, frames and all');
select ok(not exists (select 1 from public.tbl_frames where match_id = :'ms1'),
	'its frames are gone');
select ok(exists (select 1 from public.tbl_deleted_matches where match_id = :'ms1'),
	'with a deleted-match record kept');
select is((select home_entrant_id from public.tbl_tournament_fixtures where id = :'fin'), null,
	'semi-final 1''s winner comes out of the final, down the draw');
select ok(not exists (select 1 from public.tbl_matches where id = :'mfin'),
	'the final''s match is deleted');
select is((select away_entrant_id from public.tbl_tournament_fixtures where id = :'fin'), :'fin_away'::uuid,
	'the finalist from the other half stays');
select ok(exists (select 1 from public.tbl_matches where id = :'ms2')
		and exists (select 1 from public.tbl_match_result_override where match_id = :'ms2'),
	'semi-final 2 is untouched, its score and all');
select is((select table_no from public.tbl_tournament_fixtures where id = :'fin'), 4,
	'the table set in advance on the final stays');

-- ─── 2. Nothing refills until the score is entered again ───
select tests.sign_in(:'dee');
select public.tdc_resolve_draw(:'t');
select is((select home_entrant_id from public.tbl_tournament_fixtures where id = :'s1'), null,
	'resolving moves nobody: the match has no result');
select public.tdc_set_match_override(:'m1', 2, 5, 'Entered again', 'final');
select public.tdc_resolve_draw(:'t');
select is((select home_entrant_id from public.tbl_tournament_fixtures where id = :'s1'),
	(select away_entrant_id from public.tbl_tournament_fixtures where id = :'q1'),
	'the score entered again moves its winner on, the other player this time');
select isnt((select match_id from public.tbl_tournament_fixtures where id = :'s1'), null,
	'and semi-final 1 starts again by itself');

-- ─── 3. A slot placed by hand stays ───
-- Placed by hand as tdc_set_fixture places a player before play starts:
-- since 20261210131229 a started draw is locked, so it is written here.
select tests.sign_out();
update public.tbl_fixtures set away_entry_id = :'s1_home', away_source_type = 'entry', away_source_ref = :'s1_home' where id = :'fin';
select tests.sign_in(:'dee');
select public.tdc_clear_fixture_result(:'s2');
select is((select away_entrant_id from public.tbl_tournament_fixtures where id = :'fin'), :'s1_home'::uuid,
	'a finalist placed by hand is not taken out');

-- ─── 4. A walkover undone takes its winner back out too ───
select public.tdc_clear_fixture_result(:'q3');
select public.tdc_set_fixture(:'q3', p_advanced_entrant_id => (select home_entrant_id from public.tbl_tournament_fixtures where id = :'q3'),
	p_advance_reason => 'walkover');
select public.tdc_resolve_draw(:'t');
select isnt((select home_entrant_id from public.tbl_tournament_fixtures where id = :'s2'), null,
	'set-up: the walkover put its winner into semi-final 2');
select public.tdc_clear_fixture_result(:'q3', false);
select is((select advanced_entrant_id from public.tbl_tournament_fixtures where id = :'q3'), null,
	'clearing a walkover clears the award');
select is((select home_entrant_id from public.tbl_tournament_fixtures where id = :'s2'), null,
	'and takes its winner back out of semi-final 2');

-- ─── 5. Refusals ───
select throws_like(format('select public.tdc_clear_fixture_result(%L)', :'s2'),
	'%no result to clear%', 'a match with no result has nothing to clear');
select tests.sign_in(:'stranger');
select throws_like(format('select public.tdc_clear_fixture_result(%L)', :'q2'),
	'%Only the people running%', 'somebody not running the tournament cannot clear a result');
select tests.sign_out();
select ok(not has_function_privilege('anon', 'public.tdc_clear_fixture_result(uuid, boolean)', 'execute'),
	'signed-out visitors cannot call it');

-- ─── 6. A semi-final steps back: its players out, both quarter-finals reopened ───
select tests.sign_in(:'dee');
select match_id as ms1b from public.tbl_tournament_fixtures where id = :'s1' \gset
select is((public.tdc_clear_fixture_result(:'s1')->>'reopened')::integer, 2,
	'clearing a semi-final reopens the two quarter-finals that fed it');
select tests.sign_out();
select ok(not exists (select 1 from public.tbl_match_result_override where match_id in (:'m1', :'m2')),
	'their scores are gone');
select ok(exists (select 1 from public.tbl_matches where id = :'m1') and exists (select 1 from public.tbl_matches where id = :'m2'),
	'their matches stay, open again');
select ok((select home_entrant_id is null and away_entrant_id is null from public.tbl_tournament_fixtures where id = :'s1'),
	'the semi-final''s players go back out');
select ok((select match_id is null from public.tbl_tournament_fixtures where id = :'s1')
		and not exists (select 1 from public.tbl_matches where id = :'ms1b'),
	'and its match is deleted');

-- ─── 7. Four players: a final placed by hand is wired back ───
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Hand Final', tests.rules()) as t2 \gset
select count(*) from public.tdc_add_walk_in_entrants(:'t2', array['Ada', 'Bo', 'Cy', 'Di']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t2', true);
select f.id as a1 from public.tbl_tournament_fixtures f where f.tournament_id = :'t2' and f.round = 1 and f.position = 1 \gset
select f.id as a2 from public.tbl_tournament_fixtures f where f.tournament_id = :'t2' and f.round = 1 and f.position = 2 \gset
select f.id as af from public.tbl_tournament_fixtures f where f.tournament_id = :'t2' and f.round = 2 \gset
select home_entrant_id as a2_home from public.tbl_tournament_fixtures where id = :'a2' \gset
select away_entrant_id as a2_away from public.tbl_tournament_fixtures where id = :'a2' \gset
select home_entrant_id as a1_away_ent from public.tbl_tournament_fixtures where id = :'a1' \gset
-- Both finalists placed by hand, as dragging two players onto the final does,
-- before any match is started (a started draw is locked, 20261210131229).
select public.tdc_set_fixture(:'af', p_home_entrant_id => :'a2_home', p_away_entrant_id => :'a2_away');
select public.tdc_create_fixture_match(:'a1') as ma1 \gset
select public.tdc_set_match_override(:'ma1', 5, 1, 'Entered on the draw', 'final');
select public.tdc_resolve_draw(:'t2');
select public.tdc_create_fixture_match(:'af') as maf \gset
select public.tdc_set_match_override(:'maf', 0, 3, 'Entered on the draw', 'final');
select is(public.tdc_clear_fixture_result(:'af'),
	'{"slots_emptied": 0, "matches_deleted": 1, "reopened": 1, "rewired": 2}'::jsonb,
	'clearing a final placed by hand wires both slots back, deletes its match and reopens the semi-final played');
select tests.sign_out();
select ok((select home_source_type = 'winner_of' and home_source_ref = :'a1'::uuid
		and away_source_type = 'winner_of' and away_source_ref = :'a2'::uuid
		from public.tbl_tournament_fixtures where id = :'af'),
	'the final is Winner of SF 1 against Winner of SF 2 again');
select ok((select home_entrant_id is null and away_entrant_id is null and match_id is null
		from public.tbl_tournament_fixtures where id = :'af'),
	'empty, with no match');
select ok(not exists (select 1 from public.tbl_matches where id = :'maf'), 'the final''s match is deleted');
select ok(not exists (select 1 from public.tbl_match_result_override where match_id = :'ma1'),
	'the semi-final played is reopened');

-- ─── 8. A started draw is not rewired (20261210131229) ───
select tests.sign_in(:'dee');
select public.tdc_set_match_override(:'ma1', 5, 1, 'Entered again', 'final');
select public.tdc_create_fixture_match(:'a2') as ma2 \gset
select public.tdc_set_match_override(:'ma2', 5, 2, 'Entered on the draw', 'final');
select public.tdc_resolve_draw(:'t2');
select match_id as maf2 from public.tbl_tournament_fixtures where id = :'af' \gset
select public.tdc_set_match_override(:'maf2', 3, 1, 'Entered on the draw', 'final');
select away_entrant_id as a1_loser from public.tbl_tournament_fixtures where id = :'a1' \gset
select throws_ok(format('select public.tdc_set_fixture_source(%L, %L, %L, %L, false)', :'af', 'home', 'entrant', :'a1_loser'),
	'P0001', 'The first round has started, so the draw is locked. Clear to start, on Run the draw, puts it back as it was.',
	'a started draw is not rewired, not even in rehearsal');
select throws_ok(format('select public.tdc_set_fixture_source(%L, %L, %L, %L, true)', :'af', 'home', 'entrant', :'a1_loser'),
	'P0001', 'The first round has started, so the draw is locked. Clear to start, on Run the draw, puts it back as it was.',
	'nor for real');
select tests.sign_out();
select ok(exists (select 1 from public.tbl_matches where id = :'maf2'), 'the match on it stays');
select ok((select home_source_type = 'winner_of' and home_source_ref = :'a1'::uuid from public.tbl_tournament_fixtures where id = :'af'),
	'and the slot is still fed by semi-final 1');

-- ─── 9. The walkover's Undo only goes forward ───
select tests.sign_in(:'dee');
select public.tdc_clear_fixture_result(:'af', false);   -- the final's score off, so a walkover may be given
select public.tdc_set_fixture(:'af', p_advanced_entrant_id => (select home_entrant_id from public.tbl_tournament_fixtures where id = :'af'), p_advance_reason => 'walkover');
select public.tdc_clear_fixture_result(:'af', false);
select tests.sign_out();
select is((select advanced_entrant_id from public.tbl_tournament_fixtures where id = :'af'), null,
	'Undo clears the walkover');
select ok(exists (select 1 from public.tbl_match_result_override where match_id = :'ma2'),
	'and reopens nothing before it');
select isnt((select away_entrant_id from public.tbl_tournament_fixtures where id = :'af'), null,
	'its players stay');

-- ─── 10. Three players: a bye stays a bye ───
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Bye Night', tests.rules()) as t3 \gset
select count(*) from public.tdc_add_walk_in_entrants(:'t3', array['Xa', 'Yo', 'Zed']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t3', true);
select tests.sign_out();
update public.tbl_fixtures set home_entry_id = null where stage_id = private.tdc_tournament_stage(:'t3') and round > 1 and home_source_type = 'winner_of';
update public.tbl_fixtures set away_entry_id = null where stage_id = private.tdc_tournament_stage(:'t3') and round > 1 and away_source_type = 'winner_of';
select tests.sign_in(:'dee');
select public.tdc_resolve_draw(:'t3');
select f.id as by from public.tbl_tournament_fixtures f where f.tournament_id = :'t3' and f.advance_reason = 'bye' \gset
select advanced_entrant_id as by_player from public.tbl_tournament_fixtures where id = :'by' \gset
select f.id as bp from public.tbl_tournament_fixtures f where f.tournament_id = :'t3' and f.round = 1 and f.advance_reason is null \gset
select f.id as bf from public.tbl_tournament_fixtures f where f.tournament_id = :'t3' and f.round = 2 \gset
select public.tdc_create_fixture_match(:'bp') as mbp \gset
select public.tdc_set_match_override(:'mbp', 5, 0, 'Entered on the draw', 'final');
select public.tdc_resolve_draw(:'t3');
select ok((select match_id is not null from public.tbl_tournament_fixtures where id = :'bf'),
	'set-up: the final started, a bye''s player against a winner');
select is((public.tdc_clear_fixture_result(:'bf')->>'reopened')::integer, 1,
	'clearing it reopens the match played, not the bye');
select tests.sign_out();
select is((select advanced_entrant_id from public.tbl_tournament_fixtures where id = :'by'), :'by_player'::uuid,
	'the bye stands');
select ok(:'by_player'::uuid in (select home_entrant_id from public.tbl_tournament_fixtures where id = :'bf'
		union all select away_entrant_id from public.tbl_tournament_fixtures where id = :'bf'),
	'and its player stays in the final');
select ok((select match_id is null from public.tbl_tournament_fixtures where id = :'bf'),
	'the final''s match is deleted');

select * from finish();
rollback;
