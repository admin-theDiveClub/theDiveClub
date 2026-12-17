-- Americano, with its Mexicano switch (17 Dec 2026): padel's format, and any
-- sport's. docs/design/competitions.md §1.1; docs/systems/tournaments.md,
-- "Americano".
--
-- UV, 17 Dec: padel's formats, Americano built with a Mexicano switch.
-- Everybody enters alone. Each round the director makes, everybody is put in
-- a pair for that round and two pairs meet; each player keeps their side's
-- points. Mexicano takes each round's partners from the table: first and
-- fourth against second and third, and so on down it.
--
-- Built on what is there: a round's matches are ordinary matches of the
-- tournament's stage, on no fixture, their round in loose_round and
-- loose_bracket 'americano'; each side a pair made for the match
-- (private.tdc_make_match_side). A point is a frame, so the win condition is
-- the tournament's (Fixed frames 24, say), and a player's points are counted
-- from the matches' scores (private.tdc_match_score), never stored.
--
--   - tbl_stages.format and tbl_tournaments.format take 'americano';
--     format_options its switch, mexicano.
--   - tdc_next_americano_round makes the next round once the last is settled;
--     tdc_clear_americano_round takes back the last one while nothing in it is
--     played.
--   - tdc_americano: the rounds and the players' table, for the page.
--   - A round's matches are not "off the draw" (tdc_tournament_loose_matches),
--     and a tournament with a round is in progress until its director ends it.

alter table public.tbl_stages drop constraint tbl_stages_format_check;
alter table public.tbl_stages add constraint tbl_stages_format_check check (format = any (array[
	'fixed', 'single_elimination', 'double_elimination', 'round_robin', 'groups_knockout', 'swiss', 'americano']));
alter table public.tbl_tournaments drop constraint tbl_tournaments_format_check;
alter table public.tbl_tournaments add constraint tbl_tournaments_format_check check (format = any (array[
	'single_elimination', 'double_elimination', 'round_robin', 'groups_knockout', 'swiss', 'americano']));

CREATE OR REPLACE FUNCTION private.tdc_format_options_problem(p jsonb)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
	v_key text;
begin
	if p is null or jsonb_typeof(p) <> 'object' then
		return 'The format settings must be an object.';
	end if;
	for v_key in select jsonb_object_keys(p) loop
		if v_key not in ('grand_final_reset', 'meetings', 'knockout_top', 'knockout_format', 'groups', 'through', 'swiss_rounds', 'de_finish', 'mexicano') then
			return 'Unknown format setting: ' || v_key || '.';
		end if;
	end loop;
	if p ? 'grand_final_reset' and jsonb_typeof(p -> 'grand_final_reset') <> 'boolean' then
		return 'The grand-final reset is on or off.';
	end if;
	-- Americano's switch (17 Dec): the next round's partners from the table
	if p ? 'mexicano' and jsonb_typeof(p -> 'mexicano') <> 'boolean' then
		return 'Mexicano is on or off.';
	end if;
	if p ? 'knockout_format' and coalesce(p ->> 'knockout_format', '') not in ('single_elimination', 'double_elimination') then
		return 'The knockout is single or double elimination.';
	end if;
	if p ? 'de_finish' and coalesce(p ->> 'de_finish', '') not in ('grand_final', 'plate') then
		return 'A double knockout ends with the Double Life or a Plate.';
	end if;
	-- Whole numbers within their bounds.
	if p ? 'meetings' and (jsonb_typeof(p -> 'meetings') <> 'number' or (p ->> 'meetings') !~ '^[0-9]+$' or (p ->> 'meetings')::integer not between 1 and 4) then
		return 'Each pair meets 1 to 4 times.';
	end if;
	if p ? 'knockout_top' and (jsonb_typeof(p -> 'knockout_top') <> 'number' or (p ->> 'knockout_top') !~ '^[0-9]+$' or (p ->> 'knockout_top')::integer not between 0 and 64) then
		return 'The top 0 to 64 go into a knockout (0 for none).';
	end if;
	if p ? 'groups' and (jsonb_typeof(p -> 'groups') <> 'number' or (p ->> 'groups') !~ '^[0-9]+$' or (p ->> 'groups')::integer not between 2 and 32) then
		return 'There are 2 to 32 groups.';
	end if;
	if p ? 'through' and (jsonb_typeof(p -> 'through') <> 'number' or (p ->> 'through') !~ '^[0-9]+$' or (p ->> 'through')::integer not between 1 and 16) then
		return '1 to 16 go through from each group.';
	end if;
	if p ? 'swiss_rounds' and (jsonb_typeof(p -> 'swiss_rounds') <> 'number' or (p ->> 'swiss_rounds') !~ '^[0-9]+$' or (p ->> 'swiss_rounds')::integer not between 1 and 20) then
		return 'A Swiss tournament has 1 to 20 rounds.';
	end if;
	return null;
end;
$function$;
-- An Americano round's matches are on no fixture, and not off the draw
CREATE OR REPLACE FUNCTION public.tdc_tournament_loose_matches(p_tournament_id uuid)
 RETURNS TABLE(match_id uuid, loose_round integer, loose_bracket text, status text, created_at timestamp with time zone, home_player_id uuid, away_player_id uuid, home_name text, away_name text, home_avatar text, away_avatar text, home_entrant_id uuid, away_entrant_id uuid, home_score integer, away_score integer, overridden boolean, frames integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not coalesce(private.tdc_can_run_tournament(p_tournament_id), false) then
		raise exception 'Only the people running this tournament can see its matches off the draw.';
	end if;

	return query
	select m.id, m.loose_round, m.loose_bracket, m.status, m.created_at,
		m.home_player_id, m.away_player_id, hp.display_name, ap.display_name,
		hp.avatar_path, ap.avatar_path, he.id, ae.id,
		s.home_score, s.away_score, s.overridden,
		(select count(*)::integer from public.tbl_frames fr where fr.match_id = m.id)
	from public.tbl_matches m
	left join lateral private.tdc_side_person(m.home_entity_id) hp on true
	left join lateral private.tdc_side_person(m.away_entity_id) ap on true
	left join public.tbl_entries he on he.competition_id = p_tournament_id and he.entity_id = m.home_entity_id
	left join public.tbl_entries ae on ae.competition_id = p_tournament_id and ae.entity_id = m.away_entity_id
	cross join lateral private.tdc_match_score(m.id) s
	where m.competition_id = p_tournament_id and private.tdc_is_tournament(p_tournament_id)
		and not exists (select 1 from public.tbl_fixtures f where f.match_id = m.id)
		and m.loose_bracket is distinct from 'americano'
	order by m.loose_bracket nulls last, m.loose_round nulls last, m.created_at;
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
	-- Only a tournament has a draw and entrants to read here; anything else
	-- reads as it did, draft.
	if not private.tdc_is_tournament(p_tournament_id) then
		return 'draft';
	end if;

	select max(round) into v_last
	from public.tbl_fixtures f
	join public.tbl_stages st on st.id = f.stage_id
	where st.competition_id = p_tournament_id and f.bracket = 'main';

	if v_last is not null then
		-- The final. Its outcome being decided implies everything feeding it
		-- was too, so there is nothing else to check.
		select f.id into v_final
		from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_tournament_id and f.bracket = 'main' and f.round = v_last
		limit 1;

		select * into v_out from private.tdc_fixture_outcome(v_final);
		-- A Plate is played to its own final too (17 Dec), unless nobody can reach it
		if v_out.decided and not exists (select 1 from public.tbl_fixtures f
			join public.tbl_stages st on st.id = f.stage_id
			cross join lateral private.tdc_fixture_outcome(f.id) o
			where st.competition_id = p_tournament_id and f.bracket = 'plate'
				and f.round = (select max(p.round) from public.tbl_fixtures p where p.stage_id = f.stage_id and p.bracket = 'plate')
				and not o.decided
				and not private.tdc_fixture_void(f.id, 0)) then
			return 'complete';
		end if;
		-- A draw alone is not a start (Ready to start, below): in progress
		-- once a match is started.
		if private.tdc_tournament_play_started(p_tournament_id) then
			return 'in_progress';
		end if;
	end if;

	-- A table format (28 Nov): complete once every match of its groups is
	-- settled (awarded, or published), unless a knockout is still to come
	-- (groups then knockout, or the top N going on), whose final decides it
	-- above.
	if v_last is null and exists (
		select 1 from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_tournament_id and f.bracket = 'group'
	) then
		if not exists (
			select 1 from public.tbl_fixtures f
			join public.tbl_stages st on st.id = f.stage_id
			where st.competition_id = p_tournament_id and f.bracket = 'group'
				and f.home_entry_id is not null and f.away_entry_id is not null
				and f.advanced_entry_id is null
				and (f.match_id is null or not private.tdc_is_published(f.match_id))
		) and not exists (
			select 1 from public.tbl_stages t
			where t.competition_id = p_tournament_id and t.position = 1
				and (t.format = 'groups_knockout' or coalesce((t.format_options ->> 'knockout_top')::integer, 0) > 0)
		) and not exists (
			-- Swiss (28 Nov): every round made first.
			select 1 from public.tbl_stages t
			where t.competition_id = p_tournament_id and t.position = 1 and t.format = 'swiss'
				and coalesce((select max(f.round) from public.tbl_fixtures f
					where f.stage_id = t.id and f.bracket = 'group'), 0) < private.tdc_swiss_rounds(p_tournament_id)
		) then
			return 'complete';
		end if;
		if private.tdc_tournament_play_started(p_tournament_id) then
			return 'in_progress';
		end if;
	end if;

	-- Americano (17 Dec): under way from its first round. It has no last
	-- round, so the director says when it is over.
	if exists (select 1 from public.tbl_matches m
		where m.competition_id = p_tournament_id and m.loose_bracket = 'americano') then
		return 'in_progress';
	end if;

	-- Not started (UV, 10 Dec): Ready to start once the draw is filled,
	-- Open for entries until then, from the moment it is made. Not open yet
	-- is only ever set by hand.
	if exists (
		select 1 from public.tbl_fixtures f
		join public.tbl_stages st on st.id = f.stage_id
		where st.competition_id = p_tournament_id
	) then
		return 'ready';
	end if;

	return 'open';
end;
$function$;
-- ─── An Americano match is its tournament's ───
-- A match belongs to a tournament through its fixture; an Americano round's
-- has none, so it is its tournament's by its own columns. The one place that
-- decides it (CLAUDE.md §5, 4): its publishing, who scores it and when follow.
CREATE OR REPLACE FUNCTION private.tdc_match_competition(p_match_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select st.competition_id
	from public.tbl_fixtures x
	join public.tbl_stages st on st.id = x.stage_id
	where x.match_id = p_match_id
		and private.tdc_is_tournament(st.competition_id)
	union all
	select m.competition_id
	from public.tbl_matches m
	where m.id = p_match_id and m.loose_bracket = 'americano'
		and private.tdc_is_tournament(m.competition_id)
	limit 1;
$function$;
CREATE OR REPLACE FUNCTION private.tdc_can_edit_match(p_match_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select exists (
		select 1
		from public.tbl_matches m
		where m.id = p_match_id
			and (
				-- Either side's player, in a singles match: the side's solo entity.
				exists (
					select 1
					from public.tbl_entities se
					join public.tbl_players p on p.id = se.solo_player_id
					where se.id in (m.home_entity_id, m.away_entity_id)
						and p.user_id = (select auth.uid())
				)
				-- Doubles (20261119124608): every seat of either side, so a
				-- partner can score frame 1 before they are in any frame. The
				-- side is a pair; its seats are its members.
				or exists (
					select 1
					from public.tbl_members s
					join public.tbl_entities pr on pr.id = s.entity_id and pr.kind = 'pair'
					join public.tbl_players p on p.id = s.player_id
					where s.entity_id in (m.home_entity_id, m.away_entity_id)
						and p.user_id = (select auth.uid())
				)
				-- Anyone who actually played a frame. This is what covers a team
				-- match, where the sides are teams and the people are in frames.
				or exists (
					select 1
					from public.tbl_frames f
					join public.tbl_frame_participants fp on fp.frame_id = f.id
					join public.tbl_players p on p.id = fp.player_id
					where f.match_id = m.id
						and p.user_id = (select auth.uid())
				)
				-- Match referee (20261024162559): this match's own referee,
				-- picked from the players, social or competition alike.
				or exists (
					select 1
					from public.tbl_players p
					where p.user_id = (select auth.uid())
						and p.id = m.referee_player_id
				)
				-- Staff at the venue the match is being played at.
				or (
					m.venue_id is not null
					and private.tdc_has_venue_role(m.venue_id, array['owner', 'admin', 'staff'])
				)
				-- Anyone holding a role in a competition this match belongs to:
				-- its director, referee or scorer. Without this a TD who is not
				-- playing and is not venue staff cannot score their own
				-- tournament, which is the whole of principle 8. A league's
				-- fixtures are in the same table, so this covers a league
				-- director who is not playing on their own league night too.
				or exists (
					select 1
					from public.tbl_fixtures x
					join public.tbl_stages st on st.id = x.stage_id
					join public.tbl_competition_roles r on r.competition_id = st.competition_id
					join public.tbl_players p on p.id = r.player_id
					where x.match_id = m.id
						and p.user_id = (select auth.uid())
				)
				-- An Americano round's match (20261217100000) is on no
				-- fixture: whoever holds a role in its tournament
				or exists (
					select 1
					from public.tbl_competition_roles r
					join public.tbl_players p on p.id = r.player_id
					where m.loose_bracket = 'americano'
						and r.competition_id = private.tdc_match_competition(m.id)
						and p.user_id = (select auth.uid())
				)
				-- And either team's captain, who runs the night from beside
				-- the table whether or not they are in a frame themselves.
				or exists (
					select 1
					from public.tbl_members e
					join public.tbl_entities tm on tm.id = e.entity_id and tm.kind = 'team'
					join public.tbl_players p on p.id = e.player_id
					where e.entity_id in (m.home_entity_id, m.away_entity_id)
						and e.is_captain and coalesce(e.status, 'active') = 'active'
						and p.user_id = (select auth.uid())
				)
				-- An account linked to either side's tournament entrant
				-- (20261202, entrant scorers): the players of a scotch doubles
				-- team entered as one walk-in record, who score for it. A
				-- stop-gap until the competitions redesign
				-- (docs/design/competitions.md) gives tournaments real teams.
				-- An entry has its entrant's id; the scorers are not mirrored
				-- (nothing but a data migration writes them).
				or exists (
					select 1
					from public.tbl_fixtures x
					join public.tbl_tournament_entrant_scorers sc
						on sc.entrant_id in (x.home_entry_id, x.away_entry_id)
					join public.tbl_players p on p.id = sc.player_id
					where x.match_id = m.id
						and p.user_id = (select auth.uid())
				)
				-- Whoever made a social match they are not playing in
				-- (20261213120000): they score it.
				or private.tdc_made_match(m.id)
				-- The site owner, on every match, social ones too (24 Nov).
				or private.tdc_is_site_owner()
			)
	)
	-- And, in a competition, they must also be senior enough for the way this
	-- tournament has chosen to have its scores entered.
	and private.tdc_meets_score_entry_mode(p_match_id)
	-- And the tournament's status must let it be scored (UV, 10 Dec):
	-- players, referees and scorers only while Running, whoever runs it from
	-- Ready to start, nobody once Finished.
	and private.tdc_tournament_lets_score(p_match_id);
$function$;
CREATE OR REPLACE FUNCTION private.tdc_can_override_match(p_match_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select (exists (
		select 1 from public.tbl_fixtures x
		join public.tbl_stages st on st.id = x.stage_id
		where x.match_id = p_match_id
			and ((private.tdc_is_tournament(st.competition_id)
					and private.tdc_can_run_tournament(st.competition_id))
				-- A league night's match (7 Dec): whoever runs the league
				or (private.tdc_is_league_season(st.competition_id)
					and coalesce(private.tdc_can_run_league(st.competition_id), false)))
	)
	-- An Americano round's match (20261217100000), on no fixture: whoever
	-- runs its tournament
	or exists (
		select 1 from public.tbl_matches m
		where m.id = p_match_id and m.loose_bracket = 'americano'
			and coalesce(private.tdc_can_run_tournament(private.tdc_match_competition(m.id)), false)
	))
	-- Nobody once the tournament is Finished or Cancelled (UV, 10 Dec).
	and private.tdc_tournament_lets_score(p_match_id);
$function$;
-- The format is fixed once an Americano round is made, as once a draw is
CREATE OR REPLACE FUNCTION public.tdc_update_tournament(p_tournament_id uuid, p_name text DEFAULT NULL::text, p_rules jsonb DEFAULT NULL::jsonb, p_format text DEFAULT NULL::text, p_status text DEFAULT NULL::text, p_starts_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_clear_starts_at boolean DEFAULT false, p_max_entrants integer DEFAULT NULL::integer, p_entry_fee_credits integer DEFAULT NULL::integer, p_notes text DEFAULT NULL::text, p_third_place boolean DEFAULT NULL::boolean, p_progression text DEFAULT NULL::text, p_create_matches text DEFAULT NULL::text, p_auto_status boolean DEFAULT false, p_entry_mode text DEFAULT NULL::text, p_paid_confirms boolean DEFAULT NULL::boolean, p_is_listed boolean DEFAULT NULL::boolean, p_clear_max_entrants boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t public.tbl_tournaments%rowtype;
	v_p public.tbl_tournament_posters%rowtype;
	v_frozen jsonb := jsonb_build_object('matches_updated', 0, 'matches_kept', 0);
	v_r public.tbl_tournaments%rowtype;
	v_was text;
begin
	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can change it.';
	end if;

	if p_rules is not null then
		perform private.tdc_check_match_rules(p_rules);
	end if;

	-- The format and third place are fixed once the draw is filled (UV,
	-- 10 Dec): the draw is cleared first to change them, so a shuffle is
	-- never lost to a draw made again by seed (29 Nov's draft draw).
	if (p_format is not null and p_format <> v_t.format)
		or (p_third_place is not null and p_third_place <> v_t.third_place) then
		if exists (select 1 from public.tbl_tournament_fixtures where tournament_id = p_tournament_id) then
			raise exception 'The draw is filled, so the format is fixed. Clear the draw first to change it.';
		end if;
		if exists (select 1 from public.tbl_matches where competition_id = p_tournament_id and loose_bracket = 'americano') then
			raise exception 'Its rounds are made, so the format is fixed. Take them back first to change it.';
		end if;
	end if;

	-- Notes are not carried (A29): nothing shows them, and no page sends any.
	if nullif(trim(p_notes), '') is not null then
		raise exception 'TDC (Error): a tournament''s notes are no longer kept.';
	end if;

	-- The status in force before, to tell held players when it becomes
	-- Running (below).
	v_was := private.tdc_tournament_status(p_tournament_id);

	-- Written to its series, competition and stage (stage 3, row 5).
	v_r := v_t;
	v_r.name              := coalesce(trim(p_name), v_t.name);
	v_r.rules             := coalesce(p_rules, v_t.rules);
	v_r.format            := coalesce(p_format, v_t.format);
	v_r.status            := coalesce(p_status, v_t.status);
	v_r.status_manual     := case
			when p_auto_status then false
			when p_status is not null then true
			else v_t.status_manual
		end;
	v_r.starts_at         := case when p_clear_starts_at then null else coalesce(p_starts_at, v_t.starts_at) end;
	v_r.max_entrants      := case when p_clear_max_entrants then null else coalesce(p_max_entrants, v_t.max_entrants) end;
	v_r.entry_fee_credits := coalesce(p_entry_fee_credits, v_t.entry_fee_credits);
	v_r.third_place       := coalesce(p_third_place, v_t.third_place);
	v_r.progression       := coalesce(p_progression, v_t.progression);
	v_r.create_matches    := coalesce(p_create_matches, v_t.create_matches);
	v_r.entry_mode        := coalesce(p_entry_mode, v_t.entry_mode);
	v_r.paid_confirms     := coalesce(p_paid_confirms, v_t.paid_confirms);
	v_r.is_listed         := coalesce(p_is_listed, v_t.is_listed);
	perform private.tdc_put_tournament(v_r);

	-- Opened again by hand: one of its maker's three (20261214071500)
	if (p_status is not null or p_auto_status)
		and v_was in ('complete', 'cancelled')
		and private.tdc_tournament_status(p_tournament_id) not in ('complete', 'cancelled') then
		perform private.tdc_check_event_limit(v_t.created_by, p_tournament_id, true);
	end if;

	-- Running, by hand or by Automatic (UV, 10 Dec: "Only when we set
	-- running, we send out the notifications to players"): everybody in a
	-- match started while the status was held is told now.
	if (p_status is not null or p_auto_status)
		and v_was is distinct from 'in_progress'
		and private.tdc_tournament_status(p_tournament_id) = 'in_progress' then
		perform private.tdc_tell_held_matches(p_tournament_id);
	end if;

	-- Visible on shares the poster (UV, 5 Nov). One that exists is rebuilt
	-- with the choices it already has, so the director's names-and-draw
	-- settings stand; with none, the poster's own defaults.
	if p_is_listed then
		select * into v_p from public.tbl_tournament_posters where tournament_id = p_tournament_id;
		perform public.tdc_publish_poster(p_tournament_id,
			coalesce(v_p.include_entrants, false), coalesce(v_p.include_draw, false), true);
	end if;

	-- After the rules are written, because the re-freeze reads them back
	-- through private.tdc_rules_for_round (as tdc_update_league does).
	if p_rules is not null then
		v_frozen := private.tdc_refreeze_tournament_matches(p_tournament_id, private.tdc_rules_changed(v_t.rules, p_rules));
	end if;

	return v_frozen;
end;
$function$;
-- ─── Who has met whom ───
-- How often two players have been partners (p_partners) or opponents in the
-- tournament's Americano matches, abandoned ones aside
create function private.tdc_americano_met(p_competition_id uuid, p_a uuid, p_b uuid, p_partners boolean)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
	with s as (
		select m.id, x.side, mb.player_id
		from public.tbl_matches m
		cross join lateral (values ('home', m.home_entity_id), ('away', m.away_entity_id)) x (side, entity_id)
		join public.tbl_members mb on mb.entity_id = x.entity_id
		where m.competition_id = p_competition_id and m.loose_bracket = 'americano' and m.status <> 'abandoned'
	)
	select count(*)::integer
	from s a join s b on b.id = a.id
	where a.player_id = p_a and b.player_id = p_b and (a.side = b.side) = p_partners;
$$;
revoke all on function private.tdc_americano_met(uuid, uuid, uuid, boolean) from public, anon, authenticated;

-- ─── The players' table ───
-- Every player confirmed in it, with what their sides scored. Points are the
-- frames their side won (a frame is a point here), counted from settled
-- matches as the tournament's table counts (private.tdc_match_score: a
-- director's score where there is one). games counts every match they are
-- in, settled or not, which is who sits out next.
create function private.tdc_americano_standing(p_competition_id uuid)
returns table (player_id uuid, played integer, won integer, drawn integer, lost integer, points integer, against integer,
	games integer, seed integer, entered timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
	with sides as (
		select mb.player_id,
			case x.side when 'home' then sc.home_score else sc.away_score end as mine,
			case x.side when 'home' then sc.away_score else sc.home_score end as theirs,
			coalesce(private.tdc_is_published(m.id), false) as settled
		from public.tbl_matches m
		cross join lateral (values ('home', m.home_entity_id), ('away', m.away_entity_id)) x (side, entity_id)
		join public.tbl_members mb on mb.entity_id = x.entity_id
		cross join lateral private.tdc_match_score(m.id) sc
		where m.competition_id = p_competition_id and m.loose_bracket = 'americano' and m.status <> 'abandoned'
	)
	select x.solo_player_id,
		count(s.player_id) filter (where s.settled)::integer,
		count(s.player_id) filter (where s.settled and s.mine > s.theirs)::integer,
		count(s.player_id) filter (where s.settled and s.mine = s.theirs)::integer,
		count(s.player_id) filter (where s.settled and s.mine < s.theirs)::integer,
		coalesce(sum(s.mine) filter (where s.settled), 0)::integer,
		coalesce(sum(s.theirs) filter (where s.settled), 0)::integer,
		count(s.player_id)::integer,
		e.seed, e.created_at
	from public.tbl_entries e
	join public.tbl_entities x on x.id = e.entity_id and x.kind = 'solo'
	left join sides s on s.player_id = x.solo_player_id
	where e.competition_id = p_competition_id and e.status = 'confirmed'
	group by x.solo_player_id, e.seed, e.created_at;
$$;
revoke all on function private.tdc_americano_standing(uuid) from public, anon, authenticated;

-- ─── The next round ───
-- Made by whoever runs it, once every match of the last is settled (published,
-- or abandoned). Players four at a time; the rest (one to three) sit out,
-- those who have played most first. Americano: each takes the partner they
-- have partnered least, then each pair the pair it has met least, in the
-- players' order (seed, then entry). Mexicano from its second round: down the
-- table four at a time, first and fourth against second and third.
create function public.tdc_next_americano_round(p_competition_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_st     public.tbl_stages%rowtype;
	v_c      public.tbl_competitions%rowtype;
	v_round  integer;
	v_mex    boolean;
	v_list   uuid[];
	v_n      integer;
	v_sit    uuid[];
	v_play   uuid[];
	v_left   uuid[];
	v_pairs  uuid[] := '{}';
	v_a      uuid;
	v_b      uuid;
	v_np     integer;
	v_used   boolean[];
	v_best   integer;
	v_score  integer;
	v_least  integer;
	v_i      integer;
	v_j      integer;
	v_rules  jsonb;
begin
	if not coalesce(private.tdc_can_run_tournament(p_competition_id), false) then
		raise exception 'Only the people running this tournament can make its rounds.';
	end if;
	select * into v_c from public.tbl_competitions where id = p_competition_id;
	select * into v_st from public.tbl_stages where competition_id = p_competition_id and position = 1;
	if v_st.format is distinct from 'americano' then
		raise exception 'This tournament is not an Americano.';
	end if;
	if v_c.status in ('complete', 'cancelled') then
		raise exception 'This tournament is over.';
	end if;
	if v_c.side_size <> 1 then
		raise exception 'Everybody enters an Americano alone: set its players to one a side.';
	end if;

	select max(loose_round) into v_round from public.tbl_matches
	where competition_id = p_competition_id and loose_bracket = 'americano';
	v_round := coalesce(v_round, 0);
	if v_round > 0 and exists (select 1 from public.tbl_matches m
		where m.competition_id = p_competition_id and m.loose_bracket = 'americano' and m.loose_round = v_round
			and m.status <> 'abandoned' and not coalesce(private.tdc_is_published(m.id), false)) then
		raise exception 'Round % is still being played: every match in it has to be settled first.', v_round;
	end if;
	v_round := v_round + 1;
	v_mex := coalesce((v_st.format_options ->> 'mexicano')::boolean, false) and v_round > 1;

	-- The players in order: Mexicano's by the table, otherwise as entered
	-- (seed, then entry, then name: walk-ins added together enter at once)
	select array_agg(s.player_id order by
			case when v_mex then -s.points end, case when v_mex then s.against - s.points end,
			s.seed nulls last, s.entered, p.display_name, s.player_id)
	into v_list
	from private.tdc_americano_standing(p_competition_id) s
	join public.tbl_players p on p.id = s.player_id;
	v_n := coalesce(array_length(v_list, 1), 0);
	if v_n < 4 then
		raise exception 'An Americano needs at least four players confirmed, and this one has %.', v_n;
	end if;

	-- Who sits out: the most games played, then the last in order
	select coalesce(array_agg(z.player_id), '{}') into v_sit
	from (select s.player_id
		from unnest(v_list) with ordinality u (id, i)
		join private.tdc_americano_standing(p_competition_id) s on s.player_id = u.id
		order by s.games desc, u.i desc
		limit v_n % 4) z;
	v_play := array(select u.id from unnest(v_list) with ordinality u (id, i) where not (u.id = any (v_sit)) order by u.i);

	if v_mex then
		-- Four at a time down the table: 1 and 4 against 2 and 3
		for v_i in 0 .. cardinality(v_play) / 4 - 1 loop
			v_pairs := v_pairs || array[v_play[4 * v_i + 1], v_play[4 * v_i + 4], v_play[4 * v_i + 2], v_play[4 * v_i + 3]];
		end loop;
	else
		-- Partners: each the one they have partnered least
		v_left := v_play;
		while cardinality(v_left) > 0 loop
			v_a := v_left[1];
			select u.id into v_b
			from unnest(v_left[2:]) with ordinality u (id, i)
			order by private.tdc_americano_met(p_competition_id, v_a, u.id, true), u.i
			limit 1;
			v_pairs := v_pairs || array[v_a, v_b];
			v_left := array_remove(array_remove(v_left, v_a), v_b);
		end loop;
		-- Opponents: each pair the pair it has met least
		v_np := cardinality(v_pairs) / 2;
		v_used := array_fill(false, array[v_np]);
		v_left := '{}';
		for v_i in 1 .. v_np loop
			continue when v_used[v_i];
			v_used[v_i] := true;
			v_best := null;
			for v_j in v_i + 1 .. v_np loop
				continue when v_used[v_j];
				v_score := private.tdc_americano_met(p_competition_id, v_pairs[2 * v_i - 1], v_pairs[2 * v_j - 1], false)
					+ private.tdc_americano_met(p_competition_id, v_pairs[2 * v_i - 1], v_pairs[2 * v_j], false)
					+ private.tdc_americano_met(p_competition_id, v_pairs[2 * v_i], v_pairs[2 * v_j - 1], false)
					+ private.tdc_americano_met(p_competition_id, v_pairs[2 * v_i], v_pairs[2 * v_j], false);
				if v_best is null or v_score < v_least then
					v_best := v_j;
					v_least := v_score;
				end if;
			end loop;
			v_used[v_best] := true;
			v_left := v_left || array[v_pairs[2 * v_i - 1], v_pairs[2 * v_i], v_pairs[2 * v_best - 1], v_pairs[2 * v_best]];
		end loop;
		v_pairs := v_left;
	end if;

	-- The round's matches: the tournament's rules for the round, as a fixture's
	v_rules := private.tdc_rules_for_round(p_competition_id, 'main', v_round);
	for v_i in 0 .. cardinality(v_pairs) / 4 - 1 loop
		insert into public.tbl_matches (
			created_by, venue_id, home_side_kind, home_player_id, away_side_kind, away_player_id,
			home_entity_id, away_entity_id, side_size, play, scotch, rules, status,
			competition_id, stage_id, tournament_id, loose_round, loose_bracket
		)
		values (
			(select auth.uid()), v_c.venue_id, 'player', v_pairs[4 * v_i + 1], 'player', v_pairs[4 * v_i + 3],
			private.tdc_make_match_side(array[v_pairs[4 * v_i + 1], v_pairs[4 * v_i + 2]]),
			private.tdc_make_match_side(array[v_pairs[4 * v_i + 3], v_pairs[4 * v_i + 4]]),
			2, 'together', false, v_rules, 'scheduled',
			p_competition_id, v_st.id, (select t.id from public.tbl_tournaments t where t.id = p_competition_id), v_round, 'americano'
		);
	end loop;
	return v_round;
end;
$$;
revoke execute on function public.tdc_next_americano_round(uuid) from public, anon;
grant execute on function public.tdc_next_americano_round(uuid) to authenticated;

-- ─── Taking a round back ───
-- The last round, while nothing in it is played: made too soon, or before a
-- late player was confirmed. Each match goes as any unplayed match does
-- (tdc_delete_match, recorded in tbl_deleted_matches).
create function public.tdc_clear_americano_round(p_competition_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_round integer;
	v_m     uuid;
begin
	if not coalesce(private.tdc_can_run_tournament(p_competition_id), false) then
		raise exception 'Only the people running this tournament can take back its rounds.';
	end if;
	select max(loose_round) into v_round from public.tbl_matches
	where competition_id = p_competition_id and loose_bracket = 'americano';
	if v_round is null then
		raise exception 'There is no round to take back.';
	end if;
	if exists (select 1 from public.tbl_matches m
		where m.competition_id = p_competition_id and m.loose_bracket = 'americano' and m.loose_round = v_round
			and (exists (select 1 from public.tbl_frames f where f.match_id = m.id)
				or exists (select 1 from public.tbl_match_result_override o where o.match_id = m.id))) then
		raise exception 'Round % has been played, so it stays.', v_round;
	end if;
	for v_m in select m.id from public.tbl_matches m
		where m.competition_id = p_competition_id and m.loose_bracket = 'americano' and m.loose_round = v_round loop
		perform public.tdc_delete_match(v_m);
	end loop;
	return v_round;
end;
$$;
revoke execute on function public.tdc_clear_americano_round(uuid) from public, anon;
grant execute on function public.tdc_clear_americano_round(uuid) to authenticated;

-- ─── For the page ───
-- Its switch, its rounds (each match's two pairs and score) and the players'
-- table, best first. For anybody signed in: it holds players' and matches'
-- ids, which nothing a stranger reads gives (069_league_public_reads).
create function public.tdc_americano(p_competition_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
	select jsonb_build_object(
		'mexicano', coalesce((st.format_options ->> 'mexicano')::boolean, false),
		'rounds', coalesce((
			select jsonb_agg(jsonb_build_object('round', r.round, 'matches', r.matches) order by r.round)
			from (
				select m.loose_round as round, jsonb_agg(jsonb_build_object(
					'match_id', m.id, 'status', m.status,
					'published', coalesce(private.tdc_is_published(m.id), false),
					'home', (select jsonb_agg(jsonb_build_object('player_id', p.id, 'name', p.display_name) order by mb.seat)
						from public.tbl_members mb join public.tbl_players p on p.id = mb.player_id where mb.entity_id = m.home_entity_id),
					'away', (select jsonb_agg(jsonb_build_object('player_id', p.id, 'name', p.display_name) order by mb.seat)
						from public.tbl_members mb join public.tbl_players p on p.id = mb.player_id where mb.entity_id = m.away_entity_id),
					'home_score', sc.home_score, 'away_score', sc.away_score
				) order by m.created_at, m.id) as matches
				from public.tbl_matches m
				cross join lateral private.tdc_match_score(m.id) sc
				where m.competition_id = p_competition_id and m.loose_bracket = 'americano'
				group by m.loose_round
			) r), '[]'::jsonb),
		'table', coalesce((
			select jsonb_agg(jsonb_build_object(
				'player_id', s.player_id, 'display_name', p.display_name, 'avatar_path', p.avatar_path,
				'played', s.played, 'won', s.won, 'drawn', s.drawn, 'lost', s.lost, 'points', s.points, 'against', s.against
			) order by s.points desc, s.points - s.against desc, s.won desc, p.display_name)
			from private.tdc_americano_standing(p_competition_id) s
			join public.tbl_players p on p.id = s.player_id), '[]'::jsonb)
	)
	from public.tbl_stages st
	where st.competition_id = p_competition_id and st.position = 1 and st.format = 'americano';
$$;
revoke execute on function public.tdc_americano(uuid) from public, anon;
grant execute on function public.tdc_americano(uuid) to authenticated;
