-- A tournament match set to Open to dispute, then locked moves the draw on
-- when it is submitted (UV, 2 Dec; DECISIONS 2 Dec, "A tournament match locks
-- when it is won").
--
-- UV: "when we select open to dispute then locked for approval method, match
-- should lock automatically in the tournament (and auto progress should push
-- you through to next round). TD can then edit afterward to make corrections."
--
-- Submitting already publishes and locks such a card in a competition
-- (20261020120000). What was missing: the winner moved on only when the
-- director's draw page next resolved the draw. tdc_submit_card now resolves
-- the tournament's draw itself when its submission publishes the match.
-- The page half (match.js, finishIfOver) submits on the deciding frame
-- without asking, for a tournament match in this mode.
--
-- Patched from the text of a freshly reset database: two declarations and
-- the block before the return added; nothing else changed.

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
			raise exception 'Only a captain signs a team card. Say which side if you are running the league.';
		end if;
		if v_side not in ('home', 'away') then
			raise exception 'TDC (Error): side must be home or away, not "%".', v_side;
		end if;
		if not private.tdc_can_set_lineup(p_match_id, v_side) then
			raise exception 'Only that team''s captain, or the league director, can sign its card.';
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
			when coalesce(private.tdc_can_run_league(private.tdc_league_season_of_match(p_match_id)), false) then 'director'
			else 'captain' end end);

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
