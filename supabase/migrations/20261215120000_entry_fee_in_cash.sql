-- The entry fee in cash or credits (docs/design/payments.md §6; UV, 15 Dec).
--
-- Cash is an amount in a currency, shown wherever the fee is; no payment moves through the site for
-- it and the director ticks Paid by hand. Credits work as they did. A fee is one or the other, so
-- every rule on paying from credits (entry_fee_credits) reads a cash fee as no credits owed.
-- Tournaments only: a league keeps no fee yet.
--
-- The functions changed are the latest text, patched.

-- The country a venue is in, where its currency comes from. No box on its page yet
alter table public.tbl_venues add column country text not null default 'ZA' check (country ~ '^[A-Z]{2}$');
comment on column public.tbl_venues.country is 'The country it is in, two letters (ISO 3166). Its currency is this country''s.';

alter table public.tbl_competitions
	add column entry_fee_in text not null default 'cash' check (entry_fee_in in ('cash', 'credits')),
	add column entry_fee_cash integer not null default 0 check (entry_fee_cash between 0 and 10000000),
	add column entry_fee_currency text not null default 'ZAR' check (entry_fee_currency ~ '^[A-Z]{3}$');
comment on column public.tbl_competitions.entry_fee_in is 'Whether the entry fee is in cash (entry_fee_cash, paid by hand) or credits (entry_fee_credits).';
comment on column public.tbl_competitions.entry_fee_cash is 'The entry fee in cash, in whole units of entry_fee_currency. 0 while the fee is in credits.';

update public.tbl_competitions set entry_fee_in = 'credits' where entry_fee_credits > 0;

alter table public.tbl_competitions add constraint tbl_competitions_fee_one_side
	check (case entry_fee_in when 'cash' then entry_fee_credits = 0 else entry_fee_cash = 0 end);

-- A fee written in credits is a fee in credits, whichever function wrote it
create function private.tdc_fee_side()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
	if new.entry_fee_credits > 0 then
		new.entry_fee_in := 'credits';
		new.entry_fee_cash := 0;
	end if;
	return new;
end;
$$;
revoke execute on function private.tdc_fee_side() from public, anon, authenticated;
create trigger tbl_competitions_fee_side before insert or update of entry_fee_credits, entry_fee_in, entry_fee_cash on public.tbl_competitions
	for each row execute function private.tdc_fee_side();

-- An amount in words: R1,680; in another currency, USD 1,680
create function private.tdc_money(p_amount bigint, p_currency text)
returns text
language sql immutable
set search_path = ''
as $$
	select case p_currency when 'ZAR' then 'R' else p_currency || ' ' end || trim(to_char(p_amount, '999,999,999,990'));
$$;
revoke execute on function private.tdc_money(bigint, text) from public, anon, authenticated;

-- The currencies a fee may be in: those of the venues affiliated with us
create function public.tdc_currencies()
returns table (currency text)
language sql stable security definer
set search_path = ''
as $$
	select distinct v.currency from public.tbl_venues v where v.active order by 1;
$$;
revoke execute on function public.tdc_currencies() from public, anon;
grant execute on function public.tdc_currencies() to authenticated;

-- A tournament's fee: which side it is on, and how much. Going from credits to cash gives back what was
-- paid on the site (tbl_competitions_fee_changed)
create function public.tdc_set_entry_fee(p_competition_id uuid, p_in text, p_amount integer, p_currency text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
	v_c public.tbl_competitions%rowtype;
	v_currency text;
begin
	select * into v_c from public.tbl_competitions where id = p_competition_id;
	if v_c.id is null or not private.tdc_is_tournament(v_c.id) then
		raise exception 'TDC (Error): tournament % not found.', p_competition_id;
	end if;
	if not private.tdc_can_run_tournament(v_c.id) then
		raise exception 'Only the people running this tournament can change its entry fee.';
	end if;
	if p_in is null or p_in not in ('cash', 'credits') then
		raise exception 'TDC (Error): an entry fee is in cash or credits, not "%".', coalesce(p_in, 'nothing');
	end if;
	if p_amount is null or p_amount < 0 or p_amount > 10000000 then
		raise exception 'The entry fee is a whole number, 0 or more.';
	end if;
	v_currency := coalesce(p_currency, v_c.entry_fee_currency);
	if v_currency <> v_c.entry_fee_currency and not exists (select 1 from public.tbl_venues where active and currency = v_currency) then
		raise exception 'No venue on the site uses %.', v_currency;
	end if;
	if p_in = 'credits' and v_c.entry_fee_in <> 'credits' then
		if not exists (select 1 from public.tbl_competition_venues where competition_id = v_c.id) then
			raise exception 'Add the venue it is played at first: players pay into its credits.';
		end if;
		if not exists (select 1 from public.tbl_competition_venues cv join public.tbl_venues v on v.id = cv.venue_id
			where cv.competition_id = v_c.id and v.active and v.sells_credits) then
			raise exception 'The venue it is played at can''t take payments on the site, so its fee is in cash.';
		end if;
	end if;
	update public.tbl_competitions
	set entry_fee_in = p_in,
		entry_fee_cash = case p_in when 'cash' then p_amount else 0 end,
		entry_fee_credits = case p_in when 'credits' then p_amount else 0 end,
		entry_fee_currency = v_currency
	where id = v_c.id;
end;
$$;
revoke execute on function public.tdc_set_entry_fee(uuid, text, integer, text) from public, anon;
grant execute on function public.tdc_set_entry_fee(uuid, text, integer, text) to authenticated;

-- What was paid on the site goes back when the fee moves to cash, and the player is told so
CREATE OR REPLACE FUNCTION private.tdc_competition_fee_changed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_r   record;
	v_net integer;
	v_fee integer := greatest(new.entry_fee_credits, 0);
begin
	if not private.tdc_is_tournament(new.id) then
		return null;
	end if;
	for v_r in
		select 'entry' as kind, e.id, e.status, e.rest_paid_at, l.player_id
		from public.tbl_entries e
		join public.tbl_credit_ledger l on l.id = e.paid_ledger_id
		where e.competition_id = new.id
		union all
		select 'buy_in', b.id, e.status, b.rest_paid_at, l.player_id
		from public.tbl_entry_buy_ins b
		join public.tbl_entries e on e.id = b.entry_id
		join public.tbl_credit_ledger l on l.id = b.paid_ledger_id
		where e.competition_id = new.id
	loop
		v_net := private.tdc_site_paid(v_r.kind, v_r.id);
		if v_net > v_fee then
			perform private.tdc_refund_site_payment(v_r.kind, v_r.id, auth.uid(),
				case when new.entry_fee_in = 'cash' and old.entry_fee_in = 'credits' then 'Fee now in cash' else 'Fee lowered' end, v_net - v_fee);
		elsif new.entry_fee_credits > old.entry_fee_credits and v_net < v_fee
			and v_r.rest_paid_at is null and v_r.status <> 'withdrawn' then
			perform private.tdc_notify(
				v_r.player_id, 'tournament', v_r.kind || '_fee_raised',
				left(format('%s more credits for %s', v_fee - v_net, new.name), 120),
				format('The entry fee was raised to %s credits, and %s paid %s. Pay the rest on its page.', v_fee,
					case when v_r.kind = 'entry' then 'you' else 'your buy-in' end, v_net),
				'/competition/?c=' || new.id, null, new.id, private.tdc_me());
		end if;
	end loop;
	return null;
end;
$function$;

CREATE OR REPLACE FUNCTION private.tdc_refund_site_payment(p_kind text, p_id uuid, p_by uuid, p_reason text, p_credits integer DEFAULT NULL::integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_paid   uuid;
	v_row    public.tbl_credit_ledger%rowtype;
	v_refund uuid;
	v_comp   public.tbl_competitions%rowtype;
	-- Part of it (PM9): what is still paid on the site, and what goes back
	v_net    integer;
	v_back   integer;
	-- Each payer's share (UV, 15 Dec), and what is still to give back
	v_payer  record;
	v_left   integer;
	v_part   integer;
begin
	if p_kind = 'entry' then
		select paid_ledger_id into v_paid from public.tbl_entries where id = p_id for update;
	elsif p_kind = 'buy_in' then
		select paid_ledger_id into v_paid from public.tbl_entry_buy_ins where id = p_id for update;
	else
		raise exception 'TDC (Error): % is not something refunded to credits.', coalesce(p_kind, 'nothing');
	end if;
	if v_paid is null then
		raise exception 'This wasn''t paid on the site, so there is nothing to refund.';
	end if;
	-- All that is still paid on the site, or the part asked (a lowered fee, PM9); never more
	v_net := private.tdc_site_paid(p_kind, p_id);
	v_back := coalesce(p_credits, v_net);
	if v_back <= 0 or v_back > v_net then
		raise exception 'TDC (Error): % credits can''t go back; % are paid on the site.', v_back, v_net;
	end if;
	-- Each gets back what they paid, and no more (UV, 15 Dec). A part goes back to whoever paid last
	-- first, up to what they paid, then to the one before (the rest of a raised fee is a payment of
	-- its own). Each share is made against that payer's latest payment
	v_left := v_back;
	for v_payer in select * from private.tdc_site_payers(p_kind, p_id) loop
		exit when v_left <= 0;
		v_part := least(v_payer.paid, v_left);
		v_left := v_left - v_part;
		select * into v_row from public.tbl_credit_ledger where id = v_payer.ledger_id;
		perform pg_advisory_xact_lock(hashtextextended(v_row.venue_id::text || ':' || v_row.player_id::text, 0));
		v_refund := gen_random_uuid();
		insert into public.tbl_credit_ledger (id, venue_id, player_id, amount, entry_type, reason, created_by, idempotency_key, entry_id, buy_in_id, refund_of)
		values (v_refund, v_row.venue_id, v_row.player_id, v_part, p_kind || '_refund', left(p_reason, 200), p_by,
			p_kind || '_refund:' || v_refund, v_row.entry_id, v_row.buy_in_id, v_row.id);
		-- The player is told (UV, 11 Dec): "50 credits back for Summer Singles"
		select c.* into v_comp from public.tbl_entries e
		join public.tbl_competitions c on c.id = e.competition_id
		where e.id = coalesce(v_row.entry_id, (select b.entry_id from public.tbl_entry_buy_ins b where b.id = v_row.buy_in_id));
		perform private.tdc_notify(
			v_row.player_id, 'tournament', p_kind || '_refunded',
			left(format('%s credits back for %s', v_part, v_comp.name), 120),
			case when p_reason = 'Tournament cancelled'
				then format('It was cancelled. They are on your balance at %s.', (select name from public.tbl_venues where id = v_row.venue_id))
				when p_reason = 'Fee lowered'
				then format('The entry fee was lowered to %s credits. They are on your balance at %s.', v_comp.entry_fee_credits,
					(select name from public.tbl_venues where id = v_row.venue_id))
				when p_reason = 'Fee now in cash'
				then format('%s They are on your balance at %s.', case when v_comp.entry_fee_cash > 0
						then format('The entry fee is now %s, paid to whoever runs it.', private.tdc_money(v_comp.entry_fee_cash, v_comp.entry_fee_currency))
						else 'There is no entry fee now.' end,
					(select name from public.tbl_venues where id = v_row.venue_id))
				else format('Your %s was refunded to your balance at %s.', case when p_kind = 'entry' then 'entry' else 'buy-in' end,
					(select name from public.tbl_venues where id = v_row.venue_id)) end,
			'/competition/?c=' || v_comp.id, null, v_comp.id, private.tdc_me());
	end loop;
	if v_left <> 0 then
		raise exception 'TDC (Error): % of % credits have nobody to go back to.', v_left, v_back;
	end if;

	-- Nothing left paid on the site: unpaid, and the rest's hand mark with it
	if v_back = v_net then
		if p_kind = 'entry' then
			update public.tbl_entries set paid_at = null, paid_ledger_id = null, rest_paid_at = null where id = p_id;
		else
			update public.tbl_entry_buy_ins set paid_at = null, paid_ledger_id = null, rest_paid_at = null where id = p_id;
		end if;
	end if;
	return v_back;
end;
$function$;

-- The fee for everybody: its side, amount and currency, and what a credit costs where it is paid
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

CREATE OR REPLACE FUNCTION private.tdc_poster_snapshot(p_tournament_id uuid, p_include_entrants boolean, p_include_draw boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t      record;
	v_venue  text;
	v_out    jsonb;
	v_live   integer;
	v_conf   integer;
begin
	select t.id, t.venue_id, t.name, st.format, st.starts_at, t.max_entries as max_entrants,
		t.entry_fee_credits, t.entry_fee_cash, t.entry_fee_currency, case t.entry_mode when 'director_only' then 'td_only' else t.entry_mode end as entry_mode,
		t.sanctioned, st.third_place,
		private.tdc_rules_for_round(t.id, null, null) as rules   -- no round: the tournament's own
	into v_t
	from public.tbl_competitions t
	left join public.tbl_stages st on st.competition_id = t.id and st.position = 1
	where t.id = p_tournament_id and private.tdc_is_tournament(t.id);
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	select name into v_venue from public.tbl_venues where id = v_t.venue_id;

	select count(*) filter (where status <> 'withdrawn'),
		count(*) filter (where status = 'confirmed')
	into v_live, v_conf
	from public.tbl_entries
	where competition_id = p_tournament_id;

	-- The tournament itself. Always included: this is the poster.
	--
	-- Note what is absent. No notes — those are the TD's. No entry fee in
	-- credits as a bare number without the venue context to read it. No
	-- created_by, no venue_id, no ids of any kind except the tournament's own,
	-- which is already in the address, those of the venues it is played at,
	-- for the links to their pages, and (24 Nov) the players', for the links
	-- to their profiles.
	v_out := jsonb_build_object(
		'version', 5,
		'tournament_id', v_t.id,
		'name', v_t.name,
		'format', v_t.format,
		'status', private.tdc_tournament_status(v_t.id),
		'starts_at', v_t.starts_at,
		'venue_name', v_venue,
		'venues', private.tdc_tournament_venue_list(v_t.id),
		'max_entrants', v_t.max_entrants,
		'entry_fee_credits', v_t.entry_fee_credits,
		'entry_fee_cash', v_t.entry_fee_cash,
		'entry_fee_currency', v_t.entry_fee_currency,
		'entry_mode', v_t.entry_mode,
		'sanctioned', v_t.sanctioned,
		'third_place', v_t.third_place,
		-- Counts, not names. UV: "the poster page is just the tournament
		-- information and maybe how many confirmed/interested entrants there
		-- are" — which is also what a poster advertising for entries needs.
		'entrants', jsonb_build_object(
			'total', v_live,
			'confirmed', v_conf,
			'interested', v_live - v_conf),
		-- The ruleset, filtered to what a player is told. Shot clock yes,
		-- dispute window no. See the player_facing work in TDCMatchDef — until
		-- that flag exists, the list is held here and this is the only caller.
		'rules', private.tdc_poster_rules(v_t.rules),
		-- How many rounds the main bracket has, so a round can be named.
		'rounds', (
			select max(f.round) from public.tbl_fixtures f
			join public.tbl_stages st on st.id = f.stage_id
			where st.competition_id = p_tournament_id and f.bracket = 'main'),
		-- The rounds with rules of their own, through the same filter.
		'round_rules', coalesce((
			select jsonb_agg(jsonb_build_object(
				'bracket', rr.bracket,
				'round', rr.round,
				'rules', private.tdc_poster_rules(private.tdc_rules_for_round(p_tournament_id, rr.bracket, rr.round)))
				order by rr.bracket, rr.round)
			from public.tbl_round_rules rr
			join public.tbl_stages st on st.id = rr.stage_id
			where st.competition_id = p_tournament_id and st.position = 1
		), '[]'::jsonb),
		-- Who runs it, as the league join page shows a league's.
		'officials', coalesce((
			select jsonb_agg(jsonb_build_object(
				'name', p.display_name,
				'player_id', p.id,
				'role', rt.name,
				'avatar_path', p.avatar_path)
				order by rt.rank desc, p.display_name)
			from public.tbl_competition_roles r
			join public.tbl_players p on p.id = r.player_id
			join public.tbl_competition_role_types rt on rt.key = r.role
			where r.competition_id = p_tournament_id
		), '[]'::jsonb)
	);

	-- Who is in it, by display name only. Opt-in, because UV's considered
	-- answer was that the real entrant list is the TD's.
	if p_include_entrants then
		v_out := v_out || jsonb_build_object('entrant_names', coalesce((
			select jsonb_agg(p.display_name order by e.seed nulls last, p.display_name, p.id)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			cross join lateral private.tdc_side_person(x.id) p
			where e.competition_id = p_tournament_id and e.status <> 'withdrawn'
		), '[]'::jsonb))
		-- Each name's player, in the same order (24 Nov), for the link to their
		-- profile. Beside the names rather than in place of them, so a page or
		-- the designer text that reads entrant_names is unchanged.
		|| jsonb_build_object('entrant_ids', coalesce((
			select jsonb_agg((select z.id from public.tbl_players z where z.id = p.id) order by e.seed nulls last, p.display_name, p.id)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			cross join lateral private.tdc_side_person(x.id) p
			where e.competition_id = p_tournament_id and e.status <> 'withdrawn'
		), '[]'::jsonb))
		-- Each name's status and picture, in the same order (24 Nov), so the
		-- page can list Confirmed and Interested apart, with faces.
		|| jsonb_build_object('entrant_statuses', coalesce((
			select jsonb_agg(e.status order by e.seed nulls last, p.display_name, p.id)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			cross join lateral private.tdc_side_person(x.id) p
			where e.competition_id = p_tournament_id and e.status <> 'withdrawn'
		), '[]'::jsonb))
		|| jsonb_build_object('entrant_avatars', coalesce((
			select jsonb_agg(p.avatar_path order by e.seed nulls last, p.display_name, p.id)
			from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			cross join lateral private.tdc_side_person(x.id) p
			where e.competition_id = p_tournament_id and e.status <> 'withdrawn'
		), '[]'::jsonb));
	end if;

	-- The draw, with whatever has been decided. Opt-in. Scores come from
	-- tdc_tournament_draw, which reads through tdc_match_score, so a TD's
	-- hand-set result appears here the same as a counted one.
	if p_include_draw then
		v_out := v_out || jsonb_build_object('draw', coalesce((
			select jsonb_agg(jsonb_build_object(
				'bracket', d.bracket,
				'round', d.round,
				'position', d."position",
				'home', d.home_name,
				'away', d.away_name,
				-- Each side's player (24 Nov), for the link to their profile.
				'home_player_id', (select z.id from public.tbl_players z where z.id = d.home_player_id),
				'away_player_id', (select z.id from public.tbl_players z where z.id = d.away_player_id),
				-- Each side's picture (24 Nov), as the entrants have theirs.
				'home_avatar', d.home_avatar,
				'away_avatar', d.away_avatar,
				'home_frames', d.home_frames,
				'away_frames', d.away_frames,
				-- Resolved to a name here: the draw returns an entrant id, and
				-- an id has no business in something a stranger reads.
				'winner', case
					when d.winner_entrant_id is null then null
					when d.winner_entrant_id = d.home_entrant_id then d.home_name
					when d.winner_entrant_id = d.away_entrant_id then d.away_name
				end,
				'match_status', d.match_status,
				-- So a poster generated mid-tournament can mark a result that
				-- has not been published as not yet official, rather than
				-- presenting it as settled.
				'published', d.published,
				-- A hand-set result is shown as one. The TD's score advances
				-- the bracket either way, and disguising it would be worse.
				'set_by_hand', d.overridden)
				order by d.bracket, d.round, d."position")
			from public.tdc_tournament_draw(p_tournament_id) d
		), '[]'::jsonb));
	end if;

	return v_out;
end;
$function$;

-- The next one of a series keeps the fee as it is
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
	set entry_fee_in = o.entry_fee_in, entry_fee_cash = o.entry_fee_cash, entry_fee_currency = o.entry_fee_currency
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
