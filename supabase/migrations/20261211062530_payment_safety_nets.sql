-- Payments: the safety nets (Payments Stage 1, step 3; 11 Dec). docs/systems/payments.md,
-- "Check", "The notices on the card" and "The late check".
--
--   Check: the payments edge function sends a signed ping to PayFast's API with the account's
--   merchant ID and passphrase; when PayFast accepts it, tdc_payment_mark_checked sets checked_at,
--   which tdc_set_payment_state already requires for Live (20261210122346). Only the service key
--   sets it, so a page can never say an account passed.

-- ─── 1. Check ───
-- Marks an account's details as passed. p_updated_at is the account's updated_at as it was read
-- before PayFast was asked: details saved while Check ran (a new passphrase, merchant ID, key or
-- Sandbox/Live, each of which moves updated_at) are not the ones that passed, so nothing is marked.
-- updated_at itself is left alone: Check is not a change to the account.
create function public.tdc_payment_mark_checked(p_account_id uuid, p_updated_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_row public.tbl_payment_connections%rowtype;
begin
	select * into v_row from public.tbl_payment_connections where id = p_account_id for update;
	if v_row.id is null then
		raise exception 'TDC (Error): that payment account isn''t recognised.';
	end if;
	if v_row.updated_at is distinct from p_updated_at then
		raise exception 'The details were changed while Check ran. Check again.';
	end if;
	if v_row.merchant_id is null or v_row.passphrase_secret_id is null then
		raise exception 'Fill in the merchant ID and passphrase first.';
	end if;

	update public.tbl_payment_connections set checked_at = now() where id = v_row.id
	returning * into v_row;

	return private.tdc_payment_account_json(v_row);
end;
$$;

revoke execute on function public.tdc_payment_mark_checked(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.tdc_payment_mark_checked(uuid, timestamptz) to service_role;

-- ─── 2. The notices on the card ───
-- The account as the card sees it (patched from 20261210122346_payment_connections): now with its
-- notices, every notice that told the site owner something, newest first (UV, 11 Dec: the last 30
-- days; a missed payment that can be landed until it is). A notice with no account (its reference
-- is no request of ours) shows on the account whose merchant ID it names. The JSON goes only to
-- whoever may manage the venue's payments, as the account itself does.
--   { id, received_at, outcome, words, provider_payment_id, amount_cents, landed, can_land }
--   landed: a missed payment's PayFast payment has landed since (by Land, or by its notice)
--   can_land: a missed payment Land would land: its top-up still waiting, for the same amount
CREATE OR REPLACE FUNCTION private.tdc_payment_account_json(p_row public.tbl_payment_connections)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
	select jsonb_build_object(
		'id',               p_row.id,
		'venue_id',         p_row.venue_id,
		'name',             p_row.name,
		'provider',         p_row.provider,
		'mode',             p_row.mode,
		'state',            p_row.state,
		'merchant_id',      p_row.merchant_id,
		'merchant_key',     p_row.merchant_key,
		'passphrase_saved', p_row.passphrase_secret_id is not null,
		'is_default',       p_row.is_default,
		'checked_at',       p_row.checked_at,
		'updated_at',       p_row.updated_at,
		-- Payments step 3 (20261211062530)
		'notices',          coalesce((
			select jsonb_agg(jsonb_build_object(
				'id',                  n.id,
				'received_at',         n.received_at,
				'outcome',             n.outcome,
				'words',               n.outcome_words,
				'provider_payment_id', n.provider_payment_id,
				'amount_cents',        n.amount_gross_cents,
				'landed',              n.landed,
				'can_land',            n.can_land
			) order by n.can_land desc, n.received_at desc)
			from (
				select e.*, l.landed,
					coalesce(e.outcome = 'missed' and not l.landed and t.status = 'waiting' and t.pay_cents = e.amount_gross_cents, false) as can_land
				from public.tbl_payment_events e
				left join public.tbl_credit_top_ups t on t.id = e.top_up_id
				cross join lateral (select exists (
					select 1 from public.tbl_payment_events x
					where x.provider = e.provider and x.provider_payment_id = e.provider_payment_id and x.outcome = 'landed'
				) as landed) l
				where (e.connection_id = p_row.id
						or (e.connection_id is null and p_row.merchant_id is not null and e.fields->>'merchant_id' = p_row.merchant_id))
					and (e.outcome in ('failed', 'error', 'paid_twice', 'missed')
						or (e.outcome = 'unknown' and e.checks->>'source' = 'true'))
					and (e.received_at > now() - interval '30 days'
						or (e.outcome = 'missed' and not l.landed and t.status = 'waiting' and t.pay_cents = e.amount_gross_cents))
				order by can_land desc, e.received_at desc
				limit 20
			) n
		), '[]'::jsonb)
	);
$function$;

-- ─── 3. The late check ───
-- PayFast's own record of what was paid (its transaction history), read by the payments function,
-- catches money that arrived but whose notice never landed it: a notice that failed a check, or
-- never came. What it finds is flagged as a notice of its own (outcome missed) and the site owner is
-- pushed; it lands only when the site owner presses Land (UV, 10 Dec: never by itself). A payment
-- in the history that is not from this site is flagged too, with nothing to land (UV, 11 Dec).
--
-- What starts it (UV, 11 Dec): page loads by anyone signed in, as the pushes and the receipt
-- emails (docs/systems/notifications.md): tdc_payment_history_due says whether a read is due, and
-- only then is the function asked. The database never calls out.
--
-- When a read is due (Claude's, in the plan): an account taking payments (Testing or Live) has an
-- online top-up still waiting that was made between 30 minutes and 48 hours ago (its 24 hours and
-- a day more), and its history was not read in the last hour. A read covers the oldest such
-- top-up's day to today, in South African time. A payment from the last 30 minutes is left for its
-- notice.

alter table public.tbl_payment_connections add column history_read_at timestamptz;
comment on column public.tbl_payment_connections.history_read_at is
	'When the payments function last read the provider''s transaction history for this account (the late check; 20261211062530).';

alter table public.tbl_payment_events drop constraint tbl_payment_events_outcome_check;
alter table public.tbl_payment_events add constraint tbl_payment_events_outcome_check
	check (outcome in ('landed', 'repeat', 'paid_twice', 'not_paid', 'failed', 'unknown', 'error', 'missed'));
comment on column public.tbl_payment_events.outcome is
	'landed, repeat, paid_twice, not_paid, failed, unknown, error: a provider''s notice, decided once. missed: a payment found in the provider''s transaction history that never landed (the late check; body is its row as it came). A missed one landed by hand adds a landed row of its own (checks {"history": true, "by_hand": true}).';

-- One flag per provider payment, however often the history is read
create unique index tbl_payment_events_missed_once on public.tbl_payment_events (provider, provider_payment_id) where outcome = 'missed';

-- The accounts whose history is due, with the days to read (South African time)
create function private.tdc_payment_history_accounts()
returns table (account_id uuid, from_day date, to_day date)
language sql
stable
security definer
set search_path = ''
as $$
	select c.id,
		(min(t.created_at) at time zone 'Africa/Johannesburg')::date,
		(now() at time zone 'Africa/Johannesburg')::date
	from public.tbl_payment_connections c
	join public.tbl_credit_top_ups t on t.payment_connection_id = c.id
	where c.state in ('testing', 'live')
		and (c.history_read_at is null or c.history_read_at < now() - interval '1 hour')
		and t.status = 'waiting'
		and t.created_at between now() - interval '48 hours' and now() - interval '30 minutes'
	group by c.id;
$$;

revoke execute on function private.tdc_payment_history_accounts() from public, anon, authenticated;

-- For a page: how many accounts' history is due (0 in the common case: nothing is asked)
create function public.tdc_payment_history_due()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
	select count(*)::integer from private.tdc_payment_history_accounts();
$$;

-- For the payments function: the accounts due, each marked read now (an account another read has
-- locked is left to it), so a read failing is tried again an hour later, not on every page.
create function public.tdc_payment_history_claim()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_out jsonb;
begin
	with due as (
		select d.account_id, d.from_day, d.to_day
		from private.tdc_payment_history_accounts() d
		join public.tbl_payment_connections c on c.id = d.account_id
		for update of c skip locked
	), marked as (
		update public.tbl_payment_connections c set history_read_at = now()
		from due where c.id = due.account_id
		returning c.id
	)
	select coalesce(jsonb_agg(jsonb_build_object('account_id', due.account_id, 'from', due.from_day, 'to', due.to_day)), '[]'::jsonb)
	into v_out
	from due join marked on marked.id = due.account_id;
	return v_out;
end;
$$;

-- For the payments function: the payments PayFast's history shows as received, each a row as the
-- function read it: { body (the line as it came), date ("2026-12-11 20:10:00", South African
-- time), party, name, amount_gross, amount_fee, amount_net, m_payment_id, pf_payment_id }.
-- Flags each that never landed (once; a payment whose notice already told the site owner, paid
-- twice or unknown, is not told again) and tells the site owner. Returns { flagged, push }.
create function public.tdc_payment_history_save(p_account_id uuid, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_acct public.tbl_payment_connections%rowtype;
	v_row jsonb;
	v_pf text;
	v_ref text;
	v_at timestamptz;
	v_cents integer;
	v_top public.tbl_credit_top_ups%rowtype;
	v_who text;
	v_title text;
	v_words text;
	v_id uuid;
	v_flagged integer := 0;
	v_manager uuid;
begin
	select * into v_acct from public.tbl_payment_connections where id = p_account_id;
	if v_acct.id is null then
		raise exception 'TDC (Error): that payment account isn''t recognised.';
	end if;
	if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
		raise exception 'TDC (Error): the history''s rows come as a list.';
	end if;

	for v_row in select x from jsonb_array_elements(p_rows) x loop
		v_pf := left(nullif(trim(v_row->>'pf_payment_id'), ''), 100);
		v_ref := left(nullif(trim(v_row->>'m_payment_id'), ''), 100);
		v_cents := private.tdc_rand_cents(replace(v_row->>'amount_gross', ',', ''));
		begin
			v_at := (v_row->>'date')::timestamp at time zone 'Africa/Johannesburg';
		exception when others then
			v_at := null;
		end;
		-- Not a payment we can name, or one whose notice may still be on its way
		continue when v_pf is null or v_at is null or v_at > now() - interval '30 minutes';
		-- Landed, flagged already, or already told by its notice
		continue when exists (select 1 from public.tbl_payment_events e
			where e.provider = v_acct.provider and e.provider_payment_id = v_pf
				and (e.outcome in ('landed', 'missed', 'paid_twice') or (e.outcome = 'unknown' and e.checks->>'source' = 'true')));

		v_top := null;
		v_who := null;
		if v_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
			select * into v_top from public.tbl_credit_top_ups where id = v_ref::uuid and payment_connection_id = v_acct.id;
		end if;
		if v_top.id is not null then
			select coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), nullif(trim(p.display_name), ''), 'A player') into v_who
			from public.tbl_players p where p.id = v_top.player_id;
		end if;

		if v_top.id is null then
			v_title := 'Payment not from this site';
			v_words := format('PayFast has a payment this site didn''t start: %s from %s for "%s" (PayFast %s). Nothing landed.',
				private.tdc_rand_words(v_cents), coalesce(nullif(trim(v_row->>'party'), ''), 'somebody'),
				coalesce(nullif(trim(v_row->>'name'), ''), 'nothing named'), v_pf);
		elsif v_top.status = 'paid' then
			v_title := 'Paid twice';
			v_words := format('PayFast has a second payment from %s of %s for top-up %s, which is paid already (PayFast %s). Nothing landed: refund it in PayFast, or add the credits by hand.',
				v_who, private.tdc_rand_words(v_cents), v_top.code, v_pf);
		elsif v_cents is distinct from v_top.pay_cents then
			v_title := 'Payment never landed';
			v_words := format('PayFast has %s from %s for top-up %s, which asks %s (PayFast %s). Nothing landed: refund it in PayFast, or add the credits by hand.',
				private.tdc_rand_words(v_cents), v_who, v_top.code, private.tdc_rand_words(v_top.pay_cents), v_pf);
		else
			v_title := 'Payment never landed';
			v_words := format('PayFast has %s''s %s for top-up %s (PayFast %s), which never landed. Land it on the venue''s Payments card.',
				v_who, private.tdc_rand_words(v_cents), v_top.code, v_pf);
		end if;

		insert into public.tbl_payment_events
			(provider, body, fields, source, reference, provider_payment_id, payment_status,
			 amount_gross_cents, amount_fee_cents, amount_net_cents, top_up_id, connection_id,
			 checks, outcome, outcome_words, decided_at)
		values
			(v_acct.provider, left(coalesce(v_row->>'body', ''), 20000), v_row, '{}'::jsonb, v_ref, v_pf, 'COMPLETE',
			 v_cents, private.tdc_rand_cents(replace(v_row->>'amount_fee', ',', '')), private.tdc_rand_cents(replace(v_row->>'amount_net', ',', '')),
			 v_top.id, v_acct.id, '{"history": true}'::jsonb, 'missed', left(v_words, 400), now())
		on conflict (provider, provider_payment_id) where outcome = 'missed' do nothing
		returning id into v_id;
		continue when v_id is null;

		v_flagged := v_flagged + 1;
		for v_manager in select m from private.tdc_payment_manager_players(v_acct.venue_id) m loop
			perform private.tdc_notify(v_manager, 'admin', 'payment_missed', v_title, left(v_words, 400),
				'/venues/?v=' || v_acct.venue_id::text);
		end loop;
	end loop;

	return jsonb_build_object('flagged', v_flagged, 'push', v_flagged > 0);
end;
$$;

-- ─── 4. Land ───
-- The site owner lands a missed payment: through private.tdc_land_top_up, the one lander, with
-- the site owner as who paid it in (paid_by); then a landed notice of its own, so PayFast's notice
-- coming later is a repeat and nothing lands twice. The missed notice is never changed.
-- Returns the account as the card reads it.
create function public.tdc_land_missed_payment(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_ev public.tbl_payment_events%rowtype;
	v_acct public.tbl_payment_connections%rowtype;
	v_top public.tbl_credit_top_ups%rowtype;
	v_who text;
begin
	if auth.uid() is null then
		raise exception 'TDC (Error): not signed in.';
	end if;
	select * into v_ev from public.tbl_payment_events where id = p_event_id;
	if v_ev.id is null or v_ev.outcome is distinct from 'missed' then
		raise exception 'TDC (Error): that is not a missed payment.';
	end if;
	select * into v_acct from public.tbl_payment_connections where id = v_ev.connection_id;
	if not private.tdc_can_manage_payments(v_acct.venue_id) then
		raise exception 'Only the site owner can manage payment accounts, for now.';
	end if;
	if v_ev.top_up_id is null then
		raise exception 'This payment was not made on this site, so there is nothing to land.';
	end if;

	-- Locked: a notice for it decided meanwhile waits, then is a repeat
	select * into v_top from public.tbl_credit_top_ups where id = v_ev.top_up_id for update;
	if exists (select 1 from public.tbl_payment_events e
			where e.provider = v_ev.provider and e.provider_payment_id = v_ev.provider_payment_id and e.outcome = 'landed') then
		raise exception 'That payment has landed already.';
	end if;
	if v_top.status = 'paid' then
		raise exception 'That top-up is paid already, by another payment. Refund this one in PayFast, or add the credits by hand.';
	end if;
	if v_ev.amount_gross_cents is distinct from v_top.pay_cents then
		raise exception 'PayFast''s amount (%) is not the top-up''s (%). Refund it in PayFast, or add the credits by hand.',
			private.tdc_rand_words(v_ev.amount_gross_cents), private.tdc_rand_words(v_top.pay_cents);
	end if;

	perform private.tdc_land_top_up(v_top.id, 'payfast', auth.uid());

	select coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), nullif(trim(p.display_name), ''), 'A player') into v_who
	from public.tbl_players p where p.id = v_top.player_id;
	insert into public.tbl_payment_events
		(provider, body, fields, source, reference, provider_payment_id, payment_status,
		 amount_gross_cents, amount_fee_cents, amount_net_cents, top_up_id, connection_id,
		 checks, outcome, outcome_words, decided_at)
	values
		(v_ev.provider, v_ev.body, v_ev.fields, '{}'::jsonb, v_ev.reference, v_ev.provider_payment_id, v_ev.payment_status,
		 v_ev.amount_gross_cents, v_ev.amount_fee_cents, v_ev.amount_net_cents, v_top.id, v_acct.id,
		 '{"history": true, "by_hand": true}'::jsonb, 'landed',
		 format('%s credits landed for %s by hand, from PayFast''s history (%s, PayFast %s).',
			v_top.credits, v_who, private.tdc_rand_words(v_top.pay_cents), v_ev.provider_payment_id), now());

	return private.tdc_payment_account_json(v_acct);
end;
$$;

revoke execute on function public.tdc_payment_history_due() from public, anon;
revoke execute on function public.tdc_payment_history_claim() from public, anon, authenticated;
revoke execute on function public.tdc_payment_history_save(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.tdc_land_missed_payment(uuid) from public, anon;
grant execute on function public.tdc_payment_history_due() to authenticated;
grant execute on function public.tdc_payment_history_claim() to service_role;
grant execute on function public.tdc_payment_history_save(uuid, jsonb) to service_role;
grant execute on function public.tdc_land_missed_payment(uuid) to authenticated;
