-- Summer Singles: the fixtures for 30 Nov (round 2), made by hand (UV, 30 Nov).
--
-- Generate refuses a season that already has fixtures (round 1 came in from
-- paper, 20261125120918), so tonight's night is added fixture by fixture through
-- the page's own tdc_add_league_fixture, acting as Yuvan, one of the season's
-- directors, as that import did. One-off: the rest of the season is made the same
-- way once the remaining players are entered, until there is a proper way to make
-- the rest of a season (UV: "this will not be the norm").
--
-- Fixtures only: no match is started. The director starts each from Fixtures.
--
-- How the pairs were chosen. 18 active players, two matches each, as on 23 Nov.
-- None meets an opponent from 23 Nov. Everyone is home once and away once.
-- The first nine give all 18 players a match, so they can all run at once; the
-- second nine are everyone's second match. The players still to come play none
-- of these, so this night never changes for them.
--
--    1 Shane      v Mathabatha      10 Mathabatha v MZ
--    2 MZ         v Kat             11 Kat        v Enver
--    3 Enver      v Pranesh         12 Pranesh    v Enrique
--    4 Enrique    v Alonso          13 Alonso     v Luke
--    5 Luke       v Leshay          14 Leshay     v Sharm
--    6 Sharm      v Teegan          15 Teegan     v Tristan
--    7 Tristan    v Thai            16 Thai       v Basil
--    8 Basil      v Julian          17 Julian     v Brandon
--    9 Brandon    v Aldrin          18 Aldrin     v Shane
--
-- Guards. Every player must be active in the season with a team, else nothing
-- is written and they are all named. A pair that has already met in this season
-- refuses it all. A fixture already there (round 2, both teams) is skipped, so a
-- second run adds nothing. On a database without the season it does nothing.

do $$
declare
	v_season   constant uuid        := 'de1666b0-47af-4fd1-a2b0-aead1e54f75b';
	v_director constant uuid        := 'c67c851b-0647-4f9a-b24e-55b39edff763';
	v_at       constant timestamptz := '2026-11-30 19:00:00+02';
	v_round    constant integer     := 2;
	v_p        jsonb;
	v_pairs    text[][];
	v_claims   text := current_setting('request.jwt.claims', true);
	v_problems text[];
	v_venue    uuid;
	v_home_t   uuid;
	v_away_t   uuid;
	v_i        integer;
	v_n        integer := 0;
begin
	if not exists (select 1 from public.tbl_league_seasons where id = v_season) then
		raise notice 'Summer Singles is not in this database; nothing added.';
		return;
	end if;

	v_p := jsonb_build_object(
		'shane',      '6394d8cc-59ed-4769-8ee0-3b36224ef9ce',
		'mathabatha', 'a1dc9b51-f1f0-4b3d-a59d-8a0aa449a0f9',
		'mz',         '9594e338-7852-4639-ae40-6b0bf0d9f6e4',
		'kat',        '70588aa0-8958-4f45-89dc-02c62d8960d2',
		'enver',      'f4585dbf-dfd1-4f45-8a64-deb5bd43ccfa',
		'pranesh',    'b735de42-ce0c-4dda-b61d-cf647577f962',
		'enrique',    '74cfbafe-ae94-40c9-93fe-b4cc3c792086',
		'alonso',     '4fb6f26d-09af-43ee-9b4b-cead88715f45',
		'luke',       '222e4195-a754-4be5-b2d2-1825756837b3',
		'leshay',     '558c9fad-4d47-4ab6-b974-d1af84fc864d',
		'sharm',      'f9862ff1-6509-47f5-a47e-f552925d5d8b',
		'teegan',     '618a117e-b001-4861-a825-f038a865618f',
		'tristan',    '9c3948c5-f63a-4eab-b2ac-f040c795dab5',
		'thai',       '70837a00-7651-4f63-9028-17085f2281e1',
		'basil',      '5339c593-b355-4261-853d-a93725aa4f81',
		'julian',     '37818e47-772c-4222-8be9-127628e8739a',
		'brandon',    '3cdf3ff6-1529-4727-8539-044bd5796f5b',
		'aldrin',     '8bda7164-77f3-45e8-87d1-cd6bdc18f1b4');

	v_pairs := array[
		['shane', 'mathabatha'], ['mz', 'kat'], ['enver', 'pranesh'],
		['enrique', 'alonso'], ['luke', 'leshay'], ['sharm', 'teegan'],
		['tristan', 'thai'], ['basil', 'julian'], ['brandon', 'aldrin'],
		['mathabatha', 'mz'], ['kat', 'enver'], ['pranesh', 'enrique'],
		['alonso', 'luke'], ['leshay', 'sharm'], ['teegan', 'tristan'],
		['thai', 'basil'], ['julian', 'brandon'], ['aldrin', 'shane']];

	-- Every player, checked before anything is written.
	select array_agg(problem order by problem) into v_problems
	from (
		select coalesce(p.display_name, j.key) || case
				when p.id is null then ' (no such player)'
				when e.player_id is null then ' (not entered in this season)'
				when e.status <> 'active' then ' (' || e.status || ' in this season)'
				when e.team_id is null then ' (no team in this season)'
			end as problem
		from jsonb_each_text(v_p) j
		left join public.tbl_players p on p.id = j.value::uuid
		left join public.tbl_league_season_entrants e
			on e.player_id = p.id and e.league_season_id = v_season
	) s
	where problem is not null;
	if v_problems is not null then
		raise exception 'Nothing added. These players are not ready: %.', array_to_string(v_problems, '; ');
	end if;

	-- No pair that has already met in this season (another round than this one).
	select array_agg(distinct v_pairs[i][1] || ' v ' || v_pairs[i][2]) into v_problems
	from generate_subscripts(v_pairs, 1) i
	join public.tbl_league_season_entrants eh
		on eh.league_season_id = v_season and eh.player_id = (v_p->>v_pairs[i][1])::uuid
	join public.tbl_league_season_entrants ea
		on ea.league_season_id = v_season and ea.player_id = (v_p->>v_pairs[i][2])::uuid
	join public.tbl_league_fixtures f
		on f.league_season_id = v_season and f.round <> v_round
		and ((f.home_team_id = eh.team_id and f.away_team_id = ea.team_id)
			or (f.home_team_id = ea.team_id and f.away_team_id = eh.team_id));
	if v_problems is not null then
		raise exception 'Nothing added. These have already met this season: %.', array_to_string(v_problems, '; ');
	end if;

	-- The night's venue: the season's first, as where it is played.
	select venue_id into v_venue
	from public.tbl_league_season_venues
	where league_season_id = v_season
	order by position
	limit 1;

	-- Act as the director for the function's own checks.
	perform set_config('request.jwt.claims',
		jsonb_build_object('sub', v_director, 'role', 'authenticated')::text, true);

	for v_i in 1 .. array_length(v_pairs, 1) loop
		select team_id into v_home_t from public.tbl_league_season_entrants
		where league_season_id = v_season and player_id = (v_p->>v_pairs[v_i][1])::uuid;
		select team_id into v_away_t from public.tbl_league_season_entrants
		where league_season_id = v_season and player_id = (v_p->>v_pairs[v_i][2])::uuid;

		if exists (
			select 1 from public.tbl_league_fixtures
			where league_season_id = v_season
				and round = v_round
				and home_team_id = v_home_t
				and away_team_id = v_away_t
		) then
			continue;
		end if;

		perform public.tdc_add_league_fixture(
			v_season, v_round, v_home_t, v_away_t, v_at, null, null, v_venue);
		v_n := v_n + 1;
	end loop;

	perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
	raise notice 'Summer Singles, 30 Nov: % fixtures added.', v_n;
end;
$$;
