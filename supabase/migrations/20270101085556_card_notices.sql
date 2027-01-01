-- notify-card asks the database (B7, FA9, FA16, FA25; docs/systems/notifications.md, its
-- notify-card section). Two new functions, nothing changed.
--
-- 1. tdc_card_notice_check, asked AS THE CALLER: did what the page says happen, and may
--    they tell anybody? The answer is the rule the act itself kept, never a new one
--    (CLAUDE.md §5 idea 4): the card's own event pressed by them (only the database
--    writes it, for somebody it let), the match they made, the match they deleted, or
--    tdc_set_match_time's own two checks for a time.
-- 2. tdc_card_notices, the SERVICE KEY only: the notices become rows, written by
--    private.tdc_notify like every other, so they are under the bell, the Matches switch
--    mutes their push (tdc_claim_pushes) and notify-push sends them. The words are the
--    edge function's; the caller never sends any. A repeat of the same event is written
--    once. Whoever did it is never told, except whoever set a time (UV, 1 Jan).

create function public.tdc_card_notice_check(p_match_id uuid, p_kind text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_me    public.tbl_players%rowtype;
	v_match public.tbl_matches%rowtype;
	v_gone  public.tbl_deleted_matches%rowtype;
	v_event public.tbl_match_events%rowtype;
	v_since timestamptz;
	v_s     record;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;
	select * into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me.id is null then
		raise exception 'TDC (Error): no player profile for this account.';
	end if;

	-- The page calls straight after the write. Anything older is not news.
	if p_kind = 'deleted' then
		select * into v_gone from public.tbl_deleted_matches where match_id = p_match_id;
		if v_gone.match_id is null or v_gone.deleted_by <> v_me.id then
			return jsonb_build_object('ok', false, 'reason', 'TDC (Error): you did not delete that match.');
		end if;
		if v_gone.deleted_at < now() - interval '15 minutes' then
			return jsonb_build_object('ok', false, 'reason', 'TDC (Error): that match was deleted too long ago to tell anybody now.');
		end if;
		return jsonb_build_object('ok', true, 'me', v_me.id, 'name', v_me.display_name, 'since', v_gone.deleted_at);
	end if;

	select * into v_match from public.tbl_matches where id = p_match_id;
	if v_match.id is null then
		return jsonb_build_object('ok', false, 'reason', 'TDC (Error): match not found.');
	end if;

	if p_kind = 'opponent_added' then
		if v_match.created_by is distinct from (select auth.uid()) then
			return jsonb_build_object('ok', false, 'reason', 'TDC (Error): you did not make that match.');
		end if;
		if v_match.created_at < now() - interval '15 minutes' then
			return jsonb_build_object('ok', false, 'reason', 'TDC (Error): that match was made too long ago to tell anybody now.');
		end if;
		v_since := v_match.created_at;

	elsif p_kind = 'time_set' then
		-- A time leaves no event, so the rule tdc_set_match_time keeps is asked
		-- again, and the same words within ten minutes are a repeat.
		if not (private.tdc_can_edit_match(p_match_id) and private.tdc_can_change_match(p_match_id)) then
			return jsonb_build_object('ok', false, 'reason', 'TDC (Error): you cannot change when that match is played.');
		end if;
		v_since := now() - interval '10 minutes';

	elsif p_kind in ('submitted', 'agreed', 'disputed', 'reopened') then
		-- The latest of its kind on the card, and pressed by the caller. A director
		-- or staff submitting for two players is on the event as themselves.
		select * into v_event
		from public.tbl_match_events
		where match_id = p_match_id and kind = p_kind
		order by created_at desc, id desc
		limit 1;
		if v_event.id is null or v_event.player_id <> v_me.id then
			return jsonb_build_object('ok', false, 'reason', 'TDC (Error): the card shows no such change by you.');
		end if;
		if v_event.created_at < now() - interval '15 minutes' then
			return jsonb_build_object('ok', false, 'reason', 'TDC (Error): that change to the card is too old to tell anybody now.');
		end if;
		v_since := v_event.created_at;

	else
		raise exception 'TDC (Error): unknown kind "%".', p_kind;
	end if;

	-- The score as counted (frames, or a director's entered score), and what the
	-- card now is: a submission may have published it (FA25). On a team card, the
	-- sides this press signed for (BACKLOG §3 row 6): one, or both where the match
	-- needs no approval (tdc_submit_card signs the other side in the same moment).
	select * into v_s from private.tdc_match_score(p_match_id);
	return jsonb_build_object(
		'ok', true,
		'me', v_me.id,
		'name', v_me.display_name,
		'since', v_since,
		'note', v_event.note,
		'card', private.tdc_card_state(p_match_id),
		'home_score', coalesce(v_s.home_score, 0),
		'away_score', coalesce(v_s.away_score, 0),
		'signed', (
			select coalesce(jsonb_agg(distinct e.side), '[]'::jsonb)
			from public.tbl_match_events e
			where p_kind = 'submitted'
				and e.match_id = p_match_id and e.kind = 'submitted'
				and e.player_id = v_me.id and e.card_version = v_event.card_version
				and e.created_at > v_event.created_at - interval '2 seconds'
				and e.side is not null));
end;
$$;

comment on function public.tdc_card_notice_check(uuid, text) is
	'notify-card asks, as the caller: did it happen, and may they tell anybody. The rule the act itself kept, never a new one.';

revoke execute on function public.tdc_card_notice_check(uuid, text) from public, anon;
grant execute on function public.tdc_card_notice_check(uuid, text) to authenticated;


create function public.tdc_card_notices(
	p_match_id   uuid,
	p_kind       text,
	p_actor      uuid,
	p_since      timestamptz,
	p_same_words boolean,
	p_notices    jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_n    jsonb;
	v_told integer := 0;
begin
	if p_kind not in ('match_added', 'match_time', 'card_submitted', 'card_agreed',
		'card_disputed', 'card_reopened', 'match_deleted') then
		raise exception 'TDC (Error): notify-card has no notice "%".', p_kind;
	end if;
	if p_since is null then
		raise exception 'TDC (Error): a notice needs the time it is about.';
	end if;
	if jsonb_typeof(p_notices) is distinct from 'array' then
		raise exception 'TDC (Error): the notices must be a list.';
	end if;

	-- Two calls at once about one match: one after the other, so the second sees
	-- the first's rows and is a repeat.
	perform pg_advisory_xact_lock(hashtext('tdc_card_notices:' || coalesce(p_match_id, p_actor)::text));

	for v_n in select value from jsonb_array_elements(p_notices) loop
		-- Told of this already: a row of the kind since the event, or for a time or
		-- a deleted match (no event, no match left to point at) the same words.
		if exists (
			select 1 from public.tbl_notifications t
			where t.player_id = (v_n->>'player_id')::uuid
				and t.kind = p_kind
				and t.match_id is not distinct from p_match_id
				and t.created_at >= p_since
				and (not p_same_words or t.body is not distinct from v_n->>'body')
		) then
			continue;
		end if;

		-- A walk-in is skipped by tdc_notify (null), and so is the actor themselves,
		-- except for a time: whoever set it is told too, as staff may have (UV, 1 Jan).
		if private.tdc_notify((v_n->>'player_id')::uuid, 'match', p_kind,
			v_n->>'title', v_n->>'body', v_n->>'link', p_match_id, null,
			case when p_kind = 'match_time' then null else p_actor end) is not null then
			v_told := v_told + 1;
		end if;
	end loop;

	return v_told;
end;
$$;

comment on function public.tdc_card_notices(uuid, text, uuid, timestamptz, boolean, jsonb) is
	'notify-card writes its notices as rows, with the service key only. The words are the edge function''s, never the caller''s.';

revoke execute on function public.tdc_card_notices(uuid, text, uuid, timestamptz, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.tdc_card_notices(uuid, text, uuid, timestamptz, boolean, jsonb) to service_role;
