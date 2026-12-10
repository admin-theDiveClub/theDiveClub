-- Payments Stage 1, step 2 (commit A): buying credits online, through a venue's payment account
-- (docs/systems/payments.md; docs/design/payments.md §5; DECISIONS 10 Dec, "Payments Stage 1").
--
--   1. A top-up says where it is paid: payment_connection_id, the account an online request is
--      paid into (null: at the club, as before), and the method 'payfast' once PayFast has paid
--      it. PayFast's own payment id and fee live only on its notice record (commit B), never here:
--      each fact once (UV, 10 Dec).
--   2. One landing function for every way credits are bought, private.tdc_land_top_up: marks the
--      request paid and lands its credits as the one ledger row. The staff confirm now lands
--      through it, and refuses an online request; PayFast's notice (commit B) and the late
--      check's Land (step 3) land through it too.
--   3. An online request keeps its 4-character code (UV, 10 Dec), is never cancelled (starting
--      another, at the club or online, leaves it alone) and still lands when its money arrives
--      after its 24 hours (Claude's, accepted with UV's go). Staff never see one waiting: their
--      Waiting list and the staff page's count leave it out; found by its code it says it is paid
--      online.
--   4. Who may pay online: tdc_payment_offer says whether the Add credits card offers Card and
--      Instant EFT. The venue's default account takes the payment when it is Live, or Testing and
--      the payer may manage payments (the site owner: UV's own R10). A live account takes R5 or
--      more (PayFast's smallest payment).
--   5. tdc_start_online_top_up makes the request (as the signed-in player, called by the payments
--      edge function with the player's own login); tdc_online_top_up_again gives the same request
--      back for Try again (UV, 10 Dec: Try again reuses the same request). Both return what the
--      edge function needs to sign PayFast's form; the passphrase it reads separately, with the
--      service key (tdc_payments_account_secret, 20261210122346).
--
-- No new table names a player, so private.tdc_merge_players is untouched (tbl_credit_top_ups is in
-- it already).


-- ─── 1. Where a top-up is paid ───
alter table public.tbl_credit_top_ups
	add column payment_connection_id uuid references public.tbl_payment_connections (id) on delete restrict;

comment on column public.tbl_credit_top_ups.payment_connection_id is
	'Online top-ups (20261210131153): the payment account an online request is paid into. Null: paid at the club.';

alter table public.tbl_credit_top_ups drop constraint tbl_credit_top_ups_paid_method_check;
alter table public.tbl_credit_top_ups add constraint tbl_credit_top_ups_paid_method_check
	check (paid_method in ('cash', 'card', 'payfast'));

-- Paid online only by PayFast, and PayFast pays only an online request.
alter table public.tbl_credit_top_ups add constraint tbl_credit_top_ups_online_method
	check (paid_method is null or ((paid_method = 'payfast') = (payment_connection_id is not null)));

-- An online request is never cancelled: money may still arrive for it.
alter table public.tbl_credit_top_ups add constraint tbl_credit_top_ups_online_never_cancelled
	check (payment_connection_id is null or status <> 'cancelled');

create index tbl_credit_top_ups_connection_idx on public.tbl_credit_top_ups (payment_connection_id)
	where payment_connection_id is not null;


-- ─── 2. The one landing function ───
-- Marks a waiting request paid by p_method and lands its credits: one ledger row, linked to the
-- request, which the ledger's unique link refuses a second time. p_by: who confirmed it (staff),
-- or null (PayFast's notice). Each caller checks its own rules first (staff: not their own, not
-- expired); this checks what holds for all of them. Returns the player's new balance.
create function private.tdc_land_top_up(p_top_up_id uuid, p_method text, p_by uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_row public.tbl_credit_top_ups%rowtype;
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

	return private.tdc_credit_balance(v_row.venue_id, v_row.player_id);
end;
$$;

revoke execute on function private.tdc_land_top_up(uuid, text, uuid) from public, anon, authenticated;


-- ─── 3. The top-up functions, patched from their latest definitions (20261124112328_credit_top_ups;
-- tdc_staff_orders from 20261124155021_shop_staff_orders) ───

-- A request as the pages see it: now also whether it is paid online.
CREATE OR REPLACE FUNCTION private.tdc_top_up_json(p_row public.tbl_credit_top_ups)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
		'online',           p_row.payment_connection_id is not null
	);
$function$;


-- Staff confirm: refuses an online request, and lands through the one landing function.
CREATE OR REPLACE FUNCTION public.tdc_staff_confirm_top_up(p_venue_id uuid, p_top_up_id uuid, p_method text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_user_id uuid := auth.uid();
	v_row     public.tbl_credit_top_ups%rowtype;
begin
	if v_user_id is null then
		raise exception 'TDC (Error): not signed in.';
	end if;
	if not private.tdc_has_venue_role(p_venue_id, array['owner', 'admin', 'staff']) then
		raise exception 'You are not staff at this venue.';
	end if;
	if p_method is null or p_method not in ('cash', 'card') then
		raise exception 'Please choose Cash or Card.';
	end if;

	select * into v_row from public.tbl_credit_top_ups
	where id = p_top_up_id and venue_id = p_venue_id
	for update;

	if v_row.id is null then
		raise exception 'That top-up isn''t recognised here.';
	end if;
	-- Online top-ups (20261210131153): paid online, never at the bar
	if v_row.payment_connection_id is not null then
		raise exception 'That top-up is paid online, not at the bar. Nothing to take here.';
	end if;
	if exists (select 1 from public.tbl_players where id = v_row.player_id and user_id = v_user_id) then
		raise exception 'You can''t confirm your own top-up. Please ask another staff member.';
	end if;
	if v_row.status = 'paid' then
		raise exception 'That top-up is already paid.';
	end if;
	if v_row.status = 'cancelled' then
		raise exception 'That top-up was cancelled. Ask them to start a new one.';
	end if;
	if v_row.expires_at <= now() then
		raise exception 'That top-up has expired. Ask them to start a new one.';
	end if;

	-- The one landing function (20261210131153), as every way of buying credits
	return private.tdc_land_top_up(v_row.id, p_method, v_user_id);
end;
$function$;


-- Asking at the club cancels an older request at the club, never an online one.
CREATE OR REPLACE FUNCTION public.tdc_start_top_up(p_venue_id uuid, p_credits integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_player_id uuid := private.tdc_my_player_id();
	v_alphabet  text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
	v_quote     record;
	v_code      text;
	v_row       public.tbl_credit_top_ups%rowtype;
	v_attempt   integer := 0;
begin
	if not exists (select 1 from public.tbl_venues where id = p_venue_id and active and sells_credits) then
		raise exception 'This venue doesn''t sell credits online yet.';
	end if;
	if exists (select 1 from public.tbl_players where id = v_player_id and player_type = 'guest') then
		raise exception 'Guests can''t hold credits. Their play is paid by their host.';
	end if;

	select * into v_quote from private.tdc_top_up_quote(p_venue_id, p_credits);

	-- One request at a time per player at this venue, so a double tap can't leave two waiting.
	perform pg_advisory_xact_lock(hashtextextended('top_up:' || p_venue_id::text || ':' || v_player_id::text, 0));

	perform set_config('tdc.top_up_write', 'on', true);
	-- Not an online request (20261210131153): it is never cancelled, as money may still arrive
	update public.tbl_credit_top_ups
	set status = 'cancelled', cancelled_at = now()
	where venue_id = p_venue_id and player_id = v_player_id and status = 'waiting' and payment_connection_id is null;
	perform set_config('tdc.top_up_write', 'off', true);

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
				(created_at, venue_id, player_id, credits, cents_per_credit, gross_cents, discount_pct, pay_cents, code, expires_at, created_by)
			values
				(clock_timestamp(), p_venue_id, v_player_id, p_credits, v_quote.cents_per_credit, v_quote.gross_cents, v_quote.discount_pct,
				 v_quote.pay_cents, v_code, clock_timestamp() + interval '24 hours', auth.uid())
			returning * into v_row;
			exit;
		exception
			when unique_violation then
				continue;
		end;
	end loop;

	return private.tdc_top_up_json(v_row);
end;
$function$;


-- Cancel my request: never an online one.
CREATE OR REPLACE FUNCTION public.tdc_cancel_my_top_up(p_top_up_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_player_id uuid := private.tdc_my_player_id();
	v_row       public.tbl_credit_top_ups%rowtype;
begin
	perform set_config('tdc.top_up_write', 'on', true);
	update public.tbl_credit_top_ups
	set status = 'cancelled', cancelled_at = now()
	where id = p_top_up_id and player_id = v_player_id and status = 'waiting' and payment_connection_id is null
	returning * into v_row;
	perform set_config('tdc.top_up_write', 'off', true);

	if v_row.id is null then
		-- Online top-ups (20261210131153) are never cancelled
		if exists (select 1 from public.tbl_credit_top_ups where id = p_top_up_id and player_id = v_player_id and status = 'waiting' and payment_connection_id is not null) then
			raise exception 'A top-up paid online can''t be cancelled. If it wasn''t paid, nothing was taken.';
		end if;
		if exists (select 1 from public.tbl_credit_top_ups where id = p_top_up_id and player_id = v_player_id and status = 'paid') then
			raise exception 'That top-up is already paid.';
		end if;
		raise exception 'That top-up isn''t waiting any more.';
	end if;
	return private.tdc_top_up_json(v_row);
end;
$function$;


-- Staff Waiting list: requests at the club only.
CREATE OR REPLACE FUNCTION public.tdc_staff_top_ups(p_venue_id uuid)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not private.tdc_has_venue_role(p_venue_id, array['owner', 'admin', 'staff']) then
		raise exception 'You are not staff at this venue.';
	end if;
	return query
		select private.tdc_top_up_json(t) || jsonb_build_object(
			'player_id',    p.id,
			'display_name', p.display_name,
			'first_name',   p.first_name,
			'last_name',    p.last_name,
			'avatar_path',  p.avatar_path
		)
		from public.tbl_credit_top_ups t
		join public.tbl_players p on p.id = t.player_id
		where t.venue_id = p_venue_id and t.status = 'waiting' and t.expires_at > now()
			and t.payment_connection_id is null   -- online top-ups (20261210131153): never paid at the bar
		order by t.created_at;
end;
$function$;


-- The staff page's queue: its count of waiting top-ups, at the club only.
CREATE OR REPLACE FUNCTION public.tdc_staff_orders(p_venue_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
	if not private.tdc_has_venue_role(p_venue_id, array['owner', 'admin', 'staff']) then
		raise exception 'You are not staff at this venue.';
	end if;
	return jsonb_build_object(
		'orders', coalesce((
			select jsonb_agg(private.tdc_shop_order_staff_json(o) order by o.placed_at)
			from public.tbl_shop_orders o
			where o.venue_id = p_venue_id and o.status in ('placed', 'preparing', 'ready')
		), '[]'::jsonb),
		'top_ups_waiting', (
			select count(*)::integer from public.tbl_credit_top_ups t
			where t.venue_id = p_venue_id and t.status = 'waiting' and t.expires_at > now()
				and t.payment_connection_id is null   -- online top-ups (20261210131153): never paid at the bar
		)
	);
end;
$function$;


-- ─── 4. Paying online: who may, and the requests ───

-- Whether an account takes payments from the signed-in caller now: Live takes everybody's;
-- Testing only the payments manager's (the site owner's R10). True or false, never null.
create function private.tdc_account_takes_payments(p_account public.tbl_payment_connections)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce(p_account.id is not null and (
		p_account.state = 'live'
		or (p_account.state = 'testing' and private.tdc_can_manage_payments(p_account.venue_id))
	), false);
$$;

revoke execute on function private.tdc_account_takes_payments(public.tbl_payment_connections) from public, anon, authenticated;

-- An online request as the payments edge function needs it: the request (as the pages see it),
-- the account it is paid into, the venue's name for PayFast's item name, the payer's names.
create function private.tdc_online_top_up_json(p_row public.tbl_credit_top_ups)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
	select private.tdc_top_up_json(p_row) || jsonb_build_object('payment', jsonb_build_object(
		'account_id', c.id,
		'mode',       c.mode,
		'venue_name', v.name,
		'first_name', p.first_name,
		'last_name',  p.last_name
	))
	from public.tbl_payment_connections c
	join public.tbl_venues v on v.id = p_row.venue_id
	join public.tbl_players p on p.id = p_row.player_id
	where c.id = p_row.payment_connection_id;
$$;

revoke execute on function private.tdc_online_top_up_json(public.tbl_credit_top_ups) from public, anon, authenticated;

-- Anyone signed in: does the Add credits card offer Card and Instant EFT at this venue?
-- { online, testing (only the payments manager sees it), minimum_cents (R5 on a live account) }
create function public.tdc_payment_offer(p_venue_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_account public.tbl_payment_connections%rowtype;
	v_online  boolean;
begin
	if auth.uid() is null then
		raise exception 'TDC (Error): not signed in.';
	end if;
	select c.* into v_account
	from public.tbl_payment_connections c
	join public.tbl_venues v on v.id = c.venue_id
	where c.venue_id = p_venue_id and c.is_default and v.active and v.sells_credits;
	v_online := private.tdc_account_takes_payments(v_account);
	return jsonb_build_object(
		'online',        v_online,
		'testing',       v_online and v_account.state = 'testing',
		'minimum_cents', case when v_online and v_account.mode = 'live' then 500 else 0 end
	);
end;
$$;

-- A player: ask for credits paid online, into the venue's default account. Like tdc_start_top_up
-- (the price frozen, a code), but it cancels nothing and is paid only by the account's notice.
-- Called by the payments edge function with the player's own login.
create function public.tdc_start_online_top_up(p_venue_id uuid, p_credits integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_player_id uuid := private.tdc_my_player_id();
	v_alphabet  text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
	v_account   public.tbl_payment_connections%rowtype;
	v_quote     record;
	v_code      text;
	v_row       public.tbl_credit_top_ups%rowtype;
	v_attempt   integer := 0;
begin
	if not exists (select 1 from public.tbl_venues where id = p_venue_id and active and sells_credits) then
		raise exception 'This venue doesn''t sell credits online yet.';
	end if;
	if exists (select 1 from public.tbl_players where id = v_player_id and player_type = 'guest') then
		raise exception 'Guests can''t hold credits. Their play is paid by their host.';
	end if;

	select * into v_account from public.tbl_payment_connections where venue_id = p_venue_id and is_default;
	if not private.tdc_account_takes_payments(v_account) then
		raise exception 'Paying online isn''t open at this venue yet. You can still pay at the club.';
	end if;

	select * into v_quote from private.tdc_top_up_quote(p_venue_id, p_credits);
	if v_account.mode = 'live' and v_quote.pay_cents < 500 then
		raise exception 'Paying online takes R5 or more. Please choose more credits.';
	end if;

	-- The same lock as tdc_start_top_up, so two requests at once make their codes one at a time
	perform pg_advisory_xact_lock(hashtextextended('top_up:' || p_venue_id::text || ':' || v_player_id::text, 0));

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
				(created_at, venue_id, player_id, credits, cents_per_credit, gross_cents, discount_pct, pay_cents, code, expires_at, created_by, payment_connection_id)
			values
				(clock_timestamp(), p_venue_id, v_player_id, p_credits, v_quote.cents_per_credit, v_quote.gross_cents, v_quote.discount_pct,
				 v_quote.pay_cents, v_code, clock_timestamp() + interval '24 hours', auth.uid(), v_account.id)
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

-- A player: my online request again, for Try again (the same request, the same m_payment_id).
-- Only while it waits, inside its 24 hours, and while its account still takes payments.
create function public.tdc_online_top_up_again(p_top_up_id uuid)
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
	select * into v_account from public.tbl_payment_connections where id = v_row.payment_connection_id;
	if not private.tdc_account_takes_payments(v_account) then
		raise exception 'Paying online is paused at this venue. Nothing was taken; you can pay at the club.';
	end if;
	return private.tdc_online_top_up_json(v_row);
end;
$$;

-- A player: one of my requests, as the pages see it (null if it isn't mine). The payment card
-- follows one request with it while PayFast's notice is on its way, and opens it again when
-- PayFast's own page sends the player back (?topup=).
create function public.tdc_my_top_up(p_top_up_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
	select private.tdc_top_up_json(t)
	from public.tbl_credit_top_ups t
	where t.id = p_top_up_id and t.player_id = private.tdc_my_player_id();
$$;

-- ─── Who can call these ───
revoke execute on function public.tdc_payment_offer(uuid)                from public, anon;
revoke execute on function public.tdc_start_online_top_up(uuid, integer) from public, anon;
revoke execute on function public.tdc_online_top_up_again(uuid)          from public, anon;
revoke execute on function public.tdc_my_top_up(uuid)                    from public, anon;

grant execute on function public.tdc_payment_offer(uuid)                to authenticated;
grant execute on function public.tdc_start_online_top_up(uuid, integer) to authenticated;
grant execute on function public.tdc_online_top_up_again(uuid)          to authenticated;
grant execute on function public.tdc_my_top_up(uuid)                    to authenticated;
