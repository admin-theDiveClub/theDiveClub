-- One event card for each event at the top, on every list of events (UV, 19 Dec:
-- "Using the highest parent for each event, replace all cards in all lists"):
-- a championship's events under its card, a league's seasons under the league's,
-- a tournament's nights under its series'. The list read says each row's series
-- (a league or a tournament's), so the pages can put its rows under one card.
--
--   tdc_competitions_list   + series_id (the list, a club's page, Find)
--
-- Its definition from a freshly reset database, changed only there. It returns
-- one more column, so it is dropped and made again, with its grants as they were
-- (20261219062452).

drop function public.tdc_competitions_list(integer);
CREATE FUNCTION public.tdc_competitions_list(p_limit integer DEFAULT 200)
 RETURNS TABLE(id uuid, kind text, name text, season text, picture_path text, status text, starts_on date, ends_on date, starts_at timestamp with time zone, discipline text, team_size integer, format text, venues jsonb, confirmed integer, interested integer, max_entries integer, entry_mode text, i_run_it boolean, my_status text, mine boolean, needs_me boolean, sanctioned boolean, championship_id uuid, championship text, series_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
			coalesce(s.starts_on, s.created_at::date) as sort_day, s.created_at, s.sanctioned, l.championship_id, l.id as series_id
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
			coalesce(st.starts_at, t.created_at)::date as sort_day, t.created_at, t.sanctioned, ts.championship_id, ts.id as series_id
		from public.tbl_competitions t
		join public.tbl_series ts on ts.id = t.series_id and ts.called = 'tournament'
		left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
		left join lateral (
			select n.status from public.tbl_entries n
			join public.tbl_entities x on x.id = n.entity_id
			where n.competition_id = t.id and private.tdc_on_side(x.id, (select id from me))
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
		r.i_run_it, r.my_status, r.mine, r.needs_me, r.sanctioned, r.championship_id, ch.name, r.series_id
	from (select * from leagues union all select * from tournaments) r
	left join public.tbl_championships ch on ch.id = r.championship_id
	order by r.sanctioned desc, r.sort_day desc, r.created_at desc
	limit greatest(1, least(coalesce(p_limit, 200), 500));
$function$

;


revoke all on function public.tdc_competitions_list(integer) from public;
grant execute on function public.tdc_competitions_list(integer) to anon, authenticated;
