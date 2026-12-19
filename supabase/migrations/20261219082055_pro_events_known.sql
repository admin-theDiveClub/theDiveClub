-- Pro events: the snooker draw keeps the matches the source has forgotten (docs/systems/tournaments.md,
-- "Pro events").
--
-- SnookerAPI's free key reads from yesterday on. On 19 Dec the Scottish Open's last 16, played two
-- days before, dropped out of its list, so the feed saw the quarter-finals as the first round, a
-- draw of 8 places against the site's 16, and every read failed. A match the source no longer
-- lists is one the site already holds: the feed now reads those back from the draw
-- (tdc_pro_snooker_known) and lays what the source lists over them, so the bracket it works out is
-- always the whole one.

-- ─── What the site already holds of a snooker pro event, in the source's shape ───

-- Every place the feed filled, as the match SnookerAPI listed: its id, round, best of N, both pros
-- (their SnookerAPI ids), frames won and winner. Best of N is the match's own, else the round's
-- (tdc_rules_for_round). A match with a published score is finished, a walkover too; one
-- started is live; the rest scheduled. Nothing for a tournament that is not a snooker pro event
create function private.tdc_pro_snooker_known(p_comp uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
	with st as (
		select s.id from public.tbl_stages s
		join public.tbl_competitions c on c.id = s.competition_id
		where s.competition_id = p_comp and c.pro_tour = 'snooker'
	),
	sz as (
		select count(*) * 2 as size from public.tbl_fixtures f join st on st.id = f.stage_id
		where f.bracket = 'main' and f.round = 1
	),
	side as (
		select e.id as entry, l.external_ref as pid, p.display_name as pname
		from public.tbl_entries e
		join public.tbl_entities en on en.id = e.entity_id
		join public.tbl_players p on p.id = en.solo_player_id
		join public.tbl_pro_links l on l.tour = 'snooker' and l.kind = 'player' and l.local_id = p.id
		where e.competition_id = p_comp
	),
	known as (
		select f.round, f.position, jsonb_build_object(
			'id', f.external_ref,
			'stage', 'main',
			'round', case n.matches when 1 then 'final' when 2 then 'semi_final' when 4 then 'quarter_final'
				else 'last_' || n.matches * 2 end,
			'best_of', (coalesce(m.rules, f.rules, private.tdc_rules_for_round(p_comp, 'main', f.round))->>'win_condition_target')::integer,
			'player_one', case when h.pid is not null then jsonb_build_object('id', h.pid, 'name', h.pname, 'score', o.home_score) end,
			'player_two', case when a.pid is not null then jsonb_build_object('id', a.pid, 'name', a.pname, 'score', o.away_score) end,
			'winner_id', case
				when f.advance_reason = 'walkover' then (select w.pid from side w where w.entry = f.advanced_entry_id)
				when o.published_at is not null and o.home_score > o.away_score then h.pid
				when o.published_at is not null and o.away_score > o.home_score then a.pid end,
			'walkover', coalesce(f.advance_reason = 'walkover', false),
			'status', case
				when f.advance_reason = 'walkover' or o.published_at is not null then 'finished'
				when f.match_id is not null then 'live'
				else 'scheduled' end,
			'date', null) as m
		from public.tbl_fixtures f
		join st on st.id = f.stage_id
		cross join sz
		cross join lateral (select (sz.size / (2 ^ f.round))::integer as matches) n
		left join public.tbl_matches m on m.id = f.match_id
		left join public.tbl_match_result_override o on o.match_id = f.match_id
		left join side h on h.entry = f.home_entry_id
		left join side a on a.entry = f.away_entry_id
		where f.bracket = 'main' and f.external_ref is not null
	)
	select coalesce(jsonb_agg(m order by round, position), '[]'::jsonb) from known;
$$;
revoke execute on function private.tdc_pro_snooker_known(uuid) from public, anon, authenticated;

-- ─── The hour's read hands the feed what the site holds ───

-- As in 20261218084900, with the draw the site already holds added to a snooker matches read
create or replace function public.tdc_pro_next()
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
		'event', v_t.event,
		'known', case when not v_list and v_t.id = 'snooker' and v_t.competition_id is not null
			then private.tdc_pro_snooker_known(v_t.competition_id) else '[]'::jsonb end);
end;
$$;
revoke execute on function public.tdc_pro_next() from public, anon, authenticated;
grant execute on function public.tdc_pro_next() to service_role;
