-- The tournament's short link opens the tournament page, and an official
-- cannot be added to a tournament not saved yet (UV, 6 Dec, before a director
-- tests /competition/).
--
-- tdc_resolve_short_code (latest in 20261203115704): a T-<code> now opens
-- /competition/?c=<id> for everybody. It used to send whoever ran or was
-- entered in the tournament to /tournaments/bracket/?t=, everyone else to
-- /tournaments/poster/?t=, and refuse the link with poster_not_shared when the
-- poster was hidden. The banner's QR is /T-<code>, so players who scanned it
-- landed on the old poster. The page decides who may see it (signed out, a
-- tournament not visible to the public asks for a sign-in), so the poster
-- check goes, and with it the check of who is part of it and the three
-- variables only those used. A match inside it (T-<code>-7) and every other
-- kind of link are unchanged.
--
-- tdc_add_competition_role (latest in 20261203164828): a null tournament is
-- refused first, in words the page shows. On /competition/ with no ?c=, Add
-- called it with a null tournament; private.tdc_can_run_tournament gives the
-- site owner rank 100 even then, so the insert ran and the user saw the raw
-- tbl_competition_roles_belongs_to_one error.
--
-- Both are CREATE OR REPLACE with the same arguments, so their grants stay
-- (resolve: anon and authenticated; add role: authenticated).

CREATE OR REPLACE FUNCTION public.tdc_resolve_short_code(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_code text := upper(btrim(coalesce(p_code, '')));
	v_uid uuid := (select auth.uid());
	v_parts text[];
	v_kind text;
	v_id uuid;
	v_season uuid;
	v_match uuid;
begin
	-- Two names of 100 characters, a dash and a number.
	if length(v_code) > 210 then
		return jsonb_build_object('reason', 'invalid');
	end if;

	-- A social match: digits and nothing else.
	if v_code ~ '^[0-9]{1,15}$' then
		select m.id into v_match
			from public.tbl_matches m
			where m.short_number = v_code::bigint
				and not exists (select 1 from public.tbl_fixtures f where f.match_id = m.id);

		if v_match is null then
			return jsonb_build_object('reason', 'not_found');
		end if;
		return jsonb_build_object('path', '/match/?id=' || v_match);
	end if;

	-- A wallpaper (UV, 27 Nov): W- and its code, for anybody, signed in or not
	-- (a TV). Before the player names, which a W- code would otherwise look like.
	if v_code ~ '^W-[A-Z0-9]{2,8}$' then
		select w.id into v_id from public.tbl_wallpapers w where w.short_code = substr(v_code, 3);
		if v_id is null then
			return jsonb_build_object('reason', 'not_found');
		end if;
		return jsonb_build_object('path', '/sandbox/wallpaper/?w=' || v_id);
	end if;

	v_parts := regexp_match(v_code, '^([TL])-([A-Z0-9]{2,8})(?:-([0-9]{1,9}))?$');
	if v_parts is null then
		if v_code ~ '^[TL]-' or v_code !~ '^[A-Z]+(-[A-Z]+)+(-[0-9]{1,9})?$' then
			return jsonb_build_object('reason', 'invalid');
		end if;

		-- A player's name. Signed out the answer is the same found or not.
		if v_uid is null then
			return jsonb_build_object('reason', 'sign_in');
		end if;

		select p.id into v_id from public.tbl_players p where upper(p.short_code) = v_code;
		if v_id is null then
			return jsonb_build_object('reason', 'no_player');
		end if;
		return jsonb_build_object('path', '/players/?p=' || v_id);
	end if;

	v_kind := v_parts[1];

	if v_kind = 'T' then
		select t.id into v_id from public.tbl_competitions t where t.short_code = v_parts[2] and private.tdc_is_tournament(t.id);
	else
		select l.id into v_id from public.tbl_series l where l.short_code = v_parts[2] and l.called = 'league';
	end if;

	if v_id is null then
		return jsonb_build_object('reason', 'not_found');
	end if;

	-- A match inside it.
	if v_parts[3] is not null then
		if v_kind = 'T' then
			select f.match_id into v_match
				from public.tbl_fixtures f
				join public.tbl_stages st on st.id = f.stage_id
				where st.competition_id = v_id and f.match_number = v_parts[3]::int;
			if v_match is null then
				return jsonb_build_object('reason', 'no_such_match');
			end if;
			return jsonb_build_object('path', '/match/?id=' || v_match);
		end if;

		select f.match_id into v_match
			from public.tbl_fixtures f
			join public.tbl_stages st on st.id = f.stage_id
			join public.tbl_competitions s on s.id = st.competition_id
			where s.series_id = v_id and f.match_number = v_parts[3]::int
			limit 1;
		if v_match is null then
			return jsonb_build_object('reason', 'no_such_match');
		end if;
		return jsonb_build_object('path', '/leagues/card/?m=' || v_match);
	end if;

	-- The tournament page, for everybody (UV, 6 Dec): the page itself decides
	-- who may see what, so a hidden poster no longer turns the link away.
	if v_kind = 'T' then
		return jsonb_build_object('path', '/competition/?c=' || v_id);
	end if;

	-- A league opens its newest season.
	select s.id into v_season
		from public.tbl_competitions s
		where s.series_id = v_id
		order by s.created_at desc, s.id
		limit 1;

	if v_season is null then
		return jsonb_build_object('reason', 'no_season');
	end if;

	return jsonb_build_object('path', '/leagues/season/?s=' || v_season);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tdc_add_competition_role(p_tournament_id uuid, p_player_id uuid, p_role text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_id uuid;
begin
	-- A tournament not saved yet has no id (the tournament page's blank one).
	-- The site owner's rank is 100 even then, so the check below lets it by.
	if p_tournament_id is null then
		raise exception 'Save the tournament before adding its officials.';
	end if;

	if not private.tdc_can_run_tournament(p_tournament_id) then
		raise exception 'Only the people running this tournament can appoint its officials.';
	end if;

	if not exists (select 1 from public.tbl_competition_role_types where key = p_role) then
		raise exception 'TDC (Error): there is no role called %.', p_role;
	end if;

	if not exists (select 1 from public.tbl_players where id = p_player_id) then
		raise exception 'TDC (Error): no player with id %.', p_player_id;
	end if;

	insert into public.tbl_competition_roles (created_by, tournament_id, competition_id, player_id, role)
	values ((select auth.uid()), p_tournament_id, p_tournament_id, p_player_id, p_role)
	on conflict (tournament_id, player_id, role) do update set role = excluded.role
	returning id into v_id;

	return v_id;
end;
$function$
;
