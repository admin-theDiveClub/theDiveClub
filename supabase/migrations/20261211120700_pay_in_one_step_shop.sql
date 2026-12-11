-- Payments Stage 2, step 2: the shop's Pay R… (docs/design/payments.md §8; DECISIONS 11 Dec,
-- "Payments Stage 2: pay in one step"; docs/systems/payments.md, "Paying for an order").
--
-- Short of credits at checkout, Pay R… tops up exactly what is missing (or R5) and places the order
-- paid in one step. The order is placed at once as **waiting for payment** (UV, 11 Dec): staff never
-- see it, and it waits 24 hours, with Try again on the order card, then counts as cancelled. When
-- the top-up lands, the one payer takes the order's credits and it is placed, as an order paid with
-- credits is; a payment landing after the 24 hours leaves its credits on the balance.
--
--   tdc_place_order(venue, 'online', total, key): the cart as a waiting order, and a top-up for it,
--     both answered (the order's top_up). The page then opens the payment card on that top-up,
--     which the payments function starts as any online top-up (tdc_online_top_up_again), so the
--     edge function is unchanged.
--   A waiting order: status 'waiting', paid with credits once paid (pay_with 'credits'), no ledger
--     row until then; the player may cancel it; 24 hours after it was placed it shows as expired and
--     is cancelled the next time they place an order. Its Order placed email goes once it is paid.

-- ─── The records ───

alter table public.tbl_shop_orders drop constraint tbl_shop_orders_status_check;
alter table public.tbl_shop_orders add constraint tbl_shop_orders_status_check
	check (status in ('waiting', 'placed', 'preparing', 'ready', 'collected', 'cancelled'));
-- Paid with credits is paid, except while waiting for its payment (or cancelled before it came)
alter table public.tbl_shop_orders drop constraint tbl_shop_orders_credits_paid;
alter table public.tbl_shop_orders add constraint tbl_shop_orders_credits_paid
	check (pay_with <> 'credits' or paid_at is not null or status in ('waiting', 'cancelled'));
alter table public.tbl_shop_orders add constraint tbl_shop_orders_waiting_credits
	check (status <> 'waiting' or (pay_with = 'credits' and paid_at is null));

alter table public.tbl_credit_top_ups add column for_order_id uuid references public.tbl_shop_orders (id) on delete restrict;
create index tbl_credit_top_ups_for_order_idx on public.tbl_credit_top_ups (for_order_id) where for_order_id is not null;
alter table public.tbl_credit_top_ups drop constraint tbl_credit_top_ups_for_one;
alter table public.tbl_credit_top_ups add constraint tbl_credit_top_ups_for_one
	check (num_nonnulls(for_entry_id, for_buy_in_id, for_order_id) <= 1);
alter table public.tbl_credit_top_ups drop constraint tbl_credit_top_ups_for_online;
alter table public.tbl_credit_top_ups add constraint tbl_credit_top_ups_for_online
	check (num_nonnulls(for_entry_id, for_buy_in_id, for_order_id) = 0 or payment_connection_id is not null);
alter table public.tbl_credit_top_ups drop constraint tbl_credit_top_ups_for_result;
alter table public.tbl_credit_top_ups add constraint tbl_credit_top_ups_for_result
	check (for_result is null or (status = 'paid' and num_nonnulls(for_entry_id, for_buy_in_id, for_order_id) = 1));

-- ─── One way to make an online top-up for something ───

-- A new online top-up of p_credits at the venue's price (no discount) into p_account, for the thing
-- named. Called under the caller's 'top_up:' lock.
create function private.tdc_make_online_top_up(p_venue_id uuid, p_player_id uuid, p_credits integer, p_account_id uuid,
	p_for_entry uuid, p_for_buy_in uuid, p_for_order uuid)
returns public.tbl_credit_top_ups
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_alphabet text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
	v_cents    integer;
	v_code     text;
	v_row      public.tbl_credit_top_ups%rowtype;
	v_attempt  integer := 0;
begin
	select cents_per_credit into v_cents from public.tbl_credit_prices where venue_id = p_venue_id;
	if v_cents is null then
		raise exception 'This venue has no price per credit set yet.';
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
				 created_by, payment_connection_id, for_entry_id, for_buy_in_id, for_order_id)
			values
				(clock_timestamp(), p_venue_id, p_player_id, p_credits, v_cents, p_credits * v_cents, 0, p_credits * v_cents, v_code,
				 clock_timestamp() + interval '24 hours', auth.uid(), p_account_id, p_for_entry, p_for_buy_in, p_for_order)
			returning * into v_row;
			exit;
		exception
			when unique_violation then
				continue;
		end;
	end loop;
	return v_row;
end;
$$;
revoke execute on function private.tdc_make_online_top_up(uuid, uuid, integer, uuid, uuid, uuid, uuid) from public, anon, authenticated;

-- What topping up a shortfall takes: exactly what is missing; on a live account at least PayFast's R5 (Q6)
create function private.tdc_top_up_for_short(p_short integer, p_cents integer, p_live boolean)
returns integer
language sql
immutable
set search_path = ''
as $$
	select case when p_live and p_short * p_cents < 500 then ceil(500.0 / p_cents)::integer else p_short end;
$$;
revoke execute on function private.tdc_top_up_for_short(integer, integer, boolean) from public, anon, authenticated;

-- ─── Patched ───

-- public.tdc_start_online_payment (20261211115734): the top-up made by the one maker
create or replace function public.tdc_start_online_payment(p_kind text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_player_id uuid := private.tdc_my_player_id();
	v_t         jsonb;
	v_q         jsonb;
	v_venue     uuid;
	v_account   public.tbl_payment_connections%rowtype;
	v_cents     integer;
	v_credits   integer;
	v_row       public.tbl_credit_top_ups%rowtype;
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

	-- The one maker (20261211120700)
	v_row := private.tdc_make_online_top_up(v_venue, v_player_id, v_credits, v_account.id,
		case when p_kind = 'entry' then p_id end, case when p_kind = 'buy_in' then p_id end, null);

	return private.tdc_online_top_up_json(v_row);
end;
$$;

-- private.tdc_pay_from_credits (20261211115734): an order waiting for its payment is paid too
create or replace function private.tdc_pay_from_credits(p_kind text, p_id uuid, p_player_id uuid, p_when_full text, p_by uuid)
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
	-- An order (20261211120700)
	v_order    public.tbl_shop_orders%rowtype;
begin
	-- An order waiting for its payment (20261211120700): its credits taken, and it is placed
	if p_kind = 'order' then
		select * into v_order from public.tbl_shop_orders where id = p_id for update;
		if v_order.id is null then
			raise exception 'TDC (Error): that order isn''t recognised.';
		end if;
		if v_order.player_id is distinct from p_player_id then
			raise exception 'TDC (Error): that order isn''t yours to pay.';
		end if;
		if v_order.status = 'cancelled' then
			raise exception 'Your order was cancelled, so nothing was paid.';
		end if;
		if v_order.status <> 'waiting' then
			raise exception 'Your order is already paid.';
		end if;
		if v_order.placed_at + interval '24 hours' <= now() then
			raise exception 'Your order waited 24 hours unpaid, so it was cancelled.';
		end if;
		perform pg_advisory_xact_lock(hashtextextended(v_order.venue_id::text || ':' || p_player_id::text, 0));
		v_balance := private.tdc_credit_balance(v_order.venue_id, p_player_id);
		if v_balance < v_order.total_credits then
			raise exception 'You have % credits; this order needs %.', v_balance, v_order.total_credits;
		end if;
		perform set_config('tdc.order_write', 'on', true);
		update public.tbl_shop_orders
		set status = 'placed', paid_at = now(), placed_at = now(),
			collect_by = case when collect_by is not null then now() + interval '30 days' end
		where id = v_order.id
		returning * into v_order;
		perform set_config('tdc.order_write', 'off', true);
		insert into public.tbl_credit_ledger (venue_id, player_id, amount, entry_type, created_by, idempotency_key, order_id)
		values (v_order.venue_id, p_player_id, -v_order.total_credits, 'order', p_by, 'order:' || v_order.id, v_order.id);
		return format('Order %s placed: %s credits. Show it when you collect.',
			chr(64 + extract(isodow from v_order.order_day)::integer) || v_order.order_number, v_order.total_credits);
	end if;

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

-- private.tdc_land_top_up (20261211115734): a top-up for an order pays it too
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
	-- An order too (20261211120700).
	if v_row.for_entry_id is not null or v_row.for_buy_in_id is not null or v_row.for_order_id is not null then
		begin
			v_words := private.tdc_pay_from_credits(
				case when v_row.for_buy_in_id is not null then 'buy_in' when v_row.for_order_id is not null then 'order' else 'entry' end,
				coalesce(v_row.for_buy_in_id, v_row.for_order_id, v_row.for_entry_id), v_row.player_id, 'stay', p_by);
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

-- private.tdc_top_up_json (20261211115734): an order it pays for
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
		-- Pay in one step (20261211115734): the entry or buy-in it pays for; result once landed;
		-- an order (20261211120700)
		'for',              coalesce((select jsonb_build_object(
				'kind',           case when p_row.for_buy_in_id is not null then 'buy_in' else 'entry' end,
				'competition_id', c.id,
				'name',           c.name,
				'fee',            c.entry_fee_credits,
				'result',         p_row.for_result,
				'words',          p_row.for_words)
			from public.tbl_entries e
			join public.tbl_competitions c on c.id = e.competition_id
			where e.id = coalesce(p_row.for_entry_id, (select b.entry_id from public.tbl_entry_buy_ins b where b.id = p_row.for_buy_in_id))),
			(select jsonb_build_object(
				'kind',     'order',
				'order_id', o.id,
				'name',     chr(64 + extract(isodow from o.order_day)::integer) || o.order_number,
				'fee',      o.total_credits,
				'result',   p_row.for_result,
				'words',    p_row.for_words)
			from public.tbl_shop_orders o where o.id = p_row.for_order_id))
	);
$$;

-- public.tdc_online_top_up_again (20261211115734): an order no longer waiting is not tried again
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
	-- An order (20261211120700)
	if v_row.for_order_id is not null and not exists (select 1 from public.tbl_shop_orders where id = v_row.for_order_id and status = 'waiting') then
		raise exception 'That order is no longer waiting for payment. Nothing was taken.';
	end if;
	select * into v_account from public.tbl_payment_connections where id = v_row.payment_connection_id;
	if not private.tdc_account_takes_payments(v_account) then
		raise exception 'Paying online is paused at this venue. Nothing was taken; you can pay at the club.';
	end if;
	return private.tdc_online_top_up_json(v_row);
end;
$$;

-- public.tdc_place_order (20261124152509): 'online', the cart as an order waiting for a top-up of what is short
create or replace function public.tdc_place_order(p_venue_id uuid, p_pay_with text, p_expected_total integer, p_idempotency_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_player_id  uuid := private.tdc_my_player_id();
	v_venue      public.tbl_venues%rowtype;
	v_existing   public.tbl_shop_orders%rowtype;
	v_row        public.tbl_shop_orders%rowtype;
	v_total      integer;
	v_lines      integer;
	v_collect    boolean;
	v_cents      integer;
	v_balance    integer;
	v_day        date;
	v_number     integer;
	-- Pay in one step (20261211120700)
	v_online     boolean := p_pay_with = 'online';
	v_account    public.tbl_payment_connections%rowtype;
	v_top        public.tbl_credit_top_ups%rowtype;
begin
	select * into v_venue from public.tbl_venues where id = p_venue_id and active and sells_credits;
	if v_venue.id is null then
		raise exception 'This venue has no shop on the site.';
	end if;
	if exists (select 1 from public.tbl_players where id = v_player_id and player_type = 'guest') then
		raise exception 'Guests can''t order from the shop. Please sign up for your own account.';
	end if;
	if p_pay_with is null or p_pay_with not in ('credits', 'club', 'online') then
		raise exception 'Please choose how to pay: credits, or at the club.';
	end if;
	if p_idempotency_key is null or char_length(p_idempotency_key) not between 8 and 100 then
		raise exception 'TDC (Error): missing or invalid idempotency key.';
	end if;

	-- One change to this player's balance at this venue at a time (the same lock as an adjustment),
	-- so two orders can't both pass the balance check, and a double tap waits for the first.
	perform pg_advisory_xact_lock(hashtextextended(p_venue_id::text || ':' || v_player_id::text, 0));

	select * into v_existing from public.tbl_shop_orders where idempotency_key = p_idempotency_key;
	if v_existing.id is not null then
		if v_existing.player_id <> v_player_id then
			raise exception 'TDC (Error): that idempotency key belongs to another order.';
		end if;
		return private.tdc_shop_order_json(v_existing);
	end if;

	select coalesce(sum(ci.qty * p.price_credits), 0)::integer, count(*)::integer, coalesce(bool_or(p.collect = 'collect'), false)
	into v_total, v_lines, v_collect
	from public.tbl_shop_cart_items ci
	join public.tbl_shop_products p on p.id = ci.product_id
	where ci.player_id = v_player_id and p.venue_id = p_venue_id and p.active;

	if v_lines = 0 then
		raise exception 'Your cart is empty.';
	end if;
	if p_expected_total is distinct from v_total then
		raise exception 'Your cart or a price has changed. Please check your order and place it again.';
	end if;

	select cents_per_credit into v_cents from public.tbl_credit_prices where venue_id = p_venue_id;
	if v_cents is null then
		raise exception 'This venue has no price per credit set yet.';
	end if;

	if p_pay_with = 'credits' then
		v_balance := private.tdc_credit_balance(p_venue_id, v_player_id);
		if v_balance < v_total then
			raise exception 'You have % credits; this order needs %.', v_balance, v_total;
		end if;
	end if;

	-- Pay in one step (20261211120700): what is short is topped up online; earlier orders left
	-- waiting past their 24 hours are cancelled now
	if v_online then
		v_balance := private.tdc_credit_balance(p_venue_id, v_player_id);
		if v_balance >= v_total then
			raise exception 'Your credits cover this order. Pay with your credits.';
		end if;
		select * into v_account from public.tbl_payment_connections where venue_id = p_venue_id and is_default;
		if not private.tdc_account_takes_payments(v_account) then
			raise exception 'Paying online isn''t open at this venue yet. You can still pay at the club.';
		end if;
		perform set_config('tdc.order_write', 'on', true);
		update public.tbl_shop_orders
		set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid()
		where venue_id = p_venue_id and player_id = v_player_id and status = 'waiting' and placed_at + interval '24 hours' <= now();
		perform set_config('tdc.order_write', 'off', true);
	end if;

	-- Today, club time; the next number for today at this venue.
	v_day := (now() at time zone coalesce(nullif(v_venue.timezone, ''), 'Africa/Johannesburg'))::date;
	insert into public.tbl_shop_order_counters as c (venue_id, order_day, last_number)
	values (p_venue_id, v_day, 1)
	on conflict (venue_id, order_day) do update set last_number = c.last_number + 1
	returning last_number into v_number;

	insert into public.tbl_shop_orders
		(venue_id, player_id, order_day, order_number, pay_with, total_credits, cents_per_credit,
		 collect_by, paid_at, created_by, idempotency_key, status)
	values
		(p_venue_id, v_player_id, v_day, v_number, case when v_online then 'credits' else p_pay_with end, v_total, v_cents,
		 case when v_collect then now() + interval '30 days' end,
		 case when p_pay_with = 'credits' then now() end,
		 auth.uid(), p_idempotency_key, case when v_online then 'waiting' else 'placed' end)
	returning * into v_row;

	insert into public.tbl_shop_order_lines (order_id, product_id, name, price_credits, qty, collect, sort_order)
	select v_row.id, p.id, p.name, p.price_credits, ci.qty, p.collect,
		row_number() over (order by c.sort_order, p.sort_order, p.name)
	from public.tbl_shop_cart_items ci
	join public.tbl_shop_products p on p.id = ci.product_id
	join public.tbl_shop_categories c on c.id = p.category_id
	where ci.player_id = v_player_id and p.venue_id = p_venue_id and p.active;

	delete from public.tbl_shop_cart_items ci
	using public.tbl_shop_products p
	where p.id = ci.product_id and ci.player_id = v_player_id and p.venue_id = p_venue_id and p.active;

	if p_pay_with = 'credits' then
		insert into public.tbl_credit_ledger (venue_id, player_id, amount, entry_type, created_by, idempotency_key, order_id)
		values (p_venue_id, v_player_id, -v_total, 'order', auth.uid(), 'order:' || v_row.id, v_row.id);
	end if;

	-- Pay in one step (20261211120700): the top-up that pays it, under the same lock as the others
	if v_online then
		perform pg_advisory_xact_lock(hashtextextended('top_up:' || p_venue_id::text || ':' || v_player_id::text, 0));
		v_top := private.tdc_make_online_top_up(p_venue_id, v_player_id,
			private.tdc_top_up_for_short(v_total - v_balance, v_cents, v_account.mode = 'live'), v_account.id, null, null, v_row.id);
	end if;

	return private.tdc_shop_order_json(v_row);
end;
$$;

-- private.tdc_shop_order_json (20261124190347): a waiting order's state and its top-up
create or replace function private.tdc_shop_order_json(p_row public.tbl_shop_orders)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
	select jsonb_build_object(
		'id',               p_row.id,
		'venue_id',         p_row.venue_id,
		'venue_name',       (select name from public.tbl_venues where id = p_row.venue_id),
		'venue_picture_path', (select picture_path from public.tbl_venues where id = p_row.venue_id),
		'label',            chr(64 + extract(isodow from p_row.order_day)::integer) || p_row.order_number,
		'order_day',        p_row.order_day,
		'order_number',     p_row.order_number,
		'placed_at',        p_row.placed_at,
		'status',           p_row.status,
		'pay_with',         p_row.pay_with,
		'paid_at',          p_row.paid_at,
		'total_credits',    p_row.total_credits,
		'cents_per_credit', p_row.cents_per_credit,
		'pay_cents',        p_row.total_credits * p_row.cents_per_credit,
		'collect_by',       p_row.collect_by,
		'cancelled_at',     p_row.cancelled_at,
		-- Pay in one step (20261211120700): a waiting order may be cancelled too
		'can_cancel',       p_row.status in ('placed', 'waiting'),
		-- Waiting for its payment: past 24 hours it counts as cancelled; its top-up, for Try again
		'state',            case when p_row.status = 'waiting' and p_row.placed_at + interval '24 hours' <= now() then 'expired' else p_row.status end,
		'top_up',           case when p_row.status = 'waiting' then (
			select private.tdc_online_top_up_json(t) from public.tbl_credit_top_ups t
			where t.for_order_id = p_row.id order by t.created_at desc limit 1) end,
		'lines', coalesce((
			select jsonb_agg(jsonb_build_object(
				'product_id',    l.product_id,
				'name',          l.name,
				'price_credits', l.price_credits,
				'qty',           l.qty,
				'collect',       l.collect
			) order by l.sort_order)
			from public.tbl_shop_order_lines l
			where l.order_id = p_row.id
		), '[]'::jsonb)
	);
$$;

-- public.tdc_cancel_my_order (20261124152509): a waiting order may be cancelled (nothing to refund)
create or replace function public.tdc_cancel_my_order(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_player_id uuid := private.tdc_my_player_id();
	v_row       public.tbl_shop_orders%rowtype;
begin
	select * into v_row from public.tbl_shop_orders
	where id = p_order_id and player_id = v_player_id
	for update;

	if v_row.id is null then
		raise exception 'That order isn''t one of yours.';
	end if;
	if v_row.status = 'cancelled' then
		raise exception 'That order is already cancelled.';
	end if;
	if v_row.status not in ('placed', 'waiting') then
		raise exception 'Staff have started that order, so it can''t be cancelled here. Please ask at the bar.';
	end if;

	perform set_config('tdc.order_write', 'on', true);
	update public.tbl_shop_orders
	set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid()
	where id = v_row.id
	returning * into v_row;
	perform set_config('tdc.order_write', 'off', true);

	if v_row.pay_with = 'credits' and v_row.paid_at is not null then
		insert into public.tbl_credit_ledger (venue_id, player_id, amount, entry_type, created_by, idempotency_key, order_id)
		values (v_row.venue_id, v_row.player_id, v_row.total_credits, 'order_refund', auth.uid(), 'order_refund:' || v_row.id, v_row.id);
	end if;

	return private.tdc_shop_order_json(v_row);
end;
$$;

-- public.tdc_my_orders (20261124152509): a waiting order is listed with the open ones
create or replace function public.tdc_my_orders(p_venue_id uuid)
returns setof jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_player_id uuid := private.tdc_my_player_id();
begin
	return query
		select private.tdc_shop_order_json(o)
		from public.tbl_shop_orders o
		where o.venue_id = p_venue_id and o.player_id = v_player_id
			and (o.status in ('waiting', 'placed', 'preparing', 'ready')
				or o.id in (select r.id from public.tbl_shop_orders r
					where r.venue_id = p_venue_id and r.player_id = v_player_id
					order by r.placed_at desc limit 10))
		order by o.placed_at desc;
end;
$$;

-- private.tdc_shop_order_email (20261124170346): Order placed goes once a waiting order is paid; none
-- for a waiting order cancelled
create or replace function private.tdc_shop_order_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	if tg_op = 'INSERT' then
		-- Pay in one step (20261211120700): not while it waits for its payment
		if new.status <> 'waiting' then
			perform private.tdc_queue_shop_email(new.venue_id, new.player_id, 'order_placed', new.id, null);
		end if;
	elsif old.status = 'waiting' then
		if new.status = 'placed' then
			perform private.tdc_queue_shop_email(new.venue_id, new.player_id, 'order_placed', new.id, null);
		end if;
	elsif new.status is distinct from old.status and new.status in ('ready', 'collected', 'cancelled') then
		perform private.tdc_queue_shop_email(new.venue_id, new.player_id, 'order_' || new.status, new.id, null);
	end if;
	return null;
end;
$$;
