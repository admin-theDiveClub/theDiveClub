-- BC Demo (UV, 2 Dec): a rehearsal of tonight's scotch doubles teams on the
-- demo tournament UV has filled but not started.
--
-- UV's own entry (seed 2) becomes the team "UV & YN": a walk-in record, as
-- tonight's teams will be, linked to UV's personal account and the owner
-- account (YN) so both may score its matches (tbl_tournament_entrant_scorers,
-- 20261202062256). The entrant row keeps its id, seed and place in the draw;
-- only its player changes. Only a status change re-makes a draw
-- (private.tdc_entrants_follow_draw), so nothing else moves.
--
-- Does nothing where the entry is missing or no longer UV's (the local copy,
-- or a second run), or once its match has been made: a match takes its sides
-- from the entrants when it is created.

do $$
declare
	v_t constant uuid := '077ad2d3-d127-4817-a574-508764b65854';
	v_ent constant uuid := '9d406a01-a0fb-4d23-aa12-eace10698561';
	v_uv constant uuid := 'aa123efa-e5af-427e-b993-c5fa91fae4e8';
	v_yn constant uuid := 'c2893aaa-0f21-4ff3-8e36-52890be944d9';
	v_team uuid;
begin
	if not exists (
		select 1 from public.tbl_tournament_entrants
		where id = v_ent and tournament_id = v_t and player_id = v_uv
	) then
		return;
	end if;
	if exists (
		select 1 from public.tbl_tournament_fixtures
		where tournament_id = v_t and match_id is not null
			and v_ent in (home_entrant_id, away_entrant_id)
	) then
		return;
	end if;

	insert into public.tbl_players (display_name, player_type, created_by)
	values ('UV & YN', 'walk_in', (select user_id from public.tbl_players where id = v_yn))
	returning id into v_team;

	update public.tbl_tournament_entrants set player_id = v_team where id = v_ent;

	insert into public.tbl_tournament_entrant_scorers (entrant_id, player_id)
	values (v_ent, v_uv), (v_ent, v_yn);
end;
$$;
