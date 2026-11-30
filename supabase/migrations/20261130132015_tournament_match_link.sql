-- Tournament matches cut loose from the draw keep their tournament (UV, 30
-- Nov, Stage B of "Directors can't manage fixtures by hand").
--
-- Until now a match belonged to a tournament only through
-- tbl_tournament_fixtures.match_id. Detaching (tdc_detach_fixture_match, the
-- cascade, player swaps, a walkover, double elimination's reset, redrawing
-- or clearing a draw) nulled or deleted that row, and the match lost every
-- link: about ten of Basil's Friday Super Comp (27 Nov) are like that.
--
--   tbl_matches.tournament_id   set whenever a match goes onto a fixture,
--                               kept when it comes off. Not a player: no
--                               tdc_merge_players change.
--   tbl_matches.loose_round,    the round and bracket it was in when it came
--   tbl_matches.loose_bracket   off (UV: shown greyed in that round); null
--                               while it is on a fixture.
--
-- Claude's: kept by one trigger on tbl_tournament_fixtures rather than by
-- patching each of the dozen functions that detach, so a path added later
-- keeps the link too. tdc_create_fixture_match sets match_id on its fixture,
-- so the trigger fills tournament_id in the same statement.
--
-- A loose match still does not count as the competition's for scoring,
-- publishing or the bracket (private.tdc_match_competition is unchanged):
-- that is what putting it back is for.
--
-- Also:
--   tdc_tournament_loose_matches(t)       the director's list
--   tdc_put_back_tournament_match(m, f)   onto an open fixture
--   tdc_delete_loose_tournament_match(m)  refused with frames or a score;
--                                         recorded by tdc_delete_match
--   private.tdc_can_delete_match          whoever runs the tournament may
--                                         delete its loose match (patched)
--   tdc_delete_tournament                 deletes its loose matches too
--                                         (patched)
--
-- Matches already loose are linked by a later migration, once UV has checked
-- the list (supabase/scripts/loose-tournament-matches.sql, read-only). Only
-- matches still on a fixture are linked here, which is certain.

-- ─── The columns ────────────────────────────────────────────────────────
alter table public.tbl_matches
	add column tournament_id uuid references public.tbl_tournaments (id) on delete set null,
	add column loose_round integer check (loose_round >= 1),
	add column loose_bracket text;

comment on column public.tbl_matches.tournament_id is
	'The tournament this match was made for. Set when it goes onto a tournament fixture and kept when it comes off (20261130132015). Being on a fixture is still what makes it count in the competition.';
comment on column public.tbl_matches.loose_round is
	'The round of the fixture this match came off; null while it is on one.';
comment on column public.tbl_matches.loose_bracket is
	'The bracket of the fixture this match came off; null while it is on one.';

create index tbl_matches_tournament_idx on public.tbl_matches (tournament_id) where tournament_id is not null;

-- ─── The trigger ────────────────────────────────────────────────────────
create or replace function private.tdc_tournament_match_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	-- Coming off: the round it was in, unless it is on another fixture now
	-- (a swap moves a match within the same statement's transaction).
	if tg_op in ('UPDATE', 'DELETE') and old.match_id is not null
		and (tg_op = 'DELETE' or new.match_id is distinct from old.match_id)
		and not exists (select 1 from public.tbl_tournament_fixtures where match_id = old.match_id) then
		update public.tbl_matches
		set tournament_id = coalesce(tournament_id, old.tournament_id),
			loose_round   = old.round,
			loose_bracket = old.bracket
		where id = old.match_id;
	end if;

	-- Going on: its tournament, and no longer loose.
	if tg_op in ('INSERT', 'UPDATE') and new.match_id is not null
		and (tg_op = 'INSERT' or new.match_id is distinct from old.match_id) then
		update public.tbl_matches
		set tournament_id = new.tournament_id,
			loose_round   = null,
			loose_bracket = null
		where id = new.match_id
			and (tournament_id is distinct from new.tournament_id or loose_round is not null or loose_bracket is not null);
	end if;

	return null;
end;
$$;

revoke execute on function private.tdc_tournament_match_link() from public, anon, authenticated;

create trigger tbl_tournament_fixtures_match_link
	after insert or update of match_id or delete on public.tbl_tournament_fixtures
	for each row execute function private.tdc_tournament_match_link();

-- Matches on a fixture now: certain.
update public.tbl_matches m
set tournament_id = f.tournament_id
from public.tbl_tournament_fixtures f
where f.match_id = m.id and m.tournament_id is distinct from f.tournament_id;

-- ─── The director's list ────────────────────────────────────────────────
create or replace function public.tdc_tournament_loose_matches(p_tournament_id uuid)
returns table (
	match_id uuid, loose_round integer, loose_bracket text, status text, created_at timestamptz,
	home_player_id uuid, away_player_id uuid, home_name text, away_name text,
	home_avatar text, away_avatar text, home_entrant_id uuid, away_entrant_id uuid,
	home_score integer, away_score integer, overridden boolean, frames integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
	if not coalesce(private.tdc_can_run_tournament(p_tournament_id), false) then
		raise exception 'Only the people running this tournament can see its matches off the draw.';
	end if;

	return query
	select m.id, m.loose_round, m.loose_bracket, m.status, m.created_at,
		m.home_player_id, m.away_player_id, hp.display_name, ap.display_name,
		hp.avatar_path, ap.avatar_path, he.id, ae.id,
		s.home_score, s.away_score, s.overridden,
		(select count(*)::integer from public.tbl_frames fr where fr.match_id = m.id)
	from public.tbl_matches m
	left join public.tbl_players hp on hp.id = m.home_player_id
	left join public.tbl_players ap on ap.id = m.away_player_id
	left join public.tbl_tournament_entrants he on he.tournament_id = p_tournament_id and he.player_id = m.home_player_id
	left join public.tbl_tournament_entrants ae on ae.tournament_id = p_tournament_id and ae.player_id = m.away_player_id
	cross join lateral private.tdc_match_score(m.id) s
	where m.tournament_id = p_tournament_id
		and not exists (select 1 from public.tbl_tournament_fixtures f where f.match_id = m.id)
	order by m.loose_bracket nulls last, m.loose_round nulls last, m.created_at;
end;
$$;

revoke execute on function public.tdc_tournament_loose_matches(uuid) from public, anon;
grant execute on function public.tdc_tournament_loose_matches(uuid) to authenticated;

-- ─── Putting one back ───────────────────────────────────────────────────
-- Onto a fixture of the same tournament with no match and no award, whose
-- slots are empty or already hold the match's two players, home on home.
-- An empty slot is filled from the entrant, as tdc_set_fixture fills one by
-- hand (sourced 'entrant', so an automatic advance never overwrites it).
create or replace function public.tdc_put_back_tournament_match(p_match_id uuid, p_fixture_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_m  public.tbl_matches%rowtype;
	v_f  public.tbl_tournament_fixtures%rowtype;
	v_he uuid;
	v_ae uuid;
begin
	select * into v_m from public.tbl_matches where id = p_match_id;
	if v_m.id is null then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;
	if v_m.tournament_id is null then
		raise exception 'TDC (Error): that match belongs to no tournament.';
	end if;
	if not coalesce(private.tdc_can_run_tournament(v_m.tournament_id), false) then
		raise exception 'Only the people running this tournament can put a match back on the draw.';
	end if;
	if exists (select 1 from public.tbl_tournament_fixtures where match_id = p_match_id) then
		raise exception 'That match is already on the draw.';
	end if;

	select * into v_f from public.tbl_tournament_fixtures where id = p_fixture_id for update;
	if v_f.id is null or v_f.tournament_id <> v_m.tournament_id then
		raise exception 'TDC (Error): fixture % is not in this tournament.', p_fixture_id;
	end if;
	if v_f.match_id is not null then
		raise exception 'That fixture already has a match.';
	end if;
	if v_f.advanced_entrant_id is not null then
		raise exception 'That fixture has been decided without a match. Undo that first.';
	end if;

	select id into v_he from public.tbl_tournament_entrants where tournament_id = v_m.tournament_id and player_id = v_m.home_player_id;
	select id into v_ae from public.tbl_tournament_entrants where tournament_id = v_m.tournament_id and player_id = v_m.away_player_id;
	if v_he is null or v_ae is null then
		raise exception 'A player in that match is no longer in this tournament.';
	end if;

	if v_f.home_entrant_id = v_ae and v_f.away_entrant_id = v_he then
		raise exception 'That fixture has the two players the other way round.';
	end if;
	if (v_f.home_entrant_id is not null and v_f.home_entrant_id <> v_he)
		or (v_f.away_entrant_id is not null and v_f.away_entrant_id <> v_ae) then
		raise exception 'That fixture has other players in it.';
	end if;

	update public.tbl_tournament_fixtures
	set home_entrant_id  = v_he,
		away_entrant_id  = v_ae,
		home_source_type = case when home_entrant_id is null then 'entrant' else home_source_type end,
		home_source_ref  = case when home_entrant_id is null then v_he else home_source_ref end,
		away_source_type = case when away_entrant_id is null then 'entrant' else away_source_type end,
		away_source_ref  = case when away_entrant_id is null then v_ae else away_source_ref end,
		match_id         = p_match_id
	where id = p_fixture_id;
end;
$$;

revoke execute on function public.tdc_put_back_tournament_match(uuid, uuid) from public, anon;
grant execute on function public.tdc_put_back_tournament_match(uuid, uuid) to authenticated;

-- ─── Deleting one ───────────────────────────────────────────────────────
-- Refused with frames or a score on it (UV: "refuse with frames"); otherwise
-- tdc_delete_match, which records it in tbl_deleted_matches as it always has.
create or replace function public.tdc_delete_loose_tournament_match(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_m public.tbl_matches%rowtype;
begin
	select * into v_m from public.tbl_matches where id = p_match_id;
	if v_m.id is null then
		raise exception 'TDC (Error): match % not found.', p_match_id;
	end if;
	if v_m.tournament_id is null or not coalesce(private.tdc_can_run_tournament(v_m.tournament_id), false) then
		raise exception 'Only the people running this tournament can delete its matches.';
	end if;
	if exists (select 1 from public.tbl_tournament_fixtures where match_id = p_match_id) then
		raise exception 'That match is on the draw. Take it off first.';
	end if;
	if exists (select 1 from public.tbl_frames where match_id = p_match_id)
		or exists (select 1 from public.tbl_match_result_override where match_id = p_match_id) then
		raise exception 'That match has frames or a score on it, so it is kept: it was played.';
	end if;

	perform public.tdc_delete_match(p_match_id);
end;
$$;

revoke execute on function public.tdc_delete_loose_tournament_match(uuid) from public, anon;
grant execute on function public.tdc_delete_loose_tournament_match(uuid) to authenticated;

-- ─── Who may delete (patched from 20261124142858; one branch added) ─────
CREATE OR REPLACE FUNCTION private.tdc_can_delete_match(p_match_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_m  public.tbl_matches%rowtype;
	v_t  uuid;
	v_ls uuid;
begin
	select * into v_m from public.tbl_matches where id = p_match_id;
	if v_m.id is null or coalesce(v_m.sanctioned, false) then
		return false;
	end if;

	-- The site owner, on every match, social ones too (24 Nov).
	if private.tdc_is_site_owner() then
		return true;
	end if;

	v_t := private.tdc_match_competition(p_match_id);
	if v_t is not null then
		return coalesce(private.tdc_can_run_tournament(v_t), false);
	end if;

	-- A tournament match off the draw (30 Nov): whoever runs that tournament,
	-- as well as its players below.
	if v_m.tournament_id is not null and coalesce(private.tdc_can_run_tournament(v_m.tournament_id), false) then
		return true;
	end if;

	v_ls := private.tdc_league_season_of_match(p_match_id);
	if v_ls is not null then
		return coalesce(private.tdc_can_run_league(v_ls), false);
	end if;

	return private.tdc_my_player_on_match(p_match_id) is not null;
end;
$function$;

-- ─── Deleting a tournament (patched from 20261129114518; its loose matches too) ───
CREATE OR REPLACE FUNCTION public.tdc_delete_tournament(p_tournament_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_t public.tbl_tournaments%rowtype;
	v_m uuid;
begin
	if not private.tdc_is_site_owner() then
		raise exception 'Only the site owner can delete a tournament.';
	end if;

	select * into v_t from public.tbl_tournaments where id = p_tournament_id;
	if v_t.id is null then
		raise exception 'TDC (Error): tournament % not found.', p_tournament_id;
	end if;

	if exists (
		select 1 from public.tbl_tournament_fixtures f
		join public.tbl_matches m on m.id = f.match_id
		where f.tournament_id = p_tournament_id and coalesce(m.sanctioned, false)
	) or exists (
		select 1 from public.tbl_matches m
		where m.tournament_id = p_tournament_id and coalesce(m.sanctioned, false)
	) then
		raise exception 'This tournament has matches that count towards rankings, so it cannot be deleted.';
	end if;

	for v_m in
		select f.match_id from public.tbl_tournament_fixtures f
		where f.tournament_id = p_tournament_id and f.match_id is not null
		union
		select m.id from public.tbl_matches m
		where m.tournament_id = p_tournament_id
	loop
		perform public.tdc_delete_match(v_m);
	end loop;

	delete from public.tbl_tournaments where id = p_tournament_id;
	return v_t.picture_path;
end;
$function$;
