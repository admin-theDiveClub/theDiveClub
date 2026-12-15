// My Matches (/matches/). The way into a match page.
//
// Everything comes from one call to tdc_my_match_list (20261208064541), which
// is tdc_my_matches (each scoreline counted from the frames) with what each
// match belongs to: a league, a tournament or neither. Each is a row in its
// state's colour (TDCParts.matchRow; 8 Dec, docs/design/new-ui.md §6; UV's
// ui-list 19: a state is a colour, never a badge), and an icon switch over
// the list shows All, Leagues, Tournaments or Singles, as the profile's does
// (player.js, FILTER_STOPS and MATCH_FILTERS: Singles is a social match
// between two people).
//
// Needs: tdc.js, parts/common.js.

(() => {
	const AREA = 'Matches';

	const els = {
		list: document.getElementById('match-list'),
		filter: document.getElementById('mm-filter'),
		none: document.getElementById('mm-none'),
		status: document.getElementById('list-status')
	};

	const missing = Object.entries(els).filter(([, v]) => !v).map(([k]) => k);
	if (missing.length) {
		TDC.error(AREA, 'the matches page is missing expected elements: ' + missing.join(', '));
		return;
	}

	const DISCIPLINE = { '8ball': '8-Ball', '9ball': '9-Ball', '10ball': '10-Ball', blackball: 'Blackball' };
	const WIN_CONDITION = { race_to: 'Race to', best_of: 'Best of', fixed_frames: 'Frames', timed: 'Timed', free_play: 'Free play' };
	const KIND = { league: 'League', tournament: 'Tournament', social: 'Social' };

	// "Today", "Yesterday", then the date. A league player looking for last
	// night's match should not have to read a timestamp to find it. A match
	// still to come reads the other way: "Tomorrow", then its day, date and
	// time (8 Dec: a future fixture showed a bare date, as if long past).
	function when(iso) {
		if (!iso) return '';
		const d = new Date(iso);
		if (isNaN(d)) { TDC.error(AREA, 'unreadable date on a match: ' + iso); return ''; }

		const midnight = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
		const days = Math.round((midnight(new Date()) - midnight(d)) / 86400000);

		const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
		if (days === 0) return 'Today ' + time;
		if (days === -1) return 'Tomorrow ' + time;
		if (days < -1) return d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) + ' ' + time;
		if (days === 1) return 'Yesterday ' + time;
		if (days > 1 && days < 7) return d.toLocaleDateString([], { weekday: 'long' }) + ' ' + time;
		return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
	}

	// What the row's colour says, in words: where the scorecard stands comes
	// first, as it is the only thing on this list that might be waiting on
	// the person reading it; then the match's own state.
	const STATE = { scheduled: 'Not started', in_progress: 'Playing', complete: 'Finished', abandoned: 'Abandoned' };
	// Not started and set for a time still to come (a fixture's own time: the
	// list's date is when it started, else when it is set for)
	const upcoming = (m) => m.status === 'scheduled' && !!m.played_at && new Date(m.played_at).getTime() > Date.now();
	function stateOf(m) {
		const card = (m.card_state && m.card_state.state) || 'in_progress';
		if (card === 'disputed') return { state: 'disputed', said: 'Disputed' };
		if (m.needs_me) return { state: 'asked', said: 'Needs you' };
		if (card === 'awaiting') return { state: 'in_progress', said: 'Waiting on them' };
		if (!STATE[m.status]) { TDC.error(AREA, 'a match has a state this page does not know: ' + m.status); return { state: 'scheduled', said: m.status }; }
		if (upcoming(m)) return { state: 'scheduled', said: 'Upcoming' };
		return { state: m.status, said: STATE[m.status] };
	}

	function row(m) {
		const st = stateOf(m);
		const game = [];
		if (m.discipline) game.push(DISCIPLINE[m.discipline] || m.discipline);
		if (m.win_condition === 'free_play') game.push(WIN_CONDITION.free_play);
		else if (m.win_condition && m.target) game.push((WIN_CONDITION[m.win_condition] || m.win_condition) + ' ' + m.target);
		const told = [st.said];
		if (m.refereeing) told.push('Referee');
		if (m.sanctioned) told.push('Sanctioned');
		const said = document.createElement('span');
		said.textContent = told.join(' · ');
		if (st.state === 'asked') said.className = 'mg-match-row-line is-asked';
		return TDCParts.matchRow({
			// A team night is the match page too (/match/?m=, 7 Dec)
			href: (m.team_match ? '/match/?m=' : '/match/?id=') + encodeURIComponent(m.id),
			state: st.state,
			said: st.said,
			// The other side's; a match I referee has none, its place kept
			pic: m.refereeing ? '' : TDCParts.matchPic({ picture: m.team_match ? m.opponent_team_picture : m.opponent_avatar, name: m.opponent, player_id: m.opponent_player_id, team: m.team_match }),
			// For a refereed match the function sends both names ("Alice : Bob").
			name: m.refereeing ? m.opponent : 'vs ' + m.opponent,
			lines: [m.competition || KIND[m.kind] || m.kind, game.join(' · '), when(m.played_at), said],
			// Your frames first, always; a match you referee reads home first,
			// with nobody's side picked out. No score until a frame is in.
			score: m.frames_played || m.status === 'complete' ? { mine: m.my_frames, theirs: m.their_frames, mark: !m.refereeing } : null
		});
	}

	// The profile's four (player.js)
	const STOPS = [
		{ key: 'all', name: 'All matches', icon: 'list' },
		{ key: 'league', name: 'Leagues', icon: 'shield' },
		{ key: 'tournament', name: 'Tournaments', icon: 'bracket' },
		{ key: 'singles', name: 'Singles', icon: 'cue' }
	];
	const FILTERS = {
		all: { of: (ms) => ms, none: 'You have not played a match on here yet. Once someone scores a match you are in, it will show up here.' },
		league: { of: (ms) => ms.filter((m) => m.kind === 'league'), none: 'No league matches yet.' },
		tournament: { of: (ms) => ms.filter((m) => m.kind === 'tournament'), none: 'No tournament matches yet.' },
		singles: { of: (ms) => ms.filter((m) => m.kind === 'social' && !m.doubles), none: 'No singles matches yet.' }
	};
	const STORE = 'tdc.matches.show';
	let all = [], show = 'all';
	try { const kept = localStorage.getItem(STORE); if (kept && FILTERS[kept]) show = kept; } catch (e) { /* private mode: the default */ }

	function draw() {
		const f = FILTERS[show], list = f.of(all);
		els.list.replaceChildren(...list.map(row));
		els.none.textContent = list.length ? '' : f.none;
		els.none.hidden = !!list.length;
	}

	TDCLoader.hold((async () => {
		const session = await TDC.requireSession(AREA);
		if (!session) return;   // the sign-in card is open over the page

		const { data, error } = await supabaseClient.rpc('tdc_my_match_list', { p_limit: 50 });
		if (error) { TDC.showSupabaseError(AREA, error, els.status); return; }

		all = data || [];
		// The switch only once there is something to choose between
		if (all.length) {
			els.filter.replaceChildren(TDCParts.stops({ stops: STOPS, value: show, label: 'Show matches', onChange(key) {
				show = key;
				try { localStorage.setItem(STORE, key); } catch (e) { /* private mode */ }
				draw();
			} }).el);
		}
		draw();
	})(), 'Matches');
})();
