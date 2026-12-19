# CueScore import

**Built 18 Dec** (how it works: `docs/systems/tournaments.md`, "Imported from CueScore"). §1 and §2 are UV's brief and addition, word for word. §3 is what was built. UV's decisions are unmarked; *Claude's* marks one UV has not ruled on.

**Where the decisions are written** (*Claude's*): the brief says `docs/DECISIONS.md`, but that page says decisions go beside the rule they made. So they are here, in §3.3, and in the system files.

## 1. The brief (UV, 18 Dec)

### CueScore import — one run (paste all of this into a fresh Claude Code session, Opus 5.5 high)

#### How this run works (UV, 18 Dec)
- This prompt is the go-ahead: build the whole thing in one run, no plan mode, no questions mid-run. Where something is not settled, take the most reasonable reading, build it so it is easy to change, record it in `docs/DECISIONS.md` as *Claude's*, and list it in the report.
- Everything else in CLAUDE.md holds (writes through `tdc_` functions, `TDC (Error)` + `console.error` on every failure, a test for every new function, new player-referencing tables into `private.tdc_merge_players`, LF and tabs, docs written once in place).
- Save this prompt as `docs/design/cuescore.md` first and add the work to `docs/STATUS.md`.
- **Import only.** Updating an imported event (a league's next night) comes later, attached to each event — don't build it.
- Branch `production`. Nothing to `main` and no migration pushed to the live database until UV has checked. Commit at the end (don't push) and give one commit subject.

#### What UV wants
An owner-only page where he pastes a CueScore event link and the whole event comes in:
1. **Paste** the link.
2. **Automatically:** the event is fetched, prepared in our format (event, stages, bracket or standings, fixtures, matches, frames, players) and shown as a preview. Nothing is saved yet.
3. **Save:** imported in one go and published.
4. **Done:** a link to the event, and every new walk-in with their share link, so UV can send any player (e.g. Tiago Van Niekerk, never on our site) a link to see their stats. When that player signs up, a director connects the walk-in to their account with the existing connect (merge) flow — nothing new for that.

Imported events become real competitions on our site, so the existing event and player pages show them.

#### The page: `/staff/import/`
- Owner only (the site owner check), in the staff area beside the other owner tools.
- Accepts any CueScore event link (`/tournament/<name>/<id>`, `/tournament/v2/<name>/<id>`, `/event/<name>/<id>`) or a bare ID.
- Preview shows: event card (name, dates, organiser, CueScore venue name, game, race to, format); stages with the bracket or standings; counts (players, matches played, frames, whether frame detail exists); the **players list**; **our standings worked out from the import beside CueScore's**, any difference flagged.
- Players list: every CueScore player marked **Linked** (CueScore ID already linked to one of ours), **Suggested** (exactly one of our players with the same name, or among several the one with an account (UV, 18 Dec: "Suggest the account") — UV can change it) or **New walk-in**. UV can change any row to another existing player or to a new walk-in. Never link on name without it being shown here.
- Byes and placeholders (e.g. "bye sabf gp 1") are not players.
- **Already on our site:** if the event, or any of its fixtures, already carries its CueScore ID, the preview says so with a link to ours, and Save is off. (8-Ball Mainstream 2026-27 is CueScore 90115612: its fixtures carry CueScore team match IDs in `tbl_fixtures.external_ref`.)
- **Formats:** at least singles round robin, single and double elimination, groups then knockout, and team leagues. Anything else: the preview says what isn't supported yet, and Save is off — never a half import.
- Mobile first, in the site's current UI (`docs/design/new-ui.md`, `docs/design/in-place-editing.md`).

#### Fetching (server only — an Edge Function, never the browser)
| Call | Gives |
|---|---|
| `https://api.cuescore.com/tournament/?id=<id>` | Event, standings, every match (team matches with `properties.matchsetup` lineups and lag/B&F totals) |
| `https://api.cuescore.com/tournament/?lang=en&participants&id=<id>` | Participants |
| `https://api.cuescore.com/match/sub/all/?tournamentId=<id>` | Every sub-match (frame) of a team event: players, score, `lagWinner`, `runoutsA/B`, times, `parentId`. ~7 MB for a 12-team league |
| `https://api.cuescore.com/match/?matchId=<id>` | One match or frame, same fields |

Public, no key, beta ("use at your own risk"): keep the raw responses with each import for checking. No emails, phones or dates of birth exist in it.

#### Our format (proven on 18 Dec by hand on 8-Ball Mainstream Round 8 — 125 frames matched CueScore exactly)
**Players:** a new table linking a CueScore player ID to one of our players (one of ours may have several CueScore IDs — CueScore has duplicates, e.g. Jason Govender is 53472898 and 87043873). Into `private.tdc_merge_players`. New walk-ins take CueScore's first and last name and are created the way the site already makes walk-ins.

**Event:** the competition stores its CueScore ID (unique) and shows "Imported from CueScore" with a link. Not sanctioned. Status as CueScore's (finished events finished). Published.

**Frames (where CueScore has them):**
| CueScore | Ours |
|---|---|
| Sub-match `matchno` | `frame_no` / `lineup_slot` |
| Frames 1–5 (home pos n v away pos n) | Lineup order; our rotation equals CueScore's |
| `lagWinner` A / B | `break_side` home / away |
| Winner's `runouts` > 0 | `result_event = 'break_and_finish'`, else `'win'` |
| A penalty ("Did not attend") | `result_event = 'default'` to the side given the win |

**Matches without frame detail** (e.g. 59804662: race to 3, results typed in, lags and B&Fs empty): keep the right frames won and lost for each player without inventing lags, B&Fs or order. Choose between `tdc_set_match_override` and frames recorded as results only, and record why.

**Write path:** as the owner, through the `tdc_` functions where they fit — for team matches the proven path is `tdc_submit_lineup` (home, away) → `tdc_record_frame` per frame (winner, break side, result) → `tdc_submit_card` (home, away); CueScore IDs on fixtures in `external_ref`. Where a function can't take history, say why and record it. Check every frame's players and every final score against CueScore before finishing. **All or nothing.**

**Notifications:** an import tells nobody anything. Lineup locks create `lineup_locked` rows whose `created_at` is not the transaction time (on 18 Dec a cleanup by `now()` missed them), so remove whatever the import created by match, competition and kind before `pushed_at` is set — and check no push went.

#### Done when
1. `npm run check`; `npx supabase db reset`; `npx supabase test db`; `tools/page-check/` on `/staff/import/` at 420 and 1280, as the owner, a player and signed out (a non-owner can't open it or call the function).
2. Locally, paste https://cuescore.com/tournament/Gauteng+mens+trials+SABF+2025/59804662 :
   - preview: singles round robin, 16 players (the bye left out), race to 3, no frame detail; standings match CueScore's — 1st Jason Govender 10–2, 2nd Yuvan Naidoo 8–4, … Tiago Van Niekerk 7–5;
   - Save, then Done lists the new walk-ins with share links; Tiago Van Niekerk's page shows his 7–5;
   - pasting the same link again says it is already on our site.
3. Pasting Rivonia BC 8MTL (90115612) says 8-Ball Mainstream already has it.
4. Check whether a signed-out visitor can open a walk-in's player page (Tiago's link depends on it). If not, report it and propose the smallest change — don't change who can see what without UV.
5. On the live database UV will then paste the same Gauteng trials link (expected: Linked or Suggested — UV, Denver Mahabeer, Jason Govender, Lucas Phofa; existing walk-in Prem Rajoo; 11 new walk-ins), then an event he picks.

#### Report
What was built, where; the format mapping; every *Claude's* decision; anything not supported; the test results; one commit subject.

## 2. The addition (UV, 18 Dec, 14:05)

Addition from UV (18 Dec, 14:05), no need to stop what you're doing:

Formats seen in my CueScore history. Test against these:
- format 8, league: 90115612 (team, frames via sub/all), 20006098 (singles, race to 5), 77398984 (666 matches). Status can stay "Active" long after the event ends.
- format 4, round robin / groups: 59804662 (one group; 58 of 136 matches have a penalty: byes, no-shows), 49424431 (groups then knockout to a final).
- format 1, single elimination: 80491657, 56061907 (defaultRaceTo 0, race differs by round), 80637472, 62718097 (7 unplayed matches), 26102215.
- format 2, double elimination: 49145539 (per-frame "frames" on 20 matches), 29813713.
- format 32, unknown: 84505234 (rounds plus "winnerQualification"). Work out what it is, or mark it unsupported.
Treat as unsupported until proven: handicaps, sets, innings/high breaks, doubles and scotch doubles. Don't trust CueScore's status; work out finished or not from the matches.

Format sweep, add to "Done when": preview (no Save) every ID above. For each, report whether it's supported and whether our standings or bracket matches CueScore's. Fix what fails within the supported formats; anything still failing stays unsupported (Save off) and goes in the report.

## 3. Built (18 Dec)

### 3.1 Where

| Part | Where |
|---|---|
| The page | `/staff/import/`: `src/staff/import/index.html`, `scripts/staff-import.js`, styles in `staff.css`; its tile on `/staff/` |
| Reading CueScore | `supabase/functions/cuescore-import/`: `cuescore.ts` (pure: CueScore's event made ours), `index.ts` (who may, fetching, the call) |
| Building it | `supabase/migrations/20261218143000_cuescore_import.sql`: `public.tdc_cuescore_import` and its `private.tdc_cuescore_*` helpers |
| Kept | `tbl_cuescore_players` (CueScore ID → our player), `tbl_cuescore_imports` (each import, CueScore's raw answer gzipped), `tbl_competitions.cuescore_id` |
| The event's page | "Imported from CueScore" and a link (`competition.js`, from `settings.cuescore_id`) |
| Tests | `supabase/tests/206_cuescore_import.test.sql`, `cuescore-import/cuescore.test.ts` (synthetic names), page check `staff-import` |

### 3.2 The format mapping

| CueScore | Ours |
|---|---|
| format 1 | single elimination |
| format 64 | double elimination (an unplayed reset final is dropped) |
| format 4, one group, no knockout | round robin |
| format 4, groups then a knockout | groups then knockout, the groups redrawn by our snake seeding |
| format 8, singles | round robin, each pair meeting as often as CueScore's do |
| format 8, teams | a league, one season, its teams and nights |
| format 128, teams (UV, 19 Dec) | one tournament of teams, a round robin, every match a team card; its round of each team against itself a tournament beside it, groups named after the teams (`docs/systems/tournaments.md`, "A team round robin") |
| format 2 (double elimination into a single-elimination knockout), 32 (a knockout qualifier with no final), any other | not supported |
| `defaultRaceTo`, or what the scores show | the win condition: race to N if every winner reached N; else fixed frames N if every match adds up to N (draws if any tied). A round with its own race gets round rules |
| `discipline` | 8-ball, 9-ball, 10-ball, blackball, snooker. "International Rules" is 8-ball |
| A match: `scoreA`, `scoreB` | the director's final score, "From CueScore" (3.3) |
| `penalty` (flags: 1 or 16 side A out, 2 or 32 side B out) | a knockout: a walkover to whoever went through; a table: not counted |
| A bye, "Walk over", "Winner of …", "PSA 33", player 0 | nobody |
| `starttime`, `stoptime` | the match's times |
| A team night's frames (`sub/all`): `matchno` | `frame_no` |
| `lagWinner` | `break_side` (`lag_each_frame`) |
| runouts, by the winner who broke | `break_and_finish` |
| a frame given by penalty | a default |
| `individualMatchSetup` | the lineup order and the rotation |
| CueScore's match IDs | each fixture's `external_ref` |

### 3.3 *Claude's* decisions

- **A score without frames is kept as the director's final score**, not as frames. Most CueScore matches (every one in the sweep but one league and 20 matches of one knockout) say only 3–1. Made-up frames would put frames in the record that nobody played, and frames are the only record (CLAUDE.md §5.1). The override is its own visible record, as a director's score is. Frame statistics simply have none from it.
- **Fixed frames read from the scores.** The trials say race to 3, best of 3 sets, but every match is 3–0 or 2–1: three frames a match. Reading race to 3 would make 2–1 unfinished.
- **A forfeit in a table is not counted**, because CueScore leaves it out of its standings (the trials' 58 penalties). In a knockout it is a walkover.
- **A 0–0 nobody played**: in a league that allows draws it is a draw, as CueScore counts it (77398984); otherwise it is not counted, and the preview notes it.
- **Finished** is worked out from the matches: none left to play.
- **Singles leagues come in as round robins**, since our leagues are teams.
- **A knockout is laid onto our standard draw**, walked back from the final. If CueScore's draw is not ours, the import is refused rather than made to fit.
- **The league has no venue**, and the event shows CueScore's venue name in the preview only: it is not one of ours.
- **New walk-ins belong to The Dive Club**, made by `tdc_create_walk_in`.
- **A league's walk-ins are placed directly** (`private.tdc_put_league_entrant`); the public function takes account holders only.
- **League frames:** each frame's seat is written as CueScore has it, reserves included. A lineup position CueScore names nobody for takes whoever played its first frame. Approval is none: the cards are signed by the import.
- **A suggestion is chosen by default**, shown as Suggested, so UV sees each before saving.
- **Save reads CueScore again** rather than trusting what the page holds, and keeps the raw answer.
- **The preview is the real build, rolled back**, so what it shows is what Save makes.
- **The page is the site owner's** (`tdc_can_edit_titles`, as the titles and events pages).

### 3.4 The format sweep (18 Dec, preview only, on a local copy)

| ID | CueScore | Ours | Matches CueScore's? |
|---|---|---|---|
| 59804662 | 4, one group | round robin, 16 players, 3 frames a match | Standings: yes, every row (Jason 10–2, Yuvan 8–4, Tiago 7–5) |
| 49424431 | 4, 8 groups then a knockout | groups then knockout, 32 players | Standings and bracket: yes |
| 20006098 | 8, singles | round robin, race to 5 | Standings: yes |
| 77398984 | 8, singles, 666 matches | round robin, 2 frames, draws | Standings: yes, once its 0–0s counted as draws |
| 90115612 | 8, teams | team league, 12 teams, 48 nights | Already on our site (8-Ball Mainstream). Built as new on a copy: the table matches |
| 80491657, 56061907, 80637472, 62718097, 26102215 | 1 | single elimination | Bracket: yes, every result in its place. 56061907's races differ by round: round rules |
| 68647354, 69827959 | 64, 8 players | double elimination | Bracket: yes (69827959 unfinished) |
| 14228119 | 64, 17 players | — | Refused: its draw is not laid out as ours |
| 49145539, 29813713 | 2 | — | Not supported: double elimination into a knockout |
| 84505234 | 32 | — | Not supported: a knockout qualifier with no final, 244 players into several winners |
| 86754742 | 8, teams | — | Refused: a player on two teams |

### 3.5 Not supported yet

Formats 2 and 32; a double elimination whose draw is not ours; handicaps, sets, innings, high breaks, doubles and scotch doubles; a round robin into a knockout; groups with no knockout; groups that do not send the same number through; a team event that is neither a league nor a team round robin (128); format 128 with single players; a player on two teams; doubles frames; a night that is not one frame for every pair. **Updating an imported event** is the next step (§1, "Import only").

### 3.6 Can a stranger see a walk-in? (Done when 4)

**No.** `/players/?p=` is for signed-in visitors only, and a walk-in has no short link. So Tiago's link asks a stranger to sign in. The smallest change, for UV to decide: let the players page show a read-only profile signed out (`tdc_player_profile` for anon), for a walk-in, or for anyone who played in a listed event. Nothing about who can see what was changed.
