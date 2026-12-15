-- A tournament's prize money, and the count of who has paid (docs/design/payments.md §6; UV, 15 Dec).
--
-- What the director sets is kept, never what it comes to: the percentage of the entry fund, the
-- guaranteed amount, the subsidy, and how it is split over the places that win. The amounts are worked
-- out on the page (scripts/parts/prize.js) from those, the fee and the count below. Money is in whole
-- units of the fee's currency (a fee in credits: the venue's). Null: not set, so nothing shows.
--
-- The functions changed are the latest text, patched.

alter table public.tbl_competitions add column prize jsonb;
comment on column public.tbl_competitions.prize is
	'Its prize money as set: { percent, guaranteed, subsidy, split: [{ places, share }] }, the shares adding up to 100. Null: not set. Kept by tdc_set_prize.';

-- What is wrong with a prize, in words; null when it is right
create function private.tdc_prize_wrong(p jsonb)
returns text
language plpgsql immutable
set search_path = ''
as $$
declare
	v_places numeric;
	v_share  numeric;
begin
	if jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(p -> 'split') is distinct from 'array'
		or jsonb_typeof(p -> 'percent') is distinct from 'number' or jsonb_typeof(p -> 'guaranteed') is distinct from 'number'
		or jsonb_typeof(p -> 'subsidy') is distinct from 'number' then
		return 'TDC (Error): the prize is not in the form it is kept in.';
	end if;
	if (p ->> 'percent')::numeric not between 0 and 100 or (p ->> 'percent')::numeric % 1 <> 0 then
		return 'The prize is 0% to 100% of the entry fund.';
	end if;
	if (p ->> 'guaranteed')::numeric not between 0 and 100000000 or (p ->> 'guaranteed')::numeric % 1 <> 0 then
		return 'The guaranteed amount is a whole number, 0 or more.';
	end if;
	if (p ->> 'subsidy')::numeric not between 0 and 100000000 or (p ->> 'subsidy')::numeric % 1 <> 0 then
		return 'The subsidy is a whole number, 0 or more.';
	end if;
	if exists (select 1 from jsonb_array_elements(p -> 'split') s
		where jsonb_typeof(s -> 'places') is distinct from 'number' or jsonb_typeof(s -> 'share') is distinct from 'number') then
		return 'TDC (Error): the places that win are not in the form they are kept in.';
	end if;
	if exists (select 1 from jsonb_array_elements(p -> 'split') s
		where (s ->> 'places')::numeric < 1 or (s ->> 'places')::numeric % 1 <> 0 or (s ->> 'share')::numeric < 0) then
		return 'Each place that wins has a share of 0% or more.';
	end if;
	select sum((s ->> 'places')::numeric), sum((s ->> 'share')::numeric) into v_places, v_share from jsonb_array_elements(p -> 'split') s;
	if coalesce(v_places, 0) not between 1 and 16 then
		return 'Between 1 and 16 places win.';
	end if;
	if v_share <> 100 then
		return 'The places'' shares must add up to 100%.';
	end if;
	return null;
end;
$$;
revoke execute on function private.tdc_prize_wrong(jsonb) from public, anon, authenticated;

-- The prize set or, with nothing in it, taken off
create function public.tdc_set_prize(p_competition_id uuid, p_prize jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
	v_wrong text;
	v_prize jsonb := case when jsonb_typeof(p_prize) = 'null' then null else p_prize end;
begin
	if not exists (select 1 from public.tbl_competitions where id = p_competition_id) or not private.tdc_is_tournament(p_competition_id) then
		raise exception 'TDC (Error): tournament % not found.', p_competition_id;
	end if;
	if not private.tdc_can_run_tournament(p_competition_id) then
		raise exception 'Only the people running this tournament can change its prize money.';
	end if;
	if v_prize is not null then
		v_wrong := private.tdc_prize_wrong(v_prize);
		if v_wrong is not null then
			raise exception '%', v_wrong;
		end if;
		v_prize := case when (v_prize ->> 'percent')::numeric + (v_prize ->> 'guaranteed')::numeric + (v_prize ->> 'subsidy')::numeric = 0 then null
			else jsonb_build_object('percent', v_prize -> 'percent', 'guaranteed', v_prize -> 'guaranteed', 'subsidy', v_prize -> 'subsidy',
				'split', (select jsonb_agg(jsonb_build_object('places', s.x -> 'places', 'share', s.x -> 'share') order by s.n)
					from jsonb_array_elements(v_prize -> 'split') with ordinality s(x, n))) end;
	end if;
	update public.tbl_competitions set prize = v_prize where id = p_competition_id;
end;
$$;
revoke execute on function public.tdc_set_prize(uuid, jsonb) from public, anon;
grant execute on function public.tdc_set_prize(uuid, jsonb) to authenticated;

-- The count, never who: entries paid (a second buy-in is one too), confirmed entries paid, what has come
-- in and what it should come to, in the fee's own units (cash or credits). The total is what everybody
-- confirmed comes to, with the money in from anybody else. Paid on the site counts what was paid, unless
-- the rest of a raised fee is marked paid by hand; paid by hand counts the fee
create function private.tdc_fee_count(p_competition_id uuid)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
	with fee as (
		select case c.entry_fee_in when 'cash' then c.entry_fee_cash else c.entry_fee_credits end as amount
		from public.tbl_competitions c where c.id = p_competition_id
	), thing as (
		select 'entry' as kind, e.id, e.status, e.paid_at, e.paid_ledger_id, e.rest_paid_at
		from public.tbl_entries e where e.competition_id = p_competition_id
		union all
		select 'buy_in', b.id, e.status, b.paid_at, b.paid_ledger_id, b.rest_paid_at
		from public.tbl_entry_buy_ins b join public.tbl_entries e on e.id = b.entry_id
		where e.competition_id = p_competition_id
	), counted as (
		select t.kind, t.status, t.paid_at is not null as paid, fee.amount as fee,
			case when t.paid_at is null then 0
				when t.paid_ledger_id is not null and t.rest_paid_at is null then least(fee.amount, private.tdc_site_paid(t.kind, t.id))
				else fee.amount end as came_in
		from thing t cross join fee
	)
	select jsonb_build_object(
		'paid', count(*) filter (where paid),
		'confirmed_paid', count(*) filter (where paid and kind = 'entry' and status = 'confirmed'),
		'in', coalesce(sum(came_in), 0),
		'total', coalesce(sum(case when status = 'confirmed' then fee else came_in end), 0))
	from counted;
$$;
revoke execute on function private.tdc_fee_count(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tdc_competition_view(p_competition_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
	-- A league season has its own answer, and its own rule for who may see it
	-- (private.tdc_league_season_view; docs/design/new-ui.md §5.1, 7 Dec)
	if v_c.id is not null and private.tdc_is_league_season(v_c.id) then
		return private.tdc_league_season_view(v_c.id);
	end if;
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
				'scotch', v_c.scotch,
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
				'entry_fee_in', v_c.entry_fee_in,
				'entry_fee_cash', v_c.entry_fee_cash,
				'entry_fee_currency', v_c.entry_fee_currency,
				'prize', v_c.prize,
				'credit_price', (select jsonb_build_object('cents', pr.cents_per_credit, 'currency', v.currency)
					from public.tbl_competition_venues cv
					join public.tbl_venues v on v.id = cv.venue_id and v.active and v.sells_credits
					join public.tbl_credit_prices pr on pr.venue_id = v.id
					where cv.competition_id = v_c.id
					order by (cv.venue_id = private.tdc_competition_pay_venue(v_c.id)) desc nulls last, cv.position
					limit 1),
				'sanctioned', v_c.sanctioned),
			'rules', v_s.rules || v_c.rules,
			'entries_count', (select count(*) from public.tbl_entries en
				where en.competition_id = v_c.id and en.status <> 'withdrawn'),
			'confirmed_count', (select count(*) from public.tbl_entries en
				where en.competition_id = v_c.id and en.status = 'confirmed'),
			'fee_count', private.tdc_fee_count(v_c.id),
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
				'auto_start', st.auto_start,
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
$function$;

-- The next one of a series keeps the prize as it is set, with the fee
CREATE OR REPLACE FUNCTION public.tdc_next_tournament(p_from_id uuid, p_starts_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_name text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_me   uuid;
	v_from public.tbl_tournaments;
	v_id   uuid;
	v_r    public.tbl_tournaments;
begin
	if (select auth.uid()) is null then
		raise exception 'TDC (Error): not signed in.';
	end if;
	select id into v_me from public.tbl_players where user_id = (select auth.uid());
	if v_me is null then
		raise exception 'TDC (Error): no player profile for this account.';
	end if;

	select * into v_from from public.tbl_tournaments where id = p_from_id;
	if not found then
		raise exception 'TDC (Error): no such tournament.';
	end if;
	if not private.tdc_can_run_tournament(p_from_id) then
		raise exception 'Only the people running this tournament can make the next one.';
	end if;
	if not v_from.is_recurring then
		raise exception 'This tournament is not recurring. Turn on Recurring in its Details first.';
	end if;
	-- As tdc_create_tournament: a tournament is tied to a venue only by its
	-- owner or admin (17 Nov), so staff who run this one cannot make another there.
	if v_from.venue_id is not null
		and not private.tdc_has_venue_role(v_from.venue_id, array['owner', 'admin']) then
		raise exception 'Only an owner or admin of that venue can make its next tournament.';
	end if;

	-- Three unfinished at once (20261214071500)
	perform private.tdc_check_event_limit((select auth.uid()));

	-- A new competition in the same series (stage 3, row 5).
	v_r.created_by        := (select auth.uid());
	v_r.venue_id          := v_from.venue_id;
	v_r.name              := coalesce(nullif(trim(p_name), ''), v_from.name);
	v_r.format            := v_from.format;
	v_r.rules             := v_from.rules;
	v_r.starts_at         := p_starts_at;
	v_r.max_entrants      := v_from.max_entrants;
	v_r.entry_fee_credits := v_from.entry_fee_credits;
	v_r.entry_mode        := v_from.entry_mode;
	v_r.paid_confirms     := v_from.paid_confirms;
	v_r.progression       := v_from.progression;
	v_r.create_matches    := v_from.create_matches;
	v_r.third_place       := v_from.third_place;
	v_r.is_listed         := v_from.is_listed;
	v_r.is_recurring      := true;
	v_r.series_id         := coalesce(v_from.series_id, v_from.id);
	v_r.format_options    := v_from.format_options;
	v_id := private.tdc_put_tournament(v_r);
	update public.tbl_competitions n
	set entry_fee_in = o.entry_fee_in, entry_fee_cash = o.entry_fee_cash, entry_fee_currency = o.entry_fee_currency, prize = o.prize
	from public.tbl_competitions o
	where n.id = v_id and o.id = p_from_id;

	-- Whether matches start on their own, carried as every setting is
	-- (tbl_stages.auto_start, 5 Dec)
	update public.tbl_stages ns
	set auto_start = os.auto_start
	from public.tbl_stages os
	where ns.competition_id = v_id and ns.position = 1
		and os.competition_id = p_from_id and os.position = 1;

	-- Each round's own rules. A round with no fixture yet is still a round
	-- number, so they apply as soon as the draw has that round.
	insert into public.tbl_round_rules (stage_id, bracket, round, rules, created_by)
	select ns.id, r.bracket, r.round, r.rules, (select auth.uid())
	from public.tbl_round_rules r
	join public.tbl_stages os on os.id = r.stage_id and os.competition_id = p_from_id and os.position = 1
	join public.tbl_stages ns on ns.competition_id = v_id and ns.position = 1;

	-- Where it is played: the venues the last one already listed, so nobody
	-- is choosing a venue here (tdc_check_venue_list asks only of new ones).
	insert into public.tbl_competition_venues (competition_id, venue_id, position, created_by)
	select v_id, v.venue_id, v.position, (select auth.uid())
	from public.tbl_competition_venues v
	where v.competition_id = p_from_id;

	-- Everybody who runs it (UV), and whoever made this one a director too, or
	-- they could not run what they just made.
	insert into public.tbl_competition_roles (created_by, tournament_id, competition_id, player_id, role)
	select (select auth.uid()), v_id, v_id, r.player_id, r.role
	from public.tbl_competition_roles r
	where r.tournament_id = p_from_id;

	insert into public.tbl_competition_roles (created_by, tournament_id, competition_id, player_id, role)
	values ((select auth.uid()), v_id, v_id, v_me, 'director')
	on conflict on constraint tbl_competition_roles_one_each do nothing;

	-- The poster, with its choices and sharing. After the roles: publishing asks
	-- whether the caller runs it. Visible to public shares one regardless, as on
	-- create (tdc_create_tournament).
	if exists (select 1 from public.tbl_posters where competition_id = p_from_id) then
		perform public.tdc_publish_poster(v_id, p.include_entrants, p.include_draw, p.is_public or v_from.is_listed)
		from public.tbl_posters p
		where p.competition_id = p_from_id;
	elsif v_from.is_listed then
		perform public.tdc_publish_poster(v_id, false, false, true);
	end if;

	return v_id;
end;
$function$;
