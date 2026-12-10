-- PayFast's notice: every notice kept as it came, and what it landed (Payments Stage 1, step 2,
-- second part; 10 Dec). docs/systems/payments.md, "PayFast's notice"; docs/design/payments.md §5.
--
-- PayFast tells us a payment happened by POSTing a notice (its ITN) to the payments edge function.
-- The function saves it FIRST, as it came, before anything is checked (tdc_payment_notice_save),
-- then makes the four checks (the signature with the account's passphrase, that it came from
-- PayFast's addresses, the amount, and PayFast's own validate), then has the decision written ONCE
-- (tdc_payment_notice_decide): the request landed, or why not. A request lands only through
-- private.tdc_land_top_up (20261210131153), in the same transaction as the decision.
--
--   PayFast may send the same notice again: one PayFast payment lands once (a unique index among
--   the notices that landed); a resend is decided "repeat".
--   A second, different PayFast payment for a request already paid lands nothing (UV, 10 Dec:
--   recorded, nothing lands, the site owner is pushed; refunding it is the site owner's).
--   A notice that fails a check lands nothing and pushes the site owner (UV, 10 Dec: "me" is the
--   site owner account), as does one the function could not check (its own fault: PayFast is told
--   500 and sends it again, which is saved and decided as a new notice).
--
-- Kept five years (the privacy policy's period for payment records); nothing here changes or
-- deletes a notice once decided. No column names a player, so private.tdc_merge_players is
-- untouched: the payer's name and email are inside the body, as PayFast sent them.
--
-- Every read and write is one of the two functions, granted to the service key alone (as
-- tdc_payments_account_secret): the table has RLS on, no policies, nothing for anon or authenticated.

-- ─── 1. The notices ───
create table public.tbl_payment_events (
	id                  uuid primary key default gen_random_uuid(),
	received_at         timestamptz not null default now(),
	provider            text not null check (provider in ('payfast')),
	body                text not null check (char_length(body) <= 20000),
	fields              jsonb not null check (jsonb_typeof(fields) = 'object'),
	source              jsonb not null default '{}'::jsonb check (jsonb_typeof(source) = 'object'),
	reference           text check (char_length(reference) <= 100),
	provider_payment_id text check (char_length(provider_payment_id) <= 100),
	payment_status      text check (char_length(payment_status) <= 40),
	amount_gross_cents  integer,
	amount_fee_cents    integer,
	amount_net_cents    integer,
	top_up_id           uuid references public.tbl_credit_top_ups (id) on delete restrict,
	connection_id       uuid references public.tbl_payment_connections (id) on delete restrict,
	checks              jsonb check (checks is null or jsonb_typeof(checks) = 'object'),
	outcome             text check (outcome in ('landed', 'repeat', 'paid_twice', 'not_paid', 'failed', 'unknown', 'error')),
	outcome_words       text check (char_length(outcome_words) <= 400),
	decided_at          timestamptz,
	constraint tbl_payment_events_decided_once check (
		(outcome is null) = (decided_at is null) and (outcome is null) = (outcome_words is null) and (outcome is null) = (checks is null))
);

comment on table public.tbl_payment_events is
	'Every payment provider notice as it came (body, fields, the addresses it came from), its checks and what it landed, written once. Payments Stage 1; docs/systems/payments.md.';
comment on column public.tbl_payment_events.source is
	'The addresses the notice came from, as the request''s headers gave them (cf-connecting-ip, x-real-ip, x-forwarded-for).';
comment on column public.tbl_payment_events.reference is
	'Our m_payment_id as the provider sent it back: the top-up''s id.';
comment on column public.tbl_payment_events.checks is
	'Each check''s result, true or false, or null where it was not asked (PayFast''s validate is asked only once the others pass).';

-- One PayFast payment lands once, however often its notice comes
create unique index tbl_payment_events_landed_once on public.tbl_payment_events (provider, provider_payment_id) where outcome = 'landed';
create index tbl_payment_events_top_up_idx on public.tbl_payment_events (top_up_id) where top_up_id is not null;
create index tbl_payment_events_connection_idx on public.tbl_payment_events (connection_id, received_at);

alter table public.tbl_payment_events enable row level security;
revoke all on public.tbl_payment_events from anon, authenticated;
grant select on public.tbl_payment_events to service_role;

-- Kept as it came: inserted, then decided once by tdc_payment_notice_decide (which alone sets
-- tdc.payment_event_write), its checks, outcome, words and time; never changed again or deleted.
create function private.tdc_payment_events_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
	if tg_op = 'INSERT' then
		return new;
	end if;
	if tg_op = 'UPDATE' and current_setting('tdc.payment_event_write', true) = 'on' and old.outcome is null
	   and (to_jsonb(new) - array['checks', 'outcome', 'outcome_words', 'decided_at'])
	     = (to_jsonb(old) - array['checks', 'outcome', 'outcome_words', 'decided_at']) then
		return new;
	end if;
	raise exception 'TDC (Error): a payment notice is kept as it came: it can''t be changed or deleted.';
end;
$$;

create trigger tbl_payment_events_guard before update or delete on public.tbl_payment_events
	for each row execute function private.tdc_payment_events_guard();
create trigger tbl_payment_events_no_truncate before truncate on public.tbl_payment_events
	for each statement execute function private.tdc_payment_events_guard();

-- ─── 2. Helpers ───
-- A provider's amount ("70.00", "-1.61") as cents; null for anything else
create function private.tdc_rand_cents(p_text text)
returns integer
language sql
immutable
set search_path = ''
as $$
	select case when trim(p_text) ~ '^-?[0-9]{1,9}(\.[0-9]{1,2})?$' then round(trim(p_text)::numeric * 100)::integer end;
$$;

-- Cents as the site's owner reads them in a push: "R70", "R70.50"
create function private.tdc_rand_words(p_cents integer)
returns text
language sql
immutable
set search_path = ''
as $$
	select case when p_cents is null then 'an unknown amount'
		when p_cents % 100 = 0 then 'R' || (p_cents / 100)::text
		else 'R' || to_char(p_cents / 100.0, 'FM999999990.00') end;
$$;

-- Who is told when a notice goes wrong: whoever private.tdc_can_manage_payments lets manage the
-- venue's payments, as players. That is the site owner (The Dive Club's owners) at every venue,
-- for now (private.tdc_is_site_owner); Stage 5 widens both together.
create function private.tdc_payment_manager_players(p_venue_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
	select distinct p.id
	from public.tbl_venue_staff s
	join public.tbl_venues v on v.id = s.venue_id
	join public.tbl_players p on p.user_id = s.user_id
	where p_venue_id is not null and v.slug = 'the-dive-club' and s.role = 'owner';
$$;

revoke execute on function private.tdc_payment_events_guard() from public, anon, authenticated;
revoke execute on function private.tdc_rand_cents(text) from public, anon, authenticated;
revoke execute on function private.tdc_rand_words(integer) from public, anon, authenticated;
revoke execute on function private.tdc_payment_manager_players(uuid) from public, anon, authenticated;

-- ─── 3. Saved first, as it came ───
-- The edge function hands over the body as it came, its fields (parsed, in a JSON object) and the
-- addresses it came from. Returns the notice's id and what the edge function needs for its
-- checks: the request its reference names, and the account that request is paid into (null for
-- a reference that is no request of ours, or a request paid at the club).
create function public.tdc_payment_notice_save(p_provider text, p_body text, p_fields jsonb, p_source jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_ref text := nullif(trim(p_fields->>'m_payment_id'), '');
	v_top public.tbl_credit_top_ups%rowtype;
	v_id uuid;
begin
	if p_provider is distinct from 'payfast' then
		raise exception 'TDC (Error): unknown payment provider %.', coalesce(p_provider, 'none');
	end if;
	if p_body is null or p_fields is null or jsonb_typeof(p_fields) <> 'object' then
		raise exception 'TDC (Error): a payment notice needs its body and its fields.';
	end if;

	if v_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
		select * into v_top from public.tbl_credit_top_ups where id = v_ref::uuid;
	end if;

	insert into public.tbl_payment_events
		(provider, body, fields, source, reference, provider_payment_id, payment_status,
		 amount_gross_cents, amount_fee_cents, amount_net_cents, top_up_id, connection_id)
	values
		(p_provider, p_body, p_fields, coalesce(p_source, '{}'::jsonb), left(v_ref, 100),
		 left(nullif(trim(p_fields->>'pf_payment_id'), ''), 100), left(nullif(trim(p_fields->>'payment_status'), ''), 40),
		 private.tdc_rand_cents(p_fields->>'amount_gross'), private.tdc_rand_cents(p_fields->>'amount_fee'),
		 private.tdc_rand_cents(p_fields->>'amount_net'), v_top.id, v_top.payment_connection_id)
	returning id into v_id;

	return jsonb_build_object(
		'event_id',   v_id,
		'top_up',     case when v_top.id is null then null else jsonb_build_object(
			'id', v_top.id, 'credits', v_top.credits, 'pay_cents', v_top.pay_cents, 'status', v_top.status,
			'online', v_top.payment_connection_id is not null) end,
		'account_id', v_top.payment_connection_id);
end;
$$;

-- ─── 4. Decided once ───
-- p_checks: each check's result from the edge function ({"signature": true, "source": true, ...};
-- null where not asked). The database checks the amount itself as well. p_error: the edge
-- function's own fault, in words, where it could not check the notice at all.
-- Returns { outcome, words, push }; push is true when the site owner was told (a notification
-- row each, category admin), so the edge function asks notify-push to send it.
create function public.tdc_payment_notice_decide(p_event_id uuid, p_checks jsonb, p_error text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_ev public.tbl_payment_events%rowtype;
	v_top public.tbl_credit_top_ups%rowtype;
	v_venue uuid;
	v_who text;
	v_failed text[];
	v_outcome text;
	v_words text;
	v_title text;
	v_push boolean := false;
	v_manager uuid;
begin
	select * into v_ev from public.tbl_payment_events where id = p_event_id for update;
	if v_ev.id is null then
		raise exception 'TDC (Error): that payment notice isn''t recognised.';
	end if;
	if v_ev.outcome is not null then
		raise exception 'TDC (Error): that payment notice is already decided (%).', v_ev.outcome;
	end if;
	if p_checks is null or jsonb_typeof(p_checks) <> 'object' then
		raise exception 'TDC (Error): a payment notice is decided with its checks.';
	end if;

	-- The request, locked: two notices for it at once are decided one after the other
	if v_ev.top_up_id is not null then
		select * into v_top from public.tbl_credit_top_ups where id = v_ev.top_up_id for update;
		select coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), nullif(trim(p.display_name), ''), 'A player') into v_who
		from public.tbl_players p where p.id = v_top.player_id;
	end if;
	v_venue := coalesce(v_top.venue_id, (select id from public.tbl_venues where slug = 'the-dive-club'));

	select array_agg(key order by key) into v_failed from jsonb_each(p_checks) where value = 'false'::jsonb;
	if v_top.id is not null and v_ev.amount_gross_cents is distinct from v_top.pay_cents
	   and not ('amount' = any(coalesce(v_failed, '{}'))) then
		v_failed := array_append(coalesce(v_failed, '{}'), 'amount');
	end if;

	if p_error is not null then
		v_outcome := 'error';
		v_title := 'Payment notice not checked';
		v_words := format('A PayFast notice could not be checked: %s. Nothing landed; PayFast sends it again.', left(p_error, 200));
		v_push := true;
	elsif v_top.id is null or v_top.payment_connection_id is null then
		v_outcome := 'unknown';
		v_title := 'Unknown payment notice';
		v_words := case when v_top.id is null
			then format('PayFast sent a notice for a payment this site doesn''t know (reference %s, %s). Nothing landed.',
				coalesce(left(v_ev.reference, 40), 'none'), private.tdc_rand_words(v_ev.amount_gross_cents))
			else format('PayFast sent a notice for top-up %s, which is paid at the club, not online (%s). Nothing landed.',
				v_top.code, private.tdc_rand_words(v_ev.amount_gross_cents)) end;
		-- Only when it came from PayFast's own addresses: anybody can post to the address
		v_push := coalesce(p_checks->>'source', '') = 'true';
	elsif cardinality(v_failed) > 0 then
		v_outcome := 'failed';
		v_title := 'Payment notice failed';
		v_words := format('A PayFast notice for %s''s %s (top-up %s) failed its checks: %s. Nothing landed.',
			v_who, private.tdc_rand_words(v_top.pay_cents), v_top.code, array_to_string(v_failed, ', '));
		v_push := true;
	elsif upper(coalesce(v_ev.payment_status, '')) <> 'COMPLETE' then
		v_outcome := 'not_paid';
		v_words := format('PayFast says %s for %s''s %s (top-up %s): nothing to land.',
			coalesce(lower(v_ev.payment_status), 'nothing'), v_who, private.tdc_rand_words(v_top.pay_cents), v_top.code);
	elsif v_ev.provider_payment_id is null then
		v_outcome := 'failed';
		v_title := 'Payment notice failed';
		v_words := format('A PayFast notice for %s''s %s (top-up %s) has no PayFast payment id. Nothing landed.',
			v_who, private.tdc_rand_words(v_top.pay_cents), v_top.code);
		v_push := true;
	elsif exists (select 1 from public.tbl_payment_events e
			where e.provider = v_ev.provider and e.provider_payment_id = v_ev.provider_payment_id and e.outcome = 'landed') then
		v_outcome := 'repeat';
		v_words := format('PayFast sent its notice for payment %s again; it landed once.', v_ev.provider_payment_id);
	elsif v_top.status = 'paid' then
		v_outcome := 'paid_twice';
		v_title := 'Paid twice';
		v_words := format('%s paid %s again for top-up %s (PayFast %s). Nothing landed the second time: refund it in PayFast, or add the credits by hand.',
			v_who, private.tdc_rand_words(v_top.pay_cents), v_top.code, v_ev.provider_payment_id);
		v_push := true;
	elsif v_top.status <> 'waiting' then
		v_outcome := 'failed';
		v_title := 'Payment notice failed';
		v_words := format('PayFast says %s paid %s for top-up %s, which is %s. Nothing landed.',
			v_who, private.tdc_rand_words(v_top.pay_cents), v_top.code, v_top.status);
		v_push := true;
	else
		perform private.tdc_land_top_up(v_top.id, 'payfast', null);
		v_outcome := 'landed';
		v_words := format('%s credits landed for %s (%s, PayFast %s).',
			v_top.credits, v_who, private.tdc_rand_words(v_top.pay_cents), v_ev.provider_payment_id);
	end if;

	perform set_config('tdc.payment_event_write', 'on', true);
	update public.tbl_payment_events
	set checks = p_checks, outcome = v_outcome, outcome_words = left(v_words, 400), decided_at = now()
	where id = v_ev.id;
	perform set_config('tdc.payment_event_write', 'off', true);

	if v_push then
		for v_manager in select m from private.tdc_payment_manager_players(v_venue) m loop
			perform private.tdc_notify(v_manager, 'admin', 'payment_' || v_outcome, v_title, left(v_words, 400),
				'/venues/?v=' || v_venue::text);
		end loop;
	end if;

	return jsonb_build_object('outcome', v_outcome, 'words', v_words, 'push', v_push);
end;
$$;

revoke execute on function public.tdc_payment_notice_save(text, text, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.tdc_payment_notice_decide(uuid, jsonb, text)      from public, anon, authenticated;
grant execute on function public.tdc_payment_notice_save(text, text, jsonb, jsonb) to service_role;
grant execute on function public.tdc_payment_notice_decide(uuid, jsonb, text)      to service_role;
