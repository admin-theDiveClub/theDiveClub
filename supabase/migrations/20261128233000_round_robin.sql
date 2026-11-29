-- ─────────────────────────────────────────────────────────────────
-- Round robin (UV, 28 Nov; docs/design/tournament-formats.md §4;
-- docs/systems/tournaments.md, "Round robin")
--
-- UV's answers: the director chooses how many times each pair meets; 3/1/0,
-- a draw only where the match rules allow draws; tie-breaks are a feature
-- for the director. Claude's defaults, accepted by UV: the league's
-- standings builder ranks the table; rounds by the circle method, any match
-- started in any order; the top N may go on to a knockout (built with
-- groups, step 4: it is groups then knockout with one group).
--
-- 1. Group fixtures: bracket 'group' with a pool (1 for a round robin; one
--    per group later). Positions run on across the pools of a round, so the
--    one-per-slot rule holds as it is.
-- 2. private.tdc_round_robin_fixtures: the circle method, one player held
--    still and the rest turning round them; an odd field rests one player a
--    round; each further meeting swaps home and away.
-- 3. tdc_generate_draw (patched) makes a round robin; private.
--    tdc_follow_entrants (patched) makes it again as players are confirmed,
--    until play starts, and takes it away below two.
-- 4. public.tdc_tournament_table: every player's counts in their pool,
--    counted from settled matches (awarded, or published), never stored.
-- 5. private.tdc_derived_tournament_status (patched): a table format is
--    complete once every group match is settled and no knockout is to come.
-- 6. The standings builder (tbl_league_standing_columns) serves a
--    tournament too: scope 'entrant', tournament_id instead of
--    league_season_id. Its functions find a column's neighbours by both
--    owners; adding and resetting take the tournament's id for 'entrant'.
--    Every tournament has the defaults (a trigger, and those that exist).
-- 7. tdc_tournament_draw and tdc_public_draw return the pool (dropped and
--    made again: the return type changes; bodies copied, one column added).
-- 8. tdc_set_format_options (patched): a round robin not yet started is
--    made again when its meetings change.
-- ─────────────────────────────────────────────────────────────────


-- 1. Group fixtures.
alter table public.tbl_tournament_fixtures drop constraint tbl_tournament_fixtures_bracket_check;
alter table public.tbl_tournament_fixtures add constraint tbl_tournament_fixtures_bracket_check
	check (bracket = any (array['main', 'losers', 'third_place', 'group']));
alter table public.tbl_tournament_fixtures add column pool smallint check (pool between 1 and 32);
alter table public.tbl_tournament_fixtures add constraint tbl_tournament_fixtures_group_has_a_pool
	check ((bracket = 'group') = (pool is not null));
grant select (pool) on public.tbl_tournament_fixtures to authenticated;
comment on column public.tbl_tournament_fixtures.pool is
	'Which group a group fixture is in (bracket ''group''; 1 for a round robin). Null outside the groups.';


-- 2. The circle method.
create function private.tdc_round_robin_fixtures(p_tournament_id uuid, p_ids uuid[], p_pool integer, p_meetings integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_list  uuid[] := p_ids;
	v_n     integer;
	v_round integer;
	v_i     integer;
	v_c     integer;
	v_a     uuid;
	v_b     uuid;
	v_made  integer := 0;
	v_last  uuid;
begin
	-- An odd field gets a rest (nobody) to play, so one player sits out each round.
	if coalesce(array_length(v_list, 1), 0) % 2 = 1 then
		v_list := v_list || null::uuid;
	end if;
	v_n := coalesce(array_length(v_list, 1), 0);
	if v_n < 2 then
		return 0;
	end if;

	for v_round in 0 .. v_n - 2 loop
		for v_i in 1 .. v_n / 2 loop
			v_a := v_list[v_i];
			v_b := v_list[v_n + 1 - v_i];
			-- The player held still alternates home and away, as the others do
			-- by moving round.
			if v_i = 1 and v_round % 2 = 1 then
				v_last := v_a; v_a := v_b; v_b := v_last;
			end if;
			if v_a is null or v_b is null then
				continue;
			end if;
			for v_c in 0 .. greatest(coalesce(p_meetings, 1), 1) - 1 loop
				insert into public.tbl_tournament_fixtures (
					tournament_id, bracket, pool, round, position,
					home_source_type, home_source_ref, home_entrant_id,
					away_source_type, away_source_ref, away_entrant_id)
				select p_tournament_id, 'group', p_pool,
					v_c * (v_n - 1) + v_round + 1,
					coalesce((select max(position) from public.tbl_tournament_fixtures
						where tournament_id = p_tournament_id and bracket = 'group'
							and round = v_c * (v_n - 1) + v_round + 1), 0) + 1,
					-- Each further meeting swaps home and away.
					'entrant', case when v_c % 2 = 0 then v_a else v_b end, case when v_c % 2 = 0 then v_a else v_b end,
					'entrant', case when v_c % 2 = 0 then v_b else v_a end, case when v_c % 2 = 0 then v_b else v_a end;
				v_made := v_made + 1;
			end loop;
		end loop;
		-- Turn: the first stays, the last moves to second.
		v_list := array[v_list[1], v_list[v_n]] || v_list[2 : v_n - 1];
	end loop;
	return v_made;
end;
$$;
revoke execute on function private.tdc_round_robin_fixtures(uuid, uuid[], integer, integer) from public, anon, authenticated;


-- 4. The table.
create function public.tdc_tournament_table(p_tournament_id uuid)
returns table (pool smallint, entrant_id uuid, player_id uuid, display_name text, avatar_path text, vars jsonb)
language sql
stable
security definer
set search_path = ''
as $$
	with fx as (
		select f.pool, f.home_entrant_id, f.away_entrant_id, f.advanced_entrant_id, f.advance_reason,
			f.match_id is not null and private.tdc_is_published(f.match_id) as published,
			s.home_score, s.away_score
		from public.tbl_tournament_fixtures f
		left join lateral private.tdc_match_score(f.match_id) s on f.match_id is not null
		where f.tournament_id = p_tournament_id and f.bracket = 'group'
			and f.home_entrant_id is not null and f.away_entrant_id is not null
	),
	sides as (
		select pool, home_entrant_id as me, advanced_entrant_id as won_by, advance_reason as why,
			published, home_score as mine, away_score as theirs from fx
		union all
		select pool, away_entrant_id, advanced_entrant_id, advance_reason,
			published, away_score, home_score from fx
	),
	results as (
		select pool, me,
			case
				when won_by is not null and why in ('walkover', 'withdrawal', 'decision')
					then case when won_by = me then 'W' else 'L' end
				when won_by is null and published
					then case when mine > theirs then 'W' when mine < theirs then 'L' else 'D' end
			end as res,
			case when won_by is null and published then mine end as fw,
			case when won_by is null and published then theirs end as fl,
			(won_by = me and why = 'walkover') as wo
		from sides
	),
	counts as (
		select pool, me,
			count(res)::integer as played,
			count(*) filter (where res = 'W')::integer as won,
			count(*) filter (where res = 'D')::integer as drawn,
			count(*) filter (where res = 'L')::integer as lost,
			coalesce(sum(fw), 0)::integer as frames_won,
			coalesce(sum(fl), 0)::integer as frames_lost,
			count(*) filter (where wo)::integer as walkovers
		from results
		group by pool, me
	)
	select c.pool, c.me, p.id, p.display_name, p.avatar_path,
		jsonb_build_object(
			'points', 3 * c.won + c.drawn,
			'matches_played', c.played,
			'matches_won', c.won,
			'matches_drawn', c.drawn,
			'matches_lost', c.lost,
			'frames_played', c.frames_won + c.frames_lost,
			'frames_won', c.frames_won,
			'frames_lost', c.frames_lost,
			'walkovers_won', c.walkovers)
	from counts c
	join public.tbl_tournament_entrants e on e.id = c.me
	join public.tbl_players p on p.id = e.player_id
	where (select auth.uid()) is not null
		or exists (select 1 from public.tbl_tournaments t where t.id = p_tournament_id and t.is_listed)
	order by c.pool, p.display_name;
$$;
revoke execute on function public.tdc_tournament_table(uuid) from public;
grant execute on function public.tdc_tournament_table(uuid) to anon, authenticated;
comment on function public.tdc_tournament_table(uuid) is
	'Every player''s counts in their group (round robin, groups, Swiss; 28 Nov), counted from settled matches: an award, or a published match (equal is a draw). Points are 3 a win, 1 a draw. Anyone signed in; a stranger only while the tournament is visible to the public, as tdc_public_draw.';


-- 6. The standings builder serves a tournament.
alter table public.tbl_league_standing_columns alter column league_season_id drop not null;
alter table public.tbl_league_standing_columns
	add column tournament_id uuid references public.tbl_tournaments (id) on delete cascade;
alter table public.tbl_league_standing_columns drop constraint tbl_league_standing_columns_scope_check;
alter table public.tbl_league_standing_columns add constraint tbl_league_standing_columns_scope_check
	check (scope = any (array['player', 'team', 'entrant']));
alter table public.tbl_league_standing_columns add constraint tbl_league_standing_columns_one_owner
	check (case when scope = 'entrant'
		then tournament_id is not null and league_season_id is null
		else league_season_id is not null and tournament_id is null end);
alter table public.tbl_league_standing_columns add constraint tbl_league_standing_columns_t_position_once
	unique (tournament_id, scope, position) deferrable initially deferred;
alter table public.tbl_league_standing_columns add constraint tbl_league_standing_columns_t_priority_once
	unique (tournament_id, scope, rank_priority) deferrable initially deferred;
alter table public.tbl_league_standing_columns add constraint tbl_league_standing_columns_t_equation_once
	unique (tournament_id, scope, equation);
create unique index tbl_league_standing_columns_t_name_once
	on public.tbl_league_standing_columns (tournament_id, scope, lower(name));
create index tbl_league_standing_columns_tournament on public.tbl_league_standing_columns (tournament_id);
grant select (tournament_id) on public.tbl_league_standing_columns to authenticated;
comment on column public.tbl_league_standing_columns.tournament_id is
	'A tournament''s table (scope ''entrant'', 28 Nov), instead of a league season''s.';

-- Whoever may change a table's columns: the league's or the tournament's.
create function private.tdc_can_edit_standings(p_league_season_id uuid, p_tournament_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce(case
		when p_tournament_id is not null then private.tdc_can_run_tournament(p_tournament_id)
		else private.tdc_can_run_league(p_league_season_id)
	end, false);
$$;
revoke execute on function private.tdc_can_edit_standings(uuid, uuid) from public, anon, authenticated;

-- A tournament's defaults (Claude's, accepted by UV as the league's
-- defaults reused): Played | Won | Drawn | Lost | Frames won | Frames lost |
-- +/- | Points, ranked by Points, then +/-, then Frames won.
create function private.tdc_seed_tournament_standing_columns(p_tournament_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
	insert into public.tbl_league_standing_columns
		(tournament_id, scope, position, name, equation, decimals, rank_priority)
	select p_tournament_id, 'entrant', d.position, d.name, d.equation, 0, d.rank_priority
	from (values
		(1, 'Played', '[{"t":"var","v":"matches_played"}]'::jsonb, null::integer),
		(2, 'Won',    '[{"t":"var","v":"matches_won"}]', null),
		(3, 'Drawn',  '[{"t":"var","v":"matches_drawn"}]', null),
		(4, 'Lost',   '[{"t":"var","v":"matches_lost"}]', null),
		(5, 'FW',     '[{"t":"var","v":"frames_won"}]', 3),
		(6, 'FL',     '[{"t":"var","v":"frames_lost"}]', null),
		(7, '+/-',    '[{"t":"var","v":"frames_won"},{"t":"op","v":"-"},{"t":"var","v":"frames_lost"}]', 2),
		(8, 'Points', '[{"t":"var","v":"points"}]', 1)
	) d (position, name, equation, rank_priority);
$$;
revoke execute on function private.tdc_seed_tournament_standing_columns(uuid) from public, anon, authenticated;

create function private.tdc_tournament_seed_standings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	perform private.tdc_seed_tournament_standing_columns(new.id);
	return new;
end;
$$;
revoke execute on function private.tdc_tournament_seed_standings() from public, anon, authenticated;
create trigger tbl_tournaments_seed_standings
	after insert on public.tbl_tournaments
	for each row execute function private.tdc_tournament_seed_standings();



-- 7. The draw reads carry the pool.
drop function public.tdc_public_draw(uuid);
drop function public.tdc_tournament_draw(uuid);

CREATE FUNCTION public.tdc_tournament_draw(p_tournament_id uuid)
 RETURNS TABLE(fixture_id uuid, bracket text, round integer, "position" integer, home_entrant_id uuid, home_name text, home_seed integer, home_source text, away_entrant_id uuid, away_name text, away_seed integer, away_source text, match_id uuid, match_status text, home_frames integer, away_frames integer, overridden boolean, override_stale boolean, override_reason text, card_state text, published boolean, needs_approval boolean, objection boolean, winner_entrant_id uuid, advanced_entrant_id uuid, advance_reason text, home_feeder_id uuid, home_feeder_bracket text, home_feeder_round integer, home_feeder_position integer, away_feeder_id uuid, away_feeder_bracket text, away_feeder_round integer, away_feeder_position integer, home_avatar text, home_full_name text, away_avatar text, away_full_name text, home_player_id uuid, away_player_id uuid, home_surname text, away_surname text, track_breaks boolean, first_break_side text, pool smallint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select f.id, f.bracket, f.round, f.position,
		f.home_entrant_id, hp.display_name, he.seed, f.home_source_type,
		f.away_entrant_id, ap.display_name, ae.seed, f.away_source_type,
		f.match_id, m.status,
		s.home_score, s.away_score,
		coalesce(s.overridden, false), coalesce(s.stale, false), o.reason,
		cs->>'state',
		coalesce((cs->>'published')::boolean, false),
		coalesce(m.rules->>'approval_mode', 'none') in ('coordinator_approval', 'both'),
		cs ? 'objection',
		(select x.winner_entrant_id from private.tdc_fixture_outcome(f.id) x),
		f.advanced_entrant_id, f.advance_reason,
		hf.id, hf.bracket, hf.round, hf.position,
		af.id, af.bracket, af.round, af.position,
		hp.avatar_path, nullif(trim(concat_ws(' ', hp.first_name, hp.last_name)), ''),
		ap.avatar_path, nullif(trim(concat_ws(' ', ap.first_name, ap.last_name)), ''),
		he.player_id, ae.player_id,
		nullif(trim(hp.last_name), ''), nullif(trim(ap.last_name), ''),
		case when m.id is not null then coalesce((m.rules->>'track_breaks')::boolean, false) end,
		m.first_break_side,
		f.pool
	from public.tbl_tournament_fixtures f
	left join public.tbl_matches m              on m.id = f.match_id
	left join lateral private.tdc_match_score(f.match_id) s on f.match_id is not null
	left join lateral (select private.tdc_card_state(f.match_id) as cs) c on f.match_id is not null
	left join public.tbl_match_result_override o on o.match_id = f.match_id
	left join public.tbl_tournament_entrants he on he.id = f.home_entrant_id
	left join public.tbl_players hp             on hp.id = he.player_id
	left join public.tbl_tournament_entrants ae on ae.id = f.away_entrant_id
	left join public.tbl_players ap             on ap.id = ae.player_id
	left join public.tbl_tournament_fixtures hf on hf.id = f.home_source_ref
		and f.home_source_type in ('winner_of', 'loser_of')
	left join public.tbl_tournament_fixtures af on af.id = f.away_source_ref
		and f.away_source_type in ('winner_of', 'loser_of')
	where f.tournament_id = p_tournament_id
	order by f.bracket, f.round, f.position;
$function$;
revoke execute on function public.tdc_tournament_draw(uuid) from public, anon;
grant execute on function public.tdc_tournament_draw(uuid) to authenticated;

CREATE FUNCTION public.tdc_public_draw(p_tournament_id uuid)
 RETURNS TABLE(fixture_id uuid, bracket text, round integer, "position" integer, home_entrant_id uuid, home_name text, home_seed integer, home_source text, away_entrant_id uuid, away_name text, away_seed integer, away_source text, match_id uuid, match_status text, home_frames integer, away_frames integer, overridden boolean, override_stale boolean, override_reason text, card_state text, published boolean, needs_approval boolean, objection boolean, winner_entrant_id uuid, advanced_entrant_id uuid, advance_reason text, home_feeder_id uuid, home_feeder_bracket text, home_feeder_round integer, home_feeder_position integer, away_feeder_id uuid, away_feeder_bracket text, away_feeder_round integer, away_feeder_position integer, home_avatar text, home_full_name text, away_avatar text, away_full_name text, home_player_id uuid, away_player_id uuid, home_surname text, away_surname text, track_breaks boolean, first_break_side text, pool smallint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select d.fixture_id,
		d.bracket,
		d.round,
		d."position",
		d.home_entrant_id,
		d.home_name,
		d.home_seed,
		d.home_source,
		d.away_entrant_id,
		d.away_name,
		d.away_seed,
		d.away_source,
		d.match_id,
		d.match_status,
		d.home_frames,
		d.away_frames,
		d.overridden,
		d.override_stale,
		null::text as override_reason,
		d.card_state,
		d.published,
		d.needs_approval,
		d.objection,
		d.winner_entrant_id,
		d.advanced_entrant_id,
		d.advance_reason,
		d.home_feeder_id,
		d.home_feeder_bracket,
		d.home_feeder_round,
		d.home_feeder_position,
		d.away_feeder_id,
		d.away_feeder_bracket,
		d.away_feeder_round,
		d.away_feeder_position,
		d.home_avatar,
		null::text as home_full_name,
		d.away_avatar,
		null::text as away_full_name,
		d.home_player_id,
		d.away_player_id,
		null::text as home_surname,
		null::text as away_surname,
		d.track_breaks,
		d.first_break_side,
		d.pool
	from public.tdc_tournament_draw(p_tournament_id) d
	where exists (select 1 from public.tbl_tournaments t where t.id = p_tournament_id and t.is_listed);
$function$;
revoke execute on function public.tdc_public_draw(uuid) from public;
grant execute on function public.tdc_public_draw(uuid) to anon, authenticated;

-- 3, 5, 6. The patched functions.

CREATE OR REPLACE FUNCTION public.tdc_generate_draw(p_tournament_id uuid, p_confirmed_only boolean DEFAULT true, p_replace boolean DEFAULT false, p_detach_matches boolean DEFAULT false, p_empty boolean DEFAULT false, p_size integer DEFAULT NULL::integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t        public.tbl_tournaments%rowtype;
	v_ids      uuid[];
	v_n        integer;
	v_size     integer;
	v_rounds   integer;
	v_order    integer[];
	v_round    integer;
	v_position integer;
	v_slots    integer;
	v_home     integer;
	v_away     integer;
	v_home_id  uuid;
	v_away_id  uuid;
	v_prev     uuid;
	v_prev_away uuid;
	v_semi     uuid[];
	v_played   integer;
	-- Double elimination (28 Nov): the losers' side and the grand final.
	v_de       boolean;
	v_m        integer;
	v_j        integer;
	v_cross    integer;
	v_gf       uuid;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can generate the draw.';
	end if;

	if v_t.format not in ('single_elimination', 'double_elimination', 'round_robin') then
		raise exception 'This generates a knockout draw or a round robin. This tournament is set to %.', v_t.format;
	end if;
	-- A round robin is made from its players, never empty.
	if v_t.format = 'round_robin' and p_empty then
		raise exception 'A round robin is made from its players, so it cannot be drawn empty.';
	end if;
	v_de := v_t.format = 'double_elimination';

	-- Checked before anything is deleted, so a bad size never costs the TD
	-- the draw they already had.
	if p_empty then
		if p_size is null or p_size < 2 or p_size > 1024 or (p_size & (p_size - 1)) <> 0 then
			raise exception 'An empty draw needs a size of 2, 4, 8, 16 and so on up to 1024, not %.', coalesce(p_size::text, 'none');
		end if;
		-- Double elimination needs a losers' side to drop into.
		if v_de and p_size < 4 then
			raise exception 'A double-elimination draw needs a size of at least 4.';
		end if;
	elsif p_size is not null then
		raise exception 'TDC (Error): a draw size is only given for an empty draw; a filled one is sized by who goes in.';
	end if;

	if exists (select 1 from public.tbl_tournament_fixtures where tournament_id = p_tournament_id) then
		if not p_replace then
			raise exception 'This tournament already has a draw. Clear it first if you mean to redraw.';
		end if;

		-- Redrawing a tournament that has started is the TD's call to make,
		-- not this function's to forbid. What it will not do is make that call
		-- quietly: the count comes back in the message so the person reads
		-- what they are about to do before confirming it.
		--
		-- Nothing is destroyed either way. Deleting a fixture does not delete
		-- its match — the FK runs from the fixture to the match, so the played
		-- matches survive as matches and simply stop belonging to a bracket.
		select count(*) into v_played
		from public.tbl_tournament_fixtures
		where tournament_id = p_tournament_id and match_id is not null;

		if v_played > 0 and not p_detach_matches then
			raise exception
				'This draw has already started: % % already attached to it. Redrawing keeps % (nothing is deleted) but takes % out of the bracket. Confirm to go ahead.',
				v_played,
				case when v_played = 1 then 'match is' else 'matches are' end,
				case when v_played = 1 then 'it' else 'them' end,
				case when v_played = 1 then 'it' else 'them' end;
		end if;

		delete from public.tbl_tournament_fixtures where tournament_id = p_tournament_id;
	end if;

	-- ─── Who is in it ───
	if p_empty then
		-- Nobody, so the seeds are left as they are: they describe no draw,
		-- and the TD may still be using them to decide where people go.
		v_n := 0;
	else
		select array_agg(e.id order by e.seed nulls last, p.display_name)
		into v_ids
		from public.tbl_tournament_entrants e
		join public.tbl_players p on p.id = e.player_id
		where e.tournament_id = p_tournament_id
			and e.status <> 'withdrawn'
			and (not p_confirmed_only or e.status = 'confirmed');

		v_n := coalesce(array_length(v_ids, 1), 0);
		if v_n < 2 then
			raise exception 'A draw needs at least two entrants, and this one has %.', v_n;
		end if;

		-- The seeds now describe the draw, not the other way round.
		update public.tbl_tournament_entrants set seed = null where tournament_id = p_tournament_id;
		update public.tbl_tournament_entrants t
		set seed = o.ord
		from unnest(v_ids) with ordinality as o(id, ord)
		where t.id = o.id;
	end if;

	-- ─── A round robin (28 Nov): everybody against everybody ───
	-- One group, pool 1, as many times over as the director set (meetings).
	if v_t.format = 'round_robin' then
		perform private.tdc_round_robin_fixtures(p_tournament_id, v_ids, 1,
			coalesce((v_t.format_options ->> 'meetings')::integer, 1));
		return v_n;
	end if;

	-- ─── The shape ───
	-- The smallest power of two that holds the field. The difference between
	-- that and the field is the number of byes, and the bracket order puts
	-- them against the top seeds, which is the point of seeding.
	-- An empty draw is the size the TD asked for, checked above.
	if p_empty then
		v_size := p_size;
	else
		-- Double elimination is never smaller than 4: with 2 there is no
		-- losers' side, only the same match twice.
		v_size := case when v_de then 4 else 2 end;
		while v_size < v_n loop
			v_size := v_size * 2;
		end loop;
	end if;
	v_rounds := (ln(v_size) / ln(2))::integer;
	v_order  := private.tdc_bracket_order(v_size);

	-- ─── Round 1: the entrants themselves ───
	v_slots := v_size / 2;
	for v_position in 1 .. v_slots loop
		v_home := v_order[v_position * 2 - 1];
		v_away := v_order[v_position * 2];

		-- A seed number past the end of the field is a bye: no source, no
		-- entrant, and the other side advances.
		v_home_id := case when v_home <= v_n then v_ids[v_home] end;
		v_away_id := case when v_away <= v_n then v_ids[v_away] end;

		insert into public.tbl_tournament_fixtures (
			tournament_id, bracket, round, position,
			home_source_type, home_source_ref, home_entrant_id,
			away_source_type, away_source_ref, away_entrant_id,
			advanced_entrant_id, advance_reason
		)
		values (
			p_tournament_id, 'main', 1, v_position,
			case when v_home_id is not null then 'entrant' end, v_home_id, v_home_id,
			case when v_away_id is not null then 'entrant' end, v_away_id, v_away_id,
			-- A bye is settled the moment it is drawn. There is nothing to play
			-- and nobody should have to press anything to make it true.
			case
				when v_home_id is not null and v_away_id is null then v_home_id
				when v_away_id is not null and v_home_id is null then v_away_id
			end,
			-- An empty draw's slots are both null and are not byes: nobody
			-- advances, the slot waits for the TD.
			case when not p_empty and (v_home_id is null or v_away_id is null) then 'bye' end
		);
	end loop;

	-- ─── Later rounds: the winners of the round below ───
	for v_round in 2 .. v_rounds loop
		v_slots := v_size / (2 ^ v_round)::integer;
		for v_position in 1 .. v_slots loop
			-- Each slot is fed by the two fixtures below it: positions 2p-1
			-- and 2p of the previous round.
			select id into v_prev
			from public.tbl_tournament_fixtures
			where tournament_id = p_tournament_id and bracket = 'main'
				and round = v_round - 1 and position = v_position * 2 - 1;

			select id into v_prev_away
			from public.tbl_tournament_fixtures
			where tournament_id = p_tournament_id and bracket = 'main'
				and round = v_round - 1 and position = v_position * 2;

			insert into public.tbl_tournament_fixtures (
				tournament_id, bracket, round, position,
				home_source_type, home_source_ref,
				away_source_type, away_source_ref
			)
			values (
				p_tournament_id, 'main', v_round, v_position,
				'winner_of', v_prev,
				'winner_of', v_prev_away
			);
		end loop;
	end loop;

	-- ─── The third-place playoff ───
	-- Fed by the losers of both semi-finals. Only exists where there are two
	-- semi-finals to lose, so a four-player draw gets one and a two-player
	-- draw does not.
	if v_t.third_place and v_rounds >= 2 and not v_de then
		select array_agg(id order by position) into v_semi
		from public.tbl_tournament_fixtures
		where tournament_id = p_tournament_id and bracket = 'main' and round = v_rounds - 1;

		if array_length(v_semi, 1) = 2 then
			insert into public.tbl_tournament_fixtures (
				tournament_id, bracket, round, position,
				home_source_type, home_source_ref,
				away_source_type, away_source_ref
			)
			values (
				p_tournament_id, 'third_place', v_rounds, 1,
				'loser_of', v_semi[1],
				'loser_of', v_semi[2]
			);
		end if;
	end if;

	-- ─── Double elimination: the losers' side and the grand final ───
	-- (28 Nov; docs/design/tournament-formats.md §3.) The main bracket above
	-- is the winners' side. Losing there drops a player into the losers'
	-- side ('losers'), rounds 1 .. 2(k-1) for k winners' rounds:
	--   round 1:    the losers of winners' round 1, in pairs;
	--   round 2j:   the winner of losers' round 2j-1 against a loser dropping
	--               from winners' round j+1, crossed (UV: "crossed") so two
	--               players do not meet again early: reversed when j is odd,
	--               the halves swapped when it is even;
	--   round 2j+1: the winners of losers' round 2j, in pairs.
	-- The grand final is the main bracket's next round: the winners' side's
	-- champion (home) against the losers' side's (away). Where the director
	-- chose a true double (format_options.grand_final_reset), one more round: the winner
	-- and the loser of the grand final, marked not needed when the champion
	-- wins the first (private.tdc_refresh_late_byes). A slot fed by a bye's
	-- loser is nobody, worked out by the same function as the draw changes.
	if v_de then
		-- Round 1.
		v_m := v_size / 4;
		for v_position in 1 .. v_m loop
			insert into public.tbl_tournament_fixtures (
				tournament_id, bracket, round, position,
				home_source_type, home_source_ref, away_source_type, away_source_ref)
			select p_tournament_id, 'losers', 1, v_position,
				'loser_of', (select id from public.tbl_tournament_fixtures
					where tournament_id = p_tournament_id and bracket = 'main' and round = 1 and position = v_position * 2 - 1),
				'loser_of', (select id from public.tbl_tournament_fixtures
					where tournament_id = p_tournament_id and bracket = 'main' and round = 1 and position = v_position * 2);
		end loop;

		for v_j in 1 .. v_rounds - 1 loop
			-- Round 2j: the drop from winners' round j+1, crossed.
			v_m := v_size / (2 ^ (v_j + 1))::integer;
			for v_position in 1 .. v_m loop
				v_cross := case
					when v_m = 1 then 1
					when v_j % 2 = 1 then v_m + 1 - v_position
					else ((v_position - 1 + v_m / 2) % v_m) + 1
				end;
				insert into public.tbl_tournament_fixtures (
					tournament_id, bracket, round, position,
					home_source_type, home_source_ref, away_source_type, away_source_ref)
				select p_tournament_id, 'losers', 2 * v_j, v_position,
					'winner_of', (select id from public.tbl_tournament_fixtures
						where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * v_j - 1 and position = v_position),
					'loser_of', (select id from public.tbl_tournament_fixtures
						where tournament_id = p_tournament_id and bracket = 'main' and round = v_j + 1 and position = v_cross);
			end loop;

			-- Round 2j+1: the winners of round 2j, in pairs (not after the
			-- losers' final).
			if v_j < v_rounds - 1 then
				v_m := v_m / 2;
				for v_position in 1 .. v_m loop
					insert into public.tbl_tournament_fixtures (
						tournament_id, bracket, round, position,
						home_source_type, home_source_ref, away_source_type, away_source_ref)
					select p_tournament_id, 'losers', 2 * v_j + 1, v_position,
						'winner_of', (select id from public.tbl_tournament_fixtures
							where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * v_j and position = v_position * 2 - 1),
						'winner_of', (select id from public.tbl_tournament_fixtures
							where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * v_j and position = v_position * 2);
				end loop;
			end if;
		end loop;

		-- The grand final.
		insert into public.tbl_tournament_fixtures (
			tournament_id, bracket, round, position,
			home_source_type, home_source_ref, away_source_type, away_source_ref)
		select p_tournament_id, 'main', v_rounds + 1, 1,
			'winner_of', (select id from public.tbl_tournament_fixtures
				where tournament_id = p_tournament_id and bracket = 'main' and round = v_rounds),
			'winner_of', (select id from public.tbl_tournament_fixtures
				where tournament_id = p_tournament_id and bracket = 'losers' and round = 2 * (v_rounds - 1))
		returning id into v_gf;

		if coalesce((v_t.format_options ->> 'grand_final_reset')::boolean, false) then
			insert into public.tbl_tournament_fixtures (
				tournament_id, bracket, round, position,
				home_source_type, home_source_ref, away_source_type, away_source_ref)
			values (p_tournament_id, 'main', v_rounds + 2, 1, 'winner_of', v_gf, 'loser_of', v_gf);
		end if;
	end if;

	-- How many people went in: 0 for an empty draw.
	return v_n;
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_follow_entrants(p_tournament_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t       public.tbl_tournaments%rowtype;
	v_first   integer;
	v_slot    record;
	v_pool    uuid[];
	v_i       integer := 0;
	v_changed uuid[] := '{}';
	v_grow    boolean := false;
	v_me      uuid;
	v_m       record;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null or v_t.status in ('complete', 'cancelled') or v_t.format not in ('single_elimination', 'double_elimination', 'round_robin') then
		return;
	end if;

	-- Already following this tournament (the draw's own writes to entrants,
	-- the seeds a new draw sets, come back through the trigger).
	if coalesce(current_setting('tdc.draw_follow', true), '') = p_tournament_id::text then
		return;
	end if;

	-- A round robin (28 Nov) has no places to fill: until play starts it is
	-- made again with whoever is confirmed, and taken away below two.
	if v_t.format = 'round_robin' then
		if private.tdc_tournament_play_started(p_tournament_id) then
			return;
		end if;
		perform set_config('tdc.draw_follow', p_tournament_id::text, true);
		if (select count(*) from public.tbl_tournament_entrants e
			where e.tournament_id = p_tournament_id and e.status = 'confirmed') >= 2 then
			perform public.tdc_generate_draw(p_tournament_id, true, true, true);
		else
			delete from public.tbl_tournament_fixtures where tournament_id = p_tournament_id;
		end if;
		perform set_config('tdc.draw_follow', '', true);
		return;
	end if;

	select min(round) into v_first
	from public.tbl_tournament_fixtures
	where tournament_id = p_tournament_id and bracket = 'main';
	if v_first is null then
		-- No draw yet: made by itself once two players are confirmed (UV,
		-- 28 Nov), confirmed only, by seed then name, as Generate makes it.
		if (select count(*) from public.tbl_tournament_entrants e
			where e.tournament_id = p_tournament_id and e.status = 'confirmed') >= 2 then
			perform set_config('tdc.draw_follow', p_tournament_id::text, true);
			perform public.tdc_generate_draw(p_tournament_id, true);
			perform set_config('tdc.draw_follow', '', true);
		end if;
		return;
	end if;

	-- Play has started: from here the director changes the draw by hand.
	if private.tdc_tournament_play_started(p_tournament_id) then
		return;
	end if;

	-- Who is deleting, for the record of an unplayed match deleted: whoever
	-- made the change, or the tournament's first director when nobody is
	-- signed in (a migration).
	select p.id into v_me from public.tbl_players p where p.user_id = (select auth.uid());
	if v_me is null then
		select r.player_id into v_me from public.tbl_competition_roles r
		where r.tournament_id = p_tournament_id and r.role = 'director'
		order by r.created_at limit 1;
	end if;

	begin
		perform set_config('tdc.draw_follow', p_tournament_id::text, true);

		-- 1. Out: a place holding anybody no longer confirmed, or nobody any
		--    more (an entrant deleted leaves the place null).
		for v_slot in
			select f.id, s.side
			from public.tbl_tournament_fixtures f
			cross join lateral (values
				('home', f.home_entrant_id, f.home_source_type),
				('away', f.away_entrant_id, f.away_source_type)
			) as s(side, entrant, stype)
			left join public.tbl_tournament_entrants e on e.id = s.entrant
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and s.stype = 'entrant'
				and (e.id is null or e.status <> 'confirmed')
		loop
			if v_slot.side = 'home' then
				update public.tbl_tournament_fixtures
				set home_entrant_id = null, home_source_type = null, home_source_ref = null
				where id = v_slot.id;
			else
				update public.tbl_tournament_fixtures
				set away_entrant_id = null, away_source_type = null, away_source_ref = null
				where id = v_slot.id;
			end if;
			v_changed := v_changed || v_slot.id;
		end loop;

		-- 2. In: each confirmed player in no place, the earliest entered first,
		--    into the first open place.
		select array_agg(e.id order by e.created_at, e.id)
		into v_pool
		from public.tbl_tournament_entrants e
		where e.tournament_id = p_tournament_id
			and e.status = 'confirmed'
			and not exists (
				select 1 from public.tbl_tournament_fixtures f
				where f.tournament_id = p_tournament_id
					and (f.home_entrant_id = e.id or f.away_entrant_id = e.id)
			);

		for v_slot in
			select f.id, s.side
			from public.tbl_tournament_fixtures f
			cross join lateral (values
				(1, 'home', f.home_entrant_id, f.home_source_type),
				(2, 'away', f.away_entrant_id, f.away_source_type)
			) as s(ord, side, entrant, stype)
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and s.entrant is null and s.stype is null
				and (f.advance_reason is null or f.advance_reason = 'bye')
			order by f."position", s.ord
		loop
			exit when v_i >= coalesce(array_length(v_pool, 1), 0);
			v_i := v_i + 1;
			if v_slot.side = 'home' then
				update public.tbl_tournament_fixtures
				set home_entrant_id = v_pool[v_i], home_source_type = 'entrant', home_source_ref = v_pool[v_i]
				where id = v_slot.id;
			else
				update public.tbl_tournament_fixtures
				set away_entrant_id = v_pool[v_i], away_source_type = 'entrant', away_source_ref = v_pool[v_i]
				where id = v_slot.id;
			end if;
			v_changed := v_changed || v_slot.id;
		end loop;

		-- A full draw grows by itself again (UV, 28 Nov), only ever before a
		-- match is started (above): made again at the size that holds them all,
		-- so a shuffle or hand placement is lost. 27 Nov's "never grows" was a
		-- regrow over started matches, which the check above now rules out.
		v_grow := coalesce(array_length(v_pool, 1), 0) > v_i;

		-- Unplayed matches go, recorded as the shuffle records them: every one
		-- in the draw when it is made again, else those whose players changed.
		for v_m in
			select m.id, m.home_player_id, m.away_player_id,
				hp.display_name as home_name, ap.display_name as away_name
			from public.tbl_tournament_fixtures f
			join public.tbl_matches m on m.id = f.match_id
			left join public.tbl_players hp on hp.id = m.home_player_id
			left join public.tbl_players ap on ap.id = m.away_player_id
			where f.tournament_id = p_tournament_id
				and (v_grow or f.id = any(v_changed))
		loop
			insert into public.tbl_deleted_matches (match_id, deleted_by, home_player_id, away_player_id, summary)
			values (v_m.id, v_me, v_m.home_player_id, v_m.away_player_id,
				coalesce(v_m.home_name, 'Home') || ' 0 – ' || coalesce(v_m.away_name, 'Away')
					|| ' 0, 0 frames (the draw changed as entries came in)')
			on conflict (match_id) do nothing;
			perform set_config('tdc.card_unlock', 'on', true);
			delete from public.tbl_matches where id = v_m.id;
			perform set_config('tdc.card_unlock', 'off', true);
		end loop;

		if v_grow then
			-- 3. Full: made again at the size that holds everybody confirmed.
			perform public.tdc_generate_draw(p_tournament_id, true, true, true);
		else
			-- 4. One player alone has a bye; two, or nobody, have none.
			update public.tbl_tournament_fixtures f
			set advanced_entrant_id = null, advance_reason = null
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and f.advance_reason = 'bye'
				and ((f.home_entrant_id is null) = (f.away_entrant_id is null));
			update public.tbl_tournament_fixtures f
			set advanced_entrant_id = coalesce(f.home_entrant_id, f.away_entrant_id), advance_reason = 'bye'
			where f.tournament_id = p_tournament_id and f.bracket = 'main' and f.round = v_first
				and (f.home_entrant_id is null) <> (f.away_entrant_id is null)
				and f.match_id is null
				and (f.advance_reason is null or f.advance_reason = 'bye')
				and f.advanced_entrant_id is distinct from coalesce(f.home_entrant_id, f.away_entrant_id);
		end if;

		if v_grow or cardinality(v_changed) > 0 then
			perform public.tdc_cascade_draw(p_tournament_id, true);
			perform public.tdc_resolve_draw(p_tournament_id);
		end if;

		-- Cleared as soon as the work is done. A failure above ends the whole
		-- change that caused it, with its reason, and undoes the setting too.
		perform set_config('tdc.draw_follow', '', true);
	end;
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_derived_tournament_status(p_tournament_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_last  integer;
	v_final uuid;
	v_out   record;
begin
	select max(round) into v_last
	from public.tbl_tournament_fixtures
	where tournament_id = p_tournament_id and bracket = 'main';

	if v_last is not null then
		-- The final. Its outcome being decided implies everything feeding it
		-- was too, so there is nothing else to check.
		select id into v_final
		from public.tbl_tournament_fixtures
		where tournament_id = p_tournament_id and bracket = 'main' and round = v_last
		limit 1;

		select * into v_out from private.tdc_fixture_outcome(v_final);
		if v_out.decided then
			return 'complete';
		end if;
		-- A draw is made by itself as players are confirmed (UV, 28 Nov), so a
		-- draw alone is not a start: in progress once a match is started.
		if private.tdc_tournament_play_started(p_tournament_id) then
			return 'in_progress';
		end if;
	end if;

	-- A table format (28 Nov): complete once every match of its groups is
	-- settled (awarded, or published), unless a knockout is still to come
	-- (groups then knockout, or the top N going on), whose final decides it
	-- above.
	if v_last is null and exists (
		select 1 from public.tbl_tournament_fixtures
		where tournament_id = p_tournament_id and bracket = 'group'
	) then
		if not exists (
			select 1 from public.tbl_tournament_fixtures f
			where f.tournament_id = p_tournament_id and f.bracket = 'group'
				and f.home_entrant_id is not null and f.away_entrant_id is not null
				and f.advanced_entrant_id is null
				and (f.match_id is null or not private.tdc_is_published(f.match_id))
		) and not exists (
			select 1 from public.tbl_tournaments t
			where t.id = p_tournament_id
				and (t.format = 'groups_knockout' or coalesce((t.format_options ->> 'knockout_top')::integer, 0) > 0)
		) then
			return 'complete';
		end if;
		if private.tdc_tournament_play_started(p_tournament_id) then
			return 'in_progress';
		end if;
	end if;

	-- Not started. Somebody has entered, so it is taking entries.
	if exists (
		select 1 from public.tbl_tournament_entrants
		where tournament_id = p_tournament_id and status <> 'withdrawn'
	) then
		return 'open';
	end if;

	return 'draft';
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_standing_vars()
 RETURNS TABLE(scope text, key text, label text, ord integer)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
	select * from (values
		('player', 'frames_played',            'Frames played',        1),
		('player', 'frames_won',               'Frames won',           2),
		('player', 'frames_lost',              'Frames lost',          3),
		('player', 'frames_won_home',          'Frames won at home',   4),
		('player', 'frames_won_away',          'Frames won away',      5),
		('player', 'lags_won',                 'Lags won',             6),
		('player', 'won_with_lag',             'Won with the lag',     7),
		('player', 'won_without_lag',          'Won without the lag',  8),
		('player', 'break_and_finish',         'Break & finish',       9),
		('player', 'reverse_break_and_finish', 'Reverse B&F',         10),
		('player', 'golden_break',             'Golden breaks',       11),
		('player', 'walkovers_won',            'Walkovers won',       12),
		('player', 'matches_played',           'Matches played',      13),
		('player', 'matches_won',              'Matches won',         14),
		('player', 'matches_lost',             'Matches lost',        15),
		('player', 'matches_drawn',            'Matches drawn',       16),
		('player', 'minutes_played',           'Minutes played',      17),
		('player', 'frames_timed',             'Frames timed',        18),
		('player', 'leagues_played',           'Leagues played',      19),
		('player', 'seasons_played',           'Seasons played',      20),

		('team',   'matches_played',           'Matches played',       1),
		('team',   'matches_won',              'Matches won',          2),
		('team',   'matches_lost',             'Matches lost',         3),
		('team',   'matches_drawn',            'Matches drawn',        4),
		('team',   'matches_won_home',         'Matches won at home',  5),
		('team',   'matches_won_away',         'Matches won away',     6),
		('team',   'frames_played',            'Frames played',        7),
		('team',   'frames_won',               'Frames won',           8),
		('team',   'frames_lost',              'Frames lost',          9),
		('team',   'lags_won',                 'Lags won',            10),
		('team',   'won_with_lag',             'Won with the lag',    11),
		('team',   'won_without_lag',          'Won without the lag', 12),
		('team',   'break_and_finish',         'Break & finish',      13),
		('team',   'reverse_break_and_finish', 'Reverse B&F',         14),
		('team',   'golden_break',             'Golden breaks',       15),
		('team',   'walkovers_won',            'Walkovers won',       16),
		('team',   'walkovers_given',          'Walkovers given',     17),
		('team',   'players_used',             'Players used',        18),
		('team',   'minutes_played',           'Minutes played',      19),
		('team',   'frames_timed',             'Frames timed',        20),

		-- A tournament's table (28 Nov; round robin, groups, Swiss), counted by
		-- tdc_tournament_table from settled matches: 3 for a win, 1 for a draw.
		('entrant', 'points',                  'Points',               1),
		('entrant', 'matches_played',          'Matches played',       2),
		('entrant', 'matches_won',             'Matches won',          3),
		('entrant', 'matches_drawn',           'Matches drawn',        4),
		('entrant', 'matches_lost',            'Matches lost',         5),
		('entrant', 'frames_played',           'Frames played',        6),
		('entrant', 'frames_won',              'Frames won',           7),
		('entrant', 'frames_lost',             'Frames lost',          8),
		('entrant', 'walkovers_won',           'Walkovers won',        9)
	) v (scope, key, label, ord);
$function$;

CREATE OR REPLACE FUNCTION public.tdc_add_standing_column(p_league_season_id uuid, p_scope text, p_name text, p_equation jsonb, p_decimals integer DEFAULT 0, p_higher_first boolean DEFAULT true)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_name    text := trim(coalesce(p_name, ''));
	v_problem text;
	v_same    text;
	v_count   integer;
	v_id      uuid;
begin
	-- Scope 'entrant' is a tournament's table (28 Nov): the id is the
	-- tournament's.
	if not (case when p_scope = 'entrant' then private.tdc_can_run_tournament(p_league_season_id)
		else private.tdc_can_run_league(p_league_season_id) end) then
		raise exception '%', case when p_scope = 'entrant'
			then 'Only whoever runs this tournament can change its standings.'
			else 'Only whoever runs the league can change its standings.' end;
	end if;
	if p_scope is null or p_scope not in ('player', 'team', 'entrant') then
		raise exception 'TDC (Error): there is no standings table called %.', coalesce(p_scope, 'nothing');
	end if;
	if char_length(v_name) = 0 then
		raise exception 'The column needs a name.';
	end if;
	if char_length(v_name) > 24 then
		raise exception 'A column''s name can be at most 24 characters.';
	end if;
	if p_decimals is null or p_decimals not between 0 and 3 then
		raise exception 'A column shows 0 to 3 decimal places.';
	end if;

	select name into v_same from public.tbl_league_standing_columns
	where (case when p_scope = 'entrant' then tournament_id else league_season_id end) = p_league_season_id and scope = p_scope and lower(name) = lower(v_name);
	if found then
		raise exception 'There is already a column called "%" in this table.', v_same;
	end if;

	v_problem := private.tdc_standing_equation_problem(p_scope, p_equation);
	if v_problem is not null then raise exception '%', v_problem; end if;

	select name into v_same from public.tbl_league_standing_columns
	where (case when p_scope = 'entrant' then tournament_id else league_season_id end) = p_league_season_id and scope = p_scope and equation = p_equation;
	if found then
		raise exception 'The column "%" already has that equation.', v_same;
	end if;

	select count(*) into v_count from public.tbl_league_standing_columns
	where (case when p_scope = 'entrant' then tournament_id else league_season_id end) = p_league_season_id and scope = p_scope;
	if v_count >= 20 then
		raise exception 'A table can have at most 20 columns. Remove one first.';
	end if;

	insert into public.tbl_league_standing_columns
		(created_by, league_season_id, tournament_id, scope, position, name, equation, decimals, higher_first)
	values (auth.uid(),
		case when p_scope = 'entrant' then null else p_league_season_id end,
		case when p_scope = 'entrant' then p_league_season_id end,
		p_scope, v_count + 1, v_name, p_equation, p_decimals, coalesce(p_higher_first, true))
	returning id into v_id;
	return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_reset_standing_columns(p_league_season_id uuid, p_scope text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	-- Scope 'entrant' is a tournament's table (28 Nov): the id is the
	-- tournament's, and its own defaults go back.
	if p_scope = 'entrant' then
		if not private.tdc_can_run_tournament(p_league_season_id) then
			raise exception 'Only whoever runs this tournament can change its standings.';
		end if;
		delete from public.tbl_league_standing_columns
		where tournament_id = p_league_season_id and scope = 'entrant';
		perform private.tdc_seed_tournament_standing_columns(p_league_season_id);
		return;
	end if;
	if not private.tdc_can_run_league(p_league_season_id) then
		raise exception 'Only whoever runs the league can change its standings.';
	end if;
	if p_scope is null or p_scope not in ('player', 'team') then
		raise exception 'TDC (Error): there is no standings table called %.', coalesce(p_scope, 'nothing');
	end if;

	delete from public.tbl_league_standing_columns
	where league_season_id = p_league_season_id and scope = p_scope;
	perform private.tdc_seed_standing_columns(p_league_season_id, p_scope);
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_remove_standing_column(p_column_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_col public.tbl_league_standing_columns;
begin
	select * into v_col from public.tbl_league_standing_columns where id = p_column_id;
	if not found then
		raise exception 'That column is not there any more. The page will show what is.';
	end if;
	if not private.tdc_can_edit_standings(v_col.league_season_id, v_col.tournament_id) then
		raise exception '%', case when v_col.tournament_id is null
			then 'Only whoever runs the league can change its standings.'
			else 'Only whoever runs this tournament can change its standings.' end;
	end if;

	delete from public.tbl_league_standing_columns where id = p_column_id;
	update public.tbl_league_standing_columns
	set position = position - 1
	where league_season_id is not distinct from v_col.league_season_id and tournament_id is not distinct from v_col.tournament_id and scope = v_col.scope and position > v_col.position;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_move_standing_column(p_column_id uuid, p_position integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_col   public.tbl_league_standing_columns;
	v_count integer;
	v_to    integer;
begin
	select * into v_col from public.tbl_league_standing_columns where id = p_column_id;
	if not found then
		raise exception 'That column is not there any more. The page will show what is.';
	end if;
	if not private.tdc_can_edit_standings(v_col.league_season_id, v_col.tournament_id) then
		raise exception '%', case when v_col.tournament_id is null
			then 'Only whoever runs the league can change its standings.'
			else 'Only whoever runs this tournament can change its standings.' end;
	end if;

	select count(*) into v_count from public.tbl_league_standing_columns
	where league_season_id is not distinct from v_col.league_season_id and tournament_id is not distinct from v_col.tournament_id and scope = v_col.scope;
	v_to := least(greatest(coalesce(p_position, v_col.position), 1), v_count);
	if v_to = v_col.position then return; end if;

	if v_to < v_col.position then
		update public.tbl_league_standing_columns set position = position + 1
		where league_season_id is not distinct from v_col.league_season_id and tournament_id is not distinct from v_col.tournament_id and scope = v_col.scope
			and position >= v_to and position < v_col.position;
	else
		update public.tbl_league_standing_columns set position = position - 1
		where league_season_id is not distinct from v_col.league_season_id and tournament_id is not distinct from v_col.tournament_id and scope = v_col.scope
			and position > v_col.position and position <= v_to;
	end if;
	update public.tbl_league_standing_columns set position = v_to where id = p_column_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_set_standing_column_rank(p_column_id uuid, p_priority integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_col   public.tbl_league_standing_columns;
	v_count integer;
	v_to    integer := nullif(p_priority, 0);
begin
	select * into v_col from public.tbl_league_standing_columns where id = p_column_id;
	if not found then
		raise exception 'That column is not there any more. The page will show what is.';
	end if;
	if not private.tdc_can_edit_standings(v_col.league_season_id, v_col.tournament_id) then
		raise exception '%', case when v_col.tournament_id is null
			then 'Only whoever runs the league can change its standings.'
			else 'Only whoever runs this tournament can change its standings.' end;
	end if;

	select count(*) into v_count from public.tbl_league_standing_columns
	where league_season_id is not distinct from v_col.league_season_id and tournament_id is not distinct from v_col.tournament_id and scope = v_col.scope;
	if v_to is not null and (v_to < 0 or v_to > least(v_count, 20)) then
		raise exception 'A ranking priority is 0 (not used) to %, the number of columns.', least(v_count, 20);
	end if;
	if v_to is not distinct from v_col.rank_priority then return; end if;

	if v_to is not null then
		update public.tbl_league_standing_columns set rank_priority = v_col.rank_priority
		where league_season_id is not distinct from v_col.league_season_id and tournament_id is not distinct from v_col.tournament_id and scope = v_col.scope
			and rank_priority = v_to and id <> p_column_id;
	end if;
	update public.tbl_league_standing_columns set rank_priority = v_to where id = p_column_id;
end;
$function$;


-- The format's settings: a round robin not yet started is made again when
-- its meetings change.
CREATE OR REPLACE FUNCTION public.tdc_set_format_options(p_tournament_id uuid, p_options jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t     public.tbl_tournaments%rowtype;
	v_new   jsonb;
	v_why   text;
	v_gf    public.tbl_tournament_fixtures%rowtype;
	v_reset public.tbl_tournament_fixtures%rowtype;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;
	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change its format settings.';
	end if;
	if p_options is null or jsonb_typeof(p_options) <> 'object' then
		raise exception 'The format settings must be an object.';
	end if;

	v_new := jsonb_strip_nulls(v_t.format_options || p_options);
	v_why := private.tdc_format_options_problem(v_new);
	if v_why is not null then
		raise exception '%', v_why;
	end if;
	update public.tbl_tournaments set format_options = v_new where id = p_tournament_id;

	-- A round robin not yet started is made again with its new meetings
	-- (28 Nov), as it is when a player is confirmed.
	if v_t.format = 'round_robin' and p_options ? 'meetings'
		and exists (select 1 from public.tbl_tournament_fixtures where tournament_id = p_tournament_id)
		and not private.tdc_tournament_play_started(p_tournament_id) then
		perform public.tdc_generate_draw(p_tournament_id, true, true, true);
	end if;

	-- The reset match follows the switch on a double-elimination draw.
	if v_t.format = 'double_elimination' and p_options ? 'grand_final_reset' then
		-- The grand final: the main fixture fed by the losers' side.
		select f.* into v_gf
		from public.tbl_tournament_fixtures f
		join public.tbl_tournament_fixtures l on l.id = f.away_source_ref and l.bracket = 'losers'
		where f.tournament_id = p_tournament_id and f.bracket = 'main'
		limit 1;
		if v_gf.id is not null then
			select * into v_reset from public.tbl_tournament_fixtures
			where tournament_id = p_tournament_id and home_source_ref = v_gf.id
				and home_source_type = 'winner_of' and away_source_type = 'loser_of' and away_source_ref = v_gf.id;
			if coalesce((v_new ->> 'grand_final_reset')::boolean, false) then
				if v_reset.id is null then
					insert into public.tbl_tournament_fixtures (
						tournament_id, bracket, round, position,
						home_source_type, home_source_ref, away_source_type, away_source_ref)
					values (p_tournament_id, 'main', v_gf.round + 1, 1, 'winner_of', v_gf.id, 'loser_of', v_gf.id);
				end if;
			elsif v_reset.id is not null then
				if v_reset.match_id is not null then
					raise exception 'The reset match has been started, so it cannot be taken out of the draw.';
				end if;
				delete from public.tbl_tournament_fixtures where id = v_reset.id;
			end if;
			perform public.tdc_resolve_draw(p_tournament_id);
		end if;
	end if;
	return v_new;
end;
$function$;


-- Every tournament that exists gets its table's defaults. Last, once
-- private.tdc_standing_vars knows the tournament's values, which the
-- columns' equation check reads.
select private.tdc_seed_tournament_standing_columns(t.id)
from public.tbl_tournaments t
where not exists (select 1 from public.tbl_league_standing_columns c where c.tournament_id = t.id);
