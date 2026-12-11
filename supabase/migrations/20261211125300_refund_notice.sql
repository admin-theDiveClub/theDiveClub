-- Payments Stage 2: the player is told of a refund to credits (UV, 11 Dec: "Yes" to a notification
-- such as "50 credits back for Summer Singles"; docs/systems/payments.md, "Paying for a tournament").
-- The one refunder (20261211123314) writes the notice, so a refund pressed by the venue's owner or
-- an admin and a cancelled tournament's refunds both send it: category tournament (the player's
-- Tournaments switch governs the push), kind entry_refunded or buy_in_refunded, linked to the
-- tournament. Not to whoever pressed it, if it is the player themselves (tdc_notify).

-- private.tdc_refund_site_payment (20261211123314): the notice
create or replace function private.tdc_refund_site_payment(p_kind text, p_id uuid, p_by uuid, p_reason text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_paid   uuid;
	v_row    public.tbl_credit_ledger%rowtype;
	v_refund uuid;
	v_comp   public.tbl_competitions%rowtype;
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
	select * into v_row from public.tbl_credit_ledger where id = v_paid;

	perform pg_advisory_xact_lock(hashtextextended(v_row.venue_id::text || ':' || v_row.player_id::text, 0));
	v_refund := gen_random_uuid();
	insert into public.tbl_credit_ledger (id, venue_id, player_id, amount, entry_type, reason, created_by, idempotency_key, entry_id, buy_in_id, refund_of)
	values (v_refund, v_row.venue_id, v_row.player_id, -v_row.amount, p_kind || '_refund', left(p_reason, 200), p_by,
		p_kind || '_refund:' || v_row.id, v_row.entry_id, v_row.buy_in_id, v_row.id);

	if p_kind = 'entry' then
		update public.tbl_entries set paid_at = null, paid_ledger_id = null where id = p_id;
	else
		update public.tbl_entry_buy_ins set paid_at = null, paid_ledger_id = null where id = p_id;
	end if;
	-- The player is told (UV, 11 Dec): "50 credits back for Summer Singles"
	select c.* into v_comp from public.tbl_entries e
	join public.tbl_competitions c on c.id = e.competition_id
	where e.id = coalesce(v_row.entry_id, (select b.entry_id from public.tbl_entry_buy_ins b where b.id = v_row.buy_in_id));
	perform private.tdc_notify(
		v_row.player_id, 'tournament', p_kind || '_refunded',
		left(format('%s credits back for %s', -v_row.amount, v_comp.name), 120),
		case when p_reason = 'Tournament cancelled'
			then format('It was cancelled. They are on your balance at %s.', (select name from public.tbl_venues where id = v_row.venue_id))
			else format('Your %s was refunded to your balance at %s.', case when p_kind = 'entry' then 'entry' else 'buy-in' end,
				(select name from public.tbl_venues where id = v_row.venue_id)) end,
		'/competition/?c=' || v_comp.id, null, v_comp.id, private.tdc_me());
	return -v_row.amount;
end;
$$;
revoke execute on function private.tdc_refund_site_payment(text, uuid, uuid, text) from public, anon, authenticated;
