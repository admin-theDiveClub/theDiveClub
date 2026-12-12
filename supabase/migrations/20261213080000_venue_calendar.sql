-- A club's calendar: the days its leagues and tournaments are played there, for
-- the month calendar in its pop-up (UV, 13 Dec: "add a calender for each club";
-- "yellow outline for upcomming. Yellow dot for running / green dot for completed /
-- grey dot for any other event status"; ui-list 355).
--
-- Reading only, signed out too, as tdc_venue_competitions: listed events alone,
-- and a closed club answers its own staff alone. A day is the club's own (its
-- timezone). A fixture's date is its own, else its stage's; where it is played
-- is its own venue, else its stage's, else the event's played-at list, else the
-- venue the event belongs to.
--
--   upcoming (open or ready), running, finished, other (not open yet, on a break,
--            cancelled)   the days of the events in that state: a league's, each day with a match or a night not yet
--            paired; a tournament's, the day each stage starts and any other day
--            with a match
--   plans    a league with no dated night yet: its state, its season's dates and its
--            schedule's night of the week, for the page to work the nights out as
--            the Season dates card does (TDCTime.nightsOf)

create function public.tdc_venue_calendar(p_venue_id uuid)
returns jsonb
language sql
stable security definer
set search_path to ''
as $$
	with club as (
		select v.id, v.timezone
		from public.tbl_venues v
		where v.id = p_venue_id
			and (v.active or private.tdc_has_venue_role(v.id, array['owner', 'admin', 'staff']))
	),
	listed as (
		select c.*, se.called, case se.called when 'tournament' then private.tdc_tournament_status(c.id) else c.status end as now
		from public.tbl_competitions c
		join public.tbl_series se on se.id = c.series_id and se.called in ('league', 'tournament')
		where c.is_listed
	),
	events as (
		select c.id, c.called, case c.now when 'open' then 'upcoming' when 'ready' then 'upcoming' when 'in_progress' then 'running' when 'complete' then 'finished' else 'other' end as state,
			c.starts_on, c.ends_on, c.schedule,
			-- Played there unless a night or a match says otherwise
			case when exists (select 1 from public.tbl_competition_venues cv where cv.competition_id = c.id)
				then exists (select 1 from public.tbl_competition_venues cv
					where cv.competition_id = c.id and cv.venue_id = p_venue_id)
				else c.venue_id is not distinct from p_venue_id
			end as here
		from listed c
	),
	nights as (
		-- Each match, or a stage with none yet
		select e.id, e.state, coalesce(f.scheduled_at, st.starts_at) as at,
			coalesce(coalesce(f.venue_id, st.venue_id) = p_venue_id, e.here) as here
		from events e
		join public.tbl_stages st on st.competition_id = e.id
		left join public.tbl_fixtures f on f.stage_id = st.id
		union all
		-- A tournament's start, whatever its matches are set for
		select e.id, e.state, st.starts_at, coalesce(st.venue_id = p_venue_id, e.here)
		from events e
		join public.tbl_stages st on st.competition_id = e.id
		where e.called = 'tournament'
	),
	days as (
		select distinct n.state, (n.at at time zone club.timezone)::date as day
		from nights n cross join club
		where n.here and n.at is not null
		union
		-- A tournament with a day and no time yet
		select e.state, e.starts_on
		from events e
		where e.called = 'tournament' and e.here and e.starts_on is not null
			and not exists (select 1 from nights n where n.id = e.id and n.at is not null)
	)
	select jsonb_build_object(
		'upcoming', coalesce((select jsonb_agg(d.day order by d.day) from days d where d.state = 'upcoming'), '[]'::jsonb),
		'running', coalesce((select jsonb_agg(d.day order by d.day) from days d where d.state = 'running'), '[]'::jsonb),
		'finished', coalesce((select jsonb_agg(d.day order by d.day) from days d where d.state = 'finished'), '[]'::jsonb),
		'other', coalesce((select jsonb_agg(d.day order by d.day) from days d where d.state = 'other'), '[]'::jsonb),
		'plans', coalesce((
			select jsonb_agg(jsonb_build_object(
				'state', e.state,
				'first', e.starts_on,
				'last', e.ends_on,
				'weekday', e.schedule -> 'weekday',
				'every', e.schedule -> 'every',
				'skipped', coalesce(e.schedule -> 'skipped', '[]'::jsonb)
			) order by e.starts_on, e.id)
			from events e
			where e.called = 'league' and e.here and e.starts_on is not null
				and not exists (select 1 from nights n where n.id = e.id and n.at is not null)
		), '[]'::jsonb)
	)
	from club;
$$;

revoke execute on function public.tdc_venue_calendar(uuid) from public;
grant execute on function public.tdc_venue_calendar(uuid) to anon, authenticated;

comment on function public.tdc_venue_calendar(uuid) is
	'The days a club''s listed leagues and tournaments are played there, by state (upcoming, running, finished, other), and the dates of leagues with no night dated yet. Null for a closed club to anybody but its staff.';
