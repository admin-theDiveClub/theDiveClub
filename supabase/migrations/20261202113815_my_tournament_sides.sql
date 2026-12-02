-- "My match" finds a team's match for its linked players (UV, 2 Dec: "As one of
-- the players in the match, when I scan the qr code, I should be taken to my
-- match rather than the draw").
--
-- /tournaments/my-match/ picked the open match with the signed-in person's own
-- player on it. A scotch doubles team is one walk-in record, so its card names
-- that record and the page fell through to the draw. The links that say who
-- plays as the team (tbl_tournament_entrant_scorers, 20261202062256) are closed
-- to the browser, so the database answers instead.
--
-- tdc_my_tournament_players: the player records the signed-in person plays as
-- in one tournament: their own, and each entrant record they are linked to.
-- Only ever about the caller, so it tells nobody anything about anyone else.

create function public.tdc_my_tournament_players(p_tournament_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
	select p.id
	from public.tbl_players p
	where p.user_id = (select auth.uid())
	union
	select e.player_id
	from public.tbl_tournament_entrant_scorers sc
	join public.tbl_players me on me.id = sc.player_id
	join public.tbl_tournament_entrants e on e.id = sc.entrant_id
	where me.user_id = (select auth.uid())
		and e.tournament_id = p_tournament_id;
$$;

revoke execute on function public.tdc_my_tournament_players(uuid) from public, anon;
grant execute on function public.tdc_my_tournament_players(uuid) to authenticated;
