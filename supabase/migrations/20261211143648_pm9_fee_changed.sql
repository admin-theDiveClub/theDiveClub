-- PM9, step 2: a tournament's fee changed after people paid (DECISIONS 11 Dec, "Payments: a
-- tournament's fee changed after people paid"; docs/systems/payments.md, "A changed fee").
--
--   What an entry or buy-in owes is the fee now less what was paid on the site (the ledger: its
--     payments less its refunds; private.tdc_site_paid). Paid by hand stays paid whatever the fee.
--   Raised (20 to 30): the entry stays paid, confirmed and in its place; the player is asked for the
--     rest ("Paid 20 of 30 credits", Pay 10 credits or Pay R...), and told by a notification (UV,
--     11 Dec: "Yes, a notification"). Paying the rest is a payment of its own; it changes neither
--     when they first paid nor their list.
--   The rest paid by hand (UV, 11 Dec: "Yes, build a mark for it now"): whoever runs it marks it
--     (rest_paid_at, tdc_set_rest_paid); it then owes nothing more, whatever the fee does next.
--   Lowered (30 to 20): what was paid on the site past the new fee goes back to the balance at
--     once, as a refund, and the player is told. Nothing left paid on the site leaves it unpaid.
--   Buy-ins the same. Refund to credits gives back everything still paid on the site.
--   So a payment may now be refunded in parts: never past what is still paid (the one refunder,
--     under the entry's lock), in place of the index that allowed one refund a payment.
--
-- No column names a player, so private.tdc_merge_players is untouched.

-- ─── The records ───

-- The rest of a raised fee paid by hand (only on what was paid on the site)
alter table public.tbl_entries add column rest_paid_at timestamptz;
alter table public.tbl_entries add constraint tbl_entries_rest_paid check (rest_paid_at is null or paid_ledger_id is not null);
alter table public.tbl_entry_buy_ins add column rest_paid_at timestamptz;
alter table public.tbl_entry_buy_ins add constraint tbl_entry_buy_ins_rest_paid check (rest_paid_at is null or paid_ledger_id is not null);

-- A payment may be refunded in parts (a lowered fee, then Refund to credits)
drop index public.tbl_credit_ledger_refund_once;

-- ─── What was paid on the site ───

-- An entry's or buy-in's payments on the site less what came back of them, in credits
create function private.tdc_site_paid(p_kind text, p_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce(-sum(l.amount), 0)::integer
	from public.tbl_credit_ledger l
	where case when p_kind = 'entry' then l.entry_id = p_id else l.buy_in_id = p_id end;
$$;
revoke execute on function private.tdc_site_paid(text, uuid) from public, anon, authenticated;

-- ─── Patched (each from its definition in a freshly reset database) ───

-- private.tdc_thing_to_pay (20261211142456): what is owed now
CREATE OR REPLACE FUNCTION private.tdc_thing_to_pay(p_kind text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
	v_status  text;
	-- A changed fee (PM9): what was paid on the site, the rest marked paid by hand, what is owed
	v_site_paid integer := 0;
	v_rest    boolean := false;
	v_owed    integer;
begin
	if p_kind = 'entry' then
		select * into v_entry from public.tbl_entries where id = p_id;
		v_paid_at := v_entry.paid_at;
		v_site := v_entry.paid_ledger_id is not null;
		v_rest := v_entry.rest_paid_at is not null;
	elsif p_kind = 'buy_in' then
		select * into v_buy_in from public.tbl_entry_buy_ins where id = p_id;
		select * into v_entry from public.tbl_entries where id = v_buy_in.entry_id;
		v_paid_at := v_buy_in.paid_at;
		v_site := v_buy_in.paid_ledger_id is not null;
		v_rest := v_buy_in.rest_paid_at is not null;
	end if;
	if v_entry.id is null then
		return jsonb_build_object('why_not', 'TDC (Error): that is not something to pay.');
	end if;
	select * into v_c from public.tbl_competitions where id = v_entry.competition_id;
	-- The status in force, never the column (PM9): set back to Automatic, the column still says cancelled
	v_status := private.tdc_tournament_status(v_c.id);
	-- Owed (PM9; DECISIONS 11 Dec, "a tournament's fee changed after people paid"): the fee now less
	-- what was paid on the site. Paid by hand, or the rest marked paid by hand, owes nothing more
	if v_site then
		v_site_paid := private.tdc_site_paid(p_kind, p_id);
	end if;
	v_owed := case when v_paid_at is null then v_c.entry_fee_credits
		when not v_site or v_rest then 0
		else greatest(0, v_c.entry_fee_credits - v_site_paid) end;
	select solo_player_id into v_solo from public.tbl_entities where id = v_entry.entity_id;
	select * into v_venue from public.tbl_venues where id = private.tdc_competition_pay_venue(v_c.id);

	if p_kind = 'entry' and v_entry.status = 'interested' and v_paid_at is null and v_c.max_entries is not null then
		select count(*) into v_count from public.tbl_entries
		where competition_id = v_c.id and status = 'confirmed';
		v_full := v_count >= v_c.max_entries;
	end if;

	v_why := case
		when not private.tdc_is_tournament(v_c.id) then 'A league''s fees are paid to whoever runs it, for now.'
		when v_solo is null then 'A team''s entry is marked paid by whoever runs it, for now.'
		when v_status = 'cancelled' then 'This tournament was cancelled.'
		when v_status = 'complete' then 'This tournament has finished.'
		when v_paid_at is not null and v_owed <= 0 then 'Already paid.'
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
		-- What paying it now takes (PM9): the fee, or the rest of it once part was paid on the site
		'fee',            v_owed,
		'entry_fee',      v_c.entry_fee_credits,
		'paid_credits',   v_site_paid,
		'owes',           v_paid_at is not null and v_owed > 0,
		'rest_paid',      v_rest,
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
$function$;
revoke execute on function private.tdc_thing_to_pay(text, uuid) from public, anon, authenticated;

-- private.tdc_pay_quote (20261211115734): what was paid and whether the rest is owed
CREATE OR REPLACE FUNCTION private.tdc_pay_quote(p_t jsonb, p_balance integer, p_cents integer, p_online boolean, p_live boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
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
		-- A changed fee (PM9): "Paid 20 of 30 credits", Pay the rest
		'entry_fee',      p_t->'entry_fee',
		'paid_credits',   p_t->'paid_credits',
		'owes',           p_t->'owes',
		'may_pay',        v_why is null and (v_short = 0 or p_online),
		'why_not',        coalesce(v_why, case when v_short > 0 and not p_online
			then format('You have %s credits; this needs %s. Add credits at the club, or pay whoever runs it.', p_balance, v_fee) end),
		'short',          v_short,
		'top_up_credits', case when p_online then v_top end,
		'top_up_cents',   case when p_online then v_top * p_cents end
	);
end;
$function$;
revoke execute on function private.tdc_pay_quote(jsonb, integer, integer, boolean, boolean) from public, anon, authenticated;

-- private.tdc_pay_from_credits (20261211120700): the rest of a raised fee
CREATE OR REPLACE FUNCTION private.tdc_pay_from_credits(p_kind text, p_id uuid, p_player_id uuid, p_when_full text, p_by uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t        jsonb;
	v_entry    public.tbl_entries%rowtype;
	v_venue    uuid;
	v_fee      integer;
	v_balance  integer;
	v_ledger   uuid;
	v_confirm  boolean := false;
	-- The rest of a raised fee (PM9): paid already, so neither its time nor its list changes
	v_rest_of  boolean;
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
	v_rest_of := (v_t->>'owes')::boolean;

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
		update public.tbl_entry_buy_ins set paid_at = coalesce(paid_at, now()), paid_ledger_id = coalesce(paid_ledger_id, v_ledger) where id = p_id;
		return format(case when v_rest_of then 'The rest of your buy-in for %s paid: %s credits.' else '2nd buy-in for %s paid: %s credits.' end, v_t->>'name', v_fee);
	end if;

	-- Paid also confirms, where a place is free (Q18: else Paid on Interested)
	v_confirm := not v_rest_of and v_entry.status = 'interested' and (v_t->>'paid_confirms')::boolean and not (v_t->>'full')::boolean;
	update public.tbl_entries
	set paid_at = coalesce(paid_at, now()), paid_ledger_id = coalesce(paid_ledger_id, v_ledger),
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

	if v_rest_of then
		return format('The rest of your entry to %s paid: %s credits.', v_t->>'name', v_fee);
	end if;
	return format('Entry to %s paid: %s credits.%s', v_t->>'name', v_fee,
		case when v_confirm then ' You are in.'
			when v_entry.status = 'interested' and (v_t->>'full')::boolean then ' It filled up meanwhile, so you are paid on Interested: whoever runs it can confirm you.'
			else '' end);
end;
$function$;
revoke execute on function private.tdc_pay_from_credits(text, uuid, uuid, text, uuid) from public, anon, authenticated;

-- private.tdc_refund_site_payment (20261211125300): part of it, and the lowered fee's words. A new
-- argument, so the old one goes first (its callers pass four and take the default: all of it)
drop function private.tdc_refund_site_payment(text, uuid, uuid, text);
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
	-- All that is still paid on the site, or the part asked (a lowered fee, PM9); never more. Made
	-- against its latest payment (the rest of a raised fee is a payment of its own)
	v_net := private.tdc_site_paid(p_kind, p_id);
	v_back := coalesce(p_credits, v_net);
	if v_back <= 0 or v_back > v_net then
		raise exception 'TDC (Error): % credits can''t go back; % are paid on the site.', v_back, v_net;
	end if;
	select * into v_row from public.tbl_credit_ledger l
	where l.entry_type = p_kind and (case when p_kind = 'entry' then l.entry_id else l.buy_in_id end) = p_id
	order by l.created_at desc, l.id desc limit 1;

	perform pg_advisory_xact_lock(hashtextextended(v_row.venue_id::text || ':' || v_row.player_id::text, 0));
	v_refund := gen_random_uuid();
	insert into public.tbl_credit_ledger (id, venue_id, player_id, amount, entry_type, reason, created_by, idempotency_key, entry_id, buy_in_id, refund_of)
	values (v_refund, v_row.venue_id, v_row.player_id, v_back, p_kind || '_refund', left(p_reason, 200), p_by,
		p_kind || '_refund:' || v_refund, v_row.entry_id, v_row.buy_in_id, v_row.id);

	-- Nothing left paid on the site: unpaid, and the rest's hand mark with it
	if v_back = v_net then
		if p_kind = 'entry' then
			update public.tbl_entries set paid_at = null, paid_ledger_id = null, rest_paid_at = null where id = p_id;
		else
			update public.tbl_entry_buy_ins set paid_at = null, paid_ledger_id = null, rest_paid_at = null where id = p_id;
		end if;
	end if;
	-- The player is told (UV, 11 Dec): "50 credits back for Summer Singles"
	select c.* into v_comp from public.tbl_entries e
	join public.tbl_competitions c on c.id = e.competition_id
	where e.id = coalesce(v_row.entry_id, (select b.entry_id from public.tbl_entry_buy_ins b where b.id = v_row.buy_in_id));
	perform private.tdc_notify(
		v_row.player_id, 'tournament', p_kind || '_refunded',
		left(format('%s credits back for %s', v_back, v_comp.name), 120),
		case when p_reason = 'Tournament cancelled'
			then format('It was cancelled. They are on your balance at %s.', (select name from public.tbl_venues where id = v_row.venue_id))
			when p_reason = 'Fee lowered'
			then format('The entry fee was lowered to %s credits. They are on your balance at %s.', v_comp.entry_fee_credits,
				(select name from public.tbl_venues where id = v_row.venue_id))
			else format('Your %s was refunded to your balance at %s.', case when p_kind = 'entry' then 'entry' else 'buy-in' end,
				(select name from public.tbl_venues where id = v_row.venue_id)) end,
		'/competition/?c=' || v_comp.id, null, v_comp.id, private.tdc_me());
	return v_back;
end;
$function$;
revoke execute on function private.tdc_refund_site_payment(text, uuid, uuid, text, integer) from public, anon, authenticated;

-- public.tdc_competition_payments (20261211123314): what each paid on the site
CREATE OR REPLACE FUNCTION public.tdc_competition_payments(p_competition_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
		-- Refund to credits (this migration): the venue's owner or an admin, and the site owner (UV, 11 Dec)
		'may_refund',   private.tdc_is_site_owner() or coalesce(private.tdc_has_venue_role(private.tdc_competition_pay_venue(p_competition_id), array['owner', 'admin']), false),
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
			where e.competition_id = p_competition_id and b.paid_ledger_id is not null), '[]'::jsonb),
		-- A changed fee (PM9): what each paid on the site and whether the rest is marked paid by hand,
		-- and how many are paid by hand, for the director's line before Save
		'site_paid', jsonb_build_object(
			'entries', coalesce((
				select jsonb_agg(jsonb_build_object('id', e.id, 'paid', private.tdc_site_paid('entry', e.id), 'rest_paid', e.rest_paid_at is not null))
				from public.tbl_entries e
				where e.competition_id = p_competition_id and e.paid_ledger_id is not null), '[]'::jsonb),
			'buy_ins', coalesce((
				select jsonb_agg(jsonb_build_object('id', b.id, 'paid', private.tdc_site_paid('buy_in', b.id), 'rest_paid', b.rest_paid_at is not null))
				from public.tbl_entry_buy_ins b
				join public.tbl_entries e on e.id = b.entry_id
				where e.competition_id = p_competition_id and b.paid_ledger_id is not null), '[]'::jsonb)),
		'paid_by_hand', (select count(*) from public.tbl_entries e
				where e.competition_id = p_competition_id and e.status <> 'withdrawn' and e.paid_at is not null and e.paid_ledger_id is null)
			+ (select count(*) from public.tbl_entry_buy_ins b join public.tbl_entries e on e.id = b.entry_id
				where e.competition_id = p_competition_id and b.paid_at is not null and b.paid_ledger_id is null)
	);
end;
$function$;

-- ─── The rest paid by hand ───

-- Whoever runs the tournament marks the rest of a raised fee paid (cash at the bar), or unmarks it.
-- Only on an entry or buy-in paid on the site; marked only while something is owed.
create function public.tdc_set_rest_paid(p_kind text, p_id uuid, p_paid boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_comp uuid;
	v_site uuid;
	v_rest timestamptz;
begin
	if p_kind = 'entry' then
		select competition_id, paid_ledger_id, rest_paid_at into v_comp, v_site, v_rest
		from public.tbl_entries where id = p_id for update;
	elsif p_kind = 'buy_in' then
		select e.competition_id, b.paid_ledger_id, b.rest_paid_at into v_comp, v_site, v_rest
		from public.tbl_entry_buy_ins b join public.tbl_entries e on e.id = b.entry_id
		where b.id = p_id for update of b;
	else
		raise exception 'TDC (Error): % is not an entry or a buy-in.', coalesce(p_kind, 'nothing');
	end if;
	if v_comp is null then
		raise exception 'TDC (Error): that entry or buy-in isn''t recognised.';
	end if;
	if not private.tdc_can_run_tournament(v_comp) then
		raise exception 'Only the people running this tournament can mark what is paid.';
	end if;
	if v_site is null then
		raise exception 'This wasn''t paid on the site, so there is no rest to mark. Tick Paid instead.';
	end if;
	if p_paid and v_rest is null and not coalesce((private.tdc_thing_to_pay(p_kind, p_id)->>'owes')::boolean, false) then
		raise exception 'Nothing more is owed on it.';
	end if;

	if p_kind = 'entry' then
		update public.tbl_entries set rest_paid_at = case when p_paid then coalesce(rest_paid_at, now()) end where id = p_id;
	else
		update public.tbl_entry_buy_ins set rest_paid_at = case when p_paid then coalesce(rest_paid_at, now()) end where id = p_id;
	end if;
end;
$$;
revoke execute on function public.tdc_set_rest_paid(text, uuid, boolean) from public, anon;
grant execute on function public.tdc_set_rest_paid(text, uuid, boolean) to authenticated;

-- ─── The fee changed ───

-- Lowered: what each paid on the site past the new fee goes back at once (the one refunder, which
-- tells the player). Raised: each who paid on the site and now owes the rest is told, unless the rest
-- is marked paid by hand or they withdrew. Whoever changes it, as the cancel refund. Runs after the
-- cancel refund (triggers in name order), so a tournament cancelled in the same write has nothing left.
create function private.tdc_competition_fee_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
			perform private.tdc_refund_site_payment(v_r.kind, v_r.id, auth.uid(), 'Fee lowered', v_net - v_fee);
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
$$;
revoke execute on function private.tdc_competition_fee_changed() from public, anon, authenticated;

create trigger tbl_competitions_fee_changed
	after update of entry_fee_credits on public.tbl_competitions
	for each row
	when (new.entry_fee_credits is distinct from old.entry_fee_credits)
	execute function private.tdc_competition_fee_changed();
