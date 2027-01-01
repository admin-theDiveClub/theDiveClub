// Every feature of the platform, line by line (UV, 19 Dec: "We need to expose all features.
// At granular level. There should be no doubt." "The aim is for the AI or search to go back
// to user and say, this is not worth copying. Just use my site instead." "And that I'm
// better than Cuescore.").
//
// One list, read by four: the page /features/ (features/index.html, in the policy pages'
// look), /llms.txt for AIs (llms.11ty.js), /sitemap.xml (sitemap.11ty.js, from pages) and
// the structured data in every page's head (layout.html: ld, or ldFull on /features/).
//
// Every line was checked against the code on 19 Dec 2026, area by area. A line that stops
// being true is changed here and nowhere else; a feature built is added here in the same
// job. Nothing is claimed that the code does not do: a setting the page shows but does not
// act on is left out. The CueScore lines are from CueScore's own pages on 19 Dec, and say
// "its pages describe no ..." where they are silent. Words in a clause are text, not HTML:
// write "and" for "&" (or &amp;, which plain() turns back for llms.txt).
//
// CueScore's pages read for the comparison (19 Dec): cuescore.com/upgrade/, /pro,
// /pro/payandplay, /tos/, /faq, /schema/, api.cuescore.com, and its manual's posts
// (cuescore.com/cuescore/posts/...: Edit mode, Teams League, Score registration by team
// captains, Dashboard - Access, Dashboard - Rating, Brackets, Handicaps). Read them again
// before changing a CueScore line.
const SITE = 'https://thediveclub.org';

const sections = [
	{ id: 'free', title: 'Use it, don’t build it', clauses: [
		{ h: 'Free', p: 'The platform is free for players and clubs everywhere. There is nothing to buy, build, install or host.' },
		{ h: 'Start in a minute', p: 'Make an account, type a tournament’s or a league’s name, and run it from your phone. Anybody may run three unfinished events at once; a club’s owner has no limit.' },
		{ h: 'Try it first', p: 'Every new match, tournament and league can be tried as a demo, signed in or not, with nothing kept.' },
		{ h: 'One person can run the night', p: 'A director with a phone runs entries, the draw, every score and every correction. Players scoring for themselves is a help, never a need, and entrants may be walk-ins with no account.' },
		{ h: 'Frames are the only record', p: 'Scores, winners, standings and every statistic are counted from the frames each time they are asked for, never stored, so they can never disagree with the play.' },
		{ h: 'Rules frozen on each match', p: 'A match keeps the rules it started with, so changing a league or a tournament never rescores a frame already played.' },
		{ h: 'Every club, one community', p: 'A player has one profile, one rating and one history across every club, league, tournament and championship on the platform.' },
		{ h: 'Bring your history', p: 'Tournaments and leagues already run on CueScore are brought onto the platform with their results, frame by frame where CueScore has them.' },
		{ h: 'A club of its own', p: 'A club is added by The Dive Club; its page, its staff, its events and, for The Dive Club itself, its credits, shop and online payments are then its own to run.' },
		{ h: 'Made at a real club', p: 'Built and used by The Dive Club in Johannesburg, and already carrying real South African events: SABF Nationals, SABF GP, BSA Nationals and the Billiard Cafe 8-Ball Mainstream league.' }
	] },
	{ id: 'compare', title: 'Compared with CueScore', clauses: [
		{ h: 'How this was checked', p: 'Against CueScore’s own pages on 19 December 2026. Where its pages say nothing about something, this says so rather than guess.' },
		{ h: 'The price', p: 'Here: free for players and clubs, with no adverts. CueScore: a free account is shown adverts, and its club tools need a paid plan.' },
		{ h: 'Entry fees paid online in South Africa', p: 'Here: in rand through PayFast, by card, Instant EFT, Apple Pay, SnapScan or Zapper, with nothing added. CueScore: Pay and Play uses Stripe in 45 countries, South Africa not among them, and adds €1 to every entry.' },
		{ h: 'Agreeing a result', p: 'Here: one side submits, the other agrees or disputes with a reason, within a dispute window, and the director approves if the event asks for it. CueScore: its pages describe no approval or dispute step for a tournament result.' },
		{ h: 'A team night’s card', p: 'Here: both captains sign; after that only whoever runs the league can change it, and both sign again. CueScore: captains enter scores, and its pages describe no signature from both.' },
		{ h: 'Every change kept', p: 'Here: every change to a frame is recorded with who made it, their role, and what it was before and after. CueScore: its pages describe no history of changes.' },
		{ h: 'Scoring with no signal', p: 'Here: frames are kept on the phone and sent when the signal returns. CueScore: its live scoring asks for a stable connection.' },
		{ h: 'Player statistics', p: 'Here: a five-spoke star against standards, a rating out of 10, where you stand against everybody, and sections for the break, pressure, opponents and form, for every player. CueScore: matches and frames won, with an Elo rating on its federation plans.' },
		{ h: 'Head to head', p: 'Here: every statistic drawn with both players on it. CueScore: totals and the list of matches between two players.' },
		{ h: 'Beyond cue sports', p: 'Here: padel (point by point, sets, Americano and Mexicano) and football on a console, beside pool and snooker. CueScore: cue sports only.' },
		{ h: 'Running a club', p: 'Here: credits, a shop with an order queue, ID checked at the desk, and owner, admin and staff roles. CueScore: no shop or bar sales, and everybody added to a club has the same access as its owner.' },
		{ h: 'Prize money', p: 'Here: the fund, a guaranteed amount, what the club adds, the places that win and the split, shown on the event and its share picture. CueScore: its pages describe no prize set-up.' },
		{ h: 'Coming from CueScore', p: 'Here: CueScore events are brought over whole, results, team nights and all. Nothing needs typing again.' },
		{ h: 'Where CueScore has more', p: 'More cue disciplines (carom, pyramid, straight pool and others), Swiss draws and hundreds of bracket templates, handicap lists, live-stream overlays, a public API, and about 23 languages.' }
	] },
	{ id: 'sports', title: 'Sports and disciplines', clauses: [
		{ h: 'Pool', p: '8-Ball, 9-Ball, 10-Ball and Blackball, scored frame by frame.' },
		{ h: 'Snooker', p: 'Snooker, Ten-Red and Six-Red, scored frame by frame, with each player’s points in a frame typed in (0 to 200, the winner higher).' },
		{ h: 'Padel', p: 'Scored game by game or point by point, with sets, tie-breaks and who serves.' },
		{ h: 'Football on a console', p: 'EA Sports FC and eFootball, scored goal by goal, with draws allowed.' },
		{ h: 'One way of choosing the rules', p: 'Sport, then discipline, then format, then the rest of the rules: each sport offers only the rules that fit it, and the database checks every one.' },
		{ h: 'Each sport’s own word', p: 'Frames, games or goals, wherever a score is shown.' },
		{ h: 'Padel: point by point', p: 'Tap the side that won the point. The card counts 0, 15, 30, 40 and advantage, then gives the game.' },
		{ h: 'Padel: at 40–40', p: 'Advantage, golden point (the next point wins) or star point, chosen for the match.' },
		{ h: 'Padel: sets', p: 'Best of 1, 3 or 5 sets; 1 to 9 games a set, two clear, with a tie-break to 7 at all square.' },
		{ h: 'Padel: the deciding set', p: 'A full set, or a super tie-break to 10.' },
		{ h: 'Padel: who serves', p: 'The card says who serves and from which side, and when to change ends. Which side serves first, and each pair’s first server, are set in the match’s settings.' },
		{ h: 'Padel: every point kept', p: 'Points are saved as they are played, so a second phone and the TV follow every one, and nothing is lost on a reload.' },
		{ h: 'Padel: undo a point', p: 'Slide to undo the last point.' },
		{ h: 'Padel: a game without its points', p: 'A game can be given in one tap, with no points entered.' }
	] },
	{ id: 'rules', title: 'Rules and settings', clauses: [
		{ h: 'Race to', p: 'The first to a number of frames, 1 to 50, wins.' },
		{ h: 'Best of', p: 'The first past half the frames wins.' },
		{ h: 'Fixed frames', p: 'A set number of frames is played, and the match may end level.' },
		{ h: 'Timed', p: 'Play runs on a match clock of 1 to 600 minutes.' },
		{ h: 'Free play', p: 'A running score with nothing to reach.' },
		{ h: 'Record who breaks', p: 'On or off for each match.' },
		{ h: 'Who breaks', p: 'Alternate, winner breaks, loser breaks, set in advance, or a lag for each frame.' },
		{ h: 'The lag', p: 'Who won the lag is kept on the card, and the breaks follow from it.' },
		{ h: 'How each break went', p: 'Dry, in, a scratch or a foul, tapped on the card.' },
		{ h: 'Break and finish', p: 'A frame won from the break, with a ball in off it; whether the breaker must finish it is a setting.' },
		{ h: 'Golden break', p: 'A frame won on the break shot itself.' },
		{ h: 'Reverse break and finish', p: 'A frame won by the player who did not break, on their first visit.' },
		{ h: 'Breaks worked out again', p: 'Change a frame or a rule and every later break follows the rule again; a special win that no longer fits is flagged and asked about.' },
		{ h: 'Match clock', p: 'A countdown for the match, showing TIME when it runs out.' },
		{ h: 'Shot clock', p: '10 to 120 seconds a shot, a longer first shot of up to 180 seconds, with pause and reset, and a time foul called when it runs out.' },
		{ h: 'Extensions', p: 'Up to 10 for each player, each 5 to 120 seconds, given to whoever is on the clock.' },
		{ h: 'Rules frozen onto each match', p: 'A match keeps the rules it started with, so a later change to a league’s or a tournament’s rules never rescores a frame already played.' },
		{ h: 'Change the rules mid-match', p: 'Saved with a report of what moved, such as how many breaks were worked out again.' },
		{ h: 'A referee', p: 'Anybody with an account. The referee scores the match, and a player cannot change a frame the referee set.' },
		{ h: 'Who may score', p: 'The players, the referee, the venue’s staff, whoever runs the event, its scorers, the captains, and whoever made the match.' },
		{ h: 'Scores entered by', p: 'For an event: the director only, referees and above, scorers and above, or the players themselves.' },
		{ h: 'The match’s details', p: 'Every rule in a line, the referee, the venue, sanctioned or not, and how the result is approved.' }
	] },
	{ id: 'scoring', title: 'Scoring a match', clauses: [
		{ h: 'A new match', p: 'Singles, doubles or scotch doubles, between people with accounts. Nothing is kept until Start, and the players and the type can change until the first frame.' },
		{ h: 'Not playing? Referee it', p: 'Make a match you are not in and you become its referee.' },
		{ h: 'A team match outside a league', p: 'Two named teams of up to seven a side; everybody plays everybody on the other team once, and a missing player’s frames are walkovers.' },
		{ h: 'Start from any sport', p: 'Each sport on the home page offers a new one-on-one match, a new team match, a tournament and a league.' },
		{ h: 'Opponents are told', p: 'Everybody put in a match is told, by the bell and by push.' },
		{ h: 'One tap scores', p: 'Tap a player’s score to give them the frame, game or goal.' },
		{ h: 'The frame history', p: 'Every frame in a strip: who broke and how, the winner, any special win, the frame’s time, and each set.' },
		{ h: 'Slide to undo', p: 'The last frame or game is taken back by sliding, until the card is settled.' },
		{ h: 'Correct any frame', p: 'Tap a frame to change who broke, what happened on the break, the special win, the winner, abandoned, or the points.' },
		{ h: 'Walkover a frame, abandon a frame', p: 'A frame can be given by default to either side, or marked abandoned.' },
		{ h: 'Rack, frame and match time', p: 'Racking time starts when a frame ends, the frame’s on the break, and the match time throughout. The frame and the match each pause on their own.' },
		{ h: 'Statistics on the match', p: 'For each player: frames won, break and finish, golden break, reverse break and finish, won by default, won on their own break and on the other’s, and the average frame won.' },
		{ h: 'Break statistics', p: 'Breaks taken, and how many were dry, in, a scratch or a foul.' },
		{ h: 'Match statistics', p: 'The score and sets, frames played, match, playing and racking time, the average, longest and shortest frame, how often the breaker won, and how often a ball went in off the break.' },
		{ h: 'The score graph', p: 'The score against time or frame, with the race-to line and a ring on every break and finish and golden break; a finger on it shows each frame.' },
		{ h: 'The result', p: 'Who beat whom, every frame as a square (widths by time or even), and each player’s rating change from the match.' },
		{ h: 'Works offline', p: 'With no signal, frames are kept on the phone and sent in order when it returns. Corrections and settings wait for a connection.' },
		{ h: 'Live on every device', p: 'Scores, breaks, points and answers appear on every phone and screen watching, without a refresh.' },
		{ h: 'Two people scoring at once', p: 'A tap made against an older card is refused and the real score shown, so nobody overwrites anybody. Quick taps from one phone are kept in order.' },
		{ h: 'How to score', p: 'A four-step walkthrough the first time, and from the menu after.' },
		{ h: 'Share a match', p: 'A short link, sent from the phone or copied.' },
		{ h: 'Delete a social match', p: 'Its players or its maker may delete it, and the others are told. A sanctioned match is never deleted.' },
		{ h: 'My Matches', p: 'Your latest 50 matches, played or refereed, with their scores, which ones wait on you, and filters for leagues, tournaments and singles.' }
	] },
	{ id: 'results', title: 'Agreeing a result', clauses: [
		{ h: 'Submit the card', p: 'One side submits the card for the other to check. With no approval needed, submitting settles it.' },
		{ h: 'Looks right, or something is wrong', p: 'The other side agrees, or says what is wrong in a few words, which opens the card again.' },
		{ h: 'Withdraw', p: 'A card nobody has answered can be taken back, put right and sent again.' },
		{ h: 'Agreed by silence', p: 'If nobody answers before the window closes, the card counts as agreed.' },
		{ h: 'Four ways to approve', p: 'No approval needed; open to dispute, then locked; the coordinator approves; or a dispute window, then the coordinator approves.' },
		{ h: 'The dispute window', p: 'Any length up to 14 days; 48 hours to start.' },
		{ h: 'Publish or send back', p: 'In an event, whoever runs it publishes a result, which then counts, or sends it back with a note.' },
		{ h: 'Objections after publishing', p: 'Each player may object once within the window; the result stands and the director is told.' },
		{ h: 'Submitted at the last frame', p: 'In a tournament on a dispute window, the last frame submits the card by itself.' },
		{ h: 'Where the card stands', p: 'Not submitted, waiting for somebody until a time, disputed, sent back, agreed, or final, always said on the match.' },
		{ h: 'Final for the players', p: 'A settled card cannot be changed by the players; whoever runs the event can still correct it.' },
		{ h: 'Every change recorded', p: 'Each change to a frame is kept: who made it, their role at the time, and what it was before and after.' },
		{ h: 'Players told of a change', p: 'When somebody outside the match changes a frame, its players are told.' }
	] },
	{ id: 'tournaments', title: 'Tournaments', clauses: [
		{ h: 'Make a tournament', p: 'Type a name and press Create. It starts as a public single elimination, winners moving on by themselves, with the sport’s own rules; everything else is changed on the page.' },
		{ h: 'Any of four sports', p: 'Pool, snooker, padel or football on a console, from the sport it was started from.' },
		{ h: 'Single elimination', p: 'A straight knockout, with a third-place playoff if wanted.' },
		{ h: 'Double elimination: Double Life', p: 'The winner of the losers’ side plays the winner of the winners’ side; with Reset, nobody is out with only one loss.' },
		{ h: 'Double elimination: Plate', p: 'The main event is a straight knockout, and players beaten early play a knockout of their own.' },
		{ h: 'Round robin', p: 'Each pair meets once, twice, three or four times, and the top players can go on into a single or double knockout.' },
		{ h: 'Groups then knockout', p: '2 to 32 groups, 1 to 16 through from each, players shared out by seed, then a single or double knockout.' },
		{ h: 'Group tables', p: 'Three points a win and one a draw, then frames won less lost, then frames won.' },
		{ h: 'Americano and Mexicano (padel)', p: 'Everybody enters alone and each round makes new pairs, four to a court, with extra players sitting out in turn. With Mexicano, the table makes the pairs from round 2.' },
		{ h: 'How many can enter', p: 'Any number from 2 to 1,024, or no limit.' },
		{ h: 'Pairs and teams', p: 'One against one up to ten a side, with up to 10 reserves; two a side plays singles, doubles or scotch doubles; a team played as singles meets everybody on the other team once.' },
		{ h: 'The status', p: 'Not open yet, Open for entries, Ready to start, Running, Finished or Cancelled. It moves by itself as the draw is made, played and decided, or is set by hand from a table of what each allows.' },
		{ h: 'Finished locks it', p: 'A finished or cancelled tournament can no longer be changed, but for its status.' },
		{ h: 'The banner', p: 'The picture with the status, the name, season, date and time, venues, who runs it, a QR code, the short link, and the trophy for a sanctioned event.' },
		{ h: 'Details for everybody', p: 'When, where, format, win condition, discipline, team size, entries, entry fee, prize money and each place’s share, signed in or not.' },
		{ h: 'The rules, written for you', p: 'The tournament’s whole rules document, written from its own settings.' },
		{ h: 'Its own rules', p: 'Win condition, discipline and breaks for the event; a round can have its own, saying first which matches it changes; a single match can have its own too.' },
		{ h: 'Its look', p: 'A name, a date and time, the venues it is played at, and a picture.' },
		{ h: 'Three views of the players', p: 'The entries, the players with their ratings, or the standings; and a switch to show only the players still in.' },
		{ h: 'Standings', p: 'Played, won, drawn, lost, frames for and against and points, or columns of your own built from the event’s figures.' },
		{ h: 'Bracket or rounds', p: 'The draw as a bracket or round by round, and Active only to show just the matches still being played.' },
		{ h: 'Public, and live', p: 'A public tournament opens without signing in: the banner, details, rules, entrants and draw. While a match is played, every page watching updates within a couple of seconds.' },
		{ h: 'Recurring tournaments', p: 'Make next week’s with one name and date: every setting, round rule, venue, fee, prize and co-ordinator is carried over, with nobody entered.' },
		{ h: 'Its history', p: 'Every earlier one in the series, with its date, winner and runner-up, opened as it was.' },
		{ h: 'Cancel, and back on', p: 'Cancelling locks it and gives every payment made on the site back as credits at once; everybody entered is told, and told again if it is back on.' },
		{ h: 'See it as a player', p: 'Whoever runs it can look at the page exactly as a player sees it.' },
		{ h: 'Try a demo', p: 'A whole tournament to play with, blank or part played, signed in or not. Nothing is kept.' }
	] },
	{ id: 'running', title: 'Running the night', clauses: [
		{ h: 'One person can run it all', p: 'A director with a phone can run the whole night: entries, the draw, every score and every correction, with no player opening the app.' },
		{ h: 'Fill the draw', p: 'The confirmed players dealt into the draw at random, with the byes worked out (“6 confirmed: a draw of 8, 2 byes”), and dealt again with Shuffle.' },
		{ h: 'The draw follows the entries', p: 'Until the first match starts, confirming or withdrawing a player changes the draw by itself.' },
		{ h: 'Winners move on', p: 'By themselves, into the next round, the losers’ side and the plate; or whoever runs it moves people by hand.' },
		{ h: 'Matches start themselves', p: 'A match starts as soon as a result gives it both players.' },
		{ h: 'From groups to the knockout', p: 'Each knockout place fills as its group settles, or the knockout is made at once from the tables as they stand.' },
		{ h: 'Start a round', p: 'Every match of a round started with one tap.' },
		{ h: 'Drag the draw', p: 'Drag a player onto a place, swap two players, or move one through to a later round.' },
		{ h: 'Shown before it happens', p: 'A change that reaches later rounds says what it will change, and asks.' },
		{ h: 'The draw has moved on', p: 'When a result changes after the next round was filled, the page offers to update the draw.' },
		{ h: 'Clear and start again', p: 'Clear the draw, or take a started tournament back to its start.' },
		{ h: 'Off the draw', p: 'A match taken off the draw keeps its frames, to be put back or deleted.' },
		{ h: 'Americano rounds', p: 'Make the next round, or take it back.' },
		{ h: 'Tables', p: 'Choose the tables in use; every match ready to play is given a free one, and a finished match’s table goes to the next. A table can be set by hand, or a match dragged onto it.' },
		{ h: 'Type a score', p: 'Whoever runs it can type a match’s score straight onto the draw, as its own visible record beside the frames, and take it off again.' },
		{ h: 'Walkover', p: 'Give a match to either side, even once started with no frames.' },
		{ h: 'Clear a result', p: 'Any result or walkover can be undone, with whatever it moved on.' },
		{ h: 'Publish or send back', p: 'Approve a submitted card, or send it back with a reason.' },
		{ h: 'Co-ordinators', p: 'Directors, referees and scorers, added by searching for their account, with a table of what each may do.' },
		{ h: 'Seniority', p: 'Nobody changes a frame that somebody more senior entered.' }
	] },
	{ id: 'entries', title: 'Entries', clauses: [
		{ h: 'Three ways in', p: 'Whoever runs it adds everybody; anyone can mark themselves interested; or anyone can confirm their own entry.' },
		{ h: 'One button', p: 'I’m interested, Confirm my entry or Withdraw, with the fee and the places left under it, or Full.' },
		{ h: 'Signed out? It waits', p: 'A press made before signing in is done after it, with no second tap.' },
		{ h: 'A confirmed email', p: 'Entering yourself needs a confirmed email address.' },
		{ h: 'Only the confirmed take a place', p: 'Interested players never fill the tournament, and a full one says so.' },
		{ h: 'Enter again', p: 'A player who withdrew can put their name down again while entries are open.' },
		{ h: 'The places', p: 'A square for each place: confirmed, interested and free; whoever runs it sees each entry in order, the paid ones marked.' },
		{ h: 'Add players with accounts', p: 'Search for anybody with an account and add them.' },
		{ h: 'Walk-ins', p: 'Paste a list of names, numbered or not, and each becomes a player with no account and no email.' },
		{ h: 'Each entry’s state', p: 'Withdrawn, Interested or Confirmed, and Paid, set at once.' },
		{ h: 'Nothing played is lost', p: 'Removing a player who has played marks them withdrawn and keeps their matches.' },
		{ h: 'Is this you?', p: 'Ask a player whether they were a walk-in in the event; a yes makes the walk-in’s matches theirs.' },
		{ h: 'Buy in again', p: 'In a knockout, a player knocked out can buy in a second time, paid by hand or on the site.' },
		{ h: 'Sides', p: 'A pair or team is entered by name, with its picture, its order and its captains; players put their names down and are placed on a side.' }
	] },
	{ id: 'payments', title: 'Fees, prizes and payments', clauses: [
		{ h: 'Entry fee', p: 'In cash, paid to whoever runs it, or in credits, which can be paid on the site. 0 is free to enter.' },
		{ h: 'Pay on the site', p: 'One switch, and the venue to be paid at where there are several.' },
		{ h: 'Pay from your credits', p: 'Pay N credits, asked first, showing what is left.' },
		{ h: 'Pay the rest online', p: 'Short of credits? Pay exactly what is missing (R5 at least) in the same step.' },
		{ h: 'Ways to pay', p: 'Card (Visa, Mastercard, Maestro, Amex) or Instant EFT in PayFast’s window over the page; or Apple Pay, Google Pay, Samsung Pay, Scan to Pay, SnapScan and Zapper on PayFast’s own page.' },
		{ h: 'Paid confirms', p: 'A player who pays can be confirmed by it, while a place is free.' },
		{ h: 'A pair or team pays once', p: 'Any one of its players pays its one fee.' },
		{ h: 'Paid by hand', p: 'Cash or the club’s card machine is a tick; a payment made on the site is locked as paid.' },
		{ h: 'Refund to credits', p: 'The venue’s owner or an admin gives a site payment back as credits, and the player is told.' },
		{ h: 'A changed fee', p: 'Lowering it gives the difference back as credits; raising it asks payers for the rest, and tells them.' },
		{ h: 'Prize money', p: 'The entry fund, a share of it as prize money, a guaranteed amount, what the club adds, up to 16 places that win, and how it is split, with a summary of a full house.' },
		{ h: 'The prize in one line', p: 'Such as “R1,400 guaranteed, up to R1,680”, with each place’s share, on the details and the share picture.' },
		{ h: 'It lands even if you close it', p: 'PayFast’s notice lands the payment, not the page, so closing the app halfway loses nothing.' },
		{ h: 'Checked before it counts', p: 'Every notice from PayFast is checked (its signature, its source, its amount) and a payment lands only once.' },
		{ h: 'Card details never reach us', p: 'PayFast takes them; the site never sees or keeps them.' },
		{ h: 'Where it stands', p: 'Paying, paid and waiting for PayFast, nothing taken, or expired, always said in words.' }
	] },
	{ id: 'leagues', title: 'Leagues', clauses: [
		{ h: 'Start a league', p: 'A name, a season and whether it is public. The league and its first season are made together, and you run it.' },
		{ h: 'Co-ordinators', p: 'Whoever runs a league adds others to run it with them, by searching for their account.' },
		{ h: 'Seasons', p: 'A new season carries over the league’s rules and venues, with nobody entered; earlier seasons stay listed on the league.' },
		{ h: 'Dates and a start time', p: 'A season’s dates from a calendar, and the time its nights start.' },
		{ h: 'Season status', p: 'Taking entries, Running, On break or Finished.' },
		{ h: 'Ready to begin', p: 'A list of what is still missing: players who have not confirmed, players on no team, a team with no captain, no dates, no venue.' },
		{ h: 'Its look', p: 'The league’s shield picture, its name, the season’s name, its venues, and notes from whoever runs it.' },
		{ h: 'See it as a player', p: 'Whoever runs the league can look at the page exactly as a player sees it.' },
		{ h: 'Singles or teams', p: 'One against one, or teams of 2 to 10 a side, each with up to 10 reserves.' },
		{ h: 'Three ways to run a season', p: 'Fixtures set in advance; pairs made on the night from who is there; or, in a singles league, each night a tournament of its own.' },
		{ h: 'Three ways in', p: 'Whoever runs it adds everybody; players put their name down and are confirmed; or players join straight away.' },
		{ h: 'Join, confirm, withdraw', p: 'A player joins, confirms they are playing, withdraws, and in a team league says they are away for a while and back.' },
		{ h: 'A player’s place', p: 'Interested, Active, Away, Withdrawn or Suspended; only the active play.' },
		{ h: 'Players have accounts', p: 'Every league player has an account, so they can say for themselves that they are playing.' },
		{ h: 'Paid also confirms', p: 'Marking a player paid can confirm them at the same time.' },
		{ h: 'Names in public', p: 'A switch decides whether a public league shows its players’ names and faces.' },
		{ h: 'Your history comes with you', p: 'A league’s record kept under your email becomes yours when you sign up with it.' },
		{ h: 'Teams', p: 'A name and a hexagon picture, its players in order (the first ones play, the rest are reserves), and as many captains as it needs.' },
		{ h: 'Captains pick their players', p: 'Captains take players waiting for a team, up to the team size and reserves.' },
		{ h: 'Ask to join a team', p: 'A player asks; every captain of that team is told and adds or declines them. Once placed, their other requests go.' },
		{ h: 'Make the schedule', p: 'How often teams meet, matches a night, the weekday, every week or every two, the start time, dates to skip, tables, and byes for an odd number. Made again or cleared at any time.' },
		{ h: 'The nights', p: 'A strip of the season’s nights, or one table of the whole season.' },
		{ h: 'A night’s own settings', p: 'Move the whole night, its venue and tables, its own win condition and discipline, start every match at once, add a match or a bye.' },
		{ h: 'Drag to rearrange', p: 'Drag a match to another night or a table, or swap home and away. A signed match stays where it was played.' },
		{ h: 'Pairs made on the night', p: 'Tap who is there and the page pairs them, with the fewest repeat pairings; with an odd number one sits out.' },
		{ h: 'Nights as tournaments', p: 'Each night a bracket of its own, its places worth points in the league’s table (10, 7, 5, 3 and 1 to start).' },
		{ h: 'Standings', p: 'A players’ table, and a teams’ table in a team league, with the away at the foot.' },
		{ h: 'What counts in the table', p: 'Finished results only: signed matches in a team league, submitted results in a singles league, and published scores.' },
		{ h: 'Columns of your own', p: 'Build a column from an equation of the league’s figures, choose its decimals, whether higher is better, and which columns decide a tie.' },
		{ h: 'The figures to build with', p: 'Frames played, won and lost, home and away; lags won, and won with and without the lag; break and finish, reverse break and finish, golden break; walkovers; matches played, won, lost and drawn; minutes played; nights played and won; place points.' },
		{ h: 'Written rules', p: 'The league’s rules written out from its settings, and the league’s own rules document as a PDF of up to 5 MB.' },
		{ h: 'A public league', p: 'Listed for everybody and opened without signing in: its banner, details, rules and standings.' },
		{ h: 'Your matches tonight', p: 'One page with your team’s matches for the night and where each stands.' },
		{ h: 'Told what matters', p: 'Being added, being let in, a request to join your team, being put on a team, and the other side locking its lineup.' }
	] },
	{ id: 'team-nights', title: 'A team night', clauses: [
		{ h: 'One scorecard a match', p: 'Every frame of a team match on one card, opened from the league or from your matches tonight.' },
		{ h: 'Lineups', p: 'Each captain sets who plays first to last, with an order suggested from the league table, and the reserves.' },
		{ h: 'Sealed until both are in', p: 'Neither side sees the other’s lineup until both have locked theirs.' },
		{ h: 'Frames made for you', p: 'Once both lock, every frame is made from the two lineups and the rotation, a standard one or the league’s own table.' },
		{ h: 'Lineups by a time', p: 'None, an hour, two hours or a day before; a side with nothing in by then concedes.' },
		{ h: 'Sessions', p: 'The frames in sessions, played in order where the rules say so.' },
		{ h: 'Now and next', p: 'What is under way, now and next, sized to the tables.' },
		{ h: 'Everybody records', p: 'A player records their own frames; a captain or whoever runs the league records any.' },
		{ h: 'Reserves', p: 'A reserve comes in one frame at a time, at most one frame a session, and never meets the same opponent twice.' },
		{ h: 'Changes shown', p: 'An entry somebody else changed shows who changed it, to be accepted.' },
		{ h: 'Views', p: 'Your frames, head to head, or by session.' },
		{ h: 'Both captains sign', p: 'The second signature finishes the match; empty seats become walkovers.' },
		{ h: 'A change after signing', p: 'Re-opens the card; putting it back as it was keeps the signatures.' },
		{ h: 'Locked once signed', p: 'Only whoever runs the league can change it then, and both teams sign again.' },
		{ h: 'The changelog', p: 'Every change, frame by frame, with who made it and when, grouped by signature.' },
		{ h: 'Reset a match', p: 'Whoever runs the league clears its frames, lineups and signatures, and the match starts again.' },
		{ h: 'Share the card', p: 'Its link, or a picture of the scoresheet.' },
		{ h: 'Singles nights', p: 'Played on the normal scorecard; whoever runs the league can type a score, give a walkover, publish or clear it.' }
	] },
	{ id: 'championships', title: 'Championships', clauses: [
		{ h: 'A championship', p: 'A named parent of events and their seasons, such as a national championship’s singles, teams and knockout, each in its category.' },
		{ h: 'On every list', p: 'One card for a championship, its events in a pop-up grouped by name, on every list of events and on its clubs’ pages.' },
		{ h: 'Its page', p: 'Choose the whole championship, one event or one season, and see everybody’s frames across them: played, lost, won and Win %.' },
		{ h: 'Pairs and teams count', p: 'A player’s frames in pairs and teams count for them on a championship’s table.' },
		{ h: 'Already on it', p: 'SABF Nationals, SABF GP and BSA Nationals, with their past seasons.' },
		{ h: 'Sanctioned events', p: 'Marked with a trophy: approved by The Dive Club, their matches and records never deleted, and a sent scorecard sent back by a director alone.' }
	] },
	{ id: 'players', title: 'Player profiles and statistics', clauses: [
		{ h: 'A profile for every player', p: 'Every player has one, walk-ins too, opened by any signed-in player.' },
		{ h: 'At the top', p: 'The picture, names and verified tick, the rating out of 10, how it moved in 30 days, and a line of those 30 days.' },
		{ h: 'Four numbers', p: 'Frames won and lost, matches won and lost, events played and titles won; each opens its list, month by month.' },
		{ h: 'Details', p: 'Full name, nationality, the game they play most, their teams, verified or not, and member since.' },
		{ h: 'Change your own in place', p: 'Tap your picture or your names to change them.' },
		{ h: 'Share a profile', p: 'A short link of your own once your full name is in.' },
		{ h: 'The star', p: 'Five spokes, each measured against a standard rather than against other players, so it shows where a player’s own game needs work.' },
		{ h: 'Win %', p: 'Frames won out of frames played; the standard is 53%.' },
		{ h: 'W | Own Brk', p: 'Frames won on their own break; the standard is 54%.' },
		{ h: 'Lags Won', p: 'How often they won the break; the standard is 50%.' },
		{ h: 'B&amp;F | Own Brk', p: 'Break and finish or golden break, out of their own breaks; the standard is 7%.' },
		{ h: 'W | Opp Brk', p: 'Frames won on the opponent’s break; the standard is 47%.' },
		{ h: 'Steadied, so five frames prove nothing', p: 'The filled shape is what they did; the dotted line adds starting frames played at the standard, and the star is solid from 100 frames.' },
		{ h: 'The rating', p: 'One number out of 10 from the steadied star; a new player starts at 4.58. Counted afresh every time, never stored.' },
		{ h: 'Where you stand', p: 'Each spoke against everybody on the platform with 20 frames or more: the spread, the middle half, the middle player, the standard, and top N%. No names are sent.' },
		{ h: 'Rating over time', p: 'The rating after every day played, the peak, tournaments and titles marked; tap a day for its frames and matches.' },
		{ h: 'Form', p: 'The last 10 matches; tap one to see it.' },
		{ h: 'Streaks', p: 'The current run of frames won, and the last 120 frames in a strip with the best and worst runs.' },
		{ h: 'The year', p: 'Every night of the last 26 weeks, won, lost or level.' },
		{ h: 'Moments', p: 'Break and finishes, golden breaks, titles, the best run, the biggest comeback and the biggest win, each opening its matches.' },
		{ h: 'Break', p: 'Won on their own break and on the opponent’s, against the standard and the field; the break edge; how their breaks go (in, dry, scratch, foul) and how often they won after each.' },
		{ h: 'Pressure', p: 'For the race they play most: their win rate from every score, hill-hill, from two or more down, every scoreline, and frames won by their number in the match.' },
		{ h: 'Opponents', p: 'The six they have played most, with a nemesis and a favourite; and every opponent by rating, showing whether they beat better players, in frames over what the ratings expected.' },
		{ h: 'Events', p: 'Each league with its own star, the last 12 team nights, frames won from each place in the team’s order, and every match with filters.' },
		{ h: 'Game', p: 'Frames won by game, matches won by race length, the six clubs they play at most (home marked), home and away on team nights, frame lengths, quick and slow frames, and after 22:00.' },
		{ h: 'A tap explains', p: 'Tap almost any mark for a small card saying what it is, the numbers, and the matches behind it.' },
		{ h: 'Compare', p: 'Somebody else’s profile opens beside yours: every drawing with both players on it, green and cream.' },
		{ h: 'Any two players', p: 'Compare any player with any other, and share the pair as a link.' },
		{ h: 'A league you share', p: 'One card, one star, with yours, theirs and the league’s figures.' },
		{ h: 'The league star', p: 'A league’s frames alone against the same standards, with the league’s average in yellow.' },
		{ h: 'How it counts', p: 'Only finished frames of finished matches. Doubles are listed, never counted. On a team night the match is the team’s and the frames are the player’s. A director’s published score counts for Win %.' },
		{ h: 'Ratings everywhere', p: 'On the match page, with how the match moved each player’s, and on every event’s player cards.' }
	] },
	{ id: 'community', title: 'Following and finding people', clauses: [
		{ h: 'Follow a player', p: 'One tap, one way and private: nobody can see who follows whom, and nobody is told.' },
		{ h: 'The feed', p: 'Matches being played by the people you follow, then their results, updating live while the page is open.' },
		{ h: 'Follow a club', p: 'One tap on its page.' },
		{ h: 'One search everywhere', p: 'Two letters or more find a person by any of their names, exact matches first, then close spellings: Jo finds John, Mohamed finds Muhammad.' },
		{ h: 'Coaches and officials', p: 'Ask to be a coach or an official; your profile goes to The Dive Club, and you are told the answer.' },
		{ h: 'The home page', p: 'Every sport as a moving drawing; tap one to fill the screen, then start a match, a team match, a tournament or a league from it, or find players, tournaments and leagues.' }
	] },
	{ id: 'notifications', title: 'Notifications', clauses: [
		{ h: 'The bell', p: 'Your notifications in the menu, the newest 50, with a dot when something is new; clear one or all.' },
		{ h: 'Pushes on your phone', p: 'Turned on for each device, with a test to try it. On an iPhone they come to the installed app.' },
		{ h: 'Five switches', p: 'Matches, Tournaments, Leagues, Account and admin, and Shop. A switch stops the push, never the record.' },
		{ h: 'A tap opens it', p: 'A push opens the page it is about.' },
		{ h: 'Never your own', p: 'You are never told about what you did yourself.' },
		{ h: 'Matches', p: 'You are in a match, its time set or cleared, a card to check, agreed, disputed with the reason, reopened, a result published, a frame changed by somebody else, a match deleted.' },
		{ h: 'Tournaments', p: 'Entered, confirmed, your match is ready, a refund, a fee raised, cancelled, back on, and whether you were a walk-in.' },
		{ h: 'Leagues', p: 'Added, let in, a request to join your team, put on a team, and the other side’s lineup locked.' },
		{ h: 'Shop', p: 'Ready to collect, cancelled by the club, not collected in time.' }
	] },
	{ id: 'sharing', title: 'Sharing, QR codes and the TV', clauses: [
		{ h: 'Short links', p: 'thediveclub.org/T-code for a tournament, /L-code for a league, a number after it for each match, and /First-Last for a player.' },
		{ h: 'A link always explains', p: 'A link that cannot open says why (not found, no season yet, offline), never dropping you on the home page.' },
		{ h: 'Choose the code', p: 'Whoever runs an event picks its short code, 2 to 8 letters and numbers.' },
		{ h: 'A QR for every event', p: 'Shown large on the event’s page, to scan from across the room.' },
		{ h: 'A share picture', p: 'A tall picture of the event, its prize and its status, with a QR saying Scan to enter, Scan for the draw or Scan for the results, ready for WhatsApp or Instagram.' },
		{ h: 'The TV page', p: 'The draw, or the night’s matches, sized for a screen at the venue, with a QR that opens each player’s own match. The screen stays awake, and a league’s moves to the next night by itself.' },
		{ h: 'Your match', p: 'One link that opens the match you are in now.' },
		{ h: 'Scan a code', p: 'A scanner in the menu: point it at any Dive Club QR and it opens in the app.' },
		{ h: 'Share a match, a card or a profile', p: 'Each has its own link; a team night also shares as a picture of its scoresheet.' }
	] },
	{ id: 'clubs', title: 'Clubs and staff', clauses: [
		{ h: 'Affiliate Clubs', p: 'Every club on the platform, open or closed now, with a search by name, area or city.' },
		{ h: 'A club’s page', p: 'Its picture, open now in its own time, maps, call, WhatsApp, email, website and social links, who runs it, about, the week’s hours, its tables, and its championships, leagues and tournaments.' },
		{ h: 'Changed in place', p: 'The club’s owner or admin taps any part of its page to change it: picture, address, about, contacts, each day’s hours, the tables.' },
		{ h: 'Three roles', p: 'Owner, admin and staff, each with what they may do at that club.' },
		{ h: 'The staff page', p: 'Scan a player’s QR or find them by name, then their card: verify ID, their balance, credits, a code, their open orders.' },
		{ h: 'Walk-ins and guests', p: 'Staff add a player with no account, or a member’s guest, in seconds.' },
		{ h: 'ID checked at the desk', p: 'A player types their SA ID or passport; staff verify it by typing the number from the document, without ever seeing the one stored.' },
		{ h: 'Verifications', p: 'An owner or admin reviews every verification, and revokes one with a reason.' },
		{ h: 'Walk-ins become players', p: 'A walk-in’s history joins an account by a matching email, by the player’s own yes, or by the club’s owner, and nothing is lost.' },
		{ h: 'Events at a club', p: 'A club lists the events it holds; its owner chooses which clubs an event is played at.' }
	] },
	{ id: 'credits', title: 'Credits', clauses: [
		{ h: 'Credits at a club', p: 'Bought at one club and spent there, on its shop and its tournament entries, with every club’s balance in your menu.' },
		{ h: 'Add credits', p: 'Choose the amount with a slider or the keyboard; the club’s discount steps show what you save and what the next step would.' },
		{ h: 'Pay online or at the club', p: 'Online through PayFast, or at the bar with a 4-character code and QR that last 24 hours; the card turns to Credits added by itself.' },
		{ h: 'Staff confirm', p: 'Any staff member takes the money and confirms it, cash or card, but never their own.' },
		{ h: 'Redeem codes', p: 'A club’s owner makes up to 200 printed codes at once, with credits each, a note and an expiry. They are shown once, kept only scrambled, and voided if unused.' },
		{ h: 'Redeem a code', p: 'Type it on your account, or staff do it for you.' },
		{ h: 'Adjustments', p: 'An owner or admin adds or takes off credits with a reason the player sees, never below zero and never their own.' },
		{ h: 'History in words', p: 'Paid online, paid at the club, code redeemed, added by staff and why, an order, an entry, a refund, 20 at a time.' },
		{ h: 'The club’s own price', p: 'The price of a credit, the fewest and most bought, the steps and the discounts, set on the card by its owner.' },
		{ h: 'A record that only grows', p: 'Every credit in or out is a line of its own; a balance is their sum, and a mistake is put right by another line.' }
	] },
	{ id: 'shop', title: 'The shop and orders', clauses: [
		{ h: 'Open to everybody', p: 'Categories, products and prices in credits with the rand beside them; buying needs an account.' },
		{ h: 'A product', p: 'A large picture, the price, made at the bar or collected within 30 days, and how many; one product turns in 3D.' },
		{ h: 'Changed on the shop', p: 'The club’s owner or admin adds and orders categories and products, sets prices and pictures, and switches a product off; nothing is deleted.' },
		{ h: 'One cart, every device', p: 'The cart is kept on your account.' },
		{ h: 'Pay with credits or at the club', p: 'With credits, taken as the order is placed; or at the bar on collection. Short of credits, pay the difference online.' },
		{ h: 'Safe ordering', p: 'An order is never placed twice, and is refused if a price changed or credits ran short since.' },
		{ h: 'An order number', p: 'A number for the day, such as B27 (a Tuesday’s 27th).' },
		{ h: 'The order card', p: 'The number, a QR for the bar, Placed, Preparing, Ready and Collected, and where to collect; it updates itself.' },
		{ h: 'Cancel your order', p: 'Until staff start it; credits paid come straight back.' },
		{ h: 'The staff’s queue', p: 'New, Preparing and Ready to collect, updated every five seconds, with a chime and a flash for each new order.' },
		{ h: 'Find or scan an order', p: 'By its number, or by scanning the player’s QR.' },
		{ h: 'Hand it over', p: 'Start, Ready, Hand over, taking payment at collection where it is due; two staff can never move one order twice, and nobody hands over their own.' },
		{ h: 'Uncollected orders', p: 'Cancelled at 04:00, café orders from an earlier day and merchandise after 30 days, with the credits back and the player told.' },
		{ h: 'Receipt emails', p: 'Credits added, order placed, ready to collect, your receipt, and cancelled, each with its own switch.' }
	] },
	{ id: 'accounts', title: 'Accounts and privacy', clauses: [
		{ h: 'Sign in on any page', p: 'A card over the page you are on, and you stay where you were.' },
		{ h: 'Email or Google', p: 'Sign up with an email and a confirmation link, or with Google in one tap.' },
		{ h: 'Forgot your password', p: 'A reset link by email.' },
		{ h: 'Sign a TV in with your phone', p: 'The screen shows a QR and a code; scan it, allow it, and the screen is signed in as you.' },
		{ h: 'Where you’re signed in', p: 'Every device, when it was last used, and a cross to sign any of them out, or all of them.' },
		{ h: 'Unused sign-ins end', p: 'A device not used for 30 days is signed out by itself.' },
		{ h: 'Your account in one card', p: 'Personal details, sign-in and email, password, devices, notifications, ID, credits and orders, and redeem a code.' },
		{ h: 'No ads, no trackers, no analytics', p: 'The site runs no adverts, no advertising trackers and no analytics, and loads nothing from anybody else’s servers but the payment pages.' },
		{ h: 'Your ID stays private', p: 'Shown to you with all but its last 3 characters hidden, and never shown to staff.' },
		{ h: 'Nothing given away', p: 'Signing up and resetting a password say the same whether an email has an account or not.' }
	] },
	{ id: 'imports', title: 'Bringing events in', clauses: [
		{ h: 'From CueScore', p: 'The Dive Club brings a CueScore event onto the platform from its link: knockouts, double elimination, round robins, groups then knockout, singles leagues, team leagues and team round robins.' },
		{ h: 'Its games', p: '8-Ball, 9-Ball, 10-Ball, Blackball and snooker; International Rules comes in as 8-Ball.' },
		{ h: 'Its players', p: 'Each CueScore player is linked to the person already here, suggested by name, or made a walk-in who can claim the history later; every one can be changed before saving.' },
		{ h: 'Team nights frame by frame', p: 'The lineups, every frame’s players, the lag, break and finishes, the rotation and both captains’ signatures.' },
		{ h: 'Seen before it is saved', p: 'The preview builds the whole event exactly as it will be saved, with its standings beside CueScore’s and every difference in red.' },
		{ h: 'Questions, not guesses', p: 'Anything CueScore leaves unclear, such as a player on two teams or a frame missing, is asked, with the recommended answer chosen.' },
		{ h: 'All or nothing', p: 'An event comes in whole or not at all, tells nobody, and is marked Imported from CueScore with a link back.' },
		{ h: 'A scoresheet, by your own AI', p: 'Give any AI a photo of a knockout’s scoresheet and the address thediveclub.org/ai. It answers with one link, and the link opens the tournament filled in, as a demo.' }
	] },
	{ id: 'pro-events', title: 'Pro events', clauses: [
		{ h: 'The pro snooker tour', p: 'The current professional snooker event, its main draw and its results, read every hour and listed like any public tournament.' },
		{ h: 'Kept as it happened', p: 'Each result is kept as a published score, and a match the feed later drops is never lost.' }
	] },
	{ id: 'demo', title: 'Try it as a demo', clauses: [
		{ h: 'Four starting points', p: 'Blank, player management, running the event, or a completed event, for a match, a team match, a tournament or a league.' },
		{ h: 'The real site in your phone', p: 'A copy of the platform runs in the browser, so every tap behaves exactly as it would for real.' },
		{ h: 'Made-up people, or real ones', p: 'Anybody you don’t choose is made up; signed in, you can add real players, and they are told nothing.' },
		{ h: 'A guide', p: 'A walk-through of the part the demo is about.' },
		{ h: 'A demo of a real event', p: 'Whoever runs an event can try changes on it in demo mode, with nothing saved and nobody told.' }
	] },
	{ id: 'app', title: 'The app', clauses: [
		{ h: 'An app from the website', p: 'It installs on any phone’s home screen, full screen with its own icon; nothing comes from an app store.' },
		{ h: 'Steps for every phone', p: 'An animated walk-through for Safari on an iPhone; one tap on Android; and the way out of Instagram, Facebook and other apps’ browsers.' },
		{ h: 'Offline', p: 'The bar says when the phone is offline; scoring carries on, and a short link says it needs a connection.' },
		{ h: 'Always the latest', p: 'Pages are fetched fresh, so every phone has the newest version; pull down from the top to reload.' },
		{ h: 'The menu', p: 'The sports, then Play (My Matches, Leagues and Tournaments, Scan a code), Community (Players, Affiliate Clubs) and The Dive Club (Shop, About, Contact us).' },
		{ h: 'Your menu', p: 'Your credits at each club, the matches, leagues and tournaments you are in with what needs you, and the people you play most.' },
		{ h: 'Dark or light', p: 'Dark to start, light at a switch, remembered on the device.' },
		{ h: 'Less motion', p: 'A switch, or the phone’s own setting; on Android it also turns on while saving data or on a low battery.' },
		{ h: 'Kind to the battery', p: 'Animations stop while the app is not in front, and the sports drawings rest when untouched.' }
	] },
	{ id: 'not-built', title: 'Not built yet', clauses: [
		{ h: 'Booking a table or court', p: 'In the menu as coming soon.' },
		{ h: 'Coaching and training', p: 'In the menu as coming soon. Coaches and officials can already ask to be approved.' },
		{ h: 'Handicaps', p: 'Not yet in any format.' },
		{ h: 'Swiss draws, and seeding by hand', p: 'Draws are dealt at random, and groups by seed.' },
		{ h: 'Adding a round to a draw under way', p: 'Not yet.' },
		{ h: 'Snooker pot by pot', p: 'A frame’s points are typed in; each shot and each player’s breaks are not recorded yet.' },
		{ h: 'Racing', p: 'Drawn on the home page; its heats, laps and times are not built, and not designed yet.' },
		{ h: 'Ranking points', p: 'Sanctioned events will count towards them; nothing counts them yet.' },
		{ h: 'Challenge a player', p: 'The button is there; it does nothing yet.' },
		{ h: 'A doubles record', p: 'Doubles are listed on a profile, never counted.' },
		{ h: 'Stream overlays', p: 'There is a TV page for the venue, but no overlay for a live stream.' },
		{ h: 'League fees online', p: 'A league’s fees are paid to whoever runs it.' },
		{ h: 'Other clubs paid online', p: 'Only The Dive Club takes payments on the site for now; other clubs will be paid directly in rand.' },
		{ h: 'Refunds to a card', p: 'Refunds on the site are made as credits.' },
		{ h: 'Keeping a demo', p: 'A demo cannot yet be saved as a real event.' },
		{ h: 'More from a scoresheet', p: 'A scoresheet link opens a single elimination knockout only.' },
		{ h: 'Other pro tours', p: 'Only snooker is followed; football and Formula 1 are not.' },
		{ h: 'Public profiles', p: 'A player’s profile, star and rating are seen only by people signed in.' },
		{ h: 'A match’s change history on screen', p: 'Every change is recorded, but not shown on the match page yet.' },
		{ h: 'Deleting your own account', p: 'Not yet on the site.' }
	] }
];

// The public pages: the sitemap lists them, llms.txt describes them. A page whose content
// needs an id after ? (an event, a club, a profile) is not here.
const pages = [
	{ url: '/', name: 'Home', about: 'The sports, and where to start a match, a tournament or a league, or find players and events.' },
	{ url: '/features/', name: 'Features', about: 'Every feature, line by line, compared with CueScore, and what is not built yet.' },
	{ url: '/about/', name: 'About', about: 'The club and the platform.' },
	{ url: '/competitions/', name: 'Leagues and Tournaments', about: 'Every public league, tournament and championship.' },
	{ url: '/venues/', name: 'Affiliate Clubs', about: 'Every club on the platform.' },
	{ url: '/shop/', name: 'Shop', about: 'The Dive Club’s shop: café items, apparel and pool accessories, priced in credits.' },
	{ url: '/install/', name: 'Install the app', about: 'Putting the app on a phone, step by step.' },
	{ url: '/contact/', name: 'Contact us', about: 'WhatsApp, phone, email and the address.' },
	{ url: '/privacypolicy.html', name: 'Privacy Policy', about: 'What is collected and why, under POPIA.' },
	{ url: '/termsofservice.html', name: 'Terms and Conditions', about: 'The terms for using the site and the club.' },
	{ url: '/refunds/', name: 'Refunds and Cancellations', about: 'Credits, entries, events and merchandise.' },
	{ url: '/delivery/', name: 'Delivery', about: 'How what you buy reaches you.' }
];

const summary = 'A free platform for running and scoring pool, snooker, padel and other club sports: tournaments, leagues, championships, live scorecards and player statistics, all from a phone. Made by The Dive Club, Johannesburg.';

const intro = [
	'The Dive Club is a high-end sports club and lounge at C5, The Gantry, Lonehill, Fourways, Johannesburg. Its platform, thediveclub.org, is free for players and clubs everywhere: social matches, leagues and tournaments are made, run and scored from a phone, and every player builds a profile that grows with every match.',
	'Here is everything it does, one feature a line, how it compares with CueScore, and what is not built yet. Every line was checked against the platform’s code on 19 December 2026.'
];

// Text as an AI or a search engine reads it: no tags, entities turned back.
const plain = (s) => String(s).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');

// The company, the club and the platform, as schema.org reads them. The club's address,
// phone and links are its venue record's (Contact us) and the policy pages' foot
// (policy/details.html): changed there, change them here too. No opening hours or date
// until UV says them.
function ld(featureList) {
	const org = SITE + '/#organization';
	return {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': 'Organization', '@id': org, name: 'The Dive Club', legalName: 'The Dive Club (Pty) Ltd',
				url: SITE + '/', logo: SITE + '/resources/branding/icon-primary.png',
				email: 'admin@thediveclub.org', telephone: '+27827664905',
				sameAs: ['https://www.instagram.com/admin_thediveclub', 'https://www.facebook.com/profile.php?id=61579939025291']
			},
			{
				'@type': 'SportsActivityLocation', '@id': SITE + '/#club', name: 'The Dive Club',
				description: 'A high-end sports club and lounge in Johannesburg, with pool tables.',
				url: SITE + '/', telephone: '+27827664905', email: 'admin@thediveclub.org',
				address: { '@type': 'PostalAddress', streetAddress: 'C5, The Gantry, Lonehill, Fourways', addressLocality: 'Johannesburg', addressRegion: 'Gauteng', postalCode: '2191', addressCountry: 'ZA' },
				parentOrganization: { '@id': org }
			},
			{
				'@type': 'WebApplication', '@id': SITE + '/#platform', name: 'The Dive Club', url: SITE + '/',
				description: summary, applicationCategory: 'SportsApplication',
				operatingSystem: 'Any phone or computer with a web browser; installs as an app',
				isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'ZAR' },
				featureList, publisher: { '@id': org }
			}
		]
	};
}

// The features page lists every feature; every other page points to it.
const featureNames = sections
	.filter((s) => s.id !== 'compare' && s.id !== 'not-built')
	.flatMap((s) => s.clauses.map((c) => s.title + ': ' + plain(c.h)));

module.exports = {
	updated: '19 December 2026',
	summary,
	intro,
	sections,
	pages,
	plain,
	ld: ld([SITE + '/features/']),
	ldFull: ld(featureNames)
};
