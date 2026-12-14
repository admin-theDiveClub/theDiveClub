# Points

The tuning page and its formula. The concept and UV's rules are in `docs/design/points-and-tiers.md`; §9a there says how the page came to be this shape.

**Built so far (6 Nov): the formula module and its tests; `/staff/points/` with one scenario, sliders and live points, the data points list and the formula space; UV's first formula, profile completeness.** Weights are not saved and real data is not read yet. Real points are not worked out or shown anywhere.

## The formula module

`src/scripts/points-formula.js` (`TDCPoints`) is one pure file: `calculate(scenario, formulas, weights)` gives points per person, with a breakdown. It has no page, no database and no clock, so the page can run it live, Node can test it, and real points can reuse it later.

| Level | Runs | From |
|---|---|---|
| `player` | Once a person | Profile and history: the fixed bonuses |
| `frame` | Once a person, per complete frame | That frame, as they saw it |
| `match` | Once a person | The match |
| `tournament` | Once a person, if the match is in one | The tournament |
| `league` | Once a person, if the match is in one | The league season |

**Everything is from that person's point of view:** `d.frame.won` means their side won. Officials have no side, so `won` is false for them.

## Adding a formula

UV writes it in the page's formula space (or just describes it); Claude adds it to `FORMULAS` in the module:

```js
{
	id: 'stolen_frame',           // never reused: saved weights find a formula by this
	level: 'frame',
	who: 'players',               // or everyone, td, ld, captain, scorer, referee
	label: 'Won after the opponent broke in',
	weights: {
		bonus: { label: 'Points', value: 100, min: 0, max: 500, step: 5 }
	},
	calc: (d, w) => (d.frame.won && d.frame.opp_break_outcome === 'in' ? w.bonus : 0)
}
```

`calc` is ordinary JavaScript, so any operator works. It may return a negative number. It reads:

| Name | Holds |
|---|---|
| `d.me` | Side, has an account, signed, roles, profile, history |
| `d.frame` | The frame (frame level only; otherwise null) |
| `d.match` | The match and this person's counts in it |
| `d.rules` | Every match setting, as frozen on the match |
| `d.tournament`, `d.league` | Their settings and this person's entry; null if the match is not in one |
| `d.site` | Site-wide stats, such as average frames per match |

The full list is `DATA` in the module, which the page will show. A test checks that every path in it exists. Match settings are not listed there: every key of `d.rules` is available, and the page will list them from `TDCMatchDef`.

## When new data is defined

**Every time the site defines new data, the points page is updated too** (UV, 6 Nov; `CLAUDE.md` §3). Add it to `DATA` and the views in `points-formula.js`, and to the read that fills a real match. A new match setting in `TDCMatchDef` needs nothing more.

**The competitions redesign's tables (3 Dec; migrations `20261203083444` to `20261203083455`, step 2, pushed at the switch 3 Dec):** nothing added. They hold today's leagues, tournaments, teams and entries in a new shape; nobody's numbers changed at the switch, and a player's singles numbers count only frames with one player a side (`docs/design/competitions.md` §7). Revisit when step 5 builds the one standings builder (Claude's call). Stage 3's row 3 (3 Dec) adds `tbl_fixtures.no_table` and `notes`, and row 5 `tbl_series.venue_id`, `side_size` and `next_match_number`: none is player data; nothing added.

**The tournament page's settings (5 Dec; migrations `20261205002739`, `20261205002934`, `20261205003207`):** nothing added: a series' own name (`tbl_series.name_own`), whether matches start on their own (`tbl_stages.auto_start`) and a match's own win condition before it is made (`tbl_fixtures.rules`, frozen onto the match's rules as a round's is) are settings, not something a player does.

**A league season on the tournament page (7 Dec; migration `20261207110424`):** nothing added: a season's notes (`tbl_competitions.notes`) and its schedule settings (`tbl_competitions.schedule`) are settings, not something a player does.

**Paying in one step (11 Dec; migration `20261211115734`):** nothing added: how an entry or buy-in was paid (on the site or by hand) and Pay on the site are money, not play.

**Sanctioned (14 Dec; migration `20261214110000_owner_events`):** nothing added: `match.sanctioned` and `tournament.sanctioned` were in `DATA` already and can now be true; who set it and when is bookkeeping.

**A changed fee (PM9, 11 Dec; migration `20261211143648`):** nothing added: the rest of a raised fee marked paid by hand (`rest_paid_at`) is money, not play.

**Nationality (12 Dec; migration `20261212094815`):** nothing added: where a player is from is not play.

**A league's nights (7 Dec; migration `20261207140411`):** nothing added (Claude's call): a night's own rules (`tbl_stages.rules`) and the season's tables (`schedule.tables`, `tables_per_match`) are settings. A director's published score for a league match is the record a tournament's already is (`tbl_match_result_override`); it names no frames to a player, so nobody's frame numbers change, and the league's standings alone count it.

**Team leagues and the season formats (7 Dec; migration `20261207154642`):** nothing added (Claude's call): a team's order (`tbl_members.seat`), which night a tournament belongs to (`tbl_competitions.night_stage_id`) and the points a finishing place earns (`schedule.place_points`) are settings. A finishing place is counted from a tournament's fixtures when the league's table is read and kept nowhere; a league's place points are that league's standings value, not a number of the player's own. Who is here on a night is not kept at all.

**Using the app (13 Nov; migration `20261113164109_player_devices`):** `me.profile.uses_app` (has opened the installed app on any device) and `me.profile.app_days` (the days they did) are in `DATA` and `fillPerson`. They will be read from `tbl_player_devices`: any row with `installed` true, and the sum of those rows' `days_seen`. Recording started with that migration and nothing before it can be recovered. No formula uses them yet, and the real read is not built.

**League fixtures by hand and tournament matches off the draw (30 Nov; migrations `20261130130417`, `20261130132015`):** nothing added: a match's tournament link and the round it came off are bookkeeping for the director, not something a player does (Claude's call).

**Swiss (28 Nov; migration `20261129003000_swiss`):** nothing added: a Swiss round is matches like any other; a bye is a table's win, not a match (Claude's call).

**Groups then knockout (28 Nov; migration `20261129001000_groups_knockout`):** nothing added: groups and knockouts are matches like any other (Claude's call).

**Round robin (28 Nov; migration `20261128233000_round_robin`):** nothing added. A tournament table's points, wins, draws and frames are counted from the same matches the profile already counts; the columns are how a director ranks a table (Claude's call).

**Double elimination (28 Nov; migration `20261128214828_double_elimination`):** nothing added. `format_options` is how a tournament is shaped, not how anybody played; a losers'-side match is a match like any other, counted from its frames (Claude's call).

**The second buy-in (28 Nov; migration `20261128213415_second_buy_in`):** nothing added. A buy-in is a payment record for a tournament; whatever the player then plays is counted from their frames as always (Claude's call).

**The device manager (28 Nov; migration `20261128132115_device_manager`):** nothing added. Which sessions an account has, and which TV a phone allowed, is sign-in bookkeeping about devices, not how anybody plays or uses the club; whether people use the app is already `uses_app` (Claude's call).

**Signing in a TV with a phone (28 Nov; migration `20261128123827_device_login`):** nothing added. A sign-in request is bookkeeping, gone within a day, and says nothing about how anybody plays or uses the club (Claude's call).

**Draft scores and the draw's lag (27 Nov; migrations `20261127153139_draw_lag`, `20261127154848_draft_scores`):** nothing added. `tbl_match_result_override.published_at` says when a director's score starts to count, not how anybody played; the draw's `track_breaks` and `first_break_side` are the match's own rules and lag, already on the match (Claude's call).

**Wallpapers (27 Nov; migration `20261127154632_wallpapers`):** nothing added. A wallpaper is decoration for a screen, not how a player plays or uses the club (Claude's call).

**Tournament walk-ins and connecting them (27 Nov; migration `20261127134429_tournament_walk_ins`):** nothing added. A connection request is bookkeeping, gone once answered, and a connected walk-in's frames become the account's through the merge, where they are already counted (Claude's call).

**Receipt emails (24 Nov; migration `20261124170346_shop_receipt_emails`):** nothing added. The email switches and the queue say how a player likes to be told, not how they play or use the site; the orders behind the emails are already counted above (Claude's call).

**Team stars (25 Nov; migration `20261125145821_team_star_counts`):** nothing added. `tdc_team_star_counts` only counts frames already on the page (who won, who broke, B&F) per team; nothing new is stored.

**Recurring tournaments (25 Nov; migration `20261125130921_recurring_tournaments`):** nothing added. Recurring and the series id belong to the tournament, not to a player; a player's tournaments and wins are already counted from entrants and finals, and points across a series' nights are a later feature that will read `series_id` (Claude's call).

**A tournament's picture (24 Nov; migration `20261124150322_tournament_pictures`):** nothing added. It belongs to the tournament, not to a player, and says nothing about how anybody plays (Claude's call).

**The staff queue (24 Nov; migration `20261124155021_shop_staff_orders`):** `me.profile.shop_collected` (orders they collected) is in `DATA` and `fillPerson`. It will be read from `tbl_shop_orders`, the rows whose status is `collected`. How an at-club order was paid (cash or card) and who handed it over are the club's, not the player's: nothing added for them (Claude's call). No formula uses it yet, and the real read is not built.

**Shop orders (24 Nov; migration `20261124152509_shop_orders`):** `me.profile.shop_orders` (orders placed and not cancelled) and `me.profile.shop_credits` (the credits those orders cost) are in `DATA` and `fillPerson`. They will be read from `tbl_shop_orders`, the rows whose status is not `cancelled`. No formula uses them yet, and the real read is not built.

**The shop's products and cart (24 Nov; migration `20261124125407_shop_products_and_cart`):** nothing added. Products are the venue's, not a player's; the cart is emptied and refilled, so it says nothing lasting about a player (Claude's call, DECISIONS 24 Nov). Stage 3's orders will be data points (what was bought, how often).

**Buying credits (24 Nov; migration `20261124112328_credit_top_ups`):** `me.profile.top_ups` (how many credit top-ups they have had confirmed as paid) and `me.profile.credits_bought` (the credits those brought) are in `DATA` and `fillPerson`. They will be read from `tbl_credit_top_ups`, the rows with status `paid`. Points never turn into credits (DECISIONS 6 Nov); these only count what was bought.

**Payments (10 Dec; migrations `20261210122346_payment_connections`, `20261210131153_online_top_ups`, `20261210135623_payment_notices`):** nothing added. A venue's payment accounts are the venue's, not a player's, and PayFast's notices are PayFast's records of a payment; a top-up paid online is a top-up, counted by `top_ups` and `credits_bought` once paid, whichever way it was paid (Claude's call).

**Discrepancies on a team card (17 Nov; migration `20261117054351_card_discrepancies`):** `me.overruled` (how many of their lag or result entries somebody else changed, a captain's signature counting as an entry) and `me.accepted` (how many changes to their entries, or their side's, they accepted with the blue tick) are in `DATA` and `fillPerson`. They will be read from `tdc_card_discrepancies`' rule over `tbl_frame_edit` and from `tbl_frame_change_accept`. No formula uses them yet, and the real read is not built.

**A league night reset (18 Nov; migration `20261118120357_league_night_reset`):** `match.resets` (how many times the league director reset the night back to lineups) is in `DATA`, `fillScenario` and the match view. It will be read as the count of the match's rows in `tbl_league_match_resets`. No formula uses it yet, and the real read is not built.

**Doubles (19 Nov; migration `20261119124608_doubles_matches`):** `match.doubles` (more than one player a side) is in `DATA`, `fillScenario` and the match view. It will be read as whether the match has rows in `tbl_match_side_players`. **UV, 19 Nov: doubles is left out of points for now**, so when the real read is built a doubles match earns nothing; no formula uses the flag yet.

## Rules in the engine, not in a formula

| Rule | How |
|---|---|
| Guests and walk-ins earn nothing | `has_account` false: `points` is 0, and `would_earn` keeps what it would have been (Claude's, for UV to judge). An ID verified is not part of this: it is one bonus in profile completeness and carries into nothing else (UV, 6 Nov) |
| Social cap | `social_cap` on the weight set (default 1, 0 is off). Once a person's earlier social matches against this opponent this week reach it, frame and match formulas stop. Player formulas carry on, and career counts still include those frames (Claude's, for UV to judge) |
| Complete frames only | Abandoned and in-progress frames are not run or counted |
| A director's score | Decides `match.won` and `side_frames_won`; the frame counts stay as played |
| A formula that fails | Throwing, or returning anything but a finite number, counts as 0 and adds a warning, shown on the page: never a silent low score |
| Stale saved weights | A saved weight or formula that no longer exists adds a warning |

**Locked data is not enforced by the engine.** UV wants value placed on the story once data is locked, and locking rewarded; `d.match.locked` and `d.me.signed` are there for the formulas UV describes.

## Tests

No install needed:

```text
node --test tools/points-tests/points-formula.test.js
```

Most formulas in the test file only prove the engine. The profile completeness tests are for the real one.

## The formulas

### Profile completeness (UV, 6 Nov; level `player`, for everyone)

Almost the base for anyone who uses the site, so it should stay close to insignificant. Each property is a value in 0 to 1 (a property's general range is -1 to 1), each with its own slider; they are added, then multiplied at the end.

```text
total = ( picture + display name + name and surname + ID verified
          + notifications + sign-in methods ) x multiplier
```

| Property | Data point | Value | Will be read from (step 5) |
|---|---|---|---|
| Picture added | `me.profile.has_picture` | 1 or 0 | `tbl_players.avatar_path` |
| Display name added | `me.profile.has_display_name` | 1 or 0 | `tbl_players.display_name`; sign-up asks for it, so nearly always 1 |
| Name and surname set | `me.profile.has_full_name` | 1 if both | `first_name`, `last_name` |
| ID verified | `me.profile.id_verified` | 1 or 0 | `tbl_identifier_verifications`, not revoked |
| Notifications enabled | `me.profile.notifications_enabled` | 1 or 0 | A row in `tbl_push_subscriptions`: on, on at least one device; a dead phone's row still counts |
| Sign-in methods | `me.profile.sign_in_methods` | Methods ÷ 2, at most 1 (Claude's) | **No influence for now** (UV, 6 Nov: perhaps not to count at all, as a security matter): its slider starts at 0, to be settled with the values. Would read `auth.identities`; do not read it for the real data until UV decides |

The sliders' starting values (each 0.5 to 1, sign-in methods 0, multiplier 5 to 10, so 12.5 to 50 with everything done) are Claude's, only so the page opens with a number. It is `who: 'everyone'`, so an official earns it too.

A formula's `parts` gives the breakdown's rows, in points, and a test checks they add up to its amount.

### Scenarios

`SCENARIOS` in the module. Each has `people` and an `edit` list saying what can be changed on the first person, which the page draws as switches and steppers. Edits last until the page is reloaded, Reset is pressed or another scenario is chosen.

## The page

`src/staff/points/index.html`, `src/scripts/points-tuning.js`, `src/stylesheets/points-tuning.css`. The hub tile (`staff-hub.js`) shows for owners only, like the board's, and the page says "This page is for owners only" to anyone else.

**That gate is the page's alone so far.** Everything on the page is already public code, and it reads and writes nothing in the database beyond the staff check. The database starts checking in step 5, when there is something to guard.

| Part | How |
|---|---|
| Scenario and weights | UV, 6 Nov: as compact as possible. Each formula's weights get a row by themselves, in folding groups: a filled band for a level (`.points-band`), a green line down the left holding a formula's rows, with its own low and high on its heading (`.points-sub`). A row is the scenario's toggle for that step (or a small stepper for a number), the name, a typed low, a two-thumb range and a typed high. A scenario step with `formula` and `weight` sits on that row; one without sits above the groups |
| Low and high | Every weight has both, so every scenario gives a low and a high total: two runs of `TDCPoints.calculate`, one with each set. `value` is a weight's default and the page's high; `low` is the page's low. Low can never pass high: the other follows. A typed value may go past the slider's ends, and the slider grows to fit. Reset returns both weights and the scenario to the start |
| Streams | Each real formula names a `stream`; the breakdown's lines carry it. Hidden from players, who see one total (UV, 6 Nov) |
| Results | On a phone only the two totals stay on the screen, stuck to the foot; on a PC they sit beside the weights. The breakdown folds away, low and high in columns |
| Formula space | Folds away, open by itself if a draft is in it. Name, Level, For and a pseudo code box. **Nothing parses or runs it**: it is text for Claude (UV, 6 Nov: pseudo code). Copy for Claude adds the name, level and who at the top. The draft stays in this browser only, as a convenience |
| Data points | `DATA` from the module, grouped, plus every `rules` setting read from `TDCMatchDef.SETTINGS`, so a new setting appears by itself. Scope `match` settings (lag winner, referee) are `match.*` data points instead. A tap drops the name in at the cursor without moving the cursor or keyboard. These rows are `data-no-dots`, so they skip the site's button animation (UV, 6 Nov): nothing waits, and the name landing is the feedback |
| Two-thumb range | Two native range inputs laid over one track, only the thumbs taking the pointer. Where they meet, the one that can still move lies on top. Number boxes are `data-control="none"`, or the site turns them into steppers. The switch's size comes from `--switch-height` and `--switch-width`, set smaller on `.points-tune` |
| Search | Every word must match the name, description or type; matching groups open |
| Layout | On a phone the box stays on the screen while the list scrolls; on a PC the writer stays beside the list. `.points-writer` is `display: contents` on a phone, or the box could stick only as far as the writer's own foot; `.points-results` likewise, for the totals |

## The title ladder

**Built 6 Nov: the list and the page UV edits it on. Nothing reads it yet:** no player has a step or a chosen title. The design and its open questions are `docs/design/points-and-tiers.md` §6a.

| Part | How |
|---|---|
| Tables | `tbl_title_groups` (name, position) and `tbl_titles` (group, name, step 1 to 100, optional note), migration `title_ladder`. RLS on, no policy and no grant to the browser. Neither refers to a player, so `private.tdc_merge_players` does not change; a later table holding a player's chosen title must be added to it |
| Who | `private.tdc_can_edit_titles()` is the one place: an owner at the venue with slug `the-dive-club` (UV, 6 Nov). Another venue's owner and The Dive Club's staff are refused, reading as well as writing, so players cannot find the list |
| Functions | `tdc_title_ladder` reads everything; `tdc_save_title` and `tdc_save_title_group` add (`p_id` null) or change; `tdc_delete_title` and `tdc_delete_title_group` delete, a group taking its titles. `tdc_can_edit_titles` is only for the hub's tile, asked only when the person is an owner somewhere |
| Draft | The migration inserts Claude's lists once. **From then on the list lives in the tables, not in any file**, and a later migration must not reinsert it |
| Page | `/staff/titles/`: `src/staff/titles/index.html`, `src/scripts/title-ladder.js`, `src/stylesheets/title-ladder.css`. A table scrolling inside its own box both ways, so the step column and the group row can stick. Empty steps stay hidden unless All 100 steps is on. Each cell's titles are plain buttons with the site's button look taken off, because a title's capitals are part of it (T. rex). The forms are `<dialog>`s inside the card, or the site's field styles do not reach them. The switch sits beside its label, not inside one: inside, a tap toggles it twice |

**The points page gains nothing yet:** the list is not data about a player or a match. When a player has a step, it joins `DATA` in `points-formula.js`.

## Still to build

| Step | What |
|---|---|
| 3 | UV's further formulas, each with a scenario, as he describes them (begun: profile completeness) |
| 4 | Presets A to D, editable frame by frame, with roles, settings, history and the cap |
| 5 | Migration: named weight sets in an owner-only table, saved through `tdc_` functions; an owner-only read of real matches and site-wide stats. Real matches, read only; saving named sets |

**The module is public** like every script, as the board's code is, though nothing links to it. Anyone who finds it can read the formulas. That matters only when real points arrive.

**Gate (Claude's, to tighten before a second club):** the same as the board, owner at a venue. UV is the only owner today.

**A director's score everywhere (28 Nov; migration `20261128144852_director_score_everywhere`):** nothing added. The director's score already existed (`tbl_match_result_override`); the profile's entered frames are worked out on reading and never stored (Claude's call).
