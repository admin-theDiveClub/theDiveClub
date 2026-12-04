-- The tournament page's read: tdc_competition_view (docs/design/competition-page.md,
-- step 1; docs/design/competitions.md §11.4). The new page (/competition/?c=)
-- calls it on load and after every write: the banner, the tiles under it and
-- who is looking, in one answer. Built from today's reads, which stay as they
-- are for the old pages until the switch: the status as tdc_tournament_status
-- gives it, the officials as tdc_competition_officials (with their pictures,
-- as the poster's snapshot already shows them to anyone), the venues as
-- tdc_tournament_venue_list, the draw's state as tdc_draw_state.
--
-- Who may read it, as today: anyone signed in, any tournament (the old
-- tbl_tournaments policy, "Signed-in users can see tournaments"); signed out,
-- only a tournament visible to the public (is_listed, as tdc_tournament_public
-- and tdc_public_draw). Not there, or not for this visitor: null, the same
-- answer for both, so a stranger learns nothing of an unlisted tournament.
--
-- Tournaments only for now (Claude's, 4 Dec): a league season is a
-- competition too, but who may see one is its own rule (test 069); leagues
-- join when the league page does. The shape is §11.4's, less two keys the
-- tournament page has no use for: tabs (the page has none, DECISIONS 4 Dec, "A
-- tournament is created and edited on its own page") and readiness (a
-- league's lineups). my_rank is null until the standings (step 10).
--
-- competition.settings holds every competition setting TDCCompetitionDef
-- (scripts/competition-settings.js) defines, by the same keys; the stage
-- settings are on each stage. rules is the competition's ruleset as a match
-- would get it before any stage or round says otherwise: the series' full
-- ruleset with the competition's own overrides laid over it (§5).

create function public.tdc_competition_view(p_competition_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_uid  uuid := (select auth.uid());
	v_c    public.tbl_competitions;
	v_s    public.tbl_series;
	v_runs boolean := false;
	v_me   uuid;
	v_mine jsonb;
	v_play text;
begin
	select * into v_c from public.tbl_competitions where id = p_competition_id;
	if v_c.id is null or not private.tdc_is_tournament(v_c.id) then
		return null;
	end if;
	if v_uid is null and not v_c.is_listed then
		return null;
	end if;
	select * into v_s from public.tbl_series where id = v_c.series_id;

	if v_uid is not null then
		v_runs := private.tdc_can_run_tournament(v_c.id);
		select id into v_me from public.tbl_players where user_id = v_uid;
	end if;

	-- Where the one looking stands: their entry (alone, or through a pair or
	-- team they are on), else their place waiting for a team
	if v_me is not null then
		select jsonb_build_object('entry_id', en.id, 'entity_id', en.entity_id, 'member_id', m.id,
				'is_captain', coalesce(m.is_captain, false), 'status', en.status, 'confirmed_at', en.confirmed_at)
			into v_mine
			from public.tbl_entries en
			join public.tbl_entities e on e.id = en.entity_id
			left join public.tbl_members m on m.entity_id = e.id and m.player_id = v_me
			where en.competition_id = v_c.id and (e.solo_player_id = v_me or m.id is not null)
			order by (en.status = 'withdrawn'), en.created_at
			limit 1;
		if v_mine is null then
			select jsonb_build_object('entry_id', null, 'entity_id', null, 'member_id', m.id,
					'is_captain', false, 'status', m.status, 'confirmed_at', m.confirmed_at)
				into v_mine
				from public.tbl_members m
				where m.competition_id = v_c.id and m.entity_id is null and m.player_id = v_me
				limit 1;
		end if;
	end if;
	v_mine := jsonb_build_object('player_id', v_me) || coalesce(v_mine, jsonb_build_object(
		'entry_id', null, 'entity_id', null, 'member_id', null, 'is_captain', false, 'status', null, 'confirmed_at', null));

	v_play := case
		when not exists (select 1 from public.tbl_fixtures f join public.tbl_stages st on st.id = f.stage_id
			where st.competition_id = v_c.id) then 'none'
		when private.tdc_derived_tournament_status(v_c.id) = 'complete' then 'complete'
		when private.tdc_tournament_play_started(v_c.id) then 'live'
		else 'draft'
	end;

	return jsonb_build_object(
		'competition', jsonb_build_object(
			'competition_id', v_c.id,
			'name', v_c.name,
			'status', private.tdc_tournament_status(v_c.id),
			'would_be_status', private.tdc_derived_tournament_status(v_c.id),
			'status_manual', v_c.status_manual,
			'starts_on', v_c.starts_on,
			'ends_on', v_c.ends_on,
			'picture_path', v_c.picture_path,
			'short_code', v_c.short_code,
			'venue', (select jsonb_build_object('id', v.id, 'name', v.name, 'picture_path', v.picture_path)
				from public.tbl_venues v where v.id = v_c.venue_id),
			'venues', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'picture_path', v.picture_path)
					order by cv.position)
				from public.tbl_competition_venues cv
				join public.tbl_venues v on v.id = cv.venue_id
				where cv.competition_id = v_c.id), '[]'::jsonb),
			'settings', jsonb_build_object(
				'side_size', v_c.side_size,
				'play', v_c.play,
				'accounts_required', v_c.accounts_required,
				'entry_mode', v_c.entry_mode,
				'paid_confirms', v_c.paid_confirms,
				'payment_by', v_c.payment_by,
				'is_listed', v_c.is_listed,
				'public_shows_players', v_c.public_shows_players,
				'max_entries', v_c.max_entries,
				'max_reserves', v_c.max_reserves,
				'captains_claim', v_c.captains_claim,
				'join_requests', v_c.join_requests,
				'entry_fee_credits', v_c.entry_fee_credits,
				'sanctioned', v_c.sanctioned),
			'rules', v_s.rules || v_c.rules,
			'entries_count', (select count(*) from public.tbl_entries en
				where en.competition_id = v_c.id and en.status <> 'withdrawn'),
			'confirmed_count', (select count(*) from public.tbl_entries en
				where en.competition_id = v_c.id and en.status = 'confirmed'),
			'i_run_it', v_runs,
			'my_rank', null),
		'series', jsonb_build_object(
			'series_id', v_s.id,
			'name', v_s.name,
			'called', v_s.called,
			'recurring', v_s.recurring,
			'picture_path', v_s.picture_path,
			'short_code', v_s.short_code,
			'document_path', v_s.document_path,
			'show_generated_rules', v_s.show_generated_rules,
			'competitions', coalesce((select jsonb_agg(jsonb_build_object('competition_id', o.id, 'name', o.name,
					'status', private.tdc_tournament_status(o.id), 'starts_on', o.starts_on)
					order by o.starts_on desc nulls last, o.created_at desc)
				from public.tbl_competitions o where o.series_id = v_s.id), '[]'::jsonb),
			'i_may_manage', v_runs),
		'stages', coalesce((select jsonb_agg(jsonb_build_object(
				'stage_id', st.id,
				'position', st.position,
				'name', st.name,
				'format', st.format,
				'format_options', st.format_options,
				'third_place', st.third_place,
				'progression', st.progression,
				'auto_draw', st.auto_draw,
				'counts_to_table', st.counts_to_table,
				'starts_at', st.starts_at,
				'rules', st.rules,
				'venue', (select jsonb_build_object('id', v.id, 'name', v.name, 'picture_path', v.picture_path)
					from public.tbl_venues v where v.id = st.venue_id),
				'tables', coalesce((select jsonb_agg(jsonb_build_object('table_id', vt.id, 'number', vt.number, 'name', vt.name)
						order by sbt.position)
					from public.tbl_stage_tables sbt
					join public.tbl_venue_tables vt on vt.id = sbt.table_id
					where sbt.stage_id = st.id), '[]'::jsonb),
				'state', v_play)
				order by st.position)
			from public.tbl_stages st where st.competition_id = v_c.id), '[]'::jsonb),
		'officials', coalesce((select jsonb_agg(jsonb_build_object('player_id', p.id, 'display_name', p.display_name,
					'avatar_path', p.avatar_path, 'role', r.role, 'role_name', t.name, 'rank', t.rank)
					order by t.rank desc, p.display_name)
			from public.tbl_competition_roles r
			join public.tbl_players p on p.id = r.player_id
			join public.tbl_competition_role_types t on t.key = r.role
			where r.competition_id = v_c.id), '[]'::jsonb),
		'me', v_mine);
end;
$$;

comment on function public.tdc_competition_view(uuid) is
	'The tournament page''s read (docs/design/competitions.md §11.4): the competition, its series, stages, officials and where the caller stands. Signed out, only a listed tournament; null when not there.';

revoke execute on function public.tdc_competition_view(uuid) from public;
grant execute on function public.tdc_competition_view(uuid) to anon, authenticated;
