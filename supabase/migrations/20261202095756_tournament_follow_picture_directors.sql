-- The follow page's side: the tournament's picture and its directors (UV,
-- 2 Dec 2026: "add in the tournament pic (should be inherited from venue if
-- not set)"; "Show TDs with pics").
--
-- tdc_tournament_follow gains two keys:
--   picture_path   tbl_tournaments.picture_path (the tournament-pictures
--                  bucket). The page falls back to its first venue's picture
--                  (tdc_tournament_venue_list already returns picture_path),
--                  then to the empty shield, as the poster.
--   directors      the tournament's directors (tbl_competition_roles, role
--                  'director', whom private.tdc_can_run_tournament lets run
--                  it): player_id, display_name and avatar_path, by name.
--
-- Patched from 20261128113429's text, taken from a freshly reset database:
-- the two keys after short_code, nothing else. It still returns jsonb, so it
-- is replaced in place and keeps its grants.

CREATE OR REPLACE FUNCTION public.tdc_tournament_follow(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select jsonb_build_object(
		'id', t.id,
		'name', t.name,
		'format', t.format,
		'status', t.status,
		'starts_at', t.starts_at,
		'max_entrants', t.max_entrants,
		'discipline', t.rules ->> 'discipline',
		'win_condition_type', t.rules ->> 'win_condition_type',
		'win_condition_target', t.rules -> 'win_condition_target',
		'short_code', t.short_code,
		'picture_path', t.picture_path,
		'directors', coalesce((
			select jsonb_agg(jsonb_build_object(
					'player_id', p.id,
					'display_name', p.display_name,
					'avatar_path', p.avatar_path)
				order by p.display_name)
			from public.tbl_competition_roles r
			join public.tbl_players p on p.id = r.player_id
			where r.tournament_id = t.id and r.role = 'director'), '[]'::jsonb),
		'has_draw', exists (
			select 1 from public.tbl_tournament_fixtures f where f.tournament_id = t.id),
		'started', t.status in ('in_progress', 'complete') or exists (
			select 1 from public.tbl_tournament_fixtures f
			where f.tournament_id = t.id
				and (f.match_id is not null or f.advance_reason in ('walkover', 'withdrawal', 'decision'))),
		'entrants', coalesce((
			select jsonb_agg(jsonb_build_object(
					'player_id', p.id,
					'display_name', p.display_name,
					'avatar_path', p.avatar_path,
					'status', e.status)
				order by e.status, e.created_at, p.display_name)
			from public.tbl_tournament_entrants e
			join public.tbl_players p on p.id = e.player_id
			where e.tournament_id = t.id and e.status in ('confirmed', 'interested')), '[]'::jsonb)
	)
	from public.tbl_tournaments t
	where t.id = p_tournament_id
		and auth.uid() is not null;
$function$
;
