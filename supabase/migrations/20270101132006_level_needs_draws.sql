-- A level result is published only where draws are allowed (UV's answer, 1 Jan
-- 2027; FA10). The page offers Publish on a level score only then (11942d8b);
-- the database now refuses it too, with "This match can't end level: Draws
-- allowed is off. Correct the score or send the card back."
--
-- Draws allowed is read from the match's own rules, frozen onto it when it was
-- made (CLAUDE.md idea 2), round overrides included. A change to the event's
-- rules reaches every match not yet handed in (tdc_refreeze_*), so the two agree
-- wherever Publish is offered; where they differ the match's own rules decide,
-- as they decide everything else about a played match. Level is the score as
-- counted: frames, or a score set by hand (private.tdc_match_score).
--
-- The two ways whoever runs an event publishes, each patched from its latest text
-- (pg_get_functiondef on a freshly reset local copy), the guard alone added:
--   1. tdc_approve_card: a tournament's Publish, and a draft score published
--   2. tdc_set_match_override, saved to publish or as final: a singles league's
--      Publish, a score typed as final. A draft is left alone (it is not published
--      until approved), and so are the CueScore and snooker feed imports.
-- Players agreeing a card are left alone.

-- ── 1. public.tdc_approve_card ──
CREATE OR REPLACE FUNCTION public.tdc_approve_card(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_comp   uuid;
	v_match  public.tbl_matches%rowtype;
	v_me     uuid;
	v_frames integer;
begin
	select * into v_match from public.tbl_matches where id = p_match_id;
	if v_match.id is null then raise exception 'TDC (Error): match % not found.', p_match_id; end if;

	v_comp := private.tdc_match_competition(p_match_id);
	if v_comp is null then
		raise exception 'This match is not part of a competition, so there is nobody to approve it.';
	end if;
	if not private.tdc_can_run_tournament(v_comp) then
		raise exception 'Only the people running this competition can publish its results.';
	end if;

	select count(*) into v_frames from public.tbl_frames where match_id = p_match_id;
	if v_frames = 0 and not exists (
		select 1 from public.tbl_match_result_override o where o.match_id = p_match_id) then
		raise exception 'There is no result to publish yet: no frames, and no score set by hand.';
	end if;

	-- A level result is published only where draws are allowed (UV, 1 Jan;
	-- FA10): the match's own frozen rules say so (idea 2), and the score is
	-- the one counted, frames or a score set by hand (private.tdc_match_score).
	if not coalesce((v_match.rules->>'draws_allowed')::boolean, false)
		and exists (select 1 from private.tdc_match_score(p_match_id) s where s.home_score = s.away_score) then
		raise exception 'This match can''t end level: Draws allowed is off. Correct the score or send the card back.';
	end if;

	-- Already approved, rather than already published: in the modes where
	-- submitting publishes, the earlier check made approving impossible for
	-- exactly the matches the TD most wants to close.
	-- ...and not since taken back. A rejection newer than the approval is the
	-- coordinator withdrawing it, so the card is approvable again. Without
	-- this, sending a card back left it permanently unapprovable — a worse
	-- dead end than the one the rejection fix removed. Added 21 Oct.
	-- A draft score set by hand since is a new result to publish, so it does
	-- not count as approved already (20261127154848).
	if not exists (
		select 1 from public.tbl_match_result_override o
		where o.match_id = p_match_id and o.published_at is null
	) and exists (
		select 1 from public.tbl_match_events e
		where e.match_id = p_match_id and e.kind = 'approved'
			and e.card_version = v_match.card_version
			and not exists (
				select 1 from public.tbl_match_events r
				where r.match_id = p_match_id and r.kind = 'rejected'
					and r.card_version = v_match.card_version
					and (r.created_at, r.id) > (e.created_at, e.id)
			)
	) then
		raise exception 'This result has already been approved.';
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());

	insert into public.tbl_match_events (match_id, player_id, kind, card_version)
	values (p_match_id, v_me, 'approved', v_match.card_version);

	-- A draft score set by hand is published by approving it (20261127154848).
	update public.tbl_match_result_override
	set published_at = now()
	where match_id = p_match_id and published_at is null;

	update public.tbl_matches
	set status   = case when status in ('scheduled', 'in_progress') then 'complete' else status end,
		ended_at = coalesce(ended_at, now())
	where id = p_match_id;

	-- Both players: the result now counts. Added 20261022100000. Approving is
	-- the only publishing moment worth a message — in the modes where
	-- submitting publishes, the other player already hears about the
	-- submission through notify-card.
	declare
		v_s record;
	begin
		select * into v_s from private.tdc_match_score(p_match_id);

		perform private.tdc_notify(coalesce(v_match.home_player_id, v_match.home_entity_id), 'match', 'result_published',
			'Result published',
			coalesce(v_s.home_score, 0) || ' – ' || coalesce(v_s.away_score, 0)
				|| '. The result is final unless you raise an objection.',
			case when v_match.home_side_kind = 'team' then '/match/?m=' else '/match/?id=' end || p_match_id, p_match_id, null, v_me);

		perform private.tdc_notify(coalesce(v_match.away_player_id, v_match.away_entity_id), 'match', 'result_published',
			'Result published',
			coalesce(v_s.away_score, 0) || ' – ' || coalesce(v_s.home_score, 0)
				|| '. The result is final unless you raise an objection.',
			case when v_match.home_side_kind = 'team' then '/match/?m=' else '/match/?id=' end || p_match_id, p_match_id, null, v_me);
	end;

	return private.tdc_card_state(p_match_id);
end;
$function$;

-- ── 2. public.tdc_set_match_override ──
CREATE OR REPLACE FUNCTION public.tdc_set_match_override(p_match_id uuid, p_home_score integer, p_away_score integer, p_reason text, p_mode text DEFAULT 'publish'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_m    public.tbl_matches%rowtype;
	v_me   uuid;
	v_home integer;
	v_away integer;
begin
	select * into v_m from public.tbl_matches where id = p_match_id;
	if v_m.id is null then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;

	if not private.tdc_can_override_match(p_match_id) then
		raise exception 'Only the people running the competition this match belongs to can set its score.';
	end if;

	if nullif(trim(coalesce(p_reason, '')), '') is null or char_length(trim(p_reason)) < 3 then
		raise exception 'Setting a score by hand needs a reason.';
	end if;

	if p_home_score is null or p_away_score is null or p_home_score < 0 or p_away_score < 0 then
		raise exception 'TDC (Error): a score needs two numbers, neither of them negative.';
	end if;

	if p_mode is null or p_mode not in ('publish', 'draft', 'final') then
		raise exception 'TDC (Error): a score is saved to publish, as a draft or as final, not "%".', p_mode;
	end if;

	-- A level score is published only where draws are allowed (UV, 1 Jan;
	-- FA10), by the match's own frozen rules (idea 2). A draft waits for
	-- tdc_approve_card, which asks the same. A result read from CueScore or
	-- the snooker feed is what was played, so an import never stops here.
	if p_mode <> 'draft' and p_home_score = p_away_score
		and not coalesce((v_m.rules->>'draws_allowed')::boolean, false)
		and trim(p_reason) not in ('From CueScore', 'From SnookerAPI') then
		raise exception 'This match can''t end level: Draws allowed is off. Correct the score or send the card back.';
	end if;

	-- A draft re-opens the match (20261127195047, UV: "none of the matches
	-- are settled"): the card moves on a version, so an approval or a
	-- submission of the old one no longer stands and the card is not locked,
	-- and a match that had ended is open again (in progress if it has frames,
	-- else scheduled). Until then a score changed after Lock it left the card
	-- approved but the score unpublished: locked, its lag refused, and no
	-- Publish or Send back on the page.
	if p_mode = 'draft' then
		update public.tbl_matches
		set card_version = card_version + 1,
			status = case when status = 'complete' then
					case when exists (select 1 from public.tbl_frames fr where fr.match_id = p_match_id)
						then 'in_progress' else 'scheduled' end
				else status end,
			ended_at = case when status = 'complete' then null else ended_at end
		where id = p_match_id
		returning * into v_m;
	end if;

	select id into v_me from public.tbl_players where user_id = (select auth.uid());

	-- The score the card counts: frames, or sets where it is won on sets
	select c.home, c.away into v_home, v_away from private.tdc_counted_score(p_match_id) c;

	insert into public.tbl_match_result_override
		(match_id, home_score, away_score, reason, set_by, counted_home, counted_away, card_version, published_at)
	values
		(p_match_id, p_home_score, p_away_score, trim(p_reason), v_me, v_home, v_away, v_m.card_version,
			case when p_mode = 'draft' then null else now() end)
	on conflict (match_id) do update set
		home_score   = excluded.home_score,
		away_score   = excluded.away_score,
		reason       = excluded.reason,
		set_by       = excluded.set_by,
		set_at       = now(),
		counted_home = excluded.counted_home,
		counted_away = excluded.counted_away,
		card_version = excluded.card_version,
		published_at = excluded.published_at;

	-- Final: the director's whole result, so the match ends as approving it
	-- (tdc_approve_card) and moving a player through (tdc_move_through) end it.
	if p_mode = 'final' then
		update public.tbl_matches
		set status   = case when status in ('scheduled', 'in_progress') then 'complete' else status end,
			ended_at = coalesce(ended_at, now())
		where id = p_match_id;
	end if;
end;
$function$;
