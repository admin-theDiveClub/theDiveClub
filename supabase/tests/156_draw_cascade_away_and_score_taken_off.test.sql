-- Two faults on a tournament's draw (migration
-- draw_cascade_away_and_score_taken_off, UV 8 Dec; docs/STATUS.md §6).
--
--   tdc_cascade_draw empties an away place whose result was taken back while
--     the home place is still empty (it left the player there: null against
--     null), in one pass; a home place the same; an entrant arriving is
--     still moved in
--   a score set by hand and published, then taken off a match with no frame
--     played, no longer leaves the match finished and approved with no
--     result: the card is unlocked, the match open again, and a new score can
--     be published; a match with frames keeps them as its result and stays
--     as it was; a draft score taken off changes nothing else
-- The tables are looked at as the test's own superuser (tests.sign_out).
begin;
\ir _helpers.psql
select plan(17);

create function tests.fx(p_t uuid, p_round integer, p_position integer)
returns public.tbl_tournament_fixtures
language sql
security definer   -- read as the test's owner, whoever is signed in
set search_path = ''
as $$
	select f from public.tbl_tournament_fixtures f
	where f.tournament_id = p_t and f.bracket = 'main' and f.round = p_round and f.position = p_position;
$$;

select tests.create_user('Cas Dee') as dee \gset

-- ── 1. The cascade ──
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Cascade Night', tests.rules(), p_progression => 'automatic') as t \gset
select count(*) from public.tdc_add_walk_in_entrants(:'t', array['Ann', 'Ben', 'Cat', 'Dan']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t', true);
select tests.sign_out();
select is((select count(*)::integer from public.tbl_tournament_fixtures where tournament_id = :'t' and bracket = 'main'), 3, 'four players: two semi-finals and a final');

-- The second semi-final given to its home player: they go to the final's away place
select tests.sign_in(:'dee');
select public.tdc_set_fixture(p_fixture_id => (tests.fx(:'t', 1, 2)).id,
	p_advanced_entrant_id => (tests.fx(:'t', 1, 2)).home_entrant_id, p_advance_reason => 'decision');
select public.tdc_cascade_draw(:'t', true) ->> 'applied';
select tests.sign_out();
select is((tests.fx(:'t', 2, 1)).away_entrant_id, (tests.fx(:'t', 1, 2)).home_entrant_id, 'a result moves its winner into the final''s away place');
select is((tests.fx(:'t', 2, 1)).home_entrant_id, null, 'the final''s home place is still empty');

-- Taken back: the away place empties, with the home place empty
select tests.sign_in(:'dee');
select public.tdc_set_fixture(p_fixture_id => (tests.fx(:'t', 1, 2)).id, p_clear_advance => true);
select public.tdc_cascade_draw(:'t', true) as cas \gset
select tests.sign_out();
select is((tests.fx(:'t', 2, 1)).away_entrant_id, null, 'the result taken back: the away place empties, though the home place is empty too');
select is((:'cas'::jsonb ->> 'passes')::integer, 2, 'in one pass and a second that finds nothing left (it ran all ten, changing nothing)');
select is((select count(*)::integer from private.tdc_draw_drift(:'t')), 0, 'and nothing on the draw is out of place');

-- The first semi-final the same way, for the home place
select tests.sign_in(:'dee');
select public.tdc_set_fixture(p_fixture_id => (tests.fx(:'t', 1, 1)).id,
	p_advanced_entrant_id => (tests.fx(:'t', 1, 1)).away_entrant_id, p_advance_reason => 'decision');
select public.tdc_cascade_draw(:'t', true) ->> 'applied';
select tests.sign_out();
select is((tests.fx(:'t', 2, 1)).home_entrant_id, (tests.fx(:'t', 1, 1)).away_entrant_id, 'an entrant arriving is still moved in');
select tests.sign_in(:'dee');
select public.tdc_set_fixture(p_fixture_id => (tests.fx(:'t', 1, 1)).id, p_clear_advance => true);
select public.tdc_cascade_draw(:'t', true) ->> 'applied';
select tests.sign_out();
select is((tests.fx(:'t', 2, 1)).home_entrant_id, null, 'and taken out again when its result is taken back');

-- ── 2. A published score taken off ──
select tests.sign_in(:'dee');
select public.tdc_create_fixture_match((tests.fx(:'t', 1, 1)).id) as m1 \gset
select public.tdc_create_fixture_match((tests.fx(:'t', 1, 2)).id) as m2 \gset
-- No frame played: a score typed (a draft), then published
select public.tdc_set_match_override(:'m1', 5, 2, 'typed on the draw', 'draft');
select public.tdc_approve_card(:'m1') ->> 'state';
select tests.sign_out();
select ok(private.tdc_card_is_locked(:'m1') and (select status = 'complete' from public.tbl_matches where id = :'m1'), 'a typed score published: the match is finished and locked');

select tests.sign_in(:'dee');
select public.tdc_clear_match_override(:'m1');
select tests.sign_out();
select ok(not private.tdc_card_is_locked(:'m1'), 'the score taken off a match with no frames: the card is no longer locked');
select is((select status from public.tbl_matches where id = :'m1'), 'scheduled', 'the match is open again, not finished at 0-0');
select is((select ended_at from public.tbl_matches where id = :'m1'), null, 'with no end time');
select tests.sign_in(:'dee');
select throws_ok(format('select public.tdc_approve_card(%L)', :'m1'), 'P0001', 'There is no result to publish yet: no frames, and no score set by hand.', 'nothing to publish, as before');
select public.tdc_set_match_override(:'m1', 5, 3, 'typed again', 'draft');
select lives_ok(format('select public.tdc_approve_card(%L)', :'m1'), 'and a new score can be published');

-- A draft taken off (never published): nothing else changes
select public.tdc_set_match_override(:'m2', 1, 0, 'typed on the draw', 'draft');
select (select card_version from public.tbl_matches where id = :'m2') as v2 \gset
select public.tdc_clear_match_override(:'m2');
select is((select card_version from public.tbl_matches where id = :'m2'), :'v2'::integer, 'a draft score taken off moves nothing on');

-- With frames played: they are the result, and the match stays as it was
select public.tdc_record_frame(:'m2', n, '{"status": "complete", "winner_side": "home", "result_event": "win"}'::jsonb) from generate_series(1, 2) n;
select public.tdc_set_match_override(:'m2', 5, 0, 'corrected by hand', 'draft');
select public.tdc_approve_card(:'m2') ->> 'state';
select (select card_version from public.tbl_matches where id = :'m2') as v2b \gset
select public.tdc_clear_match_override(:'m2');
select tests.sign_out();
select is((select card_version from public.tbl_matches where id = :'m2'), :'v2b'::integer, 'a published score taken off a match with frames: the card is not moved on');
select is((select status from public.tbl_matches where id = :'m2'), 'complete', 'and the match stays finished, on its frames');

select * from finish();
rollback;
