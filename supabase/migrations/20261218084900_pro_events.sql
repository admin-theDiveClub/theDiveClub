-- Pro events (docs/design/pro-events.md): a real tour's events on the site, kept up to date by
-- the feed (supabase/functions/pro-feed), which reads one outside source an hour at most, for
-- every tour together (UV, 18 Dec: "One call an hour or less for all").
--
--   tbl_pro_tours   each tour the owner may switch on, what it follows and how its reads went
--   tbl_pro_links   each outside id paired with ours (an event, a player), so a read changes
--                   only what is new
--   tbl_competitions.pro_tour   marks a pro event: listed like every other event (UV), run and
--                   scored by nobody but its feed (private.tdc_pro_lets, asked inside the two
--                   permission helpers)
--
-- The feed acts as The Dive Club's owner, so every step is one a director's tap takes, and
-- sets the mark tdc.pro_feed to its tour for that transaction alone. Nothing reachable from the
-- API sets it: the functions that do are the service role's only.

-- ─── The tours and the links ───

create table public.tbl_pro_tours (
	id             text primary key
		constraint tbl_pro_tours_id_check check (id in ('snooker', 'premier_league')),
	name           text not null,
	sport          text not null,
	source         text not null,
	is_on          boolean not null default false,
	-- What it follows: the source's event (its own words, as the event list gave it) and ours
	event          jsonb,
	competition_id uuid references public.tbl_competitions (id) on delete set null,
	-- How its reads went. read_at is any call, events_read_at the event list's
	read_at        timestamptz,
	events_read_at timestamptz,
	ok_at          timestamptz,
	failed_at      timestamptz,
	failure        text
		constraint tbl_pro_tours_failure_check check (failure is null or char_length(failure) <= 500)
);
alter table public.tbl_pro_tours enable row level security;
revoke all on public.tbl_pro_tours from public, anon, authenticated;
grant select, update on public.tbl_pro_tours to service_role;

insert into public.tbl_pro_tours (id, name, sport, source) values
	('snooker', 'Snooker main tour', 'snooker', 'SnookerAPI'),
	('premier_league', 'Premier League', 'soccer', 'football-data.org');

create table public.tbl_pro_links (
	tour         text not null references public.tbl_pro_tours (id) on delete cascade,
	kind         text not null
		constraint tbl_pro_links_kind_check check (kind in ('event', 'player')),
	external_ref text not null
		constraint tbl_pro_links_external_ref_check check (char_length(external_ref) between 1 and 64),
	local_id     uuid not null,
	primary key (tour, kind, external_ref)
);
alter table public.tbl_pro_links enable row level security;
revoke all on public.tbl_pro_links from public, anon, authenticated;
grant select on public.tbl_pro_links to service_role;

-- A plain value, not a reference: an event copied into a demo keeps its mark with no tour row there
alter table public.tbl_competitions add column pro_tour text
	constraint tbl_competitions_pro_tour_check check (pro_tour is null or pro_tour in ('snooker', 'premier_league'));

-- ─── Nobody but the feed runs or scores a pro event ───

-- True for anything that is not a pro event, and for a pro event inside its own feed's
-- transaction. Never null.
create function private.tdc_pro_lets(p_competition_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce((
		select c.pro_tour is null or c.pro_tour = coalesce(current_setting('tdc.pro_feed', true), '')
		from public.tbl_competitions c
		where c.id = p_competition_id
	), true);
$$;
revoke execute on function private.tdc_pro_lets(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.tdc_can_run_tournament(p_tournament_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	-- A pro event is run by its feed alone (20261218084900_pro_events).
	select private.tdc_pro_lets(p_tournament_id) and (
	private.tdc_competition_rank(p_tournament_id) >= 100
		or exists (
			select 1 from public.tbl_competitions t
			where t.id = p_tournament_id
				and private.tdc_is_tournament(t.id)
				and t.venue_id is not null
				and private.tdc_has_venue_role(t.venue_id, array['owner', 'admin', 'staff'])
		)
		-- The database following this tournament's confirmed players
		-- (private.tdc_follow_entrants, 20261127175438).
		or coalesce(current_setting('tdc.draw_follow', true), '') = p_tournament_id::text);
$function$;

CREATE OR REPLACE FUNCTION private.tdc_can_edit_match(p_match_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select exists (
		select 1
		from public.tbl_matches m
		where m.id = p_match_id
			and (
				-- Either side's player, in a singles match: the side's solo entity.
				exists (
					select 1
					from public.tbl_entities se
					join public.tbl_players p on p.id = se.solo_player_id
					where se.id in (m.home_entity_id, m.away_entity_id)
						and p.user_id = (select auth.uid())
				)
				-- Doubles (20261119124608): every seat of either side, so a
				-- partner can score frame 1 before they are in any frame. The
				-- side is a pair; its seats are its members.
				or exists (
					select 1
					from public.tbl_members s
					join public.tbl_entities pr on pr.id = s.entity_id and pr.kind = 'pair'
					join public.tbl_players p on p.id = s.player_id
					where s.entity_id in (m.home_entity_id, m.away_entity_id)
						and p.user_id = (select auth.uid())
				)
				-- Anyone who actually played a frame. This is what covers a team
				-- match, where the sides are teams and the people are in frames.
				or exists (
					select 1
					from public.tbl_frames f
					join public.tbl_frame_participants fp on fp.frame_id = f.id
					join public.tbl_players p on p.id = fp.player_id
					where f.match_id = m.id
						and p.user_id = (select auth.uid())
				)
				-- Match referee (20261024162559): this match's own referee,
				-- picked from the players, social or competition alike.
				or exists (
					select 1
					from public.tbl_players p
					where p.user_id = (select auth.uid())
						and p.id = m.referee_player_id
				)
				-- Staff at the venue the match is being played at.
				or (
					m.venue_id is not null
					and private.tdc_has_venue_role(m.venue_id, array['owner', 'admin', 'staff'])
				)
				-- Anyone holding a role in a competition this match belongs to:
				-- its director, referee or scorer. Without this a TD who is not
				-- playing and is not venue staff cannot score their own
				-- tournament, which is the whole of principle 8. A league's
				-- fixtures are in the same table, so this covers a league
				-- director who is not playing on their own league night too.
				or exists (
					select 1
					from public.tbl_fixtures x
					join public.tbl_stages st on st.id = x.stage_id
					join public.tbl_competition_roles r on r.competition_id = st.competition_id
					join public.tbl_players p on p.id = r.player_id
					where x.match_id = m.id
						and p.user_id = (select auth.uid())
				)
				-- An Americano round's match (20261217100000) is on no
				-- fixture: whoever holds a role in its tournament
				or exists (
					select 1
					from public.tbl_competition_roles r
					join public.tbl_players p on p.id = r.player_id
					where m.loose_bracket = 'americano'
						and r.competition_id = private.tdc_match_competition(m.id)
						and p.user_id = (select auth.uid())
				)
				-- And either team's captain, who runs the night from beside
				-- the table whether or not they are in a frame themselves.
				or exists (
					select 1
					from public.tbl_members e
					join public.tbl_entities tm on tm.id = e.entity_id and tm.kind = 'team'
					join public.tbl_players p on p.id = e.player_id
					where e.entity_id in (m.home_entity_id, m.away_entity_id)
						and e.is_captain and coalesce(e.status, 'active') = 'active'
						and p.user_id = (select auth.uid())
				)
				-- An account linked to either side's tournament entrant
				-- (20261202, entrant scorers): the players of a scotch doubles
				-- team entered as one walk-in record, who score for it. A
				-- stop-gap until the competitions redesign
				-- (docs/design/competitions.md) gives tournaments real teams.
				-- An entry has its entrant's id; the scorers are not mirrored
				-- (nothing but a data migration writes them).
				or exists (
					select 1
					from public.tbl_fixtures x
					join public.tbl_tournament_entrant_scorers sc
						on sc.entrant_id in (x.home_entry_id, x.away_entry_id)
					join public.tbl_players p on p.id = sc.player_id
					where x.match_id = m.id
						and p.user_id = (select auth.uid())
				)
				-- Whoever made a social match they are not playing in
				-- (20261213120000): they score it.
				or private.tdc_made_match(m.id)
				-- The site owner, on every match, social ones too (24 Nov).
				or private.tdc_is_site_owner()
			)
	)
	-- And, in a competition, they must also be senior enough for the way this
	-- tournament has chosen to have its scores entered.
	and private.tdc_meets_score_entry_mode(p_match_id)
	-- And the tournament's status must let it be scored (UV, 10 Dec):
	-- players, referees and scorers only while Running, whoever runs it from
	-- Ready to start, nobody once Finished.
	and private.tdc_tournament_lets_score(p_match_id)
	-- And a pro event is scored by its feed alone (20261218084900_pro_events).
	and private.tdc_pro_lets(private.tdc_match_competition(p_match_id));
$function$;

-- ─── The owner's switches ───

-- Each tour, for the site owner's page (/staff/events/)
create function public.tdc_pro_tours()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
	if not private.tdc_is_site_owner() then
		raise exception 'Only the site owner sees the pro tours.';
	end if;
	return coalesce((
		select jsonb_agg(jsonb_build_object(
			'id', t.id, 'name', t.name, 'sport', t.sport, 'source', t.source, 'is_on', t.is_on,
			'event', t.event->>'name', 'competition_id', t.competition_id, 'competition', c.name,
			'read_at', t.read_at, 'ok_at', t.ok_at, 'failed_at', t.failed_at, 'failure', t.failure
		) order by t.name)
		from public.tbl_pro_tours t
		left join public.tbl_competitions c on c.id = t.competition_id
	), '[]'::jsonb);
end;
$$;
revoke execute on function public.tdc_pro_tours() from public, anon;
grant execute on function public.tdc_pro_tours() to authenticated;

create function public.tdc_set_pro_tour(p_tour text, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if not private.tdc_is_site_owner() then
		raise exception 'Only the site owner switches a pro tour on or off.';
	end if;
	if p_on is null then
		raise exception 'TDC (Error): say whether the tour is on.';
	end if;
	-- Snooker's feed is built; the Premier League's comes next (pro-feed/feed.ts)
	if p_on and p_tour <> 'snooker' then
		raise exception 'The % feed is not built yet.', (select name from public.tbl_pro_tours where id = p_tour);
	end if;
	update public.tbl_pro_tours set is_on = p_on where id = p_tour;
	if not found then
		raise exception 'TDC (Error): no pro tour "%".', p_tour;
	end if;
end;
$$;
revoke execute on function public.tdc_set_pro_tour(text, boolean) from public, anon;
grant execute on function public.tdc_set_pro_tour(text, boolean) to authenticated;

-- ─── The feed's own calls (the service role's only) ───

-- What the feed reads this hour: one call at most, for every tour together. Nothing when any
-- tour was read in the last 55 minutes, or none is on. Otherwise the tour waiting longest,
-- marked read now, and whether its call is the event list (nothing followed yet, or not read
-- in a day) or the matches of the event it follows. A followed event that has finished is not
-- read again: only the list, once a day, until the next one starts.
create function public.tdc_pro_next()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_t    public.tbl_pro_tours%rowtype;
	v_list boolean;
begin
	if exists (select 1 from public.tbl_pro_tours where read_at > now() - interval '55 minutes') then
		return null;
	end if;
	select * into v_t from public.tbl_pro_tours
	where is_on
	order by read_at nulls first
	limit 1
	for update skip locked;
	if v_t.id is null then
		return null;
	end if;
	v_list := v_t.event is null or v_t.events_read_at is null or v_t.events_read_at < now() - interval '23 hours';
	if not v_list and v_t.competition_id is not null
		and private.tdc_tournament_status(v_t.competition_id) in ('complete', 'cancelled') then
		return null;
	end if;
	update public.tbl_pro_tours set read_at = now() where id = v_t.id;
	return jsonb_build_object('tour', v_t.id, 'read', case when v_list then 'events' else 'matches' end,
		'event', v_t.event);
end;
$$;
revoke execute on function public.tdc_pro_next() from public, anon, authenticated;
grant execute on function public.tdc_pro_next() to service_role;

-- The event list was read: the event on now, if any, becomes the one followed. With none on,
-- the one followed stays (the last one finished, UV, 18 Dec)
create function public.tdc_pro_events_read(p_tour text, p_event jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	update public.tbl_pro_tours
	set events_read_at = now(), ok_at = now(),
		event = case when p_event is null or p_event->>'id' is null then event else p_event end,
		competition_id = case when p_event is null or p_event->>'id' = event->>'id' then competition_id else null end
	where id = p_tour;
	if not found then
		raise exception 'TDC (Error): no pro tour "%".', p_tour;
	end if;
end;
$$;
revoke execute on function public.tdc_pro_events_read(text, jsonb) from public, anon, authenticated;
grant execute on function public.tdc_pro_events_read(text, jsonb) to service_role;

-- A read that failed, for the owner's page. The feed logs it too ([pro-feed])
create function public.tdc_pro_failed(p_tour text, p_failure text)
returns void
language sql
security definer
set search_path = ''
as $$
	update public.tbl_pro_tours set failed_at = now(), failure = left(coalesce(p_failure, 'No reason given.'), 500)
	where id = p_tour;
$$;
revoke execute on function public.tdc_pro_failed(text, text) from public, anon, authenticated;
grant execute on function public.tdc_pro_failed(text, text) to service_role;

-- ─── Snooker: the followed event's draw made what the source says ───

-- p_draw is the feed's bracket (pro-feed/snooker.ts, drawOf): its size, every player, and
-- each round's listed matches in their places. The tournament is made the first time, its
-- players entered as walk-ins (one record a pro, kept from event to event), its draw an empty
-- knockout of that size. The draw's places never move: what is in them does. Each read puts
-- every listed match's players, its source id and its match in the place the bracket gives,
-- and empties the places nothing is listed for. A match being played or finished is started,
-- and a finished one's frames won kept as the director's score, published. A walkover is the
-- director's walkover. Nothing is moved on by the site (winners move on by hand): a winner
-- shows in the next round when the source lists that match.
create function public.tdc_pro_apply_snooker(p_draw jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_tour    public.tbl_pro_tours%rowtype;
	v_owner   uuid;
	v_comp    uuid;
	v_stage   uuid;
	v_size    integer := (p_draw->>'size')::integer;
	v_first   integer;
	v_rules   jsonb;
	v_entry   jsonb := '{}'::jsonb;   -- the source's player id: our entry
	v_p       jsonb;
	v_player  uuid;
	v_e       uuid;
	v_skipped text;
	v_r       jsonb;
	v_s       jsonb;
	v_f       record;
	v_want    jsonb;
	v_match   jsonb := '{}'::jsonb;   -- the source's match id: our match, wherever it was
	v_m       uuid;
	v_home    uuid;
	v_away    uuid;
	v_o       public.tbl_match_result_override%rowtype;
	v_made    integer := 0;
	v_scored  integer := 0;
begin
	select * into v_tour from public.tbl_pro_tours where id = 'snooker' for update;
	if not v_tour.is_on then
		return jsonb_build_object('skipped', 'The tour is off.');
	end if;
	if v_tour.event is null then
		raise exception 'TDC (Error): the snooker tour follows no event yet.';
	end if;
	if v_size is null or v_size < 2 or v_size > 1024 or (v_size & (v_size - 1)) <> 0 then
		raise exception 'TDC (Error): a draw of % places is not a knockout.', p_draw->>'size';
	end if;

	-- As The Dive Club's owner, under the feed's mark, for this transaction alone
	select s.user_id into v_owner
	from public.tbl_venue_staff s
	join public.tbl_venues v on v.id = s.venue_id
	where v.slug = 'the-dive-club' and s.role = 'owner'
	order by s.user_id
	limit 1;
	if v_owner is null then
		raise exception 'TDC (Error): The Dive Club has no owner for the feed to act as.';
	end if;
	perform set_config('request.jwt.claims', jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
	perform set_config('tdc.pro_feed', 'snooker', true);

	-- The tournament
	select local_id into v_comp from public.tbl_pro_links
	where tour = 'snooker' and kind = 'event' and external_ref = v_tour.event->>'id';
	-- The snooker ruleset, each round's best of N laid over it
	v_first := coalesce((p_draw->'rounds'->0->>'best_of')::integer, 7);
	v_rules := jsonb_build_object(
		'version', 4, 'sport', 'snooker', 'discipline', 'snooker',
		'win_condition_type', 'best_of', 'win_condition_target', v_first,
		'track_breaks', false, 'break_determination', 'alternate', 'break_finish_enabled', false,
		'draws_allowed', false, 'tiebreak_method', 'sudden_death_frame', 'on_time_expiry', 'finish_current_frame',
		'max_match_minutes', 0, 'golden_break_enabled', false, 'reverse_break_finish_enabled', false,
		'break_finish_requires_breaker', true, 'shot_clock_enabled', false, 'shot_clock_seconds', 45,
		'shot_clock_first_shot_seconds', 60, 'extensions_per_player', 0, 'extension_seconds', 45,
		'referee_required', false, 'score_entry_mode', 'td_only', 'approval_mode', 'none',
		'dispute_window_hours', 0, 'lineup_cutoff_hours', 0, 'strict_frame_order', false, 'rotation', null);
	if v_comp is null or not exists (select 1 from public.tbl_competitions where id = v_comp) then
		v_comp := public.tdc_create_tournament(
			p_name => left(coalesce(v_tour.event->>'name', 'Snooker'), 120),
			p_rules => v_rules,
			p_format => 'single_elimination',
			p_starts_at => (v_tour.event->>'start_date')::date::timestamptz,
			p_entry_mode => 'td_only',
			p_progression => 'manual',
			p_create_matches => 'manual',
			p_third_place => false,
			p_is_listed => true);
		update public.tbl_competitions set pro_tour = 'snooker' where id = v_comp;
		insert into public.tbl_pro_links (tour, kind, external_ref, local_id)
		values ('snooker', 'event', v_tour.event->>'id', v_comp)
		on conflict (tour, kind, external_ref) do update set local_id = excluded.local_id;
	end if;
	update public.tbl_pro_tours set competition_id = v_comp where id = 'snooker';

	-- Its players: one walk-in a pro, entered and confirmed
	for v_p in select * from jsonb_array_elements(coalesce(p_draw->'players', '[]'::jsonb)) loop
		select local_id into v_player from public.tbl_pro_links
		where tour = 'snooker' and kind = 'player' and external_ref = v_p->>'id';
		if v_player is not null and not exists (select 1 from public.tbl_players where id = v_player) then
			delete from public.tbl_pro_links where tour = 'snooker' and kind = 'player' and external_ref = v_p->>'id';
			v_player := null;
		end if;
		if v_player is null then
			select w.player_id, w.skipped into v_player, v_skipped
			from public.tdc_add_walk_in_entrants(v_comp, array[v_p->>'name'], 'confirmed') w;
			if v_player is null then
				raise exception 'TDC (Error): % could not be entered: %.', v_p->>'name', coalesce(v_skipped, 'no reason given');
			end if;
			insert into public.tbl_pro_links (tour, kind, external_ref, local_id)
			values ('snooker', 'player', v_p->>'id', v_player);
		end if;
		select e.id into v_e from public.tbl_entries e
		where e.competition_id = v_comp and e.entity_id = private.tdc_side_entity_of(v_player);
		if v_e is null then
			v_e := public.tdc_add_entrant(v_comp, v_player, 'confirmed');
		end if;
		v_entry := v_entry || jsonb_build_object(v_p->>'id', v_e);
	end loop;

	-- The draw: its places, once
	v_stage := private.tdc_tournament_stage(v_comp);
	if not exists (select 1 from public.tbl_fixtures where stage_id = v_stage) then
		perform public.tdc_generate_draw(v_comp, p_empty => true, p_size => v_size);
	end if;
	if (select count(*) from public.tbl_fixtures where stage_id = v_stage and bracket = 'main' and round = 1) * 2 <> v_size then
		raise exception 'TDC (Error): the draw has a different size from the source''s % places.', v_size;
	end if;

	-- A later round's own best of N, where it differs from the first round's, which the
	-- tournament was made with
	for v_r in select * from jsonb_array_elements(p_draw->'rounds') loop
		if (v_r->>'round')::integer > 1 and v_r->>'best_of' is not null
			and (v_r->>'best_of')::integer is distinct from coalesce(
				(select (rules->>'win_condition_target')::integer from public.tbl_round_rules
					where stage_id = v_stage and round = (v_r->>'round')::integer and bracket = 'main'),
				v_first) then
			perform public.tdc_set_round_rules(v_comp, (v_r->>'round')::integer,
				v_rules || jsonb_build_object('win_condition_target', (v_r->>'best_of')::integer),
				'main', false, true);
		end if;
	end loop;

	-- What each place holds now: every match the source lists taken out, then each put where it goes
	for v_f in
		select f.id, f.round, f.position, f.match_id, f.external_ref from public.tbl_fixtures f
		where f.stage_id = v_stage and f.bracket = 'main'
	loop
		if v_f.external_ref is not null and v_f.match_id is not null then
			v_match := v_match || jsonb_build_object(v_f.external_ref, v_f.match_id);
		end if;
	end loop;
	for v_f in
		select f.id, f.round, f.position, f.external_ref, f.home_entry_id, f.away_entry_id, f.match_id
		from public.tbl_fixtures f
		where f.stage_id = v_stage and f.bracket = 'main'
	loop
		v_want := (select s from jsonb_array_elements(p_draw->'rounds') r, jsonb_array_elements(r->'slots') s
			where (r->>'round')::integer = v_f.round and (s->>'position')::integer = v_f.position);
		v_home := (v_entry->>(v_want->'home'->>'id'))::uuid;
		v_away := (v_entry->>(v_want->'away'->>'id'))::uuid;
		if v_f.external_ref is distinct from v_want->>'external_ref'
			or v_f.home_entry_id is distinct from v_home or v_f.away_entry_id is distinct from v_away then
			update public.tbl_fixtures
			set match_id = null, advanced_entry_id = null, advance_reason = null,
				home_entry_id = null, away_entry_id = null, external_ref = null
			where id = v_f.id;
		end if;
	end loop;
	for v_r in select * from jsonb_array_elements(p_draw->'rounds') loop
		for v_s in select * from jsonb_array_elements(v_r->'slots') loop
			v_home := (v_entry->>(v_s->'home'->>'id'))::uuid;
			v_away := (v_entry->>(v_s->'away'->>'id'))::uuid;
			select f.id, f.match_id, f.advance_reason into v_f from public.tbl_fixtures f
			where f.stage_id = v_stage and f.bracket = 'main'
				and f.round = (v_r->>'round')::integer and f.position = (v_s->>'position')::integer;
			if v_f.id is null then
				raise exception 'TDC (Error): the draw has no place % in round %.', v_s->>'position', v_r->>'round';
			end if;
			v_m := coalesce(v_f.match_id, (v_match->>(v_s->>'external_ref'))::uuid);
			update public.tbl_fixtures
			set external_ref = v_s->>'external_ref', home_entry_id = v_home, away_entry_id = v_away,
				match_id = case when v_home is not null and v_away is not null then v_m end
			where id = v_f.id and (external_ref is distinct from v_s->>'external_ref'
				or home_entry_id is distinct from v_home or away_entry_id is distinct from v_away
				or match_id is distinct from case when v_home is not null and v_away is not null then v_m end);

			-- Its result
			if v_s->>'status' = 'scheduled' or v_home is null or v_away is null then
				continue;
			end if;
			if (v_s->>'walkover')::boolean then
				if v_f.advance_reason is null and v_s->>'winner' is not null then
					perform public.tdc_set_fixture(v_f.id,
						p_advanced_entrant_id => (v_entry->>(v_s->>'winner'))::uuid, p_advance_reason => 'walkover');
				end if;
				continue;
			end if;
			if v_m is null then
				v_m := public.tdc_create_fixture_match(v_f.id);
				v_made := v_made + 1;
			end if;
			if v_s->>'status' = 'finished' and v_s->>'home_score' is not null and v_s->>'away_score' is not null then
				select * into v_o from public.tbl_match_result_override where match_id = v_m;
				if v_o.match_id is null or v_o.published_at is null
					or v_o.home_score <> (v_s->>'home_score')::integer or v_o.away_score <> (v_s->>'away_score')::integer then
					perform public.tdc_set_match_override(v_m, (v_s->>'home_score')::integer, (v_s->>'away_score')::integer,
						'From SnookerAPI', 'final');
					v_scored := v_scored + 1;
				end if;
			end if;
		end loop;
	end loop;

	update public.tbl_pro_tours set ok_at = now(), failure = null, failed_at = null where id = 'snooker';
	return jsonb_build_object('competition_id', v_comp, 'players', jsonb_array_length(coalesce(p_draw->'players', '[]'::jsonb)),
		'started', v_made, 'scored', v_scored);
end;
$$;
revoke execute on function public.tdc_pro_apply_snooker(jsonb) from public, anon, authenticated;
grant execute on function public.tdc_pro_apply_snooker(jsonb) to service_role;

-- ─── The clock ───

-- Every hour the database sets the feed off. It needs the project's address in Vault
-- (project_url, set by UV in the dashboard); without it, as in a local copy, it does nothing.
-- The feed asks tdc_pro_next what to do, so a call that comes early changes nothing
create extension if not exists pg_net with schema extensions;

create function private.tdc_pro_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_url text;
begin
	if not exists (select 1 from public.tbl_pro_tours where is_on) then
		return;
	end if;
	select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
	if v_url is null then
		return;
	end if;
	perform net.http_post(url => rtrim(v_url, '/') || '/functions/v1/pro-feed',
		headers => '{"Content-Type": "application/json"}'::jsonb, body => '{}'::jsonb, timeout_milliseconds => 60000);
end;
$$;
revoke execute on function private.tdc_pro_tick() from public, anon, authenticated;

select cron.schedule('tdc-pro-feed', '7 * * * *', $$select private.tdc_pro_tick()$$);
