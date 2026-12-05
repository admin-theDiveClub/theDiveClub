# The tournament page (`/competition/`)

How the new tournament page works now. Built as designed on `/sandbox/manage/create/` (`docs/design/competition-page.md`, the plan and ledger; the process `docs/design/in-place-editing.md` §4). This file is changed in place; the why is `docs/DECISIONS.md`, the history git.

**Not linked from anywhere** (UV, 4 Dec). The old tournament pages (`/tournaments/…`) run beside it on the same functions; either can be used on a tournament.

## The page

`/competition/?c=<competition id>` (`src/competition/index.html`, `scripts/competition.js`). One page in the state everyone sees it; whoever runs the tournament edits it in place through pop-up cards. With no `?c=`, a new tournament: its banner's labels, nothing under them; the Event name card's Save creates it (`tdc_create_tournament`, Paid always confirming) and the page moves to it. Signed out, it asks for a sign-in.

**It is the create sandbox's script, wired to the live database** (UV, 5 Dec: "My new UI but all functionality working with the live DB"). `competition.js` began as a copy of `sandbox-create.js`: every part draws `event`, the shape the sandbox's parts were designed on, but `load()` builds it from the live database's reads, and every change goes to the live `tdc_` function today's tournament pages call. After every write the tournament is read whole again and every part drawn from it (CLAUDE.md §5.6). Nothing is kept in the browser but how a visitor likes to look at it (the compact lists, the Rounds view, how the knocked out show in the standings).

| Part | Read from | Changed with |
|---|---|---|
| Banner, tiles, settings | `tdc_competition_view` (and `tbl_tournaments.rules` for whoever runs it: the rules as `tdc_update_tournament` takes them) | `tdc_update_tournament` (name, date and time, status, rules, format, progression, third place, entry settings), `tdc_set_format_options`, `tdc_set_stage_auto_start` (matches starting on their own), `tdc_set_tournament_recurring`, `tdc_set_series_name` (the season's own name), `tdc_set_tournament_venues` and `_tables`, `tdc_set_tournament_picture` (the picture uploaded on Save, the old file deleted), `tdc_add_competition_role` / `tdc_remove_competition_role`, `tdc_delete_tournament` |
| The series | the view's series; `tdc_tournament_history` | `tdc_next_tournament` (its picture copied as a new file), offered any time while Recurring, its name and start typed |
| Players | whoever runs it: `tdc_tournament_entrants`, `_buy_ins`, `_connect_requests`; anyone else signed in: `tdc_tournament_follow`; signed out: the poster's snapshot | `tdc_add_entrant`, `tdc_add_walk_in_entrants` (then each new walk-in set to Interested), `tdc_set_entrant` (status and Paid together), `tdc_remove_entrant`, buy-ins and connect requests; a player's own: `tdc_enter_tournament`, `tdc_withdraw_from_tournament` |
| Ratings | `tdc_player_profile`, six at a time after the page is drawn, signed in only | — |
| The draw | signed in `tdc_tournament_draw`, signed out `tdc_public_draw`; `tdc_round_rules`; a match's own rules from `tbl_matches` | Run the draw: `tdc_generate_draw` and `tdc_shuffle_draw` (a table format: `tdc_set_seeds` with a random order, then the draw made again), `tdc_create_fixture_match` (Start the round), `tdc_make_knockout`, `tdc_clear_draw`; a match: `tdc_create_fixture_match`, `tdc_set_match_override` (a draft, a moment after it is typed), `tdc_approve_card` (Publish), `tdc_reject_card`, `tdc_clear_match_override` (Use the frames), `tdc_set_fixture` (a walkover), `tdc_clear_fixture_result`, `tdc_update_match_settings` (the lag; a started match's own win condition), `tdc_set_fixture_rules` (a match's own before it is made), `tdc_set_fixture_table`; a round: `tdc_set_round_rules`, `tdc_clear_round_rules`, `tdc_add_fixture`, `tdc_remove_fixture`; a drag: `tdc_swap_fixture_player`, `tdc_move_through` |
| Standings | worked out from the draw's results (counted, never stored); the columns from `tbl_league_standing_columns` (scope entrant) | the column functions (`tdc_add_standing_column` and the rest, the tournament's id as the owner) |

**Who sees what.** Whoever runs it (`competition.i_run_it`) sees each empty part of the banner by its label and taps any part, tile, list, round or match to open its card. Anyone else sees the same page with no empty parts, opens only the QR's card and a match's card, which shows its summary and the match page's button and nothing to change (Q1 to Q3, DECISIONS 4 Dec). A tournament visible to the public shows to someone signed out as to a player; any other asks for a sign-in.

**The draw is the server's.** The parts lay the draw out (each format's shape, its labels, its lines), but who is in each match, its score, who won and which table it is on come from the fixtures: each fixture is keyed as the parts key a match (a knockout's rounds `k` and their rounds to the final, the losers' side `l`, third place `tp`, the grand final `gf` and its reset `gr`, a table format's rounds `r` or `g`; then its place from the top). A table format's places are its groups' order, laid so the parts' groups hold who the database put in each; its knockout, once made, has its own places. A fixture the page cannot place (a round put in on the old draw page) is said on the page, never drawn wrongly. After every write by whoever runs it, and when they open the page, `tdc_resolve_draw` brings the draw up to date (moves winners on, starts what is ready, hands out tables), as the old draw page does.

**Every draw edit is rehearsed first** where the live function rehearses (`p_apply` false): the database says what would change, the page asks in its words, then makes it. A drag between two places in a round puts each player in the other's place; a place dragged onto a later round sends its match's winner there, scored through where it can be (`tdc_move_through`).

**Live.** Signed in, the draw's matches are listened to (`tbl_matches`, their events, the director's scores), and the page read again a moment after a change, so a score entered on a player's phone shows; signed out, every half-minute; a change to the draw made elsewhere, every half-minute. Paused while a card is open, read when it closes.

**The date and time** are Johannesburg's, as the live database works the day out; a day with no time is kept at midnight and shown with no time (Claude's, Q6).

**Never silently:** a status, win condition, discipline, format or team size the page has no words for shows `TDC (Error): …`; a field a card would change that has no write is an error, never dropped; a database refusal is shown in its words where it was asked for, and the card stays up.

**Not on the live database yet**, each said on its card rather than kept: teams (a team size above 1), the Plate.

**New on the database for the page** (5 Dec): the season's own name (`tbl_series.name_own`, `tdc_set_series_name`, migration `20261205002739`, test `146`: a series follows its first tournament's name until it has its own); matches starting on their own as a switch (`tbl_stages.auto_start`, on by default, honoured by `tdc_resolve_draw`, carried by `tdc_next_tournament`, set with `tdc_set_stage_auto_start`, migration `20261205002934`, test `147`); a match's own win condition before the match is made (`tbl_fixtures.rules`, the win condition alone, laid over the round's by `tdc_create_fixture_match`, set with `tdc_set_fixture_rules`, read with `tdc_fixture_rules`, migration `20261205003207`, test `148`). `docs/design/competition-page.md` §8.0 (c) lists them with what each needs.

## The read

`tdc_competition_view(p_competition_id)` (migration `20261204175408`; test `145`): one `jsonb` in `competitions.md` §11.4's shape, less `tabs` (the page has none) and `readiness` (a league's): `competition` (name, status as `tdc_tournament_status` gives it, what Automatic would say, dates, picture, short code, owning venue, venues in order, `settings` with every TDCCompetitionDef competition key, `rules` (the series' ruleset with the competition's overrides), entry counts, `i_run_it`), `series` (name, recurring, its competitions), `stages` (format and its settings, tables as `{ number, name, table_id }`, `state`: none, draft, live, complete), `officials` (with pictures, highest rank first), `me` (the caller's player, and their entry or their place waiting for a team).

Who may read it is today's rule: anyone signed in, any tournament; signed out, only one visible to the public. Not there, or not for this visitor: `null`. Tournaments only until the league page.

## The shared parts

The page draws the new UI's shared parts, which the create sandbox draws too (`in-place-editing.md` §2 names each): `scripts/parts/common.js` (TDCParts), `card.js` (TDCCard: a save may return a promise, its dots on Save meanwhile; a card opened over another drops the old one once the dots have finished with it), `fields.js` (TDCFields), `banner.js` (TDCBanner), styles `stylesheets/parts.css`. The settings definition is `scripts/competition-settings.js` (TDCCompetitionDef).

## Checking it

Against the local copy, after `node tools/page-check/seed.mjs` (`docs/systems/tests.md`, "A page against the local copy"): `check.mjs competition` (every part empty, not public), `competition-full` (every part filled, public; who may change what), `competition-missing` (no tournament, and the error paths), as the director, a player and signed out; `competition-run` (a tournament made from the blank page and every write made, as its director); `competition-formats` (double elimination, round robin, groups then knockout, each played through). And the sandbox pages before and after any change to the shared parts (the same file, "Before and after").
