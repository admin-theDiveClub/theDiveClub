-- PM10: a cancelled tournament tells the people running it and the people on its list, and one
-- uncancelled tells its list (UV, 11 and 12 Dec; DECISIONS 11 Dec, "Cancelling a tournament: a
-- button asking its name, Uncancel, everyone told"; docs/systems/notifications.md, "A tournament
-- cancelled, and back on").
--
--   Cancelled (private.tdc_competition_cancelled_refunds, whose trigger is unchanged since
--     20261211142456): after the refunds, everyone on its Co-ordinators card is told how much went
--     back, whoever pressed it included (the one notice given no actor); then each player on the
--     list who was not refunded is told it is cancelled. A refunded player has their refund's notice.
--   Uncancelled (a trigger of its own, tbl_competitions_uncancelled): everyone on the list is told
--     it is back on; one whose payment a cancel gave back, not paid since, that they can pay again.
--
-- The page writes nothing of this: it goes out whoever cancels, and is pushed as every notice is.
-- No new column or table, so private.tdc_merge_players is untouched.

-- Who is on a tournament's list: interested or confirmed, not withdrawn; a pair's or team's players
-- each, one who withdrew from it left out.
create function private.tdc_tournament_list_players(p_competition_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
	select en.solo_player_id
	from public.tbl_entries e
	join public.tbl_entities en on en.id = e.entity_id
	where e.competition_id = p_competition_id and e.status in ('interested', 'confirmed')
		and en.solo_player_id is not null
	union
	select m.player_id
	from public.tbl_entries e
	join public.tbl_members m on m.entity_id = e.entity_id
	where e.competition_id = p_competition_id and e.status in ('interested', 'confirmed')
		and m.status is distinct from 'withdrawn';
$$;
revoke execute on function private.tdc_tournament_list_players(uuid) from public, anon, authenticated;

-- private.tdc_competition_cancelled_refunds (20261211123314): counts what it gives back, then the notices
CREATE OR REPLACE FUNCTION private.tdc_competition_cancelled_refunds()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_id uuid;
	-- What went back, and to whom (PM10)
	v_payments integer := 0;
	v_credits  integer := 0;
	v_refunded uuid[] := '{}';
	v_runs     uuid[];
	v_player   uuid;
begin
	for v_id in
		select b.id from public.tbl_entry_buy_ins b
		join public.tbl_entries e on e.id = b.entry_id
		where e.competition_id = new.id and b.paid_ledger_id is not null
	loop
		v_refunded := v_refunded || (select l.player_id from public.tbl_entry_buy_ins b
			join public.tbl_credit_ledger l on l.id = b.paid_ledger_id where b.id = v_id);
		v_credits := v_credits + private.tdc_refund_site_payment('buy_in', v_id, auth.uid(), 'Tournament cancelled');
		v_payments := v_payments + 1;
	end loop;
	for v_id in
		select e.id from public.tbl_entries e
		where e.competition_id = new.id and e.paid_ledger_id is not null
	loop
		v_refunded := v_refunded || (select l.player_id from public.tbl_entries e
			join public.tbl_credit_ledger l on l.id = e.paid_ledger_id where e.id = v_id);
		v_credits := v_credits + private.tdc_refund_site_payment('entry', v_id, auth.uid(), 'Tournament cancelled');
		v_payments := v_payments + 1;
	end loop;

	-- The notices (PM10) are a tournament's
	if not private.tdc_is_tournament(new.id) then
		return null;
	end if;

	-- Everyone on its Co-ordinators card, once each, whoever pressed it too: no actor is given, so
	-- tdc_notify leaves nobody out (UV, 11 Dec)
	select coalesce(array_agg(distinct r.player_id), '{}') into v_runs
	from public.tbl_competition_roles r where r.competition_id = new.id;
	foreach v_player in array v_runs loop
		perform private.tdc_notify(
			v_player, 'tournament', 'tournament_cancelled',
			left(new.name, 110) || ' cancelled',
			case when v_payments = 0 then 'Nothing was paid on the site, so nothing goes back.'
				else format('%s payment%s, %s credit%s, back to players',
					v_payments, case when v_payments = 1 then '' else 's' end,
					v_credits, case when v_credits = 1 then '' else 's' end) end,
			'/competition/?c=' || new.id, null, new.id, null);
	end loop;

	-- The rest of the list: not refunded, so not told by a refund's notice (UV, 12 Dec)
	for v_player in
		select p from private.tdc_tournament_list_players(new.id) p
		where p <> all (v_refunded) and p <> all (v_runs)
	loop
		perform private.tdc_notify(
			v_player, 'tournament', 'tournament_cancelled',
			left(new.name, 110) || ' cancelled', 'You were on its list.',
			'/competition/?c=' || new.id, null, new.id, private.tdc_me());
	end loop;
	return null;
end;
$function$;
revoke execute on function private.tdc_competition_cancelled_refunds() from public, anon, authenticated;

-- ─── Back on ───

create function private.tdc_competition_uncancelled()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_player uuid;
	v_again  boolean;
begin
	-- Back to Finished is not back on: nobody is told
	if not private.tdc_is_tournament(new.id) or private.tdc_tournament_status(new.id) = 'complete' then
		return null;
	end if;
	for v_player in select p from private.tdc_tournament_list_players(new.id) p loop
		-- A cancel gave their entry or a buy-in back, and it is unpaid and can be paid on the site now
		select exists (
			select 1
			from public.tbl_credit_ledger l
			left join public.tbl_entry_buy_ins b on b.id = l.buy_in_id
			join public.tbl_entries e on e.id = coalesce(b.entry_id, l.entry_id)
			cross join lateral private.tdc_thing_to_pay(
				case when l.entry_type = 'buy_in_refund' then 'buy_in' else 'entry' end,
				case when l.entry_type = 'buy_in_refund' then b.id else e.id end) t
			where l.player_id = v_player and e.competition_id = new.id
				and l.entry_type in ('entry_refund', 'buy_in_refund') and l.reason = 'Tournament cancelled'
				and not (t->>'paid')::boolean and (t->>'pay_online')::boolean
				and not (t->>'full')::boolean and t->>'why_not' is null
		) into v_again;
		perform private.tdc_notify(
			v_player, 'tournament', 'tournament_back_on',
			left(new.name, 107) || ' is back on',
			'It is no longer cancelled, and you are still on the list.'
				|| case when v_again then ' Your payment went back to your credits, so you can pay again on its page.' else '' end,
			'/competition/?c=' || new.id, null, new.id, private.tdc_me());
	end loop;
	return null;
end;
$$;
revoke execute on function private.tdc_competition_uncancelled() from public, anon, authenticated;

-- The other way round from the cancel's: it was Cancelled by hand, and no longer is
create trigger tbl_competitions_uncancelled
	after update of status, status_manual on public.tbl_competitions
	for each row
	when (old.status = 'cancelled' and old.status_manual
		and not (new.status is not distinct from 'cancelled' and new.status_manual))
	execute function private.tdc_competition_uncancelled();
