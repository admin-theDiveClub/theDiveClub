-- The Plate (docs/design/tournament-formats.md §3; UV, 17 Dec).
--
-- A double knockout ending with a Plate: the main event a straight knockout,
-- no losers' side, no Double Life, no third place; the first round's losers
-- play a knockout of their own. After a Prelim the first full round's losers
-- go in too, meeting the winners of the Prelim's losers. Finished once both
-- finals are; the Plate does not change the main event's places.
begin;
\ir _helpers.psql
select plan(26);

-- Every ready fixture of a round won by its home player (a decision, so no
-- frames are needed), then the draw resolved.
create function tests.win_round(p_t uuid, p_bracket text, p_round integer)
returns integer language plpgsql as $$
declare v record; n integer := 0;
begin
	for v in select id, home_entrant_id from public.tbl_tournament_fixtures
		where tournament_id = p_t and bracket = p_bracket and round = p_round
			and home_entrant_id is not null and away_entrant_id is not null and advanced_entrant_id is null
		order by position
	loop
		perform public.tdc_set_fixture(p_fixture_id => v.id, p_advanced_entrant_id => v.home_entrant_id, p_advance_reason => 'decision');
		n := n + 1;
	end loop;
	perform public.tdc_resolve_draw(p_t);
	return n;
end; $$;
create function tests.entrant(p_t uuid, p_name text)
returns uuid language sql security definer set search_path = '' as $$
	select e.id from public.tbl_tournament_entrants e join public.tbl_players p on p.id = e.player_id
	where e.tournament_id = p_t and p.display_name = p_name; $$;
create function tests.count_fx(p_t uuid, p_bracket text)
returns integer language sql as $$ select count(*)::integer from public.tbl_tournament_fixtures where tournament_id = p_t and bracket = p_bracket; $$;
create function tests.plate_ready(p_t uuid, p_round integer)
returns integer language sql as $$ select count(*)::integer from public.tbl_tournament_fixtures where tournament_id = p_t and bracket = 'plate'
	and round = p_round and home_entrant_id is not null and away_entrant_id is not null and advanced_entrant_id is null; $$;

select tests.create_user('Pl Dee') as dee \gset
select tests.sign_in(:'dee');

-- ─── The setting ───
select public.tdc_create_tournament('Plate Night', tests.rules(), 'double_elimination') as t \gset
select throws_like(format($$ select public.tdc_set_format_options(%L, '{"de_finish": "bowl"}') $$, :'t'),
	'%Double Life or a Plate%', 'a double knockout ends with the Double Life or a Plate, nothing else');
select lives_ok(format($$ select public.tdc_set_format_options(%L, '{"de_finish": "plate"}') $$, :'t'), 'the Plate is chosen');

-- ─── Eight players: no Prelim ───
select public.tdc_add_walk_in_entrants(:'t', array['Ann Aa','Bob Bb','Cal Cc','Dot Dd','Eve Ee','Fay Ff','Gus Gg','Hal Hh']);
select public.tdc_generate_draw(:'t', true);
select is(tests.count_fx(:'t', 'main'), 7, 'the main event is a straight knockout, with no Double Life');
select is(tests.count_fx(:'t', 'losers'), 0, 'no losers'' side');
select is(tests.count_fx(:'t', 'third_place'), 0, 'no third-place match');
select is(tests.count_fx(:'t', 'plate'), 3, 'the Plate: two matches and its final');
select is((select count(*)::integer from public.tbl_tournament_fixtures f join public.tbl_tournament_fixtures m on m.id in (f.home_source_ref, f.away_source_ref)
	where f.tournament_id = :'t' and f.bracket = 'plate' and f.round = 1 and m.bracket = 'main' and m.round = 1
		and f.home_source_type = 'loser_of' and f.away_source_type = 'loser_of'), 4, 'its first round takes the main event''s first-round losers');

select is(tests.win_round(:'t', 'main', 1), 4, 'the first round decided');
select is(tests.plate_ready(:'t', 1), 2, 'its four losers fill the Plate''s first round');

select tests.win_round(:'t', 'main', 2);
select is(tests.count_fx(:'t', 'plate'), 3, 'the semi-finals'' losers do not go into the Plate');
select tests.win_round(:'t', 'main', 3);
select isnt(private.tdc_tournament_status(:'t'), 'complete', 'the main final decided, the Plate still to play: not finished');
select is((select count(*)::integer from private.tdc_tournament_places(:'t') where place = 3), 2, 'the semi-finals'' losers are third');

select tests.win_round(:'t', 'plate', 1);
select tests.win_round(:'t', 'plate', 2);
select is(private.tdc_tournament_status(:'t'), 'complete', 'finished once the Plate final is decided too');
select is((select count(*)::integer from private.tdc_tournament_places(:'t') where place in (1, 2)), 2,
	'the Plate does not change the main event''s first and second');

-- Its format is fixed once the draw is filled.
select throws_like(format($$ select public.tdc_set_format_options(%L, '{"de_finish": "grand_final"}') $$, :'t'),
	'%format is fixed%', 'the Plate cannot be swapped for the Double Life once drawn');

-- ─── Six players: a Prelim ───
select public.tdc_create_tournament('Plate Prelim', tests.rules(), 'double_elimination') as p \gset
select public.tdc_set_format_options(:'p', '{"de_finish": "plate"}');
select public.tdc_add_walk_in_entrants(:'p', array['Ian Ii','Jo Jj','Kat Kk','Len Ll','Mo Mm','Ned Nn']);
select public.tdc_generate_draw(:'p', true);
select is(tests.count_fx(:'p', 'plate'), 5, 'after a Prelim the Plate has a round for the first full round''s losers');
select is((select count(*)::integer from public.tbl_tournament_fixtures f join public.tbl_tournament_fixtures m on m.id = f.away_source_ref
	where f.tournament_id = :'p' and f.bracket = 'plate' and f.round = 2 and f.away_source_type = 'loser_of' and m.bracket = 'main' and m.round = 2), 2,
	'its second round takes the losers of the main event''s round 2');
select is((select m.position from public.tbl_tournament_fixtures f join public.tbl_tournament_fixtures m on m.id = f.away_source_ref
	where f.tournament_id = :'p' and f.bracket = 'plate' and f.round = 2 and f.position = 1), 2, 'crossed, as a drop into the losers'' side');

select is(tests.win_round(:'p', 'main', 1), 2, 'the Prelim: two matches, two byes');
select is((select count(*)::integer from public.tbl_tournament_fixtures where tournament_id = :'p' and bracket = 'plate' and round = 1
	and advance_reason = 'bye'), 2, 'a bye''s loser is nobody: the Prelim''s two losers go through the Plate''s first round');
select is(tests.plate_ready(:'p', 2), 0, 'and wait there for the first full round');
select is(tests.win_round(:'p', 'main', 2), 2, 'the first full round decided');
select is(tests.plate_ready(:'p', 2), 2, 'its losers meet the Prelim''s in the Plate');
select tests.win_round(:'p', 'plate', 2);
select is(tests.plate_ready(:'p', 3), 1, 'then the Plate final');

-- ─── After groups ───
select public.tdc_create_tournament('Plate Groups', tests.rules(), 'groups_knockout') as g \gset
select public.tdc_set_format_options(:'g', '{"knockout_format": "double_elimination", "de_finish": "plate"}');
select public.tdc_set_stage_auto_start(:'g', false);
select public.tdc_add_walk_in_entrants(:'g', array['Ola','Pam','Quin','Rae','Sol','Tia','Uma','Vic']);
select public.tdc_generate_draw(:'g', true, true);
select public.tdc_make_knockout(:'g', array[tests.entrant(:'g', 'Ola'), tests.entrant(:'g', 'Pam'), tests.entrant(:'g', 'Quin'), tests.entrant(:'g', 'Rae')]);
select is(tests.count_fx(:'g', 'losers'), 0, 'the knockout after the groups ends with a Plate: no losers'' side');
select is(tests.count_fx(:'g', 'plate'), 1, 'its Plate: the two first-round losers');

select * from finish();
rollback;
