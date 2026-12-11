-- Visible to public means visible to the public (UV, 11 Dec: "in
-- competitions, visible to public should mean visible to public, not just
-- players involved"). tdc_competitions_list (20261208064541) copied the old
-- lists' rule, so a public competition was on somebody else's list only
-- while they could enter it: a tournament Open (or Draft not set by hand),
-- its poster shared, play not started, entry not "I add everybody"; a league
-- season whose players were not all added by whoever runs it. A public
-- tournament left everyone's list but its players' once it was running.
--
-- Now a league season or tournament with is_listed on is on everyone's list,
-- whatever its status and however players get in, and the poster is no
-- longer asked about (there is no poster to share now). One that is not
-- public is on the list of whoever runs it or is in it, as before. A league
-- night's own tournament is still left out.
--
-- Signed out (UV, 11 Dec: "Yes, show public ones signed out"): granted to
-- anon. With nobody signed in there is no player, so every row is a public
-- one, mine and i_run_it false and my_status null. A row carries no player:
-- names, picture, status, dates, game, venues (as tdc_tournament_venue_list
-- already gives a stranger) and the places counted, which a public
-- competition's own page already shows signed out. Test 069's list of what a
-- stranger can reach gains it.
--
-- Patched from 20261208064541's text: only the two where clauses changed.

create or replace function public.tdc_competitions_list(p_limit integer default 200)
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
		where (
				-- one I run or am in
				private.tdc_can_run_league(s.id) or e.league_season_id is not null
				-- Visible to public: everyone's, signed out too
				or s.is_listed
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
		where t.night_stage_id is null
			and (
				-- one I run or am entered in
				private.tdc_can_run_tournament(t.id) or my.status is not null
				-- Visible to public: everyone's, signed out too
				or t.is_listed
			)
	)
	select r.id, r.kind, r.name, r.season, r.picture_path, r.status, r.starts_on, r.ends_on, r.starts_at,
		r.discipline, r.team_size, r.format, r.venues, r.confirmed, r.interested, r.max_entries, r.entry_mode,
		r.i_run_it, r.my_status, r.mine, r.needs_me
	from (select * from leagues union all select * from tournaments) r
	order by r.sort_day desc, r.created_at desc
	limit greatest(1, least(coalesce(p_limit, 200), 500));
$function$;

grant execute on function public.tdc_competitions_list(integer) to anon;
