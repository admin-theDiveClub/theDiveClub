-- Visible to public starts on for a new event (UV, 19 Dec). A tournament's
-- create already takes it (tdc_create_tournament's p_is_listed); a league and
-- its first season now take it too, so the page and the New League pop-up can
-- send it. Its default stays off: a caller that does not say (the demo,
-- tdc_demo_make) makes a league nobody else sees, as before.
--
-- The body is the live one, with p_is_listed passed to the season's update.

drop function public.tdc_create_league_with_season(text, jsonb, text);

create function public.tdc_create_league_with_season(p_name text, p_rules jsonb, p_season_name text DEFAULT NULL::text, p_is_listed boolean DEFAULT false) RETURNS uuid
	LANGUAGE plpgsql SECURITY DEFINER
	SET search_path TO ''
	AS $$
declare
	v_league uuid;
	v_id     uuid;
	v_season text := nullif(trim(coalesce(p_season_name, '')), '');
begin
	-- Both in one go, so a league is never left with no season. Each is made
	-- by its own function, with its own checks; the League preset
	-- (docs/design/competitions.md §4) is what those functions start a season
	-- with (accounts only, two reserves), and players joining straight away.
	v_league := public.tdc_create_league(p_name, p_rules);
	v_id := public.tdc_create_league_season(v_league,
		coalesce(v_season, to_char(now() at time zone 'Africa/Johannesburg', 'YYYY')));
	perform public.tdc_update_league_season(p_league_season_id => v_id, p_entry_mode => 'self_confirm',
		p_is_listed => coalesce(p_is_listed, false));
	return v_id;
end;
$$;

comment on function public.tdc_create_league_with_season(text, jsonb, text, boolean) is
	'A league and its first season made together (tdc_create_league, then tdc_create_league_season), for the competition page''s blank league and the New League pop-up. The season is named for the year unless a name is given, and is Visible to public when p_is_listed is true. Returns the season''s id.';

revoke execute on function public.tdc_create_league_with_season(text, jsonb, text, boolean) from public, anon;
grant execute on function public.tdc_create_league_with_season(text, jsonb, text, boolean) to authenticated;
