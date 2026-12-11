-- In Testing, the venue's staff are offered Pay too (UV, 11 Dec; DECISIONS 11 Dec,
-- "Payments: in Testing, the venue's staff are offered Pay too"; docs/systems/payments.md).
--
-- PayFast refuses a merchant paying its own account, and a club owner's site login is usually the
-- PayFast account's email: UV's R10 as admin@ failed so. So while an account is in Testing, Card and
-- Instant EFT are offered to whoever may manage payments and to everyone on the venue's staff list
-- (owner, admin, staff): UV's personal account, staff at The Dive Club, pays the R10.
-- Live, Paused and Not connected are unchanged.
--
-- Replaces private.tdc_account_takes_payments (20261210131153_online_top_ups); only the Testing
-- line changes. tdc_payment_offer, tdc_start_online_top_up and tdc_online_top_up_again all ask it,
-- so they change with it. Who may manage accounts (private.tdc_can_manage_payments) is untouched.

-- Whether an account takes payments from the signed-in caller now: Live takes everybody's;
-- Testing the payments manager's and the venue's staff's (owner, admin, staff), to try it.
-- True or false, never null.
create or replace function private.tdc_account_takes_payments(p_account public.tbl_payment_connections)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce(p_account.id is not null and (
		p_account.state = 'live'
		or (p_account.state = 'testing' and (private.tdc_can_manage_payments(p_account.venue_id) or private.tdc_has_venue_role(p_account.venue_id, array['owner', 'admin', 'staff'])))
	), false);
$$;

revoke execute on function private.tdc_account_takes_payments(public.tbl_payment_connections) from public, anon, authenticated;
