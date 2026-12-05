-- The season's own name (the tournament page's Season name card, B21;
-- docs/design/competition-page.md §8.0 c, Q5). A recurring tournament's
-- series took its first tournament's name and had no other: saving the first
-- tournament renamed it (private.tdc_put_tournament). Now a series may have a
-- name of its own, set from the page; while it has none it keeps following its
-- first tournament's name, as before.
--
--   tbl_series.name_own: the name was set on its own (tdc_set_series_name), so
--     saving the first tournament leaves it.
--   private.tdc_put_tournament: patched in one place, the series' rename on
--     the first tournament's save (text copied from the reset database, one
--     statement changed; CLAUDE.md §9).
--   tdc_set_series_name(p_competition_id, p_name): whoever runs the
--     tournament (private.tdc_can_run_tournament) names its series, 2 to 120
--     characters; empty (or null) gives the name back to the first
--     tournament's. Tournaments only: a league's series is named with the
--     league.

alter table public.tbl_series add column name_own boolean not null default false;
comment on column public.tbl_series.name_own is
	'The series'' name was set on its own (tdc_set_series_name), so its first tournament''s save no longer renames it.';

CREATE OR REPLACE FUNCTION private.tdc_put_tournament(r public.tbl_tournaments)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_series    uuid;
	v_new       boolean;
	v_stage     uuid;
	v_old_rules jsonb;
	v_rules4    jsonb;
begin
	if coalesce(r.create_matches, 'manual') <> 'manual' then
		raise exception 'TDC (Error): a tournament''s matches are started by hand, so "create matches" is manual.';
	end if;

	r.id                := coalesce(r.id, gen_random_uuid());
	r.created_at        := coalesce(r.created_at, now());
	r.format            := coalesce(r.format, 'single_elimination');
	r.status            := coalesce(r.status, 'draft');
	r.status_manual     := coalesce(r.status_manual, false);
	r.entry_fee_credits := coalesce(r.entry_fee_credits, 0);
	r.sanctioned        := coalesce(r.sanctioned, false);
	r.third_place       := coalesce(r.third_place, false);
	r.progression       := coalesce(r.progression, 'automatic');
	r.entry_mode        := coalesce(r.entry_mode, 'td_only');
	r.paid_confirms     := coalesce(r.paid_confirms, false);
	r.is_listed         := coalesce(r.is_listed, false);
	r.next_match_number := coalesce(r.next_match_number, 1);
	r.is_recurring      := coalesce(r.is_recurring, false);
	r.format_options    := coalesce(r.format_options, '{}');
	r.auto_draw         := coalesce(r.auto_draw, true);
	v_series            := coalesce(r.series_id, r.id);
	v_rules4            := private.tdc_rules_v4(r.rules);
	v_new               := not exists (select 1 from public.tbl_competitions where id = r.id);
	if v_new then
		r.short_code    := coalesce(r.short_code, private.tdc_new_short_code('tournament'));
		r.short_code_by := coalesce(r.short_code_by, r.created_by);
	end if;

	-- Its series. "Recurring" is the series' (UV, 3 Dec); its name and rules
	-- are its first tournament's.
	select rules into v_old_rules from public.tbl_series where id = v_series;
	insert into public.tbl_series (id, created_at, created_by, name, called, recurring, rules)
	values (v_series, r.created_at, r.created_by, r.name, 'tournament', r.is_recurring, v_rules4)
	on conflict (id) do update set recurring = excluded.recurring
		where public.tbl_series.recurring is distinct from excluded.recurring;
	if r.id = v_series and v_old_rules is not null then
		update public.tbl_series
		set name = case when name_own then name else r.name end, rules = v_rules4, created_at = r.created_at, created_by = r.created_by
		where id = v_series
			and (name, rules, created_at, created_by) is distinct from (case when name_own then name else r.name end, v_rules4, r.created_at, r.created_by);
		if v_old_rules is distinct from v_rules4 then
			update public.tbl_competitions c
			set rules = (select coalesce(jsonb_object_agg(e.key, e.value), '{}')
				from jsonb_each((v_old_rules || c.rules) - 'version' - 'sport') e
				where v_rules4 -> e.key is distinct from e.value)
			where c.series_id = v_series and c.id <> r.id;
		end if;
	end if;

	-- Its competition: its rules are the keys that differ from its series'.
	insert into public.tbl_competitions (id, created_at, created_by, series_id, name, venue_id, status, status_manual,
		starts_on, rules, side_size, play, accounts_required, entry_mode, paid_confirms, payment_by,
		is_listed, public_shows_players, max_entries, max_reserves, captains_claim, join_requests,
		entry_fee_credits, sanctioned, picture_path, short_code, short_code_by, next_match_number)
	values (r.id, r.created_at, r.created_by, v_series, r.name, r.venue_id, r.status, r.status_manual,
		(r.starts_at at time zone 'Africa/Johannesburg')::date,
		(select coalesce(jsonb_object_agg(e.key, e.value), '{}')
			from jsonb_each(r.rules - 'team_size' - 'version') e
			where (select s.rules from public.tbl_series s where s.id = v_series) -> e.key is distinct from e.value),
		1, 'singles', false,
		case r.entry_mode when 'td_only' then 'director_only' else r.entry_mode end,
		r.paid_confirms, 'entry', r.is_listed, true, r.max_entrants, 0, false, false,
		r.entry_fee_credits, r.sanctioned, r.picture_path, r.short_code, r.short_code_by, r.next_match_number)
	on conflict (id) do update set
		created_at = excluded.created_at, created_by = excluded.created_by, series_id = excluded.series_id,
		name = excluded.name, venue_id = excluded.venue_id, status = excluded.status,
		status_manual = excluded.status_manual, starts_on = excluded.starts_on, rules = excluded.rules,
		entry_mode = excluded.entry_mode, paid_confirms = excluded.paid_confirms, is_listed = excluded.is_listed,
		max_entries = excluded.max_entries, entry_fee_credits = excluded.entry_fee_credits,
		sanctioned = excluded.sanctioned, picture_path = excluded.picture_path,
		short_code = excluded.short_code, short_code_by = excluded.short_code_by,
		next_match_number = excluded.next_match_number;

	-- Its stage, and the tables it uses.
	select id into v_stage from public.tbl_stages where competition_id = r.id and position = 1;
	if v_stage is null then
		insert into public.tbl_stages (competition_id, position, name, format, format_options, third_place,
			progression, auto_draw, starts_at, created_at, created_by)
		values (r.id, 1, r.name, r.format, r.format_options, r.third_place, r.progression, r.auto_draw,
			r.starts_at, r.created_at, r.created_by);
	else
		update public.tbl_stages
		set name = r.name, format = r.format, format_options = r.format_options, third_place = r.third_place,
			progression = r.progression, auto_draw = r.auto_draw, starts_at = r.starts_at,
			created_at = r.created_at, created_by = r.created_by
		where id = v_stage;
	end if;
	perform private.tdc_put_stage_tables(r.id, r.tables);

	if v_new then
		insert into public.tbl_posters (competition_id, generated_by, is_public, include_entrants, include_draw, snapshot)
		values (r.id, (select auth.uid()), true, true, true, '{}'::jsonb)
		on conflict (competition_id) do nothing;
		perform private.tdc_seed_tournament_standing_columns(r.id);
	end if;

	return r.id;
end;
$function$;

revoke execute on function private.tdc_put_tournament(public.tbl_tournaments) from public, anon, authenticated;

create function public.tdc_set_series_name(p_competition_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_series uuid;
	v_name   text := nullif(trim(p_name), '');
begin
	select series_id into v_series from public.tbl_competitions where id = p_competition_id;
	if v_series is null or not private.tdc_is_tournament(p_competition_id) then
		raise exception 'TDC (Error): tournament % not found.', p_competition_id;
	end if;
	if not private.tdc_can_run_tournament(p_competition_id) then
		raise exception 'Only the people running this tournament can name its season.';
	end if;
	if v_name is not null and char_length(v_name) not between 2 and 120 then
		raise exception 'A season''s name is 2 to 120 characters.';
	end if;
	-- Empty: the name follows the first tournament's again
	update public.tbl_series s
	set name = coalesce(v_name, (select c.name from public.tbl_competitions c where c.id = s.id), s.name),
		name_own = v_name is not null
	where s.id = v_series;
end;
$$;

revoke execute on function public.tdc_set_series_name(uuid, text) from public, anon;
grant execute on function public.tdc_set_series_name(uuid, text) to authenticated;
