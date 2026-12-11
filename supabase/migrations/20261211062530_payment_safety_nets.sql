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
