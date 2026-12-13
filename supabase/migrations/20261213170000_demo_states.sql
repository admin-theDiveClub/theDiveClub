-- A demo that opens part of the way through (UV, 13 Dec; docs/design/
-- home-cue-sports.md §5, step 8): "demo on, options will include: Blank, Player
-- Management, Running the Event, Completed Event. In each state, we pre-fill the
-- scorecard with the appropriate amount of information".
--
--   public.tdc_demo_make makes a match, a tournament or a league as it stands at
--   one of the four, and returns its id. It refuses outside a demo
--   (20261213160000), so nothing it makes is ever kept. It writes nothing of its
--   own but the made-up players: each step is the site's own function, the same a
--   director's tap runs, so a demo can hold nothing the site would not allow.
--
-- The made-up players have accounts, as a league's and a team match's must. An
-- account is made and undone with the rest, so none of them can ever sign in.

create function private.tdc_demo_people(p_want integer)
returns uuid[] language plpgsql volatile security definer set search_path = '' as $$
declare
	v_names text[] := array['Ava Adams', 'Ben Botha', 'Cara Cele', 'Dan Dube', 'Eva Els', 'Finn Fourie', 'Gia Govender', 'Hugo Hendricks',
		'Isla Ismail', 'Jay Jacobs', 'Kim Khumalo', 'Leo Louw', 'Mia Mokoena', 'Neo Nkosi', 'Ona Olivier', 'Pete Pillay'];
	v_user uuid;
	v_out  uuid[] := '{}';
	i      integer;
begin
	if not private.tdc_in_demo() then
		raise exception 'TDC (Error): made-up players are for a demo.';
	end if;
	for i in 1..least(p_want, cardinality(v_names)) loop
		v_user := private.tdc_new_id();
		-- Its player is made as any new account's is (tdc_create_player_for_new_user)
		insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
		values ('00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated', v_user || '@demo.invalid', '', '{}',
			jsonb_build_object('display_name', v_names[i], 'first_name', split_part(v_names[i], ' ', 1), 'last_name', split_part(v_names[i], ' ', 2)), now(), now());
		v_out := v_out || (select id from public.tbl_players where user_id = v_user);
	end loop;
	return v_out;
end;
$$;
revoke all on function private.tdc_demo_people(integer) from public, anon, authenticated;

create function public.tdc_demo_make(p_what text, p_state text, p_rules jsonb, p_name text default null, p_home uuid[] default '{}', p_away uuid[] default '{}', p_home_name text default null, p_away_name text default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
	v_stage  integer := array_position(array['blank', 'players', 'running', 'completed'], p_state);   -- 1 to 4
	v_target integer := coalesce((p_rules ->> 'win_condition_target')::integer, 5);
	v_home   uuid[] := coalesce(p_home, '{}');
	v_away   uuid[] := coalesce(p_away, '{}');
	v_people uuid[];
	v_size   integer;
	v_id     uuid;
	v_match  uuid;
	v_f      record;
	v_n      integer := 0;
	v_all    integer;
begin
	if not private.tdc_in_demo() then
		raise exception 'TDC (Error): this makes a demo, and nothing else.';
	end if;
	if v_stage is null then
		raise exception 'TDC (Error): a demo opens blank, at its players, running or completed, not "%".', p_state;
	end if;

	-- ─── A match ───
	if p_what in ('singles', 'doubles', 'scotch_doubles', 'team') then
		v_people := private.tdc_demo_people(14);
		if p_what = 'team' then
			-- As chosen; from its players on, three a side or as many as the bigger team
			v_size := case when v_stage = 1 then 0 else greatest(3, cardinality(v_home), cardinality(v_away)) end;
			if v_stage = 1 and cardinality(v_home || v_away) = 0 then v_size := 1; end if;
		else
			v_size := case p_what when 'singles' then 1 else 2 end;
		end if;
		while cardinality(v_home) < v_size loop v_n := v_n + 1; v_home := v_home || v_people[v_n]; end loop;
		while cardinality(v_away) < v_size loop v_n := v_n + 1; v_away := v_away || v_people[v_n]; end loop;
		v_match := public.tdc_start_match(v_home, v_away, p_what, p_rules, null, null, p_home_name, p_away_name);
		if v_stage < 3 then return v_match; end if;

		if p_what = 'team' then
			-- Two frames in five played, or all of them; home takes three in every five
			select count(*) into v_all from public.tbl_frames where match_id = v_match;
			for v_n in 1..case v_stage when 3 then greatest(1, v_all * 2 / 5) else v_all end loop
				perform public.tdc_record_frame(v_match, v_n, jsonb_build_object('status', 'complete', 'winner_side', case when v_n % 5 in (1, 2, 4) then 'home' else 'away' end, 'result_event', 'win'));
			end loop;
		else
			-- 3 – 2 of a race to 5, or home there with the last frame; its scorecard not signed
			v_all := case v_stage when 3 then greatest(1, 2 * v_target - 5) else 2 * v_target - 2 end;
			for v_n in 1..v_all loop
				perform public.tdc_record_frame(v_match, v_n, jsonb_build_object('status', 'complete',
					'winner_side', case when v_n = v_all or v_n % 2 = 1 then 'home' else 'away' end, 'result_event', 'win'));
			end loop;
		end if;
		return v_match;
	end if;

	-- ─── A tournament: eight confirmed, a knockout ───
	if p_what = 'tournament' then
		v_id := public.tdc_create_tournament(p_name => coalesce(nullif(trim(p_name), ''), 'Demo tournament'), p_rules => p_rules, p_format => 'single_elimination',
			p_entry_mode => 'td_only', p_paid_confirms => true, p_progression => 'automatic', p_create_matches => 'manual', p_third_place => false, p_is_listed => false);
		if v_stage = 1 then return v_id; end if;

		v_people := private.tdc_demo_people(11);
		for i in 1..case v_stage when 2 then 10 else 8 end loop
			-- At its players: six confirmed, four interested
			perform public.tdc_add_entrant(v_id, v_people[i], case when v_stage = 2 and i > 6 then 'interested' else 'confirmed' end);
		end loop;
		if v_stage = 2 then
			perform public.tdc_add_walk_in_entrants(v_id, array['Quinn Radebe'], 'interested');
			return v_id;
		end if;

		perform public.tdc_generate_draw(v_id, true);
		loop
			-- The first that can be played and has not been; the next round's matches
			-- are made as their players come through (tdc_resolve_draw)
			select f.id, f.round into v_f from private.v_tournament_fixtures f
			where f.tournament_id = v_id and f.advanced_entrant_id is null
				and f.home_entrant_id is not null and f.away_entrant_id is not null
				and not exists (select 1 from public.tbl_matches m where m.id = f.match_id and m.status in ('in_progress', 'complete'))
			order by f.round, f.position limit 1;
			exit when v_f.id is null;
			v_n := v_n + 1;
			-- Running: two results in, a third part played, the fourth not started
			exit when v_stage = 3 and v_n = 4;
			v_match := public.tdc_create_fixture_match(v_f.id);
			if v_stage = 3 and v_n = 3 then
				for i in 1..5 loop
					perform public.tdc_record_frame(v_match, i, jsonb_build_object('status', 'complete', 'winner_side', case when i % 2 = 1 then 'home' else 'away' end, 'result_event', 'win'));
				end loop;
			else
				perform public.tdc_set_match_override(v_match, case when v_n % 3 = 0 then v_n % 4 else v_target end, case when v_n % 3 = 0 then v_target else v_n % 4 end, 'Demo result', 'final');
				perform public.tdc_resolve_draw(v_id);
			end if;
		end loop;
		return v_id;
	end if;

	-- ─── A league: six players, singles, everybody once ───
	if p_what = 'league' then
		v_id := public.tdc_create_league_with_season(coalesce(nullif(trim(p_name), ''), 'Demo league'), p_rules);
		if v_stage = 1 then return v_id; end if;

		v_people := private.tdc_demo_people(9);
		for i in 1..case v_stage when 2 then 9 else 6 end loop
			perform public.tdc_add_league_entrant(v_id, v_people[i], p_status => case when v_stage = 2 and i > 5 then 'interested' else 'active' end);
		end loop;
		if v_stage = 2 then return v_id; end if;

		-- A week apart, the third of the five this week
		perform public.tdc_generate_league_fixtures(v_id, p_first_round_at => date_trunc('hour', now()) - case v_stage when 3 then interval '14 days' else interval '35 days' end);
		perform public.tdc_set_league_season_status(v_id, 'running');
		for v_f in select f.id, st.position as round from public.tbl_fixtures f join public.tbl_stages st on st.id = f.stage_id
				where st.competition_id = v_id and f.home_entry_id is not null and f.away_entry_id is not null order by st.position, f.position loop
			v_n := v_n + 1;
			-- Running: two nights in, the third with one result and one part played
			exit when v_stage = 3 and v_n = 9;
			v_match := public.tdc_create_league_match(v_f.id);
			if v_stage = 3 and v_n = 8 then
				for i in 1..3 loop
					perform public.tdc_record_frame(v_match, i, jsonb_build_object('status', 'complete', 'winner_side', case when i % 2 = 1 then 'home' else 'away' end, 'result_event', 'win'));
				end loop;
			else
				perform public.tdc_set_match_override(v_match, case when v_n % 3 = 0 then v_n % 5 else v_target end, case when v_n % 3 = 0 then v_target else v_n % 4 end, 'Demo result', 'final');
			end if;
		end loop;
		if v_stage = 4 then perform public.tdc_set_league_season_status(v_id, 'finished'); end if;
		return v_id;
	end if;

	raise exception 'TDC (Error): there is no demo of "%".', p_what;
end;
$$;
revoke all on function public.tdc_demo_make(text, text, jsonb, text, uuid[], uuid[], text, text) from public, anon;
grant execute on function public.tdc_demo_make(text, text, jsonb, text, uuid[], uuid[], text, text) to authenticated;
