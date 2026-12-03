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
begin;
\ir _helpers.psql
select plan(35);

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
			where o.rules is distinct from r.rules || '{"team_size": 0, "version": 3}'::jsonb
				or o.created_by is distinct from r.created_by);
$$;

select is(tests.rr(:'ko'), '2:7 3:9', 'round rules set: the old table has them');
select ok(tests.rr_same(:'ko'), 'and holds each whole: the new rules with team size 0 and version 3');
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

select * from finish();
rollback;
