-- Competitions redesign, step 2: the links from today's tables to the new
-- ones (UV, 3 Dec 2026). docs/design/competitions.md §3.8 and §3.9.
--
-- Every column here is added empty and nullable, and nothing writes it yet.
-- Step 3 fills them for every row, then makes the match's sides, side size
-- and play required; step 7 drops the columns they replace
-- (home_player_id, home_team_id, tournament_id and the rest).
--
--   tbl_matches            home_entity_id, away_entity_id: who plays, a solo
--                          entity, a pair or a team. side_size and play,
--                          frozen from the competition (Q4). competition_id
--                          and stage_id, written once at creation and never
--                          changed; a social match has neither.
--   tbl_competition_roles  competition_id, for a league's roles and a
--                          tournament's alike. Unique per competition,
--                          player and role, which league roles never were
--                          (checked 3 Dec: no row breaks it).
--   tbl_notifications      competition_id, so a league notification names its
--                          competition too (A11).
--   tbl_deleted_matches    home_entity_id, away_entity_id, for the player ids
--                          and the arrays (A28).
--
-- All four tables already grant select to signed-in users at table level,
-- so the new columns read as the old ones do, under the same policies.

-- ── Matches ──
alter table public.tbl_matches
	add column home_entity_id uuid references public.tbl_entities (id) on delete restrict,
	add column away_entity_id uuid references public.tbl_entities (id) on delete restrict,
	add column side_size      smallint
		constraint tbl_matches_side_size_check check (side_size between 1 and 10),
	add column play           text
		constraint tbl_matches_play_check check (play in ('singles', 'together', 'frame_by_frame')),
	add column competition_id uuid references public.tbl_competitions (id) on delete set null,
	add column stage_id       uuid references public.tbl_stages (id) on delete set null,
	add constraint tbl_matches_entities_differ check (home_entity_id <> away_entity_id),
	-- The same rule as the competition's (20261203083444).
	add constraint tbl_matches_play_fits_side check (
		play is null or side_size is null or (
			(play = 'singles') = (side_size = 1)
			and (play <> 'together' or side_size between 2 and 4)
		)
	),
	-- A match's stage is in its competition.
	add constraint tbl_matches_stage_in_competition foreign key (stage_id, competition_id)
		references public.tbl_stages (id, competition_id) on delete set null (stage_id);

create index tbl_matches_home_entity_idx on public.tbl_matches (home_entity_id);
create index tbl_matches_away_entity_idx on public.tbl_matches (away_entity_id);
create index tbl_matches_competition_idx on public.tbl_matches (competition_id);
create index tbl_matches_stage_idx       on public.tbl_matches (stage_id);

comment on column public.tbl_matches.home_entity_id is
	'Who plays at home: a solo entity, a pair or a team (docs/design/competitions.md §3.9). Replaces home_side_kind, home_player_id and home_team_id.';
comment on column public.tbl_matches.away_entity_id is
	'Who plays away. Replaces away_side_kind, away_player_id and away_team_id.';
comment on column public.tbl_matches.side_size is
	'Players a side, frozen from the competition at creation (a social match: 1).';
comment on column public.tbl_matches.play is
	'How a frame is made, frozen from the competition at creation: singles, together or frame_by_frame.';
comment on column public.tbl_matches.competition_id is
	'Its competition, written once at creation and never changed. A social match has none. Replaces tournament_id.';
comment on column public.tbl_matches.stage_id is
	'Its stage, written once at creation and never changed. A match off the draw has a stage and no fixture.';

-- ── Officials ──
alter table public.tbl_competition_roles
	add column competition_id uuid references public.tbl_competitions (id) on delete cascade,
	add constraint tbl_competition_roles_once_per_competition unique (competition_id, player_id, role);

comment on column public.tbl_competition_roles.competition_id is
	'The competition, a league season or a tournament alike (docs/design/competitions.md §3.8). Replaces tournament_id and league_season_id.';

-- ── Notifications ──
alter table public.tbl_notifications
	add column competition_id uuid references public.tbl_competitions (id) on delete cascade;

create index tbl_notifications_competition_idx on public.tbl_notifications (competition_id);

comment on column public.tbl_notifications.competition_id is
	'The competition it is about, a league''s included (A11). Replaces tournament_id.';

-- ── Deleted matches ──
alter table public.tbl_deleted_matches
	add column home_entity_id uuid references public.tbl_entities (id) on delete set null,
	add column away_entity_id uuid references public.tbl_entities (id) on delete set null;

create index tbl_deleted_matches_home_entity_idx on public.tbl_deleted_matches (home_entity_id);
create index tbl_deleted_matches_away_entity_idx on public.tbl_deleted_matches (away_entity_id);

comment on column public.tbl_deleted_matches.home_entity_id is
	'Who was at home (A28). Replaces home_player_id and home_players.';
comment on column public.tbl_deleted_matches.away_entity_id is
	'Who was away (A28). Replaces away_player_id and away_players.';
