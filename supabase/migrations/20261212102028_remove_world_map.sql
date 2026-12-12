-- The home page's world map is gone (UV, 12 Dec: "remove the map completely"; DECISIONS 12 Dec,
-- "The world map removed"). What only it used goes with it: tdc_world_map, a venue's place and
-- tdc_set_venue_position (both from 20261212094815). No page on the live site ever called them.
-- A player's nationality stays: it is on Personal details and the profile.

drop function public.tdc_world_map();
drop function public.tdc_set_venue_position(uuid, numeric, numeric);

-- tdc_venue: without the place, as it was before 20261212094815
CREATE OR REPLACE FUNCTION public.tdc_venue(p_venue_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select jsonb_build_object(
		'id', v.id,
		'name', v.name,
		'slug', v.slug,
		'timezone', v.timezone,
		'description', v.description,
		'address', v.address,
		'area', v.area,
		'city', v.city,
		'maps_url', v.maps_url,
		'picture_path', v.picture_path,
		'table_count', v.table_count,
		'table_note', v.table_note,
		'phone', v.phone,
		'whatsapp', v.whatsapp,
		'email', v.email,
		'website_url', v.website_url,
		'instagram_url', v.instagram_url,
		'facebook_url', v.facebook_url,
		'hours_note', v.hours_note,
		'hours', coalesce((
			select jsonb_agg(jsonb_build_object(
				'day', h.day_of_week,
				'opens', to_char(h.opens_at, 'HH24:MI'),
				'closes', to_char(h.closes_at, 'HH24:MI')
			) order by h.day_of_week, h.opens_at)
			from public.tbl_venue_hours h
			where h.venue_id = v.id
		), '[]'::jsonb),
		'people', coalesce((
			select jsonb_agg(jsonb_build_object(
				'player_id', p.id,
				'display_name', p.display_name,
				'avatar_path', p.avatar_path,
				'role', s.role
			) order by case s.role when 'owner' then 0 when 'admin' then 1 else 2 end, p.display_name)
			from public.tbl_venue_staff s
			join public.tbl_players p on p.user_id = s.user_id
			where s.venue_id = v.id
				and (s.role = 'owner' or (select auth.uid()) is not null)
		), '[]'::jsonb),
		'i_manage', private.tdc_can_edit_venue(v.id)
	)
	from public.tbl_venues v
	where v.id = p_venue_id
		and (v.active or private.tdc_has_venue_role(v.id, array['owner', 'admin', 'staff']));
$function$;

-- The four clubs' places were approximate, and are in that migration if ever wanted. The columns'
-- checks go with them.
alter table public.tbl_venues
	drop constraint tbl_venues_position_whole,
	drop column latitude,
	drop column longitude;
