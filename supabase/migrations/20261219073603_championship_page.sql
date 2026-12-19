-- The championship's page (UV, 19 Dec; docs/systems/tournaments.md,
-- "Championships"): /championship/?c=<id>, its events as a tree to filter by,
-- the standings across them in frames, and each event as its card.
--
--   tdc_championship_view(id)     now with each series' and event's picture,
--                                 for the event cards. Nothing else changed
--   tdc_championship_frames(id)   each player's own frames played and won in
--                                 each of its events, for the page to add up
--                                 for whatever its tree lets through
--
-- Read only. Nothing is stored: the frames are counted, so no player is
-- referenced and private.tdc_merge_players is untouched.

-- ─── The read: the pictures ───
-- Patched from the live text (20261218210044_championships): the series'
-- picture (a league's) and the event's (a tournament's), as their paths.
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

-- ─── The frames: each player's own, in each event ───
-- Counted as the profile counts (tdc_player_field): the finished frames of
-- finished matches, walkovers left out, each frame for every player who played
-- it (UV, 19 Dec: "Own frames"), so a pair's or a team's count for each of its
-- players; a director's published score on a finished match with no frames
-- (most imports: "From CueScore") as that many frames won and lost, for a
-- single player or each player of a pair, who play every frame together. A
-- team's has no player's own frames and is left out. A league night's own
-- tournament counts to its season.
--
-- Signed in, every event and every player's id. Signed out, the listed events
-- whose players a stranger may see (as tdc_championship_view's places), with a
-- name, a picture and a key for the read but no player's id (test 069). Null
-- for a championship that is not there.
create function public.tdc_championship_frames(p_championship_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_uid uuid := (select auth.uid());
	v_out jsonb;
begin
	if not exists (select 1 from public.tbl_championships where id = p_championship_id) then
		return null;
	end if;

	with events as (
		select c.id
		from private.tdc_championship_events(p_championship_id) c
		where v_uid is not null or c.public_shows_players
	),
	counted as (
		select m.id, e.id as competition_id,
			m.home_side_kind, m.away_side_kind, m.home_player_id, m.away_player_id,
			m.home_entity_id, m.away_entity_id
		from public.tbl_matches m
		left join public.tbl_competitions n on n.id = m.competition_id
		left join public.tbl_stages st on st.id = n.night_stage_id
		join events e on e.id = coalesce(st.competition_id, m.competition_id)
		where m.status = 'complete'
	),
	played as (
		select c.competition_id, fp.player_id, (f.winner_side = fp.side)::integer as won
		from counted c
		join public.tbl_frames f on f.match_id = c.id and f.status = 'complete'
		join public.tbl_frame_participants fp on fp.frame_id = f.id
		where f.result_event is distinct from 'default'
	),
	entered as (
		select c.competition_id, w.player_id, x.won, x.lost
		from counted c
		join public.tbl_match_result_override o on o.match_id = c.id
		cross join lateral private.tdc_match_score(c.id) s
		cross join lateral (values
			(c.home_side_kind, c.home_player_id, c.home_entity_id, s.home_score, s.away_score),
			(c.away_side_kind, c.away_player_id, c.away_entity_id, s.away_score, s.home_score)
		) x(kind, player_id, entity_id, won, lost)
		-- A pair's side names its first player, the pair its entity
		cross join lateral (
			select x.player_id
			where x.kind = 'player'
				and not exists (select 1 from public.tbl_entities d where d.id = x.entity_id and d.kind = 'pair')
			union all
			select mb.player_id
			from public.tbl_entities d
			join public.tbl_members mb on mb.entity_id = d.id and mb.active
			where x.kind = 'player' and d.id = x.entity_id and d.kind = 'pair'
		) w
		where o.published_at is not null
			and o.reason <> 'Moved through on the draw'
			and w.player_id is not null
			and not exists (select 1 from public.tbl_frames f where f.match_id = c.id and f.status = 'complete')
	),
	counts as (
		select competition_id, player_id, sum(fp)::integer as fp, sum(fw)::integer as fw
		from (
			select competition_id, player_id, 1 as fp, won as fw from played
			union all
			select competition_id, player_id, won + lost, won from entered
		) z
		group by competition_id, player_id
		having sum(fp) > 0
	),
	keyed as (
		select k.*, dense_rank() over (order by k.player_id) as n
		from counts k
	)
	select coalesce(jsonb_agg(jsonb_build_object(
		'competition_id', k.competition_id,
		'key', k.n,
		'name', p.display_name,
		'picture', p.avatar_path,
		'fp', k.fp,
		'fw', k.fw
	) || case when v_uid is not null then jsonb_build_object('player_id', p.id) else '{}'::jsonb end
	order by k.competition_id, k.n), '[]'::jsonb)
	into v_out
	from keyed k
	join public.tbl_players p on p.id = k.player_id;

	return v_out;
end;
$$;
revoke execute on function public.tdc_championship_frames(uuid) from public;
grant execute on function public.tdc_championship_frames(uuid) to anon, authenticated;
