-- One search for players, which finds close matches when nobody matches as typed
-- (UV, 15 Dec: "Can we make that search more vague? to pick up close matches when
-- none are found exactly?"; "the search should apply everywhere. We should use one
-- modular search for all pages"; docs/ui-list.md 379; docs/systems/players.md,
-- "The player search").
--
--   1. How close a name is to what was typed.
--   2. private.tdc_find_players: the one rule. What was typed, inside a display
--      name, a first name, a surname or the two together; only when that finds
--      nobody among the people being looked through, whoever is close, closest
--      first. Typing a first name and surname together found nobody until now.
--   3. The four searches ask it. Each function is its live text with only its own
--      matching lines taken out; who may search and what comes back are unchanged.
--   4. tdc_search_players: the staff page's, which read the table itself. Every
--      signed-in user may already read these columns.

-- Spelling distance and sounds-alike, Postgres's own
create extension if not exists fuzzystrmatch with schema extensions;

-- ── 1. Close ──
-- A name's words: small letters, an apostrophe dropped (O'Brien is obrien), any
-- other mark a space
create function private.tdc_name_words(p_text text)
returns text[] language sql immutable set search_path = '' as $$
	select coalesce(array_agg(distinct left(w, 40)), '{}')
	from regexp_split_to_table(regexp_replace(lower(coalesce(p_text, '')), '[''’`]', '', 'g'), '[^[:alnum:]]+') w
	where w <> '';
$$;

-- How close a player's names are to what was typed, 0 (not) to 1. Two words are near:
-- 1 the same, 0.8 one begins the other (Jo, John), 0.6 a letter out (two in a long
-- word), 0.5 sounding the same and not far off (Mohamed, Muhammad). Long words count
-- for more. Close: two fifths of what was typed is in their names, or three fifths
-- of their display name is in what was typed (an account "Ann" for "Ann Khumalo"),
-- or the two read as one word are near ("de Wet", "Dewet"). One loop over the pairs
-- of words, as a function call a pair took ten times as long
create function private.tdc_name_closeness(p_typed text, p_display text, p_first text, p_last text)
returns numeric language plpgsql immutable set search_path = '' as $$
declare
	v_typed text[] := private.tdc_name_words(p_typed);
	v_display text[] := private.tdc_name_words(p_display);
	v_names text[] := private.tdc_name_words(concat_ws(' ', p_display, p_first, p_last));
	-- What is compared, each with a side: the typed words with the names', the display
	-- name's with the typed, then the two read as one word
	v_from text[];
	v_with text[];
	v_sum numeric;
	v_letters integer;
	v_best numeric;
	v_near numeric;
	v_score numeric[] := '{}';
	a text;
	b text;
	v_short integer;
	v_long integer;
	v_out integer;
begin
	if v_typed = '{}' then
		return 0;
	end if;
	for v_side in 1..3 loop
		v_from := case v_side when 1 then v_typed when 2 then v_display else array[left(array_to_string(regexp_split_to_array(lower(p_typed), '[^[:alnum:]]+'), ''), 80)] end;
		v_with := case v_side when 1 then v_names when 2 then v_typed else array[
			left(array_to_string(regexp_split_to_array(lower(coalesce(p_display, '')), '[^[:alnum:]]+'), ''), 80),
			left(array_to_string(regexp_split_to_array(lower(concat(p_first, p_last)), '[^[:alnum:]]+'), ''), 80)] end;
		v_sum := 0;
		v_letters := 0;
		foreach a in array v_from loop
			v_best := 0;
			foreach b in array v_with loop
				v_short := least(length(a), length(b));
				v_long := greatest(length(a), length(b));
				if a = b then
					v_near := case when a = '' then 0 else 1 end;
				elsif v_short < 2 then
					v_near := 0;
				elsif left(a, v_short) = left(b, v_short) then
					v_near := 0.8;
				else
					v_near := 0;
					-- Half the letters out, or less, is the furthest anything near can be
					v_out := extensions.levenshtein_less_equal(a, b, v_long / 2);
					if v_out <= (case when v_long >= 7 then 2 when v_long >= 4 then 1 else 0 end) then
						v_near := 0.6;
					elsif v_short >= 3 and v_out <= v_long / 2 and extensions.dmetaphone(a) <> '' and extensions.dmetaphone(a) = extensions.dmetaphone(b) then
						v_near := 0.5;
					end if;
				end if;
				v_best := greatest(v_best, v_near);
			end loop;
			v_sum := v_sum + length(a) * v_best;
			v_letters := v_letters + length(a);
		end loop;
		v_score[v_side] := coalesce(v_sum / nullif(v_letters, 0), 0);
	end loop;
	if v_score[1] >= 0.4 or v_score[2] >= 0.6 or v_score[3] > 0 then
		return round(greatest(v_score[1], v_score[2] * 0.7, v_score[3] * 0.9), 3);
	end if;
	return 0;
end $$;

-- ── 2. The one rule ──
-- p_linked: true only people with an account, false only those without, null both.
-- p_types: only these player types. p_not: somebody left out (the one searching).
-- They are the people looked through, so a walk-in's own name never hides the
-- accounts close to it. closeness is 1 for everybody matching as typed
create function private.tdc_find_players(p_query text, p_linked boolean default null, p_types text[] default null, p_not uuid default null)
returns table (player_id uuid, closeness numeric) language sql stable set search_path = '' as $$
	with typed as (
		select lower(left(regexp_replace(trim(coalesce(p_query, '')), '\s+', ' ', 'g'), 100)) as q
	), people as (
		select p.id, p.display_name, p.first_name, p.last_name
		from public.tbl_players p, typed
		where char_length(typed.q) >= 2
			and (p_linked is null or (p.user_id is not null) = p_linked)
			and (p_types is null or p.player_type = any (p_types))
			and (p_not is null or p.id <> p_not)
	), exact as (
		select p.id from people p, typed
		where strpos(lower(p.display_name), typed.q) > 0
			or strpos(lower(coalesce(p.first_name, '')), typed.q) > 0
			or strpos(lower(coalesce(p.last_name, '')), typed.q) > 0
			or strpos(lower(concat_ws(' ', trim(p.first_name), trim(p.last_name))), typed.q) > 0
	)
	select e.id, 1::numeric from exact e
	union all
	select c.id, c.closeness from (
		select p.id, private.tdc_name_closeness(typed.q, p.display_name, p.first_name, p.last_name) as closeness
		from people p, typed
		where not exists (select 1 from exact)
	) c
	where c.closeness > 0;
$$;

revoke execute on function private.tdc_name_words(text), private.tdc_name_closeness(text, text, text, text), private.tdc_find_players(text, boolean, text[], uuid) from public, anon, authenticated;

-- ── 3. The four searches ──
create or replace function public.tdc_search_referees(p_query text, p_limit integer default 20)
returns table (id uuid, display_name text, full_name text, surname text, avatar_path text)
language sql stable security definer set search_path = '' as $$
	select p.id,
		p.display_name,
		nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
		nullif(trim(p.last_name), ''),
		p.avatar_path
	from private.tdc_find_players(p_query, true) f
	join public.tbl_players p on p.id = f.player_id
	order by f.closeness desc, p.display_name
	limit greatest(1, least(coalesce(p_limit, 20), 50));
$$;

create or replace function public.tdc_search_opponents(p_query text, p_limit integer default 20)
returns table (id uuid, display_name text, full_name text, surname text, avatar_path text)
language sql stable security definer set search_path = '' as $$
	select p.id,
		p.display_name,
		nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
		nullif(trim(p.last_name), ''),
		p.avatar_path
	from private.tdc_find_players(p_query, true, null,
		(select x.id from public.tbl_players x where x.user_id = (select auth.uid()))) f
	join public.tbl_players p on p.id = f.player_id
	order by f.closeness desc, p.display_name
	limit greatest(1, least(coalesce(p_limit, 20), 50));
$$;

create or replace function public.tdc_search_league_players(p_league_season_id uuid, p_query text, p_limit integer default 20)
returns table (id uuid, display_name text, full_name text, surname text, avatar_path text, entrant_status text)
language sql stable security definer set search_path = '' as $$
	select p.id,
		p.display_name,
		nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
		nullif(trim(p.last_name), ''),
		p.avatar_path,
		coalesce(e.status, case en.status when 'confirmed' then 'active' else en.status end)
	from private.tdc_find_players(p_query, true) f
	join public.tbl_players p on p.id = f.player_id
	left join public.tbl_members e
		on e.competition_id = p_league_season_id and e.player_id = p.id
	left join (public.tbl_entries en
		join public.tbl_entities so on so.id = en.entity_id and so.kind = 'solo')
		on en.competition_id = p_league_season_id and so.solo_player_id = p.id
	where private.tdc_can_run_league(p_league_season_id)
	order by f.closeness desc, p.display_name
	limit greatest(1, least(coalesce(p_limit, 20), 50));
$$;

create or replace function public.tdc_search_entrants(p_tournament_id uuid, p_query text, p_limit integer default 20)
returns table (id uuid, display_name text, full_name text, surname text, player_type text, has_account boolean, avatar_path text, already_in boolean)
language sql stable security definer set search_path = '' as $$
	select p.id,
		p.display_name,
		nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
		nullif(trim(p.last_name), ''),
		p.player_type,
		p.user_id is not null,
		p.avatar_path,
		exists (
			select 1 from public.tbl_entries e
			join public.tbl_entities x on x.id = e.entity_id
			where e.competition_id = p_tournament_id and private.tdc_on_side(x.id, p.id)
				and private.tdc_is_tournament(e.competition_id)
		)
	from private.tdc_find_players(p_query) f
	join public.tbl_players p on p.id = f.player_id
	where private.tdc_can_run_tournament(p_tournament_id)
	-- People who can be told they are in something come first; a walk-in with
	-- a similar name is the fallback, not the first guess.
	order by (p.user_id is not null) desc, f.closeness desc, p.display_name
	limit greatest(1, least(coalesce(p_limit, 20), 50));
$$;

-- ── 4. The staff page's ──
create function public.tdc_search_players(p_query text, p_limit integer default 10, p_linked boolean default null, p_types text[] default null)
returns table (id uuid, display_name text, first_name text, last_name text, player_type text, user_id uuid, created_at timestamptz, avatar_path text)
language sql stable security definer set search_path = '' as $$
	select p.id, p.display_name, p.first_name, p.last_name, p.player_type, p.user_id, p.created_at, p.avatar_path
	from private.tdc_find_players(p_query, p_linked, p_types) f
	join public.tbl_players p on p.id = f.player_id
	where (select auth.uid()) is not null
	order by f.closeness desc, p.display_name
	limit greatest(1, least(coalesce(p_limit, 10), 50));
$$;
revoke execute on function public.tdc_search_players(text, integer, boolean, text[]) from public, anon;
grant execute on function public.tdc_search_players(text, integer, boolean, text[]) to authenticated;
