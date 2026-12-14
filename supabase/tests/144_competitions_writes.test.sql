-- Competitions redesign, step 4, stage 3: the writes (STATUS-detail RD1;
-- competitions-functions.md). One section per old table as its writers move
-- onto the new table and its mirror is turned round (new → old).
--
--   nothing of ours writes a moved old table but the mirror back
--   standings columns (20261203144721): a new season's and a new
--     tournament's defaults land in the new table and are copied back with
--     today's scope words; add, move, rank, remove and reset written to the
--     new table and the old one kept the same, row for row
--   the leaves (20261203145540): round rules set, moved by inserting and
--     deleting a round, and cleared, the old table holding them whole; a
--     poster made with its tournament, published and unpublished; a buy-in
--     added, paid and removed; a join request asked, cancelled, asked again
--     and declined; a connect request naming its competition
--   league fixtures (20261203152746): a schedule generated, refused tables
--     while the season is played nowhere, then given a venue: a fixture
--     added with tables, moved to another night, its sides swapped, its
--     match started (numbered, in its season) and taken off; the old row's
--     own notes kept; the tables following the season to another venue and
--     staying while it has none; a team deleted taking its fixture; the
--     schedule cleared, nights and all. Old and new the same after each
--   tournament fixtures (20261203155247): a knockout's draw as its players
--     came in; tables refused while it is played nowhere, but no table by
--     hand allowed and held; given a venue, tables handed out round the
--     match held without one; a match started (numbered, linked to its
--     tournament); a player taken out with a reason (kept as the fixture's
--     note, the match off first); drawn again. Old and new the same
--   the match core (20261203160712): the mirror's match triggers gone; a
--     social match on each player's own entity; a social two a side on a pair
--     made for it, its seats copied back; a league team match in its season
--     and night, staying in its season off its fixture; a tournament match in
--     its tournament and stage; a deleted match naming its sides' entities; a
--     league match's shape following its rules, a tournament match's not
--   tournament entrants (20261203162811): added, walk-ins, entering and
--     withdrawing oneself, seeded, paid, removed; notes refused. Old and new
--     the same after each
--   teams and league entrants (20261203163924): a team made (entity and entry,
--     one id); a captain added on it, a player claimed, made captain,
--     released; the team renamed; a player removed. A singles season: a
--     player interested (an entry, no team), then playing (a team of one with
--     the entry's id, its captain), then withdrawn; inactive refused; a team
--     of one's name refused. Old and new the same after each
--   creating and settings (20261203164828 to 20261203171225): an official
--     and a notification name their competition; where a tournament is
--     played copied back; a tournament made (its code, poster and standings),
--     renamed with new rules (the old row's rules rebuilt), turned recurring
--     and back (the series'), deleted; a league made with a venue and a team
--     size (on its series), a season opened (its competition takes them, its
--     period made), the league turned singles (the season with it); a
--     league's match numbered from its series. Nothing writes the old tables
begin;
\ir _helpers.psql
select plan(125);

-- Old and new hold the same columns for one competition, field for field.
create function tests.sc_same(p_c uuid)
returns boolean
language sql
as $$
	select (select count(*) from public.tbl_standing_columns where competition_id = p_c)
			= (select count(*) from public.tbl_league_standing_columns where coalesce(league_season_id, tournament_id) = p_c)
		and not exists (
			select 1 from public.tbl_standing_columns n
			left join public.tbl_league_standing_columns o on o.id = n.id
			where n.competition_id = p_c
				and (o.id is null
					or coalesce(o.league_season_id, o.tournament_id) <> n.competition_id
					or case o.scope when 'player' then 'player' else 'entry' end <> n.scope
					or o.position <> n.position or o.name <> n.name or o.equation <> n.equation
					or o.decimals <> n.decimals or o.rank_priority is distinct from n.rank_priority
					or o.higher_first <> n.higher_first or o.created_by is distinct from n.created_by));
$$;

-- The functions of ours that still write a table: the mirror's own aside, and
-- the merge, which writes both old and new until step 7.
create function tests.writers_of(p_table text)
returns text
language sql
as $$
	select coalesce(string_agg(p.proname, ', ' order by p.proname), '')
	from pg_proc p join pg_namespace n on n.oid = p.pronamespace
	where n.nspname in ('public', 'private') and p.proname not like 'tdc\_mirror\_%'
		and p.proname <> 'tdc_merge_players'
		and p.prosrc ~* ('(insert\s+into|update|delete\s+from)\s+(public\.)?' || p_table || '\M');
$$;

select tests.create_user('Wr Dee') as dee \gset
select tests.runs_many(:'dee');
select tests.sign_in(:'dee');
select public.tdc_create_league('Wr League', tests.rules('{"team_size": 2}')) as league \gset
select public.tdc_create_league_season(:'league', 'Spring') as season \gset
select public.tdc_create_tournament('Wr Night', tests.rules('{"draws_allowed": true}'), 'round_robin') as t \gset
select tests.sign_out();

-- ─── Standings columns ───

select is(tests.writers_of('tbl_league_standing_columns'), '', 'nothing writes the old standings columns');

select is((select string_agg(scope || ' ' || position, ', ' order by scope, position) from public.tbl_standing_columns where competition_id = :'season'),
	'entry 1, entry 2, entry 3, entry 4, entry 5, entry 6, player 1, player 2, player 3',
	'a new season''s defaults are in the new table');
select is((select count(*)::int from public.tbl_league_standing_columns where league_season_id = :'season' and scope = 'team'), 6,
	'and copied back as the season''s team columns');
select ok(tests.sc_same(:'season'), 'the season''s columns: old and new the same');
select is((select count(*)::int from public.tbl_league_standing_columns where tournament_id = :'t' and scope = 'entrant'), 8,
	'a new tournament''s defaults are copied back as its entrant columns');
select ok(tests.sc_same(:'t'), 'the tournament''s columns: old and new the same');

select tests.sign_in(:'dee');
select public.tdc_add_standing_column(:'season', 'team', 'Lost', '[{"t":"var","v":"frames_lost"}]') as col \gset
select tests.sign_out();
select is((select scope from public.tbl_standing_columns where id = :'col'), 'entry', 'a team column added is an entry column');
select is((select scope from public.tbl_league_standing_columns where id = :'col'), 'team', 'and the old table has it as a team column, same id');

select tests.sign_in(:'dee');
select public.tdc_move_standing_column(:'col', 1);
select public.tdc_set_standing_column_rank(:'col', 1);
select tests.sign_out();
select is((select position || ' ' || rank_priority from public.tbl_league_standing_columns where id = :'col'), '1 1', 'moved and ranked: the old table follows');
select ok(tests.sc_same(:'season'), 'old and new the same after the move and the rank');

select tests.sign_in(:'dee');
select public.tdc_remove_standing_column(:'col');
select tests.sign_out();
select ok(not exists (select 1 from public.tbl_league_standing_columns where id = :'col') and tests.sc_same(:'season'),
	'removed from both, the rest closed up the same');

select tests.sign_in(:'dee');
select public.tdc_add_standing_column(:'t', 'entrant', 'Lost all', '[{"t":"var","v":"matches_lost"},{"t":"op","v":"+"},{"t":"var","v":"frames_lost"}]') as tcol \gset
select tests.sign_out();
select is((select scope || ' ' || (tournament_id = :'t')::text from public.tbl_league_standing_columns where id = :'tcol'), 'entrant true',
	'a tournament''s column is copied back as an entrant column');

select tests.sign_in(:'dee');
select public.tdc_reset_standing_columns(:'season', 'team');
select public.tdc_reset_standing_columns(:'t', 'entrant');
select tests.sign_out();
select ok(tests.sc_same(:'season') and tests.sc_same(:'t'), 'back to the defaults: old and new the same');
select is((select count(*)::int from public.tbl_standing_columns where competition_id = :'t'), 8, 'the tournament has its eight again');

-- ─── The leaves ───

select is(tests.writers_of('tbl_tournament_round_rules') || '|' || tests.writers_of('tbl_tournament_posters') || '|'
		|| tests.writers_of('tbl_tournament_buy_ins') || '|' || tests.writers_of('tbl_team_join_requests'),
	'|||', 'nothing writes the old round rules, posters, buy-ins or join requests');

-- Round rules: a knockout of eight is three rounds.
select tests.create_user('Wr Ann') as ann \gset
select tests.create_user('Wr Ben') as ben \gset
select tests.sign_in(:'dee');
create temp table wr_walk as select * from public.tdc_add_walk_in_entrants(:'t', array['Jo', 'Cy', 'Di']);
select public.tdc_create_tournament('Wr Cup', tests.rules()) as ko \gset
select public.tdc_add_entrant(:'ko', tests.player_of(:'ann'), 'confirmed') as e_ann \gset
select count(*) from public.tdc_add_walk_in_entrants(:'ko', array['Kb', 'Kc', 'Kd', 'Ke', 'Kf', 'Kg', 'Kh']);
-- The director fills the draw (no draw makes itself since 10 Dec).
select public.tdc_generate_draw(:'ko', true);
select public.tdc_set_round_rules(:'ko', 2, tests.rules('{"win_condition_target": 7}'), p_apply => true);
select public.tdc_set_round_rules(:'ko', 3, tests.rules('{"win_condition_target": 9}'), p_apply => true);
select tests.sign_out();

create function tests.rr(p_t uuid)
returns text
language sql
as $$
	select coalesce(string_agg(o.round || ':' || (o.rules->>'win_condition_target'), ' ' order by o.round), '')
	from public.tbl_tournament_round_rules o where o.tournament_id = p_t;
$$;
create function tests.rr_same(p_t uuid)
returns boolean
language sql
as $$
	select (select count(*) from public.tbl_tournament_round_rules where tournament_id = p_t)
			= (select count(*) from public.tbl_round_rules r join public.tbl_stages st on st.id = r.stage_id where st.competition_id = p_t)
		and not exists (
			select 1 from public.tbl_round_rules r
			join public.tbl_stages st on st.id = r.stage_id and st.competition_id = p_t and st.position = 1
			left join public.tbl_tournament_round_rules o on o.tournament_id = p_t and o.bracket = r.bracket and o.round = r.round
			where o.rules is distinct from private.tdc_rules_for_round(p_t, r.bracket, r.round)
				or o.created_by is distinct from r.created_by);
$$;

select is(tests.rr(:'ko'), '2:7 3:9', 'round rules set: the old table has them');
select ok(tests.rr_same(:'ko'), 'and holds each whole: the tournament''s rules with the round''s own laid over (8 Dec)');
select ok(not (select r.rules ? 'team_size' or r.rules ? 'version' from public.tbl_round_rules r join public.tbl_stages st on st.id = r.stage_id
		where st.competition_id = :'ko' and r.round = 2), 'the new table holds a round''s rules without them');

select tests.sign_in(:'dee');
select public.tdc_insert_round(:'ko', 2, 'main', true);
select tests.sign_out();
select is(tests.rr(:'ko'), '3:7 4:9', 'a round inserted before round 2: the rules move up in both');
select ok(tests.rr_same(:'ko'), 'old and new the same after the insert');

select tests.sign_in(:'dee');
select public.tdc_delete_round(:'ko', 2, 'main', true);
select tests.sign_out();
select is(tests.rr(:'ko'), '2:7 3:9', 'the empty round deleted: they move back');
select ok(tests.rr_same(:'ko'), 'old and new the same after the delete');

select tests.sign_in(:'dee');
select public.tdc_clear_round_rules(:'ko', 3);
select tests.sign_out();
select is(tests.rr(:'ko'), '2:7', 'round 3''s rules cleared from both');
select ok(tests.rr_same(:'ko'), 'old and new the same after the clear');

-- Posters: a new tournament has one.
select is((select is_public::text || ' ' || include_draw::text from public.tbl_tournament_posters where tournament_id = :'t'),
	'true true', 'a new tournament''s poster row is copied back');
select tests.sign_in(:'dee');
select public.tdc_publish_poster(:'t', p_include_entrants => true, p_include_draw => false, p_public => true);
select tests.sign_out();
select ok((select o.snapshot = n.snapshot and o.generated_at = n.generated_at and not o.include_draw and o.include_entrants
		from public.tbl_tournament_posters o join public.tbl_posters n on n.competition_id = o.tournament_id
		where o.tournament_id = :'t'), 'published: the old row has the new snapshot and settings');
select tests.sign_in(:'dee');
select public.tdc_unpublish_poster(:'t');
select tests.sign_out();
select is((select is_public from public.tbl_tournament_posters where tournament_id = :'t'), false, 'unpublished in both');

-- Buy-ins.
select tests.sign_in(:'dee');
select public.tdc_add_buy_in(:'e_ann') as b1 \gset
select tests.sign_out();
select is((select entrant_id from public.tbl_tournament_buy_ins where id = :'b1'), :'e_ann'::uuid, 'a buy-in added is copied back, same id');
select tests.sign_in(:'dee');
select public.tdc_set_buy_in_paid(:'b1', true);
select tests.sign_out();
select ok((select o.paid_at = n.paid_at from public.tbl_tournament_buy_ins o join public.tbl_entry_buy_ins n on n.id = o.id where o.id = :'b1'),
	'paid in both, at the same moment');
select tests.sign_in(:'dee');
select public.tdc_remove_buy_in(:'b1');
select tests.sign_out();
select ok(not exists (select 1 from public.tbl_tournament_buy_ins where id = :'b1'), 'removed from both');

-- Join requests: Ben is in the season on no team and asks Alpha.
select tests.sign_in(:'dee');
select public.tdc_create_team(:'season', 'Alpha') as alpha \gset
select public.tdc_add_league_entrant(:'season', tests.player_of(:'ann'), :'alpha', true);
select public.tdc_add_league_entrant(:'season', tests.player_of(:'ben'));
select tests.sign_in(:'ben');
select public.tdc_request_team(:'alpha');
select tests.sign_out();
select is((select count(*)::int from public.tbl_team_join_requests o join public.tbl_entity_join_requests n on n.id = o.id
		where o.team_id = :'alpha' and n.entity_id = :'alpha' and o.player_id = tests.player_of(:'ben') and n.player_id = o.player_id),
	1, 'a request to join is in both, same id');
select tests.sign_in(:'ben');
select public.tdc_cancel_team_request(:'alpha');
select tests.sign_out();
select is((select count(*)::int from public.tbl_team_join_requests where team_id = :'alpha'), 0, 'cancelled: gone from the old table');
select tests.sign_in(:'ben');
select public.tdc_request_team(:'alpha');
select tests.sign_in(:'dee');
select public.tdc_decline_team_request(:'alpha', tests.player_of(:'ben'));
select tests.sign_out();
select is((select count(*)::int from public.tbl_team_join_requests where team_id = :'alpha')
		+ (select count(*)::int from public.tbl_entity_join_requests where entity_id = :'alpha'), 0, 'declined: gone from both');

-- Connect requests: the writer names the competition itself.
select tests.sign_in(:'dee');
select public.tdc_ask_to_connect(:'t', (select player_id from wr_walk where name = 'Jo'), tests.player_of(:'ben')) as cr \gset
select tests.sign_out();
select is((select competition_id from public.tbl_player_connect_requests where id = :'cr'), :'t'::uuid,
	'a connect request names its competition');
select ok(not exists (select 1 from pg_trigger where tgname = 'tbl_player_connect_requests_a_mirror'),
	'without the trigger that filled it');

-- ─── League fixtures ───

select is(tests.writers_of('tbl_league_fixtures'), '', 'nothing writes the old league fixtures');

-- Old and new hold the same fixtures for one season, field for field, and a
-- night (a stage) for each round that has one.
create function tests.lf_same(p_s uuid)
returns boolean
language sql
as $$
	select (select count(*) from public.tbl_league_fixtures where league_season_id = p_s)
			= (select count(*) from public.tbl_fixtures f join public.tbl_stages st on st.id = f.stage_id where st.competition_id = p_s)
		and (select count(*) from public.tbl_stages where competition_id = p_s)
			= (select count(distinct round) from public.tbl_league_fixtures where league_season_id = p_s)
		and not exists (
			select 1 from public.tbl_fixtures x
			join public.tbl_stages st on st.id = x.stage_id and st.competition_id = p_s
			left join public.tbl_league_fixtures o on o.id = x.id
			where o.id is null or o.league_season_id <> p_s or o.round <> st.position or o.position <> x.position
				or o.home_team_id is distinct from x.home_entry_id or o.away_team_id is distinct from x.away_entry_id
				or o.match_id is distinct from x.match_id or o.match_number is distinct from x.match_number
				or o.scheduled_at is distinct from x.scheduled_at or o.venue_id is distinct from x.venue_id
				or o.created_by is distinct from x.created_by or o.external_ref is distinct from x.external_ref
				or o.table_numbers <> coalesce((select array_agg(vt.number order by vt.number)
					from public.tbl_fixture_tables ft join public.tbl_venue_tables vt on vt.id = ft.table_id
					where ft.fixture_id = x.id), '{}'));
$$;

select tests.create_user('Wr Cyd') as cyd \gset
select tests.sign_in(:'dee');
select public.tdc_create_league_season(:'league', 'Summer') as fs \gset
select public.tdc_create_team(:'fs', 'Reds') as reds \gset
select public.tdc_create_team(:'fs', 'Blues') as blues \gset
select public.tdc_create_team(:'fs', 'Greens') as greens \gset
select public.tdc_add_league_entrant(:'fs', tests.player_of(:'ann'), :'reds', true);
select public.tdc_add_league_entrant(:'fs', tests.player_of(:'ben'), :'blues', true);
select public.tdc_add_league_entrant(:'fs', tests.player_of(:'cyd'), :'greens', true);

select throws_ok(format($$ select public.tdc_generate_league_fixtures(%L, 1, '2026-12-07 18:00+00', 7, false, false, 1, 1) $$, :'fs'),
	'P0001', 'Tables belong to a venue, and this league is not played at one yet. Set where it is played first, or make the fixtures with 0 tables a match.',
	'tables need a venue: Generate with tables in a season played nowhere is refused');
select is(public.tdc_generate_league_fixtures(:'fs', 1, '2026-12-07 18:00+00', 7, false, false, 1, 0), 6,
	'with no tables it makes the schedule: three nights of a match and a bye');
select tests.sign_out();
select ok(tests.lf_same(:'fs'), 'generated: old and new the same, a night for each round');
select is((select string_agg(st.name || ' ' || to_char(st.starts_at at time zone 'UTC', 'DD Mon'), ', ' order by st.position)
		from public.tbl_stages st where st.competition_id = :'fs'),
	'Round 1 07 Dec, Round 2 14 Dec, Round 3 21 Dec', 'each night starts with its fixtures');

select tests.sign_in(:'dee');
select throws_ok(format($$ select public.tdc_add_league_fixture(%L, 4, %L, %L, null, null, array[2]) $$, :'fs', :'reds', :'blues'),
	'P0001', 'Tables belong to a venue, and this league is not played at one yet. Set where it is played first.',
	'a fixture added with tables in a season played nowhere is refused');
select throws_ok(format($$ select public.tdc_add_league_fixture(%L, 4, %L, %L, null, 'Bring cues') $$, :'fs', :'reds', :'blues'),
	'P0001', 'TDC (Error): a fixture''s notes are no longer kept.', 'and one with notes (they are not carried)');
select tests.sign_out();
select is((select count(*)::int from public.tbl_stages where competition_id = :'fs'), 3, 'neither left a night behind');

-- The season is played at a venue with four tables.
insert into public.tbl_venues (name, slug, table_count) values ('Wr Club', 'wr-club', 4) returning id as v1 \gset
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'fs', :'v1', 1);

select tests.sign_in(:'dee');
select public.tdc_add_league_fixture(:'fs', 4, :'reds', :'blues', '2026-12-28 18:00+00', null, array[3, 2]) as f4 \gset
select tests.sign_out();
select is((select table_numbers from public.tbl_league_fixtures where id = :'f4'), array[2, 3], 'added with its tables: copied back');
select ok((select bool_and(vt.venue_id = :'v1') and count(*) = 2 from public.tbl_fixture_tables ft
		join public.tbl_venue_tables vt on vt.id = ft.table_id where ft.fixture_id = :'f4'), 'which are the venue''s');
select ok(tests.lf_same(:'fs'), 'old and new the same, with the fourth night');

-- The old row's own notes (the import's) stay.
update public.tbl_league_fixtures set notes = 'Imported' where id = :'f4';
select tests.sign_in(:'dee');
select public.tdc_set_league_fixture(:'f4', p_round => 3, p_table_numbers => array[5]);
select tests.sign_out();
select is((select round || ' ' || position || ' ' || table_numbers::text || ' ' || notes from public.tbl_league_fixtures where id = :'f4'),
	'3 3 {5} Imported', 'moved to night 3 with table 5 (one the venue lacked): copied back, the old notes kept');
select ok(tests.lf_same(:'fs') and not exists (select 1 from public.tbl_stages where competition_id = :'fs' and position = 4),
	'old and new the same; night 4, left empty, is gone');

-- Swap: night 1's match and bye.
select id as r1a from public.tbl_league_fixtures where league_season_id = :'fs' and round = 1 and away_team_id is not null \gset
select id as r1b from public.tbl_league_fixtures where league_season_id = :'fs' and round = 1 and away_team_id is null \gset
select home_team_id as r1b_home from public.tbl_league_fixtures where id = :'r1b' \gset
select tests.sign_in(:'dee');
select public.tdc_swap_league_fixture_sides(:'r1a', 'home', :'r1b', 'home');
select tests.sign_out();
select is((select home_team_id from public.tbl_league_fixtures where id = :'r1a'), :'r1b_home'::uuid, 'sides swapped: copied back');
select ok(tests.lf_same(:'fs'), 'old and new the same after the swap');

-- The match: numbered, in its season.
select tests.sign_in(:'dee');
select public.tdc_create_league_match(:'r1a') as lm \gset
select tests.sign_out();
select ok((select o.match_id = :'lm' and o.match_number is not null from public.tbl_league_fixtures o where o.id = :'r1a'),
	'a match started: the old row has it and its number');
select is((select competition_id from public.tbl_matches where id = :'lm'), :'fs'::uuid, 'and the match is in its season');
select ok(tests.lf_same(:'fs'), 'old and new the same with the match');
select tests.sign_in(:'dee');
select public.tdc_detach_league_match(:'r1a');
select tests.sign_out();
select ok((select match_id is null from public.tbl_league_fixtures where id = :'r1a')
		and exists (select 1 from public.tbl_matches where id = :'lm'), 'taken off: the old row lets go, the match is kept');

-- The season moves to another venue: the tables go with it, by number.
insert into public.tbl_venues (name, slug) values ('Wr Hall', 'wr-hall') returning id as v2 \gset
delete from public.tbl_competition_venues where competition_id = :'fs';
select ok((select bool_and(vt.venue_id = :'v1') from public.tbl_fixture_tables ft join public.tbl_venue_tables vt on vt.id = ft.table_id
		where ft.fixture_id = :'f4'), 'played nowhere for a moment: the tables stay');
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'fs', :'v2', 1);
select is((select string_agg(vt.number || '@' || (vt.venue_id = :'v2')::text, ',') from public.tbl_fixture_tables ft
		join public.tbl_venue_tables vt on vt.id = ft.table_id where ft.fixture_id = :'f4'), '5@true', 'then move to the new venue');
select ok(tests.lf_same(:'fs'), 'old and new the same after the move');

-- A team deleted takes its fixture with it, as the old table's key does.
select tests.sign_in(:'dee');
select public.tdc_create_team(:'fs', 'Spare') as spare \gset
select public.tdc_add_league_fixture(:'fs', 2, :'spare', :'reds') as fsp \gset
select public.tdc_delete_team(:'spare');
select tests.sign_out();
select ok(not exists (select 1 from public.tbl_fixtures where id = :'fsp') and tests.lf_same(:'fs'),
	'a team deleted takes its fixture from both');

-- Remove one, then clear the rest.
select tests.sign_in(:'dee');
select public.tdc_remove_league_fixture(:'f4');
select tests.sign_out();
select ok(not exists (select 1 from public.tbl_league_fixtures where id = :'f4') and tests.lf_same(:'fs'), 'removed from both');
select tests.sign_in(:'dee');
select public.tdc_clear_league_fixtures(:'fs', true);
select tests.sign_out();
select is((select count(*)::int from public.tbl_league_fixtures where league_season_id = :'fs')
		+ (select count(*)::int from public.tbl_stages where competition_id = :'fs'), 0, 'cleared: no fixture left in either, nor a night');

-- ─── Tournament fixtures ───

select is(tests.writers_of('tbl_tournament_fixtures'), '', 'nothing writes the old tournament fixtures');

-- Old and new hold the same fixtures for one tournament, column for column
-- (the view is the new rows in the old row's shape).
create function tests.tf_same(p_t uuid)
returns boolean
language sql
as $$
	select not exists (
		(select * from public.tbl_tournament_fixtures where tournament_id = p_t
		 except select * from private.v_tournament_fixtures where tournament_id = p_t)
		union all
		(select * from private.v_tournament_fixtures where tournament_id = p_t
		 except select * from public.tbl_tournament_fixtures where tournament_id = p_t));
$$;

select ok(tests.tf_same(:'ko'), 'the knockout''s draw, made as its players came in: old and new the same');
select is((select count(*)::int from public.tbl_tournament_fixtures where tournament_id = :'ko'), 7,
	'eight players: seven fixtures in both');

select id as k1 from public.tbl_tournament_fixtures where tournament_id = :'ko' and round = 1 and position = 1 \gset
select id as k2 from public.tbl_tournament_fixtures where tournament_id = :'ko' and round = 1 and position = 2 \gset
select tests.sign_in(:'dee');
select throws_ok(format($$ select public.tdc_set_tournament_tables(%L, '{1,2}') $$, :'ko'),
	'P0001', 'Tables belong to a venue, and this tournament is not played at one yet. Set where it is played first.',
	'tables need a venue: a tournament played nowhere is refused its tables');
select throws_ok(format($$ select public.tdc_set_fixture_table(%L, 3) $$, :'k1'),
	'P0001', 'Tables belong to a venue, and this tournament is not played at one yet. Set where it is played first.',
	'and a match its table');
select public.tdc_set_fixture_table(:'k1', null);
select tests.sign_out();
select is((select table_manual::text || ' ' || coalesce(table_no::text, 'none') from public.tbl_tournament_fixtures where id = :'k1'),
	'true none', 'no table, set by hand (which needs no venue): copied back');
select ok((select no_table from public.tbl_fixtures where id = :'k1'), 'and held on the new row');

insert into public.tbl_venues (name, slug) values ('Wr Arena', 'wr-arena') returning id as v3 \gset
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'ko', :'v3', 1);
select tests.sign_in(:'dee');
select public.tdc_set_tournament_tables(:'ko', '{1,2}');
select tests.sign_out();
select is((select string_agg(coalesce(table_no::text, '-'), ',' order by position) from public.tbl_tournament_fixtures
		where tournament_id = :'ko' and round = 1), '-,1,2,-',
	'given a venue and tables 1 and 2: handed out in order, round the match held without one');
select ok(tests.tf_same(:'ko'), 'old and new the same with the tables');

select tests.sign_in(:'dee');
select public.tdc_create_fixture_match(:'k2') as km \gset
select tests.sign_out();
select ok((select o.match_id = :'km' and o.match_number is not null and x.match_number = o.match_number
		from public.tbl_tournament_fixtures o join public.tbl_fixtures x on x.id = o.id where o.id = :'k2'),
	'a match started: numbered, and the old row the same');
select is((select tournament_id from public.tbl_matches where id = :'km'), :'ko'::uuid, 'and the match is linked to its tournament');

-- A started draw is locked (20261210131229): Clear to start takes the
-- match off, then the player is taken out.
select tests.sign_in(:'dee');
select public.tdc_reset_draw(:'ko');
select public.tdc_swap_fixture_player(:'k2', 'home', null, p_apply => true, p_reason => 'Went home ill');
select tests.sign_out();
select is((select notes from public.tbl_fixtures where id = :'k2'), 'Player changed: Went home ill',
	'a player taken out with a reason: the reason is the fixture''s note');
select ok((select o.notes = x.notes and o.match_id is null and o.home_entrant_id is null
		from public.tbl_tournament_fixtures o join public.tbl_fixtures x on x.id = o.id where o.id = :'k2'),
	'copied back: the match came off before the side emptied');
select ok(tests.tf_same(:'ko'), 'old and new the same after the swap');

select tests.sign_in(:'dee');
select public.tdc_generate_draw(:'ko', p_replace => true, p_detach_matches => true);
select tests.sign_out();
select ok(tests.tf_same(:'ko'), 'drawn again: old and new the same');

-- ─── The match core ───

select is(tests.writers_of('tbl_match_side_players'), '', 'nothing writes the old seats (but the merge, until step 7)');
select ok(not exists (select 1 from pg_trigger where tgname in ('tbl_matches_a_mirror', 'tbl_deleted_matches_a_mirror',
		'tbl_match_side_players_a_mirror_insert', 'tbl_match_side_players_a_mirror_delete')),
	'the mirror''s match triggers are gone: the writers fill the new columns');

create function tests.solo(p_user uuid)
returns uuid
language sql
as $$ select id from public.tbl_entities where solo_player_id = tests.player_of(p_user); $$;

select tests.sign_in(:'ann');
select public.tdc_create_match(tests.player_of(:'ben'), tests.rules()) as sm \gset
select public.tdc_create_team_match(array[tests.player_of(:'ann'), tests.player_of(:'cyd')],
	array[tests.player_of(:'ben'), tests.player_of(:'dee')], tests.rules()) as dm \gset
select tests.sign_out();
select ok((select home_entity_id = tests.solo(:'ann') and away_entity_id = tests.solo(:'ben')
		and competition_id is null and stage_id is null and side_size = 1 and play = 'singles'
		from public.tbl_matches where id = :'sm'),
	'a social match: each player''s own entity, one a side, singles');
select ok((select h.kind = 'pair' and not h.saved and a.kind = 'pair' and not a.saved and m.side_size = 2 and m.play = 'together'
		from public.tbl_matches m join public.tbl_entities h on h.id = m.home_entity_id join public.tbl_entities a on a.id = m.away_entity_id
		where m.id = :'dm'),
	'a social two a side: a pair made for the match each side, two a side, together');
select ok((select array_agg(player_id order by seat) from public.tbl_match_side_players where match_id = :'dm' and side = 'home')
			= array[tests.player_of(:'ann'), tests.player_of(:'cyd')]
		and (select array_agg(player_id order by seat) from public.tbl_match_side_players where match_id = :'dm' and side = 'away')
			= array[tests.player_of(:'ben'), tests.player_of(:'dee')],
	'its seats copied back, seat for seat');

select tests.sign_in(:'dee');
select public.tdc_generate_league_fixtures(:'fs', 1, '2026-12-07 18:00+00', 7, false, false, 1, 0);
select tests.sign_out();
select id as lf from public.tbl_league_fixtures where league_season_id = :'fs' and round = 1 and away_team_id is not null \gset
select tests.sign_in(:'dee');
select public.tdc_create_league_match(:'lf') as lm2 \gset
select tests.sign_out();
select ok((select m.home_entity_id = f.home_team_id and m.away_entity_id = f.away_team_id and m.competition_id = :'fs'
		and m.stage_id = x.stage_id and m.side_size = 2 and m.play = 'frame_by_frame'
		from public.tbl_matches m join public.tbl_league_fixtures f on f.match_id = m.id join public.tbl_fixtures x on x.id = f.id
		where m.id = :'lm2'),
	'a league team match: the teams'' entities, its season and night, two a side, frame by frame');
select tests.sign_in(:'dee');
select public.tdc_detach_league_match(:'lf');
select tests.sign_out();
select ok((select competition_id = :'fs' and stage_id is null from public.tbl_matches where id = :'lm2'),
	'taken off its fixture: still in its season, on no night');

select id as k3 from public.tbl_tournament_fixtures where tournament_id = :'ko' and round = 1 and position = 3 \gset
select tests.sign_in(:'dee');
select public.tdc_create_fixture_match(:'k3') as km2 \gset
select tests.sign_out();
select ok((select m.competition_id = :'ko' and m.stage_id = x.stage_id and m.side_size = 1 and m.play = 'singles'
		and m.home_entity_id = (select en.entity_id from public.tbl_entries en where en.id = x.home_entry_id)
		and m.away_entity_id = (select en.entity_id from public.tbl_entries en where en.id = x.away_entry_id)
		from public.tbl_matches m join public.tbl_fixtures x on x.match_id = m.id where m.id = :'km2'),
	'a tournament match: its entrants'' entities, its tournament and stage, the competition''s shape');

select tests.sign_in(:'ann');
select public.tdc_delete_match(:'sm');
select tests.sign_out();
select ok((select home_entity_id = tests.solo(:'ann') and away_entity_id = tests.solo(:'ben')
		from public.tbl_deleted_matches where match_id = :'sm'),
	'a match deleted: its record names each side''s entity');

select is((select s.side_size || ' ' || s.play from private.tdc_match_shape(:'lm2', tests.rules('{"team_size": 1}')) s),
	'1 singles', 'a league match''s shape follows its rules'' team size');
select is((select s.side_size || ' ' || s.play from private.tdc_match_shape(:'km2', tests.rules('{"team_size": 5}')) s),
	'1 singles', 'a tournament match''s does not');

-- ─── Tournament entrants ───

select is(tests.writers_of('tbl_tournament_entrants'), '', 'nothing writes the old tournament entrants (but the merge)');

create function tests.te_same(p_t uuid)
returns boolean
language sql
as $$
	select not exists (
		(select id, created_at, added_by, tournament_id, player_id, status, paid_at, seed
			from public.tbl_tournament_entrants where tournament_id = p_t
		 except select id, created_at, added_by, tournament_id, player_id, status, paid_at, seed
			from private.v_tournament_entrants where tournament_id = p_t)
		union all
		(select id, created_at, added_by, tournament_id, player_id, status, paid_at, seed
			from private.v_tournament_entrants where tournament_id = p_t
		 except select id, created_at, added_by, tournament_id, player_id, status, paid_at, seed
			from public.tbl_tournament_entrants where tournament_id = p_t));
$$;

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Wr Open', tests.rules(), p_entry_mode => 'self_confirm') as op \gset
select public.tdc_add_entrant(:'op', tests.player_of(:'ann'), 'confirmed') as op_ann \gset
select count(*) from public.tdc_add_walk_in_entrants(:'op', array['Wa', 'Wb']);
select tests.sign_in(:'ben');
select public.tdc_enter_tournament(:'op', 'confirmed') as op_ben \gset
select tests.sign_out();
select is((select count(*)::int from public.tbl_tournament_entrants where tournament_id = :'op'), 4,
	'added, two walk-ins and one entering himself: four in the old table');
select ok(tests.te_same(:'op'), 'old and new the same');
select is((select entity_id from public.tbl_entries where id = :'op_ann'), tests.solo(:'ann'), 'an entrant is the entry of the player''s own entity');

select tests.sign_in(:'dee');
select public.tdc_set_seeds(:'op', array[:'op_ben', :'op_ann']::uuid[]);
select public.tdc_set_entrant(:'op_ann', p_paid => true);
select throws_ok(format($$ select public.tdc_set_entrant(%L, p_notes => 'late') $$, :'op_ann'),
	'P0001', 'TDC (Error): an entrant''s notes are no longer kept.', 'an entrant''s notes are refused (not carried)');
select tests.sign_out();
select ok((select seed = 2 and paid_at is not null from public.tbl_tournament_entrants where id = :'op_ann') and tests.te_same(:'op'),
	'seeded and paid: copied back');

select tests.sign_in(:'ben');
select public.tdc_withdraw_from_tournament(:'op');
select tests.sign_in(:'dee');
select public.tdc_remove_entrant(:'op_ann');
select tests.sign_out();
select is((select status from public.tbl_tournament_entrants where id = :'op_ben'), 'withdrawn', 'withdrawn by himself: copied back');
select ok(not exists (select 1 from public.tbl_tournament_entrants where id = :'op_ann') and tests.te_same(:'op'),
	'removed (unplayed): gone from both');

-- ─── Teams and league entrants ───

select is(tests.writers_of('tbl_league_season_entrants') || '|' || tests.writers_of('tbl_teams'), '|',
	'nothing writes the old league entrants or teams (but the merge)');

select tests.create_user('Wr Eve') as eve \gset
select tests.sign_in(:'dee');
select public.tdc_create_league_season(:'league', 'Autumn') as aut \gset
select public.tdc_create_team(:'aut', 'Wr Comets') as comets \gset
select public.tdc_add_league_entrant(:'aut', tests.player_of(:'eve'), :'comets', true) as e_eve \gset
select public.tdc_add_league_entrant(:'aut', tests.player_of(:'ann')) as e_ann2 \gset
select tests.sign_out();
select ok((select e.kind = 'team' and e.name = 'Wr Comets' from public.tbl_entities e
		join public.tbl_entries en on en.id = e.id and en.entity_id = e.id where e.id = :'comets')
	and exists (select 1 from public.tbl_teams where id = :'comets' and name = 'Wr Comets'),
	'a team made: its entity and its entry, one id; the old row copied back');
select ok((select m.entity_id = :'comets' and m.is_captain and o.team_id = :'comets' and o.is_captain
		from public.tbl_members m join public.tbl_league_season_entrants o on o.id = m.id where m.id = :'e_eve'),
	'a captain added on it: a member, the entrant''s id, copied back');

select tests.sign_in(:'dee');
select public.tdc_team_claim_player(:'comets', tests.player_of(:'ann'));
select public.tdc_team_set_captain(:'comets', tests.player_of(:'ann'), true);
select public.tdc_team_set_captain(:'comets', tests.player_of(:'eve'), false);
select public.tdc_team_release_player(:'comets', tests.player_of(:'eve'));
select public.tdc_update_team(:'comets', 'Wr Meteors');
select tests.sign_out();
select is((select string_agg((o.team_id is not distinct from :'comets'::uuid)::text || ':' || o.is_captain::text, ', ' order by o.id = :'e_eve')
		from public.tbl_league_season_entrants o where o.league_season_id = :'aut'),
	'true:true, false:false', 'claimed and made captain; the other released: the old rows follow');
select is((select name from public.tbl_teams where id = :'comets'), 'Wr Meteors', 'renamed: copied back');

select tests.sign_in(:'dee');
select public.tdc_remove_league_entrant(:'e_eve');
select tests.sign_out();
select ok(not exists (select 1 from public.tbl_league_season_entrants where id = :'e_eve')
		and not exists (select 1 from public.tbl_members where id = :'e_eve'), 'removed from both');

-- A singles season.
select tests.sign_in(:'dee');
select public.tdc_create_league('Wr Singles', tests.rules('{"team_size": 1}')) as sl \gset
select public.tdc_create_league_season(:'sl', 'Summer') as ss \gset
select public.tdc_add_league_entrant(:'ss', tests.player_of(:'ben'), null, false, 'interested') as e_sben \gset
select tests.sign_out();
select ok((select en.id = :'e_sben' and en.status = 'interested' and en.entity_id = tests.solo(:'ben') from public.tbl_entries en
		where en.competition_id = :'ss') and (select team_id is null from public.tbl_league_season_entrants where id = :'e_sben'),
	'a singles player interested: an entry of their own entity, the entrant''s id, no team');
select tests.sign_in(:'dee');
select public.tdc_set_league_entrant(:'e_sben', p_status => 'active');
select tests.sign_out();
select ok((select o.team_id = :'e_sben' and o.is_captain and o.status = 'active' and t.name = 'Wr Ben'
		from public.tbl_league_season_entrants o join public.tbl_teams t on t.id = o.team_id where o.id = :'e_sben')
	and (select status from public.tbl_entries where id = :'e_sben') = 'confirmed',
	'playing: a team of one with the entry''s id, named for the player, its captain');
select tests.sign_in(:'dee');
select throws_ok(format($$ select public.tdc_set_league_entrant(%L, p_status => 'inactive') $$, :'e_sben'),
	'P0001', 'TDC (Error): a singles league''s player cannot be inactive: an entry is interested, in or withdrawn.',
	'a singles player cannot be inactive');
select throws_ok(format($$ select public.tdc_update_team(%L, 'Ben''s') $$, :'e_sben'),
	'P0001', 'In a singles league a player''s team is the player: it has no name of its own.',
	'a team of one has no name of its own to change');
select public.tdc_set_league_entrant(:'e_sben', p_status => 'withdrawn');
select tests.sign_out();
select ok((select o.status = 'withdrawn' and not o.is_captain and o.team_id = :'e_sben'
		from public.tbl_league_season_entrants o where o.id = :'e_sben'),
	'withdrawn: the old row keeps its team of one, captain no more');

-- ─── Creating and settings ───

select is(tests.writers_of('tbl_tournaments') || '|' || tests.writers_of('tbl_league_seasons') || '|'
		|| tests.writers_of('tbl_seasons') || '|' || tests.writers_of('tbl_leagues') || '|'
		|| tests.writers_of('tbl_league_season_venues') || '|' || tests.writers_of('tbl_tournament_venues'),
	'|||||', 'nothing writes the old tournaments, seasons, leagues or venue lists');

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Wr Gala', tests.rules('{"win_condition_target": 4}')) as gala \gset
select public.tdc_add_competition_role(:'gala', tests.player_of(:'ann'), 'referee');
select tests.sign_out();
select is((select competition_id from public.tbl_competition_roles where tournament_id = :'gala' and role = 'referee'), :'gala'::uuid,
	'an official added names their competition');
select ok((select o.short_code = c.short_code and o.short_code is not null
		from public.tbl_tournaments o join public.tbl_competitions c on c.id = o.id where o.id = :'gala')
	and exists (select 1 from public.tbl_posters where competition_id = :'gala')
	and exists (select 1 from public.tbl_standing_columns where competition_id = :'gala'),
	'a tournament made: its competition and old row, with its code, poster row and standings columns');
select is((select rules->>'win_condition_target' from public.tbl_tournaments where id = :'gala'), '4',
	'the old row''s rules rebuilt from the new');

select tests.sign_in(:'dee');
select public.tdc_update_tournament(:'gala', p_name => 'Wr Grand Gala', p_rules => tests.rules('{"win_condition_target": 6}'));
select public.tdc_set_tournament_recurring(:'gala', true);
select tests.sign_out();
select is((select name || ' ' || (rules->>'win_condition_target') || ' ' || is_recurring::text from public.tbl_tournaments where id = :'gala'),
	'Wr Grand Gala 6 true', 'renamed, new rules, recurring: copied back');
select ok((select recurring from public.tbl_series where id = :'gala'), 'recurring is its series''');
select tests.sign_in(:'dee');
select public.tdc_set_tournament_recurring(:'gala', false);
select tests.sign_out();
select ok((select not is_recurring and series_id = id from public.tbl_tournaments where id = :'gala'),
	'turned off: the series'' too, the old row keeping its series id');

select private.tdc_notify(tests.player_of(:'ann'), 'league', 'league_entry_added', 'You are in', null,
	'/leagues/season/?s=' || :'season', null, null, null) as note \gset
select is((select competition_id from public.tbl_notifications where id = :'note'), :'season'::uuid,
	'a league notification names its season from its link');

-- A league with a venue and a team size, kept on its series.
insert into public.tbl_venues (name, slug) values ('Wr Lounge', 'wr-lounge') returning id as v4 \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'v4', :'dee', 'owner');
select tests.sign_in(:'dee');
select public.tdc_create_league('Wr Pairs League', tests.rules('{"team_size": 2}'), :'v4') as pl \gset
select public.tdc_create_league_season(:'pl', 'Pairs 2027', p_starts_on => '2027-01-10') as ps \gset
select tests.sign_out();
select ok((select s.venue_id = :'v4' and s.side_size = 2 and l.venue_id = :'v4' and (l.rules->>'team_size')::int = 2
		from public.tbl_series s join public.tbl_leagues l on l.id = s.id where s.id = :'pl'),
	'a league made: its venue and team size on its series, and the old row');
select ok((select c.venue_id = :'v4' and c.side_size = 2 and c.starts_on = '2027-01-10' and o.name = 'Pairs 2027' and p.starts_on = '2027-01-10'
		from public.tbl_competitions c join public.tbl_league_seasons o on o.id = c.id join public.tbl_seasons p on p.id = o.season_id
		where c.id = :'ps'),
	'a season opened: its competition takes them, its old row and period made');

select tests.sign_in(:'dee');
select public.tdc_create_team(:'ps', 'Wr Duo') as duo \gset
select public.tdc_add_league_entrant(:'ps', tests.player_of(:'cyd'), :'duo', true);
select public.tdc_update_league(:'pl', p_rules => tests.rules('{"team_size": 1}'));
select tests.sign_out();
select ok((select c.side_size = 1 and c.play = 'singles' from public.tbl_competitions c where c.id = :'ps')
	and (select (rules->>'team_size')::int from public.tbl_leagues where id = :'pl') = 1,
	'the league turned singles: its season with it, the old league''s rules copied back');
select ok(exists (select 1 from public.tbl_entries en where en.competition_id = :'ps' and en.entity_id = tests.solo(:'cyd'))
		and not exists (select 1 from public.tbl_members where competition_id = :'ps'),
	'its player an entry of their own now, as the season turned');

-- Where a tournament is played, and a league's match numbered from its series.
select tests.sign_in(:'dee');
select public.tdc_set_tournament_venues(:'gala', array[:'v4']::uuid[]);
select tests.sign_out();
select ok(exists (select 1 from public.tbl_tournament_venues where tournament_id = :'gala' and venue_id = :'v4'),
	'where a tournament is played: copied back');
select next_match_number as before from public.tbl_series where id = :'league' \gset
select id as af from public.tbl_league_fixtures where league_season_id = :'fs' and away_team_id is not null and match_id is null and match_number is null
	order by round, position limit 1 \gset
select tests.sign_in(:'dee');
select public.tdc_create_league_match(:'af');
select tests.sign_out();
select ok((select f.match_number = :'before'::int from public.tbl_league_fixtures f where f.id = :'af')
		and (select next_match_number from public.tbl_series where id = :'league') = :'before'::int + 1
		and (select next_match_number from public.tbl_leagues where id = :'league') = :'before'::int + 1,
	'a league''s match numbered from its series, the old league''s counter with it');

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Wr Gone', tests.rules()) as gone \gset
select tests.sign_out();
-- The site owner: an owner of The Dive Club.
insert into public.tbl_venue_staff (venue_id, user_id, role)
select v.id, :'dee', 'owner' from public.tbl_venues v where v.slug = 'the-dive-club';
select tests.sign_in(:'dee');
select public.tdc_delete_tournament(:'gone');
-- No tournament yet (the tournament page's blank one): refused in words, though
-- the site owner's rank is 100 even then (UV, 6 Dec)
select throws_ok(format($$ select public.tdc_add_competition_role(null, %L, 'referee') $$, tests.player_of(:'ann')),
	'P0001', 'Save the tournament before adding its officials.', 'an official for a tournament not saved yet: refused, even for the site owner');
select tests.sign_out();
select ok(not exists (select 1 from public.tbl_tournaments where id = :'gone')
		and not exists (select 1 from public.tbl_series where id = :'gone'),
	'a tournament deleted: gone from both, its one-off series with it');

-- ─── Short codes ───
-- The maker looks for a clash where the codes and their unique indexes are:
-- a tournament's competition, a league's series.
select ok(pg_get_functiondef('private.tdc_new_short_code(text)'::regprocedure) !~ '\m(tbl_tournaments|tbl_leagues)\M',
	'the short-code maker reads no old table');
select ok(to_regprocedure('private.tdc_short_code_on_create()') is null,
	'the old tables'' short-code trigger function is gone');

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Wr Code', tests.rules()) as coded \gset
select tests.sign_out();
select ok((select c.short_code ~ '^[BCDFGHJKMNPQRSTVWXYZ2-9]{5}$' and t.short_code = c.short_code
		from public.tbl_competitions c join public.tbl_tournaments t on t.id = c.id where c.id = :'coded'),
	'a new tournament has a code of the maker''s shape on its competition, and its old row the same');
select ok(not exists (select 1 from public.tbl_series where short_code = private.tdc_new_short_code('league')),
	'a league code from the maker is none a series holds');

select * from finish();
rollback;
