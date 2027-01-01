# Tournaments

The rules and the database side of a tournament: who runs it, how people enter, the draw in every format, results, tables, rounds' rules and recurring nights. What the page looks like and how each card works is in `competition.md`.

## What's true now

- **A director can run the whole night alone.** Players scoring for themselves is a convenience; nothing may depend on it, because plenty of entrants never open the app.
- **Anybody may make a tournament**, three unfinished at once, and is its director. The site owner runs all. A venue's people run one that belongs to their venue, but no page sets that yet.
- **An entrant is a player, a pair or a team.** A player may be a walk-in with no account. Only the confirmed take a place and go into the draw.
- **The status is counted** (Open for entries, Ready to start, Running, Finished) unless set by hand. It decides who may enter and who may score.
- **Formats:** single elimination, double elimination, round robin, groups then knockout; padel's Americano, with its Mexicano switch. Swiss is built in the database and not offered.
- **No draw makes itself.** The director fills it; from then it follows the confirmed players until the first match is started. Then it is locked, and only Clear to start puts it back.
- **A draw is fixtures; a match is made when one is started.** A bracket can be read with no match in existence.
- **There is no winner column.** A played match's winner is counted from its frames, or read from the director's score. A bye or walkover is an award on the fixture.
- **A published result moves the draw on**, not a recorded one. With winners moving on automatically, the next match starts by itself once a played result gives it both players.
- **Any result can be undone:** Clear result takes it, and whatever it moved on, out of the draw.
- **The director's score is its own record**, with the frames' count kept beside it, and can be taken off again.
- **A round may have rules of its own**; a rule change reaches matches not played yet, and changes only what it names in those being played. Nothing played is rescored.
- **Tables** are handed out to ready matches from the director's list, at a venue only, and swapped or set in advance by hand.
- **A recurring tournament** makes its next night with its settings and nobody entered, and has a history.
- **A championship** is a named parent of series, each with a category, so its winners read by category and year. The lists group their events by it.
- **Visible to public** lists it for everybody and opens its page signed out.
- **The page is `/competition/?c=<id>`.** The old `/tournaments/` addresses forward.

## Where things are

| Address | What it does |
|---|---|
| `/competition/?c=` | The tournament's page (`scripts/competition.js`) |
| `/competition/tv/?c=`, `/competition/my-match/?c=` | The TV page; a player's own match |
| `/competitions/` | The list |
| `/tournaments/`, `/tournaments/bracket/`, `/manage/`, `/new/`, `/follow/`, `/my-match/` | Forward to those. Notifications still link to `/tournaments/bracket/?t=` |

| Table | Holds |
|---|---|
| `tbl_championships` | A named parent of series ("Championships", below) |
| `tbl_series` | What the nights of one tournament share: name, `recurring`, rules, its championship and category. A one-off has its own |
| `tbl_competitions` | The tournament: status, entry, fee, maximum, venue it belongs to, visibility, picture, team size, only the rules that differ from the series' |
| `tbl_stages` | Its one stage: format, `format_options`, third place, `progression`, `auto_start`, start time |
| `tbl_entities`, `tbl_members`, `tbl_entries` | Who a side is, who is in it, and its entry |
| `tbl_fixtures`, `tbl_fixture_tables` | The draw and its tables |
| `tbl_round_rules` | A round's own rules |
| `tbl_competition_roles`, `tbl_competition_role_types` | Officials and their ranks |
| `tbl_competition_venues` | Where it is played. Gives nobody any rights |
| `tbl_entry_buy_ins`, `tbl_player_connect_requests`, `tbl_posters` | Second buy-ins, waiting connects, whether a stranger may read the entrants |

- The model is `docs/design/competitions.md`. The old `tbl_tournament*` tables are kept the same by triggers (`private.tdc_mirror_back_*`), because some functions and pages still read them. **Write only the new tables.**
- A tournament never keeps notes, on itself or on an entrant: the functions refuse any.
- `private.tdc_can_run_tournament` is the one place that says who runs it. It also says yes inside a transaction marked `tdc.draw_follow` with that tournament's id. Only the database's own work sets the mark (the draw following entries, a player's result moving the draw on), and nothing reachable from the API can.
- **Trap:** `tdc_tournament_draw` is read inside `tdc_tournament_poster` for signed-out visitors. Changing who may read it breaks their list of entrants; signed-out reads of the draw go through `tdc_public_draw`.

## Who may do what

| Who | May |
|---|---|
| Anybody signed in | Make a tournament; see the draw, table, rules and history of any they can open |
| A player entered | Put their name down, withdraw, and score their own match where the rules let players score |
| Scorer (rank 30), Referee (50) | Enter scores at or below their rank ("Who may enter scores"). They change nothing else and appoint nobody |
| Tournament director (100) | Everything on it but delete it |
| Owner, admin or staff of the venue it belongs to | As the director, because a club must be able to rescue a night whose director went home |
| The site owner | As the director, on every tournament; also sanction and delete one |

- **Whoever makes it is its director**, in the same transaction, or nobody could change it. Anyone else is appointed by whoever runs it (`tdc_add_competition_role`, `tdc_remove_competition_role`, `tdc_competition_officials`), from accounts only. The only director of a tournament belonging to no venue cannot be removed, wherever it is played: nobody could run it again.
- **Ranks are numbers in a table**, so "outranks" is a comparison.
- **Belonging to a venue** (`venue_id`) is optional, and only that venue's owner or admin may name it. It is not where it is played. *Not built:* a page that sets it. Every tournament made on the page belongs to none, so no venue's staff can step in.
- **Three unfinished at once** for whoever makes them, leagues included; a club owner has no limit. Asked too when a finished or cancelled one is opened again and for a recurring one's next night: `foundations.md`, "Who may run an event".
- **Sanctioned** is set only by the site owner and copied onto every match. A sanctioned match cannot be deleted, so anything that would delete one is refused: `foundations.md`, "The owner's events".

## The settings

Made with `tdc_create_tournament`, changed with `tdc_update_tournament`, whose limits are these:

| Setting | Values | Starts as |
|---|---|---|
| Name | 2 to 120 characters | |
| Format | Single elimination, double elimination, round robin, groups then knockout (`swiss` in the database only) | Single elimination |
| Maximum entrants | 2 to 1024, or no limit. Counts the confirmed | No limit |
| Entry fee | Cash in a currency, or credits; 0 or more | Cash, 0 |
| Prize money (`payments.md`, "The entry fee and the prize money") | A percentage of the entry fund, a guaranteed amount, a subsidy, the places that win | Not set |
| Who may enter (`entry_mode`) | The director only, anybody interested, or join straight away | The director only |
| Paid confirms (`paid_confirms`) | Marking somebody paid also confirms them | On from the page |
| Winners move on (`progression`) | Automatically or by hand. It governs what the site does for the director, never what the director may do | Automatically |
| Matches start on their own (`auto_start`, `tdc_set_stage_auto_start`) | On or off; only with winners moving on automatically | On |
| Third-place match | On or off; single elimination and a single knockout after groups | Off |
| Visible to public (`is_listed`) | On or off. A new event starts with it on (UV, 19 Dec); the database's own default stays off, for the demo | On |
| Recurring | On or off | Off |
| Match rules | Any ruleset a match would accept, checked by the same `private.tdc_check_match_rules`; a tournament can never hold rules its matches would refuse | |

The format's own options are in `format_options`, all set by `tdc_set_format_options` (merged; an empty value removes one):

| Option | Values | For |
|---|---|---|
| `grand_final_reset` | On or off | Double elimination, or a double knockout |
| `meetings` | 1 to 4 times each pair meets | Round robin, groups |
| `groups` | 2 to 32; left out, one for every four players, at least two | Groups |
| `through` | 1 to 16 from each group; 0, groups with no knockout (set by an import alone) | Groups |
| `group_names` | Each group's own name by its number, 1 to 80 characters; drawn in place of its letter (set by an import alone) | Groups |
| `knockout_top` | 0 to 64 from the table | Round robin, Swiss |
| `knockout_format` | Single or double | After a table |
| `swiss_rounds` | 1 to 20; left out, enough to find a winner | Swiss |
| `mexicano` | On or off; may change between rounds | Americano |

**The format, third place and these options are fixed once the draw is filled**, because the draw is made from them: "The draw is filled, so the format is fixed. Clear the draw first to change it."

### Tournament status

- **Counted from the facts, unless set by hand.** Several functions change those facts, and a stored status goes stale the day one forgets. Read it through `private.tdc_tournament_status`, never off the column.

| Status | When |
|---|---|
| Open for entries (`open`) | From the moment it is made |
| Ready to start (`ready`) | The draw is filled |
| Running (`in_progress`) | Play has started (`private.tdc_tournament_play_started`): a match has been started, or a walkover, withdrawal or decision given |
| Finished (`complete`) | The last round's result is decided. A table alone: every match settled and no knockout to come |
| Not open yet (`draft`), Cancelled (`cancelled`) | Only ever set by hand |

- **Set by hand**, it stays until Automatic hands it back (`status_manual`; `tdc_update_tournament` with `p_status` or `p_auto_status`).
- **What each status allows:**

| What | When |
|---|---|
| Players put themselves down | Only Open for entries: "This tournament is not taking entries." Whoever runs it adds players under any status |
| Fill, shuffle, clear or place on the draw, add or remove a match | Until the first match is started, whatever the status (`private.tdc_draw_must_be_open`): "The first round has started, so the draw is locked. Clear to start, on Run the draw, puts it back as it was." Results still move the draw on |
| Scores (`private.tdc_tournament_lets_score`) | Players, referees and scorers only while Running ("Scores open once the tournament is running."). Whoever runs it, under any but Finished and Cancelled. Nobody then: "This tournament is finished, so its scores are locked." |
| "Your match is ready" | Sent only while Running. Under Automatic the first match started makes it Running. Held by hand at Ready to start, the director can start round 1 with nobody told; each waiting match is told, once, when it becomes Running (`private.tdc_tell_held_matches`) |
| Everything else | Finished and Cancelled lock the page |

- **Cancelling** refunds what was paid on the site and tells the officials and everybody entered; taking it back tells them it is on again: `payments.md` and `notifications.md`.
- Not built: what makes a tournament finished and who won it as a thing of its own ("complete the win state"). Until then nothing records "won this tournament".

### Open for entry, and Visible to public

- **Visible to public** (`is_listed`) puts it on everybody's list, signed out too, whatever its status, and opens its page signed out. Hidden, its page asks a signed-out visitor to sign in.
- A signed-out visitor sees the draw without full names, the reasons given for scores, or tables (`tdc_public_draw`), and the default columns of a table. What they may call: `tdc_competition_view`, `tdc_public_draw`, `tdc_tournament_public`, `tdc_tournament_table`, `tdc_draw_state`, `tdc_tournament_venue_list`, `tdc_tournament_poster`.
- Turning it on also shares what a stranger may read (below). Turning it off leaves that as it is.

### A tournament's picture

One picture, live wherever the tournament is drawn. Whoever runs it sets it (`tdc_set_tournament_picture`, which hands back the old path for the page to delete). Bucket `tournament-pictures`, path `<tournament id>/<random>.webp`: `foundations.md`, "Pictures (storage)". With none, the trophy stands in its place.

## Getting people in

### Entering a tournament

**A player themselves** (`tdc_enter_tournament`; `tdc_my_entry` says what they may do, and why not):

| Refused when | They read |
|---|---|
| Their email is not confirmed. An identity check is not needed | "Confirm your email address before entering a tournament." |
| Only the director enters people | "This tournament is filled by whoever is running it. Ask them to add you." |
| It is not Open for entries | "This tournament is not taking entries." |
| Play has started | "This tournament has already started." |
| They confirm themselves where only interest is taken | "Whoever is running this tournament confirms entries. You can put yourself down as interested." |
| Every place is confirmed | "This tournament is full (16 of 16). You can still put yourself down as interested." |

- **Interested** takes no place, so any number may be. **Confirmed** takes one and goes into the draw. **Withdrawn** keeps their row, so the director sees who pulled out.
- Entering again never undoes a confirmation. Somebody who withdrew comes back as interested, or confirmed where they may join straight away.
- Where players may join straight away, "I'm interested" is still offered: deciding to come is not committing.
- A player withdraws themselves with `tdc_withdraw_from_tournament`. The page offers it until play is under way; the database sets no limit.

**Whoever runs it** (`tdc_add_entrant`, `tdc_set_entrant`, `tdc_remove_entrant`), under any status; the page is locked once it is Finished or Cancelled:

- Adds anybody with an account, including themselves, or a walk-in. Going over the maximum is refused however it comes: adding to Confirmed, moving there, or Paid confirming them ("Add them to Interested, or raise the maximum."). Somebody already confirmed is not counted against themselves.
- **Paid** keeps the time it was first ticked; unticking clears it. With Paid confirms on it confirms them too, but a status chosen at the same moment wins: "paid, but withdrawn" means that. What was paid on the site stays paid.
- The player is told when they are entered and when they become confirmed. A walk-in has no account, so nobody is told.
- One entry a player in a tournament; somebody on a pair or team counts as entered.
- **Who entered, paid and when** is read only by whoever runs it (`tdc_tournament_entrants`). Signed-in players read names and status.
- **Seeds:** `tdc_set_seeds` takes the whole order at once and clears anybody not named, since half a re-seed is a draw nobody can read. It makes a draft draw again (`private.tdc_redraw_draft`), so a shuffle or a hand placing is lost (*Claude's*).

Not built: closing a tournament to a named set of players.

### Walk-ins from Entrants, and connecting them

A walk-in is a player record with no account. The director makes them from a pasted list, with no venue rights needed (`tdc_add_walk_in_entrants`).

- At most 256 names at a time. Each comes back added, or skipped with why: "already entered" (the same display name, whatever their status), "the tournament is full" (onto Confirmed only), "longer than 100 characters". The page enters them as Interested.
- **Connecting one to an account** happens only when the director asks and the account's owner accepts, before or during play, so a director is never told who has an account by typing an email. A walk-in earns nothing towards a profile until then.

| Step | What happens |
|---|---|
| The director asks (`tdc_ask_to_connect`) | The account is told: *Were you "Jo Smith" in Friday Comp?*, which opens Is this you? on their profile. One ask a walk-in: asking again replaces it |
| The director takes it back (`tdc_cancel_connect`) | The ask goes |
| The owner declines (`tdc_answer_connect`) | It stays a walk-in and the director is told |
| The owner accepts | The two records become one, with all the walk-in's matches, not only this tournament's (*Claude's*). The director is told. How: `foundations.md`, the merge |

- Refused: the asker's own account ("Ask another director."), an account already entered here ("Remove one of the two first."), an account that never signed up. Accepting is refused where the two played each other, hold two ID numbers, are in the same league season, or are both entered in another competition.
- `tbl_player_connect_requests` has a row only while one waits. Read by `tdc_tournament_connect_requests` (the director) and `tdc_my_connect_requests` (the profile).

#### Names from the list

Letters only, made neat, so "4) UV", "4 UV420" and "420UV" are all UV.

- Kept: letters in any language, spaces, and an apostrophe or hyphen inside a word (O'Brien, Jean-Luc). A curly apostrophe is made straight, so the two spellings are one name.
- Digits, dots, brackets, emoji and symbols become a space. Each word's first letter is made a capital; the rest stays as typed.
- A line with no letters left is dropped, and so is a name repeated in the list.

### Removing an entrant who has played

`tdc_remove_entrant` deletes an entry and answers `removed`. It keeps it, marked Withdrawn (`withdrawn`), when they are on a fixture that has a match, hold an award (a bye too), or have paid on the site: the draw's and the money's history needs them. Somebody in a first-round place not started is deleted and the place emptied (*Claude's*).

### The second buy-in

A player knocked out may pay to come back into the same tournament.

- **It only records:** "2nd buy-in", "3rd"…, each with its own Paid (`tbl_entry_buy_ins`; `tdc_add_buy_in`, `tdc_set_buy_in_paid`, `tdc_remove_buy_in`, `tdc_tournament_buy_ins`). The director then puts them back on the draw. The number is counted from the order, never stored.
- No limit and no cut-off: that is the director's call. The database refuses one in any round robin, where nobody is knocked out, even one whose top N go into a knockout.
- Offered on a confirmed player once play has started (*Claude's*). The fee is the entry fee. One paid on the site cannot be removed or unticked. Only whoever runs it sees them, and the player's statistics stay one person's.
- **Trap: the two rules do not meet.** It is offered only once play has started, and from that moment the draw takes no placing by hand ("Tournament status"), so the player can be recorded but not put back except after Clear to start.

### Pairs and teams

**How a side plays** is the team size: 1 to 10 a side, with 0 to 10 reserves (`tdc_set_sides`). Two a side play singles, doubles or scotch doubles; more than two, singles. Fixed once the draw is filled, but the reserves can change until a match is started. Back to one a side only with no pair or team entered; going above one moves confirmed single players to Interested. Refused where a side already entered would have more players than the new size and reserves hold.

- **Whoever runs it enters the sides** (`tdc_add_side`, `tdc_add_to_side`, `tdc_take_off_side`, `tdc_order_side`, `tdc_set_side_captain`, `tdc_name_side`, `tdc_set_team_picture`). A name is 2 to 80 characters and one of a kind in the event; a doubles pair may have none and reads as its two players. The side is then confirmed, paid, withdrawn and removed as a player is.
- **A player entered alone waits on Interested** and is never confirmed or drawn. Put on a side, their own entry goes (one paid on the site is refunded first) and they are told who they play for. On a side, they neither enter nor withdraw by themselves.
- **One read for any side:** `private.tdc_entry_person` and `private.tdc_side_person` give a side a name and picture as a player has, so the draw, table, history and poster need nothing of their own. `private.tdc_on_side` answers "is this player that side, or on it". A notification to a side goes to each of its players. The page reads `tdc_tournament_sides`; signed out, a side is its name alone.
- **A pair plays a doubles match**, both told and both able to score. **A team plays the team scorecard** (`leagues.md`).
- **A side short of its players cannot start:** "… needs 3 players before its match can start. Add them on its screen." A match that would start by itself waits for it.
- **A team match's win condition is the team size's** (*Claude's*): everybody on one team plays everybody on the other once, and most frames wins. The tournament's own race is kept, and is back once it plays otherwise. Level on frames, whoever runs it decides. A round's own win condition does nothing here.
- **Lineups** start in the teams' order. Each captain locks theirs, or whoever runs it does; the second lock makes the frames. Changing a team changes a lineup not yet locked.
- **Signing:** no approval, the first signature is both teams'; a dispute window, both sign and that publishes it; director approval, the director publishes. Sent back, both sign again.
- **Fixed once played:** a pair's players once a frame of theirs is in, a team's player once they have played for it. Before that a change reaches a match already started (`private.tdc_side_changed`), and a locked lineup naming somebody no longer on the team is unlocked. A pair whose match has started is never left short: "Put the new player on first, then take this one off."
- One fee a side, paid by any of its players and refunded to whoever paid.

### Entrant scorers

An older way to enter a team: one walk-in record ("Alice & Bob") whose real players are linked to it in `tbl_tournament_entrant_scorers`. No function writes the table; links made before still work. A linked account scores that entrant's matches as a player does, and cannot answer the other side's card. The match is not in their lists and counts nothing on their profile. Never connect such a walk-in: it would become one person's. Use Pairs and teams instead.

## The draw

`tbl_fixtures` is the shape of the draw. Each fixture has a `bracket` (`main`, `losers`, `third_place`, `group`), a `round` counting up from 1, a `position`, and two places. Each place is filled by an entrant or fed by the winner or loser of another fixture.

- **A fixture is not a match** because a match must name two players, and a semi-final's are not known when the draw is made.
- **A fixture has a match or an award, never both** (a check constraint): `bye`, `walkover`, `withdrawal`, `decision`, or `not_needed` (a grand final reset nobody needs). That keeps frames the only record of play.
- **`tdc_generate_draw` fills it** from the confirmed, two at least. Seeds come first in order, then the unseeded by name, and those places are written back as seeds, so the seeds always describe the draw.
- **How many matches:** a knockout of n players has n − 1; a double elimination 2n − 2, and one more if the reset is needed.
- **The standard sheet** (`private.tdc_bracket_order`): the size is the next power of two, seeds 1 and 2 can meet only in the final, and the top seeds get the byes. A third-place match is made only where two semi-finals can feed it.
- The database can also draw everybody not withdrawn, or an empty knockout of 2 to 1024 places. The page offers neither.
- **An empty place is not a bye.** A bye is an award; a place with nobody and no award is waiting.

### Filling and shuffling the first round

- **Shuffle** deals a knockout's first round again at random (`tdc_shuffle_draw`); whoever lands alone has the bye, and seeds are left as they are. A table format is shuffled by shuffling the seeds and making the draw again. There is no other way to set seeds on the page.
- **Placing by hand** (`tdc_swap_fixture_player`, `tdc_set_fixture`, `tdc_set_fixture_source`): put anybody entered in any place, empty one, or feed one from another match. It says who comes out and what changes further up before it does it. Somebody already elsewhere is reported, not refused, because rearranging passes through that. Whatever a bye or walkover had given the one who goes out is undone up the draw. Feeding a place from another match empties it first, since a winner only arrives in an empty place. Refused: somebody from another tournament, somebody against themselves, and a wire that would feed a match from itself.
- **A hand-placed player is never moved by the site:** their place stops being fed.
- **Add a match** to a round, or one round past the last (`tdc_add_fixture`); then say where its winner goes. **Remove** one only with no match on it and nothing fed by it (`tdc_remove_fixture`).
- No page calls `tdc_populate_draw` (fill the open places at random), `tdc_insert_round` or `tdc_delete_round`. The last two do not ask the draw's lock.

### The draw follows the confirmed players

Once a draw exists, every change to who is confirmed reaches it (triggers on `tbl_entries`, `private.tdc_follow_entrants`), whichever way it came:

- **A knockout:** anybody no longer confirmed comes out of the first round. A newly confirmed player takes the first open place, a bye's empty side included, earliest entered first. With no open place, the whole draw is made again at the size that holds them all, by seed then name, so a shuffle and hand placings are lost. It never shrinks.
- **A table format:** made again from the confirmed each time, and taken away when too few are left: under two, or under two a group.
- A failure refuses the change that caused it, with its message.

### The draw stops following once a match is started

From the first match started, or walkover given, the draw is the director's alone: somebody confirmed later waits, and a withdrawal changes nothing on it.

### Dragging players onto the draw

How the drag feels is in `competition.md`. What a drop does:

- **A place onto another in the same round:** the two players change places.
- **Onto a place in a later round** (`tdc_move_through`): that place takes the winner of the match dragged from, or the loser into the third-place match. **The player dragged goes through**, the match they left scored to them by the director with the reason "Moved through on the draw": race to N is N–0; best of N is just over half to 0; anything else 1–0. This works where the director moves people by hand too.
- It is only rewired, and says why, when the match already has frames, a score or an award, when its opponent is not known, or when the place is the third-place match's.
- **Once the draw is locked**, only a winner onto the place their own match feeds still works, because that is a result.

### A draft draw, Clear draw

- **Draft** until the first match is started, **live** after (`tdc_draw_state`: `none`, `draft`, `live`).
- **Clear the draw** (`tdc_clear_draw`) takes it away. Only before the first match; entries and seeds stay.
- **Clear to start** (`tdc_reset_draw`) is the only way back once play has started, and puts the draw as it was when the first round began:
  - a match with nothing played in it is deleted and recorded in `tbl_deleted_matches`; one with frames or a director's score is kept, off the draw;
  - every walkover, withdrawal and decision goes, and every place a result filled is emptied; first-round byes are carried through again;
  - a table format's knockout goes, and a Swiss tournament's later rounds;
  - nothing is started; under Automatic it reads Ready to start and can be shuffled.

## The formats

A level match cannot end a knockout: the draw waits for a winner. In a table a level published result is a draw.

Publish is offered on a level score only when Draws allowed is on, in a tournament as in a league; with it off, send the card back or correct the score. The database refuses it too (`tdc_approve_card`, reading the match's own Draws allowed).

### Double elimination

- The winners' side is the main bracket. Beaten players drop to the losers' side, **crossed** so two players do not meet again early. At least four places; seeding and byes as single elimination.
- **The grand final** is the winners' champion against the losers' champion. With Grand final reset on there is a second match if the losers' champion wins the first; not needed, it says so.
- No third-place match: the losers' final decides third. The losers' side may have its own rules, round by round.
- A fixture nobody can reach (a bye has no loser) is itself a bye, worked out again every time the draw moves (`private.tdc_refresh_late_byes`).
- **Or a Plate** (`format_options.de_finish = 'plate'`; `grand_final` is the default). The main event is then a straight knockout, with a third-place match only if that setting is on, and there is no losers' side. Those beaten in its first round play a knockout of their own, the Plate (bracket `plate`, drawn by `private.tdc_build_plate`):
  - **Plate R1** pairs the first round's losers: main matches 1 and 2, 3 and 4, and so on.
  - **After a Prelim** (fewer players than the draw's size, so the first round has byes), the Prelim's losers go in as well (UV, 17 Dec): Plate R1 is the Prelim's losers, and **Plate R2** sets each of its winners against a loser of the first full round, crossed (Plate R1's first winner meets the loser of the round's last match), the way the losers' side takes its drops. A bye's loser is nobody, so the other side has a bye.
  - Then the winners pair off to the **Plate final**. The main final's loser never goes in.
  - Whether there is a Prelim is decided when the draw is made. **Trap:** a player added later into a Prelim's bye leaves the Plate's shape as drawn; Clear, then Shuffle and fill, draws it again.
  - After groups or a round robin's top N with a double knockout, the knockout takes a Plate the same way (UV, 17 Dec).
  - The Plate does not change the places: they come from the main event. The tournament is not complete until the Plate final is decided too.

### Round robin

- Everybody meets everybody, once to four times, in rounds by the circle method. An odd field rests one player a round; each further meeting swaps home and away. Any match may be started in any order.
- **The table** (`tdc_tournament_table`) is counted from settled matches, never stored: 3 for a win, 1 for a draw, 0. A walkover is a win and a loss with no frames.
- **Its columns and tie-breaks are the director's**, with the league's builder (`leagues.md`). Every tournament starts with Played, Won, Drawn, Lost, FW, FL, +/-, Points, ranked by Points, then +/-, then FW (*Claude's order*).
- The table decides it, or the top N go into a knockout (`knockout_top`).

### Groups then knockout, and a table's top N

- Players go into the groups by seed in a snake (1, 2, 3, 4, 4, 3, 2, 1), at least two a group. Each group is a round robin with its own table.
- **The knockout fills itself** (UV, 4 Dec). A place fills when every match of its group is settled, a group at a time, and its matches start by themselves when Matches start on their own is on. A round robin's top N are one group, so they all fill at once. Winners moved by hand: nothing fills.
- The firsts go in, then the seconds, so the groups cross (A1 v B2, B1 v A2). The order is by points, then +/-, then frames won, then the draw's order (*Claude's*), not by the director's own columns.
- The bracket is made by `tdc_resolve_draw` when the first group settles (`private.tdc_fill_from_tables`), its first places fed by `group_position`; who belongs in each is always counted from the tables (`private.tdc_knockout_seeds`, `tdc_table_places`).
- **A group result changed afterwards** is the draw moved on, as for any result (Cascade, below): its places empty until the group is settled again, and the director is asked first when a knockout match has started.
- **Make the knockout** (`tdc_make_knockout`) stays: it lays who goes through as the tables stand, 2 to 64 players from the groups, and those places then stand in place of the filling. It can be made while group matches are still to settle, and made again until one of its matches is started: "The knockout has started, so it cannot be made again. Change it on the draw."
- Single or double elimination, with third place and the reset as set. Groups and knockout each take their own rules.

### Swiss

**Not built: no page offers it**, at UV's word, and none can pair the next round. In the database:

- Players meet others on the same points, never the same opponent twice unless nothing else fits. Round 1 folds the list, top half against bottom.
- The director sets the rounds, or there are enough to find a winner (3 for 8 players, 4 for 16).
- An odd field gives the lowest-ranked player without one a bye, counted as a win (*Claude's*).
- The next round is paired by the director (`tdc_next_swiss_round`) once the last is settled, ranked by points, frame difference, frames won, then seed (*Claude's*), not by the director's columns. Withdrawn players are not paired.
- The top N may go on to a knockout.

### Americano

Padel's (UV, 17 Dec), the one format a sport has of its own (`TDCMatchDef.SPORTS`, `formats`): the Format card offers it on a padel tournament only. Migration `20261217100000_americano`.

- **Everybody enters alone**, players one a side; there is no draw to fill. Run the draw's card makes a round at a time (`tdc_next_americano_round`), once every match of the last has its score (published, or abandoned).
- **A round's matches are ordinary matches**, a pair made for the match on each side (`together`), the tournament's rules for that round, marked `loose_bracket = 'americano'` and `loose_round`, on no fixture. They are not "matches off the draw".
- **Four to a court; the rest sit out**, one to three of them: those who have played most, then the last in order. Order is seed, then entry, then name.
- **Americano's pairs:** each player in order takes the partner they have partnered least, then each pair the pair it has met least (*Claude's*: greedy, not an optimal schedule).
- **Mexicano, from round 2:** down the table four at a time, first and fourth against second and third. The switch may change between rounds.
- **A player's points are the games their side won**, counted from settled matches as the tournament's table counts a match (`private.tdc_match_score`: the director's score where there is one). The table: points, then points less those against, then won, then name.
- **Take back round N** deletes the last round while nothing in it has a frame or a score (`tdc_clear_americano_round`).
- **It belongs to its tournament with no fixture:** `private.tdc_match_competition` finds it by its own columns, so it publishes, and whoever runs the tournament scores it and sets its score (`tdc_can_edit_match`, `tdc_can_override_match`). Players score their own as in any tournament.
- **Running** once a round is made; the director finishes it. The format is fixed once a round is made ("Take them back first").
- **Signed out it shows nothing** (`tdc_americano` is signed in only): it holds players' and matches' ids, which nothing a stranger reads gives.

### Places

`private.tdc_tournament_places` counts 1st, 2nd, 3rd from the results. Single players only; a league's tournament nights read it (`leagues.md`).

## Playing it

### Starting matches

`tdc_create_fixture_match` makes a fixture's match, with the round's rules frozen onto it, once both sides are known. Asked twice, it gives the match it already made. The first round, or any match with both its players, is started by the director; a bye or walkover has no match.

### Progression

- **`private.tdc_fixture_outcome` is the one answer to who won:** an award, else the published match's score. Level, or not published, is nobody.
- **`tdc_resolve_draw` only fills empty places**, never takes anybody out, so it is safe to call on every load. The director's page calls it on load and after each write, and `tdc_submit_card` calls it when a player's submission publishes, so a result moves the winner on with no director watching. If that fails the submission stands and the match page shows why.
- It is not a trigger, on purpose: one would move somebody on in the middle of a correction.
- **Moved by hand** (`progression` manual): the site moves and starts nobody.

### A match starts when a result gives it both players

With winners moving on automatically and Matches start on their own on, a match starts the moment a **played** result gives it its second player, in any round, and both players are told.

Two players who both had byes wait for the first round: once any match has started, theirs starts by itself too.

Not started by itself: a match ready from the draw that the director has held back; a player placed by hand; a side short of players.

### Cascade

When a result changes, the places it already filled can be wrong. `tdc_cascade_draw` puts them right, up the whole draw; `p_apply` false is a real run undone, so what the director is asked is exactly what will happen.

- The right player goes in. A match already started between what are now the wrong two comes off the draw, **keeping its frames**, and a walkover given to whoever goes out is undone.
- Places filled by hand are left. Moved by hand, it does nothing and says so.
- **Never put other players into a match that has frames.** A frame's winner is kept as a side, home or away, so one person's frames would silently become another's. That is why the match comes off the draw instead.

### Walkovers

`tdc_set_fixture` gives a fixture to one of its players as a walkover, withdrawal or decision. It works on a started match with no frames and no score, which is then deleted and recorded; a match with either is refused. Clear result undoes one.

### Who may enter scores

The rule Scores entered by (`score_entry_mode`) is asked inside `private.tdc_can_edit_match`, so the page never offers what would be refused:

| Setting | Who | What others read |
|---|---|---|
| Players | Everybody on the match, and every official | |
| Scorer | Scorer, referee, director | "Only a scorer, a referee or the tournament director enters scores in this tournament." |
| Referee | Referee, director | "Only a referee or the tournament director enters scores in this tournament." |
| Director only (`td_only`) | Whoever runs it | "Only the tournament director enters scores in this tournament." |

- A frame last set by somebody senior is theirs: "Frame 1 was last set by the referee. Ask them to change it." Equals may change each other's. Every change is kept in `tbl_frame_edit`: `matches.md`.
- The status decides too: "Tournament status".
- A player is told when somebody who is not playing changes their frame: `matches.md`, "Your scorecard was changed".

### Publishing

**Only a published result counts**: it moves the draw, the table and the statistics. Publishing exists only inside a competition.

| Approval (`approval_mode`) | Published |
|---|---|
| None, or a dispute window | When the card is handed in |
| Director approval, or both | When whoever runs it publishes |

- **The dispute window is how long a player may object afterwards**, whatever the approval. An objection is recorded for the director and never unpublishes or reopens anything; they let it stand or correct it.
- **Publish** (`tdc_approve_card`) works under every approval. It ends the match, locks the card and tells both players the result is final unless they object. It needs frames or a score: "There is no result to publish yet…"
- **Send back** (`tdc_reject_card`) needs a note of 3 characters or more. It unpublishes, unlocks the card for its players, and a result that had moved the draw on no longer counts. It can be published again. **Trap:** a score the director typed and published stands through a Send back; Use the frames or a new draft takes it back.
- Not built: Unlock, Send back offered on a published match with its winner staying in the next round until the new result is in.
- A locked card is corrected by whoever runs it, nobody else.

### The director's score

`tdc_set_match_override` records a score for a match with or without frames, in `tbl_match_result_override`, with a reason, who set it, and what the frames said. Only whoever runs the competition may; a match between friends has nobody whose word outranks the players. A level score set to publish or as final is refused while the match's Draws allowed is off; a draft is kept, and refused when published. The CueScore and snooker imports are not held (told apart by their fixed reasons "From CueScore" and "From SnookerAPI").

- **It is a draft until published.** `p_mode` is `draft` (what the match card sends), `publish`, or `final` (published and the match ended at once). A draft moves nobody on, and a new one on a published match takes that result back and opens the match again until Publish.
- A later change to the frames marks it out of date and never drops it. **Use the frames** (`tdc_clear_match_override`) takes it off; a match with no frames is then open again.
- It is typed as a final score, never counted up frame by frame: directors don't watch the matches; the players keep track and report the score at the end (UV).
- `private.tdc_match_score` is the one place a score is read, so lists, feeds, profiles and the TV all show the director's score. How a profile counts one: `players.md`.

### Clear result

`tdc_clear_fixture_result`, whoever runs it. Nothing is asked for but a yes, since a result can be entered again.

- **The match goes back to 0–0, not started, its two players still in it.** Its frames, card, director's score, edits, lag, referee and notifications go, and a team match's lineups are unlocked; its rules and table stay. An award is taken off.
- Whoever it put through comes out of every later round, and a match started there is deleted and recorded. Players placed by hand stay.
- Nothing refills until a result is entered. A bye cannot be cleared.
- The database can also step back, reopening the matches that fed it (`p_back`, on unless told otherwise). The page always sends it off.
- **Does not cover:** a sanctioned tournament, where it would have to delete a match; a knockout already made from a table; Swiss rounds already paired.

### Matches off the draw

A match taken off the draw (a redraw, a swap, the cascade, Clear to start) keeps its frames, its tournament and the round it came from (`tbl_matches.tournament_id`, `loose_round`, `loose_bracket`, kept by the trigger `private.tdc_tournament_match_link`).

- **It counts for nothing** until put back: no publishing, no place in the draw, no officials' rights.
- `tdc_tournament_loose_matches` lists them for whoever runs it.
- **Put back** (`tdc_put_back_tournament_match`): onto a fixture with no match and no award whose places are empty or already those two, home on home. Refused, with the reason, otherwise, and if either is no longer entered. It works while the draw is locked.
- **Delete** (`tdc_delete_loose_tournament_match`) only with no frames and no score: one that was played is kept.

### A match's buttons behind a ⋯

Gone: a match's buttons are on its card. `competition.md`.

## Rules, round by round

### A round's own rules

The tournament's rules are the default; a round may differ, such as race to 3 early and race to 5 from the semi-finals.

- `tbl_round_rules` holds **only what the round changes**, so a later change to the tournament's other rules still reaches it. No row means the round follows the tournament. `private.tdc_rules_for_round` is the one place the two are put together. Keyed by bracket too, so the losers' side or the groups take their own.
- **Set with `tdc_set_round_rules`** (`tdc_clear_round_rules` gives it back). It tells the director first which matches change, which are being played, and which are left alone and why. It can cover every later round as well; the page does one at a time.
- **Matches already made change with it**, keeping their frames; who broke is worked out again. A settled card (agreed, approved or published) and an abandoned match are left alone, and said.
- **One match may have its own win condition** before it is made (`tdc_set_fixture_rules`); after that it is changed on the match. Not in team play.

### The re-freeze

A match copies its rules when it is made, so a change can never rescore it. When the tournament's rules change (`private.tdc_refreeze_tournament_matches`, by `tdc_update_tournament`):

| The match | What it takes |
|---|---|
| Not played in | Its round's rules, whole. A rule changed by hand on it is lost |
| Being played, between players, its card not handed in | Only the rules that changed, so a rule of its own stays. Who broke is worked out again, and a special win the rules no longer allow becomes a win |
| Handed in, disputed, settled or abandoned; a team's card once started; one whose own rules and the changed ones do not fit together | Nothing |

The answer says how many took it and how many kept their own (`matches_updated`, `matches_kept`).

## Tables

The director lists the tables they may use; ready matches are given them in order, and a match that finishes hands its table on.

- **A venue first.** "Tables belong to a venue, and this tournament is not played at one yet. Set where it is played first." Up to 99 tables, numbered 1 to 999 (`tdc_set_tournament_tables`), at the first venue it is played at; change that venue and each match's table moves by number.
- **Only a match with both players known and not finished holds a table.** A draft score does not finish it, so a score being entered never hands its table on. A finished match keeps its number.
- **Handed out** (`private.tdc_assign_tables`) by round, then winners' side before losers', then group, then place. It runs as part of `tdc_resolve_draw`, so with the director's page open or when a player's result publishes; the TV never does it.
- **For one match** (`tdc_set_fixture_table`): automatic, no table (held, and the site leaves it), or a number, which may be outside the list.
- **A table in use:** "Table 3 is in use: A v B. Swap the two matches' tables?" (SQLSTATE `TDCTS`, sent again with `p_swap`).
- **Set in advance**, such as the final on table 1: others use it until that match is ready. Then it takes it back from a match not started; one being played keeps it and the final waits.
- A new list is used from the start: a match not started gives back the table it was handed, a started one keeps it.
- A match that loses a player gives back a table it was handed; one set by hand stays.
- Signed-out visitors see no tables.

## Recurring tournaments

- **Recurring** belongs to the series (`tbl_series.recurring`, `tdc_set_tournament_recurring`): off for one night is off for them all. The series may have its own name, 2 to 120 characters (`tdc_set_series_name`).
- **Make the next one** (`tdc_next_tournament`): whoever runs it, at any time while Recurring is on; one that belongs to a venue, only that venue's owner or admin. It counts towards three unfinished.
- The site never makes the next one by itself, when one finishes or each week, and never suggests its date: the director types it.

| Carried over | Not carried |
|---|---|
| Name (or a new one), venue, format and its options, third place, rules, each round's rules, maximum, fee, entry and Paid confirms, the team size, how a side plays and the reserves, how winners move on and matches start, Pay on the site and where it is paid, the table's columns, where it is played, visible or not, every official, the sharing of what a stranger may read, the picture (copied by the page) | Entrants, the draw, the tables, sanctioned, the status, the short link (it gets its own), the date (asked), a single match's own win condition (it belongs to a place in a draw) |

- Only Recurring and the season's name are shared: any other change to one night never reaches the rest.
- Whoever makes it is a director of it too. If the picture cannot be copied the tournament is still made, and the page says so.
- **History** (`tdc_tournament_history`, signed in): the series' other nights, newest first, with entrants, winner and runner-up read from the knockout's last round. A round robin with no knockout shows no winner.

## Championships

A named parent holding series that may or may not be related, so their winners can be read by category and year: SABF Nationals › Men's › 2026 (UV, 18 Dec: "a parent to hold multiple events which may or may not be related"). An event is put in one from its Details card (below); the lists group by it, and each has its own page to read it.

```
championship ─< series ─< competition
SABF Nationals   Men's     2026
```

- **`tbl_championships`**: a name, 2 to 120 characters. Nothing else yet.
- **A series is in one championship or none** (`tbl_series.championship_id`), a league's as well as a tournament's. Deleting a championship leaves its series, in none.
- **A series' category** (`tbl_series.category`): men, ladies, seniors, masters, juniors, open, or none. A fixed list, so "every Seniors winner" is a query and not a guess from names. The list and its order are `private.tdc_series_categories()`, the one place (*Claude's*).
- **The year** is the event's, from its start date, never stored.
- **Who may change one:** the site owner, for now (`private.tdc_can_run_championship`, the one place). Making, renaming and deleting a championship, putting a series in or out, setting its category. A championship's own directors, an organiser (BSA, SABF, a club) and one points table across its events were raised, not decided (UV's).
- **Add to Championship** (UV, 20 Dec: "When an event is imported via cuescore, we need a way to allow the director to attach it to a championship"): a row at the foot of an event's Details card, a tournament's or a league's, greyed for everybody but the site owner (`tdc_event_championship` says who may, and where it is now). It opens its own card: every championship as choice buttons, a tap turning to **Event** and **Season**, each a box for a new name over the championship's names, each once, newest first; what it is now is chosen, or in the box. Save, `tdc_set_event_championship(competition, championship, event, season)`, 2 to 120 characters each: a tournament takes the event as its name and its series the season; a league's name is the event (no other offered: a league cannot join another's, UV) and its season's name the season. The series goes whole, so a recurring tournament's other nights and a league's other seasons go with it, as the card says. The category is left as it is (UV: none for now). **Take it out of the championship**, red, asked first, at the second screen's foot (UV), leaves every name. A league night's own tournament goes with its league, never alone. Test 217; page check `competition-championship`.
- **On every list of events** they come first: on `/competitions/`, a club's page and Find as an event card each, its events in its pop-up (the Event card, `docs/design/in-place-editing.md` §2; UV, 19 Dec, as a league over its seasons and a tournament's series over its nights, the series read from `tdc_competitions_list`'s `series_id`), as a tree: its name, a link to its page, over its events' names over their seasons' cards (UV, 20 Dec); on a profile's Events and `/staff/events/` a grey card each (the Championship card), from the championship that `tdc_competitions_list`, `tdc_owner_events` and `tdc_player_events` give each event. A club's page shows a championship holding one of its events, with only that club's events in it.
- **The read**, `tdc_championship_view(id)`: the championship, the categories in order, and its series in that order (with a league's picture), each with its events newest first: year, dates, status, picture, venues (each with its picture, for an event card with none of its own: 20261219142821), and once the draw has settled them, who finished 1st and 2nd (`private.tdc_tournament_places`: single players only; a league season's winner is not read yet). `tdc_championships()` lists them. Signed in, every event; signed out, the listed ones, their places only where players are shown, and no player's id. A league night's own tournament is never in it.
- **Its page, `/championship/?c=<id>`** (UV, 19 Dec), laid out as an event's page: what affects everything under it, then the players, then the events. Reached from its name at the top of its card's pop-up, and its name on a Championship card.
	- **The banner:** the pool table with the championship's name alone, for now. A tap on the name opens the **name card**, the one an event's Event name opens (`TDCCard.name`; UV, 20 Dec: "same functionality page-wide as competitions page"): whoever runs the championship (`i_run_it` in the read) saves there (`tdc_set_championship_name`), the page then read again, and sees the name outlined in green once as the page opens; anybody else opens it locked, "Only the people running this championship can change it." The rest of the banner opens nothing yet.
	- **The tree**, in place of the four tiles, a filter alone, inside the banner, on the cloth under the name (UV, 20 Dec: "all filter cards inside the banner"; the banner's `under`, laid over it as the banner is one button): a line down from the name to a card of the events (UV: "connect card from banner heading to event group"), and from it to a card of their seasons, the table as tall as they need (UV: "each group of filters in a card with a single in and out connector"), as the list's tree on `/competitions/` (`TDCRuleTree.wide`, `levels`). The names are those each event's banner shows (a tournament's name over its series'; a league's name over its season's), each once, newest first; a season once across every event (UV: "only list unique seasons"). One chosen in each card, a tap on it again letting it go; both chosen, that event in that season. A season the chosen event never had is faded, and choosing that event lets the season go (*Claude's*, as the rule tree fades a card the one above does not let play).
	- **The standings**, in place of the players: frames across what the tree lets through, FP, FL, FW and Win %, ranked by FW, then Win %, then FP (UV: frames alone, leaving points and matches out for now). Read by `tdc_championship_frames(id)`: each player's **own** frames in each event (UV), counted as the profile counts them: finished frames of finished matches, walkovers out, each frame for every player in it, so a pair's and a team's count for each player; a director's published score with no frames (most imports) as that many frames won and lost, for a single player or each of a pair, never a team. A league night's own tournament counts to its season. Signed out, only the listed events whose players a stranger may see, with no player's id. The page adds them up for what is chosen, so the tree reads nothing.
	- **The events**, in place of the draw: an event card for each event the tree lets something through of, newest first. A tap opens its pop-up, those seasons as event cards, each turning to its summary (Go to the tournament, or league), or with one season that season's summary (UV, 19 Dec); a hold slides the card up with its details left empty (UV: designed later, for every card).
- **The BSA and SABF imports** are in them: SABF Nationals holds Men's Knockout (2025 and 2026), Men's Teams (2025 and 2026, leagues: 20261219155204, 20261219163451) and Men's Opening Comp (2026); SABF GP holds Men's Provincial Trials (2025), the Gauteng trials, moved out of the nationals as they gave false results in its combined views (UV, 19 Dec, 20261219075400); BSA GP Championship holds Masters, Men's and Seniors Singles (2026/27). BSA Nationals holds Men’s Singles (2024/2025 and 2025/2026), the two BSA blackball men's singles imports (UV, 19 Dec, 20261219083524), and Men’s Teams (2025/2026), the team championships; its Round 1, renamed Men’s Teams · Round 1, is kept out so its frames are not in the standings (20261219114804). Each event carries the name and its season the date (UV, 19 Dec), set by migrations 20261218210044, 20261219061300 and 20261219070246 on their live ids. **BC 8MTL** holds two leagues, 8BMTL (Rivonia, once 8-Ball Mainstream) and 8BMTL 2.0 (Randpark, from CueScore; 20261220070607), and the Annual Scotch Doubles' two events, Scotch Doubles (Rivonia) and Scotch Doubles 2.0 (Randpark), all 2026/27, no category (20261219071241). A league's event is its series' name and its season the competition; a tournament's the other way round.
- Tests: 211, 212, 216; page checks `championship` (`CH=<id>` looks at another), `competitions`, `home-find`.

## Pro events

A real tour's event on the site, kept up to date by a feed (`docs/design/pro-events.md`). **Listed like every other event** (UV: "No special treatment"); nobody but its feed runs or scores it.

- **The owner switches a tour on** at `/staff/events/` (`tdc_set_pro_tour`); the site then follows whatever event is on it. Snooker is built; the Premier League is refused until its feed is.
- **One call an hour at most, for every tour together** (UV). `private.tdc_pro_tick` (pg_cron, at :07) sets off the edge function `pro-feed`, which asks `tdc_pro_next` what is due: the tour waiting longest, and either its event list (nothing followed, or not read in a day) or the followed event's matches. A finished event is not read again; the list, once a day, finds the next. The tick needs the Vault secret `project_url`, so a local copy never calls out.
- **Snooker** (SnookerAPI, the key `SNOOKER_API_KEY`): `snooker.ts` works out the bracket, since the source names each match's round but not its place: each match goes under the one its winner plays next. `tdc_pro_apply_snooker` makes the tournament the first time (single elimination, listed, the first round's best of N; later rounds' own as round rules), enters each pro as a walk-in (one record a pro across events, `tbl_pro_links`), and makes an empty knockout of the source's size. **The places never move; what is in them does**, so a match keeps its score when a later round reorders the one before. A finished match's frames won are the director's score, published, and its frames are not kept: for now snooker shows the tournament only, frame data comes later (UV, 18 Dec); one being played is started; a walkover is the director's. Winners move on by hand: a winner shows in the next round when the source lists that match. The free key reads from yesterday on, so an event first read while running starts at its earliest round still listed.
- **Who may:** the feed acts as The Dive Club's owner, under the mark `tdc.pro_feed` set inside its own functions, which only the service role may call. `private.tdc_pro_lets` is asked in `tdc_can_run_tournament` and `tdc_can_edit_match`, so everybody else, the site owner included, is refused. Deleting one is still the site owner's.
- **The feed follows the event's main knockout only.** Qualifying and group-stage rounds (`group_…`) are left out, and an event that is only groups gives no draw: its read succeeds and the site shows nothing of it (UV, 1 Jan).
- **Failures** are kept on the tour (`tdc_pro_failed`) and shown on the owner's page, red, and logged `[pro-feed]`.
- **Nothing the source forgets is lost.** The free key reads from yesterday on, so a match drops off its list a day after it is played (19 Dec: the Scottish Open's last 16, and every read failed on a draw half the size). The hour's read hands the feed what the site already holds, read back from the draw in the source's shape (`private.tdc_pro_snooker_known`), and what the source lists now is laid over it match by match (`feed.ts`, `withKnown`).
- Tests: 205, and `npm run test:edge` (`pro-feed/*.test.ts`).

## Imported from CueScore

An event played on CueScore, brought in as a real competition so the event and player pages show it (`docs/design/cuescore.md`, built 18 Dec). **Import only**: nothing updates it afterwards.

- **The site owner only.** `/staff/import/` (the tile on `/staff/`, shown with titles and events). UV pastes a link or an ID; the edge function `cuescore-import` reads CueScore (the browser never does) and `cuescore.ts` turns it into our event (`normalize`). It then calls `public.tdc_cuescore_import(user, event, choices, save, raw)` over a direct database connection, since a big league outlasts the API's 8 seconds. Only `postgres` may run it; it checks the owner itself.
- **Preview builds and rolls back.** The whole event is made and undone (SQLSTATE `TDCPV`), so the preview's table is the one Save will make. Save fetches CueScore again and builds it for real, in one transaction: all or nothing. **One import at a time:** a second is refused at once (`pg_try_advisory_xact_lock`), and the page waits 170 s, past Supabase's 150 s limit on a function.
- **The progress log** (UV, 19 Dec: "a progress log so I know what's happening"). The build says each step as it finishes (`private.tdc_cuescore_say`, a `raise notice 'Step: …'`): CueScore read, read as ours, the players, the teams, writing N matches and N frames, checked against CueScore, Round 1, saved or undone. The edge function hears them on its connection (`onnotice`) and, asked with `stream: true`, answers as server-sent events, a step at a time and then the result; the page lists them under the link (`#import-log`, the newest marked), a failure last in red. Asked without, it answers once, as before.
- **Asked in the log** (UV, 19 Dec: "Instead of forcing some fix, when we run into an import issue, you should ask for the way forward in the log"). Every issue with a way forward is a question (UV: "every error should be handled in this way"); what has none (handicaps, sets, doubles, a format we do not draw) is still Not supported. All of them are asked at once, at the log's end: what was found in yellow, its ways forward as Choice buttons, the recommended one chosen already (`recommended`; UV: "recommended answers chosen"). A tap only chooses; **Preview again with these** runs it once with every answer (UV: "I should be able to set decisions on all issues before the import starts again"; `logAsk`). The answers (`answers`, a question's key → the answer) go with every preview and Save; an answered one is said in the log as a step. Nothing is built while a question is open, and Save refuses one. Asked:
	- **A player on two teams** (`teamsQuestion` in `cuescore.ts`; "Lluvine Hancock is on SAPS Mens 1 (rounds 1–3) and SAPS Mens 2 (rounds 9–25)"; UV: "Moved, or two people (a second walk-in)"). **Moved**: one person, on the team they played for last, their nights for the other kept, as a move in our own league keeps the frames already played. **Two people**: another person for each team after the first they played for, a new walk-in with an ID of ours (CueScore's with `-` and a number; `applyAnswers` renames them on that team's frames, lineups and roster), suggested nobody and linked to nothing. A team they are only listed on, with no frames, comes last.
	- **A night's issues** (`cuescore.ts`, `issues`), a question each kind, every night it is on named, the other way forward always **leave those nights out** (no match of ours, its frames not counted). **An empty frame after the last**, nobody in it, never started (SABF 2026 has a 26th on three nights): left out. **A frame missing**, CueScore's score the others: not played, the score standing, the lineup's two for its positions. **A frame ended 0–0 with nobody penalised**, in a league: not played, the score standing (a team round robin takes it so without asking, UV). **A lineup CueScore names somebody in who never played the position**: who played its frames, each position to the one who played most of its frames there, CueScore's name a half more where it played there, one position a player; a player's frames at another position are played as a reserve, as the card draws them (BSA 2024/2025 names one player at two positions; SABF 2026 has one player at two positions' frames).
	- **One of ours for two CueScore players** (`private.tdc_cuescore_clashes`): Nkosenhle Edward Khumalo, twice in one team of the BSA championships 2024/2025 under two IDs, one linked to our walk-in, the other suggested as the same. The one linked is kept (else the lowest ID); UV: "Two people (new walk-in), the same person, or one of ours". **Two people**: the others are new walk-ins. **The same person**: `cuescore.ts` reads the others as the kept ID, and Save links them to the same player of ours. **One of ours** opens the other's card, and the pick runs the preview again. The owner choosing one of ours for two is asked the same way.
- **Already here** (the event's ID on `tbl_competitions.cuescore_id`, or any of its matches' IDs on a fixture's `external_ref`, as 8-Ball Mainstream's are): the preview says so with a link, and Save is off.
- **Players.** `tbl_cuescore_players` links a CueScore ID to one of ours; one of ours may have several. Each row is Linked (by that table), Suggested (one person of ours by that exact name, or among several the one with an account, UV 18 Dec; shown, never silently taken) or New walk-in, and the owner can change any. One of ours for two of them is asked (above). New walk-ins are made at The Dive Club with CueScore's first and last names. A bye, a walkover or a player's numbered seat ("PSA 33") is nobody; a team is never a numbered seat (Randpark's ELITE 8). `tdc_merge_players` moves the links.
- **Formats.** CueScore 1 single elimination; 64 double elimination; 4 one group a round robin, groups into a knockout as ours (our snake seeding redraws CueScore's groups); 8 a league: singles as a round robin, teams as a league season; 128 with teams, a **team round robin** (below). A knockout is laid onto our standard draw, walked back from the final; if CueScore's draw is not ours, it is refused. Everything else, and handicaps, sets, innings, high breaks, doubles, is refused with Save off.
- **Results.** Most CueScore matches have a score and no frames, so a played match is kept as **the director's final score** ("From CueScore"), not as invented frames, and at CueScore's time. A forfeit in a knockout is a walkover; in a table it is not counted, as CueScore counts it. A team league's nights are the real thing: lineups, every frame with its players, both cards signed, each checked against CueScore (below, "Written in bulk"). A night's lineup is CueScore's, but one it names wrongly is asked (above). A team's round off, one side nobody, is no night, in a league as in a team round robin.
- **A team round robin** (CueScore 128, UV 19 Dec): every pair of teams meets once, so it is **one tournament of teams**, the shape of one league night (`private.tdc_cuescore_team_tournament`). The teams are its sides, walk-ins and all, with reserves up to the biggest roster; our round robin's own rounds, not CueScore's (UV); every match its team card, as a league night's import. CueScore's "Walk Over" team is a round off, no team. A frame given by penalty is a default to the other side, even where CueScore marks no winner; a frame nobody won and nobody was penalised for was not played: abandoned, the match's score standing. Where CueScore's score is not its frames' (3 of the BSA championships' 190), the frames stay as played and its score goes over them as the director's (UV). The preview lists each.
	- **The round where each team played itself** comes in as **a tournament of its own** beside it, "<event> · Round 1" (UV: "Sometimes they include the stats in final rankings and sometimes they don't. So separating it is the right way"): singles, a group a team in the teams' order and named after it (`group_names`), no knockout (`through` 0), each frame a match of one frame with its lag and break and finish (`private.tdc_cuescore_groups`). A pair given by penalty, or nobody won, is left unplayed, as a forfeit in a table is not counted. It carries the event's CueScore id with `cuescore_part` 'inner'. Its format tile says "Groups", drawn as a table, wherever nobody goes through.
	- **Split events** have an arrow either side of the banner to the one before and after (UV, 19 Dec; `tdc_split_events`, `splitArrows`): the event, then its Round 1. Only where there is one that way (*Claude's*).
- **Written in bulk** (D13, UV 19 Dec: "It should be a bulk import. That's the point of this"; "No need to go through deep checks on who is importing and going through director channels"). The owner is checked once, at the top. Each importer (a team league, a team round robin, its Round 1) turns CueScore's matches into rows (`private.tdc_cuescore_team_row` for a team card), and `private.tdc_cuescore_write(rows)` writes them all at once, a set-based insert a table: the matches (rules frozen as `tdc_create_fixture_match` freezes them), the fixtures' match ids, a team card's squads, orders and locked lineups, the frames and their players (a team frame in the slot whose rotation pair is its two players' positions, as a director's lineup makes it, since the card places a frame by its slot: `private.tdc_cuescore_slots`; its number stays CueScore's order of play; UV 19 Dec, the cards showed each player twice, 20261219114800), the cards' events (both submitted for a team card, submitted and agreed for one player a side, each with its fingerprint, so `tdc_card_state` reads them settled), and the director's scores where CueScore's is not its frames'. It writes with the card's lock open (`tdc.card_unlock`, as a merge does) and refreshes the planner's figures before the fingerprints (`private.tdc_cuescore_restat`). Then each match is checked against CueScore: frames won, settled, each frame's winner and both players (`private.tdc_cuescore_team_checks`), and the draw's scores. The edit log keeps one row a frame, its insert (a director's path left an update too). The BSA championships (4,750 frames, then Round 1's 182 matches) take about 11 s on the local copy, preview or Save, where frame by frame they took 135 s. A cut-off Save keeps nothing (the client's `COMMIT` never comes).
- **Finished** is worked out from the matches, never CueScore's status. It is listed, not sanctioned, and its page says "Imported from CueScore" with a link (`settings.cuescore_id` in `tdc_competition_view`).
- **Tells nobody.** What the import made in `tbl_notifications` is deleted in the same transaction, by competition, tournament and match.
- **Kept:** every import in `tbl_cuescore_imports` (who, when, our event, the players chosen, the report, CueScore's raw answer gzipped).
- Tests: 206, 209 and 213, and `npm run test:edge` (`cuescore-import/cuescore.test.ts`); page check `staff-import`.

## Deleting a tournament

`tdc_delete_tournament`, the site owner only (`tdc_may_delete_tournament`). It deletes its matches too, off the draw included, each recorded in `tbl_deleted_matches`. Refused while it is sanctioned ("Turn Sanctioned off first.") or once players have paid on the site ("Cancel it instead."). The series' other nights stay.

## What a stranger reads

A signed-out visitor's entrants on the tournament's page come from `tdc_tournament_poster` (`private.tdc_poster_snapshot`), named for the poster page they were built for (UV, 15 Dec: "Remove the old poster page").

- **Live:** built as it is read. The stored `snapshot` is read by nothing.
- **Shared unless hidden.** Every tournament gets a shared row in `tbl_posters` when it is made. `tdc_unpublish_poster` hides it and turns Visible to public off; `tdc_publish_poster` shares it. No page calls either.
- **Hidden reads the same as missing**, so a stranger is not told that it exists. Whoever runs it sees it either way.
- **Trap:** only what `private.tdc_poster_snapshot` puts in can be seen by a stranger. It is the one place to check before adding anything. Which rules are in it is a list in `private.tdc_poster_rules`.

## Old pages

Headings that code and older notes still name. The pages are gone, and what they did is in `competition.md`.

### The admin pages, one job each

Run the draw, the entries, officials, settings, tables and table columns are cards on the tournament's page.

### The follow page

Now the TV page, `/competition/tv/`.
