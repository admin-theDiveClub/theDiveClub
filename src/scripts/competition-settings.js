// What a competition and its stages can be set to: TDCCompetitionDef
// (docs/design/competitions.md §4; docs/design/in-place-editing.md rule 8),
// the way TDCMatchDef (match-settings.js) defines a match's. Every setting
// once: its key (the database's column, as tdc_competition_view returns it in
// competition.settings or on a stage), its words (the live pages' own, so a
// setting is never called two things: in-place-editing.md rule 9), the values
// it takes, its default, when it applies, the card on the page it lives on
// (rule 4) and how that card keeps it (rule 5: a definition on Save, people
// and lists at once). The cards are generated from it as each goes live
// (docs/design/competition-page.md, steps 2 to 4).
//
// Begun 4 Dec (step 1) with what the banner and the tiles draw; each later
// step adds the settings its cards hold. Load before parts/fields.js.
const TDCCompetitionDef = (() => {
	'use strict';

	// A stage's format, worded as the new tournament page words it
	// (tournament-new.js). Swiss is a format the database keeps, drawn as Swiss,
	// but not offered on the Format card for now (UV, 4 Dec: "Ignore swiss for
	// now. I don't even know how it works. Remove from the options list for now").
	const FORMAT = {
		single_elimination: 'Single elimination',
		double_elimination: 'Double elimination',
		round_robin: 'Round robin',
		groups_knockout: 'Groups then knockout',
		swiss: 'Swiss',
		// Padel's (TDCMatchDef.SPORTS, formats): everybody enters alone and
		// each round is played in new pairs (docs/systems/tournaments.md,
		// "Americano")
		americano: 'Americano'
	};
	const FORMAT_OFFERED = ['single_elimination', 'double_elimination', 'round_robin', 'groups_knockout'];

	// How winners move between rounds, as the old New Tournament page worded
	// it ("Moving between rounds")
	const PROGRESSION = { automatic: 'Winners advance automatically', manual: 'I will move people myself' };

	// Who may enter (the tournament Settings tab's words; the database's keys)
	const ENTRY_MODE = {
		director_only: 'I add everybody myself',
		interested: 'Anyone can mark themselves interested',
		self_confirm: 'Anyone can confirm their own entry'
	};

	// Every setting: key, label, group (§4's), where: 'competition' or 'stage',
	// card: the part of the page whose card holds it, kept: 'save' or 'at_once'
	const SETTINGS = [
		{ key: 'side_size', label: 'Team size', group: 'sides', where: 'competition', card: 'team', kept: 'save', min: 1, max: 10, default: 1 },
		{ key: 'play', label: 'How a side plays', group: 'sides', where: 'competition', card: 'team', kept: 'save', default: 'singles', when: (c) => c.side_size > 1 },
		{ key: 'max_reserves', label: 'Reserves', group: 'teams', where: 'competition', card: 'team', kept: 'save', min: 0, max: 10, default: 0, when: (c) => c.side_size > 1 },
		{ key: 'captains_claim', label: 'Captains may add players', group: 'teams', where: 'competition', card: 'team', kept: 'save', default: false, when: (c) => c.side_size > 1 },
		{ key: 'join_requests', label: 'Players may ask to join a team', group: 'teams', where: 'competition', card: 'team', kept: 'save', default: false, when: (c) => c.side_size > 1 },
		{ key: 'max_entries', label: 'Maximum entrants', group: 'entries', where: 'competition', card: 'confirmed', kept: 'save', min: 2, max: 1024, default: null,
			hint: 'Leave blank for no limit. Withdrawn entrants do not take up a place.' },
		{ key: 'entry_fee_credits', label: 'Entry fee (credits)', group: 'entries', where: 'competition', card: 'confirmed', kept: 'save', min: 0, default: 0, hint: '0 is free to enter.' },
		{ key: 'entry_mode', label: 'Entries', group: 'entries', where: 'competition', card: 'confirmed', kept: 'save', values: ENTRY_MODE, default: 'director_only' },
		{ key: 'is_listed', label: 'Visible to public', group: 'entries', where: 'competition', card: 'status', kept: 'save', default: false },
		{ key: 'public_shows_players', label: 'The public sees who has entered', group: 'entries', where: 'competition', card: null, kept: 'save', default: false },
		{ key: 'paid_confirms', label: 'Paid also confirms', group: 'entries', where: 'competition', card: null, kept: 'save', default: true },   // always on for the new page (UV, 4 Dec: Paid always confirms; no setting)
		{ key: 'payment_by', label: 'Payment', group: 'entries', where: 'competition', card: null, kept: 'save', default: 'entry' },
		{ key: 'accounts_required', label: 'Accounts only', group: 'entries', where: 'competition', card: null, kept: 'save', default: false },
		{ key: 'sanctioned', label: 'Sanctioned', group: 'details', where: 'competition', card: null, kept: 'save', default: false },   // UV marks an event sanctioned himself (DECISIONS 4 Dec)
		{ key: 'format', label: 'Format', group: 'stage', where: 'stage', card: 'format', kept: 'save', values: FORMAT, offered: FORMAT_OFFERED, default: 'single_elimination' },
		{ key: 'format_options', label: 'The format’s own settings', group: 'stage', where: 'stage', card: 'format', kept: 'save', default: {} },
		{ key: 'third_place', label: 'Third-place playoff', group: 'stage', where: 'stage', card: 'format', kept: 'save', default: false },
		{ key: 'progression', label: 'Moving between rounds', group: 'stage', where: 'stage', card: 'format', kept: 'save', values: PROGRESSION, default: 'automatic',
			hint: 'You can always move anybody by hand, in either setting.' }
	];
	const byKey = new Map(SETTINGS.map((s) => [s.key, s]));

	// A league season (docs/design/new-ui.md §5.2 to §5.4; 7 Dec). Its
	// statuses are the competition's, named as the league pages name them
	// (TDCMatchDef.LEAGUE_STATUS, by the league functions' own keys); who may
	// enter in the league pages' words (Manage, "How players get in"), by the
	// league functions' keys (tdc_update_league_season).
	const SEASON_STATUS = { open: 'taking_entries', in_progress: 'running', on_break: 'on_break', complete: 'finished' };
	const LEAGUE_ENTRY_MODE = {
		ld_only: 'I add everybody myself',
		interested: 'Players can put their name down, and I confirm them',
		self_confirm: 'Players can join straight away'
	};
	const LEAGUE_ENTRY_HINT = {
		ld_only: 'Nobody can put themselves down. You search for them and add them.',
		interested: 'Players find the league and put their name down. You confirm them on the Entries card.',
		self_confirm: 'Players are in as soon as they ask. Right for an open league, or one paid for at the desk.'
	};
	// The season format (§5.2), each drawn as the kind of draw it makes.
	const SEASON_FORMAT = {
		fixed: { name: 'Fixtures set in advance', drawing: 'round_robin', hint: 'Each pair meets a set number of times, spread over the season’s nights. The table adds up.' },
		// Each night a tournament with its own draw; a finishing place earns the
		// season's points (the Standings card's podium). Singles leagues only: a
		// tournament's draw has no teams yet
		tournaments: { name: 'Nights are tournaments', drawing: 'single_elimination', singles: true,
			hint: 'Each night is a tournament with its own draw. Finishing places earn points, set on the Standings card, and the points add up over the season.' },
		// No fixtures ahead of time: Run the night pairs whoever is there
		on_the_night: { name: 'Made on the night', drawing: 'swiss',
			hint: 'No fixtures ahead of time. On the night, tap who is here and pair them: nobody meets somebody twice until they have met everybody.' }
	};
	// A season's schedule settings, kept as one object on the season
	// (competition.schedule, tdc_set_league_season_schedule; checked by
	// private.tdc_schedule_problem): key, label, the card that holds it, its
	// bounds and what it is while nothing is kept. The first and last night
	// are the season's own dates.
	const SCHEDULE = [
		{ key: 'format', label: 'Season format', card: 'format', kept: 'save', values: SEASON_FORMAT, default: 'fixed' },
		{ key: 'meets', label: 'Each pair meets', card: 'format', kept: 'save', min: 1, max: 4, default: 1 },
		{ key: 'per_night', label: 'Matches a night', card: 'format', kept: 'save', min: 1, max: 3, default: 1 },
		{ key: 'weekday', label: 'Night of the week', card: 'when', kept: 'save', min: 0, max: 6, default: null },   // Monday 0
		{ key: 'every', label: 'How often', card: 'when', kept: 'save', values: { 1: 'Every week', 2: 'Every 2 weeks' }, default: 1 },
		{ key: 'time', label: 'Time', card: 'when', kept: 'save', default: null },
		{ key: 'skipped', label: 'Skipped nights', card: 'when', kept: 'save', default: [] },
		// Points for finishing places, when nights are tournaments: 1, 2, 3, 4 and
		// the rest, each 0 to 100. With none kept the database's own count (the
		// page shows what tdc_league_night_draws says)
		{ key: 'place_points', label: 'Points for finishing places', card: 'standings', kept: 'save', min: 0, max: 100, default: null }
	];
	const scheduleSetting = (key) => SCHEDULE.find((x) => x.key === key);

	// A setting's words for one of its values, or null when it has no such value
	function words(key, value) {
		const s = byKey.get(key);
		if (!s || !s.values) return null;
		return Object.prototype.hasOwnProperty.call(s.values, value) ? s.values[value] : null;
	}
	// The values a setting's card offers, in order, as { key: words }
	function offered(key) {
		const s = byKey.get(key);
		const keys = s.offered || Object.keys(s.values);
		return Object.fromEntries(keys.map((k) => [k, s.values[k]]));
	}
	// A team size in words (UV, 4 Dec: "show: 1 vs 1, X vs X, etc.")
	const vs = (n) => n + ' vs ' + n;

	return { FORMAT, FORMAT_OFFERED, PROGRESSION, ENTRY_MODE, SETTINGS, setting: (key) => byKey.get(key), words, offered, vs,
		SEASON_STATUS, LEAGUE_ENTRY_MODE, LEAGUE_ENTRY_HINT, SEASON_FORMAT, SCHEDULE, scheduleSetting };
})();
