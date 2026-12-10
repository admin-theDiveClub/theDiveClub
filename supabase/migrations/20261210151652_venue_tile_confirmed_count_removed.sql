-- The venue page's tournament tile keeps "12 of 16 entered" (UV, 10 Dec: "I
-- didn't ask you to implement a new system to show interested vs confirmed";
-- "We already had a design with the blocks and the bar"; then, asked: remove
-- the unused count now).
--
-- 20261210141347_interested_take_no_place gave tdc_venue_competitions a
-- 'confirmed' count for a tile reading "12 of 16 confirmed". The tile was put
-- back the same day (venue.js, commit 4240937), so nothing reads the count:
-- this takes it out, the function as it was before 20261210141347.
--
-- Push it after the site with 4240937 is live: an older venue page reads the
-- count and would say "undefined of 16 confirmed".
--
-- Patched from 20261210141347's text, never retyped (CLAUDE.md §9).

CREATE OR REPLACE FUNCTION public.tdc_venue_competitions(p_venue_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select jsonb_build_object(
		'leagues', coalesce((
			select jsonb_agg(jsonb_build_object(
				'league_season_id', s.id,
				'league_name', l.name,
				'picture_path', l.picture_path,
				'season_name', s.name,
				'status', private.tdc_season_status(s.status),
				'starts_on', s.starts_on,
				'ends_on', s.ends_on,
				'discipline', private.tdc_rules_for_league_season(s.id) ->> 'discipline',
				'team_size', private.tdc_team_size(private.tdc_rules_for_league_season(s.id)),
				'players', private.tdc_league_active_players(s.id)
			) order by s.starts_on desc nulls last, l.name)
			from public.tbl_competitions s
			join public.tbl_series l on l.id = s.series_id and l.called = 'league'
			where s.is_listed
				and (
					s.venue_id = p_venue_id
					or exists (select 1 from public.tbl_competition_venues lv
						where lv.competition_id = s.id and lv.venue_id = p_venue_id)
					or exists (select 1 from public.tbl_fixtures f
						join public.tbl_stages st on st.id = f.stage_id
						where st.competition_id = s.id and f.venue_id = p_venue_id)
				)
		), '[]'::jsonb),
		'tournaments', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', t.id,
				'name', t.name,
				'format', st.format,
				'status', private.tdc_tournament_status(t.id),
				'starts_at', st.starts_at,
				'entrants', (select count(*)::integer from public.tbl_entries e
					where e.competition_id = t.id and e.status <> 'withdrawn'),
				'max_entrants', t.max_entries,
				'poster_open', exists (select 1 from public.tbl_posters p
					where p.competition_id = t.id and p.is_public)
			) order by st.starts_at desc nulls last, t.name)
			from public.tbl_competitions t
			join public.tbl_series ts on ts.id = t.series_id and ts.called = 'tournament'
			left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
			where t.is_listed
				and (
					t.venue_id = p_venue_id
					or exists (select 1 from public.tbl_competition_venues tv
						where tv.competition_id = t.id and tv.venue_id = p_venue_id)
				)
		), '[]'::jsonb)
	)
	from public.tbl_venues v
	where v.id = p_venue_id
		and (v.active or private.tdc_has_venue_role(v.id, array['owner', 'admin', 'staff']));
$function$
;
