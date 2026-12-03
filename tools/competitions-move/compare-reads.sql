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
