# Leagues

Leagues, seasons, teams, players, the schedule, lineups, the captain's scorecard, signing and standings. The pages themselves are in `competition.md` (one page for every event) and `matches.md` (a match).

## What's true now

- A **league** is a series: its name, rules, picture and document. A **season** is one running of it. A **night** is a stage of the season, and its **fixtures** are the matches on it.
- `/competition/?c=<season>` is the season's page for everybody, and whoever runs it edits it there. Every page under `/leagues/` only forwards.
- Anybody with an account can start a league. Whoever runs a season is its league director (LD), its venue's owner, admins and staff, or the site owner.
- League players need an account, so that they can say for themselves that they are playing. The one exception is a **placeholder**, made by an import.
- A player's place is interested, active, away, withdrawn or suspended. Only active plays.
- A team is as many players as the team size, plus the season's reserves. Its captains run it; the LD can do everything a captain can.
- Team size says how long a night is: five players a side is five sessions of five frames, 25. Team size 1 is a singles league, where a fixture is one ordinary match between two players.
- **Frames are the only record.** Scores, winners and standings are counted each time.
- Each captain sets who plays first to last and locks it. Neither sees the other's until both are locked. Then every frame is made, and the rotation decides who meets whom.
- Reserves come in one frame at a time, at most one frame a session each.
- Either captain records any frame; a player records their own; the LD records anything.
- There is one set of frames, not one a captain. Both captains sign it, and the second signature finishes the match. Any change after a signature voids it, and putting the change back revives it.
- A changed entry that somebody else had entered is a **discrepancy**: blue until the overruled side accepts it or signs. It never holds up signing.
- Once both have signed, the card is final for the captains and players; the LD can reset the match. Nobody approves a league card.
- The LD can enter a score instead of the frames, on the page for a singles match. It is a separate record, and it counts.
- Standings count finished matches only, as a tournament's do. Each season chooses its own columns and its own ranking.
- **A season's page works as a tournament's**, with the nights added: the draw's switch (Draw as the season's table with Order by points, Rounds, Player), a team's name opening its pop-up, Individual beside Team (`competition.md`; `docs/design/leagues.md` §9).
- A league is public or not. Its players' figures are public only if the LD turns that on.
- Fixtures, start times and moved matches send nobody anything. Being added, a request to join a team, and a locked lineup do.

## Where it is kept

| What | Where |
|---|---|
| League | `tbl_series` with `called = 'league'`: name, rules, picture, document, `show_generated_rules`, `venue_id`, `side_size`, `next_match_number` |
| Season | `tbl_competitions`: status, dates, `rules` (its overrides), `entry_mode`, `paid_confirms`, `is_listed`, `public_shows_players`, `max_reserves`, `notes`, `schedule` (the settings the generator last ran with) |
| Night | `tbl_stages`: `position` is the round, `rules` the night's own |
| Match on the schedule | `tbl_fixtures`, with `tbl_fixture_tables` for its tables; `external_ref` is an import's own reference, unique in a season so the import can run again |
| Team | an entity of kind `team`, its entry in the season (the same id) and its players in `tbl_members`: `status`, `is_captain`, `seat`, `confirmed_at`, `paid_at` |
| Singles player | an entry of their own solo entity |
| Roles | `tbl_competition_roles` |

- Dates must be in order and names at least two letters; both are refused with the reason.
- **The old league tables are copies.** `tbl_leagues`, `tbl_league_seasons`, `tbl_seasons`, `tbl_teams`, `tbl_league_season_entrants`, `tbl_league_fixtures`, `tbl_league_standing_columns` and `tbl_team_join_requests` are filled by the `private.tdc_mirror_back_*` triggers for the functions that still read them. Write only through the functions (`private.tdc_put_league`, `tdc_put_league_season`, `tdc_put_league_entrant`).
- A season's period can be shared by several leagues. Its dates then can't be changed from one of them, so a page sends dates only when they changed. `p_clear_dates` means "set exactly these".
- **A team belongs to one season.** `lineage_id` joins its seasons together, through `tdc_create_team(…, p_continues_team_id)`: the same league, one team a season. No page offers it (Not built), so history by name alone would join two different teams.
- "Who is in team X" has two answers: the roster now, and who actually played. A screen must say which it shows.
- **Trap:** entrants carry who has paid, so their table has no read policy at all. Whoever runs the season reads them with `tdc_league_season_entrants`; everybody else gets names from `tdc_team_roster`, `tdc_league_season_rosters` and `tdc_league_team_rosters`.
- A season has notes of up to 2,000 characters (`tdc_set_league_season_notes`). Whoever runs it writes them, and **everybody who can open the page reads them**, under the banner. Leagues, fixtures and entries have none.
- Deleting a season, and the league with its last one: `tdc_delete_league_season`, from the owner's events page (`foundations.md`).

### The pages, the files

| Address | Goes to |
|---|---|
| `/leagues/` | `/competitions/` |
| `/leagues/season/`, `/fixtures/`, `/manage/`, `/settings/` with `?s=` | `/competition/?c=…&k=league`; the tab and `&team=` are dropped, and no season goes to `/competitions/` |
| `/leagues/new/` | `/competition/?new=league` |
| `/leagues/card/?m=` | `/match/?m=`; no match goes to `/matches/` |
| `/leagues/my-matches/?s=` | `/competition/my-match/?c=` |
| `/leagues/follow/?s=` | `/competition/tv/?c=` |

They stay because messages already sent, and some still being sent, carry the old addresses.

Code: `scripts/league-card.js` (`TDCTeamCard`, the card between two teams, with `_includes/match/team-card.html`), `league-sessions.js` (`TDCLeagueSessions`), `league-standings-def.js` (`TDCStandings`), `parts/league-rules-sheet.js` (`TDCLeagueRulesSheet`); `league.css` and `match.css` (`.tc-*`). The season's page is `scripts/competition.js`.

### The admin pages, one job each

There are none now: each setting is on the card of the thing it changes (`competition.md`).

## Who may do what

| Who | Counts as | May |
|---|---|---|
| Runs the season (`private.tdc_can_run_league`) | Its LD, the owner, admins and staff of the venue it belongs to, the site owner | Everything on the season: settings, players, teams, schedule, nights, lineups, scores, officials |
| Manages the league (`private.tdc_can_manage_league`) | Whoever made it, the LD of any of its seasons, the venue's people, the site owner | Name, rules, picture, document, standings document settings, a new season |
| Captain (`private.tdc_can_control_team`) | Any active captain of the team; there can be several | The team's name, picture and order, claiming and releasing players, marking away, making a captain, the lineup, the signature, any frame of their match |
| Player | Active in the season | Their own frames, their own place, asking to join a team |
| Scores a match (`private.tdc_can_edit_match`) | In a singles league: the two players, the match's referee, the season's referees and scorers, the people of the venue the league belongs to, whoever runs it. On a team card: the captains, each player, whoever runs the league ("A frame", below) | `matches.md` |

- A new league belongs to a venue only if an owner or admin of that venue makes it there. It can't be changed afterwards: no page sets it (Not built). Where it is **played** is a separate list for each season (`foundations.md`, venues), and it carries over to the next season.
- Making a season makes you its LD.
- Anybody signed in may run up to three unfinished events at once (`foundations.md`). Opening a finished season again counts against whoever made it.
- A role is added with `tdc_add_league_role` and taken away with `tdc_remove_league_role`. The last director of a league with no venue behind it can't be removed, or nobody could run it. The role is stored as `director`, shared with tournaments, and shown as "League director". Referees and scorers can be added too, but `tdc_record_frame` lets them enter frames only in a singles match, not on a team card.
- **Only whoever runs the league makes or deletes a team.** Deleting is refused while it has players (those away or withdrawn count too) or matches. A name is used once a season, capitals ignored.
- A captain is a mark on their place in the team, not a role, so it goes when they leave.
- **Trap:** a permission helper must answer true or false, never null. A null passes an `if not …` check.

## Getting into a league

The season's entry setting (`entry_mode`):

| Setting | Stored as | What happens |
|---|---|---|
| The director adds players | `director_only` | Nobody can put their own name down |
| Players put their name down | `interested` | They are **interested** until the LD lets them in |
| Players join | `self_confirm` | They are in at once |

A league made on the blank page or in the New League pop-up starts as singles, players join, Visible to public (the pop-up sends it on), with a season named for the year (`tdc_create_league_with_season`). A later season starts with the director adding players, not public, paying not confirming, and 2 reserves.

| Status | Means |
|---|---|
| Interested | Name down, not in: no team, no matches, not waited for |
| Active | In, and plays |
| Away (`inactive`) | Still in the team, not playing for now |
| Withdrawn | Left. Coming back starts unconfirmed, and on the team they left, even if it has filled up since |
| Suspended | The LD's decision. They can't put their name down again |

- **Only active plays.** Moving somebody to interested or suspended takes their team and captaincy; away keeps both.
- **Confirmed** (`confirmed_at`) means the player has said that they are playing. Only an active player can press it. It gates nothing: the LD can start a league with nobody confirmed, and a captain who has not confirmed still runs their team.
- **Ready to begin** (`tdc_league_season_readiness`, for whoever runs it and its captains) says who has not confirmed, who is on no team and which teams have no captain. It stops nothing: the LD can run such a team's night for it.

| Season | Confirmed when |
|---|---|
| Paying confirms the place (`paid_confirms`) | The LD ticks Paid, which also makes an interested or away player active. Not a withdrawn or suspended one |
| Interested, paying doesn't confirm | The player presses Confirm once they are let in |
| Players join, paying doesn't confirm | At once, on joining |
| Added by the LD | The player confirms for themselves |

What a player is offered at each point, and the words, are in `competition.md`, "Entering a league". Functions: `tdc_league_show_interest`, `tdc_confirm_league_entry`, `tdc_unconfirm_league_entry`, `tdc_withdraw_league_entry`, `tdc_set_team_player_active`.

- Names can be put down whatever the season's state, where the entry setting allows it.
- "I am not playing" takes back only the confirmation: place, team and payment stay.
- How many names are down can be seen by anybody; whose they are, only by whoever runs the league.
- A player who is already in asks the LD to withdraw them: the page offers Withdraw only while their name is down. The function lets anybody leave except a team's only captain: "Name another captain first, or ask the league director".
- **Players need an account**: "Walk-ins and guests cannot play in a league…". Both the search (`tdc_search_league_players`) and a trigger (`private.tdc_league_entrant_needs_account`) hold it. The trigger is on insert only, because joining a walk-in to an account moves rows.
- **A deleted account** (`foundations.md`, "Deleting an account"): the player stays on the roster as Withdrawn, with their frames, and the placeholder and needs-account checks let a deleted player through. A singles team of one takes "Deleted player" when the site owner removes the name.
- A player has one place in a season, so one team at a time. Adding somebody already in never moves them or takes their captaincy. Adding a withdrawn player brings them back.
- Several entries can change at once: `tdc_set_league_entrants_status(ids, status)`, one season at a time.
- **Removing a player** (`tdc_remove_league_entrant`) deletes their place, even if they have played; their frames stay and still count. Marking them withdrawn keeps it. A singles player with a match made, or a walkover, can't be removed: "Ann has a match in this league, so their place can't be removed. Mark them withdrawn instead."
- Not built: a captain inviting a player; paying a league fee on the site (`payments.md`).

## Teams

- **The limit** is the team size plus the season's reserves (`max_reserves`, 0 to 10, 2 to start with), counting active players only. Away players don't count. It is a limit on captains: the LD can go over it, and lowering the reserves can leave a team over it. Nobody is taken off.
- Reserves can be lowered below what a team already has: it keeps its players, and its captain can add nobody until it is under the limit.
- A captain claims a player who is active and on no team. Claiming does not depend on `captains_claim`, which is stored and read by no claiming function. Refused when full: "Team 0 is full: 7 of 7 active players. Mark somebody away first, or ask the league director." To take a player from another team, that captain releases them first, or the LD moves them.
- The LD moves anybody (`tdc_set_league_entrant`). A move drops the captaincy unless the call keeps it. Frames already played stay with the team they were played for.
- **Away** is marked by the player, their captain or the LD. Coming back is refused when the team is full, except by the LD. A player who asks to come back (`tdc_league_show_interest`, where asking confirms), from away or withdrawn, onto a full team is back in the league with no team and told so under the bell (`league_team_full`); a captain claims them once there is room.
- Only an active player can be made a captain. **A team's last captain** can't be released, unmade, marked away or withdrawn by a captain or themselves; the LD can do it.
- **The order of the team** (`tdc_set_team_order`) is only how it is listed. It is refused if the team changed meanwhile.
- A team has a picture (`team-pictures`, `tdc_set_team_picture`); without one its initials are drawn. It can be changed by its captain or the LD. A deleted team's file stays in storage.
- Teams and players can be added after the season has started.

### Asking to join a team

- An active player with no team asks (`tdc_request_team`); asking twice is one request. Refused when the team is full, or when they are on one already ("Your captain has to release you before another team can take you"). They can ask several teams, and cancel (`tdc_cancel_team_request`).
- The team's captains are told. A captain or the LD takes them, or declines (`tdc_decline_team_request`), which sends nothing.
- **Landing on any team, by any path, clears all their requests in that season** (a trigger on `tbl_members`). They are told if it is a team they had asked.
- Kept in `tbl_entity_join_requests`.

## What is sent

In the `league` category, on the phone and in the tray (`notifications.md`):

| When | To | Says |
|---|---|---|
| The LD adds a player, or brings them back (`league_entry_added`) | The player | "You have been added to …", and to confirm that they are playing |
| The LD lets in somebody who put their name down, unless paying confirms (`league_entry_added`) | The player | "You are in …" |
| A player asks for a team (`team_join_request`) | Its active captains | Who is asking |
| They are taken (`team_join_taken`) | The player | The team |
| A player comes back onto a full team (`league_team_full`) | The player | "… is full, so you are back in the league without a team. A captain can claim you." |
| A captain signs a team card, or raises a dispute | The other team's active captains | "Scorecard to check: … Sign yours, or say what is wrong."; after the second signature "Match finished"; a dispute with its reason (`notifications.md`, "Scorecard notices"). Matches switch |
| A side locks its lineup (`lineup_locked`) | The other side's active captains | "… have put their lineup in": lock yours to see it and start the night |

**Not sent:** a fixture made, moved or started, a declined request, a removal, a frame somebody else changed on a team card (in a singles match it is sent: `matches.md`).

Making the schedule tells nobody because it is the LD's working document: it is often changed or made again, and each time would be another message. Telling the players that it is out would be a separate press (*Claude's*; not built).

## What strangers see

- `is_listed` (**Visible to public**: on for a league made on the site, as for a tournament, through `tdc_create_league_with_season`'s `p_is_listed`; off for a demo's and a later season's) puts the league in the lists and opens its page signed out: the season (`tdc_competition_view`) and the standings (`tdc_public_league_standings`). No page calls `tdc_public_league_season` any more. Off, both answer as if the league did not exist. A signed-in person can always open any league.
- Signed out, nobody is sent player or match ids, full names, pairings or scores. The notes are sent.
- `public_shows_players`, off at first:

| | Off | On |
|---|---|---|
| Teams | Name, picture, places | The same, with their players, pictures and captains. Away players are listed with no mark, withdrawn ones left off |
| Players' standings | Display name and place only | Every column |

- The counts behind the ranking still travel when it is off, because places are worked out only in the browser.
- Who runs the league is always shown.
- `private.tdc_audit_anon_reach` and its test pin everything a stranger can reach.

## Rules

**One ruleset, in three layers:** the league's, the season's overrides, the night's own. They are merged in `private.tdc_rules_for_league_season` and `private.tdc_rules_for_league_fixture`, and **frozen onto each match when it is made**. The match settings themselves are in `matches.md`. A season's overrides have no form (Not built).

| Team-play setting | Key | Values | Does |
|---|---|---|---|
| Team size | `team_size` | 1 to 10 | 1 is singles. Otherwise players a side, sessions, and frames a session |
| Who meets whom | `rotation` | null, or a table | Below |
| Frames in strict order | `strict_frame_order` | off, on | On: the card offers only the next frame. Off, frames are played in any order as tables come free, as most leagues do |
| Lineup cutoff | `lineup_cutoff_hours` | 0 to 336, 0 is none | Hours before the match when lineups lock themselves |
| Reserves | `max_reserves` on the season | 0 to 10 | The team's limit |

- **Team size says how long the night is; the win condition says who won.** A team card is played to the end and every frame counts, whatever the target.
- The starting rules are `TDCMatchDef.LEAGUE_DEFAULT_RULES`: five a side, 25 frames, draws allowed, breaks recorded, break and finishes counted, and who breaks not worked out from the frame before. Every one can be changed. A fixed number of frames with draws allowed suits a team night best: two empty seats make no frame, so a race's target can become impossible to reach.
- A night may have its own rules, except the sport, the rule version and the team size, which belong to the league.
- **Trap:** who may enter scores (`score_entry_mode`) is written in a league's rules but not held by the database for a league match: the two sides and the LD can always enter.
- `private.tdc_check_league_rules` is the match check plus a team size. Changing a league's rules checks every one of its seasons.

**Changing the rules once matches exist** is never refused, and never rescores a frame (`private.tdc_refreeze_league_matches`):

| Match | Gets |
|---|---|
| No frames, no locked lineup, nothing on its card | All the new rules |
| Between two players, under way | Only the settings that changed |
| Submitted or settled, or a team match with a lineup locked or a frame | Keeps the rules it has |

The save says how many were updated and how many kept theirs.

### Who meets whom

- **Standard:** session 1 is the captains' order, H1 against A1 and so on. Each later session the away order moves one place, so everybody meets everybody.
- **A table of its own:** a row for each session, naming the away player each home position meets; or pairs `[home, away]` in playing order, for a league whose paper sheet opens each session with a different home player, so that frame 6 is the same frame on both.
- Session 1 must be H1 against A1 and so on. Nobody plays twice in a session. The same pair meeting again in another session is allowed, with a warning.
- **Read it only** through `private.tdc_rotation_away`, `tdc_frame_session`, `tdc_frame_position` and, on a page, `TDCMatchDef.rotationFrames`.

### The rules document

- **League rules** are written from the settings (`TDCLeagueRulesSheet`, with `rules-doc.js`). A setting with no words of its own is listed under Other rules, so a new one can't go unseen.
- Approval and the dispute window are left out for a team league: two signatures settle a card.
- It names the LDs; signed in, each links to their profile.
- **A league may also have one PDF**, up to 5 MB, shared by its seasons. Whoever manages the league adds, replaces and deletes it.
	- Any signed-in player opens it, in a new tab, by a link that lasts five minutes. A visitor is told that it exists and to sign in.
	- The generated rules can be hidden only while there is a document. Deleting it shows them again (`tdc_set_league_show_rules`).
	- Nothing scans it for viruses, so the link says who it is from.
	- Private bucket `league-documents`, `<league id>/<uuid>.pdf`, type and size held by the server, `tdc_set_league_document`. The file's original name is not kept. The folder holds two at most, the old and the new while replacing (`private.tdc_league_document_slot_free`).
- The league's picture: `league-pictures`, `tdc_set_league_picture`.

## The season's state

**Taking entries, Running, On break, Finished.** The LD sets it (`tdc_set_league_season_status`); it is never worked out from the dates, because a list of fixtures can't know about a holiday break. A new season is Taking entries. No state locks anything: a finished season can still be changed. It only leaves its players' menu. A new state needs the check constraint, `TDCMatchDef.LEAGUE_STATUS` and a colour.

## The schedule

`tdc_make_league_schedule` runs the generator (`tdc_generate_league_fixtures`) with the season's kept settings. Every team meets every other once a pass, and the sides are swapped on the return, so home and away come out even.

This is for a season whose fixtures are set in advance. A season's nights can also be paired on the night, or be tournaments: `competition.md`, "The season formats".

| Setting | Limits |
|---|---|
| Times each pair meets | 1 to 4 |
| Matches a night for each team | 1 to 6 (the page offers 1 to 3) |
| Days between nights | 0 to 365 (the page offers every week or every two) |
| Dates to skip | Any: the night moves to the next one |
| Tables a match | 0 to 20, numbered on through the night |
| Tables available | 1 to 99. The match that reaches the limit gets what is left, and later ones get none |

- Needs at least two teams, each with an active player; a team with nobody is named. Tables need a venue to be played at: "Set where it is played first." They are always the tables of the season's first venue.
- Times are Johannesburg time.
- **Table numbers never start again within a night**, even where a team plays twice: starting again put a team on the same tables for both matches, and UV wants them different. The LD changes them by hand if the venue needs it.
- **An odd number of teams** gives one a bye each night: a fixture with only a home side.
- It refuses when there are fixtures already, unless replacing them. Clearing (`tdc_clear_league_fixtures`) is refused once any match is finished ("One match is finished, so the schedule cannot be cleared…"), and asks first when matches exist.
- Not built: generating the rest of a season that already has fixtures.

### League fixtures by hand

| Action | Function | Refused, or what to know |
|---|---|---|
| Add a match or a bye to a night | `tdc_add_league_fixture` | It goes last, at the night's time, with no tables. Refused: a team against itself, a team not in the season |
| Change who plays, when, where, the tables | `tdc_set_league_fixture` | Below |
| Move to another night | the same | It goes last on that night |
| Swap two sides | `tdc_swap_league_fixture_sides` | Refused: different nights, a bye, the same player, a side against itself |
| Remove a match | `tdc_remove_league_fixture` | Refused once it has been started. A night left with no matches goes too |
| Change a whole night: date and time, venue | `tdc_set_league_night` | Finished matches stay where they were; the rest keep their distance from the night's start |
| A night's own rules | `tdc_set_league_night_rules` | |
| Remove a night | `tdc_remove_league_night` | Matches already started stay. The page refuses when every match on it has been started |

- **Changing who plays takes off a match that has not been played**, locked lineups included, and says so. It is refused once there is a frame or an LD's score, or the match is finished (`private.tdc_league_take_unplayed_match_off`). Changing the date or the night keeps the match.
- A finished match stays on its fixture; `tdc_detach_league_match` refuses it. A team night off its fixture is gone from everybody's menu; a singles match off its fixture stays in its players' menu.
- A fixture can be at a venue of its own; on the page it is set for a whole night, from the season's venues. With none, it is at the season's venue if there is only one. Who may choose a venue: `foundations.md`.

### A league brought in from CueScore

A CueScore team league comes in as a league with one season, its teams and every night (`docs/systems/tournaments.md`, "Imported from CueScore"; `private.tdc_cuescore_league`). Each night played is entered as a captain would: both lineups, every frame with who played it, both cards signed. The lag decides each frame's break (`lag_each_frame`), and a break and finish is recorded only when the winner broke and CueScore counted a runout. Its walk-ins are placed directly (`private.tdc_put_league_entrant`), since `tdc_add_league_entrant` takes account holders only. It has no venue. A player on two teams is asked in the import's log: moved (on their last team) or two people (`tournaments.md`, "Asked in the log"). Refused: doubles frames, a night that is not one frame for every pair of positions.

### Sessions within a night

With more than one match a night, the fixtures fall into sessions. A session ends where a team would play twice. It is counted from the order of the fixtures and never stored (`TDCLeagueSessions.of` and `line`). The lines are drawn only when they give exactly as many sessions as the most matches any team has that night; an edit that puts a team twice in a session loses them.

### Starting a match

- `tdc_start_league_night` starts a night; `tdc_create_league_match` one fixture. Only whoever runs the league. It freezes the rules, gives the match the fixture's date and tables, and a second press changes nothing. A bye has no match.
- From then on it is in the menu of every active player of both teams. "Set lineup" waits for a captain until it is locked, and a signature for whoever has still to sign.

### Resetting a night

The LD puts a match back to not started (`tdc_reset_league_match`), a signed one included. The match and its link stay. Its frames, edits, acceptances, signatures, lineups, locks, the LD's score and its messages are deleted. The signatures are deleted rather than voided, because the same frames entered again would revive them. `tbl_league_match_resets` records who reset it and what was there; no page shows it.

A reset match takes the night's own rules (`tdc_rules_for_league_fixture`).

## The lineup

A match between two teams opens the team card at `/match/?m=<id>` (`TDCTeamCard`). A tournament's teams and a team match made for itself use the same card; what differs for them is in `tournaments.md` ("Pairs and teams") and `matches.md`.

- **A captain sets only session 1**: one player for each position. The rotation works out the rest, so a five-a-side night is five sessions of five frames.
- Every active player is taken to be there. Everybody not in the order is a reserve. Nobody ticks who is here tonight.
- Who may: that side's captain, and the LD for both (`private.tdc_can_set_lineup`).

### The lineup page

- Your own team is first, then the other, then **This season**: where each stands, the better one green.
- The list is in lineup order. Anybody below the team size is under **Reserves**. Drag by the handle, or use the arrow keys.
- It starts from the league's standings, with the strongest in the night's last frame. Away and withdrawn players are listed and can't be moved.
- Each team switches between its scorecard and its players' season figures. The other team's scorecard is face down until both are locked. Frames are numbered F1 on, and the last session is green.
- The LD picks which side to set, and sees both.

### Nothing is sent until the lock

- What a captain chooses stays on the page: closing it loses it. **Lock** sends it all at once (`tdc_submit_lineup`), warns about empty positions, and can't be undone by the captain.
- **Neither captain sees the other's lineup until both are locked.** The database holds the names back (`tdc_match_lineup`), and `tbl_league_match_order` can't be read directly.
- **The cutoff** locks both sides as they stand so many hours before the match. A side with nothing saved is locked empty, and a lineup chosen on the page but never locked was not saved. It happens when somebody opens the card after that time, and the card says so (`tdc_apply_lineup_cutoff`).
- The LD can unlock a side until both are locked, which makes the frames (`tdc_unlock_lineup`). No page offers it.

When both are locked the frames are made and the match is under way (`private.tdc_materialise_lineup_frames`):

| The two positions | The frame |
|---|---|
| Both filled | Waiting to be played |
| One filled | Waiting, with an empty seat. A reserve or a latecomer can take it until the card is signed; then it is a walkover to the side that turned up |
| Neither | No frame |

Frames are numbered from 1 with no gaps, so an order with holes has fewer frames than the paper sheet; `lineup_slot` keeps the sheet's own place.

An old match with no team size takes its length from the win condition: the target of a fixed number or a best of, twice the target less one for a race, otherwise the fuller side.

### Reserves

Tap a player's name on a frame and choose (`tdc_swap_frame_player`). A captain for their own side, the LD for either. **One frame at a time**, never for the rest of the night.

- A reserve plays at most one frame a session.
- Somebody in tonight's lineup keeps their own position and can't come in elsewhere.
- Nobody faces the same opponent twice in a night.
- Not on a finished frame: clear its result, swap, enter it again.
- The position's own player can always be put back.

A swap never changes how many frames there are. A team with nobody spare is told so, and where a captain claims one. `tbl_league_match_squad` is who played: in the lineup, or came in.

## The captain's scorecard

The banner has the league, the state, the teams and captains, and the details folded. Messages are on the pill at the foot: a refusal stays until it is closed.

| State | Means |
|---|---|
| Lineups not in | One or both still to lock |
| Playing | Frames to play, or nobody has signed |
| Waiting on a signature | One side has signed this card |
| Re-opened | Both had signed, and something changed. It still counts in the standings until it is signed again |
| Signed by both | Final |
| Disputed | One side has said the card is wrong |
| Published | Approved by a director: a tournament's card only |

### Now and next

- **Under way** first (a frame with its lag recorded), then **Now** (what should be on the other tables), then **Next**. It lists up to two for each of the fixture's tables, four tables if none are set, and always every frame under way.
- Below it, each session folds. The ones being played are open.
- In strict order only the next frame can be entered. The page holds this, not the database.

### A frame

- Tap the winner's picture, or the switch. Tap again to clear the result; the lag stays.
- **The lag** is a switch of three: one side, nobody yet, the other. A winner with no lag set asks for it.
- **Break and finish, golden break and reverse break and finish** are offered only if the match's own rules record breaks and count them, and they fit the lag. The third goes to the side that lost the lag. The first two go to the lag's winner, or to either side where Break & finish needs the breaker is off. Moving the lag so that one no longer fits makes it an ordinary win.
- A captain enters any frame of their match, the LD any. A player enters only their own ("That is not your frame…"), and so does a referee or scorer who is playing: the role gives them nothing here.
- **Trap:** `tdc_record_frame` writes the whole frame from what it is sent, so each tap sends the frame as it is with the change laid over. On a team card it never makes a frame and never changes who plays, or a player could put somebody else in a seat. A player who moves to another team keeps the frames they are already in.
- **The reserve picker is the only way to change who is in a team frame**, for the LD too: a list of players sent with a result would skip the reserve rules, and anybody in a frame may score the match.
- **Trap:** sending no lag means "work it out". That is right only where each frame is lagged or the sheet names the breaker.
- The card updates by itself on every phone looking at it, and reads again when a phone comes back. It waits for its own saves first.
- **Trap:** a choice not saved yet is laid over every read (`unsaved` in `league-card.js`). Without that, the next tap sends the old value back and undoes the first.
- A team card records no frame times and no score within a frame.

### What a player sees

- Somebody playing tonight who is not a captain sees their own frames first, themselves on the left. They enter them while the night is on.
- Once it is finished, the same place shows **Your Frames**.
- Everybody can read the whole card: **Head to head** or **By session**, a team at a time; the phone remembers which. A reserve has their own row in Head to head; in By session the frame stays with the position, with the reserve's picture on it.
- Head to head is never shrunk to fit the screen (tried, and UV put the size back): it scrolls sideways with the players' column held still.

### A completed card

Signed by both, or published, it shows each session as a plain table: no switches. Whoever runs the league taps a frame to correct it, on a pop-up card with that frame's switches (*Claude's*).

### The card's colours follow a fixture's

The same on the card as wherever its fixture is shown:

| Colour | Where |
|---|---|
| Yellow | Not finished: the state until both have signed, a side that has locked, the score while it is played, the lag |
| Green | Finished: signed by both, the winner's name and score, a frame won; both sides of a draw |
| Grey | The loser once signed, a frame lost, published |
| Red | Disputed |
| Blue | A discrepancy |

Your own team is underlined. A frame won by a break and finish, golden break or reverse break and finish shows B&F, GB or rB&F.

### The scoresheet picture

The picture button, above Raise a dispute, makes the card as a JPEG laid out like a paper scoresheet: both teams and the score, a row a frame with each side's position, player, special win, lag and point, the totals of each session and of the night, the two signatures, any dispute's words, and the time it was taken. A reserve, an empty seat and a walkover are marked. A phone shares it with the teams, the league and season, the discipline and the date; a computer downloads it. If the phone took too long to allow it, the next tap shares it.

It is kept near 1 MB (UV). Not WebP, though smaller: not every phone saves or forwards one. The message that goes with it leaves out "The Dive Club".

## Signing

There is only one set of frames, so the site never asks whose version is right. The two signatures are the check.

- A captain signs for their side, the LD for either. Nobody else can, and silence never settles a team card: a missing signature is not an unanswered result. Each signature shows who gave it, as captain or director, and when. The LD always signs as director, for their own team too.
- Signing stores the card's version and a fingerprint of its frames (`tbl_match_events`, `submitted`, with `signed_as`). The card is agreed when the last signature of each side stands for the frames as they are now.
- Whoever runs the league always signs as its director, for their own team too, so a director's signature never reads as if the team had signed.
- **Changing a frame voids both signatures. Putting it back revives them**, except after a dispute. The lag, the winner, the special win and who played all count as the card; times and the name of who broke don't.
- **A card can be signed with frames unplayed**: they count for nobody. Empty seats become walkovers, and the page warns first.
- **The second signature finishes the match.** Nobody approves a league card (`tdc_approve_card` refuses it).
- Then the frames are locked: "Both captains have signed this card. Only the league director can change it now." (a singles league's: "Both players have agreed this card. Only the league director can change it now.") The database lets the LD change one, which re-opens the card for both to sign. They tap the frame (A completed card, above); once the card is re-opened its switches are live for everybody who had them.
- When a captain won't sign, the LD signs for that side.
- **A dispute** is raised by a captain (the database takes it only from somebody on one of the teams), needs a few words, and is possible only while the card waits for a signature. It puts the match back under way. After it, a side that had signed signs again, even if the frames end up the same.
- **The LD's own score** (`tdc_set_match_override`) finishes a match without its frames, or over them. It is a separate record that says who set it, can be cleared, and never touches a frame. The page offers it, and the walkover, for a singles match only; a team night has no page for it (Not built).
- Under the card, the **changelog** lists every change after the first entry: the frame, what changed, what it was and is now, who and when, in groups between signatures. A reserve coming in is not listed: the frame log holds only what is on the frame.

### Discrepancies

A discrepancy is an entry that one person made and another changed (`tdc_card_discrepancies`).

- The lag and the result are separate. Signing counts as making every entry on the card. Filling an empty frame overrules nobody. A lag counts only if somebody set it.
- It is blue on the frame and in every table, for everybody, with "Changed by …".
- Tapping your own answer back in is a change too, and now the other person is the one overruled.
- It clears when the person overruled, their captain or the LD **accepts** it (`tdc_accept_frame_change`, `tbl_frame_change_accept`), when that side signs afterwards, or when a director publishes the card. Accepting does not change the card, so signatures stand.
- **It never holds up a signature.**

## Singles leagues

Team size 1 (`private.tdc_singles_season`). **The player is their own team**, with the player's name and picture.

- No teams to make, no captains, reserves, lineups, rotation or signatures. No away or suspended: a player is interested, in or withdrawn.
- A fixture is one ordinary match on `/match/` (`matches.md`): entered, submitted, then agreed by the other player, or settled when the time to object passes, or at once where the league's Approval is none. If the LD submits it, either player can answer. A placeholder can't, so theirs waits for the time to pass.
- **It counts in the standings from the moment it is submitted.** An objection takes it out again until it is settled.
- A match can't start unless each side has an active player.
- **A league can be switched between singles and teams.** Going to singles, active players with no team get a side of their own. A team of several is left for the LD to sort out, and its match can't start until then ("… has 2 active players…"). Going back to teams, each player stays as a team of one until the LD moves them. Going to singles is refused while anybody is away or suspended, with the database's own words ("a singles season's entrant cannot be inactive"). A team match already made stays on its fixture until it is taken off. The standings columns stay as they were.

## Standings

`tdc_league_standings(season, live)`, counted every time from completed frames. Nothing is stored.

- **Counts:** only matches on the schedule: a finished match, or one with the LD's published score (a draft counts for nothing). An abandoned match never counts.
- **Finished results only,** as a tournament's table (UV, 20 Dec: the page's Live switch taken off). `tdc_league_standings` still takes `p_live`; the page sends false.
- The side with more frames wins the match. A player's matches are the ones they played a frame in, won when their side won. A walkover is a frame played and won by the side that turned up.
- An LD's score counts for the two teams, and in singles for the two players. It can't be shared out among a team's players.
- A player is listed if they are active or away, or have played a frame that counts. They are listed under the team they are in now; each frame stays with the team it was played for.
- Level at the number of decimals shown is the same place: 1, 2, 2, 4. Nothing to divide by is shown as "–".

**The columns belong to the season**, so one league can't change another's, nor a past season.

| | Starts with (the number is the order it ranks by) |
|---|---|
| Players | Frames Played, Frames Won (1), Win % (2) |
| Teams | Matches Played, Matches Won (1), M Win %, Frames Played, Frames Won (2), Frames Won % |
| Singles | Matches Played, Matches Won (1), Frames Played, Frames Won (2), Win % |

- Up to 20 columns a table. A name of 1 to 24 letters, used once. An equation of up to 40 parts, built by tapping figures, numbers, + − × ÷ and brackets; two columns of a table can't have the same one. 0 to 3 decimals. An optional place in the ranking, highest or lowest first; setting a place already taken swaps the two.
- The figures (`private.tdc_standing_vars()`): frames played, won and lost, home and away; lags won; frames won with and without the lag; break and finishes, reverse ones, golden breaks; walkovers; matches played, won, lost, drawn, home and away; players used; minutes and timed frames (0 on a team card, which keeps no times); nights played and won; place points (`tournaments.md`, formats); leagues and seasons played, on the whole site.
- Functions: `tdc_add_standing_column`, `tdc_remove_standing_column`, `tdc_move_standing_column`, `tdc_set_standing_column_rank`, `tdc_reset_standing_columns`, on `tbl_standing_columns` (scope `player` or `entry`).
- An equation is a list of parts, never text: it is never run as code or SQL.
- **Ranked in one place**, `TDCStandings.rank`, in the browser.
- Points for a win and a draw are an equation: 3 × matches won + matches drawn.

### Every team's star on its card

`tdc_team_star_counts(season)` counts what a team's star needs: its players' frames together, walkovers and doubles left out, and its matches played out of those scheduled. **It is drawn in the tournament page's Player view** for a team in focus (`competition.md`, "Player"); a team's card on a league page does not show it.

## League placeholders

A **placeholder** is a league player with no account, made only by an import of a league that ran elsewhere. Its entry is marked `placeholder`, and holds the email from the league's own list.

- They are put in lineups and play like anybody. They can't set a lineup, sign, confirm or accept, so **a team needs a captain with an account**.
- **They are joined to their account by themselves.** Every page a signed-in player opens asks (`tdc_link_my_league_records`). It joins only a confirmed email that matches a placeholder, keeps the same player so their history comes along, and says "Your account has been linked to your existing league stats.", with a button to each league, until it is closed.
- The join is made on a page load, never by a trigger as the account is made: a join that is refused would break signing up.
- Signed up with another email: staff join the two at `/staff/link/`. Joining is refused when the two records are in the same season, have played each other or both hold an SA ID; the player sees why on every page until staff sort it out.

### The Rivonia 8MTL import

8-Ball Mainstream was brought in from CueScore and its paper sheets. Its files and how to run it again are in `private-data/rivonia-8mtl-2026-27/` and are never committed. It acts as the league's director, so its cards carry the director's signatures for both sides. In CueScore's table, row k of session s is home position ((k − 1 + s − 1) mod 5) + 1. Where its sheets had a player out of position, they show as a reserve.

### Summer Singles' 30 Nov fixtures by hand

One night entered for the league, with one set of fixtures, not a pattern to follow. `private.tdc_import_singles_night` stays in the database: it runs the page's own functions as the league's director, and skips fixtures already there.

## Not built

- A form for a season's own rules. Choosing the team that a new one continues. Changing the venue a league belongs to. A venue for one match of a night.
- Generating the rest of a season. A captain's invitation. League fees for a league that travels between venues.
- A page of results waiting for the LD, and of past resets. The LD's own score for a team night.
- Who breaks each frame set in advance, session by session.
