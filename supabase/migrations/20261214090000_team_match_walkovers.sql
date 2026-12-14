-- A social team match's two teams need not be level (UV, 14 Dec: "we do not need
-- an even number of players in teams since we allow walk-overs").
--
-- private.tdc_seat_team_match made the frames only once both teams had the same
-- number, two or more. Now they come once each team has a player and one of them
-- two: as many places a side as the bigger team has. A place nobody is in is an
-- open frame with one player, and tdc_submit_card already makes each of those a
-- walkover before it signs (private.tdc_settle_empty_seats), as on a league night.
--
-- The text is 20261213130000's, its one condition changed. A match made before
-- this that is waiting on uneven teams gets its frames when who plays is next saved.
create or replace function private.tdc_seat_team_match(p_match_id uuid) returns void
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

	if cardinality(coalesce(v_home, '{}')) = 0 or cardinality(coalesce(v_away, '{}')) = 0
		or greatest(cardinality(v_home), cardinality(v_away)) < 2 then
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
