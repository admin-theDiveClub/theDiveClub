# Cue-sports wording

Every word and phrase about the game that the site shows: frames, breaks, lags, results, formats, rounds, officials, the scorecard, stats. Compiled 28 Nov 2026 from `src/` (every page and script, the sandbox left out), the notification functions and the database's messages.

## How to use this

1. Fill in the **UV's wording** column wherever you want a change. Leave it blank to keep what is there.
2. **§1 (terms) changes everywhere at once.** Writing "Alternate" against "Take turns, frame by frame" means every place listed changes, and every sentence in §3 using that idea is reworded to match. You do not need to repeat a term change row by row in §3.
3. **§3 is for single sentences** you want worded differently, beyond what a term change already does.
4. Hand it back to Claude, who changes every place listed, then searches again for anything this list missed.

**What a change touches besides the page:**

| Where the words live | What changing them takes |
|---|---|
| Pages and scripts (`src/`) | A deploy |
| Notification titles (`supabase/functions/notify-card`) | Deploying the edge function |
| The database's refusals and the notification text it writes (about 120 messages use these terms) | A new migration for you to push. Claude finds them from the current function definitions once a term is changed, so they are not listed one by one here |
| The rules document a league or tournament shows | A deploy. It is written from the settings at the moment it is read, so old competitions read the new wording too |
| The scoresheet picture and the poster | A deploy. Pictures already shared keep the old words |

Settings keep their internal names (`alternate`, `break_and_finish`) whatever they are called on screen, so renaming never touches played matches.

---

## 1. The terms

One row per idea. "Also seen as" lists the other ways the site says the same thing today, which is where most of the inconsistency is.

### 1.1 The game

| Idea | Now | Also seen as | UV's wording |
|---|---|---|---|
| One game | Frame | Rack ("Racks", "Rack time", "Average rack" on the match page's timing) | |
| The contest between two players | Match | Fixture (a slot in a schedule or draw), "card" | |
| The disciplines | 8-Ball · 9-Ball · 10-Ball · Blackball | "8-ball league" in the league link's description | |
| Who goes first in a frame | Break / breaks / broke | "Brk" on the star; "on the break"; "breaker" | |
| Deciding who breaks | Lag | "LAG" on the scoresheet; "Lag winner"; "won the lag"; "Lags won" | |
| The two sides | Home · Away | A · B (the landscape history table); H1 · A1 (the rotation table); HOME · AWAY on the scoresheet picture | |
| Where a match is played | Table ("Table 3", "Which table?", "Change table", "Table not set") | | |

### 1.2 What happened on the break (Record who breaks on)

| Idea | Now | Also seen as | UV's wording |
|---|---|---|---|
| Nothing went down | Dry | "Career breaks: dry" | |
| A ball went down | In | "Break in", "Brk in", "A ball in off the break", "needs a ball potted on the break" | |
| The cue ball went down | Scratch | "Scratch is the cue ball pocketed." | |
| Any other foul | Foul | "Foul is anything else." | |
| The picker's heading | Break event | "Break outcome" (scoresheet), "Who broke, and what happened." | |

### 1.3 How a frame was won

| Idea | Now (full) | Short form (history tables, star) | Also seen as | UV's wording |
|---|---|---|---|---|
| An ordinary win | Win | (blank) | "Won the frame", "won the frame" | |
| Won in one visit from the break | Break & finish | B&F | "break and finish" (rules, scoresheet), "Break & finishes" | |
| Won in one visit by the non-breaker after a dry break | Reverse B&F | rB&F | "Reverse break & finish" (setting), "reverse break and finish" (rules) | |
| Won on the break shot itself | Golden break | GB | "golden break counts" (poster) | |
| Frame given without being played | Won by default | w/o | "Walkover", "W/O to", "won (walkover)", "· Walkover" — see 1.5 | |
| The group of those results | Special wins | | "marked on the card as its own result" (rules) | |

### 1.4 Formats and settings, as words

| Idea | Now | Also seen as | UV's wording |
|---|---|---|---|
| **Who breaks after the first frame** | | | |
| Each player in turn | Take turns, frame by frame | "The break alternates from frame to frame." (rules) | **Alternate** — done 28 Nov |
| Last frame's winner | Whoever won the last frame | "The winner of the previous frame breaks." (rules) | **Winner Breaks** — done 28 Nov |
| Last frame's loser | Whoever lost the last frame | "The loser of the previous frame breaks." (rules) | **Loser Breaks** — done 28 Nov |
| One player breaks every frame | Whoever broke first breaks them all | "Whoever breaks the first frame breaks every frame." (rules) | **Removed: never a rule** — done 28 Nov |
| The team scoresheet decides | Set by the scoresheet, frame by frame | "The scoresheet sets who breaks each frame." (rules) | **Pre-determined** (rules: "Who breaks each frame is pre-determined on the scoresheet.") — done 28 Nov |
| A lag each frame | Lag before every frame | "The two players lag before every frame, and the winner of the lag breaks." (rules) | **Lag on each frame** (rules: "The two players lag on each frame, …") — done 28 Nov |
| **How a match is won** | | | |
| First to a number | Race to | "A race" (notifications), "Race to 5 frames" | |
| Most of a fixed number | Best of | "The match is the best of …" | |
| Every frame played, most wins | Fixed frames | "frames in all" (rules) | |
| Against the clock | Timed | "The player ahead when time is called wins the match." | |
| No target | Free play | "There is no target. Frames are counted and no winner is declared." | |
| **When it ends level** | | | |
| The setting | If level | "Level, needs a tiebreak", "All square, 3–3.", "finish level" | |
| One more frame | Sudden-death frame | "one more frame decides it" | |
| One more frame, lag for the break | Decider, lag for break | "one deciding frame is played, and a lag decides who breaks it" | |
| Somebody rules on it | Coordinator decides | "whoever runs …" (rules) — "coordinator" appears nowhere else | |
| A tied match allowed | Draws allowed | "Drawn", "A draw", "The match was drawn" — **"draw" also means the tournament bracket**, see 1.6 | |
| **Time** | | | |
| Match time limit | Match clock (minutes) | | |
| At the limit | Stop play at once · Finish the current frame | | |
| Per shot | Shot clock · Seconds per shot · First shot · Extensions per player · Extension length | "Time foul — <name>." | |

### 1.5 Byes, walkovers and giving up

| Idea | Now | Also seen as | UV's wording |
|---|---|---|---|
| Through without an opponent | Bye | "Bye: through to the next round", "Byes only", "’s bye" (league round off) | |
| A match given without play | Walkover | W/O, "W/O to", "Recording the walkover" | |
| A single frame given | Won by default | w/o, "Frame 3 awarded to <name> by default." | |
| An empty seat on a team night | walkover to the side that turned up | "an empty seat" | |
| Not turning up with a lineup | concedes | "gives up those frames" | |
| Leaving a tournament | Withdrawn | "a withdrawal" | |

### 1.6 Tournaments

| Idea | Now | Also seen as | UV's wording |
|---|---|---|---|
| The bracket | The draw | "Draw" tab, "Generate the draw", "Run the draw", "Update the draw", "Shuffling the draw" | |
| Formats | Single elimination · Double elimination · Round robin · Groups then knockout | "two lives … losers’ bracket" (rules) | |
| The last round | Final | | |
| The two before | Semi-finals | SF; "semi-finalists" | |
| The four before | Quarter-finals | QF | |
| Earlier rounds that halve cleanly | Last 16, Last 32 … | L16, L32 | |
| Anything else | Round 1, Round 2 … | "Quarter-finals · Match 2" for one slot | |
| Playoff for 3rd | Third place | "The losing semi-finalists play for third place." | |
| Ranking entrants | Seed | "Randomise seeds", "Clear seeds", "Seed for" | |
| Somebody taking part | Entrant / player | "confirmed players", "walk-in" | |

### 1.7 Leagues and team nights

| Idea | Now | Also seen as | UV's wording |
|---|---|---|---|
| The night's sheet | Scorecard | "card", "scoresheet" (the picture and "Set by the scoresheet") | |
| A block of frames where each player plays once | Session | SESSION on the picture, "By session" | |
| A team's order of play | Lineup | "order", "locked" | |
| A player swapped in | Reserve | "a reserve or a latecomer" | |
| Who meets whom | Who meets whom | "rotation table", "My own table" | |
| A scheduled match | Fixture | "Add a fixture", "no fixture" | |
| Agreeing the card | Sign | "Sign for home", "signed", "The card is agreed." | |
| Questioning the card | Dispute | "Open to dispute, then locked", "Dispute window (hours)" | |
| A team or player taking a round off | Bye | | |
| A player not available | Away ("I am away for a while", "You are marked away.") | **Clashes with Away = the away side** | |
| A season paused | On break | **Clashes with break = breaking** | |

### 1.8 People

| Idea | Now | Also seen as | UV's wording |
|---|---|---|---|
| Runs a tournament | Tournament director | "Tournament Director only" (capitalised, Scores entered by), "whoever runs the tournament", TD | |
| Runs a league | League director | "whoever runs the league", LD, "· league director" | |
| Leads a team | Captain | "Make captain", "Not captain", "· captain" | |
| Scores with authority | Referee | "Referee and above", "Referee required" | |
| Enters scores only | Scorer | "Scorer and above" | |
| Approves results | Coordinator | "Coordinator must approve", "Dispute window, then coordinator approval" — the only place "coordinator" is used | |

### 1.9 Stats, the star and the rating

| Idea | Now (label) | Short form on the star | Also seen as | UV's wording |
|---|---|---|---|---|
| Frames won out of played | Win rate | Win · Win % | "Win %" (standings) | |
| Frames won when they broke | Own break | Own brk · W \| Own Brk | "Won on own break" (match page) | |
| Frames won when the opponent broke | Their break | Their brk · W \| Opp Brk | "Won on the other's break" | |
| Breaks with a ball in | Break in | Brk in | | |
| B&F out of frames they broke | B&F | B&F \| Own Brk | | |
| Frames they broke out of known breaks | Lags won | Lags won · Lags Won | "Frames they broke (lags won)" — counts breaks, not lags | |
| The 0–10 number | Rating | | "Rating, out of 10, from the star" | |
| The shape | Star | | "Your star", "Star comparing", "Star for" | |
| Recent results | Form | | "Last 10 frames · newest at the foot · yellow ring: broke" | |
| Run of wins or losses | Streak | | | |
| Standings | Won · Lost · Drawn · Frames won · Frames lost · Frames played · Lags won · Win % | | | |

### Inconsistencies found while compiling

Not decisions, just what the list shows. Worth settling while you fill it in.

| # | What | Where |
|---|---|---|
| 1 | "Draw" means both a tied match and the tournament bracket | Settings, standings, the draw pages |
| 2 | "Away" means both the away side and a player marked unavailable; "On break" (season status) sits next to "break" (breaking) | League pages |
| 3 | Frame and rack are both used for one game | Match page timing ("Rack time", "Average rack", "Racks") |
| 4 | "Break & finish", "break and finish" and "B&F" for one thing; "Reverse B&F", "Reverse break & finish", "rB&F" for another | Settings, rules, history |
| 5 | "Won by default", "w/o", "W/O" and "Walkover": a single frame and a whole match share the short form | Match page, draw, scorecard |
| 6 | "Coordinator" appears only in two settings; everywhere else it is the director or "whoever runs …" | Match settings |
| 7 | "Tournament Director only" is capitalised and says tournament on a league match too | Scores entered by |
| 8 | "Lags won" on the star counts frames they broke, not lags | Player star, since 28 Nov |
| 9 | "Lags won" and "Lags Won" | Star labels |
| 10 | Scorecard, card and scoresheet for the same thing | League pages |
| 11 | "Last 16" (round names) where many players say "Round of 16" | Draw, match page |

---

## 2. Match settings

Defined once, in `src/scripts/match-settings.js` (`TDCMatchDef`). The match page's panel, New Match, the tournament and league settings pages and the poster are all built from here, so a change here is one edit.

### 2.1 Groups

| Now | UV's wording |
|---|---|
| Format | |
| Match settings | |
| Timing | |
| Officials and approval | |
| Team play (league pages only) | |

### 2.2 Each setting

| Setting | Label now | Hint now | UV's wording (label / hint) |
|---|---|---|---|
| discipline | Discipline | | |
| win_condition_type | Win condition | | |
| win_condition_target | Target frames | | |
| track_breaks | Record who breaks | Off: the card is just the score. On: who broke and what happened on the break. | |
| first_break_side | Lag winner | Breaks the first frame. Changing this re-derives who broke in every frame. | |
| break_determination | Breaks | Decides who breaks each frame after the first. | |
| break_finish_enabled | Break & finish | | |
| golden_break_enabled | Golden break | | |
| reverse_break_finish_enabled | Reverse break & finish | | |
| break_finish_requires_breaker | Break & finish needs the breaker | Off: either side can be credited with a break & finish. | |
| draws_allowed | Draws allowed | Must be off for knockout rounds — a bracket needs someone to advance. | |
| tiebreak_method | If level | | |
| max_match_minutes | Match clock (minutes) | 0 for no match clock. | |
| on_time_expiry | When time runs out | | |
| shot_clock_enabled | Shot clock | Off for most matches. When on, a referee runs it from the timing panel. | |
| shot_clock_seconds | Seconds per shot | | |
| shot_clock_first_shot_seconds | First shot | | |
| extensions_per_player | Extensions per player | | |
| extension_seconds | Extension length | | |
| strict_frame_order | Frames in strict order | Nationals forbid changing the order. Off lets a scorer record any frame as it finishes, which is how most league nights actually run. | |
| team_size | Team size | 1 is singles: every player plays for themselves. Otherwise players a side in each session: a five-man team plays five sessions of five frames, 25. | |
| rotation | Who meets whom | H1 is the home captain's first player, A1 the away captain's. Each session the away side moves up one, so everybody meets everybody once. Choose "My own table" to change it. (With your own table: "Each frame names who plays it, in the order the frames are played. Choosing a player already in that session swaps the two.") | |
| referee_required | Referee required | | |
| lineup_cutoff_hours | Lineup cutoff (hours) | Hours before a team match. A side with no lineup in by then concedes. 0 for no cutoff. | |
| referee | Referee | Anyone with an account. Scores the match, and the players cannot overrule their frames. | |
| score_entry_mode | Scores entered by | | |
| approval_mode | Approval | | |
| dispute_window_hours | Dispute window (hours) | | |

Other words from the same file: "My own table", "This table has players meeting twice:", "Frame 7, home player" (the rotation grid), "Nobody by that name. A referee needs an account."

### 2.3 Each option

| Setting | Option now | UV's wording |
|---|---|---|
| Discipline | 8-Ball | |
| | 9-Ball | |
| | 10-Ball | |
| | Blackball | |
| Win condition | Race to | |
| | Best of | |
| | Fixed frames | |
| | Timed | |
| | Free play | |
| Breaks | Take turns, frame by frame | **Alternate** — done |
| | Whoever won the last frame | **Winner Breaks** — done |
| | Whoever lost the last frame | **Loser Breaks** — done |
| | Whoever broke first breaks them all | **Removed** — done |
| | Set by the scoresheet, frame by frame | **Pre-determined** — done |
| | Lag before every frame | **Lag on each frame** — done |
| If level | Sudden-death frame | |
| | Decider, lag for break | |
| | Coordinator decides | |
| When time runs out | Stop play at once | |
| | Finish the current frame | |
| Scores entered by | Tournament Director only | |
| | Referee and above | |
| | Scorer and above | |
| | Players may enter their own | |
| Approval | No approval needed | |
| | Open to dispute, then locked | |
| | Coordinator must approve | |
| | Dispute window, then coordinator approval | |
| Season status | Taking entries | |
| | Running | |
| | On break | |
| | Finished | |
| Break outcome | Dry · In · Scratch · Foul | |
| Result | Win · Break & finish · Reverse B&F · Golden break · Won by default | |
| Result, short | (blank) · B&F · rB&F · GB · w/o | |

### 2.4 Notification titles

From `supabase/functions/notify-card`.

| Now | UV's wording |
|---|---|
| Scorecard to check | |
| Scorecard agreed | |
| Scorecard disputed | |
| Scorecard reopened | |
| The match line in the message: "Race to 5, 8-Ball", "A race", "Best of 7", "25 frames", "Timed", "Free play" | |

---

## 3. Every phrase, by page

Each sentence or label on the site that uses one of the terms above, grouped by the page it appears on. `${…}` is filled in on the page (a name, a number). "Where" is the file in `src/` (`scripts/` left off); a phrase used on several pages lists them all.

### 3.1 The match page (scoring a match)

| # | Now | Where | UV's wording |
|---|---|---|---|
| 1 | , frame ${play.no} in play | match.js | |
| 2 | <strong>Live match.</strong> Frames and settings are saved as you change them. | match.js | |
| 3 | <strong>Offline.</strong> Keep scoring — frames are kept on this phone and sent when | match.js | |
| 4 | <strong>This is a team match.</strong> The teams table has not been built yet, | match.js | |
| 5 | ${data.breaks_changed} break${data.breaks_changed === 1 ? '' : 's'} re-worked | match.js | |
| 6 | ${data.results_downgraded} frame${data.results_downgraded === 1 ? '' : 's'} no longer a break & finish | match.js | |
| 7 | ${dur(frameSecs(longest))} (frame ${longest.no}) | match.js | |
| 8 | ${dur(frameSecs(shortest))} (frame ${shortest.no}) | match.js | |
| 9 | ${MATCH[side].name} — who is at the table? | match.js | |
| 10 | ${name}: ${scoreOf(side)}. Tap to give ${name} this frame | match.js | |
| 11 | A ${name} ${lost.because}. The frame still counts to the same player either way. | match.js | |
| 12 | A ball in off the break | match.js | |
| 13 | A frame runs from the end of the last one until a result is pressed. Pausing records the stoppage separately, so stalling still shows in the wall clock. | match.js | |
| 14 | Abandon frame | match.js | |
| 15 | All square, ${home}–${away}. | match.js | |
| 16 | An extension can only be given to the side currently on the clock. | match.js | |
| 17 | Applies to the frame being played. | match.js | |
| 18 | Average frame | match.js | |
| 19 | Average frame won | match.js | |
| 20 | Average rack | match.js | |
| 21 | Break | match.js | |
| 22 | Break & finishes | match.js | |
| 23 | Break event | match.js | |
| 24 | Breaker won the frame | match.js | |
| 25 | Breaks taken | match.js | |
| 26 | Change table | match.js | |
| 27 | Change this frame | match/index.html | |
| 28 | Changing the referee | match.js | |
| 29 | Correcting an earlier frame | match.js | |
| 30 | Every frame goes with it, for both players. This cannot be undone. | match.js | |
| 31 | Final | match/index.html, match.js, poster-words.js, tournament-bracket.js, tournament-rules.js | |
| 32 | Final · counts for ranking | match.js | |
| 33 | Finishing a scorecard | match.js | |
| 34 | Frame ${f.no} — ${MATCH[side].name} | match.js | |
| 35 | Frame ${f.no} — on the break | match.js | |
| 36 | Frame ${f.no} — the break | match.js | |
| 37 | Frame ${f.no} — who broke? | match.js | |
| 38 | Frame ${f.no} — who won, and how | match.js | |
| 39 | Frame ${f.no}: ${RESULT_EVENT[ev]} → ${RESULT_EVENT.win} | match.js | |
| 40 | Frame ${MATCH.frames.length + 1} running | match.js | |
| 41 | Frame ${MATCH.frames.length + 1}${most ? '/' + most : ''} | match.js | |
| 42 | Frame ${no} abandoned. A reason is required in the real thing. | match.js | |
| 43 | Frame ${no} awarded to ${MATCH[side].name} by default. | match.js | |
| 44 | Frame ${no} can no longer be a ${name} | match.js | |
| 45 | Frame ${no} corrected. | match.js | |
| 46 | Frame ${no} corrected. Also adjusted: ${changed.join('; ')} | match.js | |
| 47 | Frame ${no} removed before it was sent. | match.js | |
| 48 | Frame ${no} removed. | match.js | |
| 49 | Frame ${no} to ${MATCH[side].name}. | match.js | |
| 50 | Frame ${no}: | match.js | |
| 51 | Frame history | match/index.html | |
| 52 | Frame time | match.js | |
| 53 | Frames | match/index.html, league-card.js, league-season.js, match.js, matches.js, points-tuning.js | |
| 54 | Last frame removed. | match.js | |
| 55 | Longest frame | match.js | |
| 56 | Match scorecard: frame-by-frame scoring, timing, history and match settings. | match/index.html | |
| 57 | Match settings and corrections to earlier frames are paused until then. | match.js | |
| 58 | More: walkovers, abandon the frame, pause the match | match.js | |
| 59 | No frames played yet. | match.js | |
| 60 | No shot clock and no match clock for this match. Both are turned on in Match settings. | match.js | |
| 61 | not been sent, because sending them now would renumber their frames. | match.js | |
| 62 | nothing to save: no frame numbered | match.js | |
| 63 | Only the results that fit who broke are offered. | match.js | |
| 64 | Pause frame | match.js | |
| 65 | Play a frame first — there is nothing to submit yet. | match.js | |
| 66 | Quarter-finals | match.js, poster-words.js, tournament-bracket.js, tournament-rules.js | |
| 67 | Rack time | match.js | |
| 68 | Racking starts when the last frame ends. The frame starts when a break event is entered, and ends when a result is pressed. Pausing records the stoppage separately, so stalling still shows in the wall clock. | match.js | |
| 69 | Racks | match.js | |
| 70 | Referee removed. | match.js | |
| 71 | Removing frame ${no}… | match.js | |
| 72 | Resume frame | match.js | |
| 73 | Saving frame ${no}… | match.js | |
| 74 | Saving the referee… | match.js | |
| 75 | Scorecard | match/index.html, league-card.js, match-settings.js, ring-status.js | |
| 76 | Semi-finals | match.js, poster-words.js, tournament-bracket.js, tournament-rules.js | |
| 77 | Set by hand, so the break rule leaves it alone. | match.js | |
| 78 | Shortest frame | match.js | |
| 79 | Slide to undo frame ${n} | match.js | |
| 80 | Slide to undo the last frame | match.js | |
| 81 | Submit scorecard | match.js | |
| 82 | Table not set | match.js | |
| 83 | team matches need the teams table, which does not exist yet | match.js | |
| 84 | That change did not fit frames already played, so they were adjusted: | match.js | |
| 85 | Third place | match.js, poster-words.js, tournament-bracket.js, tournament-poster.js, tournament-rules.js | |
| 86 | This result is final. | match.js | |
| 87 | Time foul — ${MATCH[clock.side].name}. | match.js | |
| 88 | Undoing a frame that has already been sent | match.js | |
| 89 | Which table? | match.js | |
| 90 | Who breaks this frame? | match.js | |
| 91 | Who broke | match.js | |
| 92 | Who broke, and what happened. | match.js | |
| 93 | Who won the lag? | match.js | |
| 94 | Won on own break | match.js | |
| 95 | Won on the other\'s break | match.js | |

### 3.2 The league scorecard (a team night)

| # | Now | Where | UV's wording |
|---|---|---|---|
| 96 | , frame | league-card.js, points-formula.js | |
| 97 | , won the lag | league-card.js | |
| 98 | · captain | league-card.js | |
| 99 | · league director | league-card.js | |
| 100 | · Walkover | league-card.js | |
| 101 | ${empty} ${empty === 1 ? 'frame still has an empty seat and becomes a walkover' : 'frames still have an empty seat and become walkovers'} to the side that turned up. | league-card.js | |
| 102 | ${empty} ${empty === 1 ? 'position has' : 'positions have'} nobody in. You can put a reserve or a latecomer into those frames until the card is signed; any still empty then are walkovers. | league-card.js | |
| 103 | ${unplayed} ${unplayed === 1 ? 'frame has' : 'frames have'} no result. Signing says this is the final card, not that every frame was played. | league-card.js | |
| 104 | The order cannot be changed afterwards — a late change is a reserve in one frame. | league-card.js | |
| 105 | A draw | league-card.js | |
| 106 | a table per team, its players down the side and the | leagues/card/index.html | |
| 107 | Accepting frame | league-card.js | |
| 108 | an empty seat: put a reserve or a latecomer in, or it is a walkover when the card is signed. | league-card.js | |
| 109 | Away captain | leagues/card/index.html | |
| 110 | Break outcome | league-card.js | |
| 111 | Broke | league-card.js | |
| 112 | By session | leagues/card/index.html | |
| 113 | Frame | league-card.js, match.js, points-tuning.js | |
| 114 | Frames being played and next | leagues/card/index.html | |
| 115 | Frames must be played in order, so only frame | league-card.js | |
| 116 | Home captain | leagues/card/index.html | |
| 117 | How to show every player's frames | leagues/card/index.html | |
| 118 | Lag | league-card.js | |
| 119 | LAG | league-card.js | |
| 120 | Record each frame as it finishes. Both captains sign at the end. | league-card.js | |
| 121 | Referee | league-card.js, match-settings.js, matches.js, nav.js, points-tuning.js | |
| 122 | Say briefly what is wrong, so the other captain knows what to look at. | league-card.js | |
| 123 | Scorecard or stats | league-card.js | |
| 124 | Scoresheet saved: | league-card.js | |
| 125 | Session | league-card.js, match-settings.js | |
| 126 | SESSION | league-card.js | |
| 127 | Share a picture of the scoresheet | leagues/card/index.html, league-card.js | |
| 128 | Table | league-card.js, league-fixtures.js, match.js | |
| 129 | The card is agreed. Only the league director can change it now. | league-card.js | |
| 130 | The frames | league-card.js | |
| 131 | The league director has approved this result. | league-card.js | |
| 132 | The night's card: lineups, every frame, and the two signatures. | leagues/card/index.html | |
| 133 | The scoresheet picture is ready: tap the picture button again to share it. | league-card.js | |
| 134 | their own frames, their name always at the left with the | leagues/card/index.html | |
| 135 | Walkover | league-card.js, match.js, tournament-bracket.js | |
| 136 | Won | league-card.js, league-season.js, player.js | |
| 137 | won ( | league-card.js | |
| 138 | won (walkover) | league-card.js | |
| 139 | Your frames | league-card.js | |
| 140 | Your Frames | league-card.js | |

### 3.3 Rules wording shared by leagues and tournaments

| # | Now | Where | UV's wording |
|---|---|---|---|
| 141 | A break and finish is not marked as a result of its own. | rules-doc.js | |
| 142 | A frame won in one visit by the player who did not break, after a dry break, is a reverse break and finish, and is marked on the card as its own result. | rules-doc.js | |
| 143 | A frame won in one visit from the break is a break and finish, and is marked on the card as its own result. | rules-doc.js | |
| 144 | A frame won on the break shot itself is a golden break, and is marked on the card as its own result. | rules-doc.js | |
| 145 | A golden break is not marked as a result of its own. | rules-doc.js | |
| 146 | A match cannot end level. | rules-doc.js | |
| 147 | A match does not need a referee. | rules-doc.js | |
| 148 | A reverse break and finish is not marked as a result of its own. | rules-doc.js | |
| 149 | Breaks are not tracked here, so a frame is simply won or lost and the card carries no special wins. | rules-doc.js | |
| 150 | Either player can be credited with a break and finish, whoever broke. | rules-doc.js | |
| 151 | Every frame is played as | rules-doc.js | |
| 152 | Every match needs a referee. | rules-doc.js | |
| 153 | finish level, one deciding frame is played, and a lag decides who breaks it. | rules-doc.js | |
| 154 | finish level, one more frame decides it. | rules-doc.js | |
| 155 | finish level, the match is a draw. | rules-doc.js | |
| 156 | finish level, whoever runs | rules-doc.js | |
| 157 | Only the player who broke can be credited with a break and finish. | rules-doc.js | |
| 158 | The break alternates from frame to frame. | rules-doc.js | |
| 159 | The loser of the previous frame breaks. | rules-doc.js | |
| 160 | The scoresheet sets who breaks each frame. | rules-doc.js | |
| 161 | The two players lag before every frame, and the winner of the lag breaks. | rules-doc.js | |
| 162 | The winner of the previous frame breaks. | rules-doc.js | |
| 163 | There is no shot clock. | rules-doc.js | |
| 164 | Who breaks each frame is part of the record of the match. | rules-doc.js | |
| 165 | Whoever breaks the first frame breaks every frame. | rules-doc.js | |

### 3.4 League rules document

| # | Now | Where | UV's wording |
|---|---|---|---|
| 166 | : every player, every night and every frame. | league-rules.js | |
| 167 | : every team, every night and every frame. | league-rules.js | |
| 168 | A captain who disagrees with the card can raise a dispute, which re-opens it. | league-rules.js | |
| 169 | A dispute re-opens the match, so the frames can be corrected and the result submitted again. | league-rules.js | |
| 170 | A match is finished when both captains have signed the same card. Signing means this is the final card, so it may be signed with frames unplayed, and those frames count for nobody. If a captain will not sign, the league director can sign for that side. | league-rules.js | |
| 171 | A seat left empty can be filled by a reserve or a latecomer until the card is signed. A frame with a seat still empty then is a walkover to the side that turned up. | league-rules.js | |
| 172 | After the first session the away order moves along one place each session, so every home player meets every away player once. | league-rules.js | |
| 173 | Any active player on the team who is not in the lineup can come in as a reserve at any time until the card is signed. A reserve replaces a player for one frame at a time and never changes the number of frames. No player may play more than one frame in a session, a player in the lineup stays in the s | league-rules.js | |
| 174 | Anything about these rules, or a ruling you need on the night, goes to the league director. | _includes/league/rules.html | |
| 175 | At the table | league-rules.js, tournament-rules.js | |
| 176 | before the match is due to start. A lineup not locked by then is locked as it stands, so a team that has named nobody gives up those frames. | league-rules.js | |
| 177 | Every active player on a team is taken to be available every night. Each captain sets the order for the first session. | league-rules.js | |
| 178 | Every later session follows from that order. | league-rules.js | |
| 179 | Frames are played in the order on the card, and only the next frame can be entered. | league-rules.js | |
| 180 | frames in all, and each frame is one game between two named players. | league-rules.js | |
| 181 | Frames may be played in any order as tables come free, and each can be entered as it finishes. | league-rules.js | |
| 182 | frames wins the match. | league-rules.js, tournament-rules.js | |
| 183 | If a frame is changed after the card is signed, both signatures stop counting and the match is re-opened until both captains sign again. Every change is listed on the card, with who made it. | league-rules.js | |
| 184 | If somebody changes a lag or a result that somebody else entered, or that a captain had signed, the person whose entry it was, their captain and the league director can accept the change or put the entry back. A change never stops a captain signing: signing accepts the card as it stands, changes inc | league-rules.js | |
| 185 | Neither captain can see the other team’s order until both have locked theirs. | league-rules.js | |
| 186 | Players enter the result of their own frame. Captains and whoever runs the league may enter any frame. | league-rules.js | |
| 187 | Scores are entered by a referee or whoever runs the league. | league-rules.js | |
| 188 | Scores are entered by a scorer, a referee or whoever runs the league. | league-rules.js | |
| 189 | Standings are counted from matches both captains have signed. The Live switch on the Standings tab also shows matches still being played, and those are not final. | league-rules.js | |
| 190 | Standings count a match from the moment its result is submitted. The Live switch on the Standings tab also shows matches still being played, and those are not final. | league-rules.js | |
| 191 | The card is still played to the end, because every frame counts in the standings. | league-rules.js | |
| 192 | The league director can reset a match, signed or not. Every frame, both lineups and any signatures are cleared, and the match goes back to lineups on the same date. The score that was cleared is kept on record. | league-rules.js | |
| 193 | The league director can reset a match. Every frame and the submitted result are cleared, and the match goes back to being unplayed on the same date. The score that was cleared is kept on record. | league-rules.js | |
| 194 | The team that wins more frames over the whole card wins the match. | league-rules.js | |
| 195 | The team that wins the majority of the frames wins the match. | league-rules.js | |
| 196 | The two players enter the frames of their own match. Whoever runs the league may enter any frame. | league-rules.js | |
| 197 | There is no target. Frames are counted and no winner is declared. | league-rules.js, tournament-rules.js | |
| 198 | When both lineups are locked the frames are made, and the order can no longer change. Only a reserve coming in can change who plays a frame. | league-rules.js | |
| 199 | Whoever runs the league has set its own table of who meets whom and the order of each session\'s frames, and every session follows it. | league-rules.js | |
| 200 | Whoever runs the league sets them, and each match keeps its own copy from the moment it is created. If the rules change during the season, matches not yet under way follow the change. A match with a frame on it or a submitted result keeps the rules it began with, so nothing already played is ever re | league-rules.js | |
| 201 | Whoever runs the league sets them, and each match keeps its own copy from the moment it is created. If the rules change during the season, matches not yet under way follow the change. A match with a locked lineup or a frame on its card keeps the rules it began with, so nothing already played is ever | league-rules.js | |

### 3.5 Tournament rules document

| # | Now | Where | UV's wording |
|---|---|---|---|
| 202 | A player with a bye goes through without playing. Whoever runs the tournament can also award a match without it being played, for a walkover or a withdrawal. | tournament-rules.js | |
| 203 | A result is final as soon as the card is submitted, and the card locks. | tournament-rules.js | |
| 204 | Anything about these rules, or a ruling you need on the night, goes to the tournament director. | _includes/tournament/rules.html | |
| 205 | Byes and walkovers | tournament-rules.js | |
| 206 | frames, and the player who wins more of them wins it. | tournament-rules.js | |
| 207 | frames, and the player who wins the majority wins it. | tournament-rules.js | |
| 208 | Scores are entered by a referee or whoever runs the tournament. | tournament-rules.js | |
| 209 | Scores are entered by a scorer, a referee or whoever runs the tournament. | tournament-rules.js | |
| 210 | The match is the best of | tournament-rules.js | |
| 211 | The two players who lose their semi-finals play off for third place. | tournament-rules.js | |
| 212 | Whoever runs the tournament can set a match’s score, with a reason given. That score stands in place of the frames and is published at once. | tournament-rules.js | |
| 213 | Whoever runs the tournament sets them, and each match keeps its own copy from the moment it is created. If the rules change, matches not yet under way follow the change. A match with a frame on its card keeps the rules it began with, so nothing already played is ever rescored. | tournament-rules.js | |
| 214 | Whoever runs the tournament starts each match when a table is free. | tournament-rules.js | |

### 3.6 The draw / Run the draw

| # | Now | Where | UV's wording |
|---|---|---|---|
| 215 | ${dets.length} match(es) above also stop belonging to the draw, keeping their frames. | tournament-bracket.js | |
| 216 | ${fixtureName(s.bracket, s.round, s.position)} scored ${s.score} to ${s.winner} over ${s.loser}, by the director ("Moved through on the draw"). | tournament-bracket.js | |
| 217 | A tournament: the draw, and for whoever runs it, the entrants and the settings. | tournaments/bracket/index.html | |
| 218 | Byes only | tournament-bracket.js | |
| 219 | Byes only: everybody goes through. | tournament-bracket.js | |
| 220 | Clears the bye that sent ${data.award_cleared.entrant} through. | tournament-bracket.js | |
| 221 | Draw | _includes/tournament/draw.html, ring-status.js, tournament-bracket.js, tournament-nav.js, tournaments/bracket/index.html | |
| 222 | Draw size | _includes/tournament/draw.html | |
| 223 | Entered on the draw | tournament-bracket.js | |
| 224 | Every round above this one that is already drawn. | _includes/tournament/draw.html | |
| 225 | Everybody who can go in is in the draw already. | tournament-bracket.js | |
| 226 | filled, so nobody goes through on a bye there. | tournament-bracket.js | |
| 227 | Filling the draw | tournament-bracket.js | |
| 228 | Frames for | tournament-bracket.js | |
| 229 | From the outside in, the final in the middle | _includes/tournament/draw.html | |
| 230 | Further up the draw: | tournament-bracket.js | |
| 231 | Generate the draw | _includes/tournament/draw.html, tournament-nav.js | |
| 232 | Generate the Draw | _includes/tournament/draw.html | |
| 233 | Generating the draw | tournament-bracket.js | |
| 234 | Lag, match | tournament-bracket.js | |
| 235 | Level, needs a tiebreak | tournament-bracket.js | |
| 236 | matches that have already been played are between the wrong people and come out of the draw. They are kept, not deleted. | tournament-bracket.js | |
| 237 | No draw yet. Generate it above. | tournament-bracket.js | |
| 238 | No draw yet. Make one on Generate the draw, under Manage. | tournament-bracket.js | |
| 239 | of them are being played. Their frames are kept, but the break order is worked out again under the new rules. | tournament-bracket.js | |
| 240 | Once made, the draw follows the confirmed players until the first match is started: a player confirmed takes the first open place and one no longer confirmed comes out. A player with no open place waits for you to put them in. | _includes/tournament/draw.html | |
| 241 | One match that has already been played is between the wrong two people and comes out of the draw. It is kept, not deleted. | tournament-bracket.js | |
| 242 | One of them is being played. Its frames are kept, but the break order is worked out again under the new rules. | tournament-bracket.js | |
| 243 | One place in the draw changes. | tournament-bracket.js | |
| 244 | places in the draw change. | tournament-bracket.js | |
| 245 | Recording the walkover | tournament-bracket.js | |
| 246 | Run the draw | tournament-nav.js | |
| 247 | Running the draw | _includes/tournament/draw.html | |
| 248 | Saving the lag | tournament-bracket.js | |
| 249 | Shuffling the draw | tournament-bracket.js | |
| 250 | Take ${fixtureName('main', data.round, data.position)} out of the draw? | tournament-bracket.js | |
| 251 | The draw | tournament-bracket.js, tournament-rules.js, tournaments/follow/index.html, tournaments/poster/index.html | |
| 252 | The draw for this tournament has not been made yet. | tournament-bracket.js | |
| 253 | The draw has moved on | _includes/tournament/draw.html | |
| 254 | The lag can be changed to the other player, not cleared. | tournament-bracket.js | |
| 255 | The match already has ${d.frames} frame(s). It keeps them and stops belonging to the draw — nothing is deleted, but this fixture will show no score. | tournament-bracket.js | |
| 256 | The match on this fixture stops belonging to the draw. | tournament-bracket.js | |
| 257 | their rules and their frames are untouched. | tournament-bracket.js | |
| 258 | Update the draw | _includes/tournament/draw.html | |
| 259 | Update the draw to match the results as they now stand? | tournament-bracket.js | |
| 260 | Updating the draw | tournament-bracket.js | |
| 261 | Use the frames | tournament-bracket.js | |
| 262 | W/O to | tournament-bracket.js | |
| 263 | Why (needed once frames are played) | tournament-bracket.js | |
| 264 | Worked out from the entrants and the draw. | tournament-bracket.js | |

### 3.7 The tournament poster

| # | Now | Where | UV's wording |
|---|---|---|---|
| 265 | , ${r.extensions_per_player} extension${r.extensions_per_player === 1 ? '' : 's'} of ${r.extension_seconds}s each | poster-words.js | |
| 266 | ${ruleText('win_condition_type', r.win_condition_type)}${r.win_condition_target ? ' ' + r.win_condition_target : ''} frames | poster-words.js | |
| 267 | ${where2}: ${f.winner} (bye) | poster-words.js | |
| 268 | a ${r.shot_clock_seconds}-second shot clock (${r.shot_clock_first_shot_seconds} on the first shot | poster-words.js | |
| 269 | Bye: through to the next round | tournament-poster.js | |
| 270 | The losing semi-finalists play for third place. | poster-words.js | |
| 271 | Winner: ${final.winner}. | poster-words.js | |

### 3.8 Tournament entrants and settings

| # | Now | Where | UV's wording |
|---|---|---|---|
| 272 | Clear seeds | _includes/tournament/entrants.html | |
| 273 | Clearing seeds | tournament-manage.js | |
| 274 | Draws turned off: a knockout needs somebody to advance. | tournament-new.js, tournament-settings.js | |
| 275 | Fixed now there is a draw. Clear the draw to change it. | tournament-settings.js | |
| 276 | Fixed with the draw. Redraw on Generate the draw keeps it as it is. | tournament-settings.js | |
| 277 | Generated with the draw, so decide before you make it. | tournament-settings.js | |
| 278 | has played, so they are marked Withdrawn and kept in the draw\'s history. | tournament-manage.js | |
| 279 | I will start each one when a table is free | _includes/tournament/settings.html, tournaments/new/index.html | |
| 280 | Players can find it under Open for entry on Tournaments until the draw is made. Stopping sharing the poster turns this off. | tournament-settings.js | |
| 281 | Randomise seeds | _includes/tournament/entrants.html | |
| 282 | Seed for | tournament-manage.js | |
| 283 | Starts empty: nobody entered and no draw. Change anything afterwards on the new tournament's own pages. | _includes/tournament/next.html | |
| 284 | Take ${button.dataset.name} out of this tournament? To keep them on the list but out of the draw, set their status to Withdrawn instead. | tournament-manage.js | |
| 285 | The ruleset below is frozen onto every match in this tournament when it is created, so a rule changed later cannot rescore a frame already played. | tournaments/new/index.html | |
| 286 | The same name by default. Two characters or more. | _includes/tournament/next.html | |
| 287 | Two entrants are needed before there is anything to seed. | tournament-manage.js | |

### 3.9 League fixtures and schedule

| # | Now | Where | UV's wording |
|---|---|---|---|
| 288 | ’s bye | league-fixtures.js | |
| 289 | ${plural(kept, 'fixture')} with a match ${kept === 1 ? 'stays' : 'stay'}: take the match off first. | league-fixtures.js | |
| 290 | ${longDate(key)}, round ${rounds}, ${plural(rows.length, 'fixture')} | league-fixtures.js | |
| 291 | A table is a number from 1 to 99. | league-fixtures.js | |
| 292 | Add a fixture | _includes/league/fixtures.html | |
| 293 | Another table for | league-fixtures.js | |
| 294 | Bye | league-fixtures.js, tournament-bracket.js | |
| 295 | Bye for a team sitting the round out. | _includes/league/fixtures.html | |
| 296 | Every frame, both lineups and any signatures are cleared, and the night goes back to lineups. It stays on the schedule. This cannot be undone. | league-fixtures.js | |
| 297 | fixture made. | league-fixtures.js | |
| 298 | Move every fixture on this night | league-fixtures.js | |
| 299 | No captain for | league-fixtures.js, league-manage.js | |
| 300 | Numbered for you, and changed under each fixture. 0 for none. | _includes/league/fixtures.html | |
| 301 | One table fewer for | league-fixtures.js | |
| 302 | Remove ${plural(todo.length, 'fixture')} from the schedule? | league-fixtures.js | |
| 303 | Remove every fixture on this night | league-fixtures.js | |
| 304 | Table ${i + 1} for ${fixtureName(f)} | league-fixtures.js | |
| 305 | Take the match off this fixture? The match and any frames on it are kept — it just stops being part of the schedule. | league-fixtures.js | |

### 3.10 League season, teams and standings

| # | Now | Where | UV's wording |
|---|---|---|---|
| 306 | — tick Captain beside one of their players, or you will have to run their nights yourself. | league-manage.js | |
| 307 | already begun — a lineup locked, a frame recorded or a signature — and | league-settings.js | |
| 308 | Captain | _includes/league/manage.html, _includes/league/season.html, league-card.js, league-manage.js, league-season.js, leagues.js, nav.js, player.js, points-tuning.js | |
| 309 | Confirming tells your captain and whoever runs the league that you are playing. | league-season.js | |
| 310 | Drawn | league-season.js, player.js | |
| 311 | Frames lost | league-season.js | |
| 312 | Frames played | league-season.js, match.js | |
| 313 | Frames won | league-season.js, match.js | |
| 314 | Lags | leagues.js | |
| 315 | Lags won | league-season.js, player-star.js | |
| 316 | League director | league-manage.js, league-rules.js | |
| 317 | Lost | league-season.js, player.js | |
| 318 | Make captain | league-season.js | |
| 319 | No teams yet. Add one above, then put players on it here or let its captain claim them. | _includes/league/manage.html | |
| 320 | Not captain | league-season.js | |
| 321 | Not ranked yet: the league director chooses what decides the order, on Manage › Standings. | league-standings.js | |
| 322 | Saving applies to every match in the league that has not started yet. A match with a locked lineup, a recorded frame or a signature keeps the rules it started with. | _includes/league/settings.html | |
| 323 | Star for | league-season.js, player.js | |
| 324 | The rotation table has ${repeats.length === 1 ? 'a pairing' : repeats.length + ' pairings'} meeting twice in a night. Save it anyway? | league-settings.js | |
| 325 | Up to 24 characters, and not a name this table already has. | _includes/league/settings.html | |
| 326 | Which table | _includes/league/settings.html | |
| 327 | You are not on a team yet. A captain can claim you, or whoever runs the league can place you. | league-season.js | |
| 328 | Your star in | leagues.js | |

### 3.11 Player profile, star and rating

| # | Now | Where | UV's wording |
|---|---|---|---|
| 329 | , broke | player.js | |
| 330 | B&F \| Own Brk | player-star.js | |
| 331 | Break & finish or golden break, out of the frames they broke. | player-star.js | |
| 332 | Break in | player-star.js | |
| 333 | Breaks with a ball in, out of their breaks with a result recorded. | player-star.js | |
| 334 | Frames they broke (lags won) out of frames where who broke is known. | player-star.js | |
| 335 | Frames won out of frames played. | player-star.js | |
| 336 | Frames won out of the frames their opponent broke. | player-star.js | |
| 337 | Frames won out of the frames they broke. | player-star.js | |
| 338 | Lags Won | player-star.js | |
| 339 | Last 10 frames · newest at the foot · yellow ring: broke | players/index.html | |
| 340 | No finished frames yet. | player.js | |
| 341 | Own break | player-star.js | |
| 342 | Rating | player.js | |
| 343 | Rating, out of 10, from the star | player.js | |
| 344 | Star comparing | player.js | |
| 345 | Streak | player.js | |
| 346 | Streak: | player.js | |
| 347 | Their break | player-star.js | |
| 348 | Win rate | player-star.js | |

### 3.12 Status rings and labels used across pages

| # | Now | Where | UV's wording |
|---|---|---|---|
| 349 | Won the frame | ring-status.js | |
| 350 | Won the lag | ring-status.js | |

### 3.13 Matches list and menu

| # | Now | Where | UV's wording |
|---|---|---|---|
| 351 | No frames yet | matches.js | |

### 3.14 New match

| # | Now | Where | UV's wording |
|---|---|---|---|
| 352 | Match started, but the referee was not saved. Set it on the match page. | match-new.js | |

### 3.15 Home page cards

| # | Now | Where | UV's wording |
|---|---|---|---|
| 353 | Your star | home-cards.js | |

### 3.16 Notifications settings

| # | Now | Where | UV's wording |
|---|---|---|---|
| 354 | Scorecards, results, and somebody changing a frame on your card. | push.js | |
| 355 | Your match on Table 3 starts in 10 minutes. | push.js | |

### 3.17 Other pages

| # | Now | Where | UV's wording |
|---|---|---|---|
| 356 | Each league or tournament is run under the rules shown on its Rules tab. Its director’s rulings under those rules are final for that competition. | termsofservice.html | |
| 357 | There is already a column called "${same.name}" in this table. | league-standings-edit.js | |

## 4. The owner's points page

The descriptions of each value on `/staff/points/`. Seen by the owner only.

| # | Now | UV's wording |
|---|---|---|
| 358 | Average frame time | |
| 359 | Average frame time in this match | |
| 360 | Average frames per finished match | |
| 361 | Breaker set by hand, not by the rule | |
| 362 | Breaks by this person | |
| 363 | Captain here | |
| 364 | Career average frame time | |
| 365 | Career B&F | |
| 366 | Career breaks | |
| 367 | Career breaks: dry | |
| 368 | Career breaks: foul | |
| 369 | Career breaks: in | |
| 370 | Career breaks: scratch | |
| 371 | Career frame difference | |
| 372 | Career frames | |
| 373 | Career frames lost | |
| 374 | Career frames won | |
| 375 | Career frames won by default | |
| 376 | Career frames won, % | |
| 377 | Career golden breaks | |
| 378 | Career matches won | |
| 379 | Career reverse B&F | |
| 380 | Competitions and matches as referee | |
| 381 | Competitions as scorer | |
| 382 | Complete frames in the match | |
| 383 | Complete frames, ever, all venues | |
| 384 | final, semi_final, quarter_final, third_place, earlier, or nothing | |
| 385 | Frame (frame level only) | |
| 386 | Frame number | |
| 387 | Frame time, pauses taken off | |
| 388 | Frames they won by default | |
| 389 | Frames this person lost | |
| 390 | Frames this person played | |
| 391 | Frames this person won | |
| 392 | Frames this side lost (a director\'s score, if entered) | |
| 393 | Frames this side won (a director\'s score, if entered) | |
| 394 | Frames won by B&F, % | |
| 395 | Frames won by golden break, % | |
| 396 | Frames won by reverse B&F, % | |
| 397 | How they lost, the same values | |
| 398 | How they won: win, break_and_finish, reverse_break_and_finish, golden_break, default | |
| 399 | in, dry, foul, scratch, or nothing | |
| 400 | League director here | |
| 401 | Level | |
| 402 | Level: | |
| 403 | Recorded breaks that went in, % | |
| 404 | Referee here | |
| 405 | Scorer | |
| 406 | Scorer here | |
| 407 | Seasons as captain | |
| 408 | The frame was set by a referee | |
| 409 | The lag winner was recorded | |
| 410 | The lowest rank that may enter scores: TD only 100, referee 50, scorer 30, players 0 | |
| 411 | The match has a referee | |
| 412 | The match was drawn | |
| 413 | The other side broke | |
| 414 | The other side\'s score before the frame | |
| 415 | The outcome if the other side broke, else nothing | |
| 416 | The outcome if this side broke, else nothing | |
| 417 | Their B&F | |
| 418 | Their breaks: dry | |
| 419 | Their breaks: foul | |
| 420 | Their breaks: in | |
| 421 | Their breaks: scratch | |
| 422 | Their golden breaks | |
| 423 | Their lag or result entries changed by somebody else, on a team card | |
| 424 | Their reverse B&F | |
| 425 | This person played the frame | |
| 426 | This person\'s seed | |
| 427 | This person\'s side broke | |
| 428 | This person\'s side lost it | |
| 429 | This person\'s side won it | |
| 430 | This side lost the match | |
| 431 | This side won the match | |
| 432 | This side\'s lineup was locked by its captain | |
| 433 | This side\'s score before the frame | |
| 434 | Times the league director reset this night back to lineups | |
| 435 | Tournament director here | |
