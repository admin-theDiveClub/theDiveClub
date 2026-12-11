-- PM9, step 1: Pay and the cancel refund follow the tournament's status as it reads, not its column
-- (STATUS PM9; docs/systems/tournaments.md, "Tournament status": read it through
-- private.tdc_tournament_status, never off the column).
--
-- Cancelled, then set back to Automatic, a tournament reads Open while its status column still says
-- cancelled (Automatic hands the status back to the count and leaves the column as it was). So:
--   private.tdc_thing_to_pay read the column, and refused Pay with "This tournament was cancelled."
--     It now asks private.tdc_tournament_status (Cancelled and Finished alike).
--   The cancel refund (tbl_competitions_cancelled_refunds, 20261211123314) fired only when the column
--     changed to cancelled, so cancelling again (only status_manual changes) refunded nobody. It now
--     fires whenever the tournament becomes Cancelled by hand: cancelled and set by hand now, and not
--     both before. Its function is unchanged.

-- private.tdc_thing_to_pay (20261211115734, its only definition): the status in force
create or replace function private.tdc_thing_to_pay(p_kind text, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
begin
	if p_kind = 'entry' then
		select * into v_entry from public.tbl_entries where id = p_id;
		v_paid_at := v_entry.paid_at;
		v_site := v_entry.paid_ledger_id is not null;
	elsif p_kind = 'buy_in' then
		select * into v_buy_in from public.tbl_entry_buy_ins where id = p_id;
		select * into v_entry from public.tbl_entries where id = v_buy_in.entry_id;
		v_paid_at := v_buy_in.paid_at;
		v_site := v_buy_in.paid_ledger_id is not null;
	end if;
	if v_entry.id is null then
		return jsonb_build_object('why_not', 'TDC (Error): that is not something to pay.');
	end if;
	select * into v_c from public.tbl_competitions where id = v_entry.competition_id;
	-- The status in force, never the column (PM9): set back to Automatic, the column still says cancelled
	v_status := private.tdc_tournament_status(v_c.id);
	select solo_player_id into v_solo from public.tbl_entities where id = v_entry.entity_id;
	select * into v_venue from public.tbl_venues where id = private.tdc_competition_pay_venue(v_c.id);

	if p_kind = 'entry' and v_entry.status = 'interested' and v_c.max_entries is not null then
		select count(*) into v_count from public.tbl_entries
		where competition_id = v_c.id and status = 'confirmed';
		v_full := v_count >= v_c.max_entries;
	end if;

	v_why := case
		when not private.tdc_is_tournament(v_c.id) then 'A league''s fees are paid to whoever runs it, for now.'
		when v_solo is null then 'A team''s entry is marked paid by whoever runs it, for now.'
		when v_status = 'cancelled' then 'This tournament was cancelled.'
		when v_status = 'complete' then 'This tournament has finished.'
		when v_paid_at is not null then 'Already paid.'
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
		'fee',            v_c.entry_fee_credits,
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
$$;
revoke execute on function private.tdc_thing_to_pay(text, uuid) from public, anon, authenticated;

-- ─── The cancel refund: whenever it becomes Cancelled by hand ───

drop trigger tbl_competitions_cancelled_refunds on public.tbl_competitions;
create trigger tbl_competitions_cancelled_refunds
	after update of status, status_manual on public.tbl_competitions
	for each row
	when (new.status = 'cancelled' and new.status_manual
		and not (old.status is not distinct from 'cancelled' and old.status_manual))
	execute function private.tdc_competition_cancelled_refunds();
