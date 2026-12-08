-- The one list of leagues and tournaments, and a match list that says what
-- each match belongs to (docs/design/new-ui.md §6, chunk P8;
-- docs/design/competitions.md §11.1: /competitions/ reads tdc_competitions_list).
--
-- Two new reads. Nothing that exists is changed: the old lists' reads
-- (tdc_my_leagues, tdc_my_tournaments, tdc_search_leagues,
-- tdc_open_tournaments, tdc_my_matches) keep their text.
--
--   tdc_competitions_list   every league season and tournament this account
--     may have on its list, in one shape, so the page draws each as the same
--     small banner. WHO SEES WHAT IS TODAY'S RULE, copied clause for clause
--     from the four old reads and not widened:
--       a league season    one I run or am in (tdc_my_leagues), or one that
--                          is listed and takes names (tdc_search_leagues)
--       a tournament       one I run or am entered in (tdc_my_tournaments),
--                          or one open for entry (tdc_open_tournaments)
--     Signed out: nothing, as all four.
--     A league night's own tournament (tbl_competitions.night_stage_id,
--     20261207154642) is left out: it is reached from its league's page
--     (Claude's, P8).
--   tdc_my_match_list       tdc_my_matches' rows, each with what the match
--     belongs to (league, tournament or social), that competition's name and
--     whether it is doubles, as tdc_player_profile says them. It calls
--     tdc_my_matches, so which matches are mine is decided in one place.

create function public.tdc_competitions_list(p_limit integer default 200)
returns table (
	id uuid,
	kind text,              -- league | tournament
	name text,              -- the league's name, or the tournament's
	season text,            -- a league's season; a recurring tournament's series
	picture_path text,      -- league-pictures for a league, tournament-pictures for a tournament
	status text,            -- draft | open | in_progress | on_break | complete | cancelled
	starts_on date,         -- a league season's first night
	ends_on date,
	starts_at timestamptz,  -- a tournament's start
	discipline text,
	team_size integer,
	format text,            -- a tournament's first stage; a league's season format
	venues jsonb,
	confirmed integer,      -- in the league; confirmed in the tournament
	interested integer,     -- a name down
	max_entries integer,    -- null: no limit
	entry_mode text,
	i_run_it boolean,
	my_status text,         -- how I stand in it, in its own words; null: not in it
	mine boolean,           -- I run it or am in it
	needs_me boolean        -- in a league and not yet said I am playing (tdc_my_leagues' confirmed_at)
)
language sql
stable security definer
set search_path to ''
as $function$
	with me as (
		select p.id from public.tbl_players p where p.user_id = (select auth.uid())
	),
	leagues as (
		select s.id, 'league'::text as kind, l.name, s.name as season, l.picture_path,
			s.status, s.starts_on, s.ends_on, null::timestamptz as starts_at,
			private.tdc_rules_for_league_season(s.id) ->> 'discipline' as discipline,
			private.tdc_team_size(private.tdc_rules_for_league_season(s.id)) as team_size,
			s.schedule ->> 'format' as format,
			private.tdc_season_venue_list(s.id) as venues,
			private.tdc_league_active_players(s.id) as confirmed,
			(select count(*)::integer from private.tdc_season_entrants(s.id) n where n.status = 'interested') as interested,
			s.max_entries, s.entry_mode,
			private.tdc_can_run_league(s.id) as i_run_it,
			e.status as my_status,
			(private.tdc_can_run_league(s.id) or e.league_season_id is not null) as mine,
			coalesce(e.status = 'active' and e.confirmed_at is null, false) as needs_me,
			coalesce(s.starts_on, s.created_at::date) as sort_day, s.created_at
		from public.tbl_competitions s
		join public.tbl_series l on l.id = s.series_id and l.called = 'league'
		left join private.tdc_league_entrant((select id from me)) e on e.league_season_id = s.id
		where (select id from me) is not null
			and (
				-- tdc_my_leagues
				private.tdc_can_run_league(s.id) or e.league_season_id is not null
				-- tdc_search_leagues
				or (s.is_listed and s.entry_mode <> 'director_only')
			)
	),
	tournaments as (
		select t.id, 'tournament'::text as kind, t.name,
			case when ts.recurring or ts.name_own then ts.name end as season, t.picture_path,
			private.tdc_tournament_status(t.id) as status, t.starts_on, t.ends_on, st.starts_at,
			(ts.rules || t.rules) ->> 'discipline' as discipline,
			coalesce(t.side_size, 1)::integer as team_size,
			st.format,
			private.tdc_tournament_venue_list(t.id) as venues,
			(select count(*)::integer from public.tbl_entries n where n.competition_id = t.id and n.status = 'confirmed') as confirmed,
			(select count(*)::integer from public.tbl_entries n where n.competition_id = t.id and n.status = 'interested') as interested,
			t.max_entries, t.entry_mode,
			private.tdc_can_run_tournament(t.id) as i_run_it,
			my.status as my_status,
			(private.tdc_can_run_tournament(t.id) or my.status is not null) as mine,
			false as needs_me,
			coalesce(st.starts_at, t.created_at)::date as sort_day, t.created_at
		from public.tbl_competitions t
		join public.tbl_series ts on ts.id = t.series_id and ts.called = 'tournament'
		left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
		left join lateral (
			select n.status from public.tbl_entries n
			join public.tbl_entities x on x.id = n.entity_id
			where n.competition_id = t.id and coalesce(x.solo_player_id, x.id) = (select id from me)
			order by (n.status = 'withdrawn'), n.created_at
			limit 1
		) my on true
		where (select id from me) is not null
			and t.night_stage_id is null
			and (
				-- tdc_my_tournaments
				private.tdc_can_run_tournament(t.id) or my.status is not null
				-- tdc_open_tournaments
				or (t.is_listed
					and t.entry_mode <> 'director_only'
					and exists (select 1 from public.tbl_posters p where p.competition_id = t.id and p.is_public)
					and (private.tdc_tournament_status(t.id) = 'open'
						or (not t.status_manual and private.tdc_tournament_status(t.id) = 'draft'))
					and not private.tdc_tournament_play_started(t.id))
			)
	)
	select r.id, r.kind, r.name, r.season, r.picture_path, r.status, r.starts_on, r.ends_on, r.starts_at,
		r.discipline, r.team_size, r.format, r.venues, r.confirmed, r.interested, r.max_entries, r.entry_mode,
		r.i_run_it, r.my_status, r.mine, r.needs_me
	from (select * from leagues union all select * from tournaments) r
	order by r.sort_day desc, r.created_at desc
	limit greatest(1, least(coalesce(p_limit, 200), 500));
$function$;

revoke execute on function public.tdc_competitions_list(integer) from public, anon;
grant execute on function public.tdc_competitions_list(integer) to authenticated;

create function public.tdc_my_match_list(p_limit integer default 50)
returns table (
	id uuid, played_at timestamptz, status text, sanctioned boolean, my_side text, opponent text,
	my_frames integer, their_frames integer, frames_played integer, win_condition text, target integer,
	discipline text, card_state jsonb, needs_me boolean, refereeing boolean, team_match boolean, card_role text,
	kind text,              -- league | tournament | social
	competition_id uuid,    -- the league season or the tournament; null for a social match
	competition text,       -- its name (a league's name, not its season's)
	doubles boolean
)
language sql
stable security definer
set search_path to ''
as $function$
	select m.id, m.played_at, m.status, m.sanctioned, m.my_side, m.opponent,
		m.my_frames, m.their_frames, m.frames_played, m.win_condition, m.target,
		m.discipline, m.card_state, m.needs_me, m.refereeing, m.team_match, m.card_role,
		case when lf.id is not null then 'league' when tf.id is not null then 'tournament' else 'social' end,
		coalesce(lf.id, tf.id),
		coalesce(lg.name, tn.name),
		-- Doubles, as tdc_player_profile says it (20261119124608)
		exists (select 1 from public.tbl_matches x
			join public.tbl_entities d on d.id in (x.home_entity_id, x.away_entity_id) and d.kind = 'pair' and not d.saved
			join public.tbl_members ds on ds.entity_id = d.id
			where x.id = m.id)
	from public.tdc_my_matches(p_limit) m
	left join lateral (select private.tdc_league_season_of_match(m.id) as id) lf on true
	left join public.tbl_competitions ls on ls.id = lf.id
	left join public.tbl_series lg on lg.id = ls.series_id
	left join lateral (select private.tdc_match_competition(m.id) as id) tf on true
	left join public.tbl_competitions tn on tn.id = tf.id
	order by m.played_at desc;
$function$;

revoke execute on function public.tdc_my_match_list(integer) from public, anon;
grant execute on function public.tdc_my_match_list(integer) to authenticated;
