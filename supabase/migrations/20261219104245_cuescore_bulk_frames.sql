-- The CueScore import writes its matches in bulk (UV, 19 Dec: "It should be a bulk import.
-- That's the point of this"; "No need to go through deep checks on who is importing and going
-- through director channels"). Each match went through a director's own path: the match made,
-- two lineups locked (25 empty frames), each frame written over, two signatures, every step
-- asking who may and counting the card again: the BSA championships took minutes. CueScore's
-- answer and our tables are both known, so private.tdc_cuescore_write takes every played match
-- of an event at once and writes each table once: the matches, with their rules frozen by the
-- functions a director's match is frozen by (tdc_rules_for_round, tdc_rules_for_league_fixture);
-- the fixtures' links; the lineups; the frames, finished; who played each; the signatures, so
-- each card is settled and published; and CueScore's score over its frames where they differ.
-- Who may import is asked once, by public.tdc_cuescore_import (the site owner).
--
-- p_rows: one a played match, its sides as our fixture has them (home and away):
--   { fixture, at, here: { home: [player], away: [player] }, order: { home: [player], away: [player] },
--     frames: [{ no, home: player, away: player, status, winner_side, result_event, break_side,
--                break_outcome, abandon_reason }],
--     override: { home, away } }
-- here and order for a team card only; a frame's players for a team card only (a match of two
-- players plays them both). Every imported match breaks by the lag (private.tdc_cuescore_rules),
-- so a frame's break side is CueScore's lag, as given. Returns fixture → match.
create function private.tdc_cuescore_write(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_uid uuid := (select auth.uid());
	v_me  uuid := (select id from public.tbl_players where user_id = (select auth.uid()));
	v_bad text;
	v_out jsonb;
begin
	if v_me is null then
		raise exception 'TDC (Error): the account importing has no player profile.';
	end if;
	-- Written as bookkeeping, past the lock and rank guards (as a merge or a delete): each card is
	-- one this import is making, unseen and unsigned until its signatures go in below
	perform set_config('tdc.card_unlock', 'on', true);

	-- Each match: a new id, its fixture, its competition, and its sides as the fixture has them
	drop table if exists pg_temp.tdc_cs_match;
	create temp table tdc_cs_match on commit drop as
	select private.tdc_new_id() as id, f.id as fixture_id, s.competition_id, f.stage_id, f.bracket, f.round, f.rules as fixture_rules,
		nullif(r->>'at', '')::timestamptz as at, r,
		ls.id is not null as league,
		he.entity_id as home_entity, ae.entity_id as away_entity
	from jsonb_array_elements(p_rows) r
	join public.tbl_fixtures f on f.id = (r->>'fixture')::uuid
	join public.tbl_stages s on s.id = f.stage_id
	left join public.tbl_league_seasons ls on ls.id = s.competition_id
	left join public.tbl_entries he on he.id = f.home_entry_id
	left join public.tbl_entries ae on ae.id = f.away_entry_id;
	if (select count(*) from pg_temp.tdc_cs_match) <> jsonb_array_length(p_rows) then
		raise exception 'TDC (Error): % of the import''s matches have no fixture of ours.',
			jsonb_array_length(p_rows) - (select count(*) from pg_temp.tdc_cs_match);
	end if;
	select string_agg(x.fixture_id::text, ', ') into v_bad from pg_temp.tdc_cs_match x
	join public.tbl_fixtures f on f.id = x.fixture_id where f.match_id is not null;
	if v_bad is not null then
		raise exception 'TDC (Error): fixture(s) % already have a match.', v_bad;
	end if;

	-- The matches, as tdc_create_fixture_match and tdc_create_league_match make them
	insert into public.tbl_matches (
		id, created_by, venue_id, scheduled_at, started_at, ended_at, rules,
		home_side_kind, home_player_id, home_team_id, away_side_kind, away_player_id, away_team_id,
		home_entity_id, away_entity_id, competition_id, stage_id, side_size, play, scotch,
		sanctioned, sanctioned_at, sanctioned_by)
	select x.id, v_uid, coalesce(t.venue_id, l.venue_id), x.at, x.at, x.at, w.rules,
		case when w.team then 'team' else 'player' end,
		case when not w.team then w.home_player end,
		case when w.team then w.home_team end,
		case when w.team then 'team' else 'player' end,
		case when not w.team then w.away_player end,
		case when w.team then w.away_team end,
		w.home_entity, w.away_entity, x.competition_id, x.stage_id,
		w.side_size, w.play, coalesce(c.scotch, false),
		coalesce(t.sanctioned, false), case when t.sanctioned then now() end, case when t.sanctioned then v_uid end
	from pg_temp.tdc_cs_match x
	join public.tbl_competitions c on c.id = x.competition_id
	left join public.tbl_tournaments t on t.id = x.competition_id
	left join public.tbl_league_seasons ls on ls.id = x.competition_id and x.league
	left join public.tbl_leagues l on l.id = ls.league_id
	left join lateral (select r.home_team_id, r.away_team_id from private.tdc_league_fixture_row(x.fixture_id) r) lf on x.league
	cross join lateral (
		select x.league and private.tdc_team_size(private.tdc_rules_for_league_season(x.competition_id)) > 1
				or not x.league and c.play = 'frame_by_frame' as team,
			case when x.league then private.tdc_rules_for_league_fixture(x.fixture_id)
				else private.tdc_rules_for_round(x.competition_id, x.bracket, x.round)
					|| case when c.play = 'frame_by_frame' then '{}'::jsonb else coalesce(x.fixture_rules, '{}'::jsonb) end end as rules,
			case when x.league then lf.home_team_id else x.home_entity end as home_team,
			case when x.league then lf.away_team_id else x.away_entity end as away_team,
			case when x.league then private.tdc_team_side_entity(lf.home_team_id) else x.home_entity end as home_entity,
			case when x.league then private.tdc_team_side_entity(lf.away_team_id) else x.away_entity end as away_entity,
			(private.tdc_side_seats(x.home_entity))[1] as home_player,
			(private.tdc_side_seats(x.away_entity))[1] as away_player,
			case when x.league then greatest(private.tdc_team_size(private.tdc_rules_for_league_season(x.competition_id)), 1)
				else c.side_size end as side_size,
			case when x.league then case when private.tdc_team_size(private.tdc_rules_for_league_season(x.competition_id)) > 1
				then 'frame_by_frame' else 'singles' end else c.play end as play
	) w;

	select string_agg(distinct m.rules->>'break_determination', ', ') into v_bad
	from pg_temp.tdc_cs_match x join public.tbl_matches m on m.id = x.id
	where coalesce(m.rules->>'break_determination', 'alternate') not in ('lag_each_frame', 'by_schedule');
	if v_bad is not null then
		raise exception 'TDC (Error): imported matches break by the lag, and these would break by %.', v_bad;
	end if;

	update public.tbl_fixtures f set match_id = x.id from pg_temp.tdc_cs_match x where f.id = x.fixture_id;

	-- A team card's lineups, both locked: who was there, and the order
	insert into public.tbl_league_match_squad (added_by, match_id, side, player_id)
	select distinct v_uid, x.id, s.side, p.value::uuid
	from pg_temp.tdc_cs_match x join public.tbl_matches m on m.id = x.id
	cross join (values ('home'), ('away')) s(side)
	cross join jsonb_array_elements_text(x.r->'here'->s.side) p
	where m.home_side_kind = 'team';
	insert into public.tbl_league_match_order (set_by, match_id, side, lineup_slot, player_id)
	select v_uid, x.id, s.side, p.n::integer, p.value::uuid
	from pg_temp.tdc_cs_match x join public.tbl_matches m on m.id = x.id
	cross join (values ('home'), ('away')) s(side)
	cross join jsonb_array_elements_text(x.r->'order'->s.side) with ordinality p(value, n)
	where m.home_side_kind = 'team' and p.value is not null;
	insert into public.tbl_league_match_sides (match_id, side, locked_at, locked_by)
	select x.id, s.side, now(), v_uid
	from pg_temp.tdc_cs_match x join public.tbl_matches m on m.id = x.id
	cross join (values ('home'), ('away')) s(side)
	where m.home_side_kind = 'team';

	-- The frames, finished, and who played each: a team frame's two as CueScore has them, a
	-- match's own two players otherwise
	drop table if exists pg_temp.tdc_cs_frame;
	create temp table tdc_cs_frame on commit drop as
	select private.tdc_new_id() as id, x.id as match_id, (fr->>'no')::integer as frame_no, fr,
		m.home_side_kind = 'team' as team,
		case when m.home_side_kind = 'team' then (fr->>'home')::uuid else m.home_player_id end as home_player,
		case when m.home_side_kind = 'team' then (fr->>'away')::uuid else m.away_player_id end as away_player
	from pg_temp.tdc_cs_match x join public.tbl_matches m on m.id = x.id
	cross join jsonb_array_elements(x.r->'frames') fr;
	insert into public.tbl_frames (id, match_id, frame_no, lineup_slot, break_side, break_side_manual, break_outcome,
		winner_side, result_event, status, abandon_reason)
	select y.id, y.match_id, y.frame_no, case when y.team then y.frame_no end,
		y.fr->>'break_side', y.fr->>'break_side' is not null, y.fr->>'break_outcome',
		y.fr->>'winner_side', y.fr->>'result_event', coalesce(y.fr->>'status', 'complete'), y.fr->>'abandon_reason'
	from pg_temp.tdc_cs_frame y;
	insert into public.tbl_frame_participants (frame_id, side, player_id)
	select y.id, s.side, case s.side when 'home' then y.home_player else y.away_player end
	from pg_temp.tdc_cs_frame y cross join (values ('home'), ('away')) s(side)
	where case s.side when 'home' then y.home_player else y.away_player end is not null;

	-- The planner told how big the tables now are, before the signatures read every card back
	-- (a card's fingerprint planned for the tables as they were took 20 ms a match, not 0.2)
	perform private.tdc_cuescore_restat();

	-- Settled: complete, at the version its frames made (a team card's lineups lock one more)
	update public.tbl_matches m
	set status = 'complete',
		started_at = coalesce(m.started_at, now()), ended_at = coalesce(m.ended_at, now()),
		card_version = (select count(*) from pg_temp.tdc_cs_frame y where y.match_id = m.id)
			+ case when m.home_side_kind = 'team' then 1 else 0 end
	from pg_temp.tdc_cs_match x where m.id = x.id;

	-- Signed, as tdc_submit_card signs for whoever runs it: a team card by both sides (in a
	-- tournament the second settled with it: no approval), a match of players submitted and agreed
	insert into public.tbl_match_events (match_id, player_id, kind, card_version, side, card_fingerprint, signed_as, note)
	select m.id, v_me, 'submitted', m.card_version, s.side, private.tdc_card_fingerprint(m.id), 'director',
		case when s.side = 'away' and not x.league then 'Settled on submission: this match was set to need no approval.' end
	from pg_temp.tdc_cs_match x join public.tbl_matches m on m.id = x.id
	cross join (values ('home'), ('away')) s(side)
	where m.home_side_kind = 'team';
	insert into public.tbl_match_events (match_id, player_id, kind, card_version, note)
	select m.id, v_me, k.kind, m.card_version,
		case when k.kind = 'agreed' then 'Settled on submission: this match was set to need no approval.' end
	from pg_temp.tdc_cs_match x join public.tbl_matches m on m.id = x.id
	cross join (values ('submitted'), ('agreed')) k(kind)
	where m.home_side_kind <> 'team';

	-- CueScore's score over the frames where the two differ, as the director's, final
	insert into public.tbl_match_result_override
		(match_id, home_score, away_score, reason, set_by, counted_home, counted_away, card_version, published_at)
	select m.id, (x.r->'override'->>'home')::integer, (x.r->'override'->>'away')::integer, 'From CueScore', v_me,
		c.home, c.away, m.card_version, now()
	from pg_temp.tdc_cs_match x join public.tbl_matches m on m.id = x.id
	cross join lateral private.tdc_counted_score(m.id) c
	where jsonb_typeof(x.r->'override') = 'object';

	perform set_config('tdc.card_unlock', 'off', true);
	select coalesce(jsonb_object_agg(x.fixture_id, x.id), '{}'::jsonb) into v_out from pg_temp.tdc_cs_match x;
	return v_out;
end;
$$;
revoke execute on function private.tdc_cuescore_write(jsonb) from public, anon, authenticated;

-- A step of the build, for the import page's log (UV, 19 Dec: "you should show a progress log so
-- I know what's happening"): a notice the edge function passes on as it comes
create function private.tdc_cuescore_say(p_line text)
returns void
language plpgsql
set search_path = ''
as $$
begin
	raise notice 'Step: %', p_line;
end;
$$;
revoke execute on function private.tdc_cuescore_say(text) from public, anon, authenticated;

-- A CueScore team match (a league night, a team round robin's match) as the writer takes it:
-- CueScore's p_hk at home, p_ak away; who was there and the order from its setup and frames;
-- each frame: who played, who won, the lag, a break and finish (the lag's winner ran out), a
-- default where CueScore gave it, not played where nobody won; CueScore's score over the frames
-- where they differ. And what the checks compare: its number, its score, the frames it counts
create function private.tdc_cuescore_team_row(p_m jsonb, p_fixture uuid, p_hk text, p_ak text, p_pl jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
	select jsonb_build_object('fixture', p_fixture, 'at', p_m->>'at', 'no', p_m->>'no', 'id', p_m->>'id',
		'here', jsonb_build_object('home', h.here, 'away', a.here),
		'order', jsonb_build_object('home', h.ord, 'away', a.ord),
		'frames', coalesce((
			select jsonb_agg(jsonb_build_object('no', (fr->>'no')::integer, 'home', p_pl->>(fr->>p_hk), 'away', p_pl->>(fr->>p_ak))
				|| case when fr->>'winner' is null then
						jsonb_build_object('status', 'abandoned', 'abandon_reason', 'Not played (CueScore)')
					when (fr->>'award')::boolean then
						jsonb_build_object('status', 'complete', 'result_event', 'default',
							'winner_side', case fr->>'winner' when p_hk then 'home' else 'away' end)
					else
						jsonb_build_object('status', 'complete',
							'winner_side', case fr->>'winner' when p_hk then 'home' else 'away' end,
							'result_event', case when b.bf then 'break_and_finish' else 'win' end,
							'break_side', case fr->>'lag' when p_hk then 'home' when p_ak then 'away' end,
							'break_outcome', case when b.bf then 'in' end)
					end
				order by (fr->>'no')::integer)
			from jsonb_array_elements(p_m->'frames') fr
			cross join lateral (select not coalesce((fr->>'award')::boolean, false) and coalesce((fr->>'bf')::boolean, false)
				and fr->>'lag' = fr->>'winner' as bf) b), '[]'::jsonb),
		'override', case when p_m ? 'differs' then
			jsonb_build_object('home', (p_m->>('s' || p_hk))::integer, 'away', (p_m->>('s' || p_ak))::integer) end,
		'said', format('%s–%s', p_m->>'sa', p_m->>'sb'),
		'score', jsonb_build_object('home', (p_m->>('s' || p_hk))::integer, 'away', (p_m->>('s' || p_ak))::integer),
		'won', jsonb_build_object(
			'home', coalesce((p_m->'differs'->>('f' || p_hk))::integer, (p_m->>('s' || p_hk))::integer),
			'away', coalesce((p_m->'differs'->>('f' || p_ak))::integer, (p_m->>('s' || p_ak))::integer)))
	from (
		select k.side,
			(select coalesce(jsonb_agg(distinct v), '[]'::jsonb) from (
				select p_pl->>x as v from (
					select jsonb_array_elements_text(p_m->'setup'->k.side_key) as x
					union select fr->>k.side_key from jsonb_array_elements(p_m->'frames') fr) q) z
			 where v is not null) as here,
			(select coalesce(jsonb_agg(p_pl->>(s.x #>> '{}') order by s.o), '[]'::jsonb)
			 from jsonb_array_elements(p_m->'setup'->k.side_key) with ordinality s(x, o)) as ord
		from (values ('home', p_hk), ('away', p_ak)) k(side, side_key)
	) h, (
		select k.side,
			(select coalesce(jsonb_agg(distinct v), '[]'::jsonb) from (
				select p_pl->>x as v from (
					select jsonb_array_elements_text(p_m->'setup'->k.side_key) as x
					union select fr->>k.side_key from jsonb_array_elements(p_m->'frames') fr) q) z
			 where v is not null) as here,
			(select coalesce(jsonb_agg(p_pl->>(s.x #>> '{}') order by s.o), '[]'::jsonb)
			 from jsonb_array_elements(p_m->'setup'->k.side_key) with ordinality s(x, o)) as ord
		from (values ('home', p_hk), ('away', p_ak)) k(side, side_key)
	) a
	where h.side = 'home' and a.side = 'away';
$$;
revoke execute on function private.tdc_cuescore_team_row(jsonb, uuid, text, text, jsonb) from public, anon, authenticated;

-- Each team match written, as CueScore has it: settled, the frames each side won, and every
-- frame's winner and two players. p_word names a match ("night", "match")
create function private.tdc_cuescore_team_checks(p_rows jsonb, p_made jsonb, p_word text)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
	select array(
		select format('%s %s came to %s–%s on its frames', p_word, r->>'no', c.h, c.a)
		from jsonb_array_elements(p_rows) r
		cross join lateral (select count(*) filter (where f.winner_side = 'home') as h, count(*) filter (where f.winner_side = 'away') as a
			from public.tbl_frames f where f.match_id = (p_made->>(r->>'fixture'))::uuid and f.status = 'complete') c
		where (c.h, c.a) is distinct from ((r->'won'->>'home')::bigint, (r->'won'->>'away')::bigint)
		union all
		select format('%s %s is not settled', p_word, r->>'no')
		from jsonb_array_elements(p_rows) r
		join public.tbl_matches m on m.id = (p_made->>(r->>'fixture'))::uuid
		where m.status <> 'complete' or private.tdc_card_state(m.id)->>'state' not in ('agreed', 'approved')
		union all
		select format('%s %s has a frame not as CueScore has it', p_word, r->>'no')
		from jsonb_array_elements(p_rows) r
		where exists (
			select 1 from jsonb_array_elements(r->'frames') fr
			left join public.tbl_frames f on f.match_id = (p_made->>(r->>'fixture'))::uuid and f.frame_no = (fr->>'no')::integer
			where f.id is null
				or f.winner_side is distinct from fr->>'winner_side'
				or (select coalesce(array_agg(p.player_id), '{}') from public.tbl_frame_participants p where p.frame_id = f.id and p.side = 'home')
					is distinct from array_remove(array[(fr->>'home')::uuid], null)
				or (select coalesce(array_agg(p.player_id), '{}') from public.tbl_frame_participants p where p.frame_id = f.id and p.side = 'away')
					is distinct from array_remove(array[(fr->>'away')::uuid], null))
	);
$$;
revoke execute on function private.tdc_cuescore_team_checks(jsonb, jsonb, text) from public, anon, authenticated;

-- The edit log and the notifications too: the edit log takes a row for every frame written
-- (about 5,000 for the BSA championships, against 1,374 on the live database)
CREATE OR REPLACE FUNCTION private.tdc_cuescore_restat()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	analyze public.tbl_players, public.tbl_entities, public.tbl_members, public.tbl_entries, public.tbl_fixtures,
		public.tbl_matches, public.tbl_frames, public.tbl_frame_participants, public.tbl_match_events,
		public.tbl_league_match_squad, public.tbl_league_match_order, public.tbl_tournament_entrants,
		public.tbl_tournament_fixtures, public.tbl_frame_edit, public.tbl_notifications;
end;
$function$;

-- The league's nights in bulk (private.tdc_cuescore_write); otherwise as it was
CREATE OR REPLACE FUNCTION private.tdc_cuescore_league(p_event jsonb, p_players jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_rules   jsonb := private.tdc_cuescore_rules(p_event);
	v_venue   uuid;
	v_league  uuid;
	v_season  uuid;
	v_p       jsonb;
	v_player  uuid;
	v_pl      jsonb := '{}'::jsonb;   -- CueScore player → ours
	v_new     jsonb := '[]'::jsonb;
	v_team    jsonb := '{}'::jsonb;   -- CueScore team → ours
	v_t       jsonb;
	v_tid     uuid;
	v_pid     text;
	v_r       public.tbl_league_season_entrants%rowtype;
	v_m       jsonb;
	v_fx      uuid;
	v_match   uuid;
	v_matches uuid[] := '{}';
	v_rows    jsonb[] := '{}';   -- each played night, for the writer
	v_made    jsonb;
	v_side    text;
	v_k       text;
	v_fr      jsonb;
	v_frame   public.tbl_frames%rowtype;
	v_want    uuid;
	v_have    uuid[];
	v_h       integer;
	v_a       integer;
	v_at      timestamptz;
	v_table   jsonb;
	v_bad     text[] := '{}';
	v_bf      boolean;
begin
	select id into v_venue from public.tbl_venues where slug = 'the-dive-club';
	v_league := public.tdc_create_league(p_event->>'name', v_rules, null);
	v_season := public.tdc_create_league_season(v_league, p_event->>'name', null,
		(p_event->>'starts_on')::date, (p_event->>'ends_on')::date);
	update public.tbl_competitions set cuescore_id = (p_event->>'cuescore_id')::bigint where id = v_season;

	-- The players, as in a tournament: ours as chosen, or a new walk-in with CueScore's names
	for v_p in select * from jsonb_array_elements(p_players) loop
		v_player := nullif(v_p->>'player_id', '')::uuid;
		if v_player is null then
			v_player := public.tdc_create_walk_in(v_venue,
				coalesce(nullif(trim(concat_ws(' ', v_p->>'first', v_p->>'last')), ''), v_p->>'name'),
				nullif(v_p->>'first', ''), nullif(v_p->>'last', ''));
			v_new := v_new || jsonb_build_array(jsonb_build_object('cuescore_id', v_p->>'id', 'player_id', v_player,
				'name', (select display_name from public.tbl_players where id = v_player)));
		end if;
		v_pl := v_pl || jsonb_build_object(v_p->>'id', v_player);
		insert into public.tbl_cuescore_players (cuescore_id, player_id, name, linked_by)
		values ((v_p->>'id')::bigint, v_player, v_p->>'name', (select auth.uid()))
		on conflict (cuescore_id) do update set player_id = excluded.player_id, name = excluded.name,
			linked_at = case when tbl_cuescore_players.player_id = excluded.player_id then tbl_cuescore_players.linked_at else now() end,
			linked_by = case when tbl_cuescore_players.player_id = excluded.player_id then tbl_cuescore_players.linked_by else excluded.linked_by end;
	end loop;

	-- The teams and who plays for each. An account holder is added as the site adds one
	-- (tdc_add_league_entrant); a walk-in, which that refuses, is put on the team as a
	-- placeholder, as the league import of 8-Ball Mainstream did
	for v_t in select * from jsonb_array_elements(p_event->'teams') loop
		v_tid := public.tdc_create_team(v_season, v_t->>'name');
		v_team := v_team || jsonb_build_object(v_t->>'id', v_tid);
		for v_pid in select jsonb_array_elements_text(v_t->'players') loop
			v_player := (v_pl->>v_pid)::uuid;
			if v_player is null then
				raise exception 'TDC (Error): % plays for % but is not among the event''s players.', v_pid, v_t->>'name';
			end if;
			if exists (select 1 from public.tbl_players where id = v_player and user_id is not null) then
				perform public.tdc_add_league_entrant(v_season, v_player, v_tid, v_t->>'captain' = v_pid, 'active');
			else
				v_r := null;
				v_r.added_by := (select auth.uid());
				v_r.league_season_id := v_season;
				v_r.player_id := v_player;
				v_r.team_id := v_tid;
				v_r.is_captain := v_t->>'captain' = v_pid;
				v_r.status := 'active';
				v_r.confirmed_at := now();
				perform private.tdc_put_league_entrant(v_r);
			end if;
		end loop;
	end loop;

	perform private.tdc_cuescore_say('Teams: ' || jsonb_array_length(p_event->'teams'));

	-- Every night on the schedule, in its round
	for v_m in select m from jsonb_array_elements(p_event->'matches') m order by (m->>'round')::integer, (m->>'no')::integer loop
		if v_team->>(v_m->>'a') is null or v_team->>(v_m->>'b') is null then
			raise exception 'TDC (Error): CueScore''s night % is between teams not in the league.', v_m->>'no';
		end if;
		v_at := nullif(v_m->>'at', '')::timestamptz;
		v_fx := public.tdc_add_league_fixture(v_season, greatest((v_m->>'round')::integer, 1),
			(v_team->>(v_m->>'a'))::uuid, (v_team->>(v_m->>'b'))::uuid, v_at);
		update public.tbl_fixtures set external_ref = v_m->>'id' where id = v_fx;
		continue when v_m->>'state' <> 'played';

		v_rows := v_rows || private.tdc_cuescore_team_row(v_m, v_fx, 'a', 'b', v_pl);
	end loop;

	-- Every night at once (private.tdc_cuescore_write), then checked against CueScore
	perform private.tdc_cuescore_say('Writing ' || cardinality(v_rows) || ' nights, '
		|| coalesce((select sum(jsonb_array_length(r->'frames')) from unnest(v_rows) r), 0) || ' frames');
	v_made := private.tdc_cuescore_write(to_jsonb(v_rows));
	v_matches := array(select (v_made->>(r->>'fixture'))::uuid from unnest(v_rows) r);
	v_bad := v_bad || private.tdc_cuescore_team_checks(to_jsonb(v_rows), v_made, 'night');
	if cardinality(v_bad) > 0 then
		raise exception 'TDC (Error): the import does not match CueScore: %.', array_to_string(v_bad[1:5], '; ');
	end if;

	perform private.tdc_cuescore_say('Checked against CueScore: every night, frame and player');
	perform public.tdc_update_league_season(v_season, p_is_listed => true);
	perform public.tdc_set_league_season_status(v_season, case when (p_event->>'finished')::boolean then 'finished' else 'running' end);

	-- Our table, by CueScore's team
	select coalesce(jsonb_object_agg(k.key, t->'stats'), '{}'::jsonb) into v_table
	from jsonb_array_elements(public.tdc_league_standings(v_season)->'teams') t
	join jsonb_each_text(v_team) k on k.value::uuid = (t->>'team_id')::uuid;

	return jsonb_build_object('competition_id', v_season, 'league_id', v_league, 'entries', v_team, 'players', v_pl,
		'new', v_new, 'matches', to_jsonb(v_matches), 'table', v_table);
end;
$function$;

-- Its matches in bulk (private.tdc_cuescore_write); otherwise as it was
CREATE OR REPLACE FUNCTION private.tdc_cuescore_team_tournament(p_event jsonb, p_players jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_rules   jsonb := private.tdc_cuescore_rules(p_event);
	v_venue   uuid;
	v_comp    uuid;
	v_stage   uuid;
	v_p       jsonb;
	v_player  uuid;
	v_pl      jsonb := '{}'::jsonb;   -- CueScore player → ours
	v_new     jsonb := '[]'::jsonb;
	v_team    jsonb := '{}'::jsonb;   -- CueScore team → our side's entry
	v_t       jsonb;
	v_e       uuid;
	v_pid     text;
	v_m       jsonb;
	v_f       record;
	v_used    uuid[] := '{}';
	v_match   uuid;
	v_matches uuid[] := '{}';
	v_side    text;
	v_k       text;
	v_hk      text;                   -- CueScore's side (a or b) that is our home
	v_ak      text;
	v_fr      jsonb;
	v_frame   public.tbl_frames%rowtype;
	v_want    uuid;
	v_have    uuid[];
	v_h       integer;
	v_a       integer;
	v_at      timestamptz;
	v_bad     text[] := '{}';
	v_bf      boolean;
	v_table   jsonb;
	v_inner   jsonb;
	v_rows    jsonb[] := '{}';   -- each played match, for the writer
	v_made    jsonb;
begin
	select id into v_venue from public.tbl_venues where slug = 'the-dive-club';
	v_comp := public.tdc_create_tournament(
		p_name => p_event->>'name',
		p_rules => v_rules,
		p_format => 'round_robin',
		p_starts_at => (p_event->>'starts_on')::date::timestamptz,
		p_entry_mode => 'td_only',
		p_progression => 'manual',
		p_create_matches => 'manual',
		p_third_place => false,
		p_is_listed => true);
	update public.tbl_competitions
	set cuescore_id = (p_event->>'cuescore_id')::bigint,
		ends_on = coalesce((p_event->>'ends_on')::date, ends_on)
	where id = v_comp;
	v_stage := private.tdc_tournament_stage(v_comp);
	perform public.tdc_set_sides(v_comp, (p_event->>'team_size')::integer, 'singles', coalesce((p_event->>'reserves')::integer, 0));

	-- The players, as in every import: ours as chosen, or a new walk-in with CueScore's names
	for v_p in select * from jsonb_array_elements(p_players) loop
		v_player := nullif(v_p->>'player_id', '')::uuid;
		if v_player is null then
			v_player := public.tdc_create_walk_in(v_venue,
				coalesce(nullif(trim(concat_ws(' ', v_p->>'first', v_p->>'last')), ''), v_p->>'name'),
				nullif(v_p->>'first', ''), nullif(v_p->>'last', ''));
			v_new := v_new || jsonb_build_array(jsonb_build_object('cuescore_id', v_p->>'id', 'player_id', v_player,
				'name', (select display_name from public.tbl_players where id = v_player)));
		end if;
		v_pl := v_pl || jsonb_build_object(v_p->>'id', v_player);
		insert into public.tbl_cuescore_players (cuescore_id, player_id, name, linked_by)
		values ((v_p->>'id')::bigint, v_player, v_p->>'name', (select auth.uid()))
		on conflict (cuescore_id) do update set player_id = excluded.player_id, name = excluded.name,
			linked_at = case when tbl_cuescore_players.player_id = excluded.player_id then tbl_cuescore_players.linked_at else now() end,
			linked_by = case when tbl_cuescore_players.player_id = excluded.player_id then tbl_cuescore_players.linked_by else excluded.linked_by end;
	end loop;

	-- The teams: a side each, confirmed, its players as CueScore lists them, its captain
	for v_t in select * from jsonb_array_elements(p_event->'teams') loop
		v_e := public.tdc_add_side(v_comp, v_t->>'name', 'confirmed');
		v_team := v_team || jsonb_build_object(v_t->>'id', v_e);
		for v_pid in select jsonb_array_elements_text(v_t->'players') loop
			v_player := (v_pl->>v_pid)::uuid;
			if v_player is null then
				raise exception 'TDC (Error): % plays for % but is not among the event''s players.', v_pid, v_t->>'name';
			end if;
			perform public.tdc_add_to_side(v_e, v_player);
		end loop;
		if v_t->>'captain' is not null and v_pl ? (v_t->>'captain') then
			perform public.tdc_set_side_captain(v_e, (v_pl->>(v_t->>'captain'))::uuid, true);
		end if;
	end loop;

	perform private.tdc_cuescore_say('Teams: ' || jsonb_array_length(p_event->'teams'));
	perform public.tdc_generate_draw(v_comp);
	perform public.tdc_update_tournament(v_comp, p_status => 'in_progress');

	-- Each CueScore match on the fixture of the same two teams, in the order they met
	for v_m in
		select m from jsonb_array_elements(p_event->'matches') m
		where m->>'a' is not null and m->>'b' is not null
		order by (m->>'round')::integer, (m->>'no')::integer
	loop
		select f.id, f.home_entry_id = (v_team->>(v_m->>'b'))::uuid as flip into v_f
		from public.tbl_fixtures f
		where f.stage_id = v_stage and f.bracket = 'group'
			and ((f.home_entry_id = (v_team->>(v_m->>'a'))::uuid and f.away_entry_id = (v_team->>(v_m->>'b'))::uuid)
				or (f.home_entry_id = (v_team->>(v_m->>'b'))::uuid and f.away_entry_id = (v_team->>(v_m->>'a'))::uuid))
			and f.id <> all (v_used)
		order by f.round, f.position
		limit 1;
		if v_f.id is null then
			raise exception 'CueScore''s match % has no place in our draw, so it cannot come in.', v_m->>'no';
		end if;
		v_used := v_used || v_f.id;
		update public.tbl_fixtures set external_ref = v_m->>'id' where id = v_f.id;
		continue when v_m->>'state' <> 'played';

		v_hk := case when v_f.flip then 'b' else 'a' end;
		v_ak := case when v_f.flip then 'a' else 'b' end;
		v_rows := v_rows || private.tdc_cuescore_team_row(v_m, v_f.id, v_hk, v_ak, v_pl);
	end loop;

	-- Every match at once (private.tdc_cuescore_write), then checked against CueScore: each one's
	-- frames, settled, and the draw's score, read once
	perform private.tdc_cuescore_say('Writing ' || cardinality(v_rows) || ' matches, '
		|| coalesce((select sum(jsonb_array_length(r->'frames')) from unnest(v_rows) r), 0) || ' frames');
	v_made := private.tdc_cuescore_write(to_jsonb(v_rows));
	v_matches := array(select (v_made->>(r->>'fixture'))::uuid from unnest(v_rows) r);
	v_bad := v_bad || private.tdc_cuescore_team_checks(to_jsonb(v_rows), v_made, 'match');
	v_bad := v_bad || array(
		select format('match %s does not have CueScore''s score %s', r->>'no', r->>'said')
		from unnest(v_rows) r
		left join public.tdc_tournament_draw(v_comp) d on d.fixture_id = (r->>'fixture')::uuid
		where (d.home_frames, d.away_frames) is distinct from ((r->'score'->>'home')::integer, (r->'score'->>'away')::integer));
	if exists (select 1 from public.tbl_fixtures f where f.stage_id = v_stage and f.bracket = 'group' and f.id <> all (v_used)
		and f.home_entry_id is not null and f.away_entry_id is not null) then
		v_bad := v_bad || 'our draw has matches CueScore''s does not'::text;
	end if;
	if cardinality(v_bad) > 0 then
		raise exception 'TDC (Error): the import does not match CueScore: %.', array_to_string(v_bad[1:5], '; ');
	end if;
	perform private.tdc_cuescore_say('Checked against CueScore: every match, frame and player');
	perform public.tdc_update_tournament(v_comp,
		p_status => case when (p_event->>'finished')::boolean then 'complete' else 'in_progress' end);

	-- Our table, by CueScore's team
	select coalesce(jsonb_object_agg(e.key, t.vars), '{}'::jsonb) into v_table
	from public.tdc_tournament_table(v_comp) t
	join jsonb_each_text(v_team) e on e.value::uuid = t.entrant_id;

	if jsonb_typeof(p_event->'inner') = 'object' then
		v_inner := private.tdc_cuescore_groups(p_event, v_pl);
	end if;
	return jsonb_build_object('competition_id', v_comp, 'entries', v_team, 'players', v_pl, 'new', v_new,
		'matches', to_jsonb(v_matches), 'table', v_table, 'inner', v_inner);
end;
$function$;

-- Round 1's matches in bulk (private.tdc_cuescore_write); otherwise as it was
CREATE OR REPLACE FUNCTION private.tdc_cuescore_groups(p_event jsonb, p_pl jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_in      jsonb := p_event->'inner';
	v_rules   jsonb := private.tdc_cuescore_rules(p_event || jsonb_build_object('format', 'groups', 'lags', true,
		'rotation', null, 'win', jsonb_build_object('type', 'race_to', 'target', 1, 'draws', false)));
	v_comp    uuid;
	v_stage   uuid;
	v_id      text;
	v_entry   jsonb := '{}'::jsonb;   -- CueScore player → our entry
	v_m       jsonb;
	v_f       record;
	v_used    uuid[] := '{}';
	v_match   uuid;
	v_matches uuid[] := '{}';
	v_win     text;
	v_lag     text;
	v_bf      boolean;
	v_at      timestamptz;
	v_bad     text[] := '{}';
	v_rows    jsonb[] := '{}';   -- each played match, for the writer
	v_made    jsonb;
begin
	v_comp := public.tdc_create_tournament(
		p_name => v_in->>'name',
		p_rules => v_rules,
		p_format => 'groups_knockout',
		p_starts_at => (p_event->>'starts_on')::date::timestamptz,
		p_entry_mode => 'td_only',
		p_progression => 'manual',
		p_create_matches => 'manual',
		p_third_place => false,
		p_is_listed => true);
	update public.tbl_competitions
	set cuescore_id = (p_event->>'cuescore_id')::bigint, cuescore_part = 'inner',
		ends_on = coalesce((p_event->>'ends_on')::date, ends_on)
	where id = v_comp;
	v_stage := private.tdc_tournament_stage(v_comp);
	perform public.tdc_set_format_options(v_comp, jsonb_build_object('groups', (v_in->>'groups')::integer, 'through', 0,
		'group_names', v_in->'group_names'));

	for v_id in select jsonb_array_elements_text(v_in->'players') loop
		if p_pl->>v_id is null then
			raise exception 'TDC (Error): % plays in % but is not among the event''s players.', v_id, v_in->>'name';
		end if;
		v_entry := v_entry || jsonb_build_object(v_id, public.tdc_add_entrant(v_comp, (p_pl->>v_id)::uuid, 'confirmed'));
	end loop;
	-- Seeded so our snake puts each team's players in its own group
	perform public.tdc_set_seeds(v_comp, array(
		select (v_entry->>(s.value #>> '{}'))::uuid from jsonb_array_elements(v_in->'seeds') with ordinality s(value, ord) order by s.ord));
	perform public.tdc_generate_draw(v_comp);
	perform public.tdc_update_tournament(v_comp, p_status => 'in_progress');
	perform private.tdc_cuescore_say(v_in->>'round_name' || ': ' || (v_in->>'groups') || ' groups, '
		|| jsonb_array_length(v_in->'players') || ' players');

	for v_m in select m from jsonb_array_elements(v_in->'matches') m order by (m->>'no')::integer loop
		select f.id, f.home_entry_id = (v_entry->>(v_m->>'b'))::uuid as flip into v_f
		from public.tbl_fixtures f
		where f.stage_id = v_stage and f.bracket = 'group' and f.pool = (v_m->>'group')::integer
			and ((f.home_entry_id = (v_entry->>(v_m->>'a'))::uuid and f.away_entry_id = (v_entry->>(v_m->>'b'))::uuid)
				or (f.home_entry_id = (v_entry->>(v_m->>'b'))::uuid and f.away_entry_id = (v_entry->>(v_m->>'a'))::uuid))
			and f.id <> all (v_used)
		limit 1;
		if v_f.id is null then
			raise exception 'CueScore''s % match % (group %) has no place in our draw, so it cannot come in.',
				v_in->>'round_name', v_m->>'id', v_m->>'group';
		end if;
		v_used := v_used || v_f.id;
		update public.tbl_fixtures set external_ref = v_m->>'id' where id = v_f.id;
		continue when v_m->>'state' <> 'played';

		v_win := case when (v_m->>'winner' = 'a') <> v_f.flip then 'home' else 'away' end;
		v_lag := case when v_m->'frames'->0->>'lag' is null then null
			when (v_m->'frames'->0->>'lag' = 'a') <> v_f.flip then 'home' else 'away' end;
		v_bf := (v_m->'frames'->0->>'bf')::boolean and v_lag = v_win;
		v_rows := v_rows || jsonb_build_object('fixture', v_f.id, 'at', v_m->>'at', 'no', v_m->>'id',
			'frames', jsonb_build_array(jsonb_build_object('no', 1, 'status', 'complete', 'winner_side', v_win,
				'result_event', case when v_bf then 'break_and_finish' else 'win' end,
				'break_side', v_lag, 'break_outcome', case when v_bf then 'in' end)));
	end loop;

	-- Every match at once (private.tdc_cuescore_write), each settled
	perform private.tdc_cuescore_say('Writing ' || (v_in->>'round_name') || ': ' || cardinality(v_rows) || ' matches');
	v_made := private.tdc_cuescore_write(to_jsonb(v_rows));
	v_matches := array(select (v_made->>(r->>'fixture'))::uuid from unnest(v_rows) r);
	v_bad := v_bad || array(
		select format('%s match %s is not settled', v_in->>'round_name', r->>'no')
		from unnest(v_rows) r join public.tbl_matches m on m.id = (v_made->>(r->>'fixture'))::uuid
		where m.status <> 'complete' or private.tdc_card_state(m.id)->>'state' not in ('agreed', 'approved'));
	if exists (select 1 from public.tbl_fixtures f where f.stage_id = v_stage and f.id <> all (v_used)) then
		v_bad := v_bad || format('our draw of %s has matches CueScore''s does not', v_in->>'round_name');
	end if;
	if cardinality(v_bad) > 0 then
		raise exception 'TDC (Error): the import does not match CueScore: %.', array_to_string(v_bad[1:5], '; ');
	end if;
	perform public.tdc_update_tournament(v_comp, p_status => 'complete');
	return jsonb_build_object('competition_id', v_comp, 'name', v_in->>'name', 'matches', to_jsonb(v_matches));
end;
$function$;

-- Its steps said for the log; otherwise as it was
CREATE OR REPLACE FUNCTION private.tdc_cuescore_build(p_event jsonb, p_players jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_made  jsonb;
	v_comp  uuid;
	v_m     jsonb;
	v_f     record;
	v_want  uuid;
	v_bad   text[] := '{}';
	v_table jsonb := '{}'::jsonb;
	v_gone  integer;
	v_inner uuid;
begin
	if p_event->>'format' = 'team_league' then
		v_made := private.tdc_cuescore_league(p_event, p_players);
	elsif p_event->>'format' = 'team_round_robin' then
		v_made := private.tdc_cuescore_team_tournament(p_event, p_players);
	else
		v_made := private.tdc_cuescore_tournament(p_event, p_players);
	end if;
	v_comp := (v_made->>'competition_id')::uuid;
	v_inner := (v_made->'inner'->>'competition_id')::uuid;
	perform private.tdc_cuescore_say('Made: ' || (select name from public.tbl_competitions where id = v_comp));

	if p_event->>'format' not in ('team_league', 'team_round_robin') then
		perform public.tdc_update_tournament(v_comp,
			p_status => case when (p_event->>'finished')::boolean then 'complete' else 'in_progress' end);

		-- Every result as CueScore has it
		for v_m in select m from jsonb_array_elements(p_event->'matches') m where m->>'state' in ('played', 'award') loop
			select f.id, f.home_entry_id, f.away_entry_id, f.advanced_entry_id, f.advance_reason,
				o.home_score, o.away_score, o.published_at
			into v_f
			from public.tbl_fixtures f
			join public.tbl_stages s on s.id = f.stage_id
			left join public.tbl_match_result_override o on o.match_id = f.match_id
			where s.competition_id = v_comp and f.external_ref = v_m->>'id';
			if v_f.id is null then
				-- A bye in a table is no match of ours
				continue when v_m->>'bracket' in ('group', 'league');
				v_bad := v_bad || ('CueScore match ' || (v_m->>'no') || ' is not on our draw');
				continue;
			end if;
			if v_m->>'state' = 'played' then
				if v_f.published_at is null
					or (v_f.home_entry_id = (v_made->'entries'->>(v_m->>'a'))::uuid
						and (v_f.home_score, v_f.away_score) is distinct from ((v_m->>'sa')::integer, (v_m->>'sb')::integer))
					or (v_f.home_entry_id = (v_made->'entries'->>(v_m->>'b'))::uuid
						and (v_f.home_score, v_f.away_score) is distinct from ((v_m->>'sb')::integer, (v_m->>'sa')::integer))
					or v_f.home_entry_id not in ((v_made->'entries'->>(v_m->>'a'))::uuid, (v_made->'entries'->>(v_m->>'b'))::uuid) then
					v_bad := v_bad || ('match ' || (v_m->>'no') || ' does not have CueScore''s score');
				end if;
			elsif v_m->>'winner' is not null then
				v_want := (v_made->'entries'->>(v_m->>(v_m->>'winner')))::uuid;
				if v_f.advanced_entry_id is distinct from v_want then
					v_bad := v_bad || ('match ' || (v_m->>'no') || ' is not given to CueScore''s winner');
				end if;
			end if;
		end loop;
		if cardinality(v_bad) > 0 then
			raise exception 'TDC (Error): the import does not match CueScore: %.', array_to_string(v_bad[1:5], '; ');
		end if;

		perform private.tdc_cuescore_say('Checked against CueScore: every result');
		-- Our standings, by CueScore's player
		select coalesce(jsonb_object_agg(e.key, t.vars || jsonb_build_object('pool', t.pool)), '{}'::jsonb) into v_table
		from public.tdc_tournament_table(v_comp) t
		join jsonb_each_text(v_made->'entries') e on e.value::uuid = t.entrant_id;
	else
		v_table := coalesce(v_made->'table', '{}'::jsonb);
	end if;

	-- Nobody is told: whatever the import made for anyone, taken back before it is pushed
	-- (the event and, split from it, its inner tournament)
	delete from public.tbl_notifications n
	where n.pushed_at is null
		and (n.competition_id in (v_comp, v_inner) or n.tournament_id in (v_comp, v_inner)
			or n.match_id in (select x.id from public.tbl_matches x where x.competition_id in (v_comp, v_inner) or x.tournament_id in (v_comp, v_inner)));
	get diagnostics v_gone = row_count;
	if exists (select 1 from public.tbl_notifications n
		where n.pushed_at is not null
			and (n.competition_id in (v_comp, v_inner) or n.tournament_id in (v_comp, v_inner)
				or n.match_id in (select x.id from public.tbl_matches x where x.competition_id in (v_comp, v_inner) or x.tournament_id in (v_comp, v_inner)))) then
		raise exception 'TDC (Error): a notification from the import was pushed before it could be taken back.';
	end if;

	return (v_made - 'table') || jsonb_build_object('table', v_table, 'notifications_removed', v_gone);
end;
$function$;

-- Its steps said for the log; otherwise as it was
CREATE OR REPLACE FUNCTION public.tdc_cuescore_import(p_user uuid, p_event jsonb, p_choices jsonb, p_save boolean, p_raw bytea DEFAULT NULL::bytea)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_id      bigint := (p_event->>'cuescore_id')::bigint;
	v_have    record;
	v_players jsonb;
	v_report  jsonb;
	v_error   text;
	v_out     jsonb;
begin
	perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
	if p_user is null or not private.tdc_is_site_owner() then
		raise exception 'Only the site owner can bring events in from CueScore.';
	end if;
	if v_id is null or p_event->>'v' is distinct from '1' then
		raise exception 'TDC (Error): the event was not read as the import expects.';
	end if;

	-- Already here: the event, or any of its matches (8-Ball Mainstream's fixtures carry
	-- CueScore's team match ids)
	select c.id, c.name into v_have from public.tbl_competitions c where c.cuescore_id = v_id;
	if v_have.id is null then
		select c.id, c.name into v_have
		from public.tbl_fixtures f
		join public.tbl_stages s on s.id = f.stage_id
		join public.tbl_competitions c on c.id = s.competition_id
		where f.external_ref in (select m->>'id' from jsonb_array_elements(p_event->'matches') m)
		limit 1;
	end if;

	v_players := private.tdc_cuescore_players(p_event, p_choices);
	perform private.tdc_cuescore_say('Players: ' || (select concat_ws(', ',
		nullif(count(*) filter (where p->>'state' = 'linked'), 0) || ' linked',
		nullif(count(*) filter (where p->>'state' = 'suggested'), 0) || ' suggested',
		nullif(count(*) filter (where p->>'state' = 'new'), 0) || ' new walk-ins') from jsonb_array_elements(v_players) p));
	v_out := jsonb_build_object('players', v_players, 'problems', coalesce(p_event->'problems', '[]'::jsonb),
		'already', case when v_have.id is not null then jsonb_build_object('competition_id', v_have.id, 'name', v_have.name) end);
	if v_have.id is not null or jsonb_array_length(coalesce(p_event->'problems', '[]'::jsonb)) > 0 or p_event->>'format' is null then
		if p_save then
			raise exception '%', case when v_have.id is not null then 'This event is already on our site: ' || v_have.name || '.'
				else 'This event cannot come in yet: ' || coalesce(p_event->'problems'->>0, 'its format is not one of ours') end;
		end if;
		return v_out || jsonb_build_object('can_save', false);
	end if;

	if not p_save then
		begin
			v_report := private.tdc_cuescore_build(p_event, v_players);
			perform private.tdc_cuescore_say('Built, then undone: a preview keeps nothing');
			raise exception using errcode = 'TDCPV', message = 'The preview is rolled back.';
		exception
			when sqlstate 'TDCPV' then null;
			when others then v_error := sqlerrm;
		end;
		return v_out || jsonb_build_object('report', v_report, 'error', v_error, 'can_save', v_error is null);
	end if;

	v_report := private.tdc_cuescore_build(p_event, v_players);
	insert into public.tbl_cuescore_imports (cuescore_id, competition_id, imported_by, event, players, report, raw)
	values (v_id, (v_report->>'competition_id')::uuid, p_user, p_event, v_players, v_report, p_raw);
	perform private.tdc_cuescore_say('Saved');
	return v_out || jsonb_build_object('report', v_report, 'saved', true, 'can_save', false);
end;
$function$;
