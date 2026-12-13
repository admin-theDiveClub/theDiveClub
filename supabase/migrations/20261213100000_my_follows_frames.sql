-- The frames behind the rating of each player you follow, in one read, for the home
-- page's Players pop-up (UV, 13 Dec: "Show all following players in player rating order").
--
-- The rating is worked out in the browser (TDCStar.rating, scripts/player-star.js) from the
-- frames tdc_player_profile gives. They are taken from that function here, so the pop-up
-- and the profile can never disagree: finished singles frames, and a director's published
-- score where a match has none. Only what the rating counts is sent on.

create function public.tdc_my_follows_frames()
returns table (player_id uuid, frames jsonb)
language sql
stable
security definer
set search_path = ''
as $$
	select w.player_id,
		coalesce((
			select jsonb_agg(jsonb_build_object('won', f -> 'won', 'broke', f -> 'broke',
				'result_event', f -> 'result_event', 'break_outcome', f -> 'break_outcome'))
			from jsonb_array_elements(public.tdc_player_profile(w.player_id) -> 'frames') f
		), '[]'::jsonb)
	from public.tdc_my_follows() w;
$$;

comment on function public.tdc_my_follows_frames() is
	'The frames the rating counts, of each player the person asking follows (UV, 13 Dec): the home page''s Players pop-up.';

revoke execute on function public.tdc_my_follows_frames() from public, anon;
grant execute on function public.tdc_my_follows_frames() to authenticated;
