# The tournament page (`/competition/`)

How the new tournament page works now. Built step by step as designed on `/sandbox/manage/create/` (`docs/design/competition-page.md`, the plan and ledger; the process `docs/design/in-place-editing.md` §4). This file is changed in place as each step lands; the why is `docs/DECISIONS.md`, the history git.

**Not linked from anywhere** (UV, 4 Dec). The old tournament pages (`/tournaments/…`) run beside it on today's functions until the switch.

## The page

`/competition/?c=<competition id>` (`src/competition/index.html`, `scripts/competition.js`). One page in the state everyone sees it; whoever runs the tournament edits it in place through pop-up cards.

| | Built |
|---|---|
| The banner | The pool table opened at once into the banner (TDCBanner): picture (the trophy without one), name, the series line, date and time, venues, officials with their pictures, the status badge, the QR to the tournament's short link (`/T-<code>`) |
| The tiles | Win condition, discipline, format and team size, each what is chosen over its name (TDCFields.tiles) |
| Cards | The QR's card, for everyone |
| Not yet | The cards that change things (steps 2 and 3), creating a tournament (step 2; with no `?c=` the page says so), the players (step 4), the draw (step 6) |

**Who sees what** (step 1, 4 Dec): whoever runs it (`competition.i_run_it`) sees each empty part of the banner by its label ("Season name", "Date and time", "Venues"), so it can be tapped and filled; anyone else does not see an empty part at all (Claude's; DECISIONS 4 Dec). A tap opens only the QR's card for someone who does not run it (Claude's, accepted by UV). The tiles look the same for everyone; until their cards are built (step 3) they open nothing.

**Signed out:** a tournament visible to the public shows as to a player; any other answers nothing, and the page asks for a sign-in (the site's sign-in card, `TDC.requireSession`), which reloads it.

**The series line:** a one-off tournament has none (a series of one is never shown as a series, `competitions.md` §1); a recurring one shows the series' name, or "Recurring" while it is the tournament's own name. **The date:** `starts_on` as a day, the time from the first stage's `starts_at`, both in the browser's time. Both are step 2's questions (Q5, Q6 in the plan).

**Never silently:** a status, win condition, discipline or format the page has no words for shows `TDC (Error): …` rather than another value.

## The read

`tdc_competition_view(p_competition_id)` (migration `20261204175408`; test `145`): one `jsonb` in `competitions.md` §11.4's shape, less `tabs` (the page has none) and `readiness` (a league's): `competition` (name, status as `tdc_tournament_status` gives it, what Automatic would say, dates, picture, short code, owning venue, venues in order, `settings` with every TDCCompetitionDef competition key, `rules` (the series' ruleset with the competition's overrides), entry counts, `i_run_it`), `series` (name, recurring, its competitions), `stages` (format and its settings, tables, `state`: none, draft, live, complete), `officials` (with pictures, highest rank first), `me` (the caller's player, and their entry or their place waiting for a team).

Who may read it is today's rule: anyone signed in, any tournament; signed out, only one visible to the public. Not there, or not for this visitor: `null`. Tournaments only until the league page.

## The shared parts

The page draws the new UI's shared parts, which the create sandbox draws too (`in-place-editing.md` §2 names each): `scripts/parts/common.js` (TDCParts), `card.js` (TDCCard), `fields.js` (TDCFields), `banner.js` (TDCBanner), styles `stylesheets/parts.css`. The settings definition is `scripts/competition-settings.js` (TDCCompetitionDef), begun with the banner's and tiles' settings.

## Checking it

Against the local copy, after `node tools/page-check/seed.mjs` (`docs/systems/tests.md`, "A page against the local copy"), the director, a player and signed out, at 420px and 1280px: `check.mjs competition` (every part empty, not public), `competition-full` (every part filled, public), `competition-missing` (the error paths). And the sandbox pages before and after any change to the shared parts (the same file, "Before and after").
