-- The second buy-in (a club owner's request, via UV, 28 Nov; designed in
-- docs/design/tournament-formats.md §8; docs/systems/tournaments.md, "The
-- second buy-in").
--
-- UV: "A second buy in is into the existing tournament. We may already have
-- the ability to add someone back in downstream in a tournament as TD. We
-- just need to add it in as functionality on entrants."
--
-- Placing the player already works: the director drags their pill onto any
-- slot of the draw (tdc_swap_fixture_player), and somebody already elsewhere
-- in the draw is reported, not refused. What was missing is the record that
-- they paid to come back. So this adds only that:
--
--   tbl_tournament_buy_ins   one row per buy-in after the first entry, on the
--                            entrant (so it follows the entrant through a
--                            walk-in merge, which keeps entrant ids: no
--                            tdc_merge_players change), with its own paid time.
--   tdc_add_buy_in           Buy in again, on the Entrants row.
--   tdc_set_buy_in_paid      its Paid tick.
--   tdc_remove_buy_in        undoes one pressed by mistake.
--   tdc_tournament_buy_ins   the read for the Entrants page.
--
-- Its number (2nd, 3rd…) is counted from the order they were made, never
-- stored. No limit and no cut-off (UV accepted the default): the director
-- decides. Knockout formats only: nobody is knocked out of a round robin.
-- The fee is the tournament's entry fee; nothing is charged here (charging
-- in credits is still blocked, docs/STATUS.md §4).

create table public.tbl_tournament_buy_ins (
	id          uuid primary key default gen_random_uuid(),
	entrant_id  uuid not null references public.tbl_tournament_entrants (id) on delete cascade,
	paid_at     timestamptz,
	created_at  timestamptz not null default clock_timestamp(),
	created_by  uuid default auth.uid() references auth.users (id) on delete set null
);
create index tbl_tournament_buy_ins_entrant on public.tbl_tournament_buy_ins (entrant_id);
comment on table public.tbl_tournament_buy_ins is
	'A buy-in after the first entry (the second buy-in, 28 Nov). Its number is counted from created_at, never stored. Written and read only through the tdc_ functions: payment is the director''s view, as on tbl_tournament_entrants.';

alter table public.tbl_tournament_buy_ins enable row level security;
-- No policy and no grant: nobody reads or writes it from the API directly.
revoke all on public.tbl_tournament_buy_ins from public, anon, authenticated;

-- Buy in again. Refused only for a format nobody can be knocked out of.
create function public.tdc_add_buy_in(p_entrant_id uuid, p_paid boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_tournament uuid;
	v_format     text;
	v_id         uuid;
begin
	select e.tournament_id, t.format into v_tournament, v_format
	from public.tbl_tournament_entrants e
	join public.tbl_tournaments t on t.id = e.tournament_id
	where e.id = p_entrant_id;

	if v_tournament is null then
		raise exception 'TDC (Error): entrant % not found.', p_entrant_id;
	end if;

	if not private.tdc_can_run_tournament(v_tournament) then
		raise exception 'Only the people running this tournament can record a buy-in.';
	end if;

	if v_format = 'round_robin' then
		raise exception 'A second buy-in is for knockout formats: nobody is knocked out of a round robin.';
	end if;

	insert into public.tbl_tournament_buy_ins (entrant_id, paid_at)
	values (p_entrant_id, case when coalesce(p_paid, false) then now() end)
	returning id into v_id;
	return v_id;
end;
$$;
revoke execute on function public.tdc_add_buy_in(uuid, boolean) from public, anon;
grant execute on function public.tdc_add_buy_in(uuid, boolean) to authenticated;
comment on function public.tdc_add_buy_in(uuid, boolean) is
	'Buy in again: records another buy-in for an entrant (the second buy-in, 28 Nov). Whoever runs the tournament; knockout formats only. Placing them on the draw is the draw''s own controls.';

create function public.tdc_set_buy_in_paid(p_buy_in_id uuid, p_paid boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_tournament uuid;
begin
	select e.tournament_id into v_tournament
	from public.tbl_tournament_buy_ins b
	join public.tbl_tournament_entrants e on e.id = b.entrant_id
	where b.id = p_buy_in_id;

	if v_tournament is null then
		raise exception 'TDC (Error): buy-in % not found.', p_buy_in_id;
	end if;

	if not private.tdc_can_run_tournament(v_tournament) then
		raise exception 'Only the people running this tournament can mark a buy-in paid.';
	end if;

	-- As tdc_set_entrant's paid_at: ticking again keeps the first time.
	update public.tbl_tournament_buy_ins
	set paid_at = case when p_paid then coalesce(paid_at, now()) end
	where id = p_buy_in_id;
end;
$$;
revoke execute on function public.tdc_set_buy_in_paid(uuid, boolean) from public, anon;
grant execute on function public.tdc_set_buy_in_paid(uuid, boolean) to authenticated;
comment on function public.tdc_set_buy_in_paid(uuid, boolean) is
	'Ticks or unticks a buy-in''s Paid, keeping the first time it was ticked. Whoever runs the tournament.';

create function public.tdc_remove_buy_in(p_buy_in_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_tournament uuid;
begin
	select e.tournament_id into v_tournament
	from public.tbl_tournament_buy_ins b
	join public.tbl_tournament_entrants e on e.id = b.entrant_id
	where b.id = p_buy_in_id;

	if v_tournament is null then
		raise exception 'TDC (Error): buy-in % not found.', p_buy_in_id;
	end if;

	if not private.tdc_can_run_tournament(v_tournament) then
		raise exception 'Only the people running this tournament can remove a buy-in.';
	end if;

	delete from public.tbl_tournament_buy_ins where id = p_buy_in_id;
end;
$$;
revoke execute on function public.tdc_remove_buy_in(uuid) from public, anon;
grant execute on function public.tdc_remove_buy_in(uuid) to authenticated;
comment on function public.tdc_remove_buy_in(uuid) is
	'Removes a buy-in pressed by mistake. Whoever runs the tournament. The draw is not touched.';

-- Every buy-in of a tournament, for the Entrants page: the director's view,
-- so gated as tdc_tournament_entrants is (nothing to anybody else).
create function public.tdc_tournament_buy_ins(p_tournament_id uuid)
returns table (buy_in_id uuid, entrant_id uuid, number integer, paid_at timestamptz, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
	select b.id, b.entrant_id,
		-- The first entry is 1, so the first buy-in after it is the 2nd.
		(1 + row_number() over (partition by b.entrant_id order by b.created_at, b.id))::integer,
		b.paid_at, b.created_at
	from public.tbl_tournament_buy_ins b
	join public.tbl_tournament_entrants e on e.id = b.entrant_id
	where e.tournament_id = p_tournament_id
		and private.tdc_can_run_tournament(p_tournament_id)
	order by b.entrant_id, b.created_at, b.id;
$$;
revoke execute on function public.tdc_tournament_buy_ins(uuid) from public, anon;
grant execute on function public.tdc_tournament_buy_ins(uuid) to authenticated;
comment on function public.tdc_tournament_buy_ins(uuid) is
	'Every buy-in of a tournament with its number (2 for the second) and paid time. Only whoever runs it; nothing to anybody else.';
