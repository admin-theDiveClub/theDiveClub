# Points

The points page where UV tunes formulas, the formula module behind it, and the title ladder. UV's rules, and what is open with him, are `docs/design/points-and-tiers.md`.

## What's true now

- **No player has points yet.** Nothing is worked out, stored or shown to players.
- **Built:** the formula module; the owner's page `/staff/points/`, with one scenario, sliders, live low and high totals, every data point, and a space to write formulas; one real formula, profile completeness; and the title ladder's list, at `/staff/titles/`.
- **How UV works with it:** he describes a formula in plain words or pseudo code, using the page's data points; Claude adds it to the code; it then gets sliders by itself, and UV judges it on a scenario.
- **Weights are not saved**, and the page reads no real matches. Both are step 5, below.
- **Points come from frames and are never the record.** A removed match will take its points with it.
- **Guests and walk-ins, with no account, earn nothing.** An ID verified is one bonus in profile completeness and carries into nothing else.
- **Doubles is left out of points for now** (UV).
- **Every time the site defines new data, this page is updated too** ("When new data is defined").

| Part | Where |
|---|---|
| The formulas, scenarios, data points and engine | `src/scripts/points-formula.js` (`TDCPoints`) |
| The points page | `src/staff/points/index.html`, `points-tuning.js`, `points-tuning.css` |
| The title ladder | `src/staff/titles/index.html`, `title-ladder.js`, `title-ladder.css`; `tbl_title_groups`, `tbl_titles` |
| Tests | `node --test tools/points-tests/points-formula.test.js` |

**Who may open them.** The points page: an owner, of the venue chosen on it. That gate is the page's alone, since everything on it is public code and nothing is written; the database must check from step 5. The titles: The Dive Club's owner only, checked by the database. The formulas can be read by anyone who finds the script, which matters only once real points arrive.

## The formula module

One pure file: `calculate(scenario, formulas, weights)` gives points a person, with a breakdown. No page, database or clock in it, so the page runs it live, Node tests it, and real points can use the same code later.

| Level | Runs once a person | From |
|---|---|---|
| `player` | always | Profile and history: the fixed bonuses |
| `frame` | for each complete frame | That frame, as they saw it |
| `match` | for the match | The match |
| `tournament` | if the match is in one | The tournament |
| `league` | if the match is in one | The season |

**Everything is from that person's point of view:** `d.frame.won` means their side won. Officials have no side, so it is false for them.

## Adding a formula

```js
{
	id: 'stolen_frame',           // never reused: saved weights find a formula by this
	level: 'frame',
	who: 'players',               // or everyone, td, ld, captain, scorer, referee
	stream: 'play',               // the kind of points: hidden from players, who see one total
	label: 'Won after the opponent broke in',
	weights: {
		bonus: { label: 'Points', value: 100, min: 0, max: 500, step: 5 }
	},
	calc: (d, w) => (d.frame.won && d.frame.opp_break_outcome === 'in' ? w.bonus : 0)
}
```

`calc` is ordinary JavaScript and may give a negative number. It reads:

| Name | Holds |
|---|---|
| `d.me` | Side, has an account, signed, roles, profile, history |
| `d.frame` | The frame (frame level only, else null) |
| `d.match` | The match, and this person's counts in it |
| `d.rules` | Every match setting, as frozen on the match |
| `d.tournament`, `d.league` | Their settings and this person's entry; null if the match is not in one |
| `d.site` | Site-wide figures, such as average frames a match |

The full list is `DATA` in the module, which the page shows; a test checks every path exists. Match settings need no entry: the page lists them from `TDCMatchDef`.

## Rules in the engine, not in a formula

| Rule | How |
|---|---|
| No account, no points | `points` is 0; `would_earn` keeps what it would have been (*Claude's*) |
| Social cap | `social_cap` on the weight set: 1 match an opponent a week, 0 turns it off. Past it, frame and match formulas stop; player formulas and career counts carry on (*Claude's*) |
| Complete frames only | Abandoned and unfinished frames are not counted |
| A director's score | Decides `match.won` and the side's frames; the frame counts stay as played |
| A formula that fails | Counts as 0 with a warning on the page, never a silent low score |
| A saved weight or formula that no longer exists | A warning |

**Locked results are not enforced by the engine.** UV wants value placed on the story once data is locked, and locking rewarded: `d.match.locked` and `d.me.signed` are there for the formulas he describes.

## When new data is defined

**Every time the site defines new data, add it to `DATA` and the views in `points-formula.js`, in the same change** (and to the read of real matches, once there is one), since a data point the page doesn't know can earn nothing. A match setting in `TDCMatchDef` needs nothing more.

**What counts:** something a player does, or how they play or use the club. **What doesn't** (*Claude's*): a setting, a director's bookkeeping, how something was paid, devices and sign-in, decoration, nationality, anything the venue owns. A new format adds nothing either: its matches are matches, and a bye is none.

**A pro event** (`docs/design/pro-events.md`) adds nothing: its players are walk-ins, and whether pro results ever count is UV's, later.

**A CueScore import** (`docs/design/cuescore.md`) adds nothing (*Claude's*): its matches are matches and its players ours or walk-ins. Most come with a score and no frames, so a frame-level point finds nothing in them. Whether imported events count is UV's, later.

**An account's deletion** (`foundations.md`, "Deleting an account": `tbl_account_deletions`, `tbl_players.deleted_at`) adds nothing: it is bookkeeping, and the notification kinds `league_team_full` and `account_kept` are messages. The frames a deleted player played stay and count.

**A championship** (`tournaments.md`, "Championships") adds nothing: it groups events, and a category is a label on a series.

**No data point for "won this tournament" yet:** it waits for the tournament win state (STATUS 0n).

Where the less obvious ones will be read from, when the real read is built:

| Data point | From |
|---|---|
| `me.profile.uses_app`, `app_days` | `tbl_player_devices`: rows with `installed`, and the sum of their `days_seen` |
| `me.profile.top_ups`, `credits_bought` | `tbl_credit_top_ups`, status `paid`, at the club or online |
| `me.profile.shop_orders`, `shop_credits` | `tbl_shop_orders`, not cancelled |
| `me.profile.shop_collected` | The same, status `collected` |
| `me.overruled`, `me.accepted` | `tdc_card_discrepancies`' rule over `tbl_frame_edit`, and `tbl_frame_change_accept` |
| `match.resets` | `tbl_league_match_resets` |
| `match.doubles` | Rows in `tbl_match_side_players`. A doubles match is to earn nothing for now |
| `frame.my_points`, `opp_points` | A padel game's `tbl_frames.points`, counted; a snooker frame's `home_points` and `away_points`, typed in |

## The formulas

### Profile completeness

UV's first, for everyone, officials included (*Claude's*). Almost the base for anyone who uses the site, so it should stay close to insignificant.

```text
total = ( picture + display name + name and surname + ID verified
          + notifications + sign-in methods ) x multiplier
```

Each property is worth 0 to 1 and has its own slider (in general a property may run from −1 to 1).

| Property | Counts when | Will be read from |
|---|---|---|
| Picture | One is added | `tbl_players.avatar_path` |
| Display name | Set (sign-up asks for it, so nearly always) | `tbl_players.display_name` |
| Name and surname | Both set | `first_name`, `last_name` |
| ID verified | Checked by staff, not revoked | `tbl_identifier_verifications` |
| Notifications | On, on at least one device (a dead phone's still counts; *Claude's*) | `tbl_push_subscriptions` |
| Sign-in methods | Methods ÷ 2 (*Claude's*) | **No influence for now** (UV: perhaps never, as a security matter). Its slider starts at 0; don't read `auth.identities` until UV decides |

The sliders' starting values are *Claude's*, only so the page opens with a number.

## The page

- **Weights.** Each has a low and a high, typed or on a two-thumb slider, so every scenario shows a low and a high total. Low can't pass high. A typed value may go past the slider's end, and the slider grows to fit. They sit in folding groups, by level then formula, as compact as possible (UV).
- **A scenario** (`SCENARIOS`) says what can be changed on its first person, as switches and steppers, beside the weight each one drives. Changes last until a reload, Reset, or another scenario.
- **Results:** the two totals stay on the screen (at the foot on a phone, beside the weights on a PC); the breakdown folds away.
- **The formula space:** Name, Level, For, and a pseudo code box. **It is only text: nothing runs it.** Copy for Claude adds the name, level and who. The draft stays in this browser.
- **Data points:** searchable and grouped; a tap drops the name in at the cursor. They are `data-no-dots`, as nothing waits.
- **Search:** every word must match a name, description or type.
- **Trap:** number boxes here are `data-control="none"`, or the site turns them into steppers.
- **Trap:** `.points-writer` and `.points-results` are `display: contents` on a phone, or what sticks to the screen could stick only as far as its own box.

## The title ladder

**A list of titles on 100 steps, which UV edits.** Nothing reads it: no player has a step or a title yet. What it is for, and its open questions, are `points-and-tiers.md` §6a.

| Part | How |
|---|---|
| Tables | `tbl_title_groups` (name, position) and `tbl_titles` (group, name, step 1 to 100, an optional note). No direct access. Neither names a player; a later table holding a player's chosen title must go into `private.tdc_merge_players` |
| Who | `private.tdc_can_edit_titles()`: an owner at The Dive Club, as the titles belong to the whole platform. Anyone else is refused reading as well as writing, so players can't find the list |
| Functions | `tdc_title_ladder` reads; `tdc_save_title`, `tdc_save_title_group` add or change; `tdc_delete_title`, `tdc_delete_title_group` delete, a group taking its titles. `tdc_can_edit_titles` is for the staff page's tile |
| The page | Steps down the side, groups across. Empty steps are hidden unless All 100 steps is on. A tap on a cell adds or changes a title, on a group's name renames or deletes it. A new group goes last; they can't be reordered yet |
| **The list lives in the tables, not in any file** | Claude's draft was put in once; a later migration must never put it in again |

**Traps on the page:** titles are plain buttons without the site's button look, since a title's capitals are part of it (T. rex); the dialogs sit inside the card, or the site's field styles don't reach them; the switch sits beside its label, as inside it a tap toggles twice.

A name is unique only within its group (*Claude's*). Only Planet, Galaxy, Universe, Quark and Space Emperor were placed by UV; every other step began as Claude's placeholder.

When a player has a step, it joins `DATA`.

## Still to build

| Step | What |
|---|---|
| 3 | UV's further formulas, each with a scenario, as he describes them (begun: profile completeness) |
| 4 | His scenarios A to D as presets, changed frame by frame, with roles, settings, history and the cap |
| 5 | Named weight sets in an owner-only table, saved through `tdc_` functions; an owner-only read of real matches and site-wide figures, read only |
