# Tournament formats and the second buy-in

Settled 28 Nov 2026. Not built yet. **UV's answers** are marked as his; the rest are **Claude's defaults, accepted by UV** ("Your defaults are fine for now", 28 Nov), so they are the design until UV changes one. Built pieces move to `docs/systems/tournaments.md`.

Only single elimination generates a draw today. The `format` column already allows `single_elimination`, `double_elimination`, `round_robin` and `groups_knockout`; Swiss is a fifth value still to add.

---

## 1. What already exists and is reused

| Built | Used for |
|---|---|
| `tbl_tournament_fixtures.bracket` is `main` / `losers` / `third_place` | Double elimination's losers' side |
| `loser_of` slot sources, `private.tdc_fixture_outcome` returning the loser | The drops into the losers' side |
| `tbl_tournament_round_rules`, keyed `(tournament_id, bracket, round)` | A side's or a stage's own rules (race to 3 in groups, race to 5 in the knockout) with nothing new |
| The league circle method (`tdc_generate_league_fixtures`) | Round robin and groups |
| The league standings column builder (`tbl_league_standing_columns`, `league-standings-edit.js`) | Ranking a table format, the director's tie-breaks |
| Dragging a pill onto a slot, the picker (`tdc_swap_fixture_player`), already-elsewhere reported not refused | Placing a second buy-in |
| `draws_allowed` in the match rules | Whether a table-format match can be drawn |

---

## 2. Every format carries its own view (UV, 28 Nov)

"Every format will carry its own view. The follow page and draw page should reflect that." A knockout shows its bracket; round robin and Swiss their table; groups each group's table, then the knockout. **Both the draw page and the follow page** draw the format's view (`docs/ui-list.md` item 31).

- **Tabs (UV):** each bracket or group has a tab that shows it alone, "as individual tournaments": double elimination Main · Losers · Grand final; groups A · B · C… · Knockout.
- **All together (UV):** the losers' bracket sits **below** the main bracket.

---

## 3. Double elimination

| | |
|---|---|
| Ends with | **The director chooses (UV, 4 Dec):** a Grand final, or a Plate: the main event a straight knockout, and those beaten in its first round play a knockout of their own. After a Prelim the Plate is the first full round's losers (Claude's reading of UV, 4 Dec; ui-list 106). Drawn on `/sandbox/manage/create/` only (ui-list 102) |
| Grand final | **The director chooses (UV):** one match, or true double (a second match if the losers'-side player wins the first) |
| Drops | **Crossed (UV)**, the standard pattern, so two players do not meet again early |
| The losers' side's own rules | **Yes (UV)**; already possible through the round rules keyed by bracket |
| Seeding and byes | **As single elimination (UV)**: top seeds get the byes |
| Third place | Not offered: the losers' final decides third |

---

## 4. Round robin

| | |
|---|---|
| How many times each pair meets | **The director chooses (UV)** |
| Points | **3 / 1 / 0 (UV)**; a draw only where the match rules allow draws |
| Tie-breaks | **A feature for the director (UV)**: the league's standings column builder, per tournament, with the league's defaults |
| Order of play | Rounds by the circle method; the director starts any match in any order as tables come free |
| The end | The director chooses: the table decides it, or the top N go into a knockout (which is groups then knockout with one group, the same code) |

---

## 5. Groups then knockout

| | |
|---|---|
| Groups | The director sets how many |
| Filling | The site fills them by snake seeding (1, 2, 3, 4, 4, 3, 2, 1…); the director can drag players between groups |
| Through | The director sets how many go through from each group |
| Into the knockout | Crossed: A1 v B2, B1 v A2 |
| The knockout | Single or double elimination, the director chooses |
| Rules per stage | The group stage and the knockout each take their own, through the round rules |

---

## 6. Swiss

| | |
|---|---|
| Pairing | Players on the same score, never a repeated pairing |
| Rounds | The director sets how many |
| Ranking | The same standings builder as round robin |
| The end | The director chooses: the table, or the top N into a knockout |
| Database | A fifth `format` value, `swiss` |

---

## 7. Every format

- **The winner and placings** (1st, 2nd, 3rd…) are worked out from results, never stored, and shown on the poster and the follow page. This is the clean-up list's item 6.
- **The draw follows the confirmed players** in every format until the first match is started, as single elimination does.
- ~~Changing format is still refused while a draw exists.~~ **Changed 29 Nov (UV):** the draw is a draft until a match is started; until then the format may change and the draw is made again for it; then it is fixed (`docs/systems/tournaments.md`, "A draft draw, Clear draw…").

---

## 8. The second buy-in (a club owner's request, via UV)

**UV:** "A second buy in is into the existing tournament. We may already have the ability to add someone back in downstream in a tournament as TD. We just need to add it in as functionality on entrants."

**Placing them already works:** on Run the draw › Bracket the director drags the player's pill onto any slot (or uses the picker); a player already elsewhere in the draw is reported, not refused, and their earlier lost match stays as it was.

What is to build, all defaults accepted by UV:

| | |
|---|---|
| Where | A **Buy in again** button on the player's row on Entrants |
| What it records | A second Paid tick with its own time; a **2nd buy-in** badge on the row. The fee is the tournament's entry fee |
| Placing | The button records only; the director then drags the player onto the draw |
| Limit | None, and when to stop is always the director's call: the site warns, never refuses |
| Formats | Knockout formats only (nobody is knocked out of a table). In double elimination, wherever the director drags them |
| Who sees it | Only Entrants (the director); not the poster or the draw |
| Stats | One person across both entries: the frames are the player's, as always |

---

## 9. Build order

One step at a time, each designed in detail, built and tested before the next:

1. The second buy-in. **Built 28 Nov** (`docs/systems/tournaments.md`, "The second buy-in").
2. Double elimination. **Built 28 Nov** (`docs/systems/tournaments.md`, "Double elimination").
3. Round robin. **Built 28 Nov** (`docs/systems/tournaments.md`, "Round robin").
4. Groups then knockout. **Built 28 Nov** (`docs/systems/tournaments.md`, "Groups then knockout, and a table's top N").
5. Swiss. **Built 28 Nov** (`docs/systems/tournaments.md`, "Swiss").

**Every step of this design is built.** What is still open is listed in `docs/STATUS.md` §1 4ez to 4fd.
