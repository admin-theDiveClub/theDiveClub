-- Championships (UV, 18 Dec: "Just build it into the db for now"; the pages later).
-- A named parent holding events that may or may not be related, so their
-- winners can be read by category and year:
--
--   championship ─< series ─< competition
--   SABF Nationals   Men's     2026
--
--   tbl_championships              the parent: a name
--   tbl_series.championship_id     a series under one, or none
--   tbl_series.category            men, ladies, seniors, masters, juniors, open, or none
--
--   private.tdc_series_categories()        the categories, in their order: the one list
--   private.tdc_can_run_championship(id)   who may change one: the site owner, for now
--   tdc_create_championship, tdc_set_championship_name, tdc_delete_championship
--   tdc_set_series_championship, tdc_set_series_category
--   tdc_championships()                     the list
--   tdc_championship_view(id)               its series, each running, and who finished 1st and 2nd
--
-- Nothing is stored that can be counted: the year is the event's, the places
-- are private.tdc_tournament_places'. No player is referenced, so
-- private.tdc_merge_players is untouched.
--
-- Last, the imports already on the site that belong to one are put under it.

-- ─── The categories: one list ───
create function private.tdc_series_categories()
returns text[]
language sql
immutable
set search_path = ''
as $$
	select array['men', 'ladies', 'seniors', 'masters', 'juniors', 'open']::text[];
$$;
revoke execute on function private.tdc_series_categories() from public, anon, authenticated;

-- ─── The table ───
create table public.tbl_championships (
	id         uuid primary key default private.tdc_new_id(),
	created_at timestamptz not null default now(),
	created_by uuid references auth.users (id) on delete set null,
	name       text not null
		constraint tbl_championships_name_check check (name = btrim(name) and char_length(name) between 2 and 120)
);
comment on table public.tbl_championships is
	'A named parent of series that may or may not be related, such as a federation''s nationals.';

alter table public.tbl_championships enable row level security;
grant select, insert, update, delete on public.tbl_championships to service_role;

alter table public.tbl_series
	add column championship_id uuid references public.tbl_championships (id) on delete set null,
	add column category text
		constraint tbl_series_category_check check (category is null or category = any (private.tdc_series_categories()));
create index tbl_series_championship_id_idx on public.tbl_series (championship_id);

-- ─── Who may change one: the one place ───
-- The site owner, for now. A championship's own directors would be added here.
create function private.tdc_can_run_championship(p_championship_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce(private.tdc_is_site_owner(), false);
$$;
revoke execute on function private.tdc_can_run_championship(uuid) from public, anon, authenticated;

-- ─── Writes ───
create function public.tdc_create_championship(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_name text := btrim(coalesce(p_name, ''));
	v_id   uuid;
begin
	if not private.tdc_can_run_championship(null) then
		raise exception 'Only the site owner makes a championship.';
	end if;
	if char_length(v_name) not between 2 and 120 then
		raise exception 'A championship''s name is 2 to 120 characters.';
	end if;
	insert into public.tbl_championships (name, created_by)
	values (v_name, (select auth.uid()))
	returning id into v_id;
	return v_id;
end;
$$;

create function public.tdc_set_championship_name(p_championship_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_name text := btrim(coalesce(p_name, ''));
begin
	if not exists (select 1 from public.tbl_championships where id = p_championship_id) then
		raise exception 'TDC (Error): championship % not found.', p_championship_id;
	end if;
	if not private.tdc_can_run_championship(p_championship_id) then
		raise exception 'Only the site owner names a championship.';
	end if;
	if char_length(v_name) not between 2 and 120 then
		raise exception 'A championship''s name is 2 to 120 characters.';
	end if;
	update public.tbl_championships set name = v_name where id = p_championship_id;
end;
$$;

-- Its series and their events stay, under no championship
create function public.tdc_delete_championship(p_championship_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
	if not exists (select 1 from public.tbl_championships where id = p_championship_id) then
		raise exception 'TDC (Error): championship % not found.', p_championship_id;
	end if;
	if not private.tdc_can_run_championship(p_championship_id) then
		raise exception 'Only the site owner deletes a championship.';
	end if;
	delete from public.tbl_championships where id = p_championship_id;
end;
$$;

-- Null takes the series out of its championship
create function public.tdc_set_series_championship(p_series_id uuid, p_championship_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_was uuid;
begin
	select championship_id into v_was from public.tbl_series where id = p_series_id;
	if not found then
		raise exception 'TDC (Error): series % not found.', p_series_id;
	end if;
	if p_championship_id is not null
		and not exists (select 1 from public.tbl_championships where id = p_championship_id) then
		raise exception 'TDC (Error): championship % not found.', p_championship_id;
	end if;
	if not private.tdc_can_run_championship(coalesce(p_championship_id, v_was)) then
		raise exception 'Only the site owner puts a series in a championship.';
	end if;
	update public.tbl_series set championship_id = p_championship_id where id = p_series_id;
end;
$$;

-- Null: no category
create function public.tdc_set_series_category(p_series_id uuid, p_category text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_in uuid;
begin
	select championship_id into v_in from public.tbl_series where id = p_series_id;
	if not found then
		raise exception 'TDC (Error): series % not found.', p_series_id;
	end if;
	if not private.tdc_can_run_championship(v_in) then
		raise exception 'Only the site owner sets a series'' category.';
	end if;
	if p_category is not null and not (p_category = any (private.tdc_series_categories())) then
		raise exception 'TDC (Error): no category %. It is one of %.', p_category,
			array_to_string(private.tdc_series_categories(), ', ');
	end if;
	update public.tbl_series set category = p_category where id = p_series_id;
end;
$$;

revoke execute on function public.tdc_create_championship(text) from public, anon;
revoke execute on function public.tdc_set_championship_name(uuid, text) from public, anon;
revoke execute on function public.tdc_delete_championship(uuid) from public, anon;
revoke execute on function public.tdc_set_series_championship(uuid, uuid) from public, anon;
revoke execute on function public.tdc_set_series_category(uuid, text) from public, anon;
grant execute on function public.tdc_create_championship(text) to authenticated;
grant execute on function public.tdc_set_championship_name(uuid, text) to authenticated;
grant execute on function public.tdc_delete_championship(uuid) to authenticated;
grant execute on function public.tdc_set_series_championship(uuid, uuid) to authenticated;
grant execute on function public.tdc_set_series_category(uuid, text) to authenticated;

-- ─── Reads ───
-- Which of a championship's events a person may see: signed in, every one;
-- signed out, the listed ones, as tdc_competition_view. A league night's own
-- tournament is part of its night, never on its own.
create function private.tdc_championship_events(p_championship_id uuid)
returns setof public.tbl_competitions
language sql
stable
security definer
set search_path = ''
as $$
	select c.*
	from public.tbl_competitions c
	join public.tbl_series s on s.id = c.series_id
	where s.championship_id = p_championship_id
		and c.night_stage_id is null
		and ((select auth.uid()) is not null or c.is_listed);
$$;
revoke execute on function private.tdc_championship_events(uuid) from public, anon, authenticated;

-- Every championship with an event the person may see, by name
create function public.tdc_championships()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
	select coalesce(jsonb_agg(jsonb_build_object(
		'championship_id', ch.id,
		'name', ch.name,
		'series', (select count(*) from public.tbl_series s where s.championship_id = ch.id),
		'events', n.events
	) order by lower(ch.name)), '[]'::jsonb)
	from public.tbl_championships ch
	cross join lateral (select count(*) as events from private.tdc_championship_events(ch.id)) n
	where n.events > 0 or (select auth.uid()) is not null;
$$;

-- One championship: its series in the categories' order, each with its events
-- newest first, the year and, once a tournament's draw has settled them, who
-- finished 1st and 2nd (single players only, as the places are; a league
-- season's winner is not read yet). Signed out, only the listed events, and the
-- places only where the event shows its players to strangers, with a name and
-- a picture but no player id (as test 069 holds for every stranger's read). Null for a
-- championship that is not there, or has nothing a stranger may see.
create function public.tdc_championship_view(p_championship_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_uid uuid := (select auth.uid());
	v_ch  public.tbl_championships;
	v_out jsonb;
begin
	select * into v_ch from public.tbl_championships where id = p_championship_id;
	if v_ch.id is null then
		return null;
	end if;
	if v_uid is null and not exists (select 1 from private.tdc_championship_events(v_ch.id)) then
		return null;
	end if;

	select coalesce(jsonb_agg(jsonb_build_object(
		'series_id', s.id,
		'name', s.name,
		'called', s.called,
		'category', s.category,
		'events', coalesce((
			select jsonb_agg(jsonb_build_object(
				'competition_id', c.id,
				'name', c.name,
				'year', extract(year from coalesce(c.starts_on, c.created_at::date))::int,
				'starts_on', c.starts_on,
				'ends_on', c.ends_on,
				'status', c.status,
				'places', case
					when not private.tdc_is_tournament(c.id) then null
					when v_uid is null and not c.public_shows_players then null
					else coalesce((
						select jsonb_agg(jsonb_build_object(
							'place', pl.place,
							'name', p.display_name,
							'picture', p.avatar_path
						) || case when v_uid is not null then jsonb_build_object('player_id', p.id) else '{}'::jsonb end
						order by pl.place, p.display_name)
						from private.tdc_tournament_places(c.id) pl
						join public.tbl_players p on p.id = pl.player_id
						where pl.place <= 2), '[]'::jsonb)
				end
			) order by coalesce(c.starts_on, c.created_at::date) desc, c.created_at desc)
			from private.tdc_championship_events(v_ch.id) c
			where c.series_id = s.id), '[]'::jsonb)
	) order by array_position(private.tdc_series_categories(), s.category) nulls last, lower(s.name)), '[]'::jsonb)
	into v_out
	from public.tbl_series s
	where s.championship_id = v_ch.id
		and (v_uid is not null or exists (select 1 from private.tdc_championship_events(v_ch.id) c where c.series_id = s.id));

	return jsonb_build_object(
		'championship', jsonb_build_object('championship_id', v_ch.id, 'name', v_ch.name,
			'i_run_it', v_uid is not null and private.tdc_can_run_championship(v_ch.id)),
		'categories', to_jsonb(private.tdc_series_categories()),
		'series', v_out);
end;
$$;

revoke execute on function public.tdc_championships() from public;
revoke execute on function public.tdc_championship_view(uuid) from public;
grant execute on function public.tdc_championships() to anon, authenticated;
grant execute on function public.tdc_championship_view(uuid) to anon, authenticated;

-- ─── The imports already here ───
-- The CueScore events UV named by category (read 18 Dec): the championship is
-- the event's name, the category the start of its series' name. Nothing is
-- renamed. Where none of them are, as on a fresh local database, nothing is made.
do $$
declare
	v_name text;
	v_ch   uuid;
begin
	foreach v_name in array array['SABF Nationals', 'BSA GP Championship'] loop
		if exists (select 1 from public.tbl_competitions c
			join public.tbl_cuescore_imports i on i.competition_id = c.id
			where c.name = v_name) then
			insert into public.tbl_championships (name) values (v_name) returning id into v_ch;
			update public.tbl_series s
			set championship_id = v_ch,
				category = case
					when s.name ~* '^men' then 'men'
					when s.name ~* '^seniors' then 'seniors'
					when s.name ~* '^masters' then 'masters'
				end
			where s.id in (select c.series_id from public.tbl_competitions c
				join public.tbl_cuescore_imports i on i.competition_id = c.id
				where c.name = v_name);
		end if;
	end loop;
end;
$$;
