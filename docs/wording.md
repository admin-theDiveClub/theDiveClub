# The site's words

What the site calls things, and the rules for writing on it. The words we use between ourselves for parts of the design are in `docs/how-we-design.md` §3.
*Claude's* marks wording UV has not ruled on. Words in the tables with no mark are what the site says now.

## Where the words live

| Where | What changing them takes |
|---|---|
| Pages and scripts (`src/`) | A deploy |
| A match's settings and their options: `TDCMatchDef` (`scripts/match-settings.js`), once for every page | A deploy |
| A league's or tournament's rules: `parts/league-rules-sheet.js`, `parts/rules-sheet.js`, `rules-doc.js` | A deploy. Written from the settings as it is read, so old competitions read the new words too |
| Notification titles: `supabase/functions/notify-card` | The edge function deployed |
| The database's refusals and the notification texts it writes (about 120) | A new migration, which UV pushes |
| Shared pictures (scoresheet, share picture) | A deploy; pictures already shared keep the old words |

- **A term changes everywhere at once**: every label, sentence, rule, hint, refusal and notification that uses the idea. Then search again for what was missed.
- Settings keep their internal names (`alternate`, `break_and_finish`) whatever the screen says, so renaming never touches a match already played.

---

## 1. The terms

One row an idea. "Short" is for tables, badges and the star.

### The game

| Idea | Word | Short |
|---|---|---|
| One game | Frame ("Rack time", "Average rack" and "Racks" on the match page's timing) | |
| The contest between two sides | Match; Match n in a draw, Fixture in a league's schedule | |
| The disciplines | Pool: 8-Ball, 9-Ball, 10-Ball, Blackball. Snooker: Snooker, Ten-Red, Six-Red. Padel: Padel. Football: EA Sports FC, eFootball | |
| One game in padel, in football | Game; goal (a frame is pool's and snooker's word: the match page says frames, games or goals as the sport does) | |
| The two sides | Home, Away | H1, A1 for a position; A, B where there is no home |
| Between two names | vs, everywhere | |
| A score | 3 : 1 in a row or a card, 3–1 in a sentence | |
| Where it is played | Table n | |
| Deciding who breaks | Lag, Lag winner | L |
| What happened on the break | Dry; In (a ball went down); Scratch (the cue ball went down); Foul (anything else) | |
| An ordinary win | Win | W |
| Won in one visit from the break | Break & finish | B&F, BF in a square |
| Won in one visit by the other player, after a dry break | Reverse B&F | rB&F, rBF |
| Won on the break shot | Golden break | GB |
| Those three together | Special wins | |
| A frame nobody played | Won by default | w/o |
| A match nobody played | Walkover | W/O |
| Through without an opponent, or a round off | Bye | |
| Not turning up with a lineup | Concedes | |
| A time foul | Time foul | |

### Match settings

The full list, with each label and hint, is `TDCMatchDef`. UV named the break rules.

| Setting | Options |
|---|---|
| Win condition | Race to, Best of, Fixed frames, Timed, Free play |
| Breaks | **Alternate, Winner Breaks, Loser Breaks, Pre-determined** (the scoresheet says who breaks each frame), **Lag on each frame**. Never offer one player breaking every frame: UV, "This is never a rule" |
| If level | Sudden-death frame, Decider, lag for break, Coordinator decides; or Draws allowed |
| When time runs out | Stop play at once, Finish the current frame |
| Padel's | Sets (a win condition, "Best of 3 sets"); Games a set; Deciding set (Full set, Super tie-break); At 40–40 (Advantage, Golden point, Star point) |
| Scores entered by | Tournament Director only, Referee and above, Scorer and above, Players may enter their own |
| Approval | No approval needed; Open to dispute, then locked; Coordinator must approve; Dispute window, then coordinator approval |
| Groups | Format, Match settings, Timing, Officials and approval, Team play |

### Events

| Idea | Word |
|---|---|
| Making one | New 1 : 1 Match, New Team Match, Run a Tournament, Run a League |
| The kinds of match | Singles, Doubles, Scotch Doubles; the Players tile and card say 1 vs 1 or X vs X |
| Formats | Single elimination, Double elimination, Round robin, Groups then knockout; padel's Americano, with a Mexicano switch |
| What a repeated event belongs to | Championship, its events (each a series with a category), their seasons; an event is shown as an event card, and the lists group them under Championships |
| A competition's views | Entries, Players, Standings; in a tournament of teams or pairs, a league too, Entries, Individual, Team (Pair). The draw's: Draw, Rounds, Player. A table's switch: Order by points |
| The bracket | The draw; Run the draw |
| The rounds | Final, Semi-finals (SF), Quarter-finals (QF); else R1, R2 on the draw and Round 1 in a sentence; (Prelim) for a first round with byes; Third place |
| Double elimination's last match | **Double Life**, never "Grand final"; its reset Double Life reset (*Claude's*) |
| Where an entry stands | Interested, Confirmed, Withdrawn |
| Places | 51 interested · 13/64 confirmed |
| Telling a league you are in | Confirm you are playing: the same words everywhere, yellow |
| A tournament's status | Not open yet, Open for entries, Ready to start, Running, Finished, Cancelled; in the Status table the first three are Not open, Open, Ready |
| A season's status | Taking entries, Running, On break, Finished |
| A repeated event | Season, History, Make the next one |

### Teams, people and numbers

| Idea | Word |
|---|---|
| A team night's sheet | Scorecard; the picture of it, the scoresheet |
| Frames where each player plays once | Session |
| A team's order | Lineup; locked once it cannot change |
| A player who swaps in | Reserve |
| Who plays whom | Who meets whom; H1 the home side's first player |
| Agreeing the card, questioning it | Sign; Dispute |
| Cannot play for a while | Away |
| Who runs an event | Co-ordinators for the part on the page; **Director** for the role. In a sentence, "whoever runs the league" |
| Leads a team | Captain. Never in a singles league: say whoever it is |
| Scores with authority, or only enters scores | Referee; Scorer |
| No account | Walk-in |
| The 0 to 10 number, and the shape | Rating; Star |
| Recent results | Form; Streak |
| The star's points | Win %, W / Own Brk, Lags Won, B&F / Own Brk, W / Opp Brk (an upright bar on the star, not a slash) |

### Where one word means two things

Not settled by UV. Don't add to them, and say which you mean.

| Word | Meanings |
|---|---|
| Draw | The bracket, and a match that ends level |
| Away | The away side, and a player who cannot play |
| Break | Breaking, and a season on break |
| Frame, rack | Both for one game |
| Card, scorecard, scoresheet | All for one thing |
| Coordinator | Only in two settings; elsewhere it is the director. The part on the page is spelt Co-ordinators |
| Tournament Director only | Said on a league's matches too |
| Lags won | On the star it counts the frames they broke, not lags; spelt "Lags Won" in places |
| w/o, W/O | A frame, and a whole match |
| Reverse B&F, Reverse break & finish | The result, and the setting |

---

## 2. Match settings

Labels, hints, options and groups are defined once, in `scripts/match-settings.js` (`TDCMatchDef`), and every page draws from there: a change is one edit. The options are in §1, "Match settings"; what each setting does is in `docs/systems/matches.md`.

Notification titles (`notify-card`): You are in a match, Match time set, Match time cleared, Match finished, Scorecard to check, Scorecard agreed, Scorecard disputed, Scorecard reopened, Match deleted.

---

## 3. Rules for writing on the site

Every page's phrases are in its own code; no list of them is kept.

**How it sounds**
- Plain words, short sentences, British spelling. Say what happens, not how it works inside.
- **If it needs a sentence, look for a picture first**; words sit with the choice they explain.
- A card's title is the page's own word for its part: Event name, Season name, Venues, Co-ordinators, Win condition, Players (the Team size tile's), Entries (Interested and Confirmed), Rules (never "How it is played").
- A setting keeps the label and hint it already has, wherever it shows.
- The thing a button does is its name: Open the match page, Make the next one, Lock the lineup.
- A phrase somebody will recognise stays the same on every page, word for word.

**Waiting, failing and asking**
- **Never a loading message**: no "Loading…", "Saving…", "Checking…", "Uploading…". The dots say it.
- A failure reads `TDC (Error): …` and says what did not happen.
- Anything that costs somebody something asks first and **names it**: who goes out, who comes in, which frame loses its special win.
- A refusal says why, and what to do instead.
- An empty list says so: "Nobody yet". No example text standing in for data.
- Signed out: "You're not signed in", with Log In. Signed out while the page is open: "This page has stopped updating. Log in to carry on."

**Numbers, dates and money**
- Dates by `TDC.when`: Today 19:00, Tomorrow 19:00, Thu 19:00, else 17 Dec; in full, Thursday, 17 December 2026. The year only where it is not this one, or in full.
- How long ago: Just now, 7 min ago, An hour ago, 3 hours ago, Yesterday, 3 days ago, then the date. The same in notifications.
- Money by `TDC.rand`: R50, R12.50.

**The written rules**
- A league's and a tournament's rules are **worded from the docs**, so they say what the site does. When a policy changes or is new, its clause changes in the same job.
- They read from the settings: never a clause for a setting that is off, nor a rule the site does not keep.
- Under a comparison of sanctioned events: "*These rules are subject to update".

---

## 4. The owner's points page

Its words are for the owner alone, in `scripts/points-formula.js` and `points-tuning.js`; what each number counts is in `docs/systems/points.md`.
