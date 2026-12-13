-- The clubs you have a tie to, for the home page's club cards (UV, 13 Dec: "If you are
-- playing at a club, filled yellow. If you play at a club, yellow outline. All other clubs,
-- green, filled. This will apply for club owners (always Yellow filled) and players
-- connected to clubs").
--
--   owner     its owner
--   playing   a match of yours is being played there now
--   plays     confirmed in a league or tournament there (not a cancelled one), or a match
--             of yours has been played there
--
-- One row a club, the strongest tie; a club with none is not listed. A match's clubs are
-- private.tdc_match_venue_list's, so one in an event held at two clubs counts at both.
-- Reads for the person asking alone. Not read: a player's home club (UV: "Do not use the
-- home club attribute on players for anything yet"), whom or what they follow, the club's
-- staff who are not its owner.

create function public.tdc_my_clubs()
returns table (venue_id uuid, tie text)
language sql
stable
security definer
set search_path = ''
as $$
	with me as (
		select id from public.tbl_players where user_id = (select auth.uid())
	),
	-- As tdc_my_matches finds them: a side, a doubles seat, a frame
	matches as (
		select m.id from public.tbl_matches m
		where (select id from me) in (m.home_player_id, m.away_player_id)
		union
		select m.id
		from public.tbl_members s
		join public.tbl_entities pr on pr.id = s.entity_id and pr.kind = 'pair' and not pr.saved
		join public.tbl_matches m on s.entity_id in (m.home_entity_id, m.away_entity_id)
		where s.player_id = (select id from me)
		union
		select f.match_id
		from public.tbl_frame_participants fp
		join public.tbl_frames f on f.id = fp.frame_id
		where fp.player_id = (select id from me)
	),
	entered as (
		select e.league_season_id as id
		from private.tdc_league_entrant((select id from me)) e
		where e.status not in ('interested', 'withdrawn')
		union
		select e.competition_id
		from public.tbl_entries e
		join public.tbl_entities en on en.id = e.entity_id
		where e.status = 'confirmed' and private.tdc_is_tournament(e.competition_id)
			and (en.solo_player_id = (select id from me)
				or exists (select 1 from public.tbl_members s
					where s.entity_id = en.id and s.player_id = (select id from me)
						and s.status is distinct from 'withdrawn'))
	),
	ties as (
		select s.venue_id, 3 as strength
		from public.tbl_venue_staff s
		where s.user_id = (select auth.uid()) and s.role = 'owner'
		union all
		-- With no club listed, its event's own
		select coalesce((v.club ->> 'id')::uuid, c.venue_id), case m.status when 'in_progress' then 2 else 1 end
		from matches x
		join public.tbl_matches m on m.id = x.id and m.status in ('in_progress', 'complete')
		left join public.tbl_fixtures f on f.match_id = m.id
		left join public.tbl_stages st on st.id = f.stage_id
		left join public.tbl_competitions c on c.id = coalesce(st.competition_id, m.competition_id)
		left join lateral jsonb_array_elements(private.tdc_match_venue_list(m.id)) as v (club) on true
		union all
		-- Where an event is held: its list of clubs, or with none its own (as tdc_venue_calendar)
		select coalesce(cv.venue_id, c.venue_id), 1
		from entered e
		join public.tbl_competitions c on c.id = e.id and c.status <> 'cancelled'
		left join public.tbl_competition_venues cv on cv.competition_id = c.id
	)
	select t.venue_id, case max(t.strength) when 3 then 'owner' when 2 then 'playing' else 'plays' end
	from ties t
	where t.venue_id is not null
	group by t.venue_id;
$$;

comment on function public.tdc_my_clubs() is
	'The clubs the person asking owns, is playing at now, or plays at (UV, 13 Dec): the home page''s club cards.';

revoke execute on function public.tdc_my_clubs() from public, anon;
grant execute on function public.tdc_my_clubs() to authenticated;
