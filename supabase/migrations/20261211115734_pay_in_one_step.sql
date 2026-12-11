-- Payments Stage 2, step 1: pay in one step, the base (docs/design/payments.md §2, §6, §12;
-- DECISIONS 11 Dec, "Payments Stage 2: pay in one step"; docs/systems/payments.md, "Paying for a
-- tournament").
--
-- Every payment buys credits, and a thing is paid only from a credit balance at its venue (UV,
-- 10 Dec). Here a tournament's entry and a second buy-in are paid from credits; when the balance is
-- short the player tops up exactly what is missing online and the thing is paid in the same step.
--
--   The venue: a tournament is paid at the venue it is played at when there is exactly one; with
--     several, at the one chosen on it (pay_venue_id). None: nothing is paid on the site (UV, 11 Dec).
--   Pay on the site (pay_online): off for a new tournament until whoever runs it turns it on (UV).
--   Pay is offered once a player is on the list, interested, or confirmed and not paid (Q5); to an
--     interested player only while a place is free (Q18). The top-up is exactly what is missing, or
--     R5 when less on a live account (PayFast's minimum), at the venue's price, no discount (Q6).
--   private.tdc_pay_from_credits, the one payer: takes the fee from the player's credits (a ledger
--     row of its own, linked to the entry or the buy-in), marks it paid on the site, and confirms
--     the player where Paid also confirms and a place is free; else they stay Paid on Interested
--     (Q18). private.tdc_land_top_up calls it when a top-up for something lands; when the thing can
--     no longer be paid (withdrawn, paid meanwhile) the credits stay on the balance, and the top-up
--     says why.
--   Paid on the site is locked (UV, 11 Dec, Q4): whoever runs the tournament cannot untick it;
--     paid by hand is ticked and unticked as before, a plain mark (Q3). The refund is step 4.
--   An entry or buy-in that money on the site touched is kept: removing the entrant withdraws them,
--     a buy-in is not removed, the tournament is not deleted.
--
-- League fees are Stage 8; a team's or pair's entry is marked paid by hand until doubles (STATUS TP2).
-- No column names a player, so private.tdc_merge_players is untouched (the ledger moves already).

-- ─── The records ───

alter table public.tbl_competitions
	add column pay_online   boolean not null default false,
	add column pay_venue_id uuid references public.tbl_venues (id) on delete set null;

alter table public.tbl_credit_ledger
	add column entry_id  uuid references public.tbl_entries (id) on delete restrict,
	add column buy_in_id uuid references public.tbl_entry_buy_ins (id) on delete restrict,
	add column refund_of uuid references public.tbl_credit_ledger (id) on delete restrict;

alter table public.tbl_credit_ledger drop constraint tbl_credit_ledger_entry_type_check;
alter table public.tbl_credit_ledger add constraint tbl_credit_ledger_entry_type_check
	check (entry_type in ('adjustment', 'code', 'top_up', 'order', 'order_refund', 'entry', 'entry_refund', 'buy_in', 'buy_in_refund'));
alter table public.tbl_credit_ledger add constraint tbl_credit_ledger_entry_link
	check ((entry_type in ('entry', 'entry_refund')) = (entry_id is not null));
alter table public.tbl_credit_ledger add constraint tbl_credit_ledger_buy_in_link
	check ((entry_type in ('buy_in', 'buy_in_refund')) = (buy_in_id is not null));
alter table public.tbl_credit_ledger add constraint tbl_credit_ledger_refund_link
	check ((entry_type in ('entry_refund', 'buy_in_refund')) = (refund_of is not null));
alter table public.tbl_credit_ledger add constraint tbl_credit_ledger_entry_sign
	check ((entry_type not in ('entry', 'buy_in') or amount < 0) and (entry_type not in ('entry_refund', 'buy_in_refund') or amount > 0));
-- A payment is refunded once
create unique index tbl_credit_ledger_refund_once on public.tbl_credit_ledger (refund_of) where refund_of is not null;
create index tbl_credit_ledger_entry_idx on public.tbl_credit_ledger (entry_id) where entry_id is not null;
create index tbl_credit_ledger_buy_in_idx on public.tbl_credit_ledger (buy_in_id) where buy_in_id is not null;

-- Paid on the site: the ledger row that paid it (null: unpaid, or paid by hand)
alter table public.tbl_entries add column paid_ledger_id uuid references public.tbl_credit_ledger (id) on delete restrict;
alter table public.tbl_entries add constraint tbl_entries_site_paid check (paid_ledger_id is null or paid_at is not null);
alter table public.tbl_entry_buy_ins add column paid_ledger_id uuid references public.tbl_credit_ledger (id) on delete restrict;
alter table public.tbl_entry_buy_ins add constraint tbl_entry_buy_ins_site_paid check (paid_ledger_id is null or paid_at is not null);

-- What a top-up pays for, and what came of it once it landed
alter table public.tbl_credit_top_ups
	add column for_entry_id  uuid references public.tbl_entries (id) on delete restrict,
	add column for_buy_in_id uuid references public.tbl_entry_buy_ins (id) on delete restrict,
	add column for_result    text check (for_result in ('paid', 'kept')),
	add column for_words     text check (for_words is null or char_length(for_words) <= 400);
alter table public.tbl_credit_top_ups add constraint tbl_credit_top_ups_for_one
	check (num_nonnulls(for_entry_id, for_buy_in_id) <= 1);
alter table public.tbl_credit_top_ups add constraint tbl_credit_top_ups_for_online
	check (num_nonnulls(for_entry_id, for_buy_in_id) = 0 or payment_connection_id is not null);
alter table public.tbl_credit_top_ups add constraint tbl_credit_top_ups_for_result
	check (for_result is null or (status = 'paid' and num_nonnulls(for_entry_id, for_buy_in_id) = 1));
create index tbl_credit_top_ups_for_entry_idx on public.tbl_credit_top_ups (for_entry_id) where for_entry_id is not null;
create index tbl_credit_top_ups_for_buy_in_idx on public.tbl_credit_top_ups (for_buy_in_id) where for_buy_in_id is not null;

-- ─── Where a tournament is paid ───

-- The played-at venue when there is one; with several, the one chosen on it (still played at)
create function private.tdc_competition_pay_venue(p_competition_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce(
		(select c.pay_venue_id from public.tbl_competitions c
			join public.tbl_competition_venues cv on cv.competition_id = c.id and cv.venue_id = c.pay_venue_id
			where c.id = p_competition_id),
		(select min(cv.venue_id::text)::uuid from public.tbl_competition_venues cv
			where cv.competition_id = p_competition_id
			having count(*) = 1)
	);
$$;
revoke execute on function private.tdc_competition_pay_venue(uuid) from public, anon, authenticated;

-- ─── What is to be paid, and why not ───

-- One entry or buy-in as the payer and the page see it: whose, how much, where, and why it cannot be
-- paid (null: it can). The full place and Pay on the site being off are reported apart (full,
-- pay_online), as a top-up already landed still pays past both.
create function private.tdc_thing_to_pay(p_kind text, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_entry   public.tbl_entries%rowtype;
	v_buy_in  public.tbl_entry_buy_ins%rowtype;
	v_c       public.tbl_competitions%rowtype;
	v_solo    uuid;
	v_paid_at timestamptz;
	v_site    boolean;
	v_venue   public.tbl_venues%rowtype;
	v_count   integer;
	v_full    boolean := false;
	v_why     text;
begin
	if p_kind = 'entry' then
		select * into v_entry from public.tbl_entries where id = p_id;
		v_paid_at := v_entry.paid_at;
		v_site := v_entry.paid_ledger_id is not null;
	elsif p_kind = 'buy_in' then
		select * into v_buy_in from public.tbl_entry_buy_ins where id = p_id;
		select * into v_entry from public.tbl_entries where id = v_buy_in.entry_id;
		v_paid_at := v_buy_in.paid_at;
		v_site := v_buy_in.paid_ledger_id is not null;
	end if;
	if v_entry.id is null then
		return jsonb_build_object('why_not', 'TDC (Error): that is not something to pay.');
	end if;
	select * into v_c from public.tbl_competitions where id = v_entry.competition_id;
	select solo_player_id into v_solo from public.tbl_entities where id = v_entry.entity_id;
	select * into v_venue from public.tbl_venues where id = private.tdc_competition_pay_venue(v_c.id);

	if p_kind = 'entry' and v_entry.status = 'interested' and v_c.max_entries is not null then
		select count(*) into v_count from public.tbl_entries
		where competition_id = v_c.id and status = 'confirmed';
		v_full := v_count >= v_c.max_entries;
	end if;

	v_why := case
		when not private.tdc_is_tournament(v_c.id) then 'A league''s fees are paid to whoever runs it, for now.'
		when v_solo is null then 'A team''s entry is marked paid by whoever runs it, for now.'
		when v_c.status = 'cancelled' then 'This tournament was cancelled.'
		when v_c.status = 'complete' then 'This tournament has finished.'
		when v_paid_at is not null then 'Already paid.'
		when v_entry.status = 'withdrawn' then 'You withdrew, so there is nothing to pay.'
		when v_c.entry_fee_credits <= 0 then 'There is no entry fee.'
		when v_venue.id is null or not v_venue.active or not v_venue.sells_credits
			then 'This tournament isn''t paid on the site. Pay whoever runs it.'
	end;

	return jsonb_build_object(
		'kind',           p_kind,
		'id',             p_id,
		'entry_id',       v_entry.id,
		'competition_id', v_c.id,
		'name',           v_c.name,
		'player_id',      v_solo,
		'status',         v_entry.status,
		'fee',            v_c.entry_fee_credits,
		'venue_id',       v_venue.id,
		'paid',           v_paid_at is not null,
		'paid_at',        v_paid_at,
		'paid_on_site',   v_site,
		'paid_confirms',  v_c.paid_confirms,
		'pay_online',     v_c.pay_online,
		'full',           v_full,
		'full_words',     case when v_full then format('This tournament is full (%s of %s confirmed).', v_count, v_c.max_entries) end,
		'why_not',        v_why
	);
end;
$$;
revoke execute on function private.tdc_thing_to_pay(text, uuid) from public, anon, authenticated;

-- ─── The one payer ───

-- Takes the fee from the player's credits at the tournament's venue and marks the entry or buy-in
-- paid on the site. p_when_full: 'refuse' (the player pressed Pay: the button said Full), or 'stay'
-- (a top-up already landed: they are paid and stay on Interested, Q18). Raises in words when it
-- cannot pay; answers what it did, in words.
create function private.tdc_pay_from_credits(p_kind text, p_id uuid, p_player_id uuid, p_when_full text, p_by uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_t        jsonb;
	v_entry    public.tbl_entries%rowtype;
	v_venue    uuid;
	v_fee      integer;
	v_balance  integer;
	v_ledger   uuid;
	v_confirm  boolean := false;
begin
	-- The entry locked first, so two payments for it are decided one after the other
	if p_kind = 'entry' then
		select * into v_entry from public.tbl_entries where id = p_id for update;
	elsif p_kind = 'buy_in' then
		perform 1 from public.tbl_entry_buy_ins where id = p_id for update;
	else
		raise exception 'TDC (Error): % is not something paid for from credits.', coalesce(p_kind, 'nothing');
	end if;

	v_t := private.tdc_thing_to_pay(p_kind, p_id);
	if v_t->>'why_not' is not null then
		raise exception '%', v_t->>'why_not';
	end if;
	if (v_t->>'player_id')::uuid is distinct from p_player_id then
		raise exception 'TDC (Error): that entry isn''t yours to pay.';
	end if;
	if (v_t->>'full')::boolean and p_when_full = 'refuse' then
		raise exception '%', v_t->>'full_words';
	end if;

	v_venue := (v_t->>'venue_id')::uuid;
	v_fee := (v_t->>'fee')::integer;

	-- One change to this player's balance at this venue at a time (the same lock as an order and an adjustment)
	perform pg_advisory_xact_lock(hashtextextended(v_venue::text || ':' || p_player_id::text, 0));
	v_balance := private.tdc_credit_balance(v_venue, p_player_id);
	if v_balance < v_fee then
		raise exception 'You have % credits; this needs %.', v_balance, v_fee;
	end if;

	v_ledger := gen_random_uuid();
	insert into public.tbl_credit_ledger (id, venue_id, player_id, amount, entry_type, created_by, idempotency_key, entry_id, buy_in_id)
	values (v_ledger, v_venue, p_player_id, -v_fee, p_kind, p_by, p_kind || ':' || v_ledger,
		case when p_kind = 'entry' then p_id end, case when p_kind = 'buy_in' then p_id end);

	if p_kind = 'buy_in' then
		update public.tbl_entry_buy_ins set paid_at = now(), paid_ledger_id = v_ledger where id = p_id;
		return format('2nd buy-in for %s paid: %s credits.', v_t->>'name', v_fee);
	end if;

	-- Paid also confirms, where a place is free (Q18: else Paid on Interested)
	v_confirm := v_entry.status = 'interested' and (v_t->>'paid_confirms')::boolean and not (v_t->>'full')::boolean;
	update public.tbl_entries
	set paid_at = now(), paid_ledger_id = v_ledger,
		status = case when v_confirm then 'confirmed' else status end,
		confirmed_at = case when v_confirm then coalesce(confirmed_at, now()) else confirmed_at end
	where id = p_id;

	-- As tdc_set_entrant: confirming is announced
	if v_confirm then
		perform private.tdc_notify(
			p_player_id, 'tournament', 'confirmed',
			'You are confirmed for ' || (v_t->>'name'),
			'Your place is confirmed.',
			'/tournaments/bracket/?t=' || (v_t->>'competition_id'),
			null, (v_t->>'competition_id')::uuid, private.tdc_me());
	end if;

	return format('Entry to %s paid: %s credits.%s', v_t->>'name', v_fee,
		case when v_confirm then ' You are in.'
			when v_entry.status = 'interested' and (v_t->>'full')::boolean then ' It filled up meanwhile, so you are paid on Interested: whoever runs it can confirm you.'
			else '' end);
end;
$$;
revoke execute on function private.tdc_pay_from_credits(text, uuid, uuid, text, uuid) from public, anon, authenticated;

-- ─── What the player's page reads ───

-- One entry or buy-in for the page: may it be paid, and what topping up the rest costs
create function private.tdc_pay_quote(p_t jsonb, p_balance integer, p_cents integer, p_online boolean, p_live boolean)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
	v_fee   integer := (p_t->>'fee')::integer;
	v_short integer := greatest(0, (p_t->>'fee')::integer - p_balance);
	v_top   integer;
	v_why   text := coalesce(p_t->>'why_not',
		case when (p_t->>'full')::boolean then p_t->>'full_words' end,
		case when not (p_t->>'pay_online')::boolean then 'Paying on the site is off for this tournament. Pay whoever runs it.' end);
begin
	if v_short > 0 and p_cents is not null then
		-- Exactly what is missing; on a live account at least PayFast's R5 (Q6)
		v_top := case when p_live and v_short * p_cents < 500 then ceil(500.0 / p_cents)::integer else v_short end;
	end if;
	return jsonb_build_object(
		'id',             p_t->'id',
		'status',         p_t->'status',
		'fee',            v_fee,
		'paid',           p_t->'paid',
		'paid_at',        p_t->'paid_at',
		'paid_on_site',   p_t->'paid_on_site',
		'may_pay',        v_why is null and (v_short = 0 or p_online),
		'why_not',        coalesce(v_why, case when v_short > 0 and not p_online
			then format('You have %s credits; this needs %s. Add credits at the club, or pay whoever runs it.', p_balance, v_fee) end),
		'short',          v_short,
		'top_up_credits', case when p_online then v_top end,
		'top_up_cents',   case when p_online then v_top * p_cents end
	);
end;
$$;
revoke execute on function private.tdc_pay_quote(jsonb, integer, integer, boolean, boolean) from public, anon, authenticated;

-- The signed-in player's entry and buy-ins in a tournament, for Pay R… on its page. Null when
-- they have no entry (Pay is offered once a player is on the list, Q5).
create function public.tdc_my_entry_payment(p_competition_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_me      uuid := private.tdc_my_player_id();
	v_entry   public.tbl_entries%rowtype;
	v_c       public.tbl_competitions%rowtype;
	v_venue   public.tbl_venues%rowtype;
	v_account public.tbl_payment_connections%rowtype;
	v_cents   integer;
	v_balance integer := 0;
	v_online  boolean;
	v_live    boolean;
	v_buy_ins jsonb;
begin
	if v_me is null then
		return null;
	end if;
	select e.* into v_entry from public.tbl_entries e
	join public.tbl_entities so on so.id = e.entity_id
	where e.competition_id = p_competition_id and so.solo_player_id = v_me;
	if v_entry.id is null then
		return null;
	end if;
	select * into v_c from public.tbl_competitions where id = p_competition_id;
	select * into v_venue from public.tbl_venues where id = private.tdc_competition_pay_venue(p_competition_id) and active and sells_credits;
	if v_venue.id is not null then
		select cents_per_credit into v_cents from public.tbl_credit_prices where venue_id = v_venue.id;
		select * into v_account from public.tbl_payment_connections where venue_id = v_venue.id and is_default;
		v_balance := private.tdc_credit_balance(v_venue.id, v_me);
	end if;
	v_online := v_cents is not null and private.tdc_account_takes_payments(v_account);
	v_live := v_online and v_account.mode = 'live';

	select coalesce(jsonb_agg(private.tdc_pay_quote(private.tdc_thing_to_pay('buy_in', b.id), v_balance, v_cents, v_online, v_live)
		|| jsonb_build_object('number', b.number) order by b.number), '[]'::jsonb) into v_buy_ins
	from (
		select bi.id, (1 + row_number() over (order by bi.created_at, bi.id))::integer as number
		from public.tbl_entry_buy_ins bi where bi.entry_id = v_entry.id
	) b;

	return jsonb_build_object(
		'fee',            v_c.entry_fee_credits,
		'pay_online',     v_c.pay_online,
		'venue_id',       v_venue.id,
		'venue_name',     v_venue.name,
		'cents_per_credit', v_cents,
		'balance',        v_balance,
		'online',         v_online,
		'testing',        v_online and v_account.state = 'testing',
		'entry',          private.tdc_pay_quote(private.tdc_thing_to_pay('entry', v_entry.id), v_balance, v_cents, v_online, v_live),
		'buy_ins',        v_buy_ins
	);
end;
$$;
revoke execute on function public.tdc_my_entry_payment(uuid) from public, anon;
grant execute on function public.tdc_my_entry_payment(uuid) to authenticated;

-- ─── Paying ───

-- Pay N credits: the balance covers it (asked first on the page)
create function public.tdc_pay_with_credits(p_kind text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_me    uuid := private.tdc_my_player_id();
	v_t     jsonb;
	v_words text;
begin
	if v_me is null then
		raise exception 'TDC (Error): not signed in.';
	end if;
	v_t := private.tdc_thing_to_pay(p_kind, p_id);
	if v_t->>'why_not' is null and not (v_t->>'pay_online')::boolean then
		raise exception 'Paying on the site is off for this tournament. Pay whoever runs it.';
	end if;
	v_words := private.tdc_pay_from_credits(p_kind, p_id, v_me, 'refuse', auth.uid());
	return jsonb_build_object('words', v_words, 'payment', public.tdc_my_entry_payment((v_t->>'competition_id')::uuid));
end;
$$;
revoke execute on function public.tdc_pay_with_credits(text, uuid) from public, anon;
grant execute on function public.tdc_pay_with_credits(text, uuid) to authenticated;

-- Pay R…: a top-up of exactly what is missing (or R5), paid online into the venue's default account
-- (one credit balance per club, Q15), which pays the entry or buy-in when it lands. A waiting
-- request for the same thing and amount is given back, so a second tap never makes two. Called by
-- the payments edge function as the player, as tdc_start_online_top_up is; answers the same.
create function public.tdc_start_online_payment(p_kind text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_player_id uuid := private.tdc_my_player_id();
	v_alphabet  text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
	v_t         jsonb;
	v_q         jsonb;
	v_venue     uuid;
	v_account   public.tbl_payment_connections%rowtype;
	v_cents     integer;
	v_credits   integer;
	v_code      text;
	v_row       public.tbl_credit_top_ups%rowtype;
	v_attempt   integer := 0;
begin
	if v_player_id is null then
		raise exception 'TDC (Error): not signed in.';
	end if;
	if p_kind not in ('entry', 'buy_in') then
		raise exception 'TDC (Error): % is not something paid for online.', coalesce(p_kind, 'nothing');
	end if;
	v_t := private.tdc_thing_to_pay(p_kind, p_id);
	if (v_t->>'player_id')::uuid is distinct from v_player_id and v_t->>'why_not' is null then
		raise exception 'TDC (Error): that entry isn''t yours to pay.';
	end if;
	v_venue := (v_t->>'venue_id')::uuid;
	select * into v_account from public.tbl_payment_connections where venue_id = v_venue and is_default;
	select cents_per_credit into v_cents from public.tbl_credit_prices where venue_id = v_venue;

	-- Why not, the thing's own reasons first
	if v_t->>'why_not' is not null then
		raise exception '%', v_t->>'why_not';
	end if;
	if (v_t->>'full')::boolean then
		raise exception '%', v_t->>'full_words';
	end if;
	if not (v_t->>'pay_online')::boolean then
		raise exception 'Paying on the site is off for this tournament. Pay whoever runs it.';
	end if;
	if v_cents is null or not private.tdc_account_takes_payments(v_account) then
		raise exception 'Paying online isn''t open at this venue yet. Pay whoever runs it.';
	end if;
	v_q := private.tdc_pay_quote(v_t, private.tdc_credit_balance(v_venue, v_player_id), v_cents, true, v_account.mode = 'live');
	if (v_q->>'short')::integer = 0 then
		raise exception 'Your credits cover it. Pay with your credits.';
	end if;
	v_credits := (v_q->>'top_up_credits')::integer;

	-- The same lock as tdc_start_online_top_up, so two requests at once are made one at a time
	perform pg_advisory_xact_lock(hashtextextended('top_up:' || v_venue::text || ':' || v_player_id::text, 0));

	select * into v_row from public.tbl_credit_top_ups t
	where t.player_id = v_player_id and t.venue_id = v_venue and t.status = 'waiting' and t.expires_at > now()
		and t.credits = v_credits and t.payment_connection_id = v_account.id
		and (case when p_kind = 'entry' then t.for_entry_id else t.for_buy_in_id end) = p_id
	order by t.created_at desc limit 1;
	if v_row.id is not null then
		return private.tdc_online_top_up_json(v_row);
	end if;

	loop
		v_attempt := v_attempt + 1;
		if v_attempt > 20 then
			raise exception 'TDC (Error): could not make a unique code, please try again.';
		end if;
		select string_agg(substr(v_alphabet, 1 + (get_byte(extensions.gen_random_bytes(4), n) % 32), 1), '')
		into v_code
		from generate_series(0, 3) as n;
		begin
			insert into public.tbl_credit_top_ups
				(created_at, venue_id, player_id, credits, cents_per_credit, gross_cents, discount_pct, pay_cents, code, expires_at,
				 created_by, payment_connection_id, for_entry_id, for_buy_in_id)
			values
				(clock_timestamp(), v_venue, v_player_id, v_credits, v_cents, v_credits * v_cents, 0, v_credits * v_cents, v_code,
				 clock_timestamp() + interval '24 hours', auth.uid(), v_account.id,
				 case when p_kind = 'entry' then p_id end, case when p_kind = 'buy_in' then p_id end)
			returning * into v_row;
			exit;
		exception
			when unique_violation then
				continue;
		end;
	end loop;

	return private.tdc_online_top_up_json(v_row);
end;
$$;
revoke execute on function public.tdc_start_online_payment(text, uuid) from public, anon;
grant execute on function public.tdc_start_online_payment(text, uuid) to authenticated;

-- ─── Whoever runs it: the tournament's payment settings ───

-- Pay on the site, the venue it is paid at (with several played-at venues), and which entries and
-- buy-ins were paid on the site (their Paid is locked)
create function public.tdc_competition_payments(p_competition_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_c public.tbl_competitions%rowtype;
begin
	if not private.tdc_is_tournament(p_competition_id) or not private.tdc_can_run_tournament(p_competition_id) then
		return null;
	end if;
	select * into v_c from public.tbl_competitions where id = p_competition_id;
	return jsonb_build_object(
		'pay_online',   v_c.pay_online,
		'pay_venue_id', private.tdc_competition_pay_venue(p_competition_id),
		'chosen_venue_id', v_c.pay_venue_id,
		'venues', coalesce((
			select jsonb_agg(jsonb_build_object(
				'id', v.id, 'name', v.name,
				'sells_credits', v.active and v.sells_credits,
				'cents_per_credit', pr.cents_per_credit,
				'online', private.tdc_account_takes_payments(a)
			) order by cv.position)
			from public.tbl_competition_venues cv
			join public.tbl_venues v on v.id = cv.venue_id
			left join public.tbl_credit_prices pr on pr.venue_id = v.id
			left join public.tbl_payment_connections a on a.venue_id = v.id and a.is_default
			where cv.competition_id = p_competition_id), '[]'::jsonb),
		'paid_on_site', coalesce((
			select jsonb_agg(e.id) from public.tbl_entries e
			where e.competition_id = p_competition_id and e.paid_ledger_id is not null), '[]'::jsonb),
		'buy_ins_paid_on_site', coalesce((
			select jsonb_agg(b.id) from public.tbl_entry_buy_ins b
			join public.tbl_entries e on e.id = b.entry_id
			where e.competition_id = p_competition_id and b.paid_ledger_id is not null), '[]'::jsonb)
	);
end;
$$;
revoke execute on function public.tdc_competition_payments(uuid) from public, anon;
grant execute on function public.tdc_competition_payments(uuid) to authenticated;

-- p_pay_venue_id: the venue among those it is played at (only asked with several); p_clear_venue
-- forgets the choice
create function public.tdc_set_competition_payments(p_competition_id uuid, p_pay_online boolean default null,
	p_pay_venue_id uuid default null, p_clear_venue boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_venue uuid;
begin
	if not private.tdc_is_tournament(p_competition_id) then
		raise exception 'A league''s fees are paid to whoever runs it, for now.';
	end if;
	if not private.tdc_can_run_tournament(p_competition_id) then
		raise exception 'Only the people running this tournament can change how it is paid.';
	end if;
	if p_pay_venue_id is not null and not exists (
		select 1 from public.tbl_competition_venues where competition_id = p_competition_id and venue_id = p_pay_venue_id) then
		raise exception 'Choose one of the venues this tournament is played at.';
	end if;

	update public.tbl_competitions
	set pay_venue_id = case when p_clear_venue then null else coalesce(p_pay_venue_id, pay_venue_id) end
	where id = p_competition_id;

	if p_pay_online then
		v_venue := private.tdc_competition_pay_venue(p_competition_id);
		if v_venue is null then
			raise exception 'Choose the venue it is paid at first: it is played at %.',
				case when exists (select 1 from public.tbl_competition_venues where competition_id = p_competition_id)
					then 'more than one' else 'no venue yet' end;
		end if;
		if not exists (select 1 from public.tbl_venues where id = v_venue and active and sells_credits) then
			raise exception '% doesn''t sell credits on the site, so its players pay whoever runs it.',
				(select name from public.tbl_venues where id = v_venue);
		end if;
	end if;
	if p_pay_online is not null then
		update public.tbl_competitions set pay_online = p_pay_online where id = p_competition_id;
	end if;

	return public.tdc_competition_payments(p_competition_id);
end;
$$;
revoke execute on function public.tdc_set_competition_payments(uuid, boolean, uuid, boolean) from public, anon;
grant execute on function public.tdc_set_competition_payments(uuid, boolean, uuid, boolean) to authenticated;

-- ─── Patched (each from its latest definition, extracted from a freshly reset database) ───

-- private.tdc_land_top_up (20261210131153): a top-up for something pays it once its credits land
create or replace function private.tdc_land_top_up(p_top_up_id uuid, p_method text, p_by uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_row public.tbl_credit_top_ups%rowtype;
	-- Pay in one step (20261211115734)
	v_result text;
	v_words  text;
begin
	select * into v_row from public.tbl_credit_top_ups where id = p_top_up_id for update;
	if v_row.id is null then
		raise exception 'TDC (Error): that top-up isn''t recognised.';
	end if;
	if v_row.status = 'paid' then
		raise exception 'That top-up is already paid.';
	end if;
	if v_row.status <> 'waiting' then
		raise exception 'That top-up was cancelled. Ask them to start a new one.';
	end if;
	if p_method is null or p_method not in ('cash', 'card', 'payfast')
	   or (p_method = 'payfast') <> (v_row.payment_connection_id is not null) then
		raise exception 'TDC (Error): a top-up paid % can''t be landed as %.',
			case when v_row.payment_connection_id is null then 'at the club' else 'online' end, coalesce(p_method, 'nothing');
	end if;

	perform set_config('tdc.top_up_write', 'on', true);
	update public.tbl_credit_top_ups
	set status = 'paid', paid_at = now(), paid_by = p_by, paid_method = p_method
	where id = v_row.id;
	perform set_config('tdc.top_up_write', 'off', true);

	insert into public.tbl_credit_ledger (venue_id, player_id, amount, entry_type, created_by, idempotency_key, top_up_id)
	values (v_row.venue_id, v_row.player_id, v_row.credits, 'top_up', p_by, 'top_up:' || v_row.id, v_row.id);

	-- Pay in one step (20261211115734): what it was for is paid from the credits just landed. When
	-- it can no longer be (withdrawn, paid meanwhile), the credits stay, and the top-up says why.
	if v_row.for_entry_id is not null or v_row.for_buy_in_id is not null then
		begin
			v_words := private.tdc_pay_from_credits(
				case when v_row.for_buy_in_id is not null then 'buy_in' else 'entry' end,
				coalesce(v_row.for_buy_in_id, v_row.for_entry_id), v_row.player_id, 'stay', p_by);
			v_result := 'paid';
		exception when others then
			v_result := 'kept';
			v_words := format('Your %s credits are on your balance: %s', v_row.credits, sqlerrm);
		end;
		perform set_config('tdc.top_up_write', 'on', true);
		update public.tbl_credit_top_ups set for_result = v_result, for_words = left(v_words, 400) where id = v_row.id;
		perform set_config('tdc.top_up_write', 'off', true);
	end if;

	return private.tdc_credit_balance(v_row.venue_id, v_row.player_id);
end;
$$;

-- private.tdc_top_up_json (20261210131153): what a top-up pays for, and what came of it
create or replace function private.tdc_top_up_json(p_row public.tbl_credit_top_ups)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
	select jsonb_build_object(
		'id',               p_row.id,
		'venue_id',         p_row.venue_id,
		'created_at',       p_row.created_at,
		'credits',          p_row.credits,
		'cents_per_credit', p_row.cents_per_credit,
		'gross_cents',      p_row.gross_cents,
		'discount_pct',     p_row.discount_pct,
		'pay_cents',        p_row.pay_cents,
		'code',             p_row.code,
		'state',            case when p_row.status = 'waiting' and p_row.expires_at <= now() then 'expired' else p_row.status end,
		'expires_at',       p_row.expires_at,
		'paid_at',          p_row.paid_at,
		'paid_method',      p_row.paid_method,
		-- Online top-ups (20261210131153): paid through a payment account, not at the club
		'online',           p_row.payment_connection_id is not null,
		-- Pay in one step (20261211115734): the entry or buy-in it pays for; result once landed
		'for',              (select jsonb_build_object(
				'kind',           case when p_row.for_buy_in_id is not null then 'buy_in' else 'entry' end,
				'competition_id', c.id,
				'name',           c.name,
				'fee',            c.entry_fee_credits,
				'result',         p_row.for_result,
				'words',          p_row.for_words)
			from public.tbl_entries e
			join public.tbl_competitions c on c.id = e.competition_id
			where e.id = coalesce(p_row.for_entry_id, (select b.entry_id from public.tbl_entry_buy_ins b where b.id = p_row.for_buy_in_id)))
	);
$$;

-- public.tdc_online_top_up_again (20261210131153): a top-up for something already paid is not tried again
create or replace function public.tdc_online_top_up_again(p_top_up_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_player_id uuid := private.tdc_my_player_id();
	v_row       public.tbl_credit_top_ups%rowtype;
	v_account   public.tbl_payment_connections%rowtype;
begin
	select * into v_row from public.tbl_credit_top_ups where id = p_top_up_id and player_id = v_player_id;
	if v_row.id is null then
		raise exception 'TDC (Error): that top-up isn''t one of yours.';
	end if;
	if v_row.payment_connection_id is null then
		raise exception 'That top-up is paid at the club. Show its code at the bar.';
	end if;
	if v_row.status = 'paid' then
		raise exception 'That top-up is already paid.';
	end if;
	if v_row.expires_at <= now() then
		raise exception 'That top-up has expired. Please start a new one.';
	end if;
	-- Pay in one step (20261211115734)
	if v_row.for_entry_id is not null and exists (select 1 from public.tbl_entries where id = v_row.for_entry_id and paid_at is not null)
	   or v_row.for_buy_in_id is not null and exists (select 1 from public.tbl_entry_buy_ins where id = v_row.for_buy_in_id and paid_at is not null) then
		raise exception 'That is already paid. Nothing was taken.';
	end if;
	select * into v_account from public.tbl_payment_connections where id = v_row.payment_connection_id;
	if not private.tdc_account_takes_payments(v_account) then
		raise exception 'Paying online is paused at this venue. Nothing was taken; you can pay at the club.';
	end if;
	return private.tdc_online_top_up_json(v_row);
end;
$$;

-- public.tdc_set_entrant (20261210141347): Paid on the site is not unticked here (refund to credits, step 4)
create or replace function public.tdc_set_entrant(p_entrant_id uuid, p_status text default null::text, p_paid boolean default null::boolean,
	p_seed integer default null::integer, p_clear_seed boolean default false, p_notes text default null::text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_tournament uuid;
	v_confirms   boolean;
	v_was        text;
	v_who        uuid;
	v_now        text;
	v_name       text;
	v_max        integer;
	v_count      integer;
begin
	select tournament_id into v_tournament
	from private.v_tournament_entrants where id = p_entrant_id;

	if v_tournament is null then
		raise exception 'TDC (Error): entrant % not found.', p_entrant_id;
	end if;

	if not private.tdc_can_run_tournament(v_tournament) then
		raise exception 'Only the people running this tournament can change entrants.';
	end if;

	-- Pay in one step (20261211115734): paid on the site is locked (UV, 11 Dec)
	if p_paid is false and exists (select 1 from public.tbl_entries where id = p_entrant_id and paid_ledger_id is not null) then
		raise exception 'This entry was paid on the site, so it stays paid. The venue''s owner or admin can refund it to credits.';
	end if;

	select paid_confirms, max_entrants into v_confirms, v_max from public.tbl_tournaments where id = v_tournament;

	-- What it was, so that confirming is only announced when it changes.
	-- Without this, a TD ticking "paid" twice would send two messages.
	select status, player_id into v_was, v_who
	from private.v_tournament_entrants where id = p_entrant_id;

	-- Notes are not carried (A29): nothing shows them, and no page sends any.
	if nullif(trim(p_notes), '') is not null then
		raise exception 'TDC (Error): an entrant''s notes are no longer kept.';
	end if;

	-- Only the confirmed take a place (UV, 8 Dec): a move onto Confirmed,
	-- or Paid confirming them, is refused once every place is confirmed, as
	-- adding to Confirmed is (tdc_add_entrant). Anybody may be on Interested.
	if v_was is distinct from 'confirmed' and v_max is not null
		and coalesce(p_status, case when v_confirms and p_paid then 'confirmed' end) = 'confirmed' then
		select count(*) into v_count
		from private.v_tournament_entrants
		where tournament_id = v_tournament and status = 'confirmed';

		if v_count >= v_max then
			raise exception 'This tournament is full (% of % confirmed). Raise the maximum, or move somebody off Confirmed first.', v_count, v_max;
		end if;
	end if;

	update public.tbl_entries
	set status  = case
			-- Marking somebody paid confirms them, where the TD has said that
			-- is their criterion. An explicit status still wins: a TD saying
			-- "paid, but withdrawn" means it.
			when p_status is not null then p_status
			when v_confirms and p_paid then 'confirmed'
			else status
		end,
		paid_at = case
			when p_paid is null then paid_at
			when p_paid then coalesce(paid_at, now())
			else null
		end,
		seed    = case when p_clear_seed then null else coalesce(p_seed, seed) end
	where id = p_entrant_id;

	-- Confirmed, and was not before. Added 20261022100000. Only this
	-- transition is worth a message: being moved back to interested, or
	-- having a seed changed, is the TD's housekeeping.
	select status into v_now from private.v_tournament_entrants where id = p_entrant_id;

	if v_now = 'confirmed' and v_was is distinct from 'confirmed' then
		select name into v_name from public.tbl_tournaments where id = v_tournament;
		perform private.tdc_notify(
			v_who, 'tournament', 'confirmed',
			'You are confirmed for ' || v_name,
			'Your place is confirmed.',
			'/tournaments/bracket/?t=' || v_tournament,
			null, v_tournament, private.tdc_me());
	end if;
end;
$$;

-- public.tdc_set_buy_in_paid (20261203145540): paid on the site is locked
create or replace function public.tdc_set_buy_in_paid(p_buy_in_id uuid, p_paid boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_tournament uuid;
begin
	select e.tournament_id into v_tournament
	from public.tbl_entry_buy_ins b
	join public.tbl_tournament_entrants e on e.id = b.entry_id
	where b.id = p_buy_in_id;

	if v_tournament is null then
		raise exception 'TDC (Error): buy-in % not found.', p_buy_in_id;
	end if;

	if not private.tdc_can_run_tournament(v_tournament) then
		raise exception 'Only the people running this tournament can mark a buy-in paid.';
	end if;

	-- Pay in one step (20261211115734): paid on the site is locked (UV, 11 Dec)
	if not p_paid and exists (select 1 from public.tbl_entry_buy_ins where id = p_buy_in_id and paid_ledger_id is not null) then
		raise exception 'This buy-in was paid on the site, so it stays paid. The venue''s owner or admin can refund it to credits.';
	end if;

	-- As tdc_set_entrant's paid_at: ticking again keeps the first time.
	update public.tbl_entry_buy_ins
	set paid_at = case when p_paid then coalesce(paid_at, now()) end
	where id = p_buy_in_id;
end;
$$;

-- public.tdc_remove_buy_in (20261203145540): one money on the site touched stays on the record
create or replace function public.tdc_remove_buy_in(p_buy_in_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_tournament uuid;
begin
	select e.tournament_id into v_tournament
	from public.tbl_entry_buy_ins b
	join public.tbl_tournament_entrants e on e.id = b.entry_id
	where b.id = p_buy_in_id;

	if v_tournament is null then
		raise exception 'TDC (Error): buy-in % not found.', p_buy_in_id;
	end if;

	if not private.tdc_can_run_tournament(v_tournament) then
		raise exception 'Only the people running this tournament can remove a buy-in.';
	end if;

	-- Pay in one step (20261211115734)
	if exists (select 1 from public.tbl_credit_ledger where buy_in_id = p_buy_in_id)
	   or exists (select 1 from public.tbl_credit_top_ups where for_buy_in_id = p_buy_in_id) then
		raise exception 'This buy-in was paid, or is being paid, on the site, so it stays on the record.';
	end if;

	delete from public.tbl_entry_buy_ins where id = p_buy_in_id;
end;
$$;

-- public.tdc_remove_entrant (20261203162811): one money on the site touched is withdrawn and kept
create or replace function public.tdc_remove_entrant(p_entrant_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_tournament uuid;
begin
	select tournament_id into v_tournament
	from private.v_tournament_entrants where id = p_entrant_id;

	if v_tournament is null then
		raise exception 'TDC (Error): entrant % not found.', p_entrant_id;
	end if;

	if not private.tdc_can_run_tournament(v_tournament) then
		raise exception 'Only the people running this tournament can remove entrants.';
	end if;

	-- Played, or awarded a fixture: deleting would blank the bracket's
	-- history, so they are withdrawn and kept (B6, 27 Nov). Paid, or being
	-- paid, on the site the same: the credits' record names the entry
	-- (pay in one step, 20261211115734).
	if exists (
		select 1 from private.v_tournament_fixtures f
		where f.tournament_id = v_tournament
			and (
				(f.match_id is not null and p_entrant_id in (f.home_entrant_id, f.away_entrant_id))
				or f.advanced_entrant_id = p_entrant_id
			)
	) or exists (
		select 1 from public.tbl_credit_ledger l
		where l.entry_id = p_entrant_id
			or l.buy_in_id in (select b.id from public.tbl_entry_buy_ins b where b.entry_id = p_entrant_id)
	) or exists (
		select 1 from public.tbl_credit_top_ups t
		where t.for_entry_id = p_entrant_id
			or t.for_buy_in_id in (select b.id from public.tbl_entry_buy_ins b where b.entry_id = p_entrant_id)
	) then
		update public.tbl_entries set status = 'withdrawn' where id = p_entrant_id;
		return 'withdrawn';
	end if;

	delete from public.tbl_entries where id = p_entrant_id;
	return 'removed';
end;
$$;

-- public.tdc_delete_tournament (20261203170321): not once players paid on the site for it
create or replace function public.tdc_delete_tournament(p_tournament_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_t public.tbl_tournaments%rowtype;
	v_m uuid;
begin
	if not private.tdc_is_site_owner() then
		raise exception 'Only the site owner can delete a tournament.';
	end if;

	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if exists (
		select 1 from public.tbl_tournament_fixtures f
		join public.tbl_matches m on m.id = f.match_id
		where f.tournament_id = p_tournament_id and coalesce(m.sanctioned, false)
	) or exists (
		select 1 from public.tbl_matches m
		where m.tournament_id = p_tournament_id and coalesce(m.sanctioned, false)
	) then
		raise exception 'This tournament has matches that count towards rankings, so it cannot be deleted.';
	end if;

	-- Pay in one step (20261211115734): the credits' record names its entries
	if exists (
		select 1 from public.tbl_entries e
		where e.competition_id = p_tournament_id and (
			exists (select 1 from public.tbl_credit_ledger l where l.entry_id = e.id
				or l.buy_in_id in (select b.id from public.tbl_entry_buy_ins b where b.entry_id = e.id))
			or exists (select 1 from public.tbl_credit_top_ups t where t.for_entry_id = e.id
				or t.for_buy_in_id in (select b.id from public.tbl_entry_buy_ins b where b.entry_id = e.id)))
	) then
		raise exception 'Players paid on the site for this tournament, so it cannot be deleted. Cancel it instead.';
	end if;

	for v_m in
		select f.match_id from public.tbl_tournament_fixtures f
		where f.tournament_id = p_tournament_id and f.match_id is not null
		union
		select m.id from public.tbl_matches m
		where m.tournament_id = p_tournament_id
	loop
		perform public.tdc_delete_match(v_m);
	end loop;

	delete from public.tbl_competitions where id = p_tournament_id;
	-- A one-off's series goes with it; a recurring one's stays while it has any.
	delete from public.tbl_series s
	where s.id = coalesce(v_t.series_id, v_t.id) and s.called = 'tournament'
		and not exists (select 1 from public.tbl_competitions c where c.series_id = s.id);
	return v_t.picture_path;
end;
$$;

-- public.tdc_my_credit_history (20261211092951): an entry's or buy-in's row names its tournament
create or replace function public.tdc_my_credit_history(p_venue_id uuid, p_before uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_player_id uuid := private.tdc_my_player_id();
	v_at        timestamptz;
	v_rows      jsonb;
begin
	if v_player_id is null then
		return jsonb_build_object('rows', '[]'::jsonb, 'more', false);
	end if;

	if p_before is not null then
		select l.created_at into v_at
		from public.tbl_credit_ledger l
		where l.id = p_before and l.player_id = v_player_id and l.venue_id = p_venue_id;
		if v_at is null then
			raise exception 'TDC (Error): that history row isn''t one of yours.';
		end if;
	end if;

	select coalesce(jsonb_agg(r.row order by r.created_at desc, r.id desc), '[]'::jsonb) into v_rows
	from (
		select l.created_at, l.id, jsonb_build_object(
			'id',     l.id,
			'at',     l.created_at,
			'amount', l.amount,
			'kind',   l.entry_type,
			'reason', l.reason,
			'top_up', case when t.id is null then null else jsonb_build_object('code', t.code, 'method', t.paid_method) end,
			'order',  case when o.id is null then null else jsonb_build_object(
				'id', o.id, 'label', chr(64 + extract(isodow from o.order_day)::integer) || o.order_number) end,
			-- Pay in one step (20261211115734): an entry, a buy-in or its refund names its tournament
			'competition', case when c.id is null then null else jsonb_build_object('id', c.id, 'name', c.name) end
		) as row
		from public.tbl_credit_ledger l
		left join public.tbl_credit_top_ups t on t.id = l.top_up_id
		left join public.tbl_shop_orders o on o.id = l.order_id
		left join public.tbl_entry_buy_ins bi on bi.id = l.buy_in_id
		left join public.tbl_entries en on en.id = coalesce(l.entry_id, bi.entry_id)
		left join public.tbl_competitions c on c.id = en.competition_id
		where l.venue_id = p_venue_id and l.player_id = v_player_id
			and (v_at is null or (l.created_at, l.id) < (v_at, p_before))
		order by l.created_at desc, l.id desc
		limit 21
	) r;

	-- 21 read: a 21st means there is more
	return jsonb_build_object(
		'rows', case when jsonb_array_length(v_rows) > 20 then v_rows - 20 else v_rows end,
		'more', jsonb_array_length(v_rows) > 20
	);
end;
$$;
