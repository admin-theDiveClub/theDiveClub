// Sessions within a league night (UV, 30 Nov; docs/systems/leagues.md,
// "Sessions within a night"). One version, used by the fixtures
// (league-fixtures.js) and the league follow page (league-follow.js).
//
// Needs: nothing.

const TDCLeagueSessions = (() => {
	// Where each player plays more than once a night, a grey line with
	// "Session n" breaking its middle opens each session. Counted, not stored:
	// a night's fixtures (one time, or one undated round) are walked in the
	// server's order, and a session ends where a side would play a second time.
	// Shown only when that gives exactly as many sessions as the most games any
	// side has that night, so a night in no such order (23 Nov's, from paper)
	// shows none. Read from every fixture, so a filtered list keeps each
	// fixture's session. Fixture id → session number.
	function of(fixtures) {
		const groups = new Map();
		for (const f of fixtures) {
			const g = f.scheduled_at ? 'at:' + f.scheduled_at : 'round:' + f.round;
			if (!groups.has(g)) groups.set(g, []);
			groups.get(g).push(f);
		}
		const out = new Map();
		for (const list of groups.values()) {
			let n = 1;
			let seen = new Set();
			const games = new Map();
			const marks = [];
			for (const f of list) {
				const sides = [f.home_team_id, f.away_team_id].filter(Boolean);
				if (sides.some((t) => seen.has(t))) { n++; seen = new Set(); }
				sides.forEach((t) => { seen.add(t); games.set(t, (games.get(t) || 0) + 1); });
				marks.push([f.fixture_id, n]);
			}
			if (n < 2 || n !== Math.max(...games.values())) continue;
			for (const [id, s] of marks) out.set(id, s);
		}
		return out;
	}

	// The line itself: the hairline's grey, "Session n" breaking its middle
	// (league.css, .fx-session-line). n null: the line with no words.
	function line(n) {
		const span = document.createElement('span');
		span.className = 'fx-session-line';
		if (n) span.textContent = 'Session ' + n;
		return span;
	}

	return { of, line };
})();
