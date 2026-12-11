-- Payments Stage 2, step 4: refunds to credits (docs/design/payments.md §6, "Refunds"; DECISIONS
-- 11 Dec, "Payments Stage 2: pay in one step"; docs/systems/payments.md, "Paying for a tournament").
--
--   Refund to credits: an entry or a buy-in paid on the site goes back onto the player's balance
--     at the venue it was paid at, as a ledger row of its own naming the payment it returns
--     (entry_refund or buy_in_refund, refund_of: once), and it is unpaid again (paid_at and
--     paid_ledger_id cleared). Pressed by the venue's owner or an admin, or the site owner; not by
--     whoever runs the tournament as such (UV, 11 Dec, Q4 with Q7). Asked first on the page; a
--     withdrawn player's refund is their call (Q7).
--   A cancelled tournament: every payment made on the site for it goes back as credits at once
--     (the design's "The club cancels the event"), when its status becomes cancelled, whoever
--     cancels it.
--   tdc_competition_payments says may_refund, for the page.
-- No column names a player, so private.tdc_merge_players is untouched.

-- ─── The one refunder ───

-- Under the balance's lock: the refund row, and the entry or buy-in unpaid. Answers the credits
-- returned; raises in words when there is nothing to refund.
create function private.tdc_refund_site_payment(p_kind text, p_id uuid, p_by uuid, p_reason text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_paid   uuid;
	v_row    public.tbl_credit_ledger%rowtype;
	v_refund uuid;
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
	return -v_row.amount;
end;
$$;
revoke execute on function private.tdc_refund_site_payment(text, uuid, uuid, text) from public, anon, authenticated;

-- ─── Refund to credits, pressed ───

create function public.tdc_refund_to_credits(p_kind text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_paid    uuid;
	v_row     public.tbl_credit_ledger%rowtype;
	v_credits integer;
	v_name    text;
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

	v_credits := private.tdc_refund_site_payment(p_kind, p_id, auth.uid(), 'Refunded to credits');
	select coalesce(nullif(display_name, ''), 'The player') into v_name from public.tbl_players where id = v_row.player_id;
	return jsonb_build_object('words', format('%s credits back to %s at %s.', v_credits, v_name,
		(select name from public.tbl_venues where id = v_row.venue_id)));
end;
$$;
revoke execute on function public.tdc_refund_to_credits(text, uuid) from public, anon;
grant execute on function public.tdc_refund_to_credits(text, uuid) to authenticated;

-- ─── A cancelled tournament gives everything paid on the site back ───

create function private.tdc_competition_cancelled_refunds()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_id uuid;
begin
	for v_id in
		select b.id from public.tbl_entry_buy_ins b
		join public.tbl_entries e on e.id = b.entry_id
		where e.competition_id = new.id and b.paid_ledger_id is not null
	loop
		perform private.tdc_refund_site_payment('buy_in', v_id, auth.uid(), 'Tournament cancelled');
	end loop;
	for v_id in
		select e.id from public.tbl_entries e
		where e.competition_id = new.id and e.paid_ledger_id is not null
	loop
		perform private.tdc_refund_site_payment('entry', v_id, auth.uid(), 'Tournament cancelled');
	end loop;
	return null;
end;
$$;
revoke execute on function private.tdc_competition_cancelled_refunds() from public, anon, authenticated;

create trigger tbl_competitions_cancelled_refunds
	after update of status on public.tbl_competitions
	for each row
	when (new.status = 'cancelled' and old.status is distinct from 'cancelled')
	execute function private.tdc_competition_cancelled_refunds();

-- ─── Patched ───

-- public.tdc_competition_payments (20261211115734): may_refund
create or replace function public.tdc_competition_payments(p_competition_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
			where e.competition_id = p_competition_id and b.paid_ledger_id is not null), '[]'::jsonb)
	);
end;
$$;
revoke execute on function public.tdc_competition_payments(uuid) from public, anon;
grant execute on function public.tdc_competition_payments(uuid) to authenticated;
