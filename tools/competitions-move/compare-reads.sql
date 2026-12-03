-- Step 4 stage 2's proof on a copy of production (docs/design/competitions-functions.md):
-- every function whose reads move, called as every account (and signed out)
-- for every row it can be asked about, before the migration that moves it
-- and after. The two must give the same answers. Each area adds its
-- functions here as it moves.
--
-- Local only: it writes a scratch schema, cmp, that `npx supabase db reset`
-- removes. Load a backup first (tools/competitions-move/load-backup.py says
-- how; then run the move, 20261203090621, with psql -1), then:
--
--   docker exec -i supabase_db_theDiveClub psql -U postgres -d postgres -v label=before -q < tools/competitions-move/compare-reads.sql
--   (apply the area's migration with psql -1)
--   docker exec -i supabase_db_theDiveClub psql -U postgres -d postgres -v label=after -q < tools/competitions-move/compare-reads.sql
--
-- The second run lists every answer that changed, then a count of answers
-- per function; "0 differences" is the pass.

create schema if not exists cmp;
create table if not exists cmp.reads (
	label  text not null,
	fn     text not null,
	uid    uuid,
	args   text not null,
	result text
);
delete from cmp.reads where label = :'label';
-- An answer, or the refusal it raises: a refusal is an answer too.
create or replace function cmp.try(p_sql text)
returns text
language plpgsql
as $$
declare
	v text;
begin
	execute p_sql into v;
	return v;
exception when others then
	return 'refused: ' || sqlerrm;
end;
$$;
select set_config('cmp.label', :'label', false) \g /dev/null

do $cmp$
declare
	v_label text := current_setting('cmp.label');
	v_uid   uuid;
begin
	-- ─── Asked as someone: signed out, then every account ───
	for v_uid in select null::uuid union all select id from auth.users loop
		perform set_config('request.jwt.claims',
			coalesce(json_build_object('sub', v_uid, 'role', 'authenticated')::text, ''), true);

		-- Area 1: the permissions.
		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, f.fn, v_uid, m.id::text, f.result
		from public.tbl_matches m
		cross join lateral (values
			('can_edit_match', private.tdc_can_edit_match(m.id)::text),
			('can_delete_match', private.tdc_can_delete_match(m.id)::text),
			('can_override_match', private.tdc_can_override_match(m.id)::text),
			('score_rank', private.tdc_score_rank(m.id)::text),
			('meets_score_entry_mode', private.tdc_meets_score_entry_mode(m.id)::text)
		) f(fn, result);

		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, 'can_control_team', v_uid, t.id::text, private.tdc_can_control_team(t.id)::text
		from public.tbl_teams t;

		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, 'can_manage_league', v_uid, l.id::text, private.tdc_can_manage_league(l.id)::text
		from public.tbl_leagues l;

		-- Every competition, of both kinds, to each kind's function.
		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, f.fn, v_uid, c.id::text, f.result
		from (select id from public.tbl_league_seasons union all select id from public.tbl_tournaments) c
		cross join lateral (values
			('can_run_league', private.tdc_can_run_league(c.id)::text),
			('league_season_rank', private.tdc_league_season_rank(c.id)::text),
			('is_league_captain', private.tdc_is_league_captain(c.id)::text),
			('can_run_tournament', private.tdc_can_run_tournament(c.id)::text),
			('competition_rank', private.tdc_competition_rank(c.id)::text),
			('may_run_tournament', public.tdc_may_run_tournament(c.id)::text),
			('may_delete_tournament', public.tdc_may_delete_tournament(c.id)::text)
		) f(fn, result);

		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, 'can_edit_standings', v_uid, ls.id || ',', private.tdc_can_edit_standings(ls.id, null)::text
		from public.tbl_league_seasons ls
		union all
		select v_label, 'can_edit_standings', v_uid, ',' || t.id, private.tdc_can_edit_standings(null, t.id)::text
		from public.tbl_tournaments t;

		-- Area 2: the match core.
		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, f.fn, v_uid, m.id::text, f.result
		from public.tbl_matches m
		cross join lateral (values
			('my_player_on_match', private.tdc_my_player_on_match(m.id)::text),
			('league_match_side', private.tdc_league_match_side(m.id)),
			('card_state', cmp.try(format('select public.tdc_card_state(%L)::text', m.id))),
			('lineup_state', cmp.try(format('select public.tdc_lineup_state(%L)::text', m.id))),
			('match_lineup', cmp.try(format('select public.tdc_match_lineup(%L)::text', m.id))),
			('match_venue_list', cmp.try(format('select public.tdc_match_venue_list(%L)::text', m.id)))
		) f(fn, result);

		-- Area 3: entities and entries (a list's rows in its own order).
		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, f.fn, v_uid, ls.id::text, f.result
		from public.tbl_league_seasons ls
		cross join lateral (values
			('league_join_info', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_league_join_info(%L) x', ls.id))),
			('league_unplaced', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_league_unplaced(%L) x', ls.id))),
			('team_join_requests', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_team_join_requests(%L) x', ls.id))),
			('league_season_entrants', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_league_season_entrants(%L) x', ls.id))),
			('league_season_rosters', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_league_season_rosters(%L) x', ls.id))),
			('league_season_teams', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_league_season_teams(%L) x', ls.id))),
			('search_league_players', cmp.try(format('select string_agg(x::text, ''|'') from (select * from public.tdc_search_league_players(%L, ''an'') union all select * from public.tdc_search_league_players(%L, ''th'')) x', ls.id, ls.id)))
		) f(fn, result);

		insert into cmp.reads (label, fn, uid, args, result)
		select v_label, f.fn, v_uid, t.id::text, f.result
		from (select id from public.tbl_tournaments union all select id from public.tbl_league_seasons) t
		cross join lateral (values
			('tournament_entrants', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_tournament_entrants(%L) x', t.id))),
			('search_entrants', cmp.try(format('select string_agg(x::text, ''|'') from (select * from public.tdc_search_entrants(%L, ''an'') union all select * from public.tdc_search_entrants(%L, ''th'')) x', t.id, t.id))),
			('my_entry', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_my_entry(%L) x', t.id))),
			('my_tournament_players', cmp.try(format('select string_agg(x::text, ''|'' order by x::text) from public.tdc_my_tournament_players(%L) x', t.id))),
			('tournament_buy_ins', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_tournament_buy_ins(%L) x', t.id))),
			('tournament_connect_requests', cmp.try(format('select string_agg(x::text, ''|'') from public.tdc_tournament_connect_requests(%L) x', t.id)))
		) f(fn, result);

		insert into cmp.reads (label, fn, uid, args, result)
		values (v_label, 'my_connect_requests', v_uid, '-',
			cmp.try('select string_agg(x::text, ''|'') from public.tdc_my_connect_requests() x'));
	end loop;

	perform set_config('request.jwt.claims', '', true);

	-- ─── Asked of a row, by nobody in particular ───

	-- Area 1: a match's competition, and the rules cascade.
	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, f.fn, null, m.id::text, f.result
	from public.tbl_matches m
	cross join lateral (values
		('match_competition', private.tdc_match_competition(m.id)::text),
		('league_season_of_match', private.tdc_league_season_of_match(m.id)::text)
	) f(fn, result);

	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, 'rules_for_league_season', null, ls.id::text, private.tdc_rules_for_league_season(ls.id)::text
	from public.tbl_league_seasons ls;

	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, 'rules_for_round', null, concat_ws(',', r.tournament_id, r.bracket, r.round),
		private.tdc_rules_for_round(r.tournament_id, r.bracket, r.round)::text
	from (
		select tournament_id, bracket, round from public.tbl_tournament_fixtures
		union select tournament_id, bracket, round from public.tbl_tournament_round_rules
		union select id, '-', -1 from public.tbl_tournaments
	) r;

	-- Area 2: a match's sides, and which side each of its players is on
	-- (its sides' players, its teams' players, its seats, its frames').
	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, f.fn, null, m.id || ',' || s.side, f.result
	from public.tbl_matches m
	cross join (values ('home'), ('away')) s(side)
	cross join lateral (values
		('match_side_players', private.tdc_match_side_players(m.id, s.side)::text),
		('doubles_side_name', private.tdc_doubles_side_name(m.id, s.side))
	) f(fn, result);

	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, f.fn, null, mp.match_id || ',' || mp.player_id, f.result
	from (
		select m.id as match_id, x.player_id
		from public.tbl_matches m
		cross join lateral (
			select m.home_player_id union select m.away_player_id
			union select e.player_id from public.tbl_league_season_entrants e where e.team_id in (m.home_team_id, m.away_team_id)
			union select s.player_id from public.tbl_match_side_players s where s.match_id = m.id
			union select fp.player_id from public.tbl_frames fr
				join public.tbl_frame_participants fp on fp.frame_id = fr.id where fr.match_id = m.id
		) x(player_id)
		where x.player_id is not null
	) mp
	cross join lateral (values
		('side_of_player', private.tdc_side_of_player(mp.match_id, mp.player_id)),
		('side_in_match', private.tdc_side_in_match(mp.match_id, mp.player_id))
	) f(fn, result);

	-- Area 3: a team's players and limit.
	insert into cmp.reads (label, fn, uid, args, result)
	select v_label, f.fn, null, tm.id::text, f.result
	from public.tbl_teams tm
	cross join lateral (values
		('team_active_players', private.tdc_team_active_players(tm.id)::text),
		('team_limit', private.tdc_team_limit(tm.id)::text),
		('team_roster', (select string_agg(x::text, '|') from public.tdc_team_roster(tm.id) x))
	) f(fn, result);
end;
$cmp$;

-- ─── The differences (once both runs are in) ───
with b as (select * from cmp.reads where label = 'before'),
a as (select * from cmp.reads where label = 'after')
select coalesce(b.fn, a.fn) as fn, coalesce(b.uid, a.uid) as uid, coalesce(b.args, a.args) as args,
	b.result as before, a.result as after
from b
full join a on a.fn = b.fn and a.uid is not distinct from b.uid and a.args = b.args
where :'label' = 'after'
	and (a.fn is null or b.fn is null or a.result is distinct from b.result)
order by 1, 3, 2
limit 50;

select count(*) || ' differences' as result
from (
	(select fn, uid, args, result from cmp.reads where label = 'before'
		except select fn, uid, args, result from cmp.reads where label = 'after')
	union all
	(select fn, uid, args, result from cmp.reads where label = 'after'
		except select fn, uid, args, result from cmp.reads where label = 'before')
) d
having :'label' = 'after';

select fn, count(*) as answers, count(distinct uid) as accounts
from cmp.reads where label = :'label'
group by fn order by fn;
