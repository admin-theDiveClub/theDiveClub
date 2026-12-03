-- The competitions redesign's tables (migrations 20261203083444 and
-- 20261203083448, step 2 of docs/design/competitions.md): no direct access,
-- every player's solo entity, the checks carried from the old tables, and the
-- two rules that look across rows: a player in one entry of a competition at
-- most, and a fixture's match number and reference unique in its competition.
--
-- Nothing writes these tables yet, so the rows here are written directly.
begin;
\ir _helpers.psql
select plan(41);

-- This file writes the new tables alone, for competitions the old tables never
-- had, so their copy back to the old tournaments (20261203170321) is off here.
alter table public.tbl_competitions disable trigger tbl_competitions_a_mirror_back;
alter table public.tbl_stages disable trigger tbl_stages_a_mirror_back;
alter table public.tbl_series disable trigger tbl_series_a_mirror_back;
alter table public.tbl_stage_tables disable trigger tbl_stage_tables_a_mirror_back;

-- ─── No direct access ───
select is(
	(select count(*)::int from pg_class
		where oid = any (array[
			'public.tbl_series', 'public.tbl_competitions', 'public.tbl_stages', 'public.tbl_entities',
			'public.tbl_members', 'public.tbl_entries', 'public.tbl_fixtures', 'public.tbl_venue_tables',
			'public.tbl_stage_tables', 'public.tbl_fixture_tables', 'public.tbl_competition_venues',
			'public.tbl_round_rules', 'public.tbl_standing_columns', 'public.tbl_posters',
			'public.tbl_entry_buy_ins', 'public.tbl_entity_join_requests']::regclass[])
			and relrowsecurity),
	16, 'row security is on for all sixteen new tables');

select is(
	(select count(*)::int from pg_policies
		where schemaname = 'public' and tablename = any (array[
			'tbl_series', 'tbl_competitions', 'tbl_stages', 'tbl_entities', 'tbl_members', 'tbl_entries',
			'tbl_fixtures', 'tbl_venue_tables', 'tbl_stage_tables', 'tbl_fixture_tables',
			'tbl_competition_venues', 'tbl_round_rules', 'tbl_standing_columns', 'tbl_posters',
			'tbl_entry_buy_ins', 'tbl_entity_join_requests'])),
	0, 'none of them has a policy: every read goes through a function');

select is(
	(select count(*)::int from information_schema.role_table_grants
		where table_schema = 'public' and grantee in ('anon', 'authenticated') and table_name = any (array[
			'tbl_series', 'tbl_competitions', 'tbl_stages', 'tbl_entities', 'tbl_members', 'tbl_entries',
			'tbl_fixtures', 'tbl_venue_tables', 'tbl_stage_tables', 'tbl_fixture_tables',
			'tbl_competition_venues', 'tbl_round_rules', 'tbl_standing_columns', 'tbl_posters',
			'tbl_entry_buy_ins', 'tbl_entity_join_requests'])),
	0, 'nothing is granted to anon or signed-in users');

-- ─── Every player's solo entity ───
select tests.create_user('Comp Ann') as ann \gset
select tests.create_user('Comp Bob') as bob \gset
select tests.create_user('Comp Cat') as cat \gset
select tests.player_of(:'ann') as pann \gset
select tests.player_of(:'bob') as pbob \gset
select tests.player_of(:'cat') as pcat \gset

select is(
	(select count(*)::int from public.tbl_entities where solo_player_id = :'pann' and kind = 'solo'),
	1, 'a new account''s player gets one solo entity');

select is(
	(select count(*)::int from public.tbl_members m
		join public.tbl_entities e on e.id = m.entity_id
		where e.solo_player_id = :'pann' and m.player_id = :'pann' and m.competition_id is null),
	1, 'with its one member row, in no competition');

insert into public.tbl_players (display_name, player_type) values ('Comp Walk-in', 'walk_in') returning id as pwalk \gset

select is(
	(select count(*)::int from public.tbl_entities where solo_player_id = :'pwalk'),
	1, 'a walk-in gets one too');

select id as e_ann from public.tbl_entities where solo_player_id = :'pann' \gset
select id as e_bob from public.tbl_entities where solo_player_id = :'pbob' \gset
select id as e_cat from public.tbl_entities where solo_player_id = :'pcat' \gset

select throws_like(
	format($$ insert into public.tbl_entities (kind, solo_player_id) values ('solo', %L) $$, :'pann'),
	'%tbl_entities_solo_player_id_key%',
	'a player has one solo entity, never two');

-- ─── Series, competitions and stages ───
insert into public.tbl_series (name, called, rules) values ('Comp Series', 'tournament', tests.rules())
	returning id as series \gset
insert into public.tbl_competitions (series_id, name) values (:'series', 'Comp Singles')
	returning id as c1 \gset
insert into public.tbl_competitions (series_id, name, side_size, play) values (:'series', 'Comp Pairs', 2, 'together')
	returning id as c2 \gset

select throws_like(
	format($$ insert into public.tbl_competitions (series_id, name, side_size, play) values (%L, 'Bad', 2, 'singles') $$, :'series'),
	'%tbl_competitions_play_fits_side%',
	'singles is one a side');

select throws_like(
	format($$ insert into public.tbl_competitions (series_id, name, side_size, play) values (%L, 'Bad', 5, 'together') $$, :'series'),
	'%tbl_competitions_play_fits_side%',
	'together is two to four a side');

select throws_like(
	format($$ insert into public.tbl_competitions (series_id, name, side_size, play) values (%L, 'Bad', 1, 'frame_by_frame') $$, :'series'),
	'%tbl_competitions_play_fits_side%',
	'frame by frame needs a team');

select throws_like(
	format($$ insert into public.tbl_competitions (series_id, name, captains_claim) values (%L, 'Bad', true) $$, :'series'),
	'%tbl_competitions_team_features%',
	'captains claiming players needs teams');

select throws_like(
	format($$ insert into public.tbl_competitions (series_id, name, rules) values (%L, 'Bad', '{"sport": "padel"}') $$, :'series'),
	'%tbl_competitions_rules_check%',
	'a competition cannot override the series'' sport');

insert into public.tbl_stages (competition_id, position, name, format) values (:'c1', 1, 'Night 1', 'fixed')
	returning id as s1 \gset
insert into public.tbl_stages (competition_id, position, name, format) values (:'c1', 2, 'Night 2', 'fixed')
	returning id as s1b \gset
insert into public.tbl_stages (competition_id, position, name, format) values (:'c2', 1, 'Comp Pairs', 'single_elimination')
	returning id as s2 \gset

select throws_like(
	format($$ insert into public.tbl_stages (competition_id, position, name, format, rules) values (%L, 3, 'Bad', 'fixed', '{"sport": "padel"}') $$, :'c1'),
	'%tbl_stages_rules_check%',
	'nor can a stage');

select throws_like(
	format($$ insert into public.tbl_round_rules (stage_id, round, rules) values (%L, 1, '{"sport": "padel"}') $$, :'s2'),
	'%tbl_round_rules_rules_check%',
	'nor a round');

select throws_like(
	format($$ insert into public.tbl_stages (competition_id, position, name, format, format_options) values (%L, 3, 'Bad', 'swiss', '{"nonsense": 1}') $$, :'c1'),
	'%tbl_stages_format_options_ok%',
	'a stage''s format options are checked as a tournament''s are');

-- ─── Entities and members ───
select throws_like(
	format($$ update public.tbl_entities set competition_id = %L where id = %L $$, :'c1', :'e_ann'),
	'%tbl_entities_solo_is_lasting%',
	'a solo entity belongs to no competition');

select throws_like(
	format($$ insert into public.tbl_entities (kind, competition_id) values ('team', %L) $$, :'c2'),
	'%tbl_entities_team_has_a_name%',
	'a team has a name');

insert into public.tbl_entities (kind, competition_id) values ('pair', :'c2') returning id as pair1 \gset
insert into public.tbl_members (player_id, entity_id, competition_id, seat, status)
	values (:'pann', :'pair1', :'c2', 1, 'active');

select throws_like(
	format($$ insert into public.tbl_members (player_id) values (%L) $$, :'pbob'),
	'%tbl_members_has_a_place%',
	'a member is in an entity, a competition or both');

select throws_like(
	format($$ insert into public.tbl_members (player_id, competition_id, status, is_captain) values (%L, %L, 'active', true) $$, :'pbob', :'c2'),
	'%tbl_members_captain_has_an_entity%',
	'a captain is captain of something');

select throws_like(
	format($$ insert into public.tbl_members (player_id, entity_id, competition_id, status) values (%L, %L, %L, 'active') $$, :'pbob', :'pair1', :'c1'),
	'%tbl_members_entity_in_competition%',
	'a member of a competition''s pair is in that competition, not another');

select throws_like(
	format($$ insert into public.tbl_members (player_id, entity_id, status) values (%L, %L, 'active') $$, :'pbob', :'e_ann'),
	'%tbl_members_status_in_a_competition%',
	'a status belongs to a place in a competition');

-- ─── One entry per player per competition ───
-- This file writes the new tables alone, for competitions the old tables never
-- had, so the entries' copy back to the old tables and the draw following
-- them (20261203162811) are off here.
alter table public.tbl_entries disable trigger tbl_entries_a_mirror_back;
alter table public.tbl_entries disable trigger tbl_entries_follow_draw_insert;
alter table public.tbl_entries disable trigger tbl_entries_follow_draw_update;
alter table public.tbl_entries disable trigger tbl_entries_follow_draw_delete;
select lives_ok(
	format($$ insert into public.tbl_entries (competition_id, entity_id) values (%L, %L) $$, :'c1', :'e_ann'),
	'Ann enters the singles on her own');

select lives_ok(
	format($$ insert into public.tbl_entries (competition_id, entity_id) values (%L, %L) $$, :'c2', :'pair1'),
	'and the pairs in a pair: another competition');

select throws_like(
	format($$ insert into public.tbl_entries (competition_id, entity_id) values (%L, %L) $$, :'c2', :'e_ann'),
	'TDC (Error): Comp Ann is already in another entry of this competition.',
	'she cannot also enter the pairs on her own');

update public.tbl_entries set status = 'withdrawn' where competition_id = :'c2' and entity_id = :'pair1';

select throws_like(
	format($$ insert into public.tbl_entries (competition_id, entity_id) values (%L, %L) $$, :'c2', :'e_ann'),
	'TDC (Error): Comp Ann is already in another entry of this competition.',
	'a withdrawn entry still counts, as it does today');

-- A saved pair (no competition of its own) entered with Cat alone so far.
insert into public.tbl_entities (kind) values ('pair') returning id as pair2 \gset
insert into public.tbl_members (player_id, entity_id, seat) values (:'pcat', :'pair2', 1);
insert into public.tbl_entries (competition_id, entity_id) values (:'c2', :'pair2');

select throws_like(
	format($$ insert into public.tbl_members (player_id, entity_id, seat) values (%L, %L, 2) $$, :'pann', :'pair2'),
	'TDC (Error): Comp Ann is already in another entry of this competition.',
	'nor join an entered pair as its second player');

select lives_ok(
	format($$ insert into public.tbl_members (player_id, entity_id, seat) values (%L, %L, 2) $$, :'pbob', :'pair2'),
	'Bob, in no other entry there, can');

select throws_like(
	format($$ insert into public.tbl_entries (competition_id, entity_id) values (%L, %L) $$, :'c2', :'e_bob'),
	'TDC (Error): Comp Bob is already in another entry of this competition.',
	'and is then in that pair''s entry, not one of his own');

-- ─── Fixtures ───
-- This file writes the new tables alone, for competitions the old tables never
-- had, so the fixtures' copy back to the old tables and their matches' link to
-- an old tournament (20261203155247) are off here.
alter table public.tbl_fixtures disable trigger tbl_fixtures_a_mirror_back;
alter table public.tbl_fixture_tables disable trigger tbl_fixture_tables_a_mirror_back;
alter table public.tbl_fixtures disable trigger tbl_fixtures_match_link;
insert into public.tbl_entries (competition_id, entity_id) values (:'c1', :'e_bob');
select id as en_ann from public.tbl_entries where competition_id = :'c1' and entity_id = :'e_ann' \gset
select id as en_bob from public.tbl_entries where competition_id = :'c1' and entity_id = :'e_bob' \gset
select id as en_pair2 from public.tbl_entries where competition_id = :'c2' and entity_id = :'pair2' \gset
select id as en_pair1 from public.tbl_entries where competition_id = :'c2' and entity_id = :'pair1' \gset

select lives_ok(
	format($$ insert into public.tbl_fixtures (stage_id, round, position, home_entry_id, away_entry_id, match_number, external_ref)
		values (%L, 1, 1, %L, %L, 1, 'R-1') $$, :'s1', :'en_ann', :'en_bob'),
	'a fixture on night 1, match 1');

select throws_ok(
	format($$ insert into public.tbl_fixtures (stage_id, round, position, home_entry_id, away_entry_id, match_number)
		values (%L, 1, 1, %L, %L, 1) $$, :'s1b', :'en_bob', :'en_ann'),
	'P0001', 'TDC (Error): match number 1 is already used in this competition.',
	'match numbers are unique across the competition''s nights');

select throws_ok(
	format($$ insert into public.tbl_fixtures (stage_id, round, position, home_entry_id, away_entry_id, external_ref)
		values (%L, 1, 1, %L, %L, 'R-1') $$, :'s1b', :'en_bob', :'en_ann'),
	'P0001', 'TDC (Error): the reference "R-1" is already used in this competition.',
	'and so are outside references');

select lives_ok(
	format($$ insert into public.tbl_fixtures (stage_id, round, position, home_entry_id, away_entry_id, match_number, external_ref)
		values (%L, 1, 1, %L, %L, 1, 'R-1') $$, :'s2', :'en_pair1', :'en_pair2'),
	'another competition has its own match 1 and R-1');

select tests.sign_in(:'ann');
select public.tdc_create_match(:'pbob', tests.rules()) as m \gset
select tests.sign_out();

select throws_like(
	format($$ insert into public.tbl_fixtures (stage_id, round, position, home_entry_id, match_id, match_number)
		values (%L, 1, 2, %L, %L, 9) $$, :'s1', :'en_ann', :'m'),
	'%tbl_fixtures_match_has_both_sides%',
	'a bye has no match');

-- ─── The match's new columns ───
select throws_like(
	format($$ update public.tbl_matches set competition_id = %L, stage_id = %L where id = %L $$, :'c1', :'s2', :'m'),
	'%tbl_matches_stage_in_competition%',
	'a match''s stage is in its competition');

select lives_ok(
	format($$ update public.tbl_matches set competition_id = %L, stage_id = %L, home_entity_id = %L, away_entity_id = %L,
		side_size = 1, play = 'singles' where id = %L $$, :'c1', :'s1', :'e_ann', :'e_bob', :'m'),
	'a singles match of night 1, Ann v Bob as entities');

select throws_like(
	format($$ update public.tbl_matches set away_entity_id = %L where id = %L $$, :'e_ann', :'m'),
	'%tbl_matches_entities_differ%',
	'the two sides differ');

select throws_like(
	format($$ update public.tbl_matches set side_size = 2 where id = %L $$, :'m'),
	'%tbl_matches_play_fits_side%',
	'singles is one a side on the match too');

delete from public.tbl_stages where id = :'s1';

select is(
	(select (stage_id is null and competition_id = :'c1') from public.tbl_matches where id = :'m'),
	true, 'deleting a stage keeps the match and its competition, and forgets the stage');

-- ─── Standings columns ───
-- This file writes the new tables alone, for competitions the old tables never
-- had, so the copy back to the old table (20261203144721) is off here.
alter table public.tbl_standing_columns disable trigger tbl_standing_columns_a_mirror_back;
select lives_ok(
	format($$ insert into public.tbl_standing_columns (competition_id, scope, position, name, equation)
		values (%L, 'entry', 1, 'Used', '[{"t": "var", "v": "players_used"}]'),
		       (%L, 'entry', 2, 'Pts', '[{"t": "var", "v": "points"}]') $$, :'c1', :'c1'),
	'an entry column takes a team''s value or a tournament entrant''s');

select throws_like(
	format($$ insert into public.tbl_standing_columns (competition_id, scope, position, name, equation)
		values (%L, 'entry', 3, 'Lg', '[{"t": "var", "v": "leagues_played"}]') $$, :'c1'),
	'%tbl_standing_columns_equation_valid%',
	'but not a value only a player has');

-- ─── A venue's tables ───
insert into public.tbl_venues (name, slug) values ('Comp Venue', 'comp-venue') returning id as venue \gset
insert into public.tbl_venue_tables (venue_id, number) values (:'venue', 1);

select throws_like(
	format($$ insert into public.tbl_venue_tables (venue_id, number) values (%L, 1) $$, :'venue'),
	'%tbl_venue_tables_number_once%',
	'a venue has one table 1');

select * from finish();
rollback;
