-- Double elimination (migration 20261128214828; docs/design/tournament-formats.md §3).
--
-- UV, 28 Nov: the director chooses a single grand final or a true double;
-- crossed drops; seeding and byes as single elimination. The director
-- fills the draw (no draw makes itself since 20261210131229), and its format
-- settings are fixed once it is filled.
begin;
\ir _helpers.psql
select plan(28);

-- Every ready fixture of a round won by its home player (a decision, so no
-- frames are needed), then the draw resolved.
create function tests.win_round(p_t uuid, p_bracket text, p_round integer, p_away boolean default false)
returns integer language plpgsql as $$
declare v record; n integer := 0;
begin
	for v in select id, home_entrant_id, away_entrant_id from public.tbl_tournament_fixtures
		where tournament_id = p_t and bracket = p_bracket and round = p_round
			and home_entrant_id is not null and away_entrant_id is not null and advanced_entrant_id is null
		order by position
	loop
		perform public.tdc_set_fixture(p_fixture_id => v.id,
			p_advanced_entrant_id => case when p_away then v.away_entrant_id else v.home_entrant_id end,
			p_advance_reason => 'decision');
		n := n + 1;
	end loop;
	perform public.tdc_resolve_draw(p_t);
	return n;
end; $$;
create function tests.count_fx(p_t uuid, p_bracket text)
returns integer language sql as $$ select count(*)::integer from public.tbl_tournament_fixtures where tournament_id = p_t and bracket = p_bracket; $$;

select tests.create_user('De Dee') as dee \gset
select tests.sign_in(:'dee');
select public.tdc_create_tournament('De Night', tests.rules(), 'double_elimination') as t \gset

-- Eight confirmed, the draw filled.
select public.tdc_add_walk_in_entrants(:'t', array['Ann Aa','Bob Bb','Cal Cc','Dot Dd','Eve Ee','Fay Ff','Gus Gg','Hal Hh']);
select public.tdc_generate_draw(:'t', true);
select is(tests.count_fx(:'t', 'main'), 8, 'eight players: 7 winners'' fixtures and the grand final');
select is(tests.count_fx(:'t', 'losers'), 6, 'and 6 on the losers'' side');
select is((select max(round) from public.tbl_tournament_fixtures where tournament_id = :'t' and bracket = 'losers'), 4, 'the losers'' side has 4 rounds');
select is((select l.bracket from public.tbl_tournament_fixtures f join public.tbl_tournament_fixtures l on l.id = f.away_source_ref
	where f.tournament_id = :'t' and f.bracket = 'main' and f.round = 4), 'losers', 'the grand final is fed by the losers'' final');
select is(tests.count_fx(:'t', 'third_place'), 0, 'no third-place match');

-- The drops are crossed: losers' round 2, position 1 takes the loser of
-- winners' round 2, position 2.
select is((select w.position from public.tbl_tournament_fixtures f join public.tbl_tournament_fixtures w on w.id = f.away_source_ref
	where f.tournament_id = :'t' and f.bracket = 'losers' and f.round = 2 and f.position = 1), 2, 'the drop into losers'' round 2 is crossed');

-- Winners' round 1: the losers drop in.
select is(tests.win_round(:'t', 'main', 1), 4, 'winners'' round 1 decided');
select is((select count(*)::integer from public.tbl_tournament_fixtures where tournament_id = :'t' and bracket = 'losers' and round = 1
	and home_entrant_id is not null and away_entrant_id is not null), 2, 'its four losers fill losers'' round 1');

-- Play the rest, home winning everything.
select tests.win_round(:'t', 'main', 2);
select tests.win_round(:'t', 'losers', 1);
select tests.win_round(:'t', 'losers', 2);
select tests.win_round(:'t', 'main', 3);
select tests.win_round(:'t', 'losers', 3);
select tests.win_round(:'t', 'losers', 4);
select is((select count(*)::integer from public.tbl_tournament_fixtures where tournament_id = :'t' and bracket = 'main' and round = 4
	and home_entrant_id is not null and away_entrant_id is not null), 1, 'the grand final has both players');
select is((select status from public.tdc_tournament_status(:'t')), 'in_progress', 'in progress before the grand final');
select tests.win_round(:'t', 'main', 4);
select is((select status from public.tdc_tournament_status(:'t')), 'complete', 'the champion wins the grand final: complete');

-- A true double is chosen before the draw: once it is filled the format
-- settings are fixed (20261210131229).
select throws_ok(format($$ select public.tdc_set_format_options(%L, '{"grand_final_reset": true}') $$, :'t'),
	'P0001', 'The draw is filled, so the format is fixed. Clear the draw first to change it.',
	'a format setting is fixed once the draw is filled');
select public.tdc_create_tournament('De Double', tests.rules(), 'double_elimination') as td \gset
select public.tdc_set_format_options(:'td', '{"grand_final_reset": true}');
select public.tdc_add_walk_in_entrants(:'td', array['Ann Aa','Bob Bb','Cal Cc','Dot Dd','Eve Ee','Fay Ff','Gus Gg','Hal Hh']);
select public.tdc_generate_draw(:'td', true);
select is(tests.count_fx(:'td', 'main'), 9, 'a true double: the reset match is in the draw');
select tests.win_round(:'td', 'main', 1);
select tests.win_round(:'td', 'main', 2);
select tests.win_round(:'td', 'losers', 1);
select tests.win_round(:'td', 'losers', 2);
select tests.win_round(:'td', 'main', 3);
select tests.win_round(:'td', 'losers', 3);
select tests.win_round(:'td', 'losers', 4);
select tests.win_round(:'td', 'main', 4);
select is((select advance_reason from public.tbl_tournament_fixtures where tournament_id = :'td' and bracket = 'main' and round = 5), 'not_needed',
	'and not needed: the winners'' side''s champion won the grand final');
select is((select status from public.tdc_tournament_status(:'td')), 'complete', 'complete');

-- The grand final given to the losers' side's player instead: the reset is needed.
select public.tdc_set_fixture(p_fixture_id => (select id from public.tbl_tournament_fixtures where tournament_id = :'td' and bracket = 'main' and round = 4),
	p_clear_advance => true);
select public.tdc_set_fixture(p_fixture_id => (select id from public.tbl_tournament_fixtures where tournament_id = :'td' and bracket = 'main' and round = 4),
	p_advanced_entrant_id => (select away_entrant_id from public.tbl_tournament_fixtures where tournament_id = :'td' and bracket = 'main' and round = 4),
	p_advance_reason => 'decision');
select public.tdc_cascade_draw(:'td', true);
select is((select advance_reason from public.tbl_tournament_fixtures where tournament_id = :'td' and bracket = 'main' and round = 5), null,
	'the losers'' side''s player wins the grand final: the reset is to be played');
select is((select status from public.tdc_tournament_status(:'td')), 'in_progress', 'in progress again');
select tests.win_round(:'td', 'main', 5);
select is((select status from public.tdc_tournament_status(:'td')), 'complete', 'the reset decides it');

-- Switched off again: refused, the draw being filled.
select throws_ok(format($$ select public.tdc_set_format_options(%L, '{"grand_final_reset": false}') $$, :'td'),
	'P0001', 'The draw is filled, so the format is fixed. Clear the draw first to change it.',
	'the reset is not taken away from a filled draw');

-- Five players: three byes in winners' round 1, so the losers' side has
-- byes and a fixture nobody can be in.
select public.tdc_create_tournament('De Five', tests.rules(), 'double_elimination') as t5 \gset
select public.tdc_add_walk_in_entrants(:'t5', array['Ivy Ii','Jon Jj','Kim Kk','Lee Ll','Max Mm']);
select public.tdc_generate_draw(:'t5', true);
select is(tests.count_fx(:'t5', 'losers'), 6, 'five players: still an eight-place draw');
select is((select count(*)::integer from public.tbl_tournament_fixtures where tournament_id = :'t5' and bracket = 'main' and round = 1 and advance_reason = 'bye'), 3,
	'three byes in winners'' round 1');
select tests.win_round(:'t5', 'main', 1);
select is((select count(*)::integer from public.tbl_tournament_fixtures where tournament_id = :'t5' and bracket = 'losers' and round = 1 and advance_reason = 'bye'), 1,
	'the one real loser of round 1 has a bye in losers'' round 1');
select tests.sign_out();
select ok(private.tdc_fixture_void((select id from public.tbl_tournament_fixtures where tournament_id = :'t5' and bracket = 'losers' and round = 1 and advance_reason is null)),
	'the other losers'' round-1 fixture holds nobody');
select tests.sign_in(:'dee');
select tests.win_round(:'t5', 'main', 2);
select is((select count(*)::integer from public.tbl_tournament_fixtures where tournament_id = :'t5' and bracket = 'losers' and round = 2 and advance_reason = 'bye'), 1,
	'a winners'' round-2 loser meeting nobody has a bye in losers'' round 2');

-- Two players: still a four-place draw.
select public.tdc_create_tournament('De Two', tests.rules(), 'double_elimination') as t2 \gset
select public.tdc_add_walk_in_entrants(:'t2', array['Ned Nn','Oz Oo']);
select public.tdc_generate_draw(:'t2', true);
select is(tests.count_fx(:'t2', 'main') + tests.count_fx(:'t2', 'losers'), 6, 'two players: a four-place double-elimination draw');

-- The format settings are checked, and the next night carries them.
select throws_like(format($$ select public.tdc_set_format_options(%L, '{"colour": 1}') $$, :'t'), '%Unknown format setting%', 'an unknown setting is refused');
select throws_like(format($$ select public.tdc_set_format_options(%L, '{"meetings": 9}') $$, :'t'), '%1 to 4 times%', 'a setting out of bounds is refused');
select public.tdc_set_tournament_recurring(:'td', true);
select public.tdc_next_tournament(:'td', now() + interval '7 days') as tn \gset
select is((select format_options from public.tbl_tournaments where id = :'tn'),
	'{"grand_final_reset": true}'::jsonb, 'the next night carries the format settings');
select tests.sign_out();

select * from finish();
rollback;
