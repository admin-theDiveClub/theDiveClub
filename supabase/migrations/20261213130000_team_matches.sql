-- A team match anybody can make (UV, 13 Dec; docs/design/home-cue-sports.md,
-- step 4): two teams made for the match, whose players play as individuals,
-- everybody on one against everybody on the other once, on the team scorecard.
--
--   1. A match's team may be one made for it (tbl_entities, kind team, not
--      saved), as well as a league's (tbl_teams).
--   2. private.tdc_social_team_match: is it one of these.
--      private.tdc_runs_team_match: who runs a team card: the league's
--      director, the tournament's, or whoever made a social one.
--   3. tdc_start_match and tdc_set_match_sides take type 'team' and the names.
--      The frames are there as soon as both teams have the same number of
--      players, two or more; until a frame is scored the players can change
--      and the frames are made again.
--   4. One signature settles a social team match, as one settles a 1 : 1.
--   5. A team made for a match is found wherever a pair made for one is.
--
-- Function text is patched from the live definitions, never retyped.

-- ── 1. A match's team ──
-- tbl_matches.home_team_id and away_team_id pointed at tbl_teams, which is a
-- league season's. A league's team keeps its protection: it cannot be deleted
-- while a match names it. A team made for a match is held by
-- home_entity_id and away_entity_id, which name the same team.
alter table public.tbl_matches drop constraint tbl_matches_home_team_fkey;
alter table public.tbl_matches drop constraint tbl_matches_away_team_fkey;

create function private.tdc_match_team_exists() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
	v_id uuid;
begin
	foreach v_id in array array[new.home_team_id, new.away_team_id] loop
		if v_id is not null
			and not exists (select 1 from public.tbl_teams where id = v_id)
			and not exists (select 1 from public.tbl_entities where id = v_id and kind = 'team') then
			raise exception 'TDC (Error): team % not found.', v_id using errcode = 'foreign_key_violation';
		end if;
	end loop;
	return new;
end;
$$;
revoke all on function private.tdc_match_team_exists() from public, anon, authenticated;
create trigger tbl_matches_team_exists before insert or update of home_team_id, away_team_id on public.tbl_matches
	for each row execute function private.tdc_match_team_exists();

create function private.tdc_team_is_in_a_match() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
	if exists (select 1 from public.tbl_matches where home_team_id = old.id or away_team_id = old.id) then
		raise exception 'TDC (Error): team % has matches, so it cannot be deleted.', old.name using errcode = 'foreign_key_violation';
	end if;
	return null;
end;
$$;
revoke all on function private.tdc_team_is_in_a_match() from public, anon, authenticated;
create trigger tbl_teams_in_a_match after delete on public.tbl_teams
	for each row execute function private.tdc_team_is_in_a_match();

-- ── 2. Which, and who runs it ──
create function private.tdc_social_team_match(p_match_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
	select exists (
		select 1 from public.tbl_matches m
		join public.tbl_entities e on e.id = m.home_entity_id and e.kind = 'team' and not e.saved
		where m.id = p_match_id and m.home_side_kind = 'team' and m.away_side_kind = 'team'
			and m.competition_id is null
	)
	and not exists (select 1 from public.tbl_fixtures x where x.match_id = p_match_id);
$$;
comment on function private.tdc_social_team_match(uuid) is
	'A team match between two teams made for it, in no league or tournament.';

create function private.tdc_runs_team_match(p_match_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
	select coalesce(private.tdc_can_run_league(private.tdc_league_season_of_match(p_match_id)), false)
		or coalesce(private.tdc_can_run_tournament(private.tdc_match_competition(p_match_id)), false)
		or (private.tdc_social_team_match(p_match_id)
			and exists (select 1 from public.tbl_matches where id = p_match_id and created_by = (select auth.uid())));
$$;
comment on function private.tdc_runs_team_match(uuid) is
	'Who runs a team card: its league''s or tournament''s director, or whoever made a social one.';
revoke all on function private.tdc_social_team_match(uuid), private.tdc_runs_team_match(uuid) from public, anon;
grant execute on function private.tdc_social_team_match(uuid), private.tdc_runs_team_match(uuid) to authenticated;

CREATE OR REPLACE FUNCTION private.tdc_can_set_lineup(p_match_id uuid, p_side text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select coalesce(private.tdc_league_match_side(p_match_id) = p_side, false)
		or private.tdc_runs_team_match(p_match_id);
$function$;

CREATE OR REPLACE FUNCTION public.tdc_lineup_state(p_match_id uuid)
 RETURNS TABLE(my_side text, i_run_it boolean, slots integer, home_locked boolean, away_locked boolean, home_by_cutoff boolean, away_by_cutoff boolean, frames_made integer, cutoff_hours integer, cutoff_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select private.tdc_league_match_side(p_match_id),
		private.tdc_runs_team_match(p_match_id),
		private.tdc_lineup_slots(p_match_id),
		coalesce((select locked_at is not null from public.tbl_league_match_sides
			where match_id = p_match_id and side = 'home'), false),
		coalesce((select locked_at is not null from public.tbl_league_match_sides
			where match_id = p_match_id and side = 'away'), false),
		coalesce((select by_cutoff from public.tbl_league_match_sides
			where match_id = p_match_id and side = 'home'), false),
		coalesce((select by_cutoff from public.tbl_league_match_sides
			where match_id = p_match_id and side = 'away'), false),
		(select count(*)::integer from public.tbl_frames where match_id = p_match_id),
		private.tdc_lineup_cutoff_hours(m.rules),
		case when private.tdc_lineup_cutoff_hours(m.rules) > 0 and m.scheduled_at is not null
			then m.scheduled_at - (private.tdc_lineup_cutoff_hours(m.rules) * interval '1 hour') end
	from public.tbl_matches m
	where m.id = p_match_id and (select auth.uid()) is not null;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_match_lineup(p_match_id uuid)
 RETURNS TABLE(lineup_slot integer, side text, player_id uuid, display_name text, locked boolean, hidden boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_mine  text;
	v_runs  boolean;
	v_both  boolean;
	v_slots integer;
begin
	if (select auth.uid()) is null then
		return;
	end if;
	if not exists (select 1 from public.tbl_matches where id = p_match_id) then
		return;
	end if;

	v_mine := private.tdc_league_match_side(p_match_id);
	v_runs := private.tdc_runs_team_match(p_match_id);
	v_both := (select count(*) from public.tbl_league_match_sides
		where match_id = p_match_id and locked_at is not null) >= 2;
	v_slots := private.tdc_lineup_positions(p_match_id);

	-- Every slot of both sides comes back, so a captain sees the shape of the
	-- night rather than only the rows somebody has filled. What is withheld is
	-- the name.
	return query
		select g.slot, g.side,
			case when v_both or v_runs or g.side = v_mine then o.player_id end,
			case when v_both or v_runs or g.side = v_mine then p.display_name end,
			s.locked_at is not null,
			-- True where there is somebody in the slot and you are not allowed
			-- to know who yet. An empty slot is not a secret.
			not (v_both or v_runs or g.side = v_mine) and o.player_id is not null
		from (
			select gs.slot, sides.side
			from generate_series(1, greatest(v_slots, 1)) gs(slot)
			cross join (values ('home'), ('away')) sides(side)
		) g
		left join public.tbl_league_match_order o
			on o.match_id = p_match_id and o.side = g.side and o.lineup_slot = g.slot
		left join public.tbl_players p on p.id = o.player_id
		left join public.tbl_league_match_sides s
			on s.match_id = p_match_id and s.side = g.side
		order by g.slot, g.side;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_accept_frame_change(p_match_id uuid, p_frame_no integer, p_thing text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me    uuid;
	v_d     record;
	v_ld    boolean;
	v_open  boolean := false;
	v_taken boolean := false;
begin
	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'Sign in first.';
	end if;
	if p_thing is null or p_thing not in ('lag', 'result') then
		raise exception 'TDC (Error): there is no "%" on a frame to accept.', p_thing;
	end if;
	v_ld := private.tdc_runs_team_match(p_match_id);

	for v_d in
		select * from public.tdc_card_discrepancies(p_match_id) d
		where d.frame_no = p_frame_no and d.thing = p_thing
	loop
		v_open := true;
		continue when not (v_ld
			or coalesce(v_d.owner_player_id = v_me, false)
			or (v_d.owner_side is not null and private.tdc_can_set_lineup(p_match_id, v_d.owner_side)));
		insert into public.tbl_frame_change_accept (match_id, frame_id, thing, edit_id, accepted_by_player_id, side)
		values (p_match_id, v_d.frame_id, p_thing, v_d.edit_id, v_me, v_d.owner_side)
		on conflict (edit_id, thing, side) do nothing;
		v_taken := true;
	end loop;

	if v_open and not v_taken then
		raise exception 'Only the player whose entry was changed, their captain or the league director can accept this.';
	end if;
	return v_taken;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_unlock_lineup(p_match_id uuid, p_side text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	perform private.tdc_lineup_match(p_match_id);

	if not private.tdc_runs_team_match(p_match_id) then
		raise exception 'Only whoever runs this match can unlock a lineup.';
	end if;

	if exists (select 1 from public.tbl_frames where match_id = p_match_id) then
		raise exception 'The frames are already set for this match. Change a player on the frame instead.';
	end if;

	update public.tbl_league_match_sides
	set locked_at = null, locked_by = null, by_cutoff = false
	where match_id = p_match_id and side = p_side;
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_league_match_side(p_match_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- A captain is a member marked so; a team of one's player is its captain
	-- (private.tdc_singles_team_of_one).
	select case
		when exists (
			select 1 from public.tbl_matches m
			join public.tbl_members e on e.entity_id = m.home_team_id
			join public.tbl_players p on p.id = e.player_id
			where m.id = p_match_id and e.is_captain and coalesce(e.status, 'active') = 'active'
				and p.user_id = (select auth.uid())
		) or exists (
			select 1 from public.tbl_matches m
			join public.tbl_entries t on t.id = m.home_team_id and t.status = 'confirmed'
			join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
			join public.tbl_players p on p.id = so.solo_player_id
			where m.id = p_match_id
				and p.user_id = (select auth.uid())
		) then 'home'
		when exists (
			select 1 from public.tbl_matches m
			join public.tbl_members e on e.entity_id = m.away_team_id
			join public.tbl_players p on p.id = e.player_id
			where m.id = p_match_id and e.is_captain and coalesce(e.status, 'active') = 'active'
				and p.user_id = (select auth.uid())
		) or exists (
			select 1 from public.tbl_matches m
			join public.tbl_entries t on t.id = m.away_team_id and t.status = 'confirmed'
			join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
			join public.tbl_players p on p.id = so.solo_player_id
			where m.id = p_match_id
				and p.user_id = (select auth.uid())
		) then 'away'
	end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_lineup_match(p_match_id uuid)
 RETURNS tbl_matches
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_m public.tbl_matches%rowtype;
begin
	select * into v_m from public.tbl_matches where id = p_match_id;
	if v_m.id is null then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;
	if v_m.home_side_kind <> 'team' or v_m.away_side_kind <> 'team' then
		raise exception 'This is not a team match, so it has no lineup.';
	end if;
	if private.tdc_league_season_of_match(p_match_id) is null
		and private.tdc_match_competition(p_match_id) is null
		and not private.tdc_social_team_match(p_match_id) then
		raise exception 'This team match is not on a fixture, so there is nothing to build a lineup from.';
	end if;
	return v_m;
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_frames_locked_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
	v_match uuid := coalesce(new.match_id, old.match_id);
	v_comp  uuid;
begin
	if current_setting('tdc.card_unlock', true) = 'on' then
		return coalesce(new, old);
	end if;

	if not private.tdc_card_is_locked(v_match) then
		return coalesce(new, old);
	end if;

	-- The coordinator of the competition this match belongs to may correct a
	-- locked card. Everybody else is refused.
	v_comp := private.tdc_match_competition(v_match);
	if v_comp is not null and private.tdc_can_run_tournament(v_comp) then
		return coalesce(new, old);
	end if;

	-- The same for a league. tdc_match_competition reaches a tournament only,
	-- because a tournament was the only kind of competition a match could
	-- belong to when this was written — so without this a league director
	-- could not correct their own agreed card, and the design is explicit
	-- that they can: "The LD can still edit, and those edits are logged, but
	-- they do not un-sign anyone or reopen the card."
	if coalesce(private.tdc_can_run_league(private.tdc_league_season_of_match(v_match)), false) then
		return coalesce(new, old);
	end if;

	if private.tdc_is_published(v_match) and v_comp is not null then
		raise exception 'This result has been published. Only the people running the competition can change it now.';
	end if;

	if (select home_side_kind = 'team' from public.tbl_matches where id = v_match)
		and not private.tdc_social_team_match(v_match) then
		raise exception 'Both captains have signed this card. Only the league director can change it now.';
	end if;

	raise exception 'This scorecard is settled and can no longer be changed.';
end;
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

CREATE OR REPLACE FUNCTION private.tdc_can_change_match(p_match_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t  uuid;
	v_ls uuid;
	v_venue uuid;
begin
	v_t := private.tdc_match_competition(p_match_id);
	if v_t is not null then
		return coalesce(private.tdc_can_run_tournament(v_t), false);
	end if;

	v_ls := private.tdc_league_season_of_match(p_match_id);
	if v_ls is not null then
		return coalesce(private.tdc_can_run_league(v_ls), false);
	end if;

	-- A social team match: whoever made it, and either team's captain
	-- (20261213130000), never all ten of its players.
	if private.tdc_social_team_match(p_match_id) then
		return private.tdc_runs_team_match(p_match_id) or private.tdc_league_match_side(p_match_id) is not null;
	end if;

	-- Match referee (20261024162559): only the referee, and not playing or
	-- on the staff, may score but not change the rules.
	-- Unless they made the match (20261213120000): UV, 13 Dec, "Everything:
	-- score, change the rules and the time, delete it".
	if private.tdc_is_match_referee(p_match_id)
		and not private.tdc_made_match(p_match_id)
		and private.tdc_my_player_on_match(p_match_id) is null then
		select venue_id into v_venue from public.tbl_matches where id = p_match_id;
		if v_venue is null
			or not coalesce(private.tdc_has_venue_role(v_venue, array['owner', 'admin', 'staff']), false) then
			return false;
		end if;
	end if;

	return coalesce(private.tdc_can_edit_match(p_match_id), false);
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_can_delete_match(p_match_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_m  public.tbl_matches%rowtype;
	v_t  uuid;
	v_ls uuid;
begin
	select * into v_m from public.tbl_matches where id = p_match_id;
	if v_m.id is null or coalesce(v_m.sanctioned, false) then
		return false;
	end if;

	-- The site owner, on every match, social ones too (24 Nov).
	if private.tdc_is_site_owner() then
		return true;
	end if;

	v_t := private.tdc_match_competition(p_match_id);
	if v_t is not null then
		return coalesce(private.tdc_can_run_tournament(v_t), false);
	end if;

	-- A tournament match off the draw (30 Nov): whoever runs that tournament,
	-- as well as its players below.
	if v_m.competition_id is not null and private.tdc_is_tournament(v_m.competition_id)
		and coalesce(private.tdc_can_run_tournament(v_m.competition_id), false) then
		return true;
	end if;

	v_ls := private.tdc_league_season_of_match(p_match_id);
	if v_ls is not null then
		return coalesce(private.tdc_can_run_league(v_ls), false);
	end if;

	-- A social team match: whoever made it (20261213130000).
	if private.tdc_social_team_match(p_match_id) then
		return private.tdc_runs_team_match(p_match_id);
	end if;

	return private.tdc_my_player_on_match(p_match_id) is not null
		-- or whoever made it without playing in it (20261213120000)
		or private.tdc_made_match(p_match_id);
end;
$function$;

-- ── 4. One signature ──

CREATE OR REPLACE FUNCTION public.tdc_submit_card(p_match_id uuid, p_side text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me     uuid;
	v_match  public.tbl_matches%rowtype;
	v_state  text;
	v_frames integer;
	v_team   boolean;
	v_side   text;
	v_tournament uuid;
	v_draw_error text;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select * into v_match from public.tbl_matches where id = p_match_id;
	if v_match.id is null then raise exception 'TDC (Error): match % not found.', p_match_id; end if;

	if not private.tdc_can_edit_match(p_match_id) then
		raise exception 'Only the players in this match, venue staff, or the people running its competition can submit its scorecard.';
	end if;

	-- In a team match a captain signs for their own side, and signing is
	-- captain-only: a player may record their own frame but not put the
	-- team's name to the night. The league director may sign for either, and
	-- has to say which.
	v_team := v_match.home_side_kind = 'team' and v_match.away_side_kind = 'team';
	if v_team then
		v_side := coalesce(p_side, private.tdc_league_match_side(p_match_id));
		if v_side is null then
			raise exception 'Only a captain signs a team card. Say which side if you are running it.';
		end if;
		if v_side not in ('home', 'away') then
			raise exception 'TDC (Error): side must be home or away, not "%".', v_side;
		end if;
		if not private.tdc_can_set_lineup(p_match_id, v_side) then
			raise exception 'Only that team''s captain, or whoever runs the match, can sign its card.';
		end if;
	elsif p_side is not null then
		raise exception 'TDC (Error): only a team match has sides to submit for.';
	end if;

	-- The event records who pressed it, so a coordinator submitting on behalf
	-- of two walk-ins is attributed to the coordinator rather than to nobody.
	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile for this account.';
	end if;

	select count(*) into v_frames from public.tbl_frames where match_id = p_match_id;
	if v_frames = 0 then
		raise exception 'There is nothing to submit yet — no frames have been played.';
	end if;

	v_state := private.tdc_card_state(p_match_id)->>'state';
	-- 'awaiting' on a team card means the other side has signed and this one
	-- has not, which is exactly when this side needs to sign. Only a signature
	-- already standing against this very card is refused.
	if v_state = 'awaiting' and not v_team then
		raise exception 'This scorecard has already been submitted and is waiting on the other player.';
	end if;
	if v_team and exists (
		select 1 from public.tbl_match_events
		where match_id = p_match_id and kind = 'submitted' and side = v_side
			and card_version = v_match.card_version
	) or coalesce((private.tdc_card_state(p_match_id)->'sides'->v_side->>'current')::boolean, false) then
		raise exception 'You have already signed this card as it stands.';
	end if;
	if v_state = 'agreed' then
		raise exception 'This scorecard has already been agreed.';
	end if;
	if v_state = 'approved' then
		raise exception 'This result has already been published.';
	end if;

	-- Signing says this is the final card, so a seat still empty is now a
	-- walkover. Before the signature, so the version signed includes them.
	if v_team and private.tdc_settle_empty_seats(p_match_id) > 0 then
		select card_version into v_match.card_version from public.tbl_matches where id = p_match_id;
	end if;

	-- The card's fingerprint with the signature, so an edit undone later
	-- brings it back (private.tdc_card_state). Singles leaves it unused.
	-- And what it was signed as: whoever runs the league signs as the league
	-- director, their own team's side included (UV, 29 Oct); anybody else
	-- who may sign is that side's captain.
	insert into public.tbl_match_events (match_id, player_id, kind, card_version, side, card_fingerprint, signed_as)
	values (p_match_id, v_me, 'submitted', v_match.card_version, v_side,
		case when v_team then private.tdc_card_fingerprint(p_match_id) end,
		case when v_team then case
			when private.tdc_runs_team_match(p_match_id) then 'director'
			else 'captain' end end);

	-- A social team match needs no approval, as a 1 : 1 needs none: the one
	-- signature is both teams' (20261213130000).
	if v_team and private.tdc_social_team_match(p_match_id)
		and coalesce(v_match.rules->>'approval_mode', 'none') = 'none' then
		insert into public.tbl_match_events (match_id, player_id, kind, card_version, side, card_fingerprint, signed_as, note)
		values (p_match_id, v_me, 'submitted', v_match.card_version, case v_side when 'home' then 'away' else 'home' end,
			private.tdc_card_fingerprint(p_match_id),
			case when private.tdc_runs_team_match(p_match_id) then 'director' else 'captain' end,
			'Settled on submission: this match was set to need no approval.');
	end if;

	-- Nobody has to sign this one. Submitting is the end of it. Never on a
	-- team card, which wants both captains however the approval mode is set.
	if not v_team and coalesce(v_match.rules->>'approval_mode', 'none') = 'none' then
		insert into public.tbl_match_events (match_id, player_id, kind, card_version, note)
		values (p_match_id, v_me, 'agreed', v_match.card_version,
			'Settled on submission: this match was set to need no approval.');
	end if;

	-- A team match is over when both captains have signed, not when the first
	-- one does. Marking it complete on one signature would close a night the
	-- other side has not seen.
	if not v_team or private.tdc_card_state(p_match_id)->>'state' = 'agreed' then
		update public.tbl_matches
		set status   = case when status in ('scheduled', 'in_progress') then 'complete' else status end,
			ended_at = coalesce(ended_at, now())
		where id = p_match_id;
	end if;

	-- A tournament result this submission published moves the draw on (UV,
	-- 2 Dec: "auto progress should push you through to next round"), as the
	-- director publishing it does, without waiting for the director's draw
	-- page to be open. Only on publishing, never on a frame edit, so a
	-- correction under way is never moved under the director (the 19 Oct
	-- reason tdc_resolve_draw is not a trigger). The tournament's own
	-- settings decide what moves: manual progression moves nobody.
	--
	-- The player submitting does not run the tournament, so the database acts
	-- for the director under the marker private.tdc_can_run_tournament
	-- already honours (tdc.draw_follow, 20261127175438). If moving the draw
	-- fails, the submission still stands and the failure is handed back as
	-- draw_error for the page to show; the director's draw page resolves it
	-- when next opened.
	select f.tournament_id into v_tournament
	from public.tbl_tournament_fixtures f
	where f.match_id = p_match_id
	limit 1;

	if v_tournament is not null and private.tdc_is_published(p_match_id) then
		begin
			perform set_config('tdc.draw_follow', v_tournament::text, true);
			perform public.tdc_resolve_draw(v_tournament);
			perform set_config('tdc.draw_follow', '', true);
		exception when others then
			perform set_config('tdc.draw_follow', '', true);
			v_draw_error := sqlerrm;
		end;
	end if;

	return private.tdc_card_state(p_match_id)
		|| case when v_draw_error is not null
			then jsonb_build_object('draw_error', v_draw_error) else '{}'::jsonb end;
end;
$function$;

-- ── 5. Found as a pair made for a match is ──
-- Everywhere that found a doubles player by the pair made for the match.

CREATE OR REPLACE FUNCTION private.tdc_side_of_player(p_match_id uuid, p_player_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select coalesce(
		(select case s.entity_id when m.home_entity_id then 'home' else 'away' end
			from public.tbl_matches m
			join public.tbl_members s on s.entity_id in (m.home_entity_id, m.away_entity_id)
			join public.tbl_entities pr on pr.id = s.entity_id and pr.kind in ('pair', 'team') and not pr.saved
			where m.id = p_match_id and s.player_id = p_player_id),
		(select case
				when m.home_side_kind = 'player' and m.home_player_id = p_player_id then 'home'
				when m.away_side_kind = 'player' and m.away_player_id = p_player_id then 'away'
			end
			from public.tbl_matches m where m.id = p_match_id)
	);
$function$;

CREATE OR REPLACE FUNCTION private.tdc_match_side_players(p_match_id uuid, p_side text)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select coalesce(
		(select array_agg(s.player_id order by s.seat)
			from public.tbl_matches m
			join public.tbl_entities pr
				on pr.id = case p_side when 'home' then m.home_entity_id when 'away' then m.away_entity_id end
				and pr.kind in ('pair', 'team') and not pr.saved
			join public.tbl_members s on s.entity_id = pr.id
			where m.id = p_match_id),
		(select array[case p_side when 'home' then m.home_player_id else m.away_player_id end]
			from public.tbl_matches m
			where m.id = p_match_id
				and case p_side when 'home' then m.home_side_kind else m.away_side_kind end = 'player')
	);
$function$;

CREATE OR REPLACE FUNCTION private.tdc_my_player_on_match(p_match_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select p.id
	from public.tbl_players p
	where p.user_id = (select auth.uid())
		and (
			exists (select 1 from public.tbl_matches m
				where m.id = p_match_id and p.id in (m.home_player_id, m.away_player_id))
			-- Doubles (20261119124608): any seat of either side, before a
			-- frame is played as well as after.
			or exists (select 1 from public.tbl_matches m
				join public.tbl_members s on s.entity_id in (m.home_entity_id, m.away_entity_id)
				join public.tbl_entities pr on pr.id = s.entity_id and pr.kind in ('pair', 'team') and not pr.saved
				where m.id = p_match_id and s.player_id = p.id)
			or exists (select 1 from public.tbl_frames f
				join public.tbl_frame_participants fp on fp.frame_id = f.id
				where f.match_id = p_match_id and fp.player_id = p.id)
		);
$function$;

CREATE OR REPLACE FUNCTION public.tdc_my_matches(p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, played_at timestamp with time zone, status text, sanctioned boolean, my_side text, opponent text, my_frames integer, their_frames integer, frames_played integer, win_condition text, target integer, discipline text, card_state jsonb, needs_me boolean, refereeing boolean, team_match boolean, card_role text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with me as (
		select p.id from public.tbl_players p where p.user_id = (select auth.uid())
	),
	mine as (
		select m.id as match_id,
			case when m.home_player_id = (select id from me) then 'home' else 'away' end as side
		from public.tbl_matches m
		where (select id from me) is not null
			and ((select id from me) in (m.home_player_id, m.away_player_id))
		-- Doubles (20261119124608): any seat, before a frame is played too.
		union
		select m.id, case s.entity_id when m.home_entity_id then 'home' else 'away' end
		from public.tbl_members s
		join public.tbl_entities pr on pr.id = s.entity_id and pr.kind in ('pair', 'team') and not pr.saved
		join public.tbl_matches m on s.entity_id in (m.home_entity_id, m.away_entity_id)
		where s.player_id = (select id from me)
		union
		select f.match_id, fp.side
		from public.tbl_frame_participants fp
		join public.tbl_frames f on f.id = fp.frame_id
		where fp.player_id = (select id from me)
		-- Match referee (20261024162559).
		union
		select m.id, 'ref'
		from public.tbl_matches m
		where (select id from me) is not null
			and m.referee_player_id = (select id from me)
	),
	one_side as (
		-- Match referee (20261024162559): a referee reads the score home first.
		select match_id,
			case when min(side) = 'ref' then 'home' else min(side) end as side,
			min(side) = 'ref' as refereeing
		from mine group by match_id
	),
	-- A team match's role for the caller (20261029140544).
	roles as (
		select s.match_id,
			case
				when private.tdc_can_run_league(private.tdc_league_season_of_match(s.match_id)) then 'director'
				when private.tdc_league_match_side(s.match_id) is not null then 'captain'
			end as card_role,
			private.tdc_league_match_side(s.match_id) as captain_side
		from one_side s
		join public.tbl_matches m on m.id = s.match_id
		where m.home_side_kind = 'team' and m.away_side_kind = 'team'
	)
	select
		m.id,
		coalesce(m.started_at, m.scheduled_at, m.created_at),
		m.status,
		m.sanctioned,
		s.side,
		case
			-- Match referee (20261024162559).
			-- Doubles (20261119124608): "Alice & Bob" in place of seat 1's name.
			when s.refereeing then
				(case when m.home_side_kind = 'team' then coalesce(ht.name, 'Team') else coalesce(private.tdc_doubles_side_name(m.id, 'home'), hp.display_name, 'TDC (Error)') end)
				|| ' : '
				|| (case when m.away_side_kind = 'team' then coalesce(awt.name, 'Team') else coalesce(private.tdc_doubles_side_name(m.id, 'away'), ap.display_name, 'TDC (Error)') end)
			when s.side = 'home' then
				case when m.away_side_kind = 'team' then coalesce(awt.name, 'Team') else coalesce(private.tdc_doubles_side_name(m.id, 'away'), ap.display_name, 'TDC (Error)') end
			else
				case when m.home_side_kind = 'team' then coalesce(ht.name, 'Team') else coalesce(private.tdc_doubles_side_name(m.id, 'home'), hp.display_name, 'TDC (Error)') end
		end,
		(select case when s.side = 'home' then ms.home_score else ms.away_score end from private.tdc_match_score(m.id) ms)::integer,
		(select case when s.side = 'home' then ms.away_score else ms.home_score end from private.tdc_match_score(m.id) ms)::integer,
		(select count(*) from public.tbl_frames f where f.match_id = m.id)::integer,
		m.rules->>'win_condition_type',
		(m.rules->>'win_condition_target')::integer,
		m.rules->>'discipline',
		private.tdc_card_state(m.id),
		-- Somebody else submitted and is waiting on me.
		case
			-- A team card (20261029140544): a signature this person gives.
			when r.match_id is not null then
				coalesce(private.tdc_card_state(m.id)->>'state' = 'awaiting'
					and (r.card_role = 'director'
						or private.tdc_card_state(m.id)->>'waiting_on' in (r.captain_side, 'both')), false)
			else
		(not s.refereeing
			and private.tdc_card_state(m.id)->>'state' = 'awaiting'
			and (private.tdc_card_state(m.id)->>'submitted_by')::uuid
				is distinct from (select id from me)
			-- Doubles (20261119124608): nor my partner; the other side answers.
			and private.tdc_side_of_player(m.id, (private.tdc_card_state(m.id)->>'submitted_by')::uuid)
				is distinct from s.side)
		end,
		s.refereeing,
		r.match_id is not null,
		r.card_role
	from one_side s
	join public.tbl_matches m on m.id = s.match_id
	left join public.tbl_players hp on hp.id = m.home_player_id
	left join public.tbl_players ap on ap.id = m.away_player_id
	left join lateral private.tdc_team_of(m.home_team_id) ht on true
	left join lateral private.tdc_team_of(m.away_team_id) awt on true
	left join roles r on r.match_id = m.id
	order by coalesce(m.started_at, m.scheduled_at, m.created_at) desc
	limit greatest(1, least(coalesce(p_limit, 50), 200));
$function$;

CREATE OR REPLACE FUNCTION public.tdc_my_active()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	with me as (
		select id from public.tbl_players where user_id = (select auth.uid())
	),
	active as (
		select m.* from public.tbl_matches m
		where m.status in ('scheduled', 'in_progress')
			-- A team night only while it is on the schedule (UV, 18 Nov).
			and (not (m.home_side_kind = 'team' and m.away_side_kind = 'team')
				or private.tdc_league_season_of_match(m.id) is not null
				-- a social one, which is on no schedule (20261213130000)
				or private.tdc_social_team_match(m.id))
	),
	mine as (
		select a.id as match_id,
			case when a.home_player_id = (select id from me) then 'home' else 'away' end as side
		from active a
		where (select id from me) in (a.home_player_id, a.away_player_id)
		-- Doubles (20261119124608): any seat, before a frame is played too.
		union
		select a.id, case s.entity_id when a.home_entity_id then 'home' else 'away' end
		from public.tbl_members s
		join public.tbl_entities pr on pr.id = s.entity_id and pr.kind in ('pair', 'team') and not pr.saved
		join active a on s.entity_id in (a.home_entity_id, a.away_entity_id)
		where s.player_id = (select id from me)
		union
		select a.id, fp.side
		from public.tbl_frame_participants fp
		join public.tbl_frames f on f.id = fp.frame_id
		join active a on a.id = f.match_id
		where fp.player_id = (select id from me)
		union
		select a.id, q.side
		from public.tbl_league_match_squad q
		join active a on a.id = q.match_id
		where q.player_id = (select id from me)
		union
		select a.id, case when e.team_id = a.home_team_id then 'home' else 'away' end
		from private.tdc_league_entrant((select id from me)) e
		join active a on e.team_id in (a.home_team_id, a.away_team_id)
		where e.status = 'active'
		union
		select a.id, 'ref'
		from active a
		where a.referee_player_id = (select id from me)
	),
	one_side as (
		-- As tdc_my_matches: a referee reads the score home first.
		select match_id,
			case when min(side) = 'ref' then 'home' else min(side) end as side,
			min(side) = 'ref' as refereeing
		from mine group by match_id
	),
	base as (
		select m.*, s.side, s.refereeing,
			m.home_side_kind = 'team' and m.away_side_kind = 'team' as team_match,
			coalesce(m.started_at, m.scheduled_at, m.created_at) as played_at,
			private.tdc_card_state(m.id) as card,
			case when m.home_side_kind = 'team' and m.away_side_kind = 'team'
				then private.tdc_league_match_side(m.id) end as captain_side,
			case when m.home_side_kind = 'team' and m.away_side_kind = 'team'
				then private.tdc_can_run_league(private.tdc_league_season_of_match(m.id))
				else false end as director
		from one_side s
		join public.tbl_matches m on m.id = s.match_id
	),
	flagged as (
		select r.*,
			coalesce(r.captain_side is not null and not private.tdc_social_team_match(r.id) and not exists (
				select 1 from public.tbl_league_match_sides ms
				where ms.match_id = r.id and ms.side = r.captain_side and ms.locked_at is not null
			), false) as set_lineup
		from base r
	),
	needs as (
		select f.*,
			case
				when f.team_match then
					f.set_lineup
					or coalesce(f.card->>'state' = 'awaiting'
						and (f.director or f.card->>'waiting_on' in (f.captain_side, 'both')), false)
				else
					coalesce(not f.refereeing
						and f.card->>'state' = 'awaiting'
						and (f.card->>'submitted_by')::uuid is distinct from (select id from me)
						-- Doubles (20261119124608): nor my partner; the other side answers.
						and private.tdc_side_of_player(f.id, (f.card->>'submitted_by')::uuid) is distinct from f.side, false)
			end as needs_me
		from flagged f
	)
	select jsonb_build_object(
		'matches', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', n.id,
				'status', n.status,
				'team_match', n.team_match,
				'opponent', case
					-- Doubles (20261119124608): "Alice & Bob" in place of seat 1's name.
					when n.refereeing then
						(case when n.home_side_kind = 'team' then coalesce(ht.name, 'Team') else coalesce(private.tdc_doubles_side_name(n.id, 'home'), hp.display_name, 'TDC (Error)') end)
						|| ' : '
						|| (case when n.away_side_kind = 'team' then coalesce(awt.name, 'Team') else coalesce(private.tdc_doubles_side_name(n.id, 'away'), ap.display_name, 'TDC (Error)') end)
					when n.side = 'home' then
						case when n.away_side_kind = 'team' then coalesce(awt.name, 'Team') else coalesce(private.tdc_doubles_side_name(n.id, 'away'), ap.display_name, 'TDC (Error)') end
					else
						case when n.home_side_kind = 'team' then coalesce(ht.name, 'Team') else coalesce(private.tdc_doubles_side_name(n.id, 'home'), hp.display_name, 'TDC (Error)') end
				end,
				'my_frames', (select case when n.side = 'home' then ms.home_score else ms.away_score end from private.tdc_match_score(n.id) ms),
				'their_frames', (select case when n.side = 'home' then ms.away_score else ms.home_score end from private.tdc_match_score(n.id) ms),
				'played_at', n.played_at,
				'win_condition', n.rules->>'win_condition_type',
				'target', (n.rules->>'win_condition_target')::integer,
				'card_state', n.card->>'state',
				'needs_me', n.needs_me,
				'set_lineup', n.set_lineup,
				'refereeing', n.refereeing
			)
			-- Needs you first, then what is being played, newest first, then
			-- what is to come, soonest first.
			order by n.needs_me desc, n.status = 'in_progress' desc,
				case when n.status = 'in_progress' then n.played_at end desc,
				n.played_at asc)
			from needs n
			left join public.tbl_players hp on hp.id = n.home_player_id
			left join public.tbl_players ap on ap.id = n.away_player_id
			left join lateral private.tdc_team_of(n.home_team_id) ht on true
			left join lateral private.tdc_team_of(n.away_team_id) awt on true
		), '[]'::jsonb),
		'leagues', coalesce((
			select jsonb_agg(jsonb_build_object(
				'league_season_id', l.league_season_id,
				'league_name', l.league_name,
				'season_name', l.season_name,
				'status', l.status,
				'i_run_it', l.i_run_it,
				'my_team_name', l.my_team_name,
				'i_captain', l.i_captain,
				'team_size', l.team_size,
				'my_status', l.my_status,
				'confirmed_at', l.confirmed_at
			) order by l.ordinality)
			from public.tdc_my_leagues(200) with ordinality as l
			where l.status <> 'finished'
				and (l.i_run_it or l.my_status is distinct from 'withdrawn')
		), '[]'::jsonb),
		'tournaments', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', t.id,
				'name', t.name,
				'status', t.status,
				'starts_at', t.starts_at,
				'entrants', t.entrants,
				'i_run_it', t.i_run_it,
				'poster_open', t.poster_open
			) order by t.ordinality)
			from public.tdc_my_tournaments(200) with ordinality as t
			where t.status in ('draft', 'open', 'ready', 'in_progress')
				and (t.i_run_it or exists (
					select 1 from public.tbl_entries e
					join public.tbl_entities x on x.id = e.entity_id
					where e.competition_id = t.id
						and coalesce(x.solo_player_id, x.id) = (select id from me)
						and e.status <> 'withdrawn'
				))
		), '[]'::jsonb)
	);
$function$;

CREATE OR REPLACE FUNCTION public.tdc_my_live_matches(p_league_season_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select coalesce((
		select jsonb_agg(x.j order by x.rank, x.at desc)
		from (
			select jsonb_build_object(
				'id', c.id,
				'team_match', c.team_match,
				'state', c.state,
				'opponent', case when c.team_match then coalesce(ot.name, 'Team')
					-- Doubles (20261119124608): "Carol & Dan".
					else coalesce(private.tdc_doubles_side_name(c.id, case when c.my_side = 'home' then 'away' else 'home' end),
						op.display_name, 'TDC (Error)') end,
				'opponent_kind', case when c.team_match then 'team' else 'player' end,
				'opponent_picture', case when c.team_match then ot.picture_path else op.avatar_path end,
				'my_frames', (select case when c.my_side = 'home' then ms.home_score else ms.away_score end from private.tdc_match_score(c.id) ms)::integer,
				'their_frames', (select case when c.my_side = 'home' then ms.away_score else ms.home_score end from private.tdc_match_score(c.id) ms)::integer,
				'competition', coalesce(
					(select l.name from public.tbl_competitions ls
						join public.tbl_series l on l.id = ls.series_id
						where ls.id = private.tdc_league_season_of_match(c.id)),
					(select t.name from public.tbl_competitions t
						where t.id = private.tdc_match_competition(c.id)))
			) as j,
			case when c.state = 'playing' then 0 else 1 end as rank,
			c.at
			from (
				-- A team night for a team I play for
				select m.id, true as team_match,
					case when m.home_team_id = e.team_id then 'home' else 'away' end as my_side,
					case when m.status = 'in_progress'
						or (select count(*) from public.tbl_league_match_sides sd
							where sd.match_id = m.id and sd.locked_at is not null) >= 2
						then 'playing' else 'lineups' end as state,
					coalesce(m.started_at, m.scheduled_at, m.created_at) as at,
					m.home_team_id, m.away_team_id, m.home_player_id, m.away_player_id
				from public.tbl_matches m
				join private.tdc_league_entrant((select p.id from public.tbl_players p where p.user_id = (select auth.uid()))) e
					on e.team_id in (m.home_team_id, m.away_team_id)
					and e.status = 'active'
				where m.home_side_kind = 'team' and m.away_side_kind = 'team'
					and m.status in ('scheduled', 'in_progress')
					-- Only while it is on the schedule (UV, 18 Nov).
					and private.tdc_league_season_of_match(m.id) is not null
				union all
				-- A singles match I am playing
				-- (or a doubles match, any seat: 20261119124608)
				select m.id, m.home_side_kind = 'team',
					private.tdc_side_of_player(m.id, me.id),
					'playing',
					coalesce(m.started_at, m.scheduled_at, m.created_at),
					m.home_team_id, m.away_team_id, m.home_player_id, m.away_player_id
				from public.tbl_matches m
				join public.tbl_players me on me.user_id = (select auth.uid())
					and private.tdc_side_of_player(m.id, me.id) is not null
				-- (or a social team match: 20261213130000)
				where ((m.home_side_kind = 'player' and m.away_side_kind = 'player') or private.tdc_social_team_match(m.id))
					and m.status = 'in_progress'
			) c
			left join lateral private.tdc_team_of(
				case when c.my_side = 'home' then c.away_team_id else c.home_team_id end) ot on true
			left join public.tbl_players op
				on op.id = case when c.my_side = 'home' then c.away_player_id else c.home_player_id end
			-- On a league's page, that league's nights only (UV, 18 Nov)
			where p_league_season_id is null
				or private.tdc_league_season_of_match(c.id) = p_league_season_id
			order by rank, c.at desc
			limit 3
		) x
	), '[]'::jsonb);
$function$;

CREATE OR REPLACE FUNCTION public.tdc_delete_match(p_match_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me      uuid;
	v_match   public.tbl_matches%rowtype;
	v_home    text;
	v_away    text;
	v_hs      integer;
	v_as      integer;
	v_frames  integer;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select * into v_match from public.tbl_matches where id = p_match_id;
	if v_match.id is null then raise exception 'TDC (Error): match % not found.', p_match_id; end if;

	if v_match.sanctioned then
		raise exception 'This match counts towards rankings and cannot be deleted. Ask the organiser.';
	end if;

	-- One place decides (audit A1, 24 Oct): the people running a tournament
	-- or league for a match on its fixtures, the players for a social one.
	if not private.tdc_can_delete_match(p_match_id) then
		if private.tdc_match_competition(p_match_id) is not null then
			raise exception 'This match is part of a tournament. Only the people running it can delete it.';
		elsif private.tdc_league_season_of_match(p_match_id) is not null then
			raise exception 'This match is part of a league. Only the people running it can delete it.';
		end if;
		raise exception 'Only the players in this match can delete it.';
	end if;

	v_me := private.tdc_me();

	-- Everything worth keeping, gathered while it still exists.
	-- Doubles (20261119124608): every seat, "UV & Sam". Singles: the one name.
	select string_agg(p.display_name, ' & ' order by x.ord) into v_home
	from unnest(private.tdc_match_side_players(p_match_id, 'home')) with ordinality as x(id, ord)
	join public.tbl_players p on p.id = x.id;
	select string_agg(p.display_name, ' & ' order by x.ord) into v_away
	from unnest(private.tdc_match_side_players(p_match_id, 'away')) with ordinality as x(id, ord)
	join public.tbl_players p on p.id = x.id;

	-- A team by its name (20261213130000)
	if v_match.home_side_kind = 'team' then
		select name into v_home from private.tdc_team_of(v_match.home_team_id);
		select name into v_away from private.tdc_team_of(v_match.away_team_id);
	end if;

	select count(*) filter (where status = 'complete' and winner_side = 'home'),
		count(*) filter (where status = 'complete' and winner_side = 'away'),
		count(*)
		into v_hs, v_as, v_frames
	from public.tbl_frames where match_id = p_match_id;

	insert into public.tbl_deleted_matches (match_id, deleted_by, home_player_id, away_player_id,
		home_entity_id, away_entity_id, home_players, away_players, summary)
	values (
		p_match_id, v_me, v_match.home_player_id, v_match.away_player_id,
		private.tdc_side_entity_of(v_match.home_player_id), private.tdc_side_entity_of(v_match.away_player_id),
		-- A doubles side's seats: the members of the pair made for the match.
		(select array_agg(s.player_id order by s.seat) from public.tbl_members s
			join public.tbl_entities pr on pr.id = s.entity_id and pr.kind in ('pair', 'team') and not pr.saved
			where pr.id = v_match.home_entity_id),
		(select array_agg(s.player_id order by s.seat) from public.tbl_members s
			join public.tbl_entities pr on pr.id = s.entity_id and pr.kind in ('pair', 'team') and not pr.saved
			where pr.id = v_match.away_entity_id),
		coalesce(v_home, 'Home') || ' ' || v_hs || ' – ' || coalesce(v_away, 'Away') || ' ' || v_as
			|| ', ' || v_frames || ' frame' || case when v_frames = 1 then '' else 's' end
	)
	on conflict (match_id) do nothing;

	perform set_config('tdc.card_unlock', 'on', true);
	delete from public.tbl_matches where id = p_match_id;
	perform set_config('tdc.card_unlock', 'off', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_team_roster(p_team_id uuid)
 RETURNS TABLE(player_id uuid, display_name text, is_captain boolean, status text, confirmed boolean, avatar_path text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- The captain, then the players in their seats where they have one, then by name
	select r.id, r.display_name, r.is_captain, r.status, r.confirmed, r.avatar_path from (
	select p.id, p.display_name, e.is_captain, coalesce(e.status, 'active') as status, e.confirmed_at is not null as confirmed, p.avatar_path, e.seat
	from public.tbl_members e
	join public.tbl_players p on p.id = e.player_id
	where e.entity_id = p_team_id
	union all
	-- A team of one: its player's entry.
	select p.id, p.display_name, true, case t.status when 'confirmed' then 'active' else t.status end,
		t.confirmed_at is not null, p.avatar_path, null
	from public.tbl_entries t
	join public.tbl_entities so on so.id = t.entity_id and so.kind = 'solo'
	join public.tbl_players p on p.id = so.solo_player_id
	where t.id = p_team_id
		and private.tdc_is_league_season(t.competition_id)
	) r
	order by r.is_captain desc, r.seat nulls last, r.display_name;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_update_match_settings(p_match_id uuid, p_rules jsonb, p_first_break_side text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_status   text;
	v_rules    jsonb;
	v_requires boolean;
	v_golden   boolean;
	v_reverse  boolean;
	v_breaks   integer;
	v_results  integer := 0;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select status, rules into v_status, v_rules from public.tbl_matches where id = p_match_id;
	if v_status is null then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;

	if not private.tdc_can_edit_match(p_match_id) then
		raise exception 'You are not on this match and cannot change its settings.';
	end if;

	if v_status = 'abandoned' then
		raise exception 'This match was abandoned. Its settings can no longer be changed.';
	end if;

	-- Agreed, approved or published (audit A2, 24 Oct). Checking "agreed"
	-- alone let a player change an approved tournament card's rules, which
	-- moved its card_version on and quietly unpublished the result.
	if private.tdc_card_is_locked(p_match_id) then
		if private.tdc_match_competition(p_match_id) is not null
			or private.tdc_league_season_of_match(p_match_id) is not null then
			raise exception 'This result is settled. It has to be sent back before the match can be changed.';
		end if;
		raise exception 'This scorecard is settled and final.';
	end if;

	-- In a tournament or league the rules are the director's. A player may
	-- still record who won the lag, which comes through here with the rules
	-- sent back unchanged (jsonb equality ignores key order).
	if p_rules is distinct from v_rules and not private.tdc_can_change_match(p_match_id) then
		if private.tdc_match_competition(p_match_id) is not null then
			raise exception 'Only the people running this tournament can change this match''s rules.';
		end if;
		raise exception 'Only the people running this league can change this match''s rules.';
	end if;

	-- A social team match plays everybody against everybody, whatever else changes
	if private.tdc_social_team_match(p_match_id) then
		p_rules := private.tdc_social_team_rules(p_rules, private.tdc_team_size(v_rules));
	end if;
	perform private.tdc_check_match_rules(p_rules);

	if p_first_break_side is not null and p_first_break_side not in ('home', 'away') then
		raise exception 'TDC (Error): first_break_side must be home or away, not "%".', p_first_break_side;
	end if;

	update public.tbl_matches
	set rules            = p_rules,
		(side_size, play) = (select s.side_size, s.play from private.tdc_match_shape(p_match_id, p_rules) s),
		first_break_side = coalesce(p_first_break_side, first_break_side),
		card_version     = card_version + 1
	where id = p_match_id;

	v_breaks := public.tdc_rederive_break_sides(p_match_id);

	v_requires := coalesce((p_rules->>'break_finish_requires_breaker')::boolean, true);
	v_golden   := coalesce((p_rules->>'golden_break_enabled')::boolean, true);
	v_reverse  := coalesce((p_rules->>'reverse_break_finish_enabled')::boolean, true);

	with repaired as (
		update public.tbl_frames f
		set result_event = 'win'
		where f.match_id = p_match_id
			and f.status = 'complete'
			and (
				(f.result_event in ('break_and_finish', 'golden_break')
					and (f.break_outcome is distinct from 'in'
						or (v_requires and f.winner_side is distinct from f.break_side)))
				or (f.result_event = 'golden_break' and not v_golden)
				or (f.result_event = 'reverse_break_and_finish'
					and (not v_reverse or f.winner_side = f.break_side or f.break_side is null))
			)
		returning 1
	)
	select count(*) into v_results from repaired;

	return jsonb_build_object('breaks_changed', v_breaks, 'results_downgraded', v_results);
end;
$function$;

-- ── 3. Making one, and changing who plays ──
-- The rules of a team match of n a side: everybody once against everybody, n
-- sessions of n frames (version 3's team_size; the cyclic rotation), settled by
-- one signature.
create function private.tdc_social_team_rules(p_rules jsonb, p_size integer) returns jsonb
language sql immutable set search_path = '' as $$
	select p_rules || jsonb_build_object('team_size', p_size, 'rotation', null,
		'win_condition_type', 'fixed_frames', 'win_condition_target', p_size * p_size,
		'lineup_cutoff_hours', 0, 'strict_frame_order', false, 'approval_mode', 'none');
$$;
revoke all on function private.tdc_social_team_rules(jsonb, integer) from public, anon, authenticated;

create function private.tdc_make_match_team(p_players uuid[], p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
	v_id uuid;
begin
	insert into public.tbl_entities (kind, saved, name, created_by)
	values ('team', false, p_name, (select auth.uid())) returning id into v_id;
	insert into public.tbl_members (player_id, entity_id, seat, is_captain)
	select p.id, v_id, p.ord, p.ord = 1 from unnest(p_players) with ordinality as p(id, ord);
	return v_id;
end;
$$;
revoke all on function private.tdc_make_match_team(uuid[], text) from public, anon, authenticated;

-- The frames of a social team match, from who is on its teams now: none until
-- both have the same number, two or more. Made again whenever that changes.
-- The match stays not started until its first frame is scored.
create function private.tdc_seat_team_match(p_match_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
	v_home uuid[] := private.tdc_match_side_players(p_match_id, 'home');
	v_away uuid[] := private.tdc_match_side_players(p_match_id, 'away');
	v_size integer := greatest(cardinality(coalesce(v_home, '{}')), cardinality(coalesce(v_away, '{}')), 2);
begin
	delete from public.tbl_frames where match_id = p_match_id;
	delete from public.tbl_league_match_sides where match_id = p_match_id;
	delete from public.tbl_league_match_order where match_id = p_match_id;
	delete from public.tbl_league_match_squad where match_id = p_match_id;
	update public.tbl_matches set side_size = v_size, rules = private.tdc_social_team_rules(rules, v_size) where id = p_match_id;

	if cardinality(coalesce(v_home, '{}')) < 2 or cardinality(v_home) <> cardinality(coalesce(v_away, '{}')) then
		return;
	end if;
	insert into public.tbl_league_match_squad (added_by, match_id, side, player_id)
	select (select auth.uid()), p_match_id, 'home', x from unnest(v_home) x
	union all select (select auth.uid()), p_match_id, 'away', x from unnest(v_away) x;
	insert into public.tbl_league_match_order (set_by, match_id, side, lineup_slot, player_id)
	select (select auth.uid()), p_match_id, 'home', o, x from unnest(v_home) with ordinality t(x, o)
	union all select (select auth.uid()), p_match_id, 'away', o, x from unnest(v_away) with ordinality t(x, o);
	insert into public.tbl_league_match_sides (match_id, side, locked_at, locked_by)
	values (p_match_id, 'home', now(), (select auth.uid())), (p_match_id, 'away', now(), (select auth.uid()));
	perform private.tdc_materialise_lineup_frames(p_match_id);
	-- Nobody entered these, so no referee's rank holds them against a player
	delete from public.tbl_frame_edit where match_id = p_match_id;
	update public.tbl_matches set status = 'scheduled', started_at = null where id = p_match_id;
end;
$$;
revoke all on function private.tdc_seat_team_match(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.tdc_check_match_sides(p_home uuid[], p_away uuid[], p_type text, p_venue_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_size integer;
	v_all  uuid[] := coalesce(p_home, '{}') || coalesce(p_away, '{}');
begin
	-- A team: one to seven a side, its places filled on the scorecard, so the two
	-- need not be level yet (20261213130000). Everybody has an account.
	if p_type = 'team' then
		if array_position(v_all, null) is not null or cardinality(v_all) = 0
			or cardinality(coalesce(p_home, '{}')) > 7 or cardinality(coalesce(p_away, '{}')) > 7 then
			raise exception 'A team match has up to seven players a side, and at least one to start with.';
		end if;
		if (select count(distinct x) from unnest(v_all) x) <> cardinality(v_all) then
			raise exception 'A player can only be on one of the teams, once.';
		end if;
		if (select count(*) from public.tbl_players where id = any (v_all) and user_id is not null) <> cardinality(v_all) then
			raise exception 'Everybody in a team match needs an account.';
		end if;
		return;
	end if;

	v_size := case p_type when 'singles' then 1 when 'doubles' then 2 when 'scotch_doubles' then 2 end;
	if v_size is null then
		raise exception 'TDC (Error): there is no type of match "%".', coalesce(p_type, 'none');
	end if;
	if array_position(v_all, null) is not null
		or cardinality(coalesce(p_home, '{}')) <> v_size or cardinality(coalesce(p_away, '{}')) <> v_size then
		raise exception 'Every seat needs a player.';
	end if;
	if (select count(distinct x) from unnest(v_all) x) <> cardinality(v_all) then
		raise exception 'A player can only take one seat in a match.';
	end if;
	if (select count(*) from public.tbl_players where id = any (v_all)) <> cardinality(v_all) then
		raise exception 'TDC (Error): one of the players chosen no longer exists.';
	end if;
	-- A walk-in or guest has nobody who can confirm or dispute the result.
	if exists (select 1 from public.tbl_players where id = any (v_all) and user_id is null)
		and (p_venue_id is null
			or not coalesce(private.tdc_has_venue_role(p_venue_id, array['owner', 'admin', 'staff']), false)) then
		raise exception 'Only club staff can start a match with a walk-in or guest.';
	end if;
end;
$function$;

drop function public.tdc_start_match(uuid[], uuid[], text, jsonb, text, uuid);

CREATE OR REPLACE FUNCTION public.tdc_start_match(p_home uuid[], p_away uuid[], p_type text, p_rules jsonb, p_first_break_side text DEFAULT NULL::text, p_venue_id uuid DEFAULT NULL::uuid, p_home_name text DEFAULT NULL::text, p_away_name text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me uuid := private.tdc_me();
	v_id uuid;
	v_home uuid;
	v_away uuid;
begin
	if v_me is null then
		raise exception 'Sign in to start a match.';
	end if;
	perform private.tdc_check_match_sides(p_home, p_away, p_type, p_venue_id);
	perform private.tdc_check_match_rules(p_rules);
	if p_first_break_side is not null and p_first_break_side not in ('home', 'away') then
		raise exception 'TDC (Error): first_break_side must be home or away, not "%".', p_first_break_side;
	end if;

	if p_type = 'team' then
		v_home := private.tdc_make_match_team(coalesce(p_home, '{}'), private.tdc_match_team_name(p_home_name, 'Home'));
		v_away := private.tdc_make_match_team(coalesce(p_away, '{}'), private.tdc_match_team_name(p_away_name, 'Away'));
		insert into public.tbl_matches (
			created_by, venue_id,
			home_side_kind, home_team_id, away_side_kind, away_team_id,
			home_entity_id, away_entity_id, side_size, play,
			rules, status, referee_player_id
		)
		values (
			(select auth.uid()), p_venue_id, 'team', v_home, 'team', v_away, v_home, v_away, 2, 'frame_by_frame',
			private.tdc_social_team_rules(p_rules, 2), 'scheduled',
			case when not (v_me = any (p_home || p_away)) then v_me end
		)
		returning id into v_id;
		perform private.tdc_seat_team_match(v_id);
		return v_id;
	end if;

	insert into public.tbl_matches (
		created_by, venue_id,
		home_side_kind, home_player_id, away_side_kind, away_player_id,
		home_entity_id, away_entity_id, side_size, play, scotch,
		first_break_side, rules, status, referee_player_id
	)
	values (
		(select auth.uid()), p_venue_id,
		'player', p_home[1], 'player', p_away[1],
		private.tdc_make_match_side(p_home), private.tdc_make_match_side(p_away), cardinality(p_home),
		case when p_type = 'singles' then 'singles' else 'together' end, p_type = 'scotch_doubles',
		p_first_break_side, p_rules, 'scheduled',
		case when not (v_me = any (p_home || p_away)) then v_me end
	)
	returning id into v_id;
	return v_id;
end;
$function$;

drop function public.tdc_set_match_sides(uuid, uuid[], uuid[], text);

CREATE OR REPLACE FUNCTION public.tdc_set_match_sides(p_match_id uuid, p_home uuid[], p_away uuid[], p_type text, p_home_name text DEFAULT NULL::text, p_away_name text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_m     public.tbl_matches%rowtype;
	v_me    uuid := private.tdc_me();
	v_maker uuid;
	v_was   uuid[];
	v_now   uuid[] := coalesce(p_home, '{}') || coalesce(p_away, '{}');
	v_home  uuid;
	v_away  uuid;
	v_ref   uuid;
begin
	if v_me is null then
		raise exception 'TDC (Error): not signed in.';
	end if;
	select * into v_m from public.tbl_matches where id = p_match_id for update;
	if v_m.id is null then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;
	if v_m.competition_id is not null or exists (select 1 from public.tbl_fixtures where match_id = p_match_id) then
		raise exception 'Who plays this match is set by whoever runs its tournament or league.';
	end if;
	if not private.tdc_can_change_match(p_match_id) then
		raise exception 'You are not on this match and cannot change who plays.';
	end if;
	if v_m.status = 'abandoned' or private.tdc_card_is_locked(p_match_id) then
		raise exception 'This match is finished. Who played it can no longer be changed.';
	end if;
	if (p_type = 'team') <> (v_m.home_side_kind = 'team') then
		raise exception 'A team match stays a team match, and a 1 : 1 match is never one. Start a new match instead.';
	end if;
	-- A team match's frames are there from the start, so only one played counts
	if exists (select 1 from public.tbl_frames where match_id = p_match_id and (p_type <> 'team' or status <> 'pending')) then
		raise exception 'A frame has been scored, so who plays can no longer be changed. Undo it first.';
	end if;
	perform private.tdc_check_match_sides(p_home, p_away, p_type, v_m.venue_id);

	v_was  := private.tdc_match_side_players(p_match_id, 'home') || private.tdc_match_side_players(p_match_id, 'away');
	select id into v_maker from public.tbl_players where user_id = v_m.created_by;
	v_ref  := case when v_m.referee_player_id = any (v_now) then null else v_m.referee_player_id end;
	if v_ref is null and v_maker is not null and not (v_maker = any (v_now)) then
		v_ref := v_maker;
	end if;

	if p_type = 'team' then
		update public.tbl_entities set name = private.tdc_match_team_name(p_home_name, name) where id = v_m.home_entity_id;
		update public.tbl_entities set name = private.tdc_match_team_name(p_away_name, name) where id = v_m.away_entity_id;
		delete from public.tbl_members where entity_id in (v_m.home_entity_id, v_m.away_entity_id);
		insert into public.tbl_members (player_id, entity_id, seat, is_captain)
		select x, v_m.home_entity_id, o, o = 1 from unnest(p_home) with ordinality t(x, o)
		union all select x, v_m.away_entity_id, o, o = 1 from unnest(p_away) with ordinality t(x, o);
		perform private.tdc_seat_team_match(p_match_id);
		update public.tbl_matches set referee_player_id = v_ref, card_version = card_version + 1 where id = p_match_id;
	else
	v_home := private.tdc_make_match_side(p_home);
	v_away := private.tdc_make_match_side(p_away);

	update public.tbl_matches
	set home_player_id = p_home[1], away_player_id = p_away[1],
		home_entity_id = v_home, away_entity_id = v_away,
		side_size = cardinality(p_home),
		play = case when p_type = 'singles' then 'singles' else 'together' end,
		scotch = p_type = 'scotch_doubles',
		referee_player_id = v_ref,
		card_version = card_version + 1
	where id = p_match_id;

	-- The pairs it was made with, now nobody's
	delete from public.tbl_entities e
	where e.id in (v_m.home_entity_id, v_m.away_entity_id) and not e.saved
		and e.id not in (v_home, v_away);
	end if;

	perform private.tdc_notify(p.id, 'match', 'match_added', 'You are in a match',
		coalesce((select display_name from public.tbl_players where id = v_me), 'TDC (No name)') || ' put you in a match. Open it to see who you are playing.',
		'/match/?m=' || p_match_id, p_match_id, null, v_me)
	from unnest(v_now) p(id)
	where not (p.id = any (v_was));
end;
$function$;

create function private.tdc_match_team_name(p_name text, p_else text) returns text
language plpgsql immutable set search_path = '' as $$
begin
	if coalesce(trim(p_name), '') = '' then return p_else; end if;
	if char_length(trim(p_name)) not between 2 and 80 then
		raise exception 'A team''s name is 2 to 80 letters.';
	end if;
	return trim(p_name);
end;
$$;
revoke all on function private.tdc_match_team_name(text, text) from public, anon, authenticated;

revoke all on function public.tdc_start_match(uuid[], uuid[], text, jsonb, text, uuid, text, text) from public, anon;
grant execute on function public.tdc_start_match(uuid[], uuid[], text, jsonb, text, uuid, text, text) to authenticated;
revoke all on function public.tdc_set_match_sides(uuid, uuid[], uuid[], text, text, text) from public, anon;
grant execute on function public.tdc_set_match_sides(uuid, uuid[], uuid[], text, text, text) to authenticated;

-- ── The card's two teams ──
-- One read for a league's, a tournament's and a social match's, where the page
-- read tbl_teams.
create function public.tdc_match_teams(p_match_id uuid)
returns table (side text, team_id uuid, name text, picture_path text, league_season_id uuid, tournament_id uuid, social boolean)
language sql stable security definer set search_path = '' as $$
	select s.side, t.id, t.name, t.picture_path,
		private.tdc_league_season_of_match(m.id), private.tdc_match_competition(m.id), private.tdc_social_team_match(m.id)
	from public.tbl_matches m
	cross join lateral (values ('home', m.home_team_id), ('away', m.away_team_id)) s(side, id)
	join lateral private.tdc_team_of(s.id) t on true
	where m.id = p_match_id and (select auth.uid()) is not null;
$$;
revoke all on function public.tdc_match_teams(uuid) from public, anon;
grant execute on function public.tdc_match_teams(uuid) to authenticated;
