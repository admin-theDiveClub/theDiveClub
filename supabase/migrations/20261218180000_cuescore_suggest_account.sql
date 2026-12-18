-- The CueScore import suggests the account where a name is also a walk-in's (UV,
-- 18 Dec, asked when Rick Schoenlank came in as a third record: "When a CueScore
-- name matches an account and also a walk-in, what should the import do?" -
-- "Suggest the account"). Before, a name two of ours had was nobody's, so the
-- import made a new walk-in.
--
-- Now: one of ours by that name is suggested as before; among several, the one
-- with an account is; several accounts, or several walk-ins and no account, are
-- still nobody's, a new walk-in unless the owner chooses. Still only a
-- suggestion, shown before Save.
--
-- private.tdc_cuescore_players patched from its one definition (20261218143000),
-- not retyped: the count of accounts among the names and the choice below it.

create or replace function private.tdc_cuescore_players(p_event jsonb, p_choices jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_p      jsonb;
	v_cs     bigint;
	v_linked uuid;
	v_sugg   uuid;
	v_n      integer;
	v_acc    uuid;
	v_acc_n  integer;
	v_chosen uuid;
	v_state  text;
	v_out    jsonb := '[]'::jsonb;
	v_name   text;
begin
	for v_p in select * from jsonb_array_elements(coalesce(p_event->'players', '[]'::jsonb)) loop
		v_cs := (v_p->>'id')::bigint;
		v_name := lower(regexp_replace(trim(v_p->>'name'), '\s+', ' ', 'g'));
		select c.player_id into v_linked from public.tbl_cuescore_players c where c.cuescore_id = v_cs;
		select min(p.id::text)::uuid, count(*),
			(min(p.id::text) filter (where p.user_id is not null))::uuid, count(*) filter (where p.user_id is not null)
		into v_sugg, v_n, v_acc, v_acc_n
		from public.tbl_players p
		where (lower(regexp_replace(trim(p.display_name), '\s+', ' ', 'g')) = v_name
				or lower(trim(coalesce(p.first_name, '')) || ' ' || trim(coalesce(p.last_name, ''))) = v_name)
			and not exists (select 1 from public.tbl_pro_links l where l.kind = 'player' and l.local_id = p.id);
		-- The one of ours by that name; or, among several, the one with an account
		-- (UV, 18 Dec: "Suggest the account")
		if v_acc_n = 1 then
			v_sugg := v_acc;
		elsif v_n <> 1 then
			v_sugg := null;
		end if;
		v_state := case when v_linked is not null then 'linked' when v_sugg is not null then 'suggested' else 'new' end;

		if p_choices is not null and p_choices ? (v_p->>'id') then
			v_chosen := nullif(p_choices->>(v_p->>'id'), '')::uuid;
			if v_chosen is not null and not exists (select 1 from public.tbl_players where id = v_chosen) then
				raise exception 'TDC (Error): the player chosen for % is not one of ours.', v_p->>'name';
			end if;
		else
			v_chosen := coalesce(v_linked, v_sugg);
		end if;

		v_out := v_out || jsonb_build_array(jsonb_build_object(
			'id', v_p->>'id', 'name', v_p->>'name', 'first', v_p->>'first', 'last', v_p->>'last',
			'state', v_state, 'linked', v_linked, 'suggested', v_sugg,
			'player_id', v_chosen,
			'player', (select jsonb_build_object('id', p.id, 'display_name', p.display_name, 'player_type', p.player_type,
					'has_account', p.user_id is not null)
				from public.tbl_players p where p.id = v_chosen)));
	end loop;

	if exists (
		select 1 from jsonb_array_elements(v_out) x
		where x->>'player_id' is not null
		group by x->>'player_id' having count(*) > 1
	) then
		raise exception 'One of our players is chosen for two CueScore players. Each of ours can be one of theirs in an event.';
	end if;
	return v_out;
end;
$$;
revoke execute on function private.tdc_cuescore_players(jsonb, jsonb) from public, anon, authenticated;
