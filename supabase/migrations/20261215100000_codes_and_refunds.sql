-- Two money rules (UV, 15 Dec).
--
-- 1. Redeem codes: only owners and admins make them, and nobody redeems a code they made. Any
--    staff member could make a code of any value and redeem it onto their own account, which got
--    round the rule on adding credits by hand (owners and admins, never to themselves).
--    Redeeming a code for a player stays with any staff.
-- 2. A refund goes to each payer, what they paid. When somebody paid the fee and somebody else
--    the rest of a raised fee, all of it went to whoever paid last.
--
-- Every function is the latest text, patched.

-- Who still has credits in an entry or a buy-in, and how many: the last to pay first
create function private.tdc_site_payers(p_kind text, p_id uuid)
returns table (player_id uuid, paid integer, ledger_id uuid, first_paid timestamptz)
language sql stable
set search_path = ''
as $$
	select l.player_id, (-sum(l.amount))::integer,
		(array_agg(l.id order by l.created_at desc, l.id desc) filter (where l.entry_type = p_kind))[1],
		min(l.created_at) filter (where l.entry_type = p_kind)
	from public.tbl_credit_ledger l
	where case when p_kind = 'entry' then l.entry_id = p_id else l.buy_in_id = p_id end
	group by l.player_id
	having -sum(l.amount) > 0
	order by max(l.created_at) filter (where l.entry_type = p_kind) desc, l.player_id;
$$;
revoke execute on function private.tdc_site_payers(text, uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tdc_generate_redeem_codes(p_venue_id uuid, p_credits integer, p_quantity integer, p_note text DEFAULT NULL::text, p_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(code text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_user_id  uuid := auth.uid();
	v_alphabet text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
	v_raw      text;
	v_formatted text;
	v_attempt  integer;
	i          integer;
begin
	if v_user_id is null then
		raise exception 'TDC (Error): not signed in.';
	end if;
	if not private.tdc_has_venue_role(p_venue_id, array['owner', 'admin']) then
		raise exception 'Only owners and admins can make redeem codes.';
	end if;
	if p_credits is null or p_credits < 1 or p_credits > 100000 then
		raise exception 'Please enter a credit value between 1 and 100000.';
	end if;
	if p_quantity is null or p_quantity < 1 or p_quantity > 200 then
		raise exception 'Please generate between 1 and 200 codes at a time.';
	end if;
	if p_note is not null and char_length(trim(p_note)) not between 1 and 200 then
		raise exception 'Please keep the note under 200 characters.';
	end if;
	if p_expires_at is not null and p_expires_at <= now() then
		raise exception 'The expiry date must be in the future.';
	end if;

	for i in 1..p_quantity loop
		v_attempt := 0;
		loop
			v_attempt := v_attempt + 1;
			if v_attempt > 5 then
				raise exception 'TDC (Error): could not generate a unique code, please try again.';
			end if;

			-- 12 random characters from a 32-character alphabet: about 60 bits, plenty for a cash code.
			select string_agg(substr(v_alphabet, 1 + (get_byte(extensions.gen_random_bytes(12), n) % 32), 1), '')
			into v_raw
			from generate_series(0, 11) as n;

			begin
				insert into public.tbl_redeem_codes (venue_id, code_hash, credits, note, expires_at, created_by)
				values (p_venue_id, private.tdc_hash_code(v_raw), p_credits, nullif(trim(p_note), ''), p_expires_at, v_user_id);
				exit;
			exception
				when unique_violation then
					continue;
			end;
		end loop;

		v_formatted := substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4) || '-' || substr(v_raw, 9, 4);
		code := v_formatted;
		return next;
	end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_redeem_code(p_venue_id uuid, p_code text, p_player_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(credits_added integer, new_balance integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_user_id   uuid := auth.uid();
	v_player_id uuid;
	v_hash      text;
	v_row       public.tbl_redeem_codes%rowtype;
begin
	if v_user_id is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	if p_player_id is null then
		select id into v_player_id from public.tbl_players where user_id = v_user_id;
		if v_player_id is null then
			raise exception 'TDC (Error): no player profile found for this account.';
		end if;
	else
		if not private.tdc_has_venue_role(p_venue_id, array['owner', 'admin', 'staff']) then
			raise exception 'You are not staff at this venue.';
		end if;
		if not exists (select 1 from public.tbl_players where id = p_player_id) then
			raise exception 'TDC (Error): player not found.';
		end if;
		v_player_id := p_player_id;
	end if;

	if exists (select 1 from public.tbl_players where id = v_player_id and player_type = 'guest') then
		raise exception 'Guests can''t hold credits. Redeem this for their host instead.';
	end if;

	if nullif(trim(p_code), '') is null then
		raise exception 'Please enter a code.';
	end if;
	v_hash := private.tdc_hash_code(p_code);

	-- Nobody redeems a code they made, nor has one put on their own account (UV, 15 Dec)
	if exists (
		select 1 from public.tbl_redeem_codes c
		where c.code_hash = v_hash and c.venue_id = p_venue_id and c.status = 'unused'
			and c.created_by in (v_user_id, (select user_id from public.tbl_players where id = v_player_id))
	) then
		raise exception 'A code can''t be redeemed by whoever made it, or onto their account.';
	end if;

	-- Claim the code: only succeeds once, even against a second identical request arriving at the same time.
	perform set_config('tdc.redeem_write', 'on', true);
	update public.tbl_redeem_codes
	set status = 'redeemed', redeemed_player_id = v_player_id, redeemed_by = v_user_id, redeemed_at = now()
	where code_hash = v_hash
		and venue_id = p_venue_id
		and status = 'unused'
		and (expires_at is null or expires_at > now())
	returning * into v_row;
	perform set_config('tdc.redeem_write', 'off', true);

	if v_row.id is null then
		if exists (select 1 from public.tbl_redeem_codes where code_hash = v_hash and venue_id = p_venue_id) then
			raise exception 'This code has already been used or has expired.';
		end if;
		raise exception 'That code isn''t recognised here. Please check it and try again.';
	end if;

	insert into public.tbl_credit_ledger (venue_id, player_id, amount, entry_type, created_by, idempotency_key)
	values (p_venue_id, v_player_id, v_row.credits, 'code', v_user_id, 'redeem_code:' || v_row.id);

	credits_added := v_row.credits;
	new_balance := private.tdc_credit_balance(p_venue_id, v_player_id);
	return next;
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

CREATE OR REPLACE FUNCTION private.tdc_competition_cancelled_refunds()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_id uuid;
	-- What went back, and to whom (PM10)
	v_payments integer := 0;
	v_credits  integer := 0;
	v_refunded uuid[] := '{}';
	v_runs     uuid[];
	v_player   uuid;
begin
	for v_id in
		select b.id from public.tbl_entry_buy_ins b
		join public.tbl_entries e on e.id = b.entry_id
		where e.competition_id = new.id and b.paid_ledger_id is not null
	loop
		v_refunded := v_refunded || array(select p.player_id from private.tdc_site_payers('buy_in', v_id) p);
		v_credits := v_credits + private.tdc_refund_site_payment('buy_in', v_id, auth.uid(), 'Tournament cancelled');
		v_payments := v_payments + 1;
	end loop;
	for v_id in
		select e.id from public.tbl_entries e
		where e.competition_id = new.id and e.paid_ledger_id is not null
	loop
		v_refunded := v_refunded || array(select p.player_id from private.tdc_site_payers('entry', v_id) p);
		v_credits := v_credits + private.tdc_refund_site_payment('entry', v_id, auth.uid(), 'Tournament cancelled');
		v_payments := v_payments + 1;
	end loop;

	-- The notices (PM10) are a tournament's
	if not private.tdc_is_tournament(new.id) then
		return null;
	end if;

	-- Everyone on its Co-ordinators card, once each, whoever pressed it too: no actor is given, so
	-- tdc_notify leaves nobody out (UV, 11 Dec)
	select coalesce(array_agg(distinct r.player_id), '{}') into v_runs
	from public.tbl_competition_roles r where r.competition_id = new.id;
	foreach v_player in array v_runs loop
		perform private.tdc_notify(
			v_player, 'tournament', 'tournament_cancelled',
			left(new.name, 110) || ' cancelled',
			case when v_payments = 0 then 'Nothing was paid on the site, so nothing goes back.'
				else format('%s payment%s, %s credit%s, back to players',
					v_payments, case when v_payments = 1 then '' else 's' end,
					v_credits, case when v_credits = 1 then '' else 's' end) end,
			'/competition/?c=' || new.id, null, new.id, null);
	end loop;

	-- The rest of the list: not refunded, so not told by a refund's notice (UV, 12 Dec)
	for v_player in
		select p from private.tdc_tournament_list_players(new.id) p
		where p <> all (v_refunded) and p <> all (v_runs)
	loop
		perform private.tdc_notify(
			v_player, 'tournament', 'tournament_cancelled',
			left(new.name, 110) || ' cancelled', 'You were on its list.',
			'/competition/?c=' || new.id, null, new.id, private.tdc_me());
	end loop;
	return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.tdc_refund_to_credits(p_kind text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_paid    uuid;
	v_row     public.tbl_credit_ledger%rowtype;
	v_credits integer;
	v_back    text;
begin
	if p_kind = 'entry' then
		select paid_ledger_id into v_paid from public.tbl_entries where id = p_id;
	elsif p_kind = 'buy_in' then
		select paid_ledger_id into v_paid from public.tbl_entry_buy_ins where id = p_id;
	else
		raise exception 'TDC (Error): % is not something refunded to credits.', coalesce(p_kind, 'nothing');
	end if;
	if v_paid is null then
		raise exception 'This wasn''t paid on the site, so there is nothing to refund.';
	end if;
	select * into v_row from public.tbl_credit_ledger where id = v_paid;
	if not (private.tdc_is_site_owner() or coalesce(private.tdc_has_venue_role(v_row.venue_id, array['owner', 'admin']), false)) then
		raise exception 'Only the venue''s owner or an admin can refund a payment made on the site.';
	end if;

	-- Who gets what, read before it goes back: "100 credits back to Ann and 50 to Bob" (UV, 15 Dec)
	select string_agg(case when q.n = 1 then format('%s credits back to %s', q.paid, q.name) else format('%s to %s', q.paid, q.name) end, ' and ' order by q.n)
	into v_back
	from (select s.paid, coalesce(nullif(p.display_name, ''), 'the player') as name,
			row_number() over (order by s.first_paid, s.player_id) as n
		from private.tdc_site_payers(p_kind, p_id) s join public.tbl_players p on p.id = s.player_id) q;
	v_credits := private.tdc_refund_site_payment(p_kind, p_id, auth.uid(), 'Refunded to credits');
	return jsonb_build_object('words', format('%s at %s.', coalesce(v_back, v_credits || ' credits back'),
		(select name from public.tbl_venues where id = v_row.venue_id)));
end;
$function$;
