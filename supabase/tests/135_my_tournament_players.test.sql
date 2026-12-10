-- "My match" for a team's linked players (migration 20261202113815, UV 2 Dec):
-- tdc_my_tournament_players returns the caller's own record and the entrant
-- records they are linked to in that tournament, and nothing else.
begin;
\ir _helpers.psql
select plan(8);

select tests.create_user('Mt Dee') as dee \gset
select tests.create_user('Mt Alice') as alice \gset
select tests.create_user('Mt Stranger') as stranger \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Scotch Doubles', tests.rules()) as t \gset
select public.tdc_create_tournament('Another Night', tests.rules()) as t2 \gset
create temp table added as
select * from public.tdc_add_walk_in_entrants(:'t', array['Alice and Bob', 'Carol and Dan']);
select a.player_id as team_a from added a where a.name = 'Alice And Bob' \gset
create temp table added2 as
select * from public.tdc_add_walk_in_entrants(:'t2', array['Alice and Eve']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t', true);
select a.player_id as team_c from added2 a \gset
select tests.sign_out();

select e.id as ent_a from public.tbl_tournament_entrants e where e.player_id = :'team_a' \gset
select e.id as ent_c from public.tbl_tournament_entrants e where e.player_id = :'team_c' \gset
insert into public.tbl_tournament_entrant_scorers (entrant_id, player_id) values
	(:'ent_a', tests.player_of(:'alice')),
	(:'ent_c', tests.player_of(:'alice'));

-- 1. A linked player.
select tests.sign_in(:'alice');
select ok(:'team_a'::uuid in (select public.tdc_my_tournament_players(:'t')),
	'a linked player plays as the team in its tournament');
select ok(tests.player_of(:'alice') in (select public.tdc_my_tournament_players(:'t')),
	'and as themselves');
select ok(:'team_c'::uuid not in (select public.tdc_my_tournament_players(:'t')),
	'but not as their team in another tournament');
select is((select count(*) from public.tdc_my_tournament_players(:'t')), 2::bigint,
	'and nothing else');

-- 2. The team's match is in the draw under the team's record, so the page finds it.
select f.id as f from public.tbl_tournament_fixtures f
	where f.tournament_id = :'t' and f.home_entrant_id is not null and f.away_entrant_id is not null \gset
select tests.sign_in(:'dee');
select public.tdc_create_fixture_match(:'f') as m \gset
select tests.sign_in(:'alice');
select ok(exists (select 1 from public.tdc_tournament_draw(:'t') d
	where d.match_id = :'m'
		and (d.home_player_id in (select public.tdc_my_tournament_players(:'t'))
			or d.away_player_id in (select public.tdc_my_tournament_players(:'t')))),
	'the team''s open match is found among the records the player plays as');

-- 3. Someone linked to nothing.
select tests.sign_in(:'stranger');
select is(array(select public.tdc_my_tournament_players(:'t')), array[tests.player_of(:'stranger')],
	'someone linked to nothing plays only as themselves');

-- 4. Signed out, and who may call it.
select tests.sign_out();
select is((select count(*) from public.tdc_my_tournament_players(:'t')), 0::bigint,
	'with nobody signed in it returns nothing');
select ok(not has_function_privilege('anon', 'public.tdc_my_tournament_players(uuid)', 'execute'),
	'signed-out visitors cannot call it');

select * from finish();
rollback;
