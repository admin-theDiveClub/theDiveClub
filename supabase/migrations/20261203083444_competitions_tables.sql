-- Competitions redesign, step 2: the new tables (UV, 3 Dec 2026).
--
-- One model for leagues, tournaments and team play: docs/design/competitions.md,
-- settled 3 Dec. This migration makes the tables of its §3 and nothing else.
--
--   series ─< competition ─< stage ─< fixture ──> match
--                 └─< entry ──> entity ─< member ──> player
--
-- Nothing reads or writes them yet. The old tables (tbl_leagues,
-- tbl_tournaments and the rest) are untouched and keep running every page.
-- Step 3 copies every row across, keeping every id (UV, 3 Dec: "Those are
-- real"; nothing real is deleted); step 4 moves the functions onto them;
-- step 7 drops the old tables.
--
-- The conventions of §3, for every table here:
--   - row security on and no policy: every read and write goes through a
--     tdc_ function (security definer). No grant to anon or authenticated.
--   - "who did it" columns point at auth.users, on delete set null (A23).
--   - every lookup column is indexed from the start (A12, A32).
--   - the checks of the tables they replace are carried over, with the old
--     words changed (ld_only and td_only are director_only, an entrant is an
--     entry). Notes columns are not carried (A29).
--
-- Two rules need a trigger, because they look across rows:
--   - every new player gets their lasting solo entity (§3.5), so a player
--     alone is a side like a pair or a team. Players who exist already get
--     theirs in step 3.
--   - a player is in one entry of a competition at most (§3.7): none of an
--     entry's members may be a member of another entry's entity in the same
--     competition. Checked from both sides, the entry and the member.
--
-- Left for later steps (Claude's, told to UV 3 Dec):
--   - short codes: copied by step 3, so nothing here makes one. The code
--     maker (private.tdc_new_short_code) learns the new tables with the
--     create functions in step 4. Each table's codes are unique on their
--     own, as today.
--   - the standings equation check: the 'entry' scope joins today's 'team'
--     and 'entrant' scopes. Until the one standings builder (step 5) defines
--     its variables, an entry's equation must be valid as one or the other.
--   - realtime on tbl_fixtures: with the pages, step 4.

-- ─────────────────────────────────────────────────────────────────
-- Series: the lasting identity. A league, or a recurring tournament; a
-- one-off tournament is a series of one, never shown as one (§3.1).
-- ─────────────────────────────────────────────────────────────────
create table public.tbl_series (
	id                   uuid primary key default gen_random_uuid(),
	created_at           timestamptz not null default now(),
	created_by           uuid references auth.users (id) on delete set null,
	name                 text not null
		constraint tbl_series_name_check check (char_length(trim(name)) between 2 and 120),
	called               text not null
		constraint tbl_series_called_check check (called in ('league', 'tournament')),
	recurring            boolean not null default false,
	rules                jsonb not null
		constraint tbl_series_rules_check check (jsonb_typeof(rules) = 'object'),
	picture_path         text
		constraint tbl_series_picture_path_is_own check (picture_path is null or picture_path like id::text || '/%'),
	short_code           text
		constraint tbl_series_short_code_shape check (short_code ~ '^[A-Z0-9]{2,8}$'),
	short_code_by        uuid references auth.users (id) on delete set null,
	document_path        text
		constraint tbl_series_document_path_is_own check (document_path is null or document_path ~ ('^' || id::text || '/[0-9a-f-]{36}\.pdf$')),
	show_generated_rules boolean not null default true,
	constraint tbl_series_rules_or_document check (show_generated_rules or document_path is not null)
);

create unique index tbl_series_short_code_key on public.tbl_series (short_code) where short_code is not null;

comment on table public.tbl_series is
	'A league, or a recurring tournament; a one-off tournament is a series of one (docs/design/competitions.md §3.1). Replaces tbl_leagues and tbl_tournaments.series_id; the ids are kept.';
comment on column public.tbl_series.called is
	'league or tournament: the word the pages use, nothing more.';
comment on column public.tbl_series.recurring is
	'False for a one-off tournament: the series is then never shown as one.';
comment on column public.tbl_series.rules is
	'The base ruleset, a full version 4 ruleset. The sport is set here and never overridden below (§5).';
comment on column public.tbl_series.picture_path is
	'league-pictures bucket, <id>/<random>.webp.';
comment on column public.tbl_series.short_code is
	'A league''s code (the L- link). A tournament''s code is on its competition.';
comment on column public.tbl_series.document_path is
	'league-documents bucket, <id>/<uuid>.pdf.';

-- ─────────────────────────────────────────────────────────────────
-- Competitions: one event with entries, rules and a table. A league
-- season, or one tournament (§3.2). Described by its settings, not a type.
-- ─────────────────────────────────────────────────────────────────
create table public.tbl_competitions (
	id                   uuid primary key default gen_random_uuid(),
	created_at           timestamptz not null default now(),
	created_by           uuid references auth.users (id) on delete set null,
	series_id            uuid not null references public.tbl_series (id) on delete cascade,
	name                 text not null
		constraint tbl_competitions_name_check check (char_length(trim(name)) between 2 and 120),
	venue_id             uuid references public.tbl_venues (id) on delete set null,
	status               text not null default 'draft'
		constraint tbl_competitions_status_check
		check (status in ('draft', 'open', 'in_progress', 'on_break', 'complete', 'cancelled')),
	status_manual        boolean not null default false,
	starts_on            date,
	ends_on              date,
	rules                jsonb not null default '{}'
		constraint tbl_competitions_rules_check check (jsonb_typeof(rules) = 'object' and not (rules ? 'sport')),
	side_size            smallint not null default 1
		constraint tbl_competitions_side_size_check check (side_size between 1 and 10),
	play                 text not null default 'singles'
		constraint tbl_competitions_play_check check (play in ('singles', 'together', 'frame_by_frame')),
	accounts_required    boolean not null default false,
	entry_mode           text not null default 'director_only'
		constraint tbl_competitions_entry_mode_check check (entry_mode in ('director_only', 'interested', 'self_confirm')),
	paid_confirms        boolean not null default false,
	payment_by           text not null default 'entry'
		constraint tbl_competitions_payment_by_check check (payment_by in ('entry', 'member')),
	is_listed            boolean not null default false,
	public_shows_players boolean not null default false,
	max_entries          integer
		constraint tbl_competitions_max_entries_check check (max_entries is null or max_entries between 2 and 1024),
	max_reserves         smallint not null default 0
		constraint tbl_competitions_max_reserves_check check (max_reserves between 0 and 10),
	captains_claim       boolean not null default false,
	join_requests        boolean not null default false,
	entry_fee_credits    integer not null default 0
		constraint tbl_competitions_entry_fee_credits_check check (entry_fee_credits >= 0),
	sanctioned           boolean not null default false,
	picture_path         text
		constraint tbl_competitions_picture_path_is_own check (picture_path is null or picture_path like id::text || '/%'),
	short_code           text
		constraint tbl_competitions_short_code_shape check (short_code ~ '^[A-Z0-9]{2,8}$'),
	short_code_by        uuid references auth.users (id) on delete set null,
	next_match_number    integer not null default 1,
	constraint tbl_competitions_dates_in_order check (starts_on is null or ends_on is null or ends_on >= starts_on),
	-- Singles exactly when one a side; together is doubles to fours.
	constraint tbl_competitions_play_fits_side check (
		(play = 'singles') = (side_size = 1)
		and (play <> 'together' or side_size between 2 and 4)
	),
	-- The season-long team features need a team.
	constraint tbl_competitions_team_features check (
		side_size > 1 or (not captains_claim and not join_requests and max_reserves = 0)
	),
	constraint tbl_competitions_id_series_unique unique (id, series_id)
);

create index tbl_competitions_series_idx on public.tbl_competitions (series_id);
create index tbl_competitions_venue_idx  on public.tbl_competitions (venue_id);
create index tbl_competitions_starts_idx on public.tbl_competitions (starts_on desc);
create unique index tbl_competitions_short_code_key on public.tbl_competitions (short_code) where short_code is not null;

comment on table public.tbl_competitions is
	'One event with entries, rules and a table: a league season or one tournament (docs/design/competitions.md §3.2). Replaces tbl_league_seasons, tbl_seasons and tbl_tournaments; the ids are kept.';
comment on column public.tbl_competitions.venue_id is
	'What it belongs to: its staff run it. Copied onto every match as the rights column. Where it is played is tbl_competition_venues.';
comment on column public.tbl_competitions.status_manual is
	'True when the status was set by hand. A league season''s always was.';
comment on column public.tbl_competitions.rules is
	'Overrides on the series'' rules (§5). Never the sport.';
comment on column public.tbl_competitions.side_size is
	'Players a side: 1, 2, or a team of up to 10. Frozen onto every match.';
comment on column public.tbl_competitions.play is
	'How a frame is made: singles (one a side), together (every member of each side, in seat order), frame_by_frame (one a side from the lineup). Frozen onto every match.';
comment on column public.tbl_competitions.accounts_required is
	'On: every player has an account. Off: walk-ins too.';
comment on column public.tbl_competitions.payment_by is
	'entry: one payment a side (tbl_entries.paid_at). member: each player pays (tbl_members.paid_at).';
comment on column public.tbl_competitions.entry_fee_credits is
	'Shown only. Nothing charges it (UV, 3 Nov: the gateway first).';
comment on column public.tbl_competitions.picture_path is
	'tournament-pictures bucket, <id>/<random>.webp.';
comment on column public.tbl_competitions.short_code is
	'A tournament''s code. A league''s is on its series.';

-- ─────────────────────────────────────────────────────────────────
-- Stages: a part of a competition with its own format and date. A league
-- night, or a tournament's draw (§3.3). groups_knockout stays one format in
-- one stage, with its group and main brackets.
-- ─────────────────────────────────────────────────────────────────
create table public.tbl_stages (
	id              uuid primary key default gen_random_uuid(),
	created_at      timestamptz not null default now(),
	created_by      uuid references auth.users (id) on delete set null,
	competition_id  uuid not null references public.tbl_competitions (id) on delete cascade,
	position        integer not null
		constraint tbl_stages_position_check check (position >= 1),
	name            text not null
		constraint tbl_stages_name_check check (char_length(trim(name)) between 1 and 120),
	format          text not null
		constraint tbl_stages_format_check
		check (format in ('fixed', 'single_elimination', 'double_elimination', 'round_robin', 'groups_knockout', 'swiss')),
	format_options  jsonb not null default '{}'
		constraint tbl_stages_format_options_ok check (private.tdc_format_options_problem(format_options) is null),
	third_place     boolean not null default false,
	progression     text not null default 'automatic'
		constraint tbl_stages_progression_check check (progression in ('automatic', 'manual')),
	auto_draw       boolean not null default true,
	counts_to_table boolean not null default true,
	starts_at       timestamptz,
	venue_id        uuid references public.tbl_venues (id) on delete set null,
	rules           jsonb not null default '{}'
		constraint tbl_stages_rules_check check (jsonb_typeof(rules) = 'object' and not (rules ? 'sport')),
	constraint tbl_stages_position_once unique (competition_id, position) deferrable initially deferred,
	constraint tbl_stages_id_competition_unique unique (id, competition_id)
);

create index tbl_stages_venue_idx  on public.tbl_stages (venue_id);
create index tbl_stages_starts_idx on public.tbl_stages (starts_at);

comment on table public.tbl_stages is
	'A part of a competition with its own format and date: a league night, or a tournament''s draw (docs/design/competitions.md §3.3).';
comment on column public.tbl_stages.position is
	'Order in the competition. A league night''s is its old round number.';
comment on column public.tbl_stages.format is
	'fixed: fixtures listed in advance, nothing moves on a result (every league night). The others are today''s tournament formats.';
comment on column public.tbl_stages.counts_to_table is
	'Whether its matches count to the competition''s table: a finals night after a league can be left out.';
comment on column public.tbl_stages.venue_id is
	'Where this stage is played; else the competition''s one played-at venue.';
comment on column public.tbl_stages.rules is
	'Overrides on the competition''s rules (§5). Never the sport.';

-- ─────────────────────────────────────────────────────────────────
-- Entities: who plays as one side. A player alone (solo), a pair or a
-- team (§3.5). One lasting solo entity per player.
-- ─────────────────────────────────────────────────────────────────
create table public.tbl_entities (
	id             uuid primary key default gen_random_uuid(),
	created_at     timestamptz not null default now(),
	created_by     uuid references auth.users (id) on delete set null,
	kind           text not null
		constraint tbl_entities_kind_check check (kind in ('solo', 'pair', 'team')),
	solo_player_id uuid unique references public.tbl_players (id) on delete cascade,
	name           text
		constraint tbl_entities_name_check check (name is null or char_length(trim(name)) between 1 and 80),
	picture_path   text
		constraint tbl_entities_picture_path_is_own check (picture_path is null or picture_path like id::text || '/%'),
	competition_id uuid references public.tbl_competitions (id) on delete cascade,
	lineage_id     uuid,
	saved          boolean not null default true,
	-- A solo entity is its player, for good: no competition, no name of its own.
	constraint tbl_entities_solo_is_a_player check ((kind = 'solo') = (solo_player_id is not null)),
	constraint tbl_entities_solo_is_lasting check (kind <> 'solo' or (competition_id is null and name is null and saved)),
	constraint tbl_entities_team_has_a_name check (kind <> 'team' or coalesce(char_length(trim(name)), 0) between 2 and 80),
	constraint tbl_entities_id_competition_unique unique (id, competition_id)
);

create index tbl_entities_competition_idx on public.tbl_entities (competition_id);
create index tbl_entities_lineage_idx     on public.tbl_entities (lineage_id);
create unique index tbl_entities_team_name_once on public.tbl_entities (competition_id, lower(trim(name)))
	where kind = 'team' and competition_id is not null;
create unique index tbl_entities_lineage_once on public.tbl_entities (lineage_id, competition_id)
	where lineage_id is not null;

comment on table public.tbl_entities is
	'Who plays as one side: a player alone (solo), a pair or a team (docs/design/competitions.md §3.5). Replaces tbl_teams and the pair walk-ins; a team''s id and a pair record''s id are kept.';
comment on column public.tbl_entities.solo_player_id is
	'The player, exactly when kind is solo. Made by a trigger on tbl_players insert.';
comment on column public.tbl_entities.name is
	'Required for a team. A pair''s may be empty and reads "Alice & Bob"; a solo entity''s is empty and reads as the player.';
comment on column public.tbl_entities.picture_path is
	'team-pictures bucket, <id>/<random>.webp.';
comment on column public.tbl_entities.competition_id is
	'Set for an entity made for one competition (a league team, a pair entered on the night). Empty for a solo entity and a saved pair.';
comment on column public.tbl_entities.lineage_id is
	'The same team across seasons (was team_lineage_id).';
comment on column public.tbl_entities.saved is
	'False for a pair made for one social match.';

-- ─────────────────────────────────────────────────────────────────
-- Members: a player's place in an entity, in a competition, or both
-- (§3.6). Today's league entrant row (season, player, team) made general.
-- ─────────────────────────────────────────────────────────────────
create table public.tbl_members (
	id             uuid primary key default gen_random_uuid(),
	created_at     timestamptz not null default now(),
	added_by       uuid references auth.users (id) on delete set null,
	player_id      uuid not null references public.tbl_players (id) on delete cascade,
	entity_id      uuid references public.tbl_entities (id) on delete cascade,
	competition_id uuid references public.tbl_competitions (id) on delete cascade,
	seat           smallint
		constraint tbl_members_seat_check check (seat >= 1),
	is_captain     boolean not null default false,
	active         boolean not null default true,
	status         text
		constraint tbl_members_status_check check (status in ('interested', 'active', 'inactive', 'withdrawn', 'suspended')),
	confirmed_at   timestamptz,
	paid_at        timestamptz,
	constraint tbl_members_has_a_place check (entity_id is not null or competition_id is not null),
	constraint tbl_members_captain_has_an_entity check (not is_captain or entity_id is not null),
	constraint tbl_members_status_in_a_competition check (status is null or competition_id is not null),
	-- One team at a time: a transfer, a claim and a release change entity_id
	-- and keep the row.
	constraint tbl_members_once_per_entity unique (entity_id, player_id),
	constraint tbl_members_once_per_competition unique (competition_id, player_id),
	-- A member of a competition's entity is in that competition (was team_in_season).
	constraint tbl_members_entity_in_competition foreign key (entity_id, competition_id)
		references public.tbl_entities (id, competition_id) on delete cascade
);

create index tbl_members_player_idx on public.tbl_members (player_id);

comment on table public.tbl_members is
	'A player''s place in an entity, in a competition, or both (docs/design/competitions.md §3.6). Replaces tbl_league_season_entrants, tbl_tournament_entrant_scorers and tbl_match_side_players; a league entrant''s id is kept.';
comment on column public.tbl_members.entity_id is
	'Empty for a player entered in a team competition who is on no team yet.';
comment on column public.tbl_members.competition_id is
	'Set when the place belongs to a competition: a member of its team or pair, or a player waiting for a team.';
comment on column public.tbl_members.seat is
	'Order in the entity: the match page''s left to right, and a together frame''s order.';
comment on column public.tbl_members.active is
	'False is "away".';
comment on column public.tbl_members.status is
	'For a place in a competition. A member who has played a frame or was awarded a fixture there is marked withdrawn, never removed.';
comment on column public.tbl_members.paid_at is
	'Per player, when the competition''s payment_by is member.';

-- ─────────────────────────────────────────────────────────────────
-- Entries: an entity entered in a competition (§3.7).
-- ─────────────────────────────────────────────────────────────────
create table public.tbl_entries (
	id             uuid primary key default gen_random_uuid(),
	created_at     timestamptz not null default now(),
	added_by       uuid references auth.users (id) on delete set null,
	competition_id uuid not null references public.tbl_competitions (id) on delete cascade,
	entity_id      uuid not null references public.tbl_entities (id),
	status         text not null default 'interested'
		constraint tbl_entries_status_check check (status in ('interested', 'confirmed', 'withdrawn')),
	seed           integer
		constraint tbl_entries_seed_check check (seed is null or seed > 0),
	confirmed_at   timestamptz,
	paid_at        timestamptz,
	constraint tbl_entries_once unique (competition_id, entity_id)
);

create index tbl_entries_entity_idx on public.tbl_entries (entity_id);
create index tbl_entries_seed_idx   on public.tbl_entries (competition_id, seed);

comment on table public.tbl_entries is
	'An entity entered in a competition (docs/design/competitions.md §3.7). A tournament entrant''s id is kept; a league team''s entry takes the team''s id, and a team of one''s entry the team of one''s id, so every fixture keeps its values.';
comment on column public.tbl_entries.status is
	'An entry that has played or was awarded a fixture is marked withdrawn, never removed.';
comment on column public.tbl_entries.paid_at is
	'When the competition''s payment_by is entry.';

-- ─────────────────────────────────────────────────────────────────
-- Fixtures: a slot in a stage, entry v entry, or winner of / loser of
-- (§3.4). The fixture points at the match, never the other way, so
-- deleting a draw never deletes a played match (UV, 19 Oct).
-- ─────────────────────────────────────────────────────────────────
create table public.tbl_fixtures (
	id                uuid primary key default gen_random_uuid(),
	created_at        timestamptz not null default now(),
	created_by        uuid references auth.users (id) on delete set null,
	stage_id          uuid not null references public.tbl_stages (id) on delete cascade,
	bracket           text not null default 'main'
		constraint tbl_fixtures_bracket_check check (bracket in ('main', 'losers', 'third_place', 'group')),
	round             integer not null
		constraint tbl_fixtures_round_check check (round >= 1),
	position          integer not null
		constraint tbl_fixtures_position_check check (position >= 1),
	pool              smallint
		constraint tbl_fixtures_pool_check check (pool between 1 and 32),
	home_source_type  text
		constraint tbl_fixtures_home_source_type_check check (home_source_type in ('entry', 'winner_of', 'loser_of', 'group_position', 'seed')),
	home_source_ref   uuid,
	away_source_type  text
		constraint tbl_fixtures_away_source_type_check check (away_source_type in ('entry', 'winner_of', 'loser_of', 'group_position', 'seed')),
	away_source_ref   uuid,
	home_entry_id     uuid references public.tbl_entries (id) on delete set null,
	away_entry_id     uuid references public.tbl_entries (id) on delete set null,
	match_id          uuid unique references public.tbl_matches (id) on delete set null,
	advanced_entry_id uuid references public.tbl_entries (id) on delete set null,
	advance_reason    text
		constraint tbl_fixtures_advance_reason_check check (advance_reason in ('bye', 'walkover', 'withdrawal', 'decision', 'not_needed')),
	match_number      integer
		constraint tbl_fixtures_match_number_check check (match_number is null or match_number > 0),
	scheduled_at      timestamptz,
	venue_id          uuid references public.tbl_venues (id) on delete set null,
	external_ref      text
		constraint tbl_fixtures_external_ref_check check (external_ref is null or char_length(external_ref) between 1 and 64),
	constraint tbl_fixtures_one_per_slot unique (stage_id, bracket, round, position),
	constraint tbl_fixtures_group_has_a_pool check ((bracket = 'group') = (pool is not null)),
	constraint tbl_fixtures_awarded_has_a_reason check ((advanced_entry_id is null) = (advance_reason is null)),
	constraint tbl_fixtures_played_or_awarded check (advanced_entry_id is null or match_id is null),
	constraint tbl_fixtures_sides_differ check (home_entry_id is distinct from away_entry_id or home_entry_id is null),
	-- A match has both sides: a bye (no away entry) never has one. Checked
	-- on production 3 Dec: no fixture with a match is missing a side.
	constraint tbl_fixtures_match_has_both_sides check (match_id is null or (home_entry_id is not null and away_entry_id is not null))
);

create index tbl_fixtures_home_idx     on public.tbl_fixtures (home_entry_id);
create index tbl_fixtures_away_idx     on public.tbl_fixtures (away_entry_id);
create index tbl_fixtures_advanced_idx on public.tbl_fixtures (advanced_entry_id);
create index tbl_fixtures_venue_idx    on public.tbl_fixtures (venue_id);
create index tbl_fixtures_number_idx   on public.tbl_fixtures (match_number) where match_number is not null;
create index tbl_fixtures_ref_idx      on public.tbl_fixtures (external_ref) where external_ref is not null;

comment on table public.tbl_fixtures is
	'A slot in a stage: entry v entry, or winner of / loser of (docs/design/competitions.md §3.4). Replaces tbl_league_fixtures and tbl_tournament_fixtures; both tables'' ids are kept.';
comment on column public.tbl_fixtures.round is
	'Within the stage. A league fixture''s round is 1 within its night.';
comment on column public.tbl_fixtures.away_entry_id is
	'A fixture with no away entry and no source is a bye.';
comment on column public.tbl_fixtures.match_number is
	'Unique in the competition (private.tdc_fixture_once_in_competition).';
comment on column public.tbl_fixtures.scheduled_at is
	'Its own date; null means the stage''s. A postponed fixture keeps its own.';
comment on column public.tbl_fixtures.venue_id is
	'Its own played-at venue; else the stage''s.';
comment on column public.tbl_fixtures.external_ref is
	'Another system''s reference (the Rivonia import). Unique in the competition.';

-- ─────────────────────────────────────────────────────────────────
-- The tables that hang off them (§3.8, §8).
-- ─────────────────────────────────────────────────────────────────

-- A venue's tables, as rows (§8). A court, a board or a lane is a numbered
-- place to play: the word on the page comes from the sport.
create table public.tbl_venue_tables (
	id         uuid primary key default gen_random_uuid(),
	created_at timestamptz not null default now(),
	created_by uuid references auth.users (id) on delete set null,
	venue_id   uuid not null references public.tbl_venues (id) on delete cascade,
	number     integer not null
		constraint tbl_venue_tables_number_check check (number between 1 and 999),
	name       text
		constraint tbl_venue_tables_name_check check (name is null or char_length(trim(name)) between 1 and 40),
	active     boolean not null default true,
	constraint tbl_venue_tables_number_once unique (venue_id, number)
);

comment on table public.tbl_venue_tables is
	'A venue''s tables, one row each (docs/design/competitions.md §8). Replaces tbl_venues.table_count and the plain numbers on tournaments and fixtures.';
comment on column public.tbl_venue_tables.active is
	'False for a table out of use. Kept, because a fixture may name it as where a match was played.';

-- The tables a stage hands out tonight, in order.
create table public.tbl_stage_tables (
	stage_id   uuid not null references public.tbl_stages (id) on delete cascade,
	table_id   uuid not null references public.tbl_venue_tables (id) on delete cascade,
	position   integer not null
		constraint tbl_stage_tables_position_check check (position >= 1),
	created_at timestamptz not null default now(),
	created_by uuid references auth.users (id) on delete set null,
	primary key (stage_id, table_id),
	constraint tbl_stage_tables_position_once unique (stage_id, position) deferrable initially deferred
);

create index tbl_stage_tables_table_idx on public.tbl_stage_tables (table_id);

comment on table public.tbl_stage_tables is
	'The tables a stage hands out, in order (was tbl_tournaments.tables).';

-- A fixture's tables: a team match uses several. No cascade from the
-- table: a match keeps where it was played.
create table public.tbl_fixture_tables (
	fixture_id uuid not null references public.tbl_fixtures (id) on delete cascade,
	table_id   uuid not null references public.tbl_venue_tables (id),
	manual     boolean not null default false,
	created_at timestamptz not null default now(),
	primary key (fixture_id, table_id)
);

create index tbl_fixture_tables_table_idx on public.tbl_fixture_tables (table_id);

comment on table public.tbl_fixture_tables is
	'A fixture''s tables (was tbl_league_fixtures.table_numbers, tbl_tournament_fixtures.table_no). Kept once the match is finished, as where it was played.';
comment on column public.tbl_fixture_tables.manual is
	'True when the director set it: handing out tables leaves it alone (was table_manual).';

-- Where a competition is played. Gives no rights: those are venue_id.
create table public.tbl_competition_venues (
	competition_id uuid not null references public.tbl_competitions (id) on delete cascade,
	venue_id       uuid not null references public.tbl_venues (id) on delete cascade,
	position       integer not null
		constraint tbl_competition_venues_position_check check (position >= 1),
	created_at     timestamptz not null default now(),
	created_by     uuid references auth.users (id) on delete set null,
	primary key (competition_id, venue_id)
);

create index tbl_competition_venues_venue_idx on public.tbl_competition_venues (venue_id);

comment on table public.tbl_competition_venues is
	'Where a competition is played, in order (was tbl_league_season_venues and tbl_tournament_venues). Gives no rights.';

-- Rule overrides for one round of a stage's bracket (§5).
create table public.tbl_round_rules (
	stage_id   uuid not null references public.tbl_stages (id) on delete cascade,
	bracket    text not null default 'main'
		constraint tbl_round_rules_bracket_check check (bracket in ('main', 'losers', 'third_place', 'group')),
	round      integer not null
		constraint tbl_round_rules_round_check check (round >= 1),
	rules      jsonb not null
		constraint tbl_round_rules_rules_check check (jsonb_typeof(rules) = 'object' and not (rules ? 'sport')),
	created_at timestamptz not null default now(),
	created_by uuid references auth.users (id) on delete set null,
	primary key (stage_id, bracket, round)
);

comment on table public.tbl_round_rules is
	'Rule overrides for one round of a stage''s bracket, the last level of the cascade (§5). Was tbl_tournament_round_rules.';

-- A competition's table columns. Scope player, or entry (was team and
-- entrant).
create table public.tbl_standing_columns (
	id             uuid primary key default gen_random_uuid(),
	created_at     timestamptz not null default now(),
	created_by     uuid references auth.users (id) on delete set null,
	competition_id uuid not null references public.tbl_competitions (id) on delete cascade,
	scope          text not null
		constraint tbl_standing_columns_scope_check check (scope in ('player', 'entry')),
	position       integer not null
		constraint tbl_standing_columns_position_check check (position >= 1),
	name           text not null
		constraint tbl_standing_columns_name_check check (name = trim(name) and char_length(name) between 1 and 24),
	equation       jsonb not null,
	decimals       integer not null default 0
		constraint tbl_standing_columns_decimals_check check (decimals between 0 and 3),
	rank_priority  integer
		constraint tbl_standing_columns_rank_priority_check check (rank_priority between 1 and 20),
	higher_first   boolean not null default true,
	-- Until the one standings builder (step 5) defines the entry scope's
	-- own variables, an entry's equation must be valid as a team's or as a
	-- tournament entrant's, as it is today.
	constraint tbl_standing_columns_equation_valid check (
		case scope
			when 'player' then private.tdc_standing_equation_problem('player', equation) is null
			else private.tdc_standing_equation_problem('team', equation) is null
				or private.tdc_standing_equation_problem('entrant', equation) is null
		end
	),
	constraint tbl_standing_columns_equation_once unique (competition_id, scope, equation),
	constraint tbl_standing_columns_position_once unique (competition_id, scope, position) deferrable initially deferred,
	constraint tbl_standing_columns_priority_once unique (competition_id, scope, rank_priority) deferrable initially deferred
);

comment on table public.tbl_standing_columns is
	'A competition''s table columns (was tbl_league_standing_columns). Scope player, or entry (was team and entrant).';

-- A competition's poster: any competition may have one.
create table public.tbl_posters (
	competition_id   uuid primary key references public.tbl_competitions (id) on delete cascade,
	created_at       timestamptz not null default now(),
	generated_at     timestamptz not null default now(),
	generated_by     uuid references auth.users (id) on delete set null,
	is_public        boolean not null default true,
	include_entrants boolean not null default false,
	include_draw     boolean not null default false,
	snapshot         jsonb not null
);

comment on table public.tbl_posters is
	'A competition''s poster (was tbl_tournament_posters).';

-- Buy-ins, per entry (0 rows today).
create table public.tbl_entry_buy_ins (
	id         uuid primary key default gen_random_uuid(),
	entry_id   uuid not null references public.tbl_entries (id) on delete cascade,
	paid_at    timestamptz,
	created_at timestamptz not null default clock_timestamp(),
	created_by uuid default auth.uid() references auth.users (id) on delete set null
);

create index tbl_entry_buy_ins_entry_idx on public.tbl_entry_buy_ins (entry_id);

comment on table public.tbl_entry_buy_ins is
	'Buy-ins, per entry (was tbl_tournament_buy_ins).';

-- A player asking to join a team.
create table public.tbl_entity_join_requests (
	id         uuid primary key default gen_random_uuid(),
	created_at timestamptz not null default now(),
	entity_id  uuid not null references public.tbl_entities (id) on delete cascade,
	player_id  uuid not null references public.tbl_players (id) on delete cascade,
	constraint tbl_entity_join_requests_once unique (entity_id, player_id)
);

create index tbl_entity_join_requests_player_idx on public.tbl_entity_join_requests (player_id);

comment on table public.tbl_entity_join_requests is
	'A player asking to join a team (was tbl_team_join_requests).';

-- ─────────────────────────────────────────────────────────────────
-- Row security and grants. No policies: every read and write goes through
-- the tdc_ functions. The edge functions use the service role.
-- ─────────────────────────────────────────────────────────────────
alter table public.tbl_series               enable row level security;
alter table public.tbl_competitions         enable row level security;
alter table public.tbl_stages               enable row level security;
alter table public.tbl_entities             enable row level security;
alter table public.tbl_members              enable row level security;
alter table public.tbl_entries              enable row level security;
alter table public.tbl_fixtures             enable row level security;
alter table public.tbl_venue_tables         enable row level security;
alter table public.tbl_stage_tables         enable row level security;
alter table public.tbl_fixture_tables       enable row level security;
alter table public.tbl_competition_venues   enable row level security;
alter table public.tbl_round_rules          enable row level security;
alter table public.tbl_standing_columns     enable row level security;
alter table public.tbl_posters              enable row level security;
alter table public.tbl_entry_buy_ins        enable row level security;
alter table public.tbl_entity_join_requests enable row level security;

grant select, insert, update, delete on
	public.tbl_series, public.tbl_competitions, public.tbl_stages, public.tbl_entities,
	public.tbl_members, public.tbl_entries, public.tbl_fixtures, public.tbl_venue_tables,
	public.tbl_stage_tables, public.tbl_fixture_tables, public.tbl_competition_venues,
	public.tbl_round_rules, public.tbl_standing_columns, public.tbl_posters,
	public.tbl_entry_buy_ins, public.tbl_entity_join_requests
to service_role;

-- ─────────────────────────────────────────────────────────────────
-- Every player has a lasting solo entity (§3.5), walk-ins included: a
-- player alone is a side like a pair or a team. With it, its one member
-- row. The walk-in merge folds two into one (20261203083455).
-- ─────────────────────────────────────────────────────────────────
create function private.tdc_player_solo_entity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_entity uuid;
begin
	insert into public.tbl_entities (kind, solo_player_id)
	values ('solo', new.id)
	returning id into v_entity;

	insert into public.tbl_members (player_id, entity_id)
	values (new.id, v_entity);

	return new;
end;
$$;

revoke execute on function private.tdc_player_solo_entity() from public, anon, authenticated;

create trigger tbl_players_solo_entity
	after insert on public.tbl_players
	for each row execute function private.tdc_player_solo_entity();

-- ─────────────────────────────────────────────────────────────────
-- A player is in one entry of a competition at most (§3.7). Today's two
-- unique rules, (tournament, player) and (season, player), made one: none
-- of an entry's members may be a member of another entry's entity in the
-- same competition. Withdrawn entries and away members count, as they do
-- today. Checked from both sides: entering an entity, and adding a player
-- to an entity that is entered.
--
-- Two writes at once could each pass the other's check, so both take a
-- lock on the competition first, held to the end of the transaction.
-- ─────────────────────────────────────────────────────────────────
create function private.tdc_entry_lock(p_competition_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
	select pg_advisory_xact_lock(hashtextextended('tdc_entries ' || p_competition_id::text, 0));
$$;

revoke execute on function private.tdc_entry_lock(uuid) from public, anon, authenticated;

create function private.tdc_entry_one_per_player()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_name text;
begin
	perform private.tdc_entry_lock(new.competition_id);

	select p.display_name into v_name
	from public.tbl_members m
	join public.tbl_members o on o.player_id = m.player_id and o.entity_id <> new.entity_id
	join public.tbl_entries e on e.entity_id = o.entity_id
		and e.competition_id = new.competition_id
		and e.id <> new.id
	join public.tbl_players p on p.id = m.player_id
	where m.entity_id = new.entity_id
	limit 1;

	if v_name is not null then
		raise exception 'TDC (Error): % is already in another entry of this competition.', v_name;
	end if;

	return new;
end;
$$;

revoke execute on function private.tdc_entry_one_per_player() from public, anon, authenticated;

create trigger tbl_entries_one_per_player
	before insert or update of competition_id, entity_id on public.tbl_entries
	for each row execute function private.tdc_entry_one_per_player();

create function private.tdc_member_one_entry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_name text;
begin
	if new.entity_id is null then
		return new;
	end if;

	-- In a fixed order, so two writes never wait on each other.
	perform private.tdc_entry_lock(c.competition_id)
	from (
		select distinct e.competition_id from public.tbl_entries e
		where e.entity_id = new.entity_id
		order by e.competition_id
	) c;

	select p.display_name into v_name
	from public.tbl_entries mine
	join public.tbl_entries e on e.competition_id = mine.competition_id and e.entity_id <> mine.entity_id
	join public.tbl_members o on o.entity_id = e.entity_id and o.player_id = new.player_id and o.id <> new.id
	join public.tbl_players p on p.id = new.player_id
	where mine.entity_id = new.entity_id
	limit 1;

	if v_name is not null then
		raise exception 'TDC (Error): % is already in another entry of this competition.', v_name;
	end if;

	return new;
end;
$$;

revoke execute on function private.tdc_member_one_entry() from public, anon, authenticated;

create trigger tbl_members_one_entry
	before insert or update of entity_id, player_id on public.tbl_members
	for each row execute function private.tdc_member_one_entry();

-- ─────────────────────────────────────────────────────────────────
-- A fixture's match number and outside reference are unique in its
-- competition, as they were in a tournament (match number) and a league
-- season (reference). A fixture names its stage, not its competition, so
-- a unique index cannot say it; this does, under the same kind of lock.
-- ─────────────────────────────────────────────────────────────────
create function private.tdc_fixture_once_in_competition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_competition uuid;
begin
	if new.match_number is null and new.external_ref is null then
		return new;
	end if;

	select s.competition_id into v_competition from public.tbl_stages s where s.id = new.stage_id;

	perform pg_advisory_xact_lock(hashtextextended('tdc_fixtures ' || v_competition::text, 0));

	if new.match_number is not null and exists (
		select 1 from public.tbl_fixtures f
		join public.tbl_stages s on s.id = f.stage_id
		where s.competition_id = v_competition
			and f.match_number = new.match_number
			and f.id <> new.id
	) then
		raise exception 'TDC (Error): match number % is already used in this competition.', new.match_number;
	end if;

	if new.external_ref is not null and exists (
		select 1 from public.tbl_fixtures f
		join public.tbl_stages s on s.id = f.stage_id
		where s.competition_id = v_competition
			and f.external_ref = new.external_ref
			and f.id <> new.id
	) then
		raise exception 'TDC (Error): the reference "%" is already used in this competition.', new.external_ref;
	end if;

	return new;
end;
$$;

revoke execute on function private.tdc_fixture_once_in_competition() from public, anon, authenticated;

create trigger tbl_fixtures_once_in_competition
	before insert or update of stage_id, match_number, external_ref on public.tbl_fixtures
	for each row execute function private.tdc_fixture_once_in_competition();
