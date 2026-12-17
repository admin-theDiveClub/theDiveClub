-- Americano, with its Mexicano switch (migration 20261217100000;
-- docs/systems/tournaments.md, "Americano").
--
-- Everybody enters alone; each round the director makes, players are put in
-- pairs and the pairs play. Americano: each partners whoever they have
-- partnered least. Mexicano, from round 2: down the table four at a time, 1
-- and 4 against 2 and 3. Points are the frames (games) a player's side won.
-- An Americano match is on no fixture and is still its tournament's: it
-- publishes, and the director scores it.
begin;
\ir _helpers.psql
select plan(29);

create function tests.am_player(p_t uuid, p_name text)
returns uuid language sql security definer set search_path = '' as $$
	select x.solo_player_id from public.tbl_entries e join public.tbl_entities x on x.id = e.entity_id
	join public.tbl_players p on p.id = x.solo_player_id
	where e.competition_id = p_t and p.display_name = p_name; $$;
create function tests.am_matches(p_t uuid, p_round integer)
returns integer language sql security definer set search_path = '' as $$
	select count(*)::integer from public.tbl_matches where competition_id = p_t and loose_bracket = 'americano' and loose_round = p_round; $$;
-- Whether two players are in the round, and on the same side
create function tests.am_in(p_t uuid, p_round integer, p_name text)
returns boolean language sql security definer set search_path = '' as $$
	select exists (select 1 from public.tbl_matches m join public.tbl_members mb on mb.entity_id in (m.home_entity_id, m.away_entity_id)
		where m.competition_id = p_t and m.loose_bracket = 'americano' and m.loose_round = p_round
			and mb.player_id = tests.am_player(p_t, p_name)); $$;
create function tests.am_partners(p_t uuid, p_round integer, p_a text, p_b text)
returns boolean language sql security definer set search_path = '' as $$
	select exists (select 1 from public.tbl_matches m
		join public.tbl_members a on a.entity_id in (m.home_entity_id, m.away_entity_id)
		join public.tbl_members b on b.entity_id = a.entity_id
		where m.competition_id = p_t and m.loose_bracket = 'americano' and m.loose_round = p_round
			and a.player_id = tests.am_player(p_t, p_a) and b.player_id = tests.am_player(p_t, p_b)); $$;
create function tests.am_match(p_t uuid, p_round integer, p_name text)
returns uuid language sql security definer set search_path = '' as $$
	select m.id from public.tbl_matches m join public.tbl_members mb on mb.entity_id = m.home_entity_id
	where m.competition_id = p_t and m.loose_bracket = 'americano' and m.loose_round = p_round
		and mb.player_id = tests.am_player(p_t, p_name); $$;

select tests.create_user('Am Dee') as dee \gset
select tests.create_user('Am Oz') as oz \gset
select tests.sign_in(:'dee');
select public.tdc_create_tournament('Padel Night',
	tests.rules4('{"sport": "padel", "discipline": "padel", "win_condition_type": "fixed_frames", "win_condition_target": 9, "draws_allowed": true}'),
	'americano') as t \gset
select public.tdc_add_walk_in_entrants(:'t', array['Ann','Bob','Cal','Dot','Eve','Fay']);

-- Who may make a round
select tests.sign_in(:'oz');
select throws_like(format('select public.tdc_next_americano_round(%L)', :'t'), 'Only the people running%', 'only whoever runs it makes a round');
select tests.sign_in(:'dee');

-- Round 1: six players, one court of four; the last two in order sit out
select is(public.tdc_next_americano_round(:'t'), 1, 'round 1 made');
select is(tests.am_matches(:'t', 1), 1, 'six players: one match');
select ok(not tests.am_in(:'t', 1, 'Eve') and not tests.am_in(:'t', 1, 'Fay'), 'Eve and Fay sit out');
select ok(tests.am_partners(:'t', 1, 'Ann', 'Bob') and tests.am_partners(:'t', 1, 'Cal', 'Dot'), 'Ann with Bob against Cal with Dot');
select tests.am_match(:'t', 1, 'Ann') as r1 \gset
select tests.sign_out();
select is((select side_size || ' ' || play || ' ' || (rules ->> 'sport') || ' ' || (rules ->> 'version') from public.tbl_matches where id = :'r1'),
	'2 together padel 4', 'a pair a side, playing together, under the tournament''s padel rules');
select is(private.tdc_match_competition(:'r1'), :'t'::uuid, 'the match is its tournament''s, with no fixture');
select is((select status from public.tdc_tournament_status(:'t')), 'in_progress', 'in progress once a round is made');

-- Who may score it: the director, not playing; not a stranger
select tests.sign_in(:'dee');
select is((select count(*)::integer from public.tdc_tournament_loose_matches(:'t')), 0, 'not among the tournament''s loose matches');
reset role;
select ok(private.tdc_can_edit_match(:'r1'), 'the director scores a match they are not in');
select tests.sign_in(:'oz');
reset role;
select ok(not private.tdc_can_edit_match(:'r1'), 'a stranger does not');
select tests.sign_in(:'dee');

-- Not before the round is settled
select throws_like(format('select public.tdc_next_americano_round(%L)', :'t'), 'Round 1 is still being played%', 'the next round waits for this one');
select public.tdc_set_match_override(:'r1', 6, 3, 'Entered on the night', 'final');
select tests.sign_out();
select ok(private.tdc_is_published(:'r1'), 'a director''s score publishes it');
select tests.sign_in(:'dee');

-- Round 2: those who sat out play; Ann takes a new partner
select is(public.tdc_next_americano_round(:'t'), 2, 'round 2 made');
select ok(tests.am_in(:'t', 2, 'Eve') and tests.am_in(:'t', 2, 'Fay'), 'Eve and Fay play');
select ok(not tests.am_in(:'t', 2, 'Cal') and not tests.am_in(:'t', 2, 'Dot'), 'Cal and Dot, last of those who have played, sit out');
select ok(tests.am_partners(:'t', 2, 'Ann', 'Eve') and tests.am_partners(:'t', 2, 'Bob', 'Fay'), 'Ann with Eve, Bob with Fay: nobody partners twice');

-- Taking it back, while nothing in it is played
select is(public.tdc_clear_americano_round(:'t'), 2, 'round 2 taken back');
select is(tests.am_matches(:'t', 2), 0, 'its match is gone');
select tests.sign_in(:'oz');
select throws_like(format('select public.tdc_clear_americano_round(%L)', :'t'), 'Only the people running%', 'only whoever runs it takes a round back');
select tests.sign_in(:'dee');
select is(public.tdc_next_americano_round(:'t'), 2, 'round 2 made again');
select tests.am_match(:'t', 2, 'Ann') as r2 \gset
select public.tdc_set_match_override(:'r2', 6, 2, 'Entered on the night', 'final');
select throws_like(format('select public.tdc_clear_americano_round(%L)', :'t'), 'Round 2 has been played%', 'a played round stays');
select throws_like(format('select public.tdc_update_tournament(p_tournament_id => %L, p_format => %L)', :'t', 'round_robin'),
	'Its rounds are made, so the format is fixed%', 'the format is fixed once rounds are made');

-- The page's view: its rounds, and the table by points (Ann 12, Bob 8, Eve 6)
select is(jsonb_array_length(public.tdc_americano(:'t') -> 'rounds'), 2, 'two rounds');
select is((select string_agg(x ->> 'display_name' || ' ' || (x ->> 'points'), ', ') from jsonb_array_elements(public.tdc_americano(:'t') -> 'table') with ordinality a (x, i) where i <= 3),
	'Ann 12, Bob 8, Eve 6', 'the table: games won');

-- Mexicano from here: the table decides. Ann and Bob, who have played most,
-- sit out; Eve (6) and Fay (2) against Cal and Dot (3 each)
select public.tdc_set_format_options(:'t', '{"mexicano": true}');
select is((public.tdc_americano(:'t') ->> 'mexicano')::boolean, true, 'the switch is on');
select is(public.tdc_next_americano_round(:'t'), 3, 'round 3 made');
select ok(tests.am_partners(:'t', 3, 'Eve', 'Fay') and tests.am_partners(:'t', 3, 'Cal', 'Dot'), 'Mexicano: first and fourth against second and third');

-- Whoever is not signed in reads none of it: it holds players' and matches' ids
select tests.sign_in_anon();
select throws_ok(format('select public.tdc_americano(%L)', :'t'), '42501', null, 'not signed in: refused');
select tests.sign_in(:'dee');

select * from finish();
rollback;
