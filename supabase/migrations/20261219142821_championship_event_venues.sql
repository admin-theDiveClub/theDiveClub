-- Every event card shows its venue's picture where the event has none (UV,
-- 19 Dec: "Let all events inherit venue pic where venue pic is available").
-- The lists already read each event's venues (tdc_competitions_list); the
-- championship's page reads them here.
--
--   tdc_championship_view(id)   + each event's venues, in order: id, name,
--                                 picture_path (as the lists give them)
--
-- Patched from the live text (20261219073603_championship_page), changed
-- only there. Venues are already shown to anybody on every list.

CREATE OR REPLACE FUNCTION public.tdc_championship_view(p_championship_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_uid uuid := (select auth.uid());
	v_ch  public.tbl_championships;
	v_out jsonb;
begin
	select * into v_ch from public.tbl_championships where id = p_championship_id;
	if v_ch.id is null then
		return null;
	end if;
	if v_uid is null and not exists (select 1 from private.tdc_championship_events(v_ch.id)) then
		return null;
	end if;

	select coalesce(jsonb_agg(jsonb_build_object(
		'series_id', s.id,
		'name', s.name,
		'called', s.called,
		'category', s.category,
		'picture_path', s.picture_path,
		'events', coalesce((
			select jsonb_agg(jsonb_build_object(
				'competition_id', c.id,
				'name', c.name,
				'year', extract(year from coalesce(c.starts_on, c.created_at::date))::int,
				'starts_on', c.starts_on,
				'ends_on', c.ends_on,
				'status', c.status,
				'picture_path', c.picture_path,
				'venues', case when s.called = 'league' then private.tdc_season_venue_list(c.id) else private.tdc_tournament_venue_list(c.id) end,
				'places', case
					when not private.tdc_is_tournament(c.id) then null
					when v_uid is null and not c.public_shows_players then null
					else coalesce((
						select jsonb_agg(jsonb_build_object(
							'place', pl.place,
							'name', p.display_name,
							'picture', p.avatar_path
						) || case when v_uid is not null then jsonb_build_object('player_id', p.id) else '{}'::jsonb end
						order by pl.place, p.display_name)
						from private.tdc_tournament_places(c.id) pl
						join public.tbl_players p on p.id = pl.player_id
						where pl.place <= 2), '[]'::jsonb)
				end
			) order by coalesce(c.starts_on, c.created_at::date) desc, c.created_at desc)
			from private.tdc_championship_events(v_ch.id) c
			where c.series_id = s.id), '[]'::jsonb)
	) order by array_position(private.tdc_series_categories(), s.category) nulls last, lower(s.name)), '[]'::jsonb)
	into v_out
	from public.tbl_series s
	where s.championship_id = v_ch.id
		and (v_uid is not null or exists (select 1 from private.tdc_championship_events(v_ch.id) c where c.series_id = s.id));

	return jsonb_build_object(
		'championship', jsonb_build_object('championship_id', v_ch.id, 'name', v_ch.name,
			'i_run_it', v_uid is not null and private.tdc_can_run_championship(v_ch.id)),
		'categories', to_jsonb(private.tdc_series_categories()),
		'series', v_out);
end;
$function$

;
