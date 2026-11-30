-- READ-ONLY. Lists matches that look like tournament matches cut loose from
-- the draw before 20261130132015 gave a match a lasting tournament link, so
-- UV can check them before any are linked (Stage B, 30 Nov).
--
-- Run in the Supabase SQL editor on production. It only selects.
--
-- A candidate is a one-against-one match on no tournament fixture and no
-- league fixture, whose two players are both entrants of a tournament that
-- starts (or, with no start, was made) within two days of the match being
-- made. One row per candidate pairing:
--   ambiguous   more than one tournament fits
--   by_director the match was made by somebody who runs that tournament
--               (a strong sign it was a draw match, not a social one)
--   already     the link it has, once 20261130132015 is pushed (null before)
with loose as (
	select m.*
	from public.tbl_matches m
	where m.home_player_id is not null and m.away_player_id is not null
		and not exists (select 1 from public.tbl_tournament_fixtures f where f.match_id = m.id)
		and not exists (select 1 from public.tbl_league_fixtures l where l.match_id = m.id)
),
fits as (
	select l.id as match_id, t.id as tournament_id, t.name as tournament,
		coalesce(t.starts_at, t.created_at) as tournament_at
	from loose l
	join public.tbl_tournaments t
		on abs(extract(epoch from (coalesce(t.starts_at, t.created_at) - l.created_at))) <= 2 * 86400
	where exists (select 1 from public.tbl_tournament_entrants e where e.tournament_id = t.id and e.player_id = l.home_player_id)
		and exists (select 1 from public.tbl_tournament_entrants e where e.tournament_id = t.id and e.player_id = l.away_player_id)
)
select
	to_char(l.created_at at time zone 'Africa/Johannesburg', 'DD Mon HH24:MI') as made,
	hp.display_name || ' v ' || ap.display_name as players,
	l.status,
	(select count(*) from public.tbl_frames fr where fr.match_id = l.id) as frames,
	f.tournament,
	to_char(f.tournament_at at time zone 'Africa/Johannesburg', 'DD Mon HH24:MI') as tournament_at,
	count(*) over (partition by l.id) > 1 as ambiguous,
	exists (select 1 from public.tbl_competition_roles r
		join public.tbl_players p on p.id = r.player_id
		where r.tournament_id = f.tournament_id and p.user_id = l.created_by) as by_director,
	(to_jsonb(l) ->> 'tournament_id') as already,
	l.id as match_id,
	f.tournament_id
from loose l
join fits f on f.match_id = l.id
join public.tbl_players hp on hp.id = l.home_player_id
join public.tbl_players ap on ap.id = l.away_player_id
order by f.tournament, l.created_at;
