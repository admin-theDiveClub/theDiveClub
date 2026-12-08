-- Linking a walk-in record to an account: an owner or admin, and only a
-- record tied to their venue (audit B4, 8 Dec).
--
-- tdc_staff_link_account let anybody on the staff of any venue attach any
-- walk-in record anywhere to any account: the venue sent was checked only for
-- the caller's own role, never against the record. The link moves the
-- record's matches, entries and credits onto the account and cannot be undone.
--
-- Now the caller is an owner or admin of the venue sent, and the walk-in
-- record is tied to that venue. "Tied" is Claude's reading, the audit says
-- only "walk-in tied to that venue": the record was made by somebody on the
-- venue's staff, or it is entered in a competition held there, or it has
-- played a match there, or it holds credits there. The audit's third part
-- (the account's owner confirms) is not built here.
--
-- tdc_staff_link_account is patched from the latest text (a freshly reset
-- database): the role check changed, one check added after it.

create or replace function private.tdc_walk_in_at_venue(p_player_id uuid, p_venue_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
	select
		-- made by somebody on the venue's staff
		exists (
			select 1 from public.tbl_players p
			join public.tbl_venue_staff s on s.user_id = p.created_by
			where p.id = p_player_id and s.venue_id = p_venue_id
		)
		-- entered in a competition held there
		or exists (
			select 1 from public.tbl_entities en
			join public.tbl_entries e on e.entity_id = en.id
			join public.tbl_competitions c on c.id = e.competition_id
			where en.solo_player_id = p_player_id
				and (c.venue_id = p_venue_id or exists (
					select 1 from public.tbl_competition_venues cv
					where cv.competition_id = c.id and cv.venue_id = p_venue_id))
		)
		-- played a match there
		or exists (
			select 1 from public.tbl_matches m
			where m.venue_id = p_venue_id
				and (m.home_player_id = p_player_id or m.away_player_id = p_player_id
					or exists (select 1 from public.tbl_match_side_players sp
						where sp.match_id = m.id and sp.player_id = p_player_id)
					or exists (select 1 from public.tbl_frames f
						join public.tbl_frame_participants fp on fp.frame_id = f.id
						where f.match_id = m.id and fp.player_id = p_player_id))
		)
		-- holds credits there
		or exists (
			select 1 from public.tbl_credit_ledger l
			where l.player_id = p_player_id and l.venue_id = p_venue_id
		);
$function$;

revoke execute on function private.tdc_walk_in_at_venue(uuid, uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tdc_staff_link_account(p_venue_id uuid, p_walk_in_player_id uuid, p_account_player_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_user_id        uuid := auth.uid();
	v_account_user   uuid;
begin
	if v_user_id is null then
		raise exception 'TDC (Error): not signed in.';
	end if;
	-- An owner or admin of the venue, never plain staff (audit B4, 8 Dec): the
	-- link hands a record's whole history and its credits to an account, and it
	-- cannot be undone.
	if not private.tdc_has_venue_role(p_venue_id, array['owner', 'admin']) then
		raise exception 'Only an owner or admin of this venue can link a walk-in record to an account.';
	end if;
	-- And only a record that is this venue's (private.tdc_walk_in_at_venue)
	if not private.tdc_walk_in_at_venue(p_walk_in_player_id, p_venue_id) then
		raise exception 'That walk-in record is not from this venue: nobody on its staff made it, and it has not played, entered a competition or held credits here. The venue it comes from can link it.';
	end if;

	select user_id into v_account_user from public.tbl_players where id = p_account_player_id;
	if v_account_user is null then
		raise exception 'The second player has no account. Choose the player record that signed up.';
	end if;
	if v_account_user = v_user_id then
		raise exception 'You can''t link a record to your own account. Please ask another staff member.';
	end if;

	return private.tdc_merge_players(p_walk_in_player_id, p_account_player_id, v_account_user);
end;
$function$;
