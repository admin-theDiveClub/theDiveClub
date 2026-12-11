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
--   { id, received_at, outcome, words, provider_payment_id, amount_cents, landed }
--   landed: a missed payment's PayFast payment has landed since (by Land, or by its notice)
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
				'landed',              n.landed
			) order by n.waiting desc, n.received_at desc)
			from (
				select e.*, l.landed,
					e.outcome = 'missed' and e.top_up_id is not null and not l.landed as waiting
				from public.tbl_payment_events e
				cross join lateral (select exists (
					select 1 from public.tbl_payment_events x
					where x.provider = e.provider and x.provider_payment_id = e.provider_payment_id and x.outcome = 'landed'
				) as landed) l
				where (e.connection_id = p_row.id
						or (e.connection_id is null and p_row.merchant_id is not null and e.fields->>'merchant_id' = p_row.merchant_id))
					and (e.outcome in ('failed', 'error', 'paid_twice', 'missed')
						or (e.outcome = 'unknown' and e.checks->>'source' = 'true'))
					and (e.received_at > now() - interval '30 days'
						or (e.outcome = 'missed' and e.top_up_id is not null and not l.landed))
				order by waiting desc, e.received_at desc
				limit 20
			) n
		), '[]'::jsonb)
	);
$function$;
