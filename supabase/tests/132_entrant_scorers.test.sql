-- Entrant scorers (migration 20261202062256, UV 2 Dec): the accounts linked to
-- a tournament entrant (a scotch doubles team entered as one walk-in record)
-- may score that entrant's matches, and nobody else gains anything.
begin;
\ir _helpers.psql
select plan(14);

select tests.create_user('Es Dee') as dee \gset
select tests.create_user('Es Alice') as alice \gset
select tests.create_user('Es Bob') as bob \gset
select tests.create_user('Es Carol') as carol \gset
select tests.create_user('Es Stranger') as stranger \gset
select tests.create_user('Es Eve') as eve \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Scotch Doubles', tests.rules()) as t \gset
create temp table added as
select * from public.tdc_add_walk_in_entrants(:'t', array['Alice and Bob', 'Carol and Dan']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'t', true);
select a.player_id as team_a from added a where a.name = 'Alice And Bob' \gset
select a.player_id as team_b from added a where a.name = 'Carol And Dan' \gset
select tests.sign_out();

select e.id as ent_a from public.tbl_tournament_entrants e where e.player_id = :'team_a' \gset
select e.id as ent_b from public.tbl_tournament_entrants e where e.player_id = :'team_b' \gset

-- The links, as the data migration will write them.
insert into public.tbl_tournament_entrant_scorers (entrant_id, player_id) values
	(:'ent_a', tests.player_of(:'alice')),
	(:'ent_a', tests.player_of(:'bob')),
	(:'ent_b', tests.player_of(:'carol'));

-- Two confirmed entrants, the draw filled. Start its match.
select f.id as f from public.tbl_tournament_fixtures f
	where f.tournament_id = :'t' and f.home_entrant_id is not null and f.away_entrant_id is not null \gset
select tests.sign_in(:'dee');
select public.tdc_create_fixture_match(:'f') as m \gset

-- 1. Who may score.
select tests.sign_in(:'alice');
select ok(public.tdc_may_edit_match(:'m'), 'an account linked to the home team may score its match');
select tests.sign_in(:'bob');
select ok(public.tdc_may_edit_match(:'m'), 'so may the team''s other player');
select tests.sign_in(:'carol');
select ok(public.tdc_may_edit_match(:'m'), 'and an account linked to the other team');
select tests.sign_in(:'stranger');
select ok(not public.tdc_may_edit_match(:'m'), 'an account linked to nobody may not');

-- 2. Scoring and submitting.
select tests.sign_in(:'alice');
select lives_ok(format('select public.tdc_record_frame(%L, 1, %L::jsonb)', :'m',
	'{"status": "complete", "winner_side": "home", "result_event": "win"}'),
	'a linked account records a frame');
select tests.sign_in(:'stranger');
select throws_ok(format('select public.tdc_record_frame(%L, 2, %L::jsonb)', :'m',
	'{"status": "complete", "winner_side": "away", "result_event": "win"}'),
	null, null, 'a stranger cannot');
select tests.sign_in(:'carol');
select lives_ok(format('select public.tdc_submit_card(%L)', :'m'), 'a linked account submits the card');
select tests.sign_out();
select is((select fp.player_id from public.tbl_frames fr join public.tbl_frame_participants fp on fp.frame_id = fr.id
	where fr.match_id = :'m' and fp.side = 'home'), :'team_a'::uuid,
	'the frame is credited to the team''s record, not the linked account');

-- Running by hand (20261210131229): the one match is the final, so with it
-- played the tournament would read as Finished, locked even to the director.
update public.tbl_competitions set status = 'in_progress', status_manual = true where id = :'t';

-- 3. Scores entered by the director only: a linked account is a player, rank 0.
update public.tbl_matches set rules = jsonb_set(rules, '{score_entry_mode}', '"td_only"') where id = :'m';
select tests.sign_in(:'alice');
select ok(not public.tdc_may_edit_match(:'m'), 'with director-only scoring a linked account may not score');
select tests.sign_in(:'dee');
select ok(public.tdc_may_edit_match(:'m'), 'and the director still may');

-- 4. The table is closed to the browser.
select tests.sign_in(:'alice');
select throws_ok('select * from public.tbl_tournament_entrant_scorers', '42501', null,
	'the links cannot be read directly');

-- 5. The walk-in merge carries a link (rule 9).
select tests.sign_out();
insert into public.tbl_players (display_name, player_type) values ('Eve Walk', 'walk_in') returning id as eve_walk \gset
insert into public.tbl_tournament_entrant_scorers (entrant_id, player_id) values (:'ent_b', tests.player_of(:'eve'));
select tests.player_of(:'eve') as eve_old \gset
select private.tdc_merge_players(:'eve_walk', :'eve_old', :'eve');
select ok(exists (select 1 from public.tbl_tournament_entrant_scorers where entrant_id = :'ent_b' and player_id = :'eve_walk'),
	'a merge moves the link to the kept record');
select ok(not exists (select 1 from public.tbl_tournament_entrant_scorers where player_id = :'eve_old'),
	'and leaves none on the removed one');

-- 6. Removing an entrant takes its links with it (a fresh one: the played
-- entrants are on a fixture).
insert into public.tbl_entries (competition_id, entity_id, status) values (:'t', private.tdc_side_entity_of(tests.player_of(:'stranger')), 'interested')
	returning id as ent_c \gset
insert into public.tbl_tournament_entrant_scorers (entrant_id, player_id) values (:'ent_c', tests.player_of(:'bob'));
delete from public.tbl_entries where id = :'ent_c';
select ok(not exists (select 1 from public.tbl_tournament_entrant_scorers where entrant_id = :'ent_c'),
	'removing an entrant removes its links');

select * from finish();
rollback;
