# Matches

Frames, the scorecard and its signing, two people at once, offline and live updates, the match settings, who may do what, the match page, starting a match, and My Matches.

## What's true now

- A match has two sides. Each is a player, a doubles pair or a team. It may belong to a tournament or a league, or to nobody: a social match is first class.
- **Frames are the only record.** The score, the winner and every statistic are counted from them, never stored; padel's sets too.
- The rules are copied onto the match when it is made and frozen there. Changing a league's rules never rescores a played match.
- Everything is written through `tdc_` functions. After a write the page reads the match again.
- Scoring: the players, the match's referee, the venue's staff, whoever runs its competition, its scorers, and whoever made a social match. A tournament may narrow that with Scores entered by.
- The rules and the time: the players in a social match, only whoever runs it in a tournament or league. The lag winner stays with whoever may score.
- A frame set by a referee or a director can only be changed by somebody of the same rank or higher.
- **The card:** one side submits, the other agrees or says what is wrong. Saying nothing until the time to dispute ends counts as agreeing. Any change to a frame retires a submission. A settled card is final for the players.
- How a card settles is the match's Approval: none needed, open to dispute, the coordinator approves, or both.
- In a tournament a submitted result is published and moves the draw, unless the coordinator has to approve it first.
- Two people scoring at once: the late tap is refused and the page shows the real score. Nothing is merged.
- With no connection, frames are kept on the phone and sent later. Corrections and settings wait.
- A second phone follows the match by itself, but is never redrawn under somebody's hands.
- The match page is `/match/?m=<id>`: the whole match on a pool table that fits the screen. A tap on a player's card gives them the frame. Who breaks, the break and the special wins show only when the rules record them.
- After a match settles the same page stays, without its controls.
- New Match is `/match/?new=1`. Nothing is stored until Start. Singles, Doubles or Scotch Doubles; type and players can change until the first frame. You need not play in a match you make: you are then its referee.
- A team match can be made outside a league: up to seven a side, everybody against everybody once.
- My Matches, `/matches/`, lists the latest 50 you played in or refereed, and says which wait on you.
- Anybody in a social match, or its maker, may delete it, settled or not; a social team match, only its maker. Never a sanctioned one. The others are told.


## The record

### Match scoring

| Table | Holds |
|---|---|
| `tbl_matches` | The two sides, the frozen `rules` (jsonb), the lifecycle, the referee, the time, `card_version` |
| `tbl_frames` | One row a frame: who broke, the break, the result, the winner, the times; a padel game's points, a snooker frame's two totals |
| `tbl_frame_participants` | One row a player a side, in singles too, so a person's numbers are one join away whatever the format, and can be counted out of a team league |
| `tbl_match_events` | The card's log, only ever added to. `created_at` is `clock_timestamp()`: `now()` is the transaction's start, so two events written together would tie |
| `tbl_frame_edit` | Every change to a frame: who, their rank, before and after |
| `tbl_match_result_override` | A score a director entered: its own visible record with a reason, never written onto the match (`tournaments.md`) |
| `tbl_deleted_matches` | Who was playing, who deleted it and one line of summary. Not a backup: the frames are gone |

On `tbl_matches`:

- A side is `home_side_kind` / `away_side_kind` (player or team), with `home_player_id` and `home_entity_id` (and away's). The entity (`tbl_entities`) is a player alone, a pair or a team; a pair's or team's seats are `tbl_members`. A doubles side is still kind `player`, with seat 1 in `home_player_id`, so whatever reads only that shows at least one name.
- A side that is a league or tournament team is also in `home_team_id` / `away_team_id`. A team cannot play itself.
- `sanctioned` is a column, never a rule, so a ruleset cannot promote a match to counting for ranking. It is set on the event (`foundations.md`, "The owner's events").
- `status` is play only: `scheduled`, `in_progress`, `complete`, `abandoned`. Whether the card is submitted or agreed comes from the events.
- `card_version` goes up with every change to the frames or the rules. It is how two submissions are known to mean the same card.

### Writing a frame

Writes go through functions because who breaks follows from the frames before, which a constraint on one row cannot see.

| Function | What it does |
|---|---|
| `tdc_record_frame(match, no, frame, card_version)` | Creates or replaces that frame, so a new frame and a fix are one call. A new frame takes the next number, one past the highest, and no other: one that would skip a number is refused as a moved card (`TDC01`). The frame is one JSON object; an unknown field is refused, not dropped. Leave out `break_side` and the rule decides it; send a different one and it is kept as set by hand (`break_side_manual`). Starts the match if it had not started |
| `tdc_remove_frame(match, no, card_version)` | Deletes it and closes the numbering up, since a gap breaks every "the frame before" rule |
| `tdc_rederive_break_sides(match)` | Works out every breaker again in order, passing over walkovers and those set by hand. Run after anything that moves the whole match: this is how changing who broke first carries through |
| `tdc_update_match_settings(match, rules, first_break_side)` | The rules and the lag winner together, as both move the whole match. Checks the ruleset whole, works the breaks out again, turns a special win the new rules make impossible into a win, and returns how many of each. Turning Break & finish off leaves those already recorded |
| `tdc_clear_match_lag(match)` | The lag back to nobody. `tdc_update_match_settings` cannot: given none, it keeps the one it has. Refused once the card is settled (agreed, approved or published) |
| `tdc_set_match_time`, `tdc_set_match_referee`, `tdc_set_match_sides`, `tdc_set_break_in_play`, `tdc_set_points_in_play`, `tdc_set_first_servers` | Each its own function because it is not a rule: it works nothing out again |

- Refused: a frame on an abandoned match, players other than the side's own (singles and doubles fix them for the match), and a finished frame with nobody on one side. A team match's frames come from the lineups, so none can be added.
- **Once the card is settled, only whoever runs the tournament or league may change a frame** (`private.tdc_frames_locked_guard`), and from the competition's page: on the match page frames open locked for everybody. The rest read "This result has been published. Only the people running the competition can change it now.", "Both captains have signed this card. Only the league director can change it now." or "This scorecard is settled and can no longer be changed."
- A walkover is the result `default`. It has a winner and no break.
- A break & finish or golden break must go to the side that broke, when the rules say so.
- In a team match the frame's players come from the lineup. A player enters only their own frames; a captain or the director any.
- If somebody who is not playing enters, changes or removes a frame, the players are told "Your scorecard was changed" ("X changed frame 3."): one unread notification a match, naming the latest frame. Not on a team match.
- Trap: `tdc_remove_frame` moves later frames down one at a time, lowest first. One statement for all breaks the rule of one number a frame.
- Trap: `private.tdc_frame_edit_log` passes over a frame deleted because its whole match is going. Logging it names a match already gone, and the delete fails.

**Who breaks** (`private.tdc_break_side_for_frame`). Alternate flips whoever really broke the frame before, so a correction carries through; odd and even is used only where that frame has no breaker. Winner Breaks and Loser Breaks go by the last frame's winner. Lag on each frame and Pre-determined give nobody: the rule has no answer. **The page's `breakSideAt` must match it**, or the page offers a break & finish the database refuses.

### matchWinner() and matchOver() are different questions

`matchWinner()` is who won. `matchOver()` is whether the match has ended, and every "it has ended" check uses it.

| Win condition | Ends when |
|---|---|
| Race to N | A side has N frames |
| Best of N | A side has more than half of N. Level at an even N (3 – 3 of 6) it goes on: play another, or submit |
| Fixed frames, N | N frames are played. It can be level: over, with no winner |
| Sets, best of N (padel's) | A side has more than half of N sets ("Sets", below) |
| Timed | With frames set, as a race to them (the Win condition card's table); with none, as free play |
| Free play | The players say so, by submitting the card |

### Sets

Padel can be won on sets (UV, 18 Dec): the best of 1, 3 or 5. A game is still a frame, the only record; a set is counted from the games in order, never stored.

- **A set** is won at Games a set (`set_games`, 6 to start, 4 for short sets) with two clear, or by the tie-break game at that number all (7–6). **The deciding set**, with the sets level, is a full set, or a super tie-break (`deciding_set`): one game, its points not held yet.
- **One count, in two places that agree:** `private.tdc_match_sets` in the database, `TDCMatchDef.setsOf` on the page. `private.tdc_counted_score` says which a match scores, frames or sets, and `private.tdc_match_score` reads it, so every reader counts sets for such a match: a fixture's outcome, standings, the feed, the profile, a director's walkover. Its frames stay games for the statistics. Test `203_padel_sets`.
- **On the match page** the two big buttons show the games of the set in play (a tap gives a game), the squares beside them the sets won; once it is over, the sets. In the history bar each set's games stand in a column after the game that ended it (`.mv-hb-col.is-set`); Details lists them.
- **On the Win condition card** the Sets row is padel's alone (`winConditionsOf`), and under it the Sets tree: Games a set over the deciding set (`TDCRuleTree.sets`).
- A game scored after the match is won starts another set: only the page stops it.

### Points and who serves

A padel game can be scored point by point (UV, 18 Dec); a game tapped on the big button is as good. The settings are in Match settings, never asked on the spot.

- **The points card**, under the serve card, a card a side showing its point (0, 15, 30, 40, AD; a tie-break's numbers). A tap is a point; the point that wins the game saves it as its frame, carrying its points in order (`tbl_frames.points`, `h` and `a`). The slide undoes the last point first.
- **At 40–40** (`deuce_rule`, padel's, on the Discipline card's Points tree, `TDCRuleTree.points`): Advantage to start, Golden point (the next point wins), or Star point (the third deuce's point wins). A tie-break game is to 7, the super tie-break to 10, both two clear.
- **The game in play** is kept on the match as the break in play is (`tdc_set_points_in_play`, `points_in_play`), so every phone shows it and a reload keeps it. A point does not move `card_version` and does not tell the competition page.
- **The serve card**: who serves and from which side, then Change ends after each odd game of a set and every six points of a tie-break, and the call at 40–40. The side serving first is the lag winner (`first_break_side`); in a pair, which player serves its first service game is a seat (`home_first_server`, `away_first_server`, `tdc_set_first_servers`). The sides take the games in turn across the sets, each pair's players its service games in turn; in a tie-break one point, then two each. Both are on Match settings, and the serve card opens them.
- **One count, in two places that agree:** `TDCMatchDef.padelGame` and `padelNow` on the page; `private.tdc_padel_game_kind` and `private.tdc_padel_game_won` in the database, which refuse a game's points that do not win it for its winner, and points in play that already do. A corrected result drops its game's points. Test `204_padel_points`; page check `match-points`.

### A snooker frame's points

Each player's points in a snooker frame, typed by hand (UV, 18 Dec: "a manual score input which will be total points in a frame"). Scoring pot by pot comes later, as a structure of its own, once a real player has been asked.

- **Held** on the frame, `home_points` and `away_points` (migration `20261218195807`): both or neither, 0 to 200. Never counted: the frame is still its winner, so a frame without them is as good. Two numbers, not padel's `points` (*Claude's*): those are points in order, and a total has none.
- **`tdc_record_frame` takes them**, snooker's alone (`TDCMatchDef.SPORTS.snooker.totals`), on a frame played to its end, the winner with more, since a snooker frame is never drawn. They go with every write of the frame, as its other fields do: a write without them leaves none. A frame given to the other player, or abandoned, drops them on the page. Test `210_snooker_frame_points`.
- **Typed on the frame's card** (`TDCFrameCard`, `pointsRow`): a number box under each player, Points between. Kept once both are in, or both emptied; one the rule refuses turns both boxes red and is said, nothing kept, so the other can be put right.
- **Shown** in the match page's history in the break's place, over the top row and under the bottom one (`.is-pts`), and on the tournament page's match card under each square (`competition.md`). The winner's green, the other's grey. Page checks `match-snooker-points`, `competition-snooker-points`.

**Said, not enforced on the page:** Draws allowed, If level, Referee required, When time runs out and the match clock (it reads TIME and play goes on). A walkover, Abandon frame and the lag winner go off once the match is over.

## Who may do what

One helper in `private` answers each. Extend it; do not repeat the rule.

| What | Who | Helper (and the page's question) |
|---|---|---|
| Score | Either side's players, every doubles seat, anybody with a frame in the match, the match's referee, the owner, admins and staff of its venue, anybody with a role on its competition, an active captain of either team, an entrant's named scorers, whoever made a social match, the site's owner | `tdc_can_edit_match` (`tdc_may_edit_match`) |
| Rules, time, referee | Tournament: whoever runs it. League: whoever runs the season. Social: whoever may score, but not somebody who is only its referee. Social team match: its maker or either captain | `tdc_can_change_match` (`tdc_may_change_match`) |
| Lag winner | Whoever may score, in a tournament and league too | as scoring |
| Who plays, and the type | As the rules, on a social match, before the first frame | `tdc_set_match_sides` |
| Submit | Whoever may score | `tdc_submit_card` |
| Answer | The other side's players only. Never the sender, their doubles partner, the referee or the maker. Where somebody who is not playing sent it, either side's players | `tdc_answer_card` |
| Withdraw | Whoever sent it, while nobody has answered, if they are playing or made the match. Not a referee, staff or a director, never a published result, never a sanctioned match | `tdc_reopen_card` |
| Delete | Social: anybody in it, or its maker. Social team match: its maker alone. Tournament and league: whoever runs it. The site's owner: any. Never a sanctioned match | `tdc_can_delete_match` (`tdc_may_delete_match`) |

- The referee, scorers and officials score; they do not change the rules. Otherwise a player could open an approved tournament match, turn approval off, and the result would quietly stop being published.
- `tdc_update_match_settings` checks the rules only when they differ from the stored ones, so the lag winner travels through it with the rules unchanged.
- Rules, time and referee are refused to everybody, directors included, once the card is settled (`private.tdc_card_is_locked`: agreed, approved or published): "This result is settled. It has to be sent back before the match can be changed." Social: "This scorecard is settled and final."

**In a tournament, two more things are asked before anybody scores.** Neither applies in a league or a social match.

| Scores entered by (`score_entry_mode`) | Who scores | Told to the rest |
|---|---|---|
| Tournament Director only (`td_only`) | The director | "Only the tournament director enters scores in this tournament." |
| Referee and above | and referees, the match's own included | "Only a referee or the tournament director…" |
| Scorer and above | and scorers | "Only a scorer, a referee or the tournament director…" |
| Players may enter their own (default) | and players | |

- The tournament must be running: players score while it is in progress, a director also before it starts, nobody once it is finished or cancelled. "Scores open once the tournament is running." / "This tournament is finished, so its scores are locked."
- `tdc_score_entry_note` gives the page that sentence. A stranger to the match is told nothing.

**Ranks** (`private.tdc_score_rank`, `private.tdc_frame_rank_guard`).

| Who | Rank |
|---|---|
| The site's owner, and whoever runs the tournament or league (its venue's owner, admins and staff too) | 100 |
| The match's referee | 50, or their competition role if higher |
| A tournament's other officials | Their role's rank. A league's: 0 |
| Players | 0 |

A frame last set by a higher rank cannot be changed by a lower one: "Frame 1 was last set by the referee. Ask them to change it." It holds in tournaments and in any match with a referee. Taking the referee off a social match gives the players those frames back.

### A match's own referee

- `tbl_matches.referee_player_id`: one person for this one match, social or not. A competition's officials are separate (`tbl_competition_roles`, for a whole event).
- Anybody with an account, a player in the match included. Never a walk-in: with no login they could never score.
- They score at rank 50 and may submit, but not withdraw. Only the players answer. Under Tournament Director only they may not score, as a tournament's referee may not.
- A player who referees their own match is still a player, in what they may do and in the list.
- A referee added by choice is not notified. Put into a side by Who plays, they stop being its referee.
- Naming a referee on a match you made but do not play in takes your place as referee, not your rights as its maker.
- `tbl_frames.referee_player_id` is something else, and nothing writes it.

### Deleting a match

- The one place frames are destroyed, and the one way a settled social result disappears. Intended.
- The page shows Delete match only on a social match (`offerDelete`), not to a side with a card to answer until it has answered, and asks twice (a team match once): "Every frame goes with it, for both players. This cannot be undone."
- A director keeps the right in the database because clearing a result, editing the draw and deleting a tournament call `tdc_delete_match`.
- Sanctioned: "This match is sanctioned, so it cannot be deleted."
- `tbl_deleted_matches` keeps the names and a line ("Alice & Bob 2 – Carol & Dan 1, 3 frames"), because a deleted match has nothing left to address a message to.

## Starting a match

New Match is the match page before it starts: `/match/?new=1` (`TDCNewMatch`, `scripts/match-new.js`; `/matches/new/` forwards there). Nothing is in the database until Start. Leaving everything as it is gives the simple card: 8-Ball, race to 5, breaks recorded.

1. **Two sides**, you in home's first seat. A tap opens a side's card: its players in seat order (dragged, or moved by the handle's arrow keys), a cross to take one out, a search while a seat is free. The card goes when the side is full.
2. **Four tiles:** Win condition, Discipline, Type, Officials (the referee, and Scores and approval). They open the competition's own cards (`TDCRuleCards`).
3. **When.** Blank is playing now. A day needs a time: "Choose the time too."
4. **Start**, on the yellow pill. The message above it says what is missing ("Add who you are playing", "Add 2 more players") or "Ready when you are · Nothing is kept until you press Start."

- The search (`players.md`, "One search on the whole site") covers every venue and finds accounts only: "Nobody by that name. They need an account to be played against here."
- A walk-in or guest needs the venue's owner, admin or staff, because nobody without a login can dispute a result: "Only club staff can start a match with a walk-in or guest." The database checks it, but New Match and the home page send no venue and find accounts only, so today no page starts one.
- For the same reason a match made there has no venue, and no venue's staff can score it.
- "Every seat needs a player." "A player can only take one seat in a match."
- `tdc_start_match(home, away, type, rules, first break, venue, home name, away name)` makes it, with no lag winner: the stage asks on the first frame. (`tdc_create_match` and `tdc_create_team_match` are older and still there.)
- The time and the referee are second calls. If one is refused the match exists without it, and the match page says in red what was not kept (`sessionStorage` `tdc.match.notKept`).
- Then the other players are told, and the match opens.

### The types of match, and not playing in it

| Type | Sides | `play` | `side_size` | `scotch` |
|---|---|---|---|---|
| Singles | 1 v 1 | `singles` | 1 | off |
| Doubles | 2 v 2 | `together` | 2 | off |
| Scotch Doubles | 2 v 2 | `together` | 2 | on |

- The type and who plays can change until the first frame (Type on the Match settings card opens Who plays). After it: "A frame has been scored, so who plays can no longer be changed. Undo it first." A team match stays a team match and a 1 : 1 match is never one.
- Never in a tournament or league: the draw or the lineup says who plays.
- Somebody newly put in is told. Going back to Singles keeps the first of each side.
- **You need not play in a match you make.** Take yourself out: "You are not playing, so you will referee this match." You may score it, change its rules and time, delete it and withdraw its card (`private.tdc_made_match`). You do not answer the card. A maker who takes themselves out later becomes its referee where it has none.

### From the home page, and a demo

- **New 1 : 1 Match** and **New Team Match** on the home page (`parts/new-event.js`, `TDCNewEvent`) are quicker: the default rules, the type, a grey outline of the scorecard it will make (`TDCFields.matchDrawing`), the two sides, Create.
- **Demo** there offers Blank, Player Management, Running the Event and Completed Event, and makes a real match in that browser alone, signed in or not (`tdc_demo_make`; `foundations.md`, "Demo mode"). Signed out, the pop-up opens with Demo on; Create with it off asks for the sign-in. The match page has no demo code of its own; it only runs the guide (`TDCGuide.demo`).

### Doubles

- The pairs are fixed once a frame is in. Every frame is credited to everybody on the side. Breaks record the side, not the person.
- Any seat may score, from the first frame. Any player on the other side answers, and the first answer settles it. A partner cannot: "Your side submitted this scorecard. The other side answers it."
- Listed on a profile ("with Bob vs Carol & Dan") but never counted in singles numbers, head to head or points. Pairs' own numbers are not built.
- A side reads "Alice & Bob" (`private.tdc_doubles_side_name`) and is drawn as overlapping pictures.
- `private.tdc_match_side_players` gives a side's players in seat order, and `private.tdc_side_of_player` which side somebody is on.
- The merge moves seats to the kept record, and refuses two records that are in the same match.

### A team match made for itself

Two teams in no league or tournament, everybody on one against everybody on the other, once. It is on the team scorecard (`leagues.md`), not the stage.

- **Making it:** a name a team (Home and Away where none is typed; at least two letters), up to seven players a side (one side may wait empty), everybody with an account, at least one player besides you.
- The first player of each team is its captain.
- **The frames** appear once each team has a player and one of them has two: "To start scoring, each team needs a player and one of them two or more." As many places a side as the bigger team has; an empty place is an open frame, and submitting makes it a walkover to the other team after saying how many. Who plays can change until a frame is played.
- **The rules are set for it:** fixed frames, size × size, no approval, the cyclic order. Only the discipline and Breaks, on its card, are chosen.
- Its maker and either captain change it and submit it; its maker alone deletes it; a player enters their own frames.
- **One signature settles it**, for both teams.
- More: Discipline, Who plays, When, Delete match (`parts/team-match.js`, `TDCTeamMatch`).
- In the database the teams are unsaved `tbl_entities`, held in both the entity and the team columns, so every function that names a team finds them. Two triggers (`tbl_matches_team_exists`, `tbl_teams_in_a_match`) do the job of the foreign key this rules out. `private.tdc_runs_team_match` is who runs a team card anywhere; `private.tdc_seat_team_match` makes the frames; `private.tdc_social_team_rules` forces the rules whatever is sent; `tdc_match_teams` names the teams.

### When a match is played

- `tdc_set_match_time` sets `scheduled_at`, up to two years either way (a mistyped year is caught, a season's fixtures are not). It can be cleared: no particular time. Refused once the card is settled. The refusal names who may: a league's or tournament's own people; for a social match, its referee or a non-captain player of a social team match reads its own words (its maker and the captains, or "ask whoever made it, or one of its players").
- In a tournament or league only whoever runs it may: on a league match the lineup deadline is counted back from the time.
- It is a separate function from the rules, so moving a match by an hour does not work the whole match out again.
- The card takes a day and a time in the viewer's own clock and sends an instant.

## Match settings

### Match settings definitions

`TDCMatchDef` (`scripts/match-settings.js`) is the one place a setting is defined: label, choices, limits, default. New Match, the Match settings card and the tournament and league pages all read it, so adding a setting is one edit.

| Setting | Key | Choices or limits | Default |
|---|---|---|---|
| Discipline | `discipline` | The sport's own (`TDCMatchDef.SPORTS`): cue sports' are 8-Ball, 9-Ball, 10-Ball, Blackball | 8-Ball |
| Win condition | `win_condition_type` | Race to, Best of, Fixed frames, Timed, Free play; Sets, padel's alone (the best of 1, 3 or 5) | Race to |
| Games a set | `set_games` | 1 to 9, padel's alone; read on sets | 6 |
| Deciding set | `deciding_set` | Full set, Super tie-break; padel's alone, read on sets | Full set |
| At 40–40 | `deuce_rule` | Advantage, Golden point, Star point; padel's alone | Advantage |
| Target frames | `win_condition_target` | 1 to 50; hidden for Free play. The card goes down to 0: no target, so nothing ends by itself | 5 |
| Record who breaks | `track_breaks` | on or off | on |
| Lag winner | `first_break_side` | home, away, nobody | nobody |
| Breaks | `break_determination` | Alternate, Winner Breaks, Loser Breaks, Pre-determined (`by_schedule`), Lag on each frame | Alternate |
| Break & finish | `break_finish_enabled` | on or off | on |
| Golden break | `golden_break_enabled` | on or off; needs Break & finish | off |
| Reverse break & finish | `reverse_break_finish_enabled` | on or off | off |
| Break & finish needs the breaker | `break_finish_requires_breaker` | on or off: disciplines disagree | on |
| Draws allowed | `draws_allowed` | on or off; must be off in a knockout | off |
| If level | `tiebreak_method` | Sudden-death frame, Decider (lag for break), Coordinator decides | Sudden-death frame |
| Match clock (minutes) | `max_match_minutes` | 0 to 600; 0 is none. The card gives one only to a Timed match, from 45, and takes it away with Timed | 0 |
| When time runs out | `on_time_expiry` | Stop play at once, Finish the current frame | Finish the frame |
| Shot clock | `shot_clock_enabled` | on or off | off |
| Seconds per shot | `shot_clock_seconds` | 10 to 120 | 45 |
| First shot | `shot_clock_first_shot_seconds` | 10 to 180 | 60 |
| Extensions per player | `extensions_per_player` | 0 to 10, each frame | 0 |
| Extension length | `extension_seconds` | 5 to 120 | 45 |
| Referee required | `referee_required` | on or off | off |
| Scores entered by | `score_entry_mode` | the four above; tournaments only | Players |
| Approval | `approval_mode` | the four under "Finishing a scorecard" | Open to dispute, then locked |
| Dispute window (hours) | `dispute_window_hours` | 0 to 336; asked for where there is one; 0 is no deadline | 48 |
| Lineup cutoff (hours) | `lineup_cutoff_hours` | 0 to 336; leagues | 0 |
| Frames in strict order | `strict_frame_order` | on or off; leagues | off |
| Team size | `team_size` | 1 to 10 in a league season's rules (1 is a singles league). A version 4 match holds none: its own is its columns (below) | none |
| Who meets whom | `rotation` | the order of a team night's frames; none is the cyclic order | none |

- **Every new scorecard records who breaks and counts break & finishes** (UV, 15 Dec), because pool players expect to see them on a scorecard: matches, team matches, tournaments and leagues. What was made before keeps its own rules. Somebody who wants only the score can still just tap it, or turn Record who breaks off: then there is no lag, no break and no special win. A setting that adds something to the card is gated with `when:`, so the settings and the card stay in step. New recording features take the same `track_…` shape.
- "Record who breaks" and "count break & finishes" are separate settings because they are separate questions.
- Turning Record who breaks off mid-match hides the breaks already recorded. The database keeps them: they return if it is turned on again, and still count on the star.
- `LEAGUE_GROUPS` ("Team play") is not in `GROUPS` on purpose: pages loop `GROUPS`, so a match or tournament page never shows a league-only setting. `lineup_cutoff_hours` is the exception, marked `league: true`, and `layout()` drops it unless told `{ league: true }`.
- A new league starts from `LEAGUE_DEFAULT_RULES`: 25 fixed frames, five a side, draws allowed, breaks recorded and pre-determined, the coordinator approves, which a league does not use ("Signing"; `leagues.md`).
- **Each sport is defined once**, in `TDCMatchDef.SPORTS`: cue sports, snooker, padel and soccer (eSports: EA Sports FC, eFootball). Each has its disciplines, its word for a frame (`unit`: frame, game, goal; `unitOf`), the rules it starts from (`rulesFor(sport)`) and any format of its own (padel's Americano). `DISCIPLINE` is every sport's together. A sport's name and drawing are `TDCSportIcons`'.
- **Break and finish, golden break and reverse break and finish are pool's** (`isPool`): hidden elsewhere, and the database refuses them on in another sport.
- **The word for a frame** is the sport's on the Win condition card's label so far; the scorecard and the rest still say frames.
- `TDCMatchDef.playerPicker()` is the referee's box. It is not a `data-setting` input, so the page hears a pick through `onPick` and decides whether to save.
- Load `match-settings.js` before `match.js` and `match-new.js`.

### The ruleset is versioned

- `private.tdc_check_match_rules` refuses a ruleset with a missing key, an unknown key or a value not allowed. Keep `DEFAULT_RULES` in step with it.
- **Never change an old version's list of keys. Add a version.** The page sends a match's stored ruleset straight back whole when one setting changes, so a new required key would break every match already made.

| Version | Where | Keys |
|---|---|---|
| 3 | Every match made before 17 Dec | The table above but Lag winner, and `version`. The choice words and the league's keys are checked; the older numbers' and switches' types are not |
| 4 | Competitions, and every match made since | Adds `sport`, drops `team_size` (a column, `side_size`). Every type and range is checked; a target from 0 to 100 |

- Versions 1 and 2 are refused; no match is on either.
- `keepRules` leaves a rule out when the match's ruleset has no such key and the value is the default.
- **Every match is written as version 4** (migration `20261217090000`). A competition's match takes its competition's rules, which are version 4. A match made from a page is sent version 4 (`DEFAULT_RULES`, `rulesFor`); a version 3 ruleset with no sport, from a page older than the site, is turned into version 4 cue sports by the creator (`private.tdc_rules_v4`). Settings saved on a match keep its sport; a version 3 match is stored as version 4 when its settings are next saved.
- **The guard checks and never converts** (`private.tdc_match_rules_guard`, a trigger when a match's rules are written): version 4, the sport unchanged, the check, and a rotation table as long as the match's team size.
- **A match's team size is its columns** (`private.tdc_match_team_size`): its side size on a team night played frame by frame, 1 in a singles league, 0 otherwise. On the page `rotationFrames(rules, n)` is given it (`league-card.js`, from `side_size`).
- **Comparing a match's rules with its competition's** (`private.tdc_rules_changed`) ignores the version and team size. A season's rules for a match (`tdc_rules_for_league_season`) are its version 4 rules with the team size added; a fixture's (`tdc_rules_for_league_fixture`) drop it again.
- **Snooker, padel and soccer take cue sports' keys**, each with its own disciplines and break and finish off. **Padel adds `set_games` and `deciding_set`** (migration `20261218080220`) **and `deuce_rule`** (`20261218083812`), on every padel ruleset; those kept before were given 6, a full set and advantage. A sport's own keys are listed once, `TDCMatchDef.SPORTS[sport].own`.
- Read `private.tdc_lineup_cutoff_hours` and `private.tdc_strict_frame_order`, never `rules->>`: they answer for a ruleset without the key.

## The match page

`/match/?m=<id>` (`?id=` opens the same one). `src/match/`, `scripts/match.js`, `stylesheets/match.css`.

- **It needs a sign-in.** Signed out: "Please sign in", and the match opens afterwards. A missing, malformed or unknown id says so. Nothing is ever drawn in place of a match that could not be read.
- Team against team goes to the team scorecard on the same address (`TDCTeamCard`, `leagues.md`). A team against a player is refused with the reason.
- **The database decides who may score; the page only asks.** If the question fails the page is read-only: a watcher who cannot score is a small annoyance, a scorer whose every frame is refused is a ruined night.
- `WRITE_ACTS` lists every act that changes the card; `mbtn()` and `onClick` read it, so a new button is covered. `CARD_ACTS` are not in it on purpose: a player answers a card they may not change.
- **Only three places change the frames:** `pushFrame`, `setCell`, `undo`. A fourth that skips `persistFrame()` would save nothing and look as if it worked.
- After every write, and after one that failed, the match is read back: the server owns who breaks, and correcting frame 2 can move everything after it.

### The new stage

The whole match on a pool table that fits under the bar. What is on the table scrolls inside its cushions; the page itself never scrolls. Built by `renderNewStage`. Top to bottom:

| Part | What it does |
|---|---|
| **The players** | Each one's star with their rating in it (signed in, one player a side), picture, display name, full name. A tap opens their card: rating, star, what they play most, teams, whether their ID is verified, member since, Full profile. Signed out it has the names and Full profile |
| **Lag** (Break, once known) | Only where breaks are recorded. A switch to the player who won it. Tapped again, a card changes it, back to None too. Under Lag on each frame and Pre-determined it asks who breaks this frame |
| **The break** | Dry, In, Scratch, Foul. A tap on the chosen one clears it |
| **Special wins** | B&F and GB for the breaker (for either side where the rules do not ask for the breaker), rB&F for the other. Only those the rules allow are there |
| **The scores** | A tap anywhere on a side's card gives them the frame. Its squares are their frames |
| **The frames** | One column a frame: its number, the break word on the breaker's side, a square in the winner's row, the time, each side's total at the end. They scroll sideways, kept at the latest. A tap opens that frame |
| **Slide to undo** | "Slide to undo frame 5." Takes off the last frame. Hidden with no frames, for a watcher, and once settled |
| **Match settings** (Details once settled, plain) | Filled yellow, over Timing. Below |
| **Timing**, **Stats** | Folded. Below |
| **Scorecard** | Submit and the answers. Delete match on a social match |

- **What cannot act is greyed, not hidden.** What the rules rule out is not there (`shownByRules`).
- A greyed button does nothing and says nothing when tapped: UV wants no messages for a failed press here.
- A plain win needs neither the lag nor the break. Such a frame is kept with the breaker not known, or the break "not recorded", and has no rack time.
- Until the breaker is known only the lag and the scores work. The lines between the cards light the path that is open (yellow the break, green a win).
- B&F needs In. A golden break does not, and records the break as In; it goes off once the break is anything else. rB&F needs Dry, Scratch or Foul. A frame's card asks the same.
- The lines are measured from the cards (`drawNewWires`) and drawn again when any block changes size (`watchNewWires`): a picture arriving late moves the cards under them.

**The old stage is hidden, not removed** (`#mv-stage[hidden]`, and the old finished view, `#result-view[hidden]`). Their functions still run and the new stage writes through them, so do not delete them as dead. What they draw is seen by nobody.

### The message pill

`#mv-msg` at the foot of the screen says everything the page has to say, one thing at a time (`paintStageNote`, `TDCParts.message`). The first of these that applies:

1. "Someone else has scored", with Refresh or OK.
2. An error, with OK.
3. "Who won the lag?", or "Who breaks this frame?".
4. Whatever was just said, for five seconds.
5. "Offline · 2 waiting", or "2 changes still to send".
6. "Watching this match", once, for six seconds: "Only the players and venue staff can score it.", or why the tournament keeps scoring to its officials.

- A frame that saved says nothing: the score and the dots show it.
- Functions still write to the status line (`#stage-status`), kept out of sight and read from there (`readStatusLine`). `#match-notice` is only for a match that cannot be opened.

### A frame's card

A tap on a frame in the history opens it (`TDCFrameCard`, `scripts/parts/frame-card.js`, shared with the tournament page; `competition.md`).

- Who won is changed by a tap on the other player, or Abandoned if nobody did.
- Who broke (a switch to the other player; it cannot be cleared: "Slide the switch to the other player to change who broke."), Dry, In, Scratch, Foul or None, the special wins, and Back to the rule, which undoes a breaker set by hand.
- **Every tap is kept at once. There is no Save.** The card stays up and is drawn again.
- A correction the result cannot survive asks first: "Frame 3 can no longer be a break & finish", with the rule in the way, and Record it as a win or Leave it as it is.
- Once settled the card opens locked: "This result is settled, so its frames are shown, not changed."

### Timing and the clocks

Timing has the score over time, the state, the table, the rack, frame and match times, pause for the frame and the match, and the shot clock and match clock where the rules have them.

- **The clocks are counted from the frames** (`syncClocks`), so a reload or a second phone shows the same: the match from the first rack, a rack from the last frame's end. Before the first frame ends they run from the page opening.
- A frame starts at its break. With breaks not recorded it runs from the last frame's end. Pauses are kept apart from the time.
- Whether a clock is paused, and the frame under way, are this phone's alone.
- The shot clock has turns, pause and reset. "An extension can only be given to the side currently on the clock." Run out, it says "Time foul — X."
- The breaker racks their own frame, so a rack's time is the breaker's.
- **Score over time** (`drawScoreGraph`): frames won up, time since the first rack across (one step a frame where there are no times), a dashed line at a race's target. Home is green and solid, away cream and dashed, so it does not lean on colour alone. Golden breaks are ringed yellow, break & finishes green.

### Stats

Counted from the frames each time it is drawn (`renderStats`).

- **Each player:** frames won, each special win the rules allow, won by default, won on their own break and on the other's, average frame won. Where breaks are recorded: breaks taken, how each went, how many not recorded, racks, rack time, average rack.
- **The match:** score, format, frames played; match time, playing time, racking time, average frame and rack, longest and shortest frame; how often the breaker won, how often a ball went in off the break.

### Match settings

For everybody, but each sees only what they may press (`showMore`).

- Four tiles: Win condition (with Draws and Timing), Discipline (with Breaks), Type, Officials (with Scores and approval). Save keeps them whole and says what moved: "Saved: 2 breaks re-worked, 1 frame no longer a break & finish."
- When, Details (every rule and fact of the match, its venues all named), Lag winner.
- **A walkover** to either side, **Abandon frame** (kept, won by nobody), Pause match, Share. Change table is always greyed: there is no list of tables yet.
- Somebody who may score but not change the rules reads "The rules and the time are set by whoever runs this tournament." (or league).

### The tournament banner

A match in a tournament or a singles league says so in a strip under the bar (`#mv-banner`): the event, then the round and where it is played ("3 venues" where there are several). A tap opens the competition page.

- The round is named as the draw names it: "Quarter-finals · Match 1".
- If it cannot be read the page says so and the match opens as a social one, tried again at the next read.
- The venues come from `tdc_match_venue_list`, never `tbl_matches.venue_id`, which only says whose staff may score.

### The bar out of the way

The site's bar slides away once a match is drawn (`<body data-nav-auto>`, `nav.js`), so the table has its room. It comes back for the small tab at the top, the mouse at the top edge or a short pull down, and goes again by itself, never while a menu is open. Pulling further still reloads. The bar's reload button shows only in the installed app: a browser has its own.

### How to score

The first time a player who can score opens a live match on a device, the page walks them through it: the screen dims round one thing at a time. Where the lag card is there: "Select the lag winner" (or who breaks first); "Tap a score to update it"; "Slide to undo"; "Submit at the end". A tap anywhere is the next, Escape closes it, nothing under it can be pressed.

- Kept as `tdc.match.tour`. It waits if something else is being asked.
- **How to score** in the menu starts it again. It shows only where the walk-through could.
- Not for a watcher, a finished match or the team scorecard. The steps are `tourSteps` in `match.js`; the part is `parts/guide.js`.

### The match page and the finished match, 28 Nov

Once the card is submitted or settled the same stage stays, without its controls (`.is-final`).

- Over the players: Final (and sanctioned), "Ada beat Ben" or that they drew, "score entered by the director" where so, the day, the venue.
- Under each star, how this match moved the rating, counted from all their frames with and without this match. Never stored.
- Timing and Stats are open. Frames open locked. Match settings has become Details.
- The Scorecard card holds the answers, Withdraw, Delete (social) and Share. Saying something is wrong brings the controls back.
- The score shown is the director's where there is one (`tdc_match_score`). The frames, Stats and Timing stay the frames'.

### The old stage's drawing

Seen by nobody since the new stage, still in `match.js`. Three parts other pages point to:

- **The pills, the yellow toggle and the idle dots:** the green pill round the scores, the break ring sliding to the breaker, and the dots that played while the page was idle. The idle round stops after two minutes untouched, to save battery (`IDLE_SLEEP`).
- **The info rings and the quarter circles:** the frame and the win condition in a ring at the empty end; the break as four quarter circles. The dots of a call are on whatever was tapped (`dots.md`).
- **The lag on the yellow pill:** the lag asked on the stage itself rather than over it, because a pop-up hid the thing it was explaining. The message pill still asks it; the lag card answers it.

### The new match page

`/match-v2/` was a rebuild of this page beside it. It kept drifting from the original's behaviour, so its look was put onto `/match/` and its files are gone. Redesign a working page on that page.

## Finishing a scorecard

### Finishing a match

- The frame that ends the match asks nothing (UV, 1 Jan 2027): Submit on the Scorecard card is the way.
- **A tournament match set to Open to dispute submits itself** on the deciding frame (`lockedOnFinish`): "Match over. The result is in." A wrong one is corrected by the director, from the draw.
- A deciding frame scored offline neither asks nor submits itself, in a tournament either: press Submit once back online.
- If the draw could not move (`draw_error`), the page shows it as an error. The result stands.

### Signing

States are worked out from the events by `tdc_card_state`: `in_progress`, `awaiting`, `agreed`, `disputed`, `approved`.

- A card needs at least one frame. Submitting signs that `card_version`; any change to a frame makes it a different card, so the submission falls away by itself.
- The other side gets **Looks right** and **Something is wrong**, which needs a reason of three letters or more and opens the card again.
- Silence past the deadline counts as agreeing, or cards would sit unfinished for ever. No job does it: the state is worked out when read, and the lock asks it at every write. Nobody is reminded before the deadline (not built).
- The time to dispute is how long there is to answer, not a time in which an agreement can be taken back. Agreeing early locks it. Set to 0 hours, a social card waits for its answer for ever, and a competition result cannot be objected to.
- **A settled card is final for the players.** Taken back, it says: a team night's "Both captains have signed this card. Only the league director can change it now.", a singles league's "Both players have agreed this card. Only the league director can change it now.", a tournament's "This result is settled. Ask whoever is running the competition to send it back.", a social match's "This scorecard is settled and can no longer be changed." Their only ways back are Withdraw before an answer, and the objection below.
- If the page does not know who is looking, the answer buttons are hidden, not guessed. The answer buttons show only to somebody playing in the match, and Withdraw only to a sender who plays in it or made it, as the database allows. A card sent by somebody not playing reads "Waiting for the players". Where a co-ordinator must approve, the card says "It is published once whoever runs the tournament approves it." in place of "This result is final."

| Approval | Settles |
|---|---|
| No approval needed (`none`) | On submission. The agreement is written as an event then, so turning approval on later does not unsettle it |
| Open to dispute, then locked (`dispute_window`) | When the other side agrees or the time runs out. The default, because a card nobody has to answer is a card nobody checks |
| Coordinator must approve (`coordinator_approval`) | When whoever runs the tournament approves it |
| Dispute window, then coordinator approval (`both`) | The same. The players are asked first, but the director need not wait for them |

- Under the last two the other side may still answer, and silence still closes the card to the players. The result counts only once approved.
- **Only a tournament has somebody to approve.** In a social match every choice but No approval works as Open to dispute. A league's singles match settles as a social one does; a league's team card by both captains signing, whatever is chosen.

**In a tournament** (`private.tdc_published_at`; a league match is never published):

- The first two publish the result, and move the draw, on submission. The other two publish on approval. A director's entered score has its own time of publishing.
- Once published the card is locked, but a player may object within the time to dispute, counted from publishing. The page stops offering it after the first objection, whoever made it. The objection goes to whoever runs the event and does not open the card. Later: "The time to dispute this result has passed. Speak to whoever is running it."
- Whoever runs it can publish at any time once there is a frame or a typed score (`tdc_approve_card`), and can send a result back with a note (`tdc_reject_card`): the players read "Sent back by whoever is running this competition." with the note, and can correct it.

**In a league** there is no objection and no sending back, though a settled card says to ask for it: the director changes the frame, or resets the match (`leagues.md`). A team card is signed by each captain for their own team.

- A sanctioned match is never reopened by its players, even before an answer.

### Telling the other player

The edge function `notify-card`, called by the page after the write has succeeded. If it fails it is logged and the write stands.

**The page sends only the match and the kind, never the words or who to tell.** Otherwise anybody signed in could push any text to anybody. The function asks the database whether the caller did it and may tell (`tdc_card_notice_check`): a player, its maker, its referee, a director or staff; the notices are rows under the bell (`notifications.md`, "Scorecard notices").

| Kind | Who hears | Says |
|---|---|---|
| `opponent_added` | Everybody else in it, a partner too | "You are in a match": who started it, the format, the time if set |
| `time_set` | Everybody, the setter too: staff may have set it | "Match time set" or cleared |
| `submitted` | The other side | "Scorecard to check: X submitted 5 – 3. Tap to agree or say what is wrong."; with no approval, "Match finished" |
| `agreed`, `disputed`, `reopened` | The other side | Agreed; "X says: …" with the start of the reason; reopened |
| `deleted` | Everybody else | What was deleted. The page waits for this one before leaving |

- When somebody not playing (the referee, the maker, a director or staff) sends one, everybody playing is told.
- The score reads from the recipient's side. Times are South African time: it is a local arrangement.
- Somebody put into a match later is told by the database (`match_added`).
- No account, or no notifications turned on, is not an error (`sent: 0`). A league's or a tournament's team match: the other team's captains hear of a signature or a dispute (`leagues.md`).
- A refused login says whether no token was sent or the token was refused and why: the fixes are different.
- `notify-push` sends them and deletes dead subscriptions as they are met. Deploy with `npx supabase functions deploy notify-card --use-api`, after its migration.

## Two people scoring at once

**Refuse and read again.** Every frame write carries the `card_version` the page last read. If the card has moved on it is refused (`private.tdc_check_card_version`, SQLSTATE `TDC01`), and the page says "Someone else has scored": "Your last change was not saved: it was aimed at the card as it was before theirs. The score is up to date. Check it, then carry on."

- Undo needs it most: it takes off the last frame, which could be one the other person had just added.
- The check is in the database because the browser is the thing that is out of date.
- `p_card_version` null means do not check. Only the offline queue uses it, after checking once.
- **Quick taps on one phone are never refused.** Saves go one after another (`TDC.queued`, `inTurn`). After every save the page reads the new version straight back (`readVersion`), so the next tap expects the version its own save left, even one made before the card has been read back. If somebody else scored, the rest of the burst is not sent and the notice says how many.
- **A read-back never wipes a tap still being saved.** If a tap came in while the card was being read, what was read is dropped; that tap's own save reads the card back when it is done.
- **A new frame is numbered one past the highest** (`nextFrameNo`), never by the count, so an old card with a number missing carries on. `tools/page-check/pages/match-quick-taps.mjs` taps twelve scores on a slow line and checks every one is on the card in order.
- Rules and settings are last write wins: rarer, and they work the whole match out again anyway.

## Offline

A club with bad wifi is the normal case.

- Frames are kept on the phone (`localStorage`, `tdc.match.<id>.queue`) and sent when the connection returns. The pill says "Offline · 2 waiting": "Keep scoring: frames are kept on this phone and sent when you are back online. Settings and corrections wait until then."
- Undo works on a frame not yet sent. Undoing a sent one, corrections, settings, the time, the referee, the card and deleting need a connection, because they renumber or rework the whole match.
- Before sending, the card's version is checked. If somebody else scored meanwhile nothing is sent: it would renumber their frames. The page says to check the card against what you wrote down. It also stops at the first frame refused. Frames held back stay on the phone and are said again at each visit, with **Clear them**, asked first ("Clear the 2 frames kept on this phone? The card keeps what is on it now."), which drops them and reads the card again (Keep them dismisses).
- Trap: browsers raise `online` more than once; `flushQueue` guards against sending twice.
- The bar's offline mark is on every page and fires `tdc:offline` and `tdc:online`. Not built: other pages locking what they cannot do offline.

## Live updates

- The page listens to `tbl_matches` updates (every frame change moves `card_version`, so one row covers them all) and to new `tbl_match_events` (agreeing touches nothing else). Not to `tbl_frames`.
- No deletes on purpose: Postgres sends only a deleted row's key, so it could not be filtered by match, and the setting that would allow it puts a deleted frame's contents on the channel.
- **Nothing is taken from the message.** It means something changed, and the page reads again. It also reads again when shown and when the connection returns, so a missed message is harmless.
- **Never under somebody's hands** (`busyScoring`): a break tapped, a running frame, a question, a frame's card or Match settings open. Then: "Someone else has scored", "Finish what you are doing, then refresh to see it.", and Refresh.
- Trap: the lag or who-breaks question counts as busy on a phone that may answer it, so until it is answered that phone is offered Refresh. A watcher's phone follows.
- Another phone's change fades out and in (`TDC.liveFade`). The fade starts in the same task as the redraw, or the new score flashes first.
- The match page keeps its connection while hidden, unlike the others, because it passes over its own re-read in the middle of a frame.
- **The break in play is shown on every phone as it is tapped.** `tdc_set_break_in_play` keeps it on the match with its frame number and the card's version, so it goes stale by itself when a frame is saved. It is never counted and does not move `card_version`. Seen on another phone, it does not make that phone busy. Not sent offline; the frame carries it. A break tap shows no dots: they read as a glitch.

## My Matches

`/matches/` (`scripts/matches.js`): the latest 50 you are in, at any seat, in any frame or as the referee. Needs a sign-in.

- A row: the opponent's picture, what it belongs to, the discipline and format, when, and the score, **yours always first**. A doubles side reads "Carol & Dan"; a match you only referee reads "Alice : Bob", home first, tagged Referee, and never waits on you.
- The colour is the state: grey not started, yellow being played, green finished, red abandoned or disputed. One waiting on you is yellow and says so; one waiting on the other side says "Waiting on them". A match still to come says Upcoming and its day.
- The switch: All, Leagues, Tournaments, Singles (in no league or tournament; a social team match too, doubles only under All). Remembered on the device (`tdc.matches.show`).
- `tdc_my_match_list` over `tdc_my_matches`, one call: counting in the browser would be one a match.
- Not live: it is as it was when opened. Neither is the bar.
- New Match opens `/match/?new=1`.
