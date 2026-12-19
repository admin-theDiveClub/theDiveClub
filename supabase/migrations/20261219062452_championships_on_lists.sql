-- Championships on every list of events (UV, 19 Dec: "Wherever we showed
-- leagues and tournaments, we should add a section above for championships").
-- The three reads behind the lists say each event's championship; the pages
-- put them first, a grey card each (TDCParts.championshipCards).
--
--   tdc_competitions_list   + championship_id, championship (the list, a club's page, Find)
--   tdc_owner_events        + championship_id, championship (/staff/events/)
--   tdc_player_events       + championships: the championship of each event with a
--                             match of theirs in it (found as tdc_player_profile finds
--                             their matches), league seasons too (the profile)
--
-- Each is its definition from a freshly reset database, changed only there.
-- The first two return more columns, so they are dropped and made again, with
-- their grants as they were (20261214120000, 20261214110000).

drop function public.tdc_competitions_list(integer);
CREATE FUNCTION public.tdc_competitions_list(p_limit integer DEFAULT 200)
 RETURNS TABLE(id uuid, kind text, name text, season text, picture_path text, status text, starts_on date, ends_on date, starts_at timestamp with time zone, discipline text, team_size integer, format text, venues jsonb, confirmed integer, interested integer, max_entries integer, entry_mode text, i_run_it boolean, my_status text, mine boolean, needs_me boolean, sanctioned boolean, championship_id uuid, championship text)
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
			coalesce(s.starts_on, s.created_at::date) as sort_day, s.created_at, s.sanctioned, l.championship_id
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
			coalesce(st.starts_at, t.created_at)::date as sort_day, t.created_at, t.sanctioned, ts.championship_id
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
		r.i_run_it, r.my_status, r.mine, r.needs_me, r.sanctioned, r.championship_id, ch.name
	from (select * from leagues union all select * from tournaments) r
	left join public.tbl_championships ch on ch.id = r.championship_id
	order by r.sanctioned desc, r.sort_day desc, r.created_at desc
	limit greatest(1, least(coalesce(p_limit, 200), 500));
$function$

;

revoke all on function public.tdc_competitions_list(integer) from public;
grant execute on function public.tdc_competitions_list(integer) to anon, authenticated;

drop function public.tdc_owner_events();
CREATE FUNCTION public.tdc_owner_events()
 RETURNS TABLE(id uuid, kind text, name text, season text, picture_path text, status text, status_manual boolean, starts_on date, starts_at timestamp with time zone, venues jsonb, made_by text, directors text[], sanctioned boolean, is_listed boolean, matches integer, frames integer, seasons integer, championship_id uuid, championship text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not private.tdc_is_site_owner() then
		raise exception 'This page is for The Dive Club''s owner.';
	end if;

	return query
	select c.id, s.called,
		case when s.called = 'league' then s.name else c.name end,
		case when s.called = 'league' then c.name when s.recurring or s.name_own then s.name end,
		case when s.called = 'league' then s.picture_path else c.picture_path end,
		case when s.called = 'league' then c.status else private.tdc_tournament_status(c.id) end,
		c.status_manual,
		c.starts_on,
		case when s.called = 'tournament' then st.starts_at end,
		case when s.called = 'league' then private.tdc_season_venue_list(c.id) else private.tdc_tournament_venue_list(c.id) end,
		(select p.display_name from public.tbl_players p where p.user_id = c.created_by),
		(select array_agg(p.display_name order by r.created_at, p.display_name)
			from public.tbl_competition_roles r join public.tbl_players p on p.id = r.player_id
			where r.competition_id = c.id and r.role = 'director'),
		c.sanctioned, c.is_listed,
		(select count(*)::integer from public.tbl_matches m where m.competition_id = c.id),
		(select count(*)::integer from public.tbl_frames f join public.tbl_matches m on m.id = f.match_id where m.competition_id = c.id),
		(select count(*)::integer from public.tbl_competitions o where o.series_id = c.series_id),
		s.championship_id, ch.name
	from public.tbl_competitions c
	join public.tbl_series s on s.id = c.series_id
	left join public.tbl_championships ch on ch.id = s.championship_id
	left join public.tbl_stages st on st.competition_id = c.id and st.position = 1 and s.called = 'tournament'
	where c.night_stage_id is null
	order by c.sanctioned desc, coalesce((st.starts_at at time zone 'Africa/Johannesburg')::date, c.starts_on) desc nulls last, c.created_at desc;
end;
$function$

;

revoke all on function public.tdc_owner_events() from public, anon;
grant execute on function public.tdc_owner_events() to authenticated;

CREATE OR REPLACE FUNCTION public.tdc_player_events(p_player_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_out jsonb;
	v_ch  jsonb;
begin
	if (select auth.uid()) is null then
		raise exception 'Sign in to see a player''s events.';
	end if;
	if not exists (select 1 from public.tbl_players p where p.id = p_player_id) then
		raise exception 'No player with that id. Check the link.';
	end if;

	with theirs as (
		select private.tdc_match_competition(m.id) as competition_id,
			max(coalesce(m.started_at, m.scheduled_at, m.created_at)) as last_at
		from public.tbl_matches m
		where p_player_id in (m.home_player_id, m.away_player_id)
		group by 1
	)
	select coalesce(jsonb_agg(jsonb_build_object(
		'competition_id', c.id,
		'name', c.name,
		'at', t.last_at,
		'place', (select pl.place from private.tdc_tournament_places(c.id) pl where pl.player_id = p_player_id limit 1)
	) order by t.last_at desc), '[]'::jsonb)
	into v_out
	from theirs t
	join public.tbl_competitions c on c.id = t.competition_id
	where t.competition_id is not null
		and private.tdc_is_tournament(c.id);

	-- The championship of every event with a match of theirs in it, a league
	-- season's too: the profile puts them first (UV, 19 Dec)
	select coalesce(jsonb_agg(jsonb_build_object(
		'competition_id', c.id,
		'championship_id', ch.id,
		'championship', ch.name
	) order by ch.name, c.id), '[]'::jsonb)
	into v_ch
	from (select distinct coalesce(private.tdc_match_competition(x.match_id), private.tdc_league_season_of_match(x.match_id)) as competition_id
		from (
			-- Their matches as tdc_player_profile finds them: the frames they are in,
			-- a singles match naming them, a doubles seat, a team night's squad
			select f.match_id
			from public.tbl_frame_participants fp
			join public.tbl_frames f on f.id = fp.frame_id
			where fp.player_id = p_player_id
			union
			select m.id
			from public.tbl_matches m
			where p_player_id in (m.home_player_id, m.away_player_id)
			union
			select m.id
			from public.tbl_members s
			join public.tbl_entities pr on pr.id = s.entity_id and pr.kind = 'pair' and not pr.saved
			join public.tbl_matches m on s.entity_id in (m.home_entity_id, m.away_entity_id)
			where s.player_id = p_player_id
			union
			select q.match_id
			from public.tbl_league_match_squad q
			where q.player_id = p_player_id
		) x) t
	join public.tbl_competitions c on c.id = t.competition_id
	join public.tbl_series s on s.id = c.series_id
	join public.tbl_championships ch on ch.id = s.championship_id
	where c.night_stage_id is null;

	return jsonb_build_object('tournaments', v_out, 'championships', v_ch);
end;
$function$

;
