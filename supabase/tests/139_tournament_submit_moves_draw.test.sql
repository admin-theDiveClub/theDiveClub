-- A tournament match set to Open to dispute, then locked moves the draw on
-- when it is submitted (migration 20261202114924, UV 2 Dec): the submission
-- publishes and locks it, and the winner goes through without the director's
-- draw page being open. Manual progression moves nobody; a mode that waits
-- for the director moves nobody until the director publishes.
begin;
\ir _helpers.psql
select plan(10);

select tests.create_user('Sm Dee') as dee \gset
select tests.create_user('Sm Alice') as alice \gset

-- ─── Automatic progression ───
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Lock Night', tests.rules()) as t \gset
select count(*) from public.tdc_add_walk_in_entrants(:'t', array['Ann', 'Ben', 'Cat', 'Dan']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t', true);
select tests.sign_out();
-- As test 135: the final cleared of anybody the draw placed there (STATUS 4fp).
update public.tbl_fixtures set home_entry_id = null where stage_id = private.tdc_tournament_stage(:'t') and round > 1 and home_source_type = 'winner_of';
update public.tbl_fixtures set away_entry_id = null where stage_id = private.tdc_tournament_stage(:'t') and round > 1 and away_source_type = 'winner_of';

select f.id as sf1, f.home_entrant_id as sf1_home from public.tbl_tournament_fixtures f
	where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 1 and f.position = 1 \gset
select f.id as fin from public.tbl_tournament_fixtures f
	where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 2 and f.position = 1 \gset

-- Alice scores for semi-final 1's home side (an entrant scorer, as tonight).
insert into public.tbl_tournament_entrant_scorers (entrant_id, player_id) values (:'sf1_home', tests.player_of(:'alice'));

select tests.sign_in(:'dee');
select public.tdc_create_fixture_match(:'sf1') as m \gset

select tests.sign_in(:'alice');
select public.tdc_record_frame(:'m', n, '{"status": "complete", "winner_side": "home", "result_event": "win"}'::jsonb)
from generate_series(1, 5) n;

-- 1-2. Alice submits; the card comes back published, with no draw error.
select public.tdc_submit_card(:'m') as card \gset
select ok((:'card'::jsonb ->> 'published')::boolean, 'the submission publishes the result');
select ok(not (:'card'::jsonb ? 'draw_error'), 'and moving the draw on raised nothing');

-- 3. Locked for the players.
select throws_ok(format('select public.tdc_record_frame(%L, 6, %L::jsonb)', :'m',
	'{"status": "complete", "winner_side": "away", "result_event": "win"}'),
	null, null, 'the card is locked for the players');

select tests.sign_out();

-- 4. The winner is in the final, with no director page having resolved it.
select ok(:'sf1_home'::uuid in (
	select home_entrant_id from public.tbl_tournament_fixtures where id = :'fin'
	union all select away_entrant_id from public.tbl_tournament_fixtures where id = :'fin'),
	'the winner goes through to the final');

-- 5. The marker is gone: the player acted for the director only for that.
select is(coalesce(current_setting('tdc.draw_follow', true), ''), '',
	'the database stops acting for the director afterwards');

-- 6. The director may still correct it.
select tests.sign_in(:'dee');
select lives_ok(format('select public.tdc_set_match_override(%L, 4, 5, %L, %L)', :'m', 'Corrected on the draw', 'draft'),
	'the director can change the published score');
select tests.sign_out();

-- ─── Manual progression ───
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Hand Night', tests.rules()) as t2 \gset
select count(*) from public.tdc_add_walk_in_entrants(:'t2', array['Eve', 'Fay', 'Gus', 'Hal']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t2', true);
select tests.sign_out();
update public.tbl_stages set progression = 'manual' where competition_id = :'t2' and position = 1;
update public.tbl_fixtures set home_entry_id = null where stage_id = private.tdc_tournament_stage(:'t2') and round > 1 and home_source_type = 'winner_of';
update public.tbl_fixtures set away_entry_id = null where stage_id = private.tdc_tournament_stage(:'t2') and round > 1 and away_source_type = 'winner_of';
select f.id as hsf1 from public.tbl_tournament_fixtures f
	where f.tournament_id = :'t2' and f.bracket = 'main' and f.round = 1 and f.position = 1 \gset
select f.id as hfin from public.tbl_tournament_fixtures f
	where f.tournament_id = :'t2' and f.bracket = 'main' and f.round = 2 and f.position = 1 \gset

select tests.sign_in(:'dee');
select public.tdc_create_fixture_match(:'hsf1') as hm \gset
select public.tdc_record_frame(:'hm', n, '{"status": "complete", "winner_side": "home", "result_event": "win"}'::jsonb)
from generate_series(1, 5) n;
select public.tdc_submit_card(:'hm') as hcard \gset

-- 7-8. Published, and nobody moved.
select ok((:'hcard'::jsonb ->> 'published')::boolean, 'with manual progression the result still publishes');
select ok((select home_entrant_id is null and away_entrant_id is null from public.tbl_tournament_fixtures where id = :'hfin'),
	'but nobody is moved into the final');
select tests.sign_out();

-- ─── The director must approve ───
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Approve Night', tests.rules('{"approval_mode": "coordinator_approval"}')) as t3 \gset
select count(*) from public.tdc_add_walk_in_entrants(:'t3', array['Ida', 'Jon', 'Kim', 'Lee']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t3', true);
select tests.sign_out();
update public.tbl_fixtures set home_entry_id = null where stage_id = private.tdc_tournament_stage(:'t3') and round > 1 and home_source_type = 'winner_of';
update public.tbl_fixtures set away_entry_id = null where stage_id = private.tdc_tournament_stage(:'t3') and round > 1 and away_source_type = 'winner_of';
select f.id as asf1 from public.tbl_tournament_fixtures f
	where f.tournament_id = :'t3' and f.bracket = 'main' and f.round = 1 and f.position = 1 \gset
select f.id as afin from public.tbl_tournament_fixtures f
	where f.tournament_id = :'t3' and f.bracket = 'main' and f.round = 2 and f.position = 1 \gset

select tests.sign_in(:'dee');
select public.tdc_create_fixture_match(:'asf1') as am \gset
select public.tdc_record_frame(:'am', n, '{"status": "complete", "winner_side": "home", "result_event": "win"}'::jsonb)
from generate_series(1, 5) n;
select public.tdc_submit_card(:'am') as acard \gset

-- 9-10. Not published, and nobody moved until the director publishes.
select ok(not (:'acard'::jsonb ->> 'published')::boolean, 'a card waiting for the director is not published by submitting');
select ok((select home_entrant_id is null and away_entrant_id is null from public.tbl_tournament_fixtures where id = :'afin'),
	'and nobody is moved into the final');
select tests.sign_out();

select * from finish();
rollback;
