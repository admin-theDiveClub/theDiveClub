// A tournament's rules as a written document, for the tournament page's Rules
// screen (UV, 6 Dec: "The full rules doc can be its own pop-up card"). The
// words are the old Rules tab's (tournament-rules.js, UV 10 Nov; the old page
// retires with RD1 step 7), drawn with rules-doc.js as that tab draws them.
//
//   TDCRulesSheet.build({ name, format, third_place, plate, progression, rules,
//       rounds, lastRound })  →  { intro: [nodes], body: [nodes] }
//     plate: its double knockout ends with a Plate (format_options.de_finish)
//     rules: the tournament's whole ruleset; rounds: [{ bracket, round, rules }]
//     as tdc_round_rules gives them; lastRound: the main bracket's last round
//     (0 when there is no draw)
//   TDCRulesSheet.FORMAT      a format's name and what it means
//
// Needs: match-settings.js, rules-doc.js; its styles are league.css (.lr-*).

const TDCRulesSheet = (() => {
	'use strict';
	const D = TDCMatchDef;
	const R = TDCRulesDoc;
	const { plural } = R;

	const FORMAT = {
		single_elimination: ['Single elimination', 'Lose one match and you are out.'],
		double_elimination: ['Double elimination', 'Every player has two lives: a first loss drops them into the losers’ bracket, and a second puts them out.'],
		round_robin: ['Round robin', 'Everybody plays everybody.'],
		groups_knockout: ['Groups then knockout', 'Players start in groups, then whoever comes through plays a knockout.'],
		americano: ['Americano', 'Everybody enters alone and plays every round with a new partner.']
	};

	// What each setting means in a tournament
	const words = Object.assign(R.sharedWords({
		sides: 'players', runner: 'the tournament', onExpiry: 'the frame being played is finished'
	}), {
		win_condition_type: (r) => ({
			race_to: 'The first player to ' + r.win_condition_target + ' frames wins the match.',
			best_of: 'The match is the best of ' + r.win_condition_target + ' frames, and the player who wins the majority wins it.',
			fixed_frames: 'The match is ' + r.win_condition_target + ' frames, and the player who wins more of them wins it.',
			timed: 'The player ahead when time is called wins the match.',
			free_play: 'There is no target. Frames are counted and no winner is declared.',
			sets: r.win_condition_type === 'sets' ? R.setsSaid(r, 'player') : ''
		})[r.win_condition_type],
		score_entry_mode: (r) => ({
			players: 'Players enter the scores of their own match. Whoever runs the tournament may enter any score.',
			scorer: 'Scores are entered by a scorer, a referee or whoever runs the tournament.',
			referee: 'Scores are entered by a referee or whoever runs the tournament.',
			td_only: 'Only whoever runs the tournament enters scores.'
		})[r.score_entry_mode],
		approval_mode: (r) => ({
			none: 'A result is final as soon as the card is submitted, and the card locks.',
			dispute_window: 'A result is published as soon as the card is submitted, and the card locks.',
			coordinator_approval: 'A result is published once whoever runs the tournament approves it, and the card then locks.',
			both: 'A result is published once whoever runs the tournament approves it, and the card then locks.'
		})[r.approval_mode],
		dispute_window_hours: (r) => (r.dispute_window_hours
			? 'A player has ' + plural(r.dispute_window_hours, 'hour') + ' to object to a result. An objection does not re-open the card: it goes to whoever runs the tournament, who lets the result stand or changes the score.'
			: 'There is no time set aside for objecting to a result.')
	});

	// Clauses that come from the tournament itself
	// The draw's own clauses; the first three are the tournament's status
	// (UV, 10 Dec: the draw locks once the first round is started, players
	// score once it is Running)
	function drawClauses(t) {
		// An Americano has no draw: its rounds (docs/systems/tournaments.md, "Americano")
		if (t.format === 'americano') return [
			['Entering', 'Players put themselves down while the tournament is open for entries. Whoever runs the tournament adds anybody else, between rounds too.'],
			['Each round', 'Whoever runs the tournament makes each round once every match of the last has its score. Players are put in pairs, four to a court. Anybody past a four sits out, those who have played most first.'],
			['Partners', t.mexicano
				? 'In the first round each player takes the partner they have partnered least. From the second, the table makes the pairs, four at a time down it: first and fourth against second and third.'
				: 'Each player takes the partner they have partnered least, and each pair plays the pair it has met least.'],
			['Points', 'A player scores the games their side wins. The table goes by points, then points less those against, then wins.'],
			['When scores open', 'Scores are entered once the tournament is running. Once it is finished, every score is locked as it stands.']
		];
		const rows = [
			['Entering', 'Players put themselves down while the tournament is open for entries. Once the draw is made, whoever runs the tournament adds anybody else.'],
			['Making the draw', 'Whoever runs the tournament makes the draw, and can shuffle it or move players until the first round starts. From then on the draw is fixed: it can only be put back as it was when play started.'],
			['When scores open', 'Scores are entered once the tournament is running. Once it is finished, every score is locked as it stands.'],
			['Going through', t.progression === 'manual'
				? 'Whoever runs the tournament moves each winner into their next match.'
				: 'The winner of a match goes through to their next match automatically.'
					+ (t.into_knockout ? (t.format === 'groups_knockout' ? ' A group’s top players go into the knockout' : ' The table’s top players go into the knockout') + ' once every match in it is settled.' : '')],
			['Starting a match', t.auto_start && t.progression !== 'manual'
				? 'Whoever runs the tournament starts the first round. After that a match starts by itself once both its players are known.'
				: 'Whoever runs the tournament starts each match, or a whole round at once, when tables are free.']
		];
		if (t.third_place) rows.push(['Third place', 'The two players who lose their semi-finals play off for third place.']);
		// The Plate (UV, 17 Dec; tournament-formats.md §3)
		if (t.plate) rows.push(['The Plate', 'The players who lose their first match in the knockout play a knockout of their own, the Plate. Where the first round is a Prelim, the players who lose in the first full round join them, meeting the Prelim’s winners. A loss in the Plate puts a player out.']);
		rows.push(['Byes and walkovers', 'A player with a bye goes through without playing. Whoever runs the tournament can also award a match without it being played, for a walkover or a withdrawal.']);
		return rows;
	}
	const roundName = (round, last) => (round === last ? 'Final' : round === last - 1 ? 'Semi-finals' : round === last - 2 ? 'Quarter-finals' : 'Round ' + round);
	// Each round with rules of its own: only what differs, an off switch
	// included, since there it is the news
	function roundClauses(base, rounds, last) {
		const out = [];
		for (const rr of rounds || []) {
			const rules = rr.rules || {}, whole = Object.assign({}, base, rules), changes = [];
			for (const def of D.SETTINGS) {
				if (def.scope !== 'rules' || def.key === 'win_condition_target') continue;
				if (rules[def.key] === undefined) continue;
				const differs = JSON.stringify(rules[def.key]) !== JSON.stringify(base[def.key])
					|| (def.key === 'win_condition_type' && rules.win_condition_target !== base.win_condition_target);
				if (!differs || (def.when && !def.when(whole))) continue;
				changes.push(R.label(def) + ': ' + R.value(def, whole));
			}
			if (!changes.length) continue;
			const title = rr.bracket === 'third_place' ? 'Third place' : rr.bracket === 'main' ? roundName(rr.round, last) : rr.bracket === 'plate' ? 'Plate R' + rr.round : 'Round ' + rr.round;
			out.push([title, changes.join('. ') + '.']);
		}
		return out;
	}

	function build(t) {
		const rules = t.rules || {}, rounds = roundClauses(rules, t.rounds, t.lastRound || 0);
		// A double knockout ending with a Plate has no second life
		const format = t.format === 'double_elimination' && t.plate ? ['Double elimination', 'The main event is a straight knockout, with a Plate for those who lose their first match.'] : FORMAT[t.format] || [t.format, ''];
		const intro = R.intro([
			'These rules apply to every match played in ' + t.name + ', in every round' + (rounds.length ? ', except where a round below has rules of its own.' : '.'),
			'Whoever runs the tournament sets them, and each match keeps its own copy from the moment it is created. If the rules change, matches not yet under way follow the change. A match with a frame on its card keeps the rules it began with, so nothing already played is ever rescored.'
		]);
		const body = R.sections([
			{ title: 'Format', rows: [['Tournament format', format[1], format[0]]], keys: ['discipline', 'win_condition_type', 'draws_allowed'] },
			{ title: 'The draw', after: drawClauses(t) },
			{ title: 'Rounds with their own rules', after: rounds },
			{ title: 'At the table', keys: ['track_breaks', 'break_determination', 'break_finish_enabled', 'golden_break_enabled', 'reverse_break_finish_enabled', 'break_finish_requires_breaker', 'referee_required'] },
			{ title: 'Timing', keys: ['max_match_minutes', 'shot_clock_enabled'] },
			{ title: 'Scores and results', keys: ['score_entry_mode', 'approval_mode', 'dispute_window_hours'], after: [
				['A score set by the director', 'Whoever runs the tournament can set a match’s score, with a reason given. That score stands in place of the frames and is published at once.']
			] }
		], rules, { words, leftOut: ['team_size', 'rotation', 'strict_frame_order', 'lineup_cutoff_hours'] });
		return { intro, body };
	}

	return { build, FORMAT };
})();
