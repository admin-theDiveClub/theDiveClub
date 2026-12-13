-- The types of match, and a match somebody makes without playing in it (UV, 13 Dec;
-- docs/design/home-cue-sports.md §3 and §4).
--
--   UV: "1:1 matches can be made into a doubles match". Singles, Doubles or Scotch
--   Doubles is chosen as the match is made, and can be changed, with who plays, until
--   its first frame (tdc_set_match_sides).
--   UV: you taken out of a match you make keep "Everything: score, change the rules
--   and the time, delete it". You referee it, and tbl_matches.created_by is the record
--   of whose it is (private.tdc_made_match).
--
-- tdc_start_match is the one way a page starts a social match from now on.
-- tdc_create_match and tdc_create_team_match stay for a page still open from before.
--
-- Patched, not retyped, from their text as of 20261213110000: private.tdc_can_edit_match,
-- private.tdc_can_change_match, private.tdc_can_delete_match, public.tdc_reopen_card.

-- ─── Doubles or scotch doubles ───
-- Both are two pairs sharing the frames (play 'together'); in scotch doubles the
-- partners take alternate shots. Said on the match, as its play is.
alter table public.tbl_matches add column scotch boolean not null default false;
alter table public.tbl_matches add constraint tbl_matches_scotch_is_together
	check (not scotch or play = 'together');
comment on column public.tbl_matches.scotch is
	'Scotch doubles: partners take alternate shots. Only where play is together; false there is doubles (UV, 13 Dec).';

-- ─── Whose match it is, when they are not in it ───
create function private.tdc_made_match(p_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
	select exists (
		select 1 from public.tbl_matches m
		where m.id = p_match_id
			and m.created_by = (select auth.uid())
			and m.competition_id is null
	)
	and not exists (select 1 from public.tbl_fixtures x where x.match_id = p_match_id)
	and private.tdc_my_player_on_match(p_match_id) is null;
$$;
revoke execute on function private.tdc_made_match(uuid) from public, anon;
grant execute on function private.tdc_made_match(uuid) to authenticated;

create or replace function private.tdc_can_edit_match(p_match_id uuid)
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
						and e.is_captain and e.status = 'active'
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

create or replace function private.tdc_can_change_match(p_match_id uuid)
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

create or replace function private.tdc_can_delete_match(p_match_id uuid)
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

	return private.tdc_my_player_on_match(p_match_id) is not null
		-- or whoever made it without playing in it (20261213120000)
		or private.tdc_made_match(p_match_id);
end;
$function$;

create or replace function public.tdc_reopen_card(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me    uuid;
	v_match public.tbl_matches%rowtype;
	v_state jsonb;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select * into v_match from public.tbl_matches where id = p_match_id;
	if v_match.id is null then raise exception 'TDC (Error): match % not found.', p_match_id; end if;

	v_me := private.tdc_my_player_on_match(p_match_id);
	-- Whoever made the match without playing in it submits its card, so takes it
	-- back too (20261213120000).
	if v_me is null and private.tdc_made_match(p_match_id) then
		v_me := private.tdc_me();
	end if;
	if v_me is null then
		raise exception 'Only the players in this match can reopen its scorecard.';
	end if;

	if v_match.sanctioned then
		raise exception 'This match counts towards rankings. Ask the organiser to reopen it.';
	end if;

	v_state := private.tdc_card_state(p_match_id);

	-- Settled is final for the players (UV, 23 Oct). In a competition the
	-- people running it can send it back; in a social match nobody can.
	if v_state->>'state' in ('agreed', 'approved') then
		if private.tdc_match_competition(p_match_id) is not null
			or private.tdc_league_season_of_match(p_match_id) is not null then
			raise exception 'This result is settled. Ask whoever is running the competition to send it back.';
		end if;
		raise exception 'This scorecard is settled and can no longer be changed.';
	end if;

	-- What is left is withdrawing: only an unanswered card, only its submitter.
	if v_state->>'state' <> 'awaiting' then
		raise exception 'This scorecard has not been submitted, so there is nothing to take back.';
	end if;
	if (v_state->>'submitted_by')::uuid is distinct from v_me then
		raise exception 'You did not submit this scorecard. Say what is wrong with it instead.';
	end if;

	insert into public.tbl_match_events (match_id, player_id, kind, card_version)
	values (p_match_id, v_me, 'reopened', v_match.card_version);

	update public.tbl_matches
	set status = 'in_progress', ended_at = null
	where id = p_match_id;

	return private.tdc_card_state(p_match_id);
end;
$function$;

-- ─── The two sides, checked, and one side written ───
-- What every list of players has to pass, whoever asks. The type says how many a side.
create function private.tdc_check_match_sides(p_home uuid[], p_away uuid[], p_type text, p_venue_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_size integer;
	v_all  uuid[] := coalesce(p_home, '{}') || coalesce(p_away, '{}');
begin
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
$$;
revoke execute on function private.tdc_check_match_sides(uuid[], uuid[], text, uuid) from public, anon, authenticated;

-- One player is their own lasting entity; two are a pair made for the match, saved
-- false, its seats its members (docs/design/competitions.md §11.5).
create function private.tdc_make_match_side(p_players uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_id uuid;
begin
	if cardinality(p_players) = 1 then
		return private.tdc_side_entity_of(p_players[1]);
	end if;
	insert into public.tbl_entities (kind, saved) values ('pair', false) returning id into v_id;
	insert into public.tbl_members (player_id, entity_id, seat)
	select p.id, v_id, p.ord from unnest(p_players) with ordinality as p(id, ord);
	return v_id;
end;
$$;
revoke execute on function private.tdc_make_match_side(uuid[]) from public, anon, authenticated;

-- ─── Start a match ───
-- p_type: 'singles', 'doubles' or 'scotch_doubles'. The players a side in seat order;
-- you need not be among them, and then you referee it.
create function public.tdc_start_match(p_home uuid[], p_away uuid[], p_type text, p_rules jsonb,
	p_first_break_side text default null, p_venue_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_me uuid := private.tdc_me();
	v_id uuid;
begin
	if v_me is null then
		raise exception 'Sign in to start a match.';
	end if;
	perform private.tdc_check_match_sides(p_home, p_away, p_type, p_venue_id);
	perform private.tdc_check_match_rules(p_rules);
	if p_first_break_side is not null and p_first_break_side not in ('home', 'away') then
		raise exception 'TDC (Error): first_break_side must be home or away, not "%".', p_first_break_side;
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
$$;
revoke execute on function public.tdc_start_match(uuid[], uuid[], text, jsonb, text, uuid) from public, anon;
grant execute on function public.tdc_start_match(uuid[], uuid[], text, jsonb, text, uuid) to authenticated;

-- ─── Change who plays, and the type ───
-- A social match, until its first frame. Whoever may change its rules may
-- (private.tdc_can_change_match). Anybody newly in it is told. Whoever made it and
-- is taken out referees it where nobody else does; a referee put in to play stops
-- refereeing.
create function public.tdc_set_match_sides(p_match_id uuid, p_home uuid[], p_away uuid[], p_type text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
	if exists (select 1 from public.tbl_frames where match_id = p_match_id) then
		raise exception 'A frame has been scored, so who plays can no longer be changed. Undo it first.';
	end if;
	perform private.tdc_check_match_sides(p_home, p_away, p_type, v_m.venue_id);

	v_was  := private.tdc_match_side_players(p_match_id, 'home') || private.tdc_match_side_players(p_match_id, 'away');
	v_home := private.tdc_make_match_side(p_home);
	v_away := private.tdc_make_match_side(p_away);
	select id into v_maker from public.tbl_players where user_id = v_m.created_by;
	v_ref  := case when v_m.referee_player_id = any (v_now) then null else v_m.referee_player_id end;
	if v_ref is null and v_maker is not null and not (v_maker = any (v_now)) then
		v_ref := v_maker;
	end if;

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

	perform private.tdc_notify(p.id, 'match', 'match_added', 'You are in a match',
		coalesce((select display_name from public.tbl_players where id = v_me), 'TDC (No name)') || ' put you in a match. Open it to see who you are playing.',
		'/match/?m=' || p_match_id, p_match_id, null, v_me)
	from unnest(v_now) p(id)
	where not (p.id = any (v_was));
end;
$$;
revoke execute on function public.tdc_set_match_sides(uuid, uuid[], uuid[], text) from public, anon;
grant execute on function public.tdc_set_match_sides(uuid, uuid[], uuid[], text) to authenticated;
