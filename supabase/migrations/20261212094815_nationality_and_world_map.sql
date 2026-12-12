-- A player's nationality, a venue's place on the world map, and what the home page's map shows
-- (UV, 12 Dec: "for every nationality of player we have on the site, we highlight their country in
-- green ... For every affiliated club, we show their approximate position on the map as a yellow
-- dot"; DECISIONS 12 Dec, "The world map"; docs/systems/foundations.md, "The home page's map").
--
--   tbl_players.nationality   two letters (ISO 3166), optional; the player writes their own, as they
--     do their names. Told with a profile (tdc_player_profile), to somebody signed in. Which codes
--     are offered is the page's (scripts/countries.js).
--   tbl_venues.latitude, longitude   together or not at all; told by tdc_venue, set by whoever may
--     edit the venue through tdc_set_venue_position. tdc_update_venue is left alone: it writes every
--     detail it is given, so a page from before this would have cleared them.
--   tdc_world_map()   for anybody, signed in or not: the codes of the nationalities players have
--     given, each once, and the active venues' places. No player, no count, no name.
--   private.tdc_merge_players   a walk-in's record joined to an account keeps the nationality the
--     account gave. No new table refers to a player.

alter table public.tbl_players
	add column nationality text
	constraint tbl_players_nationality_shape check (nationality ~ '^[A-Z]{2}$');
comment on column public.tbl_players.nationality is 'The country they give as theirs, two letters (ISO 3166). Optional.';
grant update (nationality) on public.tbl_players to authenticated;

alter table public.tbl_venues
	add column latitude numeric(7, 4),
	add column longitude numeric(7, 4),
	add constraint tbl_venues_latitude_range check (latitude between -90 and 90),
	add constraint tbl_venues_longitude_range check (longitude between -180 and 180),
	add constraint tbl_venues_position_whole check ((latitude is null) = (longitude is null));
comment on column public.tbl_venues.latitude is 'Its place on the home page''s world map, with longitude. Approximate.';

-- The four clubs there are, by their part of town
update public.tbl_venues v
set latitude = p.latitude, longitude = p.longitude
from (values
	('the-dive-club', -26.0140, 28.0180),
	('billiard-cafe-rivonia', -26.0570, 28.0600),
	('billiard-cafe-randpark-ridge', -26.1000, 27.9500),
	('basils-billiards', -26.0330, 28.0440)
) as p(slug, latitude, longitude)
where v.slug = p.slug;

create function public.tdc_set_venue_position(p_venue_id uuid, p_latitude numeric, p_longitude numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if not exists (select 1 from public.tbl_venues where id = p_venue_id) then
		raise exception 'TDC (Error): venue % not found.', p_venue_id;
	end if;
	if not private.tdc_can_edit_venue(p_venue_id) then
		raise exception 'Only an owner or admin of this venue can change its details.';
	end if;
	if (p_latitude is null) <> (p_longitude is null) then
		raise exception 'A map position is two numbers: the latitude, then the longitude.';
	end if;
	if p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
		raise exception 'That is not a place on the map: the latitude is from -90 to 90 and the longitude from -180 to 180.';
	end if;
	update public.tbl_venues set latitude = p_latitude, longitude = p_longitude where id = p_venue_id;
end;
$$;
revoke execute on function public.tdc_set_venue_position(uuid, numeric, numeric) from public, anon;
grant execute on function public.tdc_set_venue_position(uuid, numeric, numeric) to authenticated;

create function public.tdc_world_map()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
	select jsonb_build_object(
		'countries', coalesce((
			select jsonb_agg(c.nationality order by c.nationality)
			from (select distinct p.nationality from public.tbl_players p where p.nationality is not null) c
		), '[]'::jsonb),
		'clubs', coalesce((
			select jsonb_agg(jsonb_build_object('latitude', v.latitude, 'longitude', v.longitude) order by v.latitude, v.longitude)
			from public.tbl_venues v
			where v.active and v.latitude is not null
		), '[]'::jsonb)
	);
$$;
revoke execute on function public.tdc_world_map() from public;
grant execute on function public.tdc_world_map() to anon, authenticated;

-- tdc_venue: its place too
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
		'latitude', v.latitude,
		'longitude', v.longitude,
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

-- tdc_player_profile: the nationality too
CREATE OR REPLACE FUNCTION public.tdc_player_profile(p_player_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me uuid;
	v_out jsonb;
begin
	if (select auth.uid()) is null then
		raise exception 'Sign in to see a player''s profile.';
	end if;
	if not exists (select 1 from public.tbl_players p where p.id = p_player_id) then
		raise exception 'No player with that id. Check the link.';
	end if;
	select p.id into v_me from public.tbl_players p where p.user_id = (select auth.uid());

	with in_match as (
		-- The side of the frames they are in, as tdc_my_matches reads it; a
		-- singles match naming them; a team night's squad (never the order).
		select x.match_id, min(x.side) as side
		from (
			select f.match_id, fp.side
			from public.tbl_frame_participants fp
			join public.tbl_frames f on f.id = fp.frame_id
			where fp.player_id = p_player_id
			union all
			select m.id, case when m.home_player_id = p_player_id then 'home' else 'away' end
			from public.tbl_matches m
			where p_player_id in (m.home_player_id, m.away_player_id)
			-- Doubles (20261119124608): any seat, before a frame is played too.
			union all
			select m.id, case s.entity_id when m.home_entity_id then 'home' else 'away' end
			from public.tbl_members s
			join public.tbl_entities pr on pr.id = s.entity_id and pr.kind = 'pair' and not pr.saved
			join public.tbl_matches m on s.entity_id in (m.home_entity_id, m.away_entity_id)
			where s.player_id = p_player_id
			union all
			select q.match_id, q.side
			from public.tbl_league_match_squad q
			where q.player_id = p_player_id
		) x
		group by x.match_id
	),
	counted as (
		select m.id, m.home_side_kind, m.away_side_kind, m.home_player_id, m.away_player_id,
			m.home_team_id, m.away_team_id, m.rules, m.status, s.side,
			-- Doubles (20261119124608): listed, never counted in singles numbers (UV, 19 Nov).
			exists (select 1 from public.tbl_entities d
				join public.tbl_members ds on ds.entity_id = d.id
				where d.id in (m.home_entity_id, m.away_entity_id) and d.kind = 'pair' and not d.saved) as doubles,
			coalesce(m.started_at, m.scheduled_at, m.created_at) as played_at,
			(select case when s.side = 'home' then ms.home_score else ms.away_score end from private.tdc_match_score(m.id) ms)::integer as mine,
			(select case when s.side = 'home' then ms.away_score else ms.home_score end from private.tdc_match_score(m.id) ms)::integer as theirs
		from in_match s
		join public.tbl_matches m on m.id = s.match_id
	)
	select jsonb_build_object(
		'player', (
			select jsonb_build_object(
				'player_id', p.id,
				'display_name', p.display_name,
				'full_name', nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
				'surname', nullif(trim(p.last_name), ''),
				'avatar_path', p.avatar_path,
				'nationality', p.nationality,
				'since', p.created_at,
				'verified', exists (
					select 1 from public.tbl_player_identifiers i
					join public.tbl_identifier_verifications v on v.identifier_id = i.id
					where i.player_id = p.id and v.revoked_at is null),
				'is_me', p.id is not distinct from v_me
			)
			from public.tbl_players p where p.id = p_player_id
		),
		'matches', coalesce((
			select jsonb_agg(jsonb_build_object(
				'match_id', c.id,
				'status', c.status,
				'played_at', c.played_at,
				'kind', case when lf.league_season_id is not null then 'league'
					when tf.tournament_id is not null then 'tournament' else 'social' end,
				'competition', coalesce(lg.name, tn.name),
				'league_season_id', lf.league_season_id,
				'discipline', c.rules ->> 'discipline',
				'team_match', c.home_side_kind = 'team' and c.away_side_kind = 'team',
				'my_side', c.side,
				'my_team', mt.name,
				'opponent', case when op_kind = 'team' then coalesce(ot.name, 'Team')
					else coalesce(private.tdc_doubles_side_name(c.id, case when c.side = 'home' then 'away' else 'home' end),
						op.display_name, 'TDC (Error)') end,
				-- Doubles (20261119124608): the flag the page counts by, and the
				-- partner(s), "Bob" (every other seat of their side, in order).
				'doubles', c.doubles,
				'partner', case when c.doubles then (
					select string_agg(coalesce(pp.display_name, 'TDC (Error)'), ' & ' order by sp.seat)
					from public.tbl_matches sm
					join public.tbl_entities pr
						on pr.id = case c.side when 'home' then sm.home_entity_id else sm.away_entity_id end
						and pr.kind = 'pair' and not pr.saved
					join public.tbl_members sp on sp.entity_id = pr.id
					left join public.tbl_players pp on pp.id = sp.player_id
					where sm.id = c.id and sp.player_id <> p_player_id) end,
				'opponent_player_id', op.id,
				'opponent_avatar', case when op_kind = 'team' then null else op.avatar_path end,
				'opponent_team_id', ot.id,
				'opponent_team_picture', ot.picture_path,
				'mine', c.mine,
				'theirs', c.theirs,
				'venues', private.tdc_match_venue_list(c.id)
			) order by c.played_at desc)
			from counted c
			cross join lateral (select case when c.side = 'home' then c.away_side_kind else c.home_side_kind end as op_kind) k
			left join public.tbl_players op
				on op.id = case when c.side = 'home' then c.away_player_id else c.home_player_id end
			left join lateral private.tdc_team_of(
				case when c.side = 'home' then c.away_team_id else c.home_team_id end) ot on true
			left join lateral private.tdc_team_of(
				case when c.side = 'home' then c.home_team_id else c.away_team_id end) mt on true
			left join lateral (select private.tdc_league_season_of_match(c.id) as league_season_id) lf on true
			left join public.tbl_competitions ls on ls.id = lf.league_season_id
			left join public.tbl_series lg on lg.id = ls.series_id
			left join lateral (select private.tdc_match_competition(c.id) as tournament_id) tf on true
			left join public.tbl_competitions tn on tn.id = tf.tournament_id
		), '[]'::jsonb),
		'frames', coalesce((
			select jsonb_agg(jsonb_build_object(
				'match_id', f.match_id,
				'frame_no', f.frame_no,
				'at', coalesce(f.ended_at, f.started_at, c.played_at),
				'won', coalesce(f.winner_side = fp.side, false),
				'broke', case when f.break_side is null then null else f.break_side = fp.side end,
				'result_event', f.result_event,
				'break_outcome', f.break_outcome,
				-- The player across the table in this frame (UV, 20 Nov), by name, for the
				-- form's rows; a team night's frame names the individual, not their team.
				'opponent', (select q.display_name from public.tbl_frame_participants x
					join public.tbl_players q on q.id = x.player_id
					where x.frame_id = f.id and x.side <> fp.side limit 1)
			) order by c.played_at desc, f.frame_no)
			from counted c
			join public.tbl_frames f on f.match_id = c.id and f.status = 'complete'
			join public.tbl_frame_participants fp on fp.frame_id = f.id and fp.player_id = p_player_id
			where c.status = 'complete'   -- what is counted: finished matches only
				and not c.doubles         -- and singles numbers only (20261119124608)
		), '[]'::jsonb)
		-- A director's entered score with no frames (28 Nov): counted as that many
		-- frames, won and lost, so the star and the rating see the result. Who broke
		-- and how the frame ended are unknown (null): such frames count for the win
		-- rate only. Published scores of finished singles matches, never a draft and
		-- never the draw's "Moved through on the draw" (a player dragged through, not
		-- a result). The winner's frames come last, so a streak ends on the result.
		|| coalesce((
			select jsonb_agg(jsonb_build_object(
				'match_id', c.id,
				'frame_no', g.n,
				'at', c.played_at,
				'won', case when c.mine >= c.theirs then g.n > c.theirs else g.n <= c.mine end,
				'broke', null,
				'result_event', null,
				'break_outcome', null,
				'opponent', op.display_name,
				'entered', true
			) order by c.played_at desc, g.n)
			from counted c
			join public.tbl_match_result_override o on o.match_id = c.id
			cross join lateral generate_series(1, c.mine + c.theirs) g(n)
			left join public.tbl_players op
				on op.id = case when c.side = 'home' then c.away_player_id else c.home_player_id end
			where c.status = 'complete'
				and not c.doubles
				and c.home_side_kind = 'player' and c.away_side_kind = 'player'
				and o.published_at is not null
				and o.reason <> 'Moved through on the draw'
				and not exists (select 1 from public.tbl_frames f
					where f.match_id = c.id and f.status = 'complete')
		), '[]'::jsonb),
		'teams', coalesce((
			select jsonb_agg(jsonb_build_object(
				'league_season_id', ls.id,
				'season_name', ls.name,
				'league_id', lg.id,
				'league_name', lg.name,
				'league_picture', lg.picture_path,
				'discipline', private.tdc_rules_for_league_season(ls.id) ->> 'discipline',
				'rules', private.tdc_rules_for_league_season(ls.id),
				'team_id', t.id,
				'team_name', t.name,
				'team_picture', t.picture_path,
				'is_captain', coalesce(e.is_captain, false),
				'status', e.status,
				'venues', private.tdc_season_venue_list(ls.id)
			) order by ls.created_at desc)
			from private.tdc_league_entrant(p_player_id) e
			join public.tbl_competitions ls on ls.id = e.league_season_id
			join public.tbl_series lg on lg.id = ls.series_id
			left join lateral private.tdc_team_of(e.team_id) t on true
			where e.status in ('active', 'inactive')
		), '[]'::jsonb)
	) into v_out;

	return v_out;
end;
$function$;

-- private.tdc_merge_players: the account's own nationality is kept
CREATE OR REPLACE FUNCTION private.tdc_merge_players(p_keep_id uuid, p_remove_id uuid, p_user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_keep   public.tbl_players%rowtype;
	v_remove public.tbl_players%rowtype;
	v_keep_solo   uuid;
	v_remove_solo uuid;
begin
	select * into v_keep   from public.tbl_players where id = p_keep_id   for update;
	select * into v_remove from public.tbl_players where id = p_remove_id for update;

	if v_keep.id is null or v_remove.id is null then
		raise exception 'TDC (Error): player record not found.';
	end if;
	if v_keep.id = v_remove.id then
		raise exception 'TDC (Error): cannot join a player record with itself.';
	end if;
	if v_keep.user_id is not null then
		raise exception 'That record is already linked to an account.';
	end if;
	if v_keep.player_type not in ('walk_in', 'guest') then
		raise exception 'TDC (Error): only walk-in or guest records can be linked to an account.';
	end if;
	if v_remove.user_id is distinct from p_user_id then
		raise exception 'TDC (Error): the account does not match the selected player.';
	end if;

	-- Two different SA IDs can't be joined automatically. (The same SA ID can't be on two records.)
	if exists (select 1 from public.tbl_player_identifiers where player_id = p_keep_id   and kind = 'sa_id')
	   and exists (select 1 from public.tbl_player_identifiers where player_id = p_remove_id and kind = 'sa_id') then
		raise exception 'Both records have an SA ID on file. Please ask an owner or admin to resolve this.';
	end if;

	-- If the two records ever faced each other, joining them would make a match
	-- or a frame have the same player on both sides. Say so plainly rather than
	-- letting a check constraint fail with something nobody can act on.
	if exists (
		select 1 from public.tbl_matches
		where (home_player_id = p_keep_id   and away_player_id = p_remove_id)
		   or (home_player_id = p_remove_id and away_player_id = p_keep_id)
	) then
		raise exception 'These two records are recorded as having played against each other. Please ask an owner or admin to resolve this.';
	end if;

	if exists (
		select 1
		from public.tbl_frame_participants a
		join public.tbl_frame_participants b on b.frame_id = a.frame_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are recorded as having played in the same frame. Please ask an owner or admin to resolve this.';
	end if;

	-- Doubles (20261119124608): two seats of one match, partners or
	-- opponents, before any frame is played. Joined, one player would hold
	-- two seats.
	if exists (
		select 1
		from public.tbl_match_side_players a
		join public.tbl_match_side_players b on b.match_id = a.match_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are both in the same match. Please ask an owner or admin to resolve this.';
	end if;

	if exists (
		select 1
		from public.tbl_league_season_entrants a
		join public.tbl_league_season_entrants b on b.league_season_id = a.league_season_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are both entered in the same league season. Please ask an owner or admin to resolve this.';
	end if;

	-- Competitions (20261203083444). A player has one place in a competition
	-- and is in one of its entries at most, so two records in the same
	-- competition cannot become one player: by their places in it, or by
	-- being in two of its entries (two solo entries, or one alone and one in
	-- a pair or team).
	if exists (
		select 1
		from public.tbl_members a
		join public.tbl_members b on b.competition_id = a.competition_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) or exists (
		select 1
		from public.tbl_members a
		join public.tbl_entries ea on ea.entity_id = a.entity_id
		join public.tbl_entries eb on eb.competition_id = ea.competition_id
		join public.tbl_members b on b.entity_id = eb.entity_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are both entered in the same competition. Please ask an owner or admin to resolve this.';
	end if;

	-- Two seats of one pair or team: joined, one player would hold both.
	if exists (
		select 1
		from public.tbl_members a
		join public.tbl_members b on b.entity_id = a.entity_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are in the same team or pair. Please ask an owner or admin to resolve this.';
	end if;

	-- The two sides of one match (20261203083448), whatever kind of side,
	-- before any frame is played: the entity form of the doubles guard above.
	if exists (
		select 1
		from public.tbl_matches m
		join public.tbl_members a on a.entity_id in (m.home_entity_id, m.away_entity_id)
		join public.tbl_members b on b.entity_id in (m.home_entity_id, m.away_entity_id)
			and b.entity_id <> a.entity_id
		where a.player_id = p_keep_id and b.player_id = p_remove_id
	) then
		raise exception 'These two records are both in the same match. Please ask an owner or admin to resolve this.';
	end if;

	-- ── Move everything that points at the signup record onto the walk-in record ──
	update public.tbl_player_identifiers set player_id = p_keep_id where player_id = p_remove_id;
	update public.tbl_players set guest_of_player_id = p_keep_id where guest_of_player_id = p_remove_id;

	-- Credits: the only time ledger rows may change owner. The switch is on for this transaction step only.
	perform set_config('tdc.ledger_merge', 'on', true);
	update public.tbl_credit_ledger set player_id = p_keep_id where player_id = p_remove_id;
	perform set_config('tdc.ledger_merge', 'off', true);

	-- Redeem codes keep a full history and refuse direct edits, so the same
	-- controlled-write switch the redeem and void functions use is needed here.
	perform set_config('tdc.redeem_write', 'on', true);
	update public.tbl_redeem_codes set redeemed_player_id = p_keep_id where redeemed_player_id = p_remove_id;
	perform set_config('tdc.redeem_write', 'off', true);

	-- Credit top-ups (20261124112328). Restrict on delete, so without this a claim by an
	-- account that had ever asked for credits would fail on deleting the signup record.
	-- The rows refuse direct edits, so the top-up functions' write switch is needed here.
	perform set_config('tdc.top_up_write', 'on', true);
	update public.tbl_credit_top_ups set player_id = p_keep_id where player_id = p_remove_id;
	perform set_config('tdc.top_up_write', 'off', true);

	-- The cart (20261124125407). Cascades on delete, so without this a claim would quietly
	-- empty the account's cart. A walk-in has no account and so no cart; if it somehow
	-- has a line for the same product, the account's stands (as the notification settings).
	delete from public.tbl_shop_cart_items k
	where k.player_id = p_keep_id
		and exists (select 1 from public.tbl_shop_cart_items r where r.player_id = p_remove_id and r.product_id = k.product_id);
	update public.tbl_shop_cart_items set player_id = p_keep_id where player_id = p_remove_id;

	-- Shop orders (20261124152509). Restrict on delete, so without this a claim by an account
	-- that had ever ordered would fail on deleting the signup record. The rows refuse direct
	-- edits, so the order functions' write switch is needed here. The ledger rows linked to
	-- them have already moved above.
	perform set_config('tdc.order_write', 'on', true);
	update public.tbl_shop_orders set player_id = p_keep_id where player_id = p_remove_id;
	perform set_config('tdc.order_write', 'off', true);

	-- Receipt emails (20261124170346). The switches cascade on delete, so without this a claim
	-- would turn every email back on; where both somehow have one for the same email, the
	-- account's stands (as the notification settings). The queue would vanish with the record.
	delete from public.tbl_email_prefs k
	where k.player_id = p_keep_id
		and exists (select 1 from public.tbl_email_prefs r where r.player_id = p_remove_id and r.kind = k.kind);
	update public.tbl_email_prefs set player_id = p_keep_id where player_id = p_remove_id;
	update public.tbl_shop_emails set player_id = p_keep_id where player_id = p_remove_id;

	-- Matches and frames. The match rows matter as much as the frames: a side of
	-- a match is a player id, and losing it would orphan a whole scorecard.
	-- The frame writes now pass the rank guard as well as the lock, so they go
	-- through the same unlock the delete path uses: a merge is bookkeeping,
	-- not somebody trying to change a score.
	perform set_config('tdc.card_unlock', 'on', true);
	update public.tbl_matches set home_player_id = p_keep_id where home_player_id = p_remove_id;
	update public.tbl_matches set away_player_id = p_keep_id where away_player_id = p_remove_id;
	-- Match referee (20261024162559). Set null on delete, so without this a
	-- claim would quietly forget who was refereeing.
	update public.tbl_matches set referee_player_id = p_keep_id where referee_player_id = p_remove_id;

	update public.tbl_frames set referee_player_id = p_keep_id where referee_player_id = p_remove_id;
	update public.tbl_frames set break_player_id   = p_keep_id where break_player_id   = p_remove_id;
	update public.tbl_frame_participants set player_id = p_keep_id where player_id = p_remove_id;
	-- Doubles seats (20261119124608), restrict on delete like the match's own columns.
	update public.tbl_match_side_players set player_id = p_keep_id where player_id = p_remove_id;
	perform set_config('tdc.card_unlock', 'off', true);

	-- Competitions. Both of these cascade on delete, so without them the
	-- signup record's tournament entries and official roles would vanish the
	-- moment it is deleted below — quietly, at the exact moment staff link
	-- the records. Plain updates, not upserts: both tables are unique per
	-- (tournament, player), so a record somehow in the same tournament twice
	-- fails loudly rather than losing one of them.
	update public.tbl_tournament_entrants set player_id = p_keep_id where player_id = p_remove_id;
	update public.tbl_competition_roles   set player_id = p_keep_id where player_id = p_remove_id;

	-- What this person has been told. Added 20261022100000.
	--
	-- Load-bearing, despite notifications needing an account: the record
	-- being *removed* here is the signup record — the one with the account,
	-- and therefore the only one that can have notifications. The walk-in
	-- record survives and inherits the login. Without this line, claiming a
	-- walk-in would silently wipe everything that account had been told.
	--
	-- The settings move too (20261024090641). They were left out on the
	-- grounds that p_keep_id is a walk-in and has none, but the settings that
	-- matter are the account's, on p_remove_id, and deleting that record took
	-- them with it: somebody who had turned league notifications off had them
	-- back on after a claim. If both somehow have a setting for a category,
	-- the account's wins (UV, 24 Oct: always the account's).
	update public.tbl_notifications set player_id = p_keep_id where player_id = p_remove_id;

	delete from public.tbl_notification_prefs k
	where k.player_id = p_keep_id
		and exists (select 1 from public.tbl_notification_prefs r
			where r.player_id = p_remove_id and r.category = k.category);
	update public.tbl_notification_prefs set player_id = p_keep_id where player_id = p_remove_id;

	-- League seasons (20261022180000). Unique per (season, player), so a record
	-- somehow entered twice fails loudly rather than losing one of the two —
	-- the same stance as the tournament entries above, with the friendly
	-- message the guards at the top give.
	update public.tbl_league_season_entrants set player_id = p_keep_id where player_id = p_remove_id;

	-- Tonight's squad and lineup (20261022230000, missing until 20261024090641).
	-- The squad cascades and the order is set null, so a claim used to take a
	-- league player out of every squad and leave their lineup positions empty.
	--
	-- A walk-in cannot be a league player, so it cannot be in either table
	-- through any function. If it somehow is, in a match where the account is
	-- too, the account's place stands and the walk-in's goes (UV, 24 Oct):
	-- its squad row is deleted and its positions emptied, which is what a
	-- captain clearing a position leaves. Matched on the match, not the side,
	-- so one person never ends up in one team's lineup and the other's squad.
	update public.tbl_league_match_order k
	set player_id = null
	where k.player_id = p_keep_id
		and (
			exists (select 1 from public.tbl_league_match_squad r where r.match_id = k.match_id and r.player_id = p_remove_id)
			or exists (select 1 from public.tbl_league_match_order r where r.match_id = k.match_id and r.player_id = p_remove_id)
		);
	delete from public.tbl_league_match_squad k
	where k.player_id = p_keep_id
		and (
			exists (select 1 from public.tbl_league_match_squad r where r.match_id = k.match_id and r.player_id = p_remove_id)
			or exists (select 1 from public.tbl_league_match_order r where r.match_id = k.match_id and r.player_id = p_remove_id)
		);
	update public.tbl_league_match_squad set player_id = p_keep_id where player_id = p_remove_id;
	update public.tbl_league_match_order set player_id = p_keep_id where player_id = p_remove_id;

	-- Added 20261022180000, found while reading this function for leagues.
	-- Neither table was here. tbl_match_events.player_id is ON DELETE RESTRICT,
	-- so a signup record that had ever submitted or answered a card made the
	-- delete below fail with a raw foreign-key error — loud, not lossy, but a
	-- walk-in claim would simply not go through. tbl_deleted_matches is set
	-- null (or restrict, for deleted_by), which would have forgotten who
	-- removed a match. Plain updates: neither table has a uniqueness rule on
	-- the player, so there is nothing to collide with.
	update public.tbl_match_events   set player_id = p_keep_id where player_id = p_remove_id;
	update public.tbl_deleted_matches set home_player_id = p_keep_id where home_player_id = p_remove_id;
	update public.tbl_deleted_matches set away_player_id = p_keep_id where away_player_id = p_remove_id;
	-- Doubles (20261119124608): arrays, so no foreign key would catch them.
	update public.tbl_deleted_matches set home_players = array_replace(home_players, p_remove_id, p_keep_id)
		where p_remove_id = any (home_players);
	update public.tbl_deleted_matches set away_players = array_replace(away_players, p_remove_id, p_keep_id)
		where p_remove_id = any (away_players);
	update public.tbl_deleted_matches set deleted_by     = p_keep_id where deleted_by     = p_remove_id;

	-- Who set a score by hand, and who changed a frame. Both "on delete set
	-- null", so these forget the person rather than blocking.
	update public.tbl_match_result_override set set_by = p_keep_id where set_by = p_remove_id;
	update public.tbl_frame_edit set edited_by_player_id = p_keep_id where edited_by_player_id = p_remove_id;

	-- Asking to join a team (20261105153021). Cascades on delete, so without
	-- this a claim would quietly take back every request the account made.
	-- Unique per (team, player): where both asked the same team, the
	-- account's request stands and the walk-in's goes.
	delete from public.tbl_team_join_requests k
	where k.player_id = p_keep_id
		and exists (select 1 from public.tbl_team_join_requests r
			where r.player_id = p_remove_id and r.team_id = k.team_id);
	update public.tbl_team_join_requests set player_id = p_keep_id where player_id = p_remove_id;

	-- Following (this migration). Cascades on delete, so without this a claim
	-- would quietly lose everyone following the walk-in or the account, and
	-- everyone the account follows. The two records following each other would
	-- become somebody following themselves, so that goes first; where both
	-- follow the same player, or the same player follows both, one row stands.
	delete from public.tbl_player_follows
	where (follower_id = p_remove_id and followed_id = p_keep_id)
		or (follower_id = p_keep_id and followed_id = p_remove_id);
	delete from public.tbl_player_follows k
	where k.follower_id = p_keep_id
		and exists (select 1 from public.tbl_player_follows r
			where r.follower_id = p_remove_id and r.followed_id = k.followed_id);
	update public.tbl_player_follows set follower_id = p_keep_id where follower_id = p_remove_id;
	delete from public.tbl_player_follows k
	where k.followed_id = p_keep_id
		and exists (select 1 from public.tbl_player_follows r
			where r.followed_id = p_remove_id and r.follower_id = k.follower_id);
	update public.tbl_player_follows set followed_id = p_keep_id where followed_id = p_remove_id;

	-- Devices (20261113164109). The account's record is the one with rows:
	-- a walk-in has no sign-in, so it never records one. Moved rather than
	-- left to the cascade, or a claim would lose the account's history of
	-- using the app. Where both somehow have the same device, the two are
	-- folded together.
	insert into public.tbl_player_devices (player_id, os, browser, installed, first_seen, last_seen, days_seen)
	select p_keep_id, d.os, d.browser, d.installed, d.first_seen, d.last_seen, d.days_seen
	from public.tbl_player_devices d where d.player_id = p_remove_id
	on conflict (player_id, os, browser, installed) do update
		set first_seen = least(public.tbl_player_devices.first_seen, excluded.first_seen),
			last_seen  = greatest(public.tbl_player_devices.last_seen, excluded.last_seen),
			days_seen  = public.tbl_player_devices.days_seen + excluded.days_seen;
	delete from public.tbl_player_devices where player_id = p_remove_id;

	-- Discrepancies accepted (20261117054351). Set null on delete, so without
	-- this a claim would forget who accepted; and a forgotten acceptor stops
	-- counting as the entry a later change overruled.
	update public.tbl_frame_change_accept set accepted_by_player_id = p_keep_id where accepted_by_player_id = p_remove_id;

	-- Connection requests (20261127134429). Both players cascade on delete.
	-- Any ask about either record as a walk-in is over: the walk-in is now an
	-- account (and the ask being answered is one of these). An ask to the
	-- account about some other walk-in moves with the account, as its
	-- notifications do.
	delete from public.tbl_player_connect_requests where walk_in_player_id in (p_keep_id, p_remove_id);
	update public.tbl_player_connect_requests set account_player_id = p_keep_id where account_player_id = p_remove_id;

	-- Entrant scorers (20261202). The player cascades on delete, so without
	-- this a claim would quietly stop the account scoring for the team it was
	-- linked to. A link the kept record already has is dropped, not doubled.
	delete from public.tbl_tournament_entrant_scorers s
	where s.player_id = p_remove_id
		and exists (
			select 1 from public.tbl_tournament_entrant_scorers k
			where k.entrant_id = s.entrant_id and k.player_id = p_keep_id
		);
	update public.tbl_tournament_entrant_scorers set player_id = p_keep_id where player_id = p_remove_id;

	-- Competitions (20261203083444, 20261203083448). The lasting solo entity:
	-- the walk-in's is kept and takes the account's entries and match sides,
	-- then the account's goes, with its member row (docs/design/competitions.md
	-- §9.3). Entries and matches do not cascade from an entity, so without
	-- this the delete below would fail. Where only the account's exists, it
	-- becomes the walk-in's. The guards above have made sure nothing collides.
	select id into v_keep_solo   from public.tbl_entities where solo_player_id = p_keep_id;
	select id into v_remove_solo from public.tbl_entities where solo_player_id = p_remove_id;

	if v_remove_solo is not null and v_keep_solo is null then
		update public.tbl_entities set solo_player_id = p_keep_id where id = v_remove_solo;
	elsif v_remove_solo is not null then
		update public.tbl_entries set entity_id = v_keep_solo where entity_id = v_remove_solo;
		perform set_config('tdc.card_unlock', 'on', true);
		update public.tbl_matches set home_entity_id = v_keep_solo where home_entity_id = v_remove_solo;
		update public.tbl_matches set away_entity_id = v_keep_solo where away_entity_id = v_remove_solo;
		perform set_config('tdc.card_unlock', 'off', true);
		update public.tbl_deleted_matches set home_entity_id = v_keep_solo where home_entity_id = v_remove_solo;
		update public.tbl_deleted_matches set away_entity_id = v_keep_solo where away_entity_id = v_remove_solo;
		delete from public.tbl_entities where id = v_remove_solo;
	end if;

	-- Every other place the account holds, in a team, a pair or a
	-- competition. Cascades on delete, so without this a claim would quietly
	-- take the account off its teams. Plain update: the guards above refuse
	-- anything it could collide with.
	update public.tbl_members set player_id = p_keep_id where player_id = p_remove_id;

	-- Asking to join a team, as tbl_team_join_requests above: where both
	-- asked the same team, the account's request stands.
	delete from public.tbl_entity_join_requests k
	where k.player_id = p_keep_id
		and exists (select 1 from public.tbl_entity_join_requests r
			where r.player_id = p_remove_id and r.entity_id = k.entity_id);
	update public.tbl_entity_join_requests set player_id = p_keep_id where player_id = p_remove_id;

	-- Remove the signup record first, so its login link is free for the walk-in record.
	delete from public.tbl_players where id = p_remove_id;

	update public.tbl_players
	set user_id            = p_user_id,
		player_type        = 'member',
		guest_of_player_id = null,
		-- Keep the display name chosen at signup; names prefer what staff entered (they saw the ID).
		display_name       = case when v_remove.display_name = 'TDC (No Name)' then v_keep.display_name else v_remove.display_name end,
		first_name         = coalesce(v_keep.first_name, v_remove.first_name),
		last_name          = coalesce(v_keep.last_name,  v_remove.last_name),
		nationality        = coalesce(v_remove.nationality, v_keep.nationality)
	where id = p_keep_id;

	return p_keep_id;
end;
$function$;
