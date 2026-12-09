-- A director's rule change reaches matches under way (migration
-- 20261209121219; UV, 9 Dec: "Updating match settings by director should
-- update active matches as well"). Only the rules changed flow into a match
-- under way, so a match given its own rule keeps it; a submitted card keeps
-- its rules.
begin;
\ir _helpers.psql
select plan(14);

-- The helpers
select is(private.tdc_rules_changed('{"a": 1, "c": 3, "version": 3}', '{"a": 2, "b": 1, "c": 3, "version": 4}'),
	array['a', 'b'], 'the keys that changed, never version');
select is(private.tdc_rules_followed('{"a": 1, "b": 1, "c": 7}', '{"a": 2, "c": 5}', array['a', 'b']),
	'{"a": 2, "c": 7}'::jsonb, 'only the changed keys follow; one gone from the new rules goes');
select is(private.tdc_match_follows_rules(gen_random_uuid()), false, 'no such match: false, never null');

select tests.create_user('Act Dee') as dee \gset
select tests.create_user('Act P1') as p1 \gset
select tests.create_user('Act P2') as p2 \gset
select tests.create_user('Act P3') as p3 \gset
select tests.create_user('Act P4') as p4 \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Act Draw', tests.rules(), p_max_entrants => 16) as t \gset
select public.tdc_update_tournament(:'t', p_progression => 'automatic', p_create_matches => 'manual');
select public.tdc_add_entrant(:'t', tests.player_of(u), 'confirmed')
	from unnest(array[:'p1', :'p2', :'p3', :'p4']::uuid[]) u;
select public.tdc_generate_draw(:'t', p_replace => true);
select public.tdc_resolve_draw(:'t');
select public.tdc_create_fixture_match(f.id) from public.tbl_tournament_fixtures f
	where f.tournament_id = :'t' and f.round = 1 and f.home_entrant_id is not null
		and f.away_entrant_id is not null and f.match_id is null and f.advanced_entrant_id is null
	order by f.position;
select tests.sign_out();

select f.match_id as played from public.tbl_tournament_fixtures f
	where f.tournament_id = :'t' and f.round = 1 and f.position = 1 \gset
select f.match_id as fresh from public.tbl_tournament_fixtures f
	where f.tournament_id = :'t' and f.round = 1 and f.position = 2 \gset

-- A frame in, then the director gives that match its own race to 7
select m.home_player_id as home from public.tbl_matches m where m.id = :'played' \gset
select tests.sign_in((select user_id from public.tbl_players where id = :'home'));
select public.tdc_record_frame(:'played', 1, '{"winner_side": "home", "result_event": "win"}');
select tests.sign_out();
select tests.sign_in(:'dee');
select public.tdc_update_match_settings(:'played', tests.rules('{"win_condition_target": 7}'));
select tests.sign_out();
select card_version as v0 from public.tbl_matches where id = :'played' \gset

-- The director switches breaks on for the tournament
select tests.sign_in(:'dee');
select public.tdc_update_tournament(:'t', p_rules => tests.rules('{"track_breaks": true}')) as r \gset
select tests.sign_out();
select is((:'r'::jsonb ->> 'matches_updated')::integer, 2, 'both matches took the change');
select is((select (rules ->> 'track_breaks')::boolean from public.tbl_matches where id = :'played'), true,
	'the match under way records breaks now');
select is((select (rules ->> 'win_condition_target')::integer from public.tbl_matches where id = :'played'), 7,
	'and keeps its own race to 7');
select ok((select card_version from public.tbl_matches where id = :'played') > :'v0'::integer,
	'its card moved on');
select is((select (rules ->> 'track_breaks')::boolean from public.tbl_matches where id = :'fresh'), true,
	'the match not started took the rules whole');
select is((select (rules ->> 'win_condition_target')::integer from public.tbl_matches where id = :'fresh'), 5,
	'the tournament''s race to 5');

-- Submitted: the card is out of the players' hands and keeps its rules
select tests.sign_in((select user_id from public.tbl_players where id = :'home'));
select public.tdc_submit_card(:'played');
select tests.sign_out();
select tests.sign_in(:'dee');
select public.tdc_update_tournament(:'t', p_rules => tests.rules('{"track_breaks": true, "break_finish_enabled": true}')) as r2 \gset
select tests.sign_out();
select is((select (rules ->> 'break_finish_enabled')::boolean from public.tbl_matches where id = :'played'), false,
	'a submitted card keeps its rules');
select is((:'r2'::jsonb ->> 'matches_kept')::integer, 1, 'counted as kept');
select is((select (rules ->> 'break_finish_enabled')::boolean from public.tbl_matches where id = :'fresh'), true,
	'the match not started follows');

-- Disputed: handed in once, so it keeps its rules too (20261209132123; UV, 9
-- Dec: "in progress (card not yet submitted)"). The other match, a frame in,
-- then the other player's objection recorded straight in the log (this
-- tournament needs no approval, so a card handed in here is agreed at once)
select m.home_player_id as fhome, m.away_player_id as faway from public.tbl_matches m where m.id = :'fresh' \gset
select tests.sign_in((select user_id from public.tbl_players where id = :'fhome'));
select public.tdc_record_frame(:'fresh', 1, '{"winner_side": "home", "result_event": "win"}');
select tests.sign_out();
insert into public.tbl_match_events (match_id, player_id, kind, card_version, note)
	select id, :'faway', 'disputed', card_version, 'Frame 1 was mine' from public.tbl_matches where id = :'fresh';
select is(private.tdc_card_state(:'fresh') ->> 'state', 'disputed', 'the card is disputed');
select tests.sign_in(:'dee');
select public.tdc_update_tournament(:'t', p_rules => tests.rules('{"track_breaks": true, "break_finish_enabled": true, "golden_break_enabled": true}'));
select tests.sign_out();
select is((select (rules ->> 'golden_break_enabled')::boolean from public.tbl_matches where id = :'fresh'), false,
	'a disputed card keeps its rules');

select * from finish();
rollback;
