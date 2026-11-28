-- ─────────────────────────────────────────────────────────────────
-- A tournament's poster is shared by default (UV, 28 Nov)
--
-- UV: "tournament posters should be shared by default and only hidden when
-- marked by TD as hidden". Until now a tournament had no poster until its TD
-- pressed Generate, and that poster was private until they pressed Share.
--
-- Every reader already asks one question: is there a poster row for this
-- tournament, and is it shared (tdc_tournament_poster, the short links, the
-- open list, the venue page, the home cards, the tournament cards, the
-- history). So the change is in the data, not in those readers:
--   1. is_public defaults to true;
--   2. every new tournament gets its poster row the moment it is created,
--      shared, by a trigger — one place, whichever function creates it
--      (tdc_create_tournament, tdc_next_tournament, anything later);
--   3. every existing tournament without a poster is given a shared one.
--      On production, 28 Nov: 4 tournaments, 3 shared, 1 with no poster,
--      none hidden — so no TD's choice to keep one private is overridden.
--
-- Hiding is tdc_unpublish_poster, unchanged (it also takes a tournament off
-- the public list, as before). Sharing again is tdc_publish_poster with
-- p_public => true, unchanged. tdc_next_tournament still copies whether the
-- previous poster was shared, through tdc_publish_poster's upsert, so a TD's
-- hide carries forward to the next night.
--
-- The snapshot column: nothing has read it since the poster went live
-- (20261124210356_poster_live). The trigger fills it with '{}' rather than
-- building one, which would need the tournament's roles, not yet inserted
-- when the trigger fires. tdc_publish_poster still writes a full one.
-- ─────────────────────────────────────────────────────────────────

alter table public.tbl_tournament_posters
	alter column is_public set default true;

comment on column public.tbl_tournament_posters.is_public is
	'Shared by default (UV, 28 Nov). False means the TD hid the poster: only the people running the tournament can open it.';

comment on column public.tbl_tournament_posters.snapshot is
	'Not read since 20261124210356_poster_live: the poster is built when it is read. Written by tdc_publish_poster; ''{}'' for a row made by the trigger when a tournament is created.';


create function private.tdc_tournament_poster_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	-- Shared, showing everything (UV, 24 Nov: "All"), as Generate then Share did.
	insert into public.tbl_tournament_posters
		(tournament_id, generated_by, is_public, include_entrants, include_draw, snapshot)
	values
		(new.id, (select auth.uid()), true, true, true, '{}'::jsonb)
	on conflict (tournament_id) do nothing;
	return new;
end;
$$;

revoke execute on function private.tdc_tournament_poster_row() from public, anon, authenticated;

create trigger tbl_tournaments_poster_row
	after insert on public.tbl_tournaments
	for each row execute function private.tdc_tournament_poster_row();


-- Existing tournaments without a poster get a shared one.
insert into public.tbl_tournament_posters
	(tournament_id, is_public, include_entrants, include_draw, snapshot)
select t.id, true, true, true, '{}'::jsonb
from public.tbl_tournaments t
where not exists (
	select 1 from public.tbl_tournament_posters p where p.tournament_id = t.id
);
