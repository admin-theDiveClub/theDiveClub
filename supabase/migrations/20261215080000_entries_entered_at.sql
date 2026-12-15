-- When each person entered, beside who they are (UV, 15 Dec: one Entries
-- pop-up for a tournament or a league, "the entire list should be ordered by
-- time of input").
--
-- tdc_tournament_entrants and tdc_league_season_entrants return one more
-- column at their end, entered_at: the entry's created_at, which no change of
-- status touches. Everything else in them, the order of their rows included,
-- is as it was. A result's shape cannot be changed in place, so each is
-- dropped and made again with the same grants.

drop function public.tdc_tournament_entrants(uuid);
CREATE OR REPLACE FUNCTION public.tdc_tournament_entrants(p_tournament_id uuid)
 RETURNS TABLE(entrant_id uuid, player_id uuid, display_name text, first_name text, last_name text, player_type text, has_account boolean, status text, paid boolean, paid_at timestamp with time zone, seed integer, notes text, avatar_path text, entered_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select e.id, p.id, p.display_name, p.first_name, p.last_name, p.player_type,
		p.user_id is not null, e.status, e.paid_at is not null, e.paid_at, e.seed, null::text,
		p.avatar_path, e.created_at
	from public.tbl_entries e
	join public.tbl_entities x on x.id = e.entity_id
	cross join lateral private.tdc_side_person(x.id) p
	where e.competition_id = p_tournament_id
		and private.tdc_is_tournament(p_tournament_id)
		and private.tdc_can_run_tournament(p_tournament_id)
	order by e.seed nulls last, p.display_name;
$function$;

revoke execute on function public.tdc_tournament_entrants(uuid) from public, anon;
grant execute on function public.tdc_tournament_entrants(uuid) to authenticated;

drop function public.tdc_league_season_entrants(uuid);
CREATE OR REPLACE FUNCTION public.tdc_league_season_entrants(p_league_season_id uuid)
 RETURNS TABLE(entrant_id uuid, player_id uuid, display_name text, first_name text, last_name text, player_type text, has_account boolean, team_id uuid, team_name text, is_captain boolean, status text, paid_at timestamp with time zone, notes text, confirmed_at timestamp with time zone, entered_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not private.tdc_can_run_league(p_league_season_id) then
		return;
	end if;

	return query
		select e.id, p.id, p.display_name, p.first_name, p.last_name, p.player_type,
			p.user_id is not null, e.team_id, t.name, e.is_captain, e.status, e.paid_at, e.notes, e.confirmed_at,
			e.created_at
		from public.tbl_league_season_entrants e
		join public.tbl_players p on p.id = e.player_id
		left join public.tbl_teams t on t.id = e.team_id
		where e.league_season_id = p_league_season_id
		order by lower(t.name) nulls last, e.is_captain desc, p.display_name;
end;
$function$;

revoke execute on function public.tdc_league_season_entrants(uuid) from public, anon;
grant execute on function public.tdc_league_season_entrants(uuid) to authenticated;
