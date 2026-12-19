-- CueScore team frames in their slots (UV, 19 Dec: the BSA championships' cards showed each
-- player twice, as their position and again as a reserve). The card places a team frame by its
-- lineup slot: the slot's rotation pair is the two positions it is played between
-- (tdc_frame_position), and a frame whose player is not the position's is drawn as a reserve.
-- The bulk writer (20261219104245) gave each frame the slot of its number, CueScore's order of
-- play, which is not our rotation's. Now each frame takes the slot whose pair is its two
-- players' positions, as a director's lineup makes it.
--
-- 1. private.tdc_cuescore_slots: the slots for a match's frames, from each frame's two positions
-- 2. private.tdc_cuescore_write uses it (patched from 20261219104245: only the slot)
-- 3. Every team match already imported is put right. Read on the live database on 19 Dec: only
--    the BSA championships (78051763), 190 matches of 25 frames, every frame between two
--    players in the order, each match's 25 pairs all different, and 950 frames already right.
--    The slot is not in a card's fingerprint, so the cards stay signed; each frame moved logs
--    one update in its edit log.

-- The slot for each frame, in the order given: first the slot whose pair is exactly the frame's
-- two positions, then one sharing a position (a reserve played the other), then any left. A
-- position is null where the player is not in the order.
create or replace function private.tdc_cuescore_slots(p_rules jsonb, p_n integer, p_fh integer[], p_fa integer[])
returns integer[]
language plpgsql
immutable
set search_path = ''
as $$
declare
	v_count integer := coalesce(cardinality(p_fh), 0);
	v_slots integer := greatest(coalesce(p_n, 0) * coalesce(p_n, 0), coalesce(cardinality(p_fh), 0));
	v_hp    integer[];
	v_ap    integer[];
	v_taken boolean[];
	v_out   integer[];
	v_pass  integer;
	i       integer;
	s       integer;
begin
	if v_count = 0 then
		return '{}';
	end if;
	v_hp := array(select private.tdc_frame_position(p_rules, p_n, g, 'home') from generate_series(1, v_slots) g order by g);
	v_ap := array(select private.tdc_frame_position(p_rules, p_n, g, 'away') from generate_series(1, v_slots) g order by g);
	v_taken := array_fill(false, array[v_slots]);
	v_out := array_fill(null::integer, array[v_count]);
	for v_pass in 1 .. 3 loop
		for i in 1 .. v_count loop
			continue when v_out[i] is not null;
			for s in 1 .. v_slots loop
				continue when v_taken[s];
				if coalesce(case v_pass
						when 1 then v_hp[s] = p_fh[i] and v_ap[s] = p_fa[i]
						when 2 then v_hp[s] = p_fh[i] or v_ap[s] = p_fa[i]
						else true
					end, false) then
					v_out[i] := s;
					v_taken[s] := true;
					exit;
				end if;
			end loop;
		end loop;
	end loop;
	return v_out;
end;
$$;

revoke execute on function private.tdc_cuescore_slots(jsonb, integer, integer[], integer[]) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.tdc_cuescore_write(p_rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_uid uuid := (select auth.uid());
	v_me  uuid := (select id from public.tbl_players where user_id = (select auth.uid()));
	v_bad text;
	v_out jsonb;
begin
	if v_me is null then
		raise exception 'TDC (Error): the account importing has no player profile.';
	end if;
	-- Written as bookkeeping, past the lock and rank guards (as a merge or a delete): each card is
	-- one this import is making, unseen and unsigned until its signatures go in below
	perform set_config('tdc.card_unlock', 'on', true);

	-- Each match: a new id, its fixture, its competition, and its sides as the fixture has them
	drop table if exists pg_temp.tdc_cs_match;
	create temp table tdc_cs_match on commit drop as
	select private.tdc_new_id() as id, f.id as fixture_id, s.competition_id, f.stage_id, f.bracket, f.round, f.rules as fixture_rules,
		nullif(r->>'at', '')::timestamptz as at, r,
		ls.id is not null as league,
		he.entity_id as home_entity, ae.entity_id as away_entity
	from jsonb_array_elements(p_rows) r
	join public.tbl_fixtures f on f.id = (r->>'fixture')::uuid
	join public.tbl_stages s on s.id = f.stage_id
	left join public.tbl_league_seasons ls on ls.id = s.competition_id
	left join public.tbl_entries he on he.id = f.home_entry_id
	left join public.tbl_entries ae on ae.id = f.away_entry_id;
	if (select count(*) from pg_temp.tdc_cs_match) <> jsonb_array_length(p_rows) then
		raise exception 'TDC (Error): % of the import''s matches have no fixture of ours.',
			jsonb_array_length(p_rows) - (select count(*) from pg_temp.tdc_cs_match);
	end if;
	select string_agg(x.fixture_id::text, ', ') into v_bad from pg_temp.tdc_cs_match x
	join public.tbl_fixtures f on f.id = x.fixture_id where f.match_id is not null;
	if v_bad is not null then
		raise exception 'TDC (Error): fixture(s) % already have a match.', v_bad;
	end if;

	-- The matches, as tdc_create_fixture_match and tdc_create_league_match make them
	insert into public.tbl_matches (
		id, created_by, venue_id, scheduled_at, started_at, ended_at, rules,
		home_side_kind, home_player_id, home_team_id, away_side_kind, away_player_id, away_team_id,
		home_entity_id, away_entity_id, competition_id, stage_id, side_size, play, scotch,
		sanctioned, sanctioned_at, sanctioned_by)
	select x.id, v_uid, coalesce(t.venue_id, l.venue_id), x.at, x.at, x.at, w.rules,
		case when w.team then 'team' else 'player' end,
		case when not w.team then w.home_player end,
		case when w.team then w.home_team end,
		case when w.team then 'team' else 'player' end,
		case when not w.team then w.away_player end,
		case when w.team then w.away_team end,
		w.home_entity, w.away_entity, x.competition_id, x.stage_id,
		w.side_size, w.play, coalesce(c.scotch, false),
		coalesce(t.sanctioned, false), case when t.sanctioned then now() end, case when t.sanctioned then v_uid end
	from pg_temp.tdc_cs_match x
	join public.tbl_competitions c on c.id = x.competition_id
	left join public.tbl_tournaments t on t.id = x.competition_id
	left join public.tbl_league_seasons ls on ls.id = x.competition_id and x.league
	left join public.tbl_leagues l on l.id = ls.league_id
	left join lateral (select r.home_team_id, r.away_team_id from private.tdc_league_fixture_row(x.fixture_id) r) lf on x.league
	cross join lateral (
		select x.league and private.tdc_team_size(private.tdc_rules_for_league_season(x.competition_id)) > 1
				or not x.league and c.play = 'frame_by_frame' as team,
			case when x.league then private.tdc_rules_for_league_fixture(x.fixture_id)
				else private.tdc_rules_for_round(x.competition_id, x.bracket, x.round)
					|| case when c.play = 'frame_by_frame' then '{}'::jsonb else coalesce(x.fixture_rules, '{}'::jsonb) end end as rules,
			case when x.league then lf.home_team_id else x.home_entity end as home_team,
			case when x.league then lf.away_team_id else x.away_entity end as away_team,
			case when x.league then private.tdc_team_side_entity(lf.home_team_id) else x.home_entity end as home_entity,
			case when x.league then private.tdc_team_side_entity(lf.away_team_id) else x.away_entity end as away_entity,
			(private.tdc_side_seats(x.home_entity))[1] as home_player,
			(private.tdc_side_seats(x.away_entity))[1] as away_player,
			case when x.league then greatest(private.tdc_team_size(private.tdc_rules_for_league_season(x.competition_id)), 1)
				else c.side_size end as side_size,
			case when x.league then case when private.tdc_team_size(private.tdc_rules_for_league_season(x.competition_id)) > 1
				then 'frame_by_frame' else 'singles' end else c.play end as play
	) w;

	select string_agg(distinct m.rules->>'break_determination', ', ') into v_bad
	from pg_temp.tdc_cs_match x join public.tbl_matches m on m.id = x.id
	where coalesce(m.rules->>'break_determination', 'alternate') not in ('lag_each_frame', 'by_schedule');
	if v_bad is not null then
		raise exception 'TDC (Error): imported matches break by the lag, and these would break by %.', v_bad;
	end if;

	update public.tbl_fixtures f set match_id = x.id from pg_temp.tdc_cs_match x where f.id = x.fixture_id;

	-- A team card's lineups, both locked: who was there, and the order
	insert into public.tbl_league_match_squad (added_by, match_id, side, player_id)
	select distinct v_uid, x.id, s.side, p.value::uuid
	from pg_temp.tdc_cs_match x join public.tbl_matches m on m.id = x.id
	cross join (values ('home'), ('away')) s(side)
	cross join jsonb_array_elements_text(x.r->'here'->s.side) p
	where m.home_side_kind = 'team';
	insert into public.tbl_league_match_order (set_by, match_id, side, lineup_slot, player_id)
	select v_uid, x.id, s.side, p.n::integer, p.value::uuid
	from pg_temp.tdc_cs_match x join public.tbl_matches m on m.id = x.id
	cross join (values ('home'), ('away')) s(side)
	cross join jsonb_array_elements_text(x.r->'order'->s.side) with ordinality p(value, n)
	where m.home_side_kind = 'team' and p.value is not null;
	insert into public.tbl_league_match_sides (match_id, side, locked_at, locked_by)
	select x.id, s.side, now(), v_uid
	from pg_temp.tdc_cs_match x join public.tbl_matches m on m.id = x.id
	cross join (values ('home'), ('away')) s(side)
	where m.home_side_kind = 'team';

	-- The frames, finished, and who played each: a team frame's two as CueScore has them, a
	-- match's own two players otherwise
	drop table if exists pg_temp.tdc_cs_frame;
	create temp table tdc_cs_frame on commit drop as
	select private.tdc_new_id() as id, x.id as match_id, (fr->>'no')::integer as frame_no, fr,
		m.home_side_kind = 'team' as team,
		case when m.home_side_kind = 'team' then (fr->>'home')::uuid else m.home_player_id end as home_player,
		case when m.home_side_kind = 'team' then (fr->>'away')::uuid else m.away_player_id end as away_player
	from pg_temp.tdc_cs_match x join public.tbl_matches m on m.id = x.id
	cross join jsonb_array_elements(x.r->'frames') fr;
	-- A team frame's slot is the one whose rotation pairs its two players' positions, as a
	-- director's lineup makes it: the card places a frame by its slot (tdc_frame_position), and
	-- the frame's number keeps CueScore's order of play
	alter table pg_temp.tdc_cs_frame add column slot integer;
	update pg_temp.tdc_cs_frame y set slot = z.slot
	from (
		select u.id, u.slot
		from (
			select q.match_id, q.rules, q.n,
				array_agg(q.id order by q.frame_no) as ids,
				array_agg(q.fh order by q.frame_no) as fhs,
				array_agg(q.fa order by q.frame_no) as fas
			from (
				select y2.id, y2.match_id, y2.frame_no, m.rules, private.tdc_match_team_size(m) as n,
					(select o.n::integer from jsonb_array_elements_text(x.r->'order'->'home') with ordinality o(v, n)
						where o.v::uuid = y2.home_player) as fh,
					(select o.n::integer from jsonb_array_elements_text(x.r->'order'->'away') with ordinality o(v, n)
						where o.v::uuid = y2.away_player) as fa
				from pg_temp.tdc_cs_frame y2
				join pg_temp.tdc_cs_match x on x.id = y2.match_id
				join public.tbl_matches m on m.id = y2.match_id
				where y2.team
			) q
			group by q.match_id, q.rules, q.n
		) p
		cross join lateral unnest(p.ids, private.tdc_cuescore_slots(p.rules, p.n, p.fhs, p.fas)) u(id, slot)
	) z
	where z.id = y.id;
	insert into public.tbl_frames (id, match_id, frame_no, lineup_slot, break_side, break_side_manual, break_outcome,
		winner_side, result_event, status, abandon_reason)
	select y.id, y.match_id, y.frame_no, case when y.team then coalesce(y.slot, y.frame_no) end,
		y.fr->>'break_side', y.fr->>'break_side' is not null, y.fr->>'break_outcome',
		y.fr->>'winner_side', y.fr->>'result_event', coalesce(y.fr->>'status', 'complete'), y.fr->>'abandon_reason'
	from pg_temp.tdc_cs_frame y;
	insert into public.tbl_frame_participants (frame_id, side, player_id)
	select y.id, s.side, case s.side when 'home' then y.home_player else y.away_player end
	from pg_temp.tdc_cs_frame y cross join (values ('home'), ('away')) s(side)
	where case s.side when 'home' then y.home_player else y.away_player end is not null;

	-- The planner told how big the tables now are, before the signatures read every card back
	-- (a card's fingerprint planned for the tables as they were took 20 ms a match, not 0.2)
	perform private.tdc_cuescore_restat();

	-- Settled: complete, at the version its frames made (a team card's lineups lock one more)
	update public.tbl_matches m
	set status = 'complete',
		started_at = coalesce(m.started_at, now()), ended_at = coalesce(m.ended_at, now()),
		card_version = (select count(*) from pg_temp.tdc_cs_frame y where y.match_id = m.id)
			+ case when m.home_side_kind = 'team' then 1 else 0 end
	from pg_temp.tdc_cs_match x where m.id = x.id;

	-- Signed, as tdc_submit_card signs for whoever runs it: a team card by both sides (in a
	-- tournament the second settled with it: no approval), a match of players submitted and agreed
	insert into public.tbl_match_events (match_id, player_id, kind, card_version, side, card_fingerprint, signed_as, note)
	select m.id, v_me, 'submitted', m.card_version, s.side, private.tdc_card_fingerprint(m.id), 'director',
		case when s.side = 'away' and not x.league then 'Settled on submission: this match was set to need no approval.' end
	from pg_temp.tdc_cs_match x join public.tbl_matches m on m.id = x.id
	cross join (values ('home'), ('away')) s(side)
	where m.home_side_kind = 'team';
	insert into public.tbl_match_events (match_id, player_id, kind, card_version, note)
	select m.id, v_me, k.kind, m.card_version,
		case when k.kind = 'agreed' then 'Settled on submission: this match was set to need no approval.' end
	from pg_temp.tdc_cs_match x join public.tbl_matches m on m.id = x.id
	cross join (values ('submitted'), ('agreed')) k(kind)
	where m.home_side_kind <> 'team';

	-- CueScore's score over the frames where the two differ, as the director's, final
	insert into public.tbl_match_result_override
		(match_id, home_score, away_score, reason, set_by, counted_home, counted_away, card_version, published_at)
	select m.id, (x.r->'override'->>'home')::integer, (x.r->'override'->>'away')::integer, 'From CueScore', v_me,
		c.home, c.away, m.card_version, now()
	from pg_temp.tdc_cs_match x join public.tbl_matches m on m.id = x.id
	cross join lateral private.tdc_counted_score(m.id) c
	where jsonb_typeof(x.r->'override') = 'object';

	perform set_config('tdc.card_unlock', 'off', true);
	select coalesce(jsonb_object_agg(x.fixture_id, x.id), '{}'::jsonb) into v_out from pg_temp.tdc_cs_match x;
	return v_out;
end;
$function$;

-- Every team match already imported from CueScore, put right
do $$
begin
	perform set_config('tdc.card_unlock', 'on', true);
	update public.tbl_frames f
	set lineup_slot = w.slot
	from (
		select u.id, u.slot
		from (
			select q.match_id, q.rules, q.n,
				array_agg(q.id order by q.frame_no) as ids,
				array_agg(q.fh order by q.frame_no) as fhs,
				array_agg(q.fa order by q.frame_no) as fas
			from (
				select f2.id, f2.match_id, f2.frame_no, m.rules, private.tdc_match_team_size(m) as n,
					(select o.lineup_slot from public.tbl_frame_participants p
						join public.tbl_league_match_order o on o.match_id = f2.match_id and o.side = 'home' and o.player_id = p.player_id
						where p.frame_id = f2.id and p.side = 'home') as fh,
					(select o.lineup_slot from public.tbl_frame_participants p
						join public.tbl_league_match_order o on o.match_id = f2.match_id and o.side = 'away' and o.player_id = p.player_id
						where p.frame_id = f2.id and p.side = 'away') as fa
				from public.tbl_frames f2
				join public.tbl_matches m on m.id = f2.match_id
				join public.tbl_competitions c on c.id = m.competition_id
				where c.cuescore_id is not null and m.home_side_kind = 'team'
			) q
			group by q.match_id, q.rules, q.n
		) p
		cross join lateral unnest(p.ids, private.tdc_cuescore_slots(p.rules, p.n, p.fhs, p.fas)) u(id, slot)
	) w
	where w.id = f.id and f.lineup_slot is distinct from w.slot;
	perform set_config('tdc.card_unlock', 'off', true);
end;
$$;
