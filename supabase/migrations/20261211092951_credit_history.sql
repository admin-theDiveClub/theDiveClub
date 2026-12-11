-- A player's credits history (UV, 11 Dec, after his live R10: "I should be seeing the payments that
-- were successful too"; docs/design/payments.md §10, brought forward from Stage 3; DECISIONS 11 Dec,
-- "The credits history, brought forward"; docs/systems/foundations.md, "Buying credits").
--
-- Account card › Credits and orders lists every credit in and out at a venue, newest first, with
-- what it was for. One read, nothing written: the ledger is already the one record of who holds
-- what (RLS already lets a player read their own rows); this adds what each row was for.
--
--   tdc_my_credit_history(venue, before)  the signed-in player's ledger rows at the venue, 20 at a
--     time, newest first. before: the id of the last row shown, for the next 20 (keyset, so a row
--     landing meanwhile never repeats or skips one). Answers { rows, more }. Each row:
--       id, at, amount (+ in, − out), kind (the ledger's entry_type),
--       reason   a staff change's reason, a refund's ("Not collected in time"); shown to the player
--                (UV, 11 Dec: "+20 · Added by staff: <reason>")
--       top_up   for a top-up: { code, method } (cash, card or payfast)
--       order    for an order or its refund: { id, label } (the order's B2)
--   A kind added later (Stage 2's entry fees) comes through with its kind and amount; the page
--   words it then.

create function public.tdc_my_credit_history(p_venue_id uuid, p_before uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_player_id uuid := private.tdc_my_player_id();
	v_at        timestamptz;
	v_rows      jsonb;
begin
	if v_player_id is null then
		return jsonb_build_object('rows', '[]'::jsonb, 'more', false);
	end if;

	if p_before is not null then
		select l.created_at into v_at
		from public.tbl_credit_ledger l
		where l.id = p_before and l.player_id = v_player_id and l.venue_id = p_venue_id;
		if v_at is null then
			raise exception 'TDC (Error): that history row isn''t one of yours.';
		end if;
	end if;

	select coalesce(jsonb_agg(r.row order by r.created_at desc, r.id desc), '[]'::jsonb) into v_rows
	from (
		select l.created_at, l.id, jsonb_build_object(
			'id',     l.id,
			'at',     l.created_at,
			'amount', l.amount,
			'kind',   l.entry_type,
			'reason', l.reason,
			'top_up', case when t.id is null then null else jsonb_build_object('code', t.code, 'method', t.paid_method) end,
			'order',  case when o.id is null then null else jsonb_build_object(
				'id', o.id, 'label', chr(64 + extract(isodow from o.order_day)::integer) || o.order_number) end
		) as row
		from public.tbl_credit_ledger l
		left join public.tbl_credit_top_ups t on t.id = l.top_up_id
		left join public.tbl_shop_orders o on o.id = l.order_id
		where l.venue_id = p_venue_id and l.player_id = v_player_id
			and (v_at is null or (l.created_at, l.id) < (v_at, p_before))
		order by l.created_at desc, l.id desc
		limit 21
	) r;

	-- 21 read: a 21st means there is more
	return jsonb_build_object(
		'rows', case when jsonb_array_length(v_rows) > 20 then v_rows - 20 else v_rows end,
		'more', jsonb_array_length(v_rows) > 20
	);
end;
$$;

revoke execute on function public.tdc_my_credit_history(uuid, uuid) from public, anon;
grant execute on function public.tdc_my_credit_history(uuid, uuid) to authenticated;
