-- The "Is this you?" asks waiting on 18 Dec, accepted for the players (UV, 18
-- Dec: "Where I have sent out requests to connect to player profiles, connect
-- them now and then let them start accepting from now onward"). Five asks, all
-- from the imported Seniors events: Rick Schoenlank, Alvin Naidoo, Julius
-- Chingore, Ketan Nydoo and Shane Pillay. Each passed every refusal of the merge
-- on production before this was written.
--
-- Done as the player's own yes does it (tdc_answer_connect): the walk-in record
-- is kept and the account moves onto it, the merge deletes the ask, and whoever
-- asked is told. An ask already answered by the time this runs is gone and is
-- left alone, so a decline stands. A merge that is refused stops the whole
-- migration and changes nothing. Asks made from now on wait for the player, as
-- before. On a fresh local database there are none, and this does nothing.
do $$
declare
	v_r       public.tbl_player_connect_requests%rowtype;
	v_walk_in text;
	v_account text;
	v_t       text;
	v_asker   uuid;
	v_user    uuid;
	v_keep    uuid;
begin
	for v_r in
		select r.*
		from public.tbl_player_connect_requests r
		where r.id in (
			'9d7a851a-cafe-4295-9b7f-321be93950d9',
			'e9e1e080-8686-4b40-9ce6-6bedb3fe189a',
			'10631731-cf76-42b6-9a8b-9b21feca6b0d',
			'0285eea0-9551-4e9e-b78e-48cddc544873',
			'3c9572e9-e586-4a48-ba5b-45eb22ea1224'
		)
		order by r.created_at
	loop
		select display_name into v_walk_in from public.tbl_players where id = v_r.walk_in_player_id;
		select display_name, user_id into v_account, v_user from public.tbl_players where id = v_r.account_player_id;
		select name into v_t from public.tbl_tournaments where id = v_r.tournament_id;
		select id into v_asker from public.tbl_players where user_id = v_r.asked_by;

		v_keep := private.tdc_merge_players(v_r.walk_in_player_id, v_r.account_player_id, v_user);

		perform private.tdc_notify(
			v_asker, 'tournament', 'connect_accepted',
			left('Connected: "' || v_walk_in || '" is ' || v_account, 120),
			'Connected for them: the walk-in in ' || v_t || ' is now their account, with its results.',
			'/tournaments/bracket/?t=' || v_r.tournament_id || '&tab=entrants',
			null, v_r.tournament_id, v_keep);

		raise notice 'Connected "%" to the account of %', v_walk_in, v_account;
	end loop;
end;
$$;
