-- Add to Championship (UV, 20 Dec): "When an event is imported via cuescore, we
-- need a way to allow the director to attach it to a championship", from the
-- event's Details card. The site owner alone, for now
-- (private.tdc_can_run_championship, the one place).
--
--   tdc_event_championship(competition)            may this person, and if so: where it is
--                                                   now, and each championship's events and
--                                                   seasons by name, each once, newest first
--   tdc_set_event_championship(competition,        into the championship as that event and
--     championship, event, season)                 season, or out of it (championship null)
--
-- A championship holds series, so the whole series goes: a recurring
-- tournament's other nights, a league's other seasons. A league's event is its
-- series' name and its season the competition; a tournament's the other way
-- round (as 20261219071241 set them), so each name is written where its page
-- reads it. The series' name is then its own (name_own), so a later save keeps
-- it. The category is left as it is (UV: none for now). Taking it out leaves
-- every name. A league night's own tournament goes with its league, never alone.
-- No player is referenced, so private.tdc_merge_players is untouched.

-- ─── The read ───
create function public.tdc_event_championship(p_competition_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_c      public.tbl_competitions;
	v_s      public.tbl_series;
	v_league boolean;
begin
	select * into v_c from public.tbl_competitions where id = p_competition_id;
	if v_c.id is null then
		raise exception 'TDC (Error): event % not found.', p_competition_id;
	end if;
	select * into v_s from public.tbl_series where id = v_c.series_id;
	if (select auth.uid()) is null or v_c.night_stage_id is not null
		or not private.tdc_can_run_championship(v_s.championship_id) then
		return jsonb_build_object('may', false);
	end if;
	v_league := v_s.called = 'league';

	return jsonb_build_object(
		'may', true,
		'kind', case when v_league then 'league' else 'tournament' end,
		'championship_id', v_s.championship_id,
		'event', case when v_league then v_s.name else v_c.name end,
		'season', case when v_league then v_c.name when v_s.name <> v_c.name then v_s.name else '' end,
		-- What goes with it: a recurring tournament's other nights, a league's other seasons
		'others', (select count(*) from public.tbl_competitions o
			where o.series_id = v_s.id and o.id <> v_c.id and o.night_stage_id is null),
		'championships', coalesce((
			select jsonb_agg(jsonb_build_object(
				'championship_id', ch.id,
				'name', ch.name,
				'events', coalesce((select jsonb_agg(n.event order by n.day desc, n.event)
					from (select e.event, max(e.day) as day from private.tdc_championship_names(ch.id) e group by e.event) n), '[]'::jsonb),
				'seasons', coalesce((select jsonb_agg(n.season order by n.day desc, n.season)
					from (select e.season, max(e.day) as day from private.tdc_championship_names(ch.id) e
						where e.season <> '' group by e.season) n), '[]'::jsonb)
			) order by lower(ch.name))
			from public.tbl_championships ch), '[]'::jsonb));
end;
$$;

-- Each event of a championship as its banner names it: event, season (empty
-- where a tournament's series has its own name), and its day
create function private.tdc_championship_names(p_championship_id uuid)
returns table (event text, season text, day date)
language sql
stable
security definer
set search_path = ''
as $$
	select case when s.called = 'league' then s.name else c.name end,
		case when s.called = 'league' then c.name when s.name <> c.name then s.name else '' end,
		coalesce(c.starts_on, c.created_at::date)
	from private.tdc_championship_events(p_championship_id) c
	join public.tbl_series s on s.id = c.series_id;
$$;
revoke execute on function private.tdc_championship_names(uuid) from public, anon, authenticated;

-- ─── The write ───
create function public.tdc_set_event_championship(p_competition_id uuid, p_championship_id uuid,
	p_event text default null, p_season text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_c      public.tbl_competitions;
	v_s      public.tbl_series;
	v_event  text := btrim(coalesce(p_event, ''));
	v_season text := btrim(coalesce(p_season, ''));
begin
	select * into v_c from public.tbl_competitions where id = p_competition_id;
	if v_c.id is null then
		raise exception 'TDC (Error): event % not found.', p_competition_id;
	end if;
	select * into v_s from public.tbl_series where id = v_c.series_id;
	if p_championship_id is not null
		and not exists (select 1 from public.tbl_championships where id = p_championship_id) then
		raise exception 'TDC (Error): championship % not found.', p_championship_id;
	end if;
	if not private.tdc_can_run_championship(coalesce(p_championship_id, v_s.championship_id)) then
		raise exception 'Only the site owner puts an event in a championship.';
	end if;
	if v_c.night_stage_id is not null then
		raise exception 'A league night''s own tournament goes with its league. Add the league instead.';
	end if;

	-- Out: every name stays
	if p_championship_id is null then
		update public.tbl_series set championship_id = null where id = v_s.id;
		return;
	end if;

	if char_length(v_event) not between 2 and 120 then
		raise exception 'The event''s name is 2 to 120 characters.';
	end if;
	if char_length(v_season) not between 2 and 120 then
		raise exception 'The season''s name is 2 to 120 characters.';
	end if;

	update public.tbl_series
	set championship_id = p_championship_id,
		name = case when called = 'league' then v_event else v_season end,
		name_own = true
	where id = v_s.id;
	update public.tbl_competitions
	set name = case when v_s.called = 'league' then v_season else v_event end
	where id = v_c.id;
end;
$$;

revoke execute on function public.tdc_event_championship(uuid) from public, anon;
revoke execute on function public.tdc_set_event_championship(uuid, uuid, text, text) from public, anon;
grant execute on function public.tdc_event_championship(uuid) to authenticated;
grant execute on function public.tdc_set_event_championship(uuid, uuid, text, text) to authenticated;
