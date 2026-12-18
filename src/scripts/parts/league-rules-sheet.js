// A league's rules as a written document (the live Rules tab's words,
// league-rules.js; UV, 10 Nov), for the competition page's Rules screen
// (docs/design/new-ui.md §5.3; 7 Dec), as parts/rules-sheet.js is a
// tournament's. Two kinds of clause: a setting's, worded from what that
// setting does on a league night, and the fixed ones, how every league runs
// whatever its settings (the blind exchange of lineups, reserves, walkovers,
// signing the card). Left out on purpose, as on the Rules tab: Approval and
// the Dispute window for a team league, whose card is settled by both
// captains signing.
//
// The words are the Rules tab's, moved here whole; that tab keeps its own
// copy until it goes (new-ui.md §5.5, P4), so a change of policy before then
// is made in both.
//
//   TDCLeagueRulesSheet.build({ league, season, rules, reserves })
//       → { intro: [nodes], body: [nodes] }
//     rules: the season's ruleset as a match gets it (competition.rules)
//
// Load after match-settings.js and rules-doc.js.
const TDCLeagueRulesSheet = (() => {
	'use strict';
	const R = TDCRulesDoc;
	const { plural } = R;

	function build(t) {
		const rules = t.rules || {}, reserves = Number(t.reserves) || 0;
		const where = t.league + ', ' + t.season;
		// ─── What each setting means on a league night ───
		const PLAYED_OUT = 'The card is still played to the end, because every frame counts in the standings.';
		const words = Object.assign(R.sharedWords({
			sides: 'teams', runner: 'the league', onExpiry: 'the frames being played are finished'
		}), {
			win_condition_type: (r) => ({
				race_to: 'The first team to ' + r.win_condition_target + ' frames wins the match. ' + PLAYED_OUT,
				best_of: 'The team that wins the majority of the frames wins the match. ' + PLAYED_OUT,
				fixed_frames: 'The team that wins more frames over the whole card wins the match.',
				timed: 'The team ahead when time is called wins the match.',
				free_play: 'There is no target. Frames are counted and no winner is declared.',
				sets: r.win_condition_type === 'sets' ? R.setsSaid(r, 'team') : ''
			})[r.win_condition_type],
			team_size: (r) => {
				const n = r.team_size;
				let text = 'Each team fields ' + n + ' players. A match is ' + n + ' sessions of ' + n + ' frames, ' + n * n + ' frames in all, and each frame is one game between two named players.';
				if (reserves) text += ' A team may hold up to ' + (n + reserves) + ' active players: its ' + n + ' and ' + plural(reserves, 'reserve') + '. A player marked away does not count towards that limit.';
				return text;
			},
			rotation: (r) => (r.rotation
				? 'Whoever runs the league has set its own table of who meets whom and the order of each session\'s frames, and every session follows it.'
				: 'After the first session the away order moves along one place each session, so every home player meets every away player once.'),
			strict_frame_order: (r) => (r.strict_frame_order
				? 'Frames are played in the order on the card, and only the next frame can be entered.'
				: 'Frames may be played in any order as tables come free, and each can be entered as it finishes.'),
			lineup_cutoff_hours: (r) => (r.lineup_cutoff_hours
				? 'Each lineup must be locked ' + plural(r.lineup_cutoff_hours, 'hour') + ' before the match is due to start. A lineup not locked by then is locked as it stands, so a team that has named nobody gives up those frames.'
				: 'There is no cutoff. Captains lock their lineups when they are ready.'),
			score_entry_mode: (r) => ({
				players: 'Players enter the result of their own frame. Captains and whoever runs the league may enter any frame.',
				scorer: 'Scores are entered by a scorer, a referee or whoever runs the league.',
				referee: 'Scores are entered by a referee or whoever runs the league.',
				td_only: 'Only whoever runs the league enters scores.'
			})[r.score_entry_mode]
		});
		const ownValue = (def, r) => (def.key === 'team_size'
			? (r.team_size === 1 ? 'Singles' : r.team_size + ' a side' + (reserves ? ', up to ' + plural(reserves, 'reserve') : ''))
			: null);

		// ─── A singles league (team size 1, 19 Nov) ───
		// Each player is their own team and a night is a singles match on the
		// match page, which ends when a player reaches the target. Its card
		// settles as any singles card does (UV, 19 Nov): it counts once submitted,
		// then the opponent agrees or the dispute window passes; with no approval
		// set, submitting settles it (tdc_submit_card, private.tdc_card_state).
		// The league's approval has no coordinator step: a league match is never
		// published (private.tdc_match_competition knows only tournaments).
		const singlesWords = Object.assign(R.sharedWords({
			sides: 'players', runner: 'the league', onExpiry: 'the frame being played is finished'
		}), {
			win_condition_type: (r) => ({
				race_to: 'The first player to ' + r.win_condition_target + ' frames wins the match.',
				best_of: 'The player who wins the majority of ' + r.win_condition_target + ' frames wins the match.',
				fixed_frames: 'The player who wins more of the ' + r.win_condition_target + ' frames wins the match.',
				timed: 'The player ahead when time is called wins the match.',
				free_play: 'There is no target. Frames are counted and no winner is declared.',
				sets: r.win_condition_type === 'sets' ? R.setsSaid(r, 'player') : ''
			})[r.win_condition_type],
			team_size: () => 'This is a singles league: every player plays for themselves, and each match is one player against another.',
			score_entry_mode: (r) => ({
				players: 'The two players enter the frames of their own match. Whoever runs the league may enter any frame.',
				scorer: 'Scores are entered by a scorer, a referee or whoever runs the league.',
				referee: 'Scores are entered by a referee or whoever runs the league.',
				td_only: 'Only whoever runs the league enters scores.'
			})[r.score_entry_mode]
		});
		const SINGLES_MATCH_CLAUSES = [
			['Starting a match', 'Whoever runs the league starts each match. It is then scored on the match page. A player marked away cannot have a match started until they are back.']
		];
		const singlesSigningClauses = (r) => {
			const hours = r.dispute_window_hours;
			const settles = r.approval_mode === 'none'
				? ['Settling the result', 'Submitting settles the result: the other player does not need to agree.']
				: ['Settling the result', 'The other player agrees, or disputes it.'
					+ (hours > 0 ? ' A result nobody answers stands once ' + plural(hours, 'hour') + ' have passed.' : ' A result stands once the other player agrees.')];
			return [
				['Submitting the result', 'When the match is over, either player, or whoever runs the league, submits the result.'],
				settles,
				['Disputes', 'A dispute re-opens the match, so the frames can be corrected and the result submitted again.'],
				['Resetting a match', 'The league director can reset a match. Every frame and the submitted result are cleared, and the match goes back to being unplayed on the same date. The score that was cleared is kept on record.'],
				['The standings', 'Standings count a match from the moment its result is submitted. With Live switched on above them, matches still being played count too, and those are not final.']
			];
		};

		// ─── Clauses that hold in every league ───
		const lineupClauses = () => {
			const size = rules && rules.team_size;
			return [
				['Naming a lineup', 'Every active player on a team is taken to be available every night. Each captain sets the order for the first session.'
					+ (size ? ' Every later session follows from that order.' : '')
					+ ' Everybody else on the team is a reserve.'],
				['Blind exchange', 'Neither captain can see the other team’s order until both have locked theirs.'],
				['Once locked', 'When both lineups are locked the frames are made, and the order can no longer change. Only a reserve coming in can change who plays a frame.']
			];
		};
		const reserveClause = () => (reserves
			? ['Reserves', 'Any active player on the team who is not in the lineup can come in as a reserve at any time until the card is signed. A reserve replaces a player for one frame at a time and never changes the number of frames. No player may play more than one frame in a session, a player in the lineup stays in the same position every session, and a reserve may not face the same opponent twice.']
			: ['Reserves', 'This season has no reserves.']);
		const SEAT_CLAUSE = ['Empty seats', 'A seat left empty can be filled by a reserve or a latecomer until the card is signed. A frame with a seat still empty then is a walkover to the side that turned up.'];
		const SIGNING_CLAUSES = [
			['Signing the card', 'A match is finished when both captains have signed the same card. Signing means this is the final card, so it may be signed with frames unplayed, and those frames count for nobody. If a captain will not sign, the league director can sign for that side.'],
			['Changes after signing', 'If a frame is changed after the card is signed, both signatures stop counting and the match is re-opened until both captains sign again. Every change is listed on the card, with who made it.'],
			['Changed entries', 'If somebody changes a lag or a result that somebody else entered, or that a captain had signed, the person whose entry it was, their captain and the league director can accept the change or put the entry back. A change never stops a captain signing: signing accepts the card as it stands, changes included.'],
			['Disputes', 'A captain who disagrees with the card can raise a dispute, which re-opens it.'],
			['Resetting a match', 'The league director can reset a match, signed or not. Every frame, both lineups and any signatures are cleared, and the match goes back to lineups on the same date. The score that was cleared is kept on record.'],
			['The standings', 'Standings are counted from matches both captains have signed. With Live switched on above them, matches still being played count too, and those are not final.']
		];

		let intro, body;
		if (rules.team_size === 1) {
		// Singles (19 Nov): no lineups, reserves or signatures.
		intro = R.intro([
			'These rules apply to every match played in ' + where + ': every player, every night and every frame.',
			'Whoever runs the league sets them, and each match keeps its own copy from the moment it is created. If the rules change during the season, matches not yet under way follow the change. A match with a frame on it or a submitted result keeps the rules it began with, so nothing already played is ever rescored.'
		]);
		body = R.sections([
			{ title: 'Format', keys: ['discipline', 'win_condition_type', 'draws_allowed'] },
			{ title: 'The match', keys: ['team_size'], after: SINGLES_MATCH_CLAUSES },
			{ title: 'At the table', keys: ['track_breaks', 'break_determination', 'break_finish_enabled', 'golden_break_enabled', 'reverse_break_finish_enabled', 'break_finish_requires_breaker', 'referee_required'] },
			{ title: 'Timing', keys: ['max_match_minutes', 'shot_clock_enabled'] },
			{ title: 'Scores and results', keys: ['score_entry_mode'], after: singlesSigningClauses(rules) }
		], rules, {
			words: singlesWords, ownValue,
			leftOut: ['approval_mode', 'dispute_window_hours', 'lineup_cutoff_hours', 'rotation', 'strict_frame_order']
		});
		} else {
		intro = R.intro([
			'These rules apply to every match played in ' + where + ': every team, every night and every frame.',
			'Whoever runs the league sets them, and each match keeps its own copy from the moment it is created. If the rules change during the season, matches not yet under way follow the change. A match with a locked lineup or a frame on its card keeps the rules it began with, so nothing already played is ever rescored.'
		]);
		body = R.sections([
			{ title: 'Format', keys: ['discipline', 'win_condition_type', 'draws_allowed'] },
			{ title: 'The match', keys: ['team_size', 'rotation', 'strict_frame_order'] },
			{ title: 'Lineups and reserves', rows: lineupClauses(), keys: ['lineup_cutoff_hours'], after: [reserveClause(), SEAT_CLAUSE] },
			{ title: 'At the table', keys: ['track_breaks', 'break_determination', 'break_finish_enabled', 'golden_break_enabled', 'reverse_break_finish_enabled', 'break_finish_requires_breaker', 'referee_required'] },
			{ title: 'Timing', keys: ['max_match_minutes', 'shot_clock_enabled'] },
			{ title: 'Scores and signing', keys: ['score_entry_mode'], after: SIGNING_CLAUSES }
		], rules, { words, ownValue, leftOut: ['approval_mode', 'dispute_window_hours'] });
		}
		return { intro, body };
	}

	return { build };
})();
