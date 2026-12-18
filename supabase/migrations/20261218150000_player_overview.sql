-- The profile's first screens (UV, 18 Dec: "Go on your first screens on a phone";
-- docs/systems/players.md, "The profile page"). Two reads, both for anybody signed
-- in, both read only. Nothing is stored: every number is still counted.
--
--   tdc_player_field()            every player's five star rates, for Where you stand
--   tdc_player_events(player)     the tournaments a player played, with their place

-- ─── Where you stand: the field ───
-- Each spoke of the star as a plain rate (successes out of chances), for every
-- player with at least 20 chances on that spoke, sorted, no names: the page puts
-- a player among them. Counted as the profile counts (tdc_player_profile and
-- TDCStar.count): finished frames of finished singles matches, walkovers left out;
-- a director's published score on a finished singles match with no frames counts
-- towards the win rate alone, as that many frames won and lost.
--
-- Everything here is already on every signed-in player's star: this is less, as
-- it carries no names.
create function public.tdc_player_field()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_min constant integer := 20;
	v_out jsonb;
begin
	if (select auth.uid()) is null then
		raise exception 'Sign in to see where a player stands.';
	end if;

	with counted as (
		-- Finished matches, doubles left out (20261119124608)
		select m.id, m.home_side_kind, m.away_side_kind, m.home_player_id, m.away_player_id
		from public.tbl_matches m
		where m.status = 'complete'
			and not exists (select 1 from public.tbl_entities d
				where d.id in (m.home_entity_id, m.away_entity_id) and d.kind = 'pair' and not d.saved)
	),
	played as (
		select fp.player_id,
			f.winner_side = fp.side as won,
			case when f.break_side is null then null else f.break_side = fp.side end as broke,
			f.result_event
		from counted c
		join public.tbl_frames f on f.match_id = c.id and f.status = 'complete'
		join public.tbl_frame_participants fp on fp.frame_id = f.id
		where f.result_event is distinct from 'default'
	),
	entered as (
		-- A director's published score with no frames: each side's frames, won and lost
		select x.player_id, x.won, x.lost
		from counted c
		join public.tbl_match_result_override o on o.match_id = c.id
		cross join lateral private.tdc_match_score(c.id) s
		cross join lateral (values (c.home_player_id, s.home_score, s.away_score),
			(c.away_player_id, s.away_score, s.home_score)) x(player_id, won, lost)
		where c.home_side_kind = 'player' and c.away_side_kind = 'player'
			and o.published_at is not null
			and o.reason <> 'Moved through on the draw'
			and x.player_id is not null
			and not exists (select 1 from public.tbl_frames f where f.match_id = c.id and f.status = 'complete')
	),
	counts as (
		select player_id,
			sum(fp) as fp, sum(fw) as fw, sum(b) as b, sum(bw) as bw, sum(ob) as ob, sum(obw) as obw, sum(bf) as bf
		from (
			select player_id, 1 as fp, won::integer as fw,
				(broke is true)::integer as b, (broke is true and won)::integer as bw,
				(broke is false)::integer as ob, (broke is false and won)::integer as obw,
				(broke is true and won and result_event in ('break_and_finish', 'golden_break'))::integer as bf
			from played
			union all
			select player_id, (won + lost), won, 0, 0, 0, 0, 0
			from entered
		) z
		group by player_id
	),
	-- The star's spokes (TDCStar.LEAGUE_SPOKES): Win %, W | Own Brk, Lags Won,
	-- B&F | Own Brk, W | Opp Brk
	rates as (
		select 'win' as spoke, fw::numeric / fp as rate from counts where fp >= v_min
		union all select 'own', bw::numeric / b from counts where b >= v_min
		union all select 'lag', b::numeric / (b + ob) from counts where b + ob >= v_min
		union all select 'bf', bf::numeric / b from counts where b >= v_min
		union all select 'their', obw::numeric / ob from counts where ob >= v_min
	)
	select jsonb_build_object(
		'min', v_min,
		'spokes', jsonb_build_object(
			'win', '[]'::jsonb, 'own', '[]'::jsonb, 'lag', '[]'::jsonb, 'bf', '[]'::jsonb, 'their', '[]'::jsonb
		) || coalesce((
			select jsonb_object_agg(spoke, list)
			from (select spoke, jsonb_agg(round(rate, 4) order by rate) as list from rates group by spoke) s
		), '{}'::jsonb)
	) into v_out;

	return v_out;
end;
$$;
revoke execute on function public.tdc_player_field() from public, anon;
grant execute on function public.tdc_player_field() to authenticated;

-- ─── Events: the tournaments a player played ───
-- Each tournament with a match of theirs in it (as home or away player), newest
-- first: its name, the day of their last match there, and their place once its
-- draw has settled it (private.tdc_tournament_places: 1st, 2nd, 3rd and 4th;
-- null otherwise, or while it is still being played). A place of 1 is a title.
-- Single players only, as the places are.
create function public.tdc_player_events(p_player_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_out jsonb;
begin
	if (select auth.uid()) is null then
		raise exception 'Sign in to see a player''s events.';
	end if;
	if not exists (select 1 from public.tbl_players p where p.id = p_player_id) then
		raise exception 'No player with that id. Check the link.';
	end if;

	with theirs as (
		select private.tdc_match_competition(m.id) as competition_id,
			max(coalesce(m.started_at, m.scheduled_at, m.created_at)) as last_at
		from public.tbl_matches m
		where p_player_id in (m.home_player_id, m.away_player_id)
		group by 1
	)
	select coalesce(jsonb_agg(jsonb_build_object(
		'competition_id', c.id,
		'name', c.name,
		'at', t.last_at,
		'place', (select pl.place from private.tdc_tournament_places(c.id) pl where pl.player_id = p_player_id limit 1)
	) order by t.last_at desc), '[]'::jsonb)
	into v_out
	from theirs t
	join public.tbl_competitions c on c.id = t.competition_id
	where t.competition_id is not null
		and private.tdc_is_tournament(c.id);

	return jsonb_build_object('tournaments', v_out);
end;
$$;
revoke execute on function public.tdc_player_events(uuid) from public, anon;
grant execute on function public.tdc_player_events(uuid) to authenticated;
