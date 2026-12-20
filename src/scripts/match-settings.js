// What a match can be set to.
//
// The labels, the setting definitions and the defaults live here rather than in
// match.js, because two pages need them: the match page's settings panel and
// the create-a-match page. Adding a setting should be one edit, not two that
// drift apart the first time somebody forgets the second one.
//
// Loaded before match.js and before match-new.js.

const TDCMatchDef = (() => {
	// ─────────────────────────────────────────────────────────────────
	// Labels
	// ─────────────────────────────────────────────────────────────────

	// The sport tree (docs/design/competitions.md §1.1): Sport > Discipline >
	// Format > the rest. Each sport lists its own disciplines here and nowhere
	// else (private.tdc_check_match_rules holds the same keys); its name and
	// drawing are TDCSportIcons'. Snooker is a sport of its own, not a
	// discipline of this one (UV, 17 Dec). Every sport has the same settings;
	// each says what one frame of it is (unit) and where its new rules start
	// (rules). Esports soccer: a goal is a frame, the game is the discipline.
	const SPORTS = {
		cue_sports: { disciplines: { '8ball': '8-Ball', '9ball': '9-Ball', '10ball': '10-Ball', blackball: 'Blackball' }, unit: ['frame', 'frames'], rules: {} },
		// totals: each player's points in a frame, typed on the frame's card
		// (tbl_frames.home_points, away_points; UV, 18 Dec)
		snooker: { disciplines: { snooker: 'Snooker', ten_red: 'Ten-Red', six_red: 'Six-Red' }, unit: ['frame', 'frames'], totals: true,
			rules: { win_condition_type: 'best_of', win_condition_target: 5 } },
		// formats: a tournament's formats the sport has besides every sport's
		// (TDCCompetitionDef.FORMAT_OFFERED), on its Format card. sets: won
		// on sets as well (setsOf), its rules with the two that say how.
		// points: a game scored point by point (padelGame, padelNow). own: the
		// rules only it has (private.tdc_check_match_rules)
		padel: { disciplines: { padel: 'Padel' }, unit: ['game', 'games'], formats: ['americano'], sets: true, points: true,
			own: ['set_games', 'deciding_set', 'deuce_rule'],
			rules: { track_breaks: false, win_condition_type: 'race_to', win_condition_target: 6, set_games: 6, deciding_set: 'full', deuce_rule: 'advantage' } },
		soccer: { disciplines: { ea_fc: 'EA Sports FC', efootball: 'eFootball' }, unit: ['goal', 'goals'],
			rules: { track_breaks: false, win_condition_type: 'free_play', draws_allowed: true } }
	};
	// Every discipline's name, whichever sport: what a page shows for a match's
	const DISCIPLINE = Object.assign({}, ...Object.values(SPORTS).map((s) => s.disciplines));
	const sportOf = (rules) => SPORTS[(rules && rules.sport) || 'cue_sports'];
	// The sport's key a discipline is of, as each belongs to one (the database checks it);
	// null for one no sport has. What lists of events filter by (find.js, competitions.js)
	const sportOfDiscipline = (key) => Object.keys(SPORTS).find((s) => Object.hasOwn(SPORTS[s].disciplines, key || '')) || null;
	const disciplinesOf = (rules) => sportOf(rules).disciplines;
	// Break and finish, golden breaks, reverse break and finish: pool's alone
	const isPool = (rules) => !rules || !rules.sport || rules.sport === 'cue_sports';
	const POOL_ONLY = { break_finish_enabled: false, golden_break_enabled: false, reverse_break_finish_enabled: false };
	// "frame" or "frames", as the sport says it
	const unitOf = (rules, n) => sportOf(rules).unit[n === 1 ? 0 : 1];
	const BREAK_OUTCOME = { dry: 'Dry', in: 'In', scratch: 'Scratch', foul: 'Foul' };
	const RESULT_EVENT = {
		win: 'Win',
		break_and_finish: 'Break & finish',
		reverse_break_and_finish: 'Reverse B&F',
		golden_break: 'Golden break',
		default: 'Won by default'
	};
	// Short forms for the history tables, where a cell is a few characters wide.
	const RESULT_SHORT = {
		win: '',
		break_and_finish: 'B&F',
		reverse_break_and_finish: 'rB&F',
		golden_break: 'GB',
		default: 'w/o'
	};
	// Each one says what actually happens at the table. "Winner breaks" and
	// "Loser breaks" read as a result rather than a rule, and "Lag winner
	// breaks all" was three nouns in a row.
	const BREAK_DETERMINATION = {
		// UV's wording, 28 Nov. "Whoever broke first breaks them all" was
		// removed the same day: it is never a rule.
		alternate: 'Alternate',
		winner_breaks: 'Winner Breaks',
		loser_breaks: 'Loser Breaks',
		by_schedule: 'Pre-determined',
		lag_each_frame: 'Lag on each frame'
	};
	const WIN_CONDITION = {
		race_to: 'Race to', best_of: 'Best of', fixed_frames: 'Fixed frames', timed: 'Timed',
		// No target and no end: a running score for two people on a table.
		free_play: 'Free play',
		// Padel's (UV, 18 Dec): the best of 1, 3 or 5 sets, each counted from
		// its games (setsOf)
		sets: 'Sets'
	};
	// The win conditions a sport offers: sets only where it has them
	const winConditionsOf = (rules) => Object.fromEntries(Object.entries(WIN_CONDITION).filter(([k]) => k !== 'sets' || !!sportOf(rules).sets));
	// A win condition said in words: "Race to 5", "Best of 3 sets", "Free play"
	function winSaid(type, target) {
		if (type === 'free_play') return WIN_CONDITION.free_play;
		if (type === 'sets') return 'Best of ' + target + ' set' + (Number(target) === 1 ? '' : 's');
		return (WIN_CONDITION[type] || 'TDC (Error)') + ' ' + target;
	}
	// How the deciding set is played (UV, 18 Dec): a full set to start, or a
	// super tie-break, one game to 10 points
	const DECIDING_SET = { full: 'Full set', super_tiebreak: 'Super tie-break' };
	// At 40–40 in padel (UV, 18 Dec): advantage to start; golden point, the
	// next point wins; star point, advantage twice, then the next point wins
	const DEUCE_RULE = { advantage: 'Advantage', golden_point: 'Golden point', star_point: 'Star point' };
	const TIME_EXPIRY = { stop_immediately: 'Stop play at once', finish_current_frame: 'Finish the current frame' };
	const TIEBREAK = {
		sudden_death_frame: 'Sudden-death frame',
		decider_on_lag: 'Decider, lag for break',
		coordinator_decision: 'Coordinator decides'
	};
	const SCORE_ENTRY = {
		td_only: 'Tournament Director only',
		referee: 'Referee and above',
		scorer: 'Scorer and above',
		players: 'Players may enter their own'
	};
	const APPROVAL = {
		none: 'No approval needed',
		dispute_window: 'Open to dispute, then locked',
		coordinator_approval: 'Coordinator must approve',
		both: 'Dispute window, then coordinator approval'
	};
	// Each page says what its two sides are called: the match page uses the
	// players' names, the create page uses whoever has been chosen so far.
	let sideNames = () => ({ home: 'Home', away: 'Away' });
	const SIDES = () => sideNames();

	// The landscape table's columns are a few characters wide, so sides are A
	// and B there, with a legend underneath.
	const SIDE_TAG = { home: 'A', away: 'B' };

	// ─────────────────────────────────────────────────────────────────
	// Setting definitions. The panel is built from these, so adding a
	// setting here is the only edit needed to make it appear and apply.
	//   scope 'match' writes to MATCH, scope 'rules' writes to MATCH.rules.
	//   group  is the card it appears under.
	//   when() hides a setting that its parent switch makes irrelevant.
	//   row    settings next to each other share a name (layout() below).
	//   rule   draws a line above the setting, inside its group.
	//   league shown on the league pages only, inside a shared group.
	//
	// The order and the groups are UV's (24 Oct). Format is the open part
	// at the top of a form (MAIN_KEYS); the rest fold away.
	// ─────────────────────────────────────────────────────────────────

	const GROUPS = ['Format', 'Match settings', 'Timing', 'Officials and approval'];

	// Team play only, and deliberately NOT in GROUPS: every page builds its
	// form by looping GROUPS, so a setting in this group is invisible to the
	// match panel and the create-a-tournament page without either of them
	// having to know it exists. The league pages loop GROUPS.concat(LEAGUE_GROUPS).
	// The lineup cutoff sits in Officials and approval instead, marked
	// league: true (24 Oct). The cutoff and strict order are version 2 of the ruleset (20261022220000);
	// team size and the rotation table are version 3 (20261023193153).
	const LEAGUE_GROUPS = ['Team play'];

	// A league season's status, set by its director (20261024102616). Not a
	// match rule, but the league pages' one list of them, in the order the
	// settings page offers them. The database's check constraint holds the
	// same keys; a new status goes in both. Each key has a colour in league.css
	// (.league-status-<key>).
	const LEAGUE_STATUS = {
		taking_entries: 'Taking entries',
		running: 'Running',
		on_break: 'On break',
		finished: 'Finished'
	};

	const SETTINGS = [
		{ group: 'Format', scope: 'rules', key: 'discipline', label: 'Discipline', type: 'select', options: (r) => disciplinesOf(r) },
		{ group: 'Format', scope: 'rules', key: 'win_condition_type', label: 'Win condition', type: 'select', options: () => WIN_CONDITION, row: 'win' },
		{
			group: 'Format', scope: 'rules', key: 'win_condition_target', label: 'Target frames', type: 'int',
			min: 1, max: 50, when: (r) => r.win_condition_type !== 'free_play', row: 'win'
		},
		// Padel's, read when it is won on sets (UV, 18 Dec): games to win a set,
		// 6 to start (4 for short sets), a tie-break game at that number all;
		// the deciding set. On every padel ruleset, as private.tdc_check_match_rules has them
		{ group: 'Format', scope: 'rules', key: 'set_games', label: 'Games a set', type: 'int', min: 1, max: 9, when: (r) => r.win_condition_type === 'sets' },
		{ group: 'Format', scope: 'rules', key: 'deciding_set', label: 'Deciding set', type: 'select', options: () => DECIDING_SET, when: (r) => r.win_condition_type === 'sets' },
		// Padel's, on its Discipline card (UV, 18 Dec)
		{ group: 'Match settings', scope: 'rules', key: 'deuce_rule', label: 'At 40–40', type: 'select', options: () => DEUCE_RULE, when: (r) => r.sport === 'padel' },

		{
			group: 'Match settings', scope: 'rules', key: 'track_breaks', label: 'Record who breaks', type: 'bool',
			hint: 'Off: the card is just the score. On: who broke and what happened on the break.'
		},
		{
			group: 'Match settings', scope: 'match', key: 'first_break_side', label: 'Lag winner', type: 'select', options: SIDES,
			hint: 'Breaks the first frame. Changing this re-derives who broke in every frame.',
			when: (r) => r.track_breaks
		},
		{
			group: 'Match settings', scope: 'rules', key: 'break_determination', label: 'Breaks', type: 'select', options: () => BREAK_DETERMINATION,
			hint: 'Decides who breaks each frame after the first.', when: (r) => r.track_breaks
		},
		{ group: 'Match settings', scope: 'rules', key: 'break_finish_enabled', label: 'Break & finish', type: 'bool', when: (r) => r.track_breaks && isPool(r), row: 'bf' },
		{ group: 'Match settings', scope: 'rules', key: 'golden_break_enabled', label: 'Golden break', type: 'bool', when: (r) => r.track_breaks && r.break_finish_enabled && isPool(r), row: 'bf' },
		{ group: 'Match settings', scope: 'rules', key: 'reverse_break_finish_enabled', label: 'Reverse break & finish', type: 'bool', when: (r) => r.track_breaks && isPool(r), row: 'bf' },
		{
			group: 'Match settings', scope: 'rules', key: 'break_finish_requires_breaker', label: 'Break & finish needs the breaker', type: 'bool',
			hint: 'Off: either side can be credited with a break & finish.',
			when: (r) => r.track_breaks && r.break_finish_enabled && isPool(r)
		},
		{
			group: 'Match settings', scope: 'rules', key: 'draws_allowed', label: 'Draws allowed', type: 'bool',
			hint: 'Must be off for knockout rounds — a bracket needs someone to advance.'
		},
		{ group: 'Match settings', scope: 'rules', key: 'tiebreak_method', label: 'If level', type: 'select', options: () => TIEBREAK, when: (r) => !r.draws_allowed },

		{ group: 'Timing', scope: 'rules', key: 'max_match_minutes', label: 'Match clock (minutes)', type: 'int', min: 0, max: 600, hint: '0 for no match clock.', row: 'clock' },
		{ group: 'Timing', scope: 'rules', key: 'on_time_expiry', label: 'When time runs out', type: 'select', options: () => TIME_EXPIRY, when: (r) => r.max_match_minutes > 0, row: 'clock' },
		{
			group: 'Timing', scope: 'rules', key: 'shot_clock_enabled', label: 'Shot clock', type: 'bool', rule: true,
			hint: 'Off for most matches. When on, a referee runs it from the timing panel.'
		},
		{ group: 'Timing', scope: 'rules', key: 'shot_clock_seconds', label: 'Seconds per shot', type: 'int', min: 10, max: 120, when: (r) => r.shot_clock_enabled, row: 'shot' },
		{ group: 'Timing', scope: 'rules', key: 'shot_clock_first_shot_seconds', label: 'First shot', type: 'int', min: 10, max: 180, when: (r) => r.shot_clock_enabled, row: 'shot' },
		{ group: 'Timing', scope: 'rules', key: 'extensions_per_player', label: 'Extensions per player', type: 'int', min: 0, max: 10, when: (r) => r.shot_clock_enabled, row: 'shot' },
		{ group: 'Timing', scope: 'rules', key: 'extension_seconds', label: 'Extension length', type: 'int', min: 5, max: 120, when: (r) => r.shot_clock_enabled, row: 'shot' },

		{
			group: 'Team play', scope: 'rules', key: 'strict_frame_order', label: 'Frames in strict order', type: 'bool',
			hint: 'Nationals forbid changing the order. Off lets a scorer record any frame as it finishes, which is how most league nights actually run.',
			// A singles night is one match, not a card of frames (19 Nov).
			when: (r) => r.team_size !== 1
		},
		{
			group: 'Team play', scope: 'rules', key: 'team_size', label: 'Team size', type: 'int',
			// Only the league pages show this group, and every league has a
			// team size (UV, 23 Oct). 0 is still valid in a ruleset — it is
			// what singles matches and tournaments carry — but not for a
			// league. 1 is a singles league (UV, 24 Oct; built 19 Nov).
			// The league pages draw it themselves, beside the season's
			// reserves above the rules (UV, 24 Oct), and leave it out here.
			min: 1, max: 10,
			hint: '1 is singles: every player plays for themselves. Otherwise players a side in each session: a five-man team plays five sessions of five frames, 25.'
		},
		{
			// Rendered as a grid by control(), not a single input. Session 1 is
			// the captains' own order; each later row names the away player
			// who meets each home position. null is the cyclic shift.
			group: 'Team play', scope: 'rules', key: 'rotation', label: 'Who meets whom', type: 'rotation',
			when: (r) => r.team_size >= 2
		},

		{ group: 'Officials and approval', scope: 'rules', key: 'referee_required', label: 'Referee required', type: 'bool', row: 'ref' },
		// Beside referee required on the league pages only (UV, 24 Oct):
		// league: true, so layout() drops it everywhere else.
		{
			group: 'Officials and approval', scope: 'rules', key: 'lineup_cutoff_hours', label: 'Lineup cutoff (hours)', type: 'int',
			min: 0, max: 336, row: 'ref', league: true,
			hint: 'Hours before a team match. A side with no lineup in by then concedes. 0 for no cutoff.'
		},
		// tbl_matches.referee_player_id (20261024162559), saved through
		// tdc_set_match_referee, not with the rules. A 'player' control is
		// playerPicker() below; the ruleset pages never see it (scope 'match').
		{
			group: 'Officials and approval', scope: 'match', key: 'referee', label: 'Referee', type: 'player',
			hint: 'Anyone with an account. Scores the match, and the players cannot overrule their frames.'
		},
		{ group: 'Officials and approval', scope: 'rules', key: 'score_entry_mode', label: 'Scores entered by', type: 'select', options: () => SCORE_ENTRY },
		{ group: 'Officials and approval', scope: 'rules', key: 'approval_mode', label: 'Approval', type: 'select', options: () => APPROVAL, rule: true },
		{ group: 'Officials and approval', scope: 'rules', key: 'dispute_window_hours', label: 'Dispute window (hours)', type: 'int', min: 0, max: 336, when: (r) => r.approval_mode === 'dispute_window' || r.approval_mode === 'both' }
	];

	// Every key a ruleset must carry, at its quietest setting but for two: who
	// breaks is recorded and a break & finish counted on every new scorecard
	// (UV, 15 Dec). A plain win still needs neither the lag nor the break.
	// Version 4 (docs/design/competitions.md §5): the sport first, and no team
	// size, which is the match's or competition's side size. A league's form
	// adds its team size (LEAGUE_DEFAULT_RULES), which becomes the season's.
	//
	// Kept in step with private.tdc_check_match_rules, which refuses a ruleset
	// that is missing a key or carries one it does not know.
	const DEFAULT_RULES = {
		// Version 4 since 17 Dec. A match frozen at version 3 is saved as 4 when
		// its settings change; its frames are never rescored.
		version: 4,
		sport: 'cue_sports',
		discipline: '8ball',
		win_condition_type: 'race_to',
		win_condition_target: 5,
		track_breaks: true,
		break_determination: 'alternate',
		break_finish_enabled: true,
		draws_allowed: false,
		tiebreak_method: 'sudden_death_frame',
		on_time_expiry: 'finish_current_frame',
		max_match_minutes: 0,
		golden_break_enabled: false,
		reverse_break_finish_enabled: false,
		break_finish_requires_breaker: true,
		shot_clock_enabled: false,
		shot_clock_seconds: 45,
		shot_clock_first_shot_seconds: 60,
		extensions_per_player: 0,
		extension_seconds: 45,
		referee_required: false,
		score_entry_mode: 'players',
		// A card nobody has to answer is a card nobody checks. The window is the
		// quiet default: the other player has 48 hours, and silence settles it.
		// "Not needed" is there for a social game, and settles on submission.
		approval_mode: 'dispute_window',
		dispute_window_hours: 48,
		// Version 2. Both are inert outside team play, which is why they are
		// safe defaults for a social match and a tournament alike.
		lineup_cutoff_hours: 0,
		strict_frame_order: false,
		// The cyclic shift, for a match played in sessions
		rotation: null
	};

	// What a team league night wants, and why each one differs from the
	// default above. Settled in docs/design/leagues.md §2 and §3:
	//
	//   fixed_frames + draws_allowed — a slot neither captain fills vanishes,
	//     which shrinks the card, so a race to a number can become unreachable
	//     and a level night has to be allowed to stay level.
	//   by_schedule — team play lags every frame and the sheet says who
	//     breaks. winner_breaks and loser_breaks cannot be derived here at
	//     all, because frame 4 routinely finishes before frame 3.
	//   coordinator_approval — a team card is signed by both captains and
	//     then published by the league director. The dispute window means
	//     nothing on it: silence does not settle a team card.
	//   team_size 5 — the mainstream five-man night, 25 frames (UV, 23 Oct).
	//     The target is 25 to match, but the two are separate settings: the
	//     team size decides how long the card is, the win condition who won.
	//
	// Starting points on the create-a-league form, not rules: every one of
	// them is still a control the league director can change.
	const LEAGUE_DEFAULT_RULES = Object.assign({}, DEFAULT_RULES, {
		win_condition_type: 'fixed_frames',
		win_condition_target: 25,
		team_size: 5,
		draws_allowed: true,
		break_determination: 'by_schedule',
		approval_mode: 'coordinator_approval'
	});

	// A new ruleset for a sport: the defaults, its first discipline, its own
	// starting points, and pool's switches off in any other sport
	function rulesFor(sport = 'cue_sports') {
		const s = SPORTS[sport];
		if (!s) throw new Error('there is no sport "' + sport + '".');
		return Object.assign({}, DEFAULT_RULES, { sport, discipline: Object.keys(s.disciplines)[0] },
			sport === 'cue_sports' ? {} : POOL_ONLY, s.rules);
	}

	// A match's sets, counted from its games in order, as the database counts
	// them (private.tdc_match_sets): a set won at set_games with two clear, or
	// at set_games + 1 after the tie-break game at set_games all; the deciding
	// set as a super tie-break one game. frames: the match's, in order (those
	// complete with a winner count). → { sets: [{ home, away, winner, tiebreak }]
	// (the one in play last, its winner null), home, away (sets won), need
	// (sets to win) }. null for a match not won on sets.
	function setsOf(rules, frames) {
		if (!rules || rules.win_condition_type !== 'sets') return null;
		const games = Number(rules.set_games), need = Math.floor(Number(rules.win_condition_target) / 2) + 1;
		const superTb = rules.deciding_set === 'super_tiebreak';
		const out = { sets: [], home: 0, away: 0, need };
		let h = 0, a = 0;
		const deciding = () => superTb && need > 1 && out.home === need - 1 && out.away === need - 1;
		for (const f of frames) {
			if (f.status !== 'complete' || (f.winner_side !== 'home' && f.winner_side !== 'away')) continue;
			const tb = deciding();
			if (f.winner_side === 'home') h++; else a++;
			const top = Math.max(h, a);
			const won = tb ? f.winner_side : top >= games && (Math.abs(h - a) >= 2 || top === games + 1) ? (h > a ? 'home' : 'away') : null;
			if (won) {
				out.sets.push({ home: h, away: a, winner: won, tiebreak: tb });
				out[won]++;
				h = 0; a = 0;
			}
		}
		if (h + a > 0) out.sets.push({ home: h, away: a, winner: null, tiebreak: deciding() });
		// The game in play: the set's games so far, and what kind of game it is
		out.now = { home: h, away: a, kind: deciding() ? 'super' : h === games && a === games ? 'tiebreak' : 'game' };
		return out;
	}

	// ─── Padel's points (UV, 18 Dec) ───
	// A game's points in order, 'h' and 'a' ("hhah"), as the database keeps
	// them (tbl_frames.points, points in play on the match) and checks them
	// (private.tdc_padel_game_won). kind: 'game' (15, 30, 40), 'tiebreak' (to
	// 7) or 'super' (to 10), each won by two. At 40–40 in a game the deuce
	// rule decides: advantage, two clear; golden point, the next point;
	// star point, advantage twice, then the next point (at 5–5 in points).
	// → { home, away (points won), said: { home, away } ('30', 'AD', '5'),
	//   winner (null while it is on), call ('Deuce', 'Golden point', 'Star point' or null) }
	const POINT_WORDS = ['0', '15', '30', '40'];
	function padelGame(rules, kind, points) {
		let h = 0, a = 0, winner = null;
		const deuce = (rules && rules.deuce_rule) || 'advantage';
		const won = () => {
			const top = Math.max(h, a), low = Math.min(h, a), clear = top - low >= 2;
			if (kind === 'tiebreak') return top >= 7 && clear;
			if (kind === 'super') return top >= 10 && clear;
			if (top < 4) return false;
			return clear || (top > low && ((deuce === 'golden_point' && low >= 3) || (deuce === 'star_point' && low >= 5)));
		};
		for (const c of points || '') {
			if (winner) throw new Error('TDC (Error): the game was already won, so the point after it was not counted.');
			if (c === 'h') h++; else if (c === 'a') a++; else throw new Error('TDC (Error): "' + c + '" is not a point.');
			if (won()) winner = h > a ? 'home' : 'away';
		}
		const said = { home: String(h), away: String(a) };
		let call = null;
		if (kind === 'game' && !winner) {
			if (h >= 3 && a >= 3) {
				if (h === a) {
					call = deuce === 'golden_point' ? 'Golden point' : deuce === 'star_point' && h >= 5 ? 'Star point' : 'Deuce';
					said.home = said.away = '40';
				} else {
					said[h > a ? 'home' : 'away'] = 'AD';
					said[h > a ? 'away' : 'home'] = '40';
				}
			} else { said.home = POINT_WORDS[h]; said.away = POINT_WORDS[a]; }
		}
		return { home: h, away: a, said, winner, call };
	}

	// Who serves now and from where, and whether the ends change, for a padel
	// match (UV, 18 Dec: set in Match settings, never asked on the spot).
	//   frames   the match's, in order (those complete with a winner count)
	//   points   the game in play's
	//   first    the side that serves first (the match's lag winner), or null
	//   seats    { home: { n, first }, away: { n, first } }: each side's players
	//            and which of them (1 or 2) serves its first service game
	// The sides take the games in turn, across the sets; in a side its players
	// take its service games in turn. In a tie-break the first point is the
	// game's server's, then two each, each side's players still in turn. The
	// first point of a game from the right, then the left, and so on. Ends
	// change after each odd game of a set, and every six points of a tie-break.
	// → { kind, side, seat (1 or 2), from ('right'|'left'), ends (change now), game: padelGame's }
	function padelNow(rules, frames, points, first, seats) {
		const games = frames.filter((f) => f.status === 'complete' && (f.winner_side === 'home' || f.winner_side === 'away'));
		const sets = setsOf(rules, frames);
		const kind = sets ? sets.now.kind : 'game';
		const game = padelGame(rules, kind, points);
		const g = games.length, n = (points || '').length;
		// The ends: after an odd game of its set, before a point of the next
		let ends;
		if (n > 0) ends = kind !== 'game' && n % 6 === 0;
		else if (!g) ends = false;
		else {
			const inSet = sets ? sets.now.home + sets.now.away : g;
			const last = inSet || (sets ? sets.sets.filter((s) => s.winner).slice(-1).map((s) => s.home + s.away)[0] : g);
			ends = last % 2 === 1;
		}
		if (first !== 'home' && first !== 'away') return { kind, side: null, seat: null, from: n % 2 ? 'left' : 'right', ends, game };
		const other = first === 'home' ? 'away' : 'home';
		const teamOf = (i) => (i % 2 ? other : first);
		// Service games each side had before this one
		const before = { [first]: Math.ceil(g / 2), [other]: Math.floor(g / 2) };
		const seatOf = (side, turns) => { const s = seats[side] || { n: 1, first: 1 }; return s.n < 2 ? 1 : turns % 2 ? 3 - s.first : s.first; };
		let side = teamOf(g), turns = before[side];
		if (kind !== 'game' && n > 0) {
			// Turn t of the tie-break: 0 is one point, then two each
			const t = Math.floor((n + 1) / 2);
			side = t % 2 ? (side === 'home' ? 'away' : 'home') : side;
			turns = before[side] + (t % 2 ? (t - 1) / 2 : t / 2);
		}
		return { kind, side, seat: seatOf(side, turns), from: n % 2 ? 'left' : 'right', ends, game };
	}

	// The few worth asking about before a match starts. Everything else is a
	// refinement, and a long form is how someone is lost on their first match.
	const MAIN_KEYS = ['discipline', 'win_condition_type', 'win_condition_target'];

	// ─────────────────────────────────────────────────────────────────
	// The control for a setting
	//
	// Here rather than in a page, for the same reason the definitions are: a
	// setting's type and its control are one fact. The create page still has
	// its own copy of this (predates it) and should adopt this one; the round
	// rules panel on the bracket uses it.
	//
	//   def       one entry from SETTINGS
	//   rules     the ruleset being edited, for the current value
	//   prefix    so two panels on one page cannot collide on element ids
	//
	// Returns a .field with a label, the input, and the hint where there is
	// one. The input carries data-setting, which is how a page reads it back.
	// ─────────────────────────────────────────────────────────────────
	function control(def, rules, prefix) {
		const id = (prefix || 'set') + '-' + def.key;
		const value = rules[def.key];

		if (def.type === 'rotation') return rotationControl(def, rules, id);

		const row = document.createElement('div');
		row.className = 'field';

		const label = document.createElement('label');
		label.textContent = def.label;
		label.htmlFor = id;

		let input;
		if (def.type === 'select') {
			input = document.createElement('select');
			const options = typeof def.options === 'function' ? def.options(rules) : def.options;
			for (const [v, text] of Object.entries(options)) {
				input.append(new Option(text, v, false, v === value));
			}
		} else if (def.type === 'bool') {
			input = document.createElement('input');
			input.type = 'checkbox';
			input.checked = !!value;
		} else if (def.type === 'int') {
			input = document.createElement('input');
			input.type = 'number';
			input.inputMode = 'numeric';
			if (def.min !== undefined) input.min = def.min;
			if (def.max !== undefined) input.max = def.max;
			input.value = value;
		} else {
			input = document.createElement('input');
			input.type = 'text';
			input.value = value == null ? '' : value;
			if (def.placeholder) input.placeholder = def.placeholder;
		}

		input.id = id;
		input.dataset.setting = def.key;

		row.append(label, input);
		if (def.hint) {
			const hint = document.createElement('div');
			hint.className = 'hint';
			hint.textContent = def.hint;
			row.append(hint);
		}
		return row;
	}

	// ─────────────────────────────────────────────────────────────────
	// A group's settings, laid out
	//
	// Every page builds its controls its own way, so it hands its maker in:
	// layout(defs, make) returns the nodes to append. Settings in a row
	// sit in one .field-row (data-row, which tdc-controls.js keys it by, so
	// it fades in and out whole), and a setting with rule: true gets a line
	// above it unless it starts the group. { rows: false } keeps every
	// setting on its own line (the match page's panel, which is label and
	// control on one line already) but still draws the lines.
	//
	// { league: true } keeps the settings marked league: true (the lineup
	// cutoff); every other page drops them here. A row left with one member
	// is a plain line.
	// ─────────────────────────────────────────────────────────────────
	function layout(defs, make, opts) {
		opts = opts || {};
		const rows = opts.rows !== false;
		defs = defs.filter((d) => !d.league || opts.league);
		const members = {};
		for (const d of defs) if (d.row) members[d.row] = (members[d.row] || 0) + 1;
		const out = [];
		let row = null;
		for (const def of defs) {
			if (def.rule && out.length) {
				const line = document.createElement('div');
				line.className = 'set-rule';
				out.push(line);
				row = null;
			}
			if (!rows || !def.row || members[def.row] < 2) { row = null; out.push(make(def)); continue; }
			if (!row || row.dataset.row !== def.row) {
				row = document.createElement('div');
				row.className = 'field-row';
				row.dataset.row = def.row;
				out.push(row);
			}
			row.append(make(def));
		}
		return out;
	}

	// ─────────────────────────────────────────────────────────────────
	// Picking a player (the referee)
	//
	// A search box like New Match's opponent search, or the chosen player
	// with Change and Remove. It is not an input with data-setting, so the
	// pages' change handlers pass it by; the page hears about a pick through
	// onPick(player | null) and decides whether that saves (the match page)
	// or waits for Start Match (New Match).
	//
	//   id        the search box's id, for the page's label
	//   chosen    { id, display_name, full_name } or null
	//   disabled  shows the name (or None) and nothing to press
	//   status    where a failed search is reported
	//
	// The site's one search (TDCParts.search), which unlike the opponent search finds
	// the person searching: you may referee your own match (UV, 24 Oct).
	// ─────────────────────────────────────────────────────────────────
	function playerPicker({ id, chosen, disabled, status, onPick }) {
		const AREA = 'Referee';
		const wrap = document.createElement('div');
		wrap.className = 'player-pick';

		const el = (tag, cls, text) => {
			const n = document.createElement(tag);
			if (cls) n.className = cls;
			if (text !== undefined) n.textContent = text;
			return n;
		};
		const linkButton = (text, onClick) => {
			const b = el('button', 'pick-link', text);
			b.type = 'button';
			b.addEventListener('click', onClick);
			return b;
		};

		function showChosen() {
			const line = el('div', 'pick-chosen');
			const names = el('div', 'pick-names');
			names.append(el('div', 'pick-display', chosen.display_name));
			if (chosen.full_name && chosen.full_name !== chosen.display_name) {
				const full = el('div', 'pick-full');
				full.append(TDC.fullName(chosen.full_name, chosen.surname));
				names.append(full);
			}
			line.append(names);
			if (!disabled) {
				line.append(
					linkButton('Change', () => showSearch(true)),
					linkButton('Remove', () => onPick(null))
				);
			}
			wrap.replaceChildren(line);
		}

		function showSearch(changing) {
			const input = el('input');
			input.type = 'search';
			input.id = id;
			input.autocomplete = 'off';
			input.placeholder = 'Search players';
			const results = el('div', 'pick-results');

			TDCParts.search({
				input, results, none: 'Nobody by that name. A referee needs an account.',
				find: async (typed) => (await TDCParts.findPeople(typed)).map((p) => ({ pic: TDCParts.face(p.avatar_path, p.display_name), name: p.display_name,
					sub: p.full_name && p.full_name !== p.display_name ? TDC.fullName(p.full_name, p.surname) : null, value: p })),
				onPick: (p) => onPick(p),
				onError: (e) => TDC.showSupabaseError(AREA, e, status)
			});

			wrap.replaceChildren(input, results);
			if (changing) {
				wrap.append(linkButton('Keep ' + chosen.display_name, showChosen));
				input.focus();
			}
		}

		if (chosen) showChosen();
		else if (disabled) wrap.append(el('div', 'pick-none', 'None'));
		else showSearch(false);
		return wrap;
	}

	// ─────────────────────────────────────────────────────────────────
	// The rotation table (version 3)
	//
	// One row per session; row s names the away position that meets home
	// positions 1, 2, 3 … in that session. Session 1 is always the captains'
	// own order. rules.rotation is null for the cyclic shift — the away column
	// moving up one each session — and an array once the LD makes it their
	// own. private.tdc_check_match_rules and private.tdc_rotation_away are the
	// database's half of this; keep the three in step.
	//
	// A row may instead be [home, away] pairs in the order the frames are
	// played (16 Nov, UV: a card that follows the league's paper scoresheet,
	// where each session opens with a different home player). The page works
	// on frames ({ h, a } per frame, session by session) and stores a row as
	// numbers whenever its home players are in order, so a table that only
	// changes who meets whom is saved exactly as before.
	// ─────────────────────────────────────────────────────────────────

	function cyclicRotation(n) {
		const grid = [];
		for (let s = 0; s < n; s++) {
			const row = [];
			for (let h = 0; h < n; h++) row.push(((h + s) % n) + 1);
			grid.push(row);
		}
		return grid;
	}

	// The night frame by frame: one list per session of { h, a } in the order
	// the frames are played, whichever form the table is stored in. n is the
	// players a side: a match's own side size (a match's rules hold none since
	// version 4), or the team size of a competition's settings being edited.
	function rotationFrames(rules, n = rules.team_size || 0) {
		const rows = Array.isArray(rules.rotation) && rules.rotation.length === n
			? rules.rotation : cyclicRotation(n);
		return rows.map((row) => row.map((cell, j) => (Array.isArray(cell)
			? { h: cell[0], a: cell[1] }
			: { h: j + 1, a: cell })));
	}

	// Back to the stored form: a row of away positions when its home players
	// are in order, pairs only where the order differs.
	function storeRotation(frames) {
		return frames.map((row) => (row.every((f, j) => f.h === j + 1)
			? row.map((f) => f.a)
			: row.map((f) => [f.h, f.a])));
	}

	// Who meets whom: row s names the away position each home position meets
	// in session s, whichever order the frames are played in.
	function rotationGrid(rules) {
		return rotationFrames(rules).map((row) => {
			const away = [];
			row.forEach((f) => { away[f.h - 1] = f.a; });
			return away;
		});
	}

	// Pairings met more than once across the night. Allowed (UV, 23 Oct), but
	// the LD is told before saving: [{ home, away, sessions: [1, 3] }].
	function rotationRepeats(grid) {
		const seen = new Map();
		grid.forEach((row, s) => row.forEach((away, h) => {
			const key = (h + 1) + '-' + away;
			if (!seen.has(key)) seen.set(key, { home: h + 1, away, sessions: [] });
			seen.get(key).sessions.push(s + 1);
		}));
		return [...seen.values()].filter((p) => p.sessions.length > 1);
	}

	// A change on the grid: one frame's home or away player. Choosing a player
	// already in that session swaps the two, so a session can never hold
	// somebody twice — design rule 1, which the database also refuses.
	function applyRotation(rules, input) {
		if (input.dataset.rotation === 'mode') {
			rules.rotation = input.value === 'own' ? storeRotation(rotationFrames(rules)) : null;
			return;
		}
		const s = parseInt(input.dataset.session, 10) - 1;
		const j = parseInt(input.dataset.frame, 10) - 1;
		const part = input.dataset.part === 'home' ? 'h' : 'a';
		const v = parseInt(input.value, 10);
		const frames = rotationFrames(rules);
		const row = frames[s];
		if (!row || !row[j] || isNaN(v)) return;
		const other = row.findIndex((f) => f[part] === v);
		if (other !== -1) row[other][part] = row[j][part];
		row[j][part] = v;
		rules.rotation = storeRotation(frames);
	}

	// After any change: a table that no longer fits the team size goes back to
	// the cyclic shift rather than being sent to be refused.
	function tidyRules(rules) {
		if (!(rules.team_size >= 2)
			|| (Array.isArray(rules.rotation) && rules.rotation.length !== rules.team_size)) {
			rules.rotation = null;
		}
	}

	function rotationControl(def, rules, id) {
		const n = rules.team_size;
		const grid = rotationGrid(rules);
		const frames = rotationFrames(rules);
		const own = Array.isArray(rules.rotation);

		const row = document.createElement('div');
		row.className = 'field';

		const label = document.createElement('label');
		label.textContent = def.label;
		label.htmlFor = id;

		const mode = document.createElement('select');
		mode.id = id;
		mode.dataset.setting = def.key;
		mode.dataset.rotation = 'mode';
		mode.append(
			new Option('The standard rotation', 'cyclic', false, !own),
			new Option('My own table', 'own', false, own)
		);

		// Each cell is one frame, numbered as the card numbers them: session by
		// session, (session − 1) × team size + its place in the session.
		const frameNo = (s, j) => Object.assign(document.createElement('span'),
			{ className: 'rotation-frame', textContent: String(s * n + j + 1) });
		const vs = () => Object.assign(document.createElement('span'), { className: 'rotation-vs', textContent: ':' });

		const table = document.createElement('table');
		table.className = own ? 'tdc-table rotation-grid' : 'tdc-table rotation-grid rotation-scorecard';
		const head = table.createTHead().insertRow();
		head.append(Object.assign(document.createElement('th'), { textContent: own ? 'Session' : 'Scorecard' }));
		// The scorecard's columns are home players; the own table's are the
		// frames of a session in the order played (16 Nov), so no heading.
		for (let h = 1; h <= n; h++) {
			head.append(Object.assign(document.createElement('th'), { textContent: own ? '' : 'H' + h }));
		}
		const body = table.createTBody();

		// The standard rotation as a scorecard: home across, away down, and
		// the frame in which they meet where the two cross (UV, 24 Oct). It
		// is fixed, so nothing in it is a menu. Under the cyclic shift every
		// pairing meets exactly once, so each cell holds one number.
		if (!own) {
			for (let a = 1; a <= n; a++) {
				const tr = body.insertRow();
				tr.append(Object.assign(document.createElement('th'), { textContent: 'A' + a }));
				for (let h = 0; h < n; h++) {
					const s = grid.findIndex((row) => row[h] === a);
					tr.insertCell().textContent = s === -1 ? '' : String(s * n + h + 1);
				}
			}
		}

		// "My own table": one row per session, one cell per frame in the order
		// played, each later frame a home menu and an away menu (16 Nov).
		if (own) frames.forEach((row, s) => {
			const tr = body.insertRow();
			tr.append(Object.assign(document.createElement('th'), { textContent: String(s + 1) }));
			row.forEach((f, j) => {
				const td = tr.insertCell();
				td.append(frameNo(s, j));
				// Session 1 is whatever order the captains set. It is not the
				// LD's to change, so it is shown, not offered.
				if (s === 0) { td.append('H' + f.h, vs(), 'A' + f.a); return; }
				const menu = (part, prefix, value) => {
					const pick = document.createElement('select');
					pick.id = id + '-' + (s + 1) + '-' + (j + 1) + '-' + part;
					pick.dataset.setting = def.key;
					pick.dataset.session = s + 1;
					pick.dataset.frame = j + 1;
					pick.dataset.part = part;
					pick.setAttribute('aria-label', `Frame ${s * n + j + 1}, ${part === 'home' ? 'home' : 'away'} player`);
					for (let v = 1; v <= n; v++) pick.append(new Option(prefix + v, v, false, v === value));
					return pick;
				};
				td.append(menu('home', 'H', f.h), vs(), menu('away', 'A', f.a));
			});
		});

		const scroll = document.createElement('div');
		scroll.className = 'table-scroll';
		scroll.append(table);

		// The same night read as head-to-heads, H1 : A1 …: a second table with
		// the grid's spacing, one column per session, one row per frame in the
		// order played. Display only — the badges are not buttons.
		const pairs = document.createElement('table');
		pairs.className = 'tdc-table rotation-grid rotation-pairs';
		const pairsHead = pairs.createTHead().insertRow();
		frames.forEach((row, s) => {
			pairsHead.append(Object.assign(document.createElement('th'), { textContent: 'Session ' + (s + 1) }));
		});
		const pairsBody = pairs.createTBody();
		for (let j = 0; j < n; j++) {
			const tr = pairsBody.insertRow();
			frames.forEach((row, s) => {
				tr.insertCell().append(
					frameNo(s, j),
					Object.assign(document.createElement('span'), { className: 'badge', textContent: 'H' + row[j].h }),
					vs(),
					Object.assign(document.createElement('span'), { className: 'badge', textContent: 'A' + row[j].a })
				);
			});
		}
		const pairsScroll = document.createElement('div');
		pairsScroll.className = 'table-scroll';
		pairsScroll.append(pairs);

		const views = document.createElement('div');
		views.className = own ? 'rotation-views own' : 'rotation-views';
		views.append(scroll, pairsScroll);

		const hint = document.createElement('div');
		hint.className = 'hint';
		hint.textContent = own
			? 'H1 is the home captain\'s first player, A1 the away captain\'s. Each frame names who plays it, in the order the frames are played. Choosing a player already in that session swaps the two.'
			: 'H1 is the home captain\'s first player, A1 the away captain\'s. Each session the away side moves up one, so everybody meets everybody once. Choose "My own table" to change it.';

		row.append(label, mode, views, hint);

		const repeats = rotationRepeats(grid);
		if (repeats.length) {
			const warn = document.createElement('div');
			warn.className = 'hint warn';
			warn.textContent = 'This table has players meeting twice: ' + repeats.map((p) =>
				`H${p.home} : A${p.away} in sessions ${p.sessions.join(' and ')}`).join('; ') +
				'. That is allowed, but usually everybody meets everybody once.';
			row.append(warn);
		}
		return row;
	}

	// Which settings belong on a ruleset form right now: the rules ones, that
	// have somewhere to be stored, whose parent switch is on.
	function liveRuleKeys(rules) {
		return SETTINGS.filter((d) =>
			d.scope === 'rules' && d.stored !== false && (!d.when || d.when(rules)));
	}

	// Reads a typed value back off a control into the shape the ruleset wants.
	// Returns undefined for a number that is not one, so a caller can refuse
	// rather than store NaN.
	function readValue(def, raw) {
		if (def.type === 'bool') return !!raw;
		if (def.type === 'int') {
			const n = parseInt(raw, 10);
			if (isNaN(n)) return undefined;
			if (def.min !== undefined && n < def.min) return undefined;
			if (def.max !== undefined && n > def.max) return undefined;
			return n;
		}
		return raw;
	}

	return {
		SPORTS, DISCIPLINE, sportOf, sportOfDiscipline, disciplinesOf, isPool, unitOf, rulesFor, BREAK_OUTCOME, RESULT_EVENT, RESULT_SHORT, BREAK_DETERMINATION,
		WIN_CONDITION, winConditionsOf, winSaid, DECIDING_SET, DEUCE_RULE, setsOf, padelGame, padelNow, TIME_EXPIRY, TIEBREAK, SCORE_ENTRY, APPROVAL, SIDE_TAG, SIDES,
		GROUPS, LEAGUE_GROUPS, LEAGUE_STATUS, SETTINGS, DEFAULT_RULES, LEAGUE_DEFAULT_RULES, MAIN_KEYS,
		control, layout, liveRuleKeys, readValue, playerPicker,
		cyclicRotation, rotationFrames, storeRotation, rotationGrid, rotationRepeats, applyRotation, tidyRules,
		setSideNames(fn) { sideNames = fn; }
	};
})();
