// The fixtures of a league season: the Fixtures tab of its one page
// (/leagues/season/?s=<league season id>&tab=fixtures; league-nav.js).
//
// Reads with tdc_league_fixtures, which gives every row in round order with
// the team names, the match and its score already joined — asking per fixture
// would be a request per row on a page that shows thirty.
//
// Writes go through tdc_generate_league_fixtures, tdc_clear_league_fixtures,
// tdc_add_league_fixture, tdc_set_league_fixture, tdc_swap_league_fixture_sides,
// tdc_remove_league_fixture, tdc_create_league_match and
// tdc_detach_league_match, and after every write
// the list is read again rather than patched here: the server decides the
// order, and a page that believes its own copy drifts the first time two
// people are moving games at once.
//
// Generating needs two teams with players in them, and nothing else. Who has
// confirmed is reported beside the button, using the same readiness read the
// manage page uses, but it never disables it: confirmation is a player saying
// whether they are playing, not a gate on the director's season.
//
// The schedule is shown twice (UV, 24 Oct): the planner — a calendar with
// every night marked, and the chosen night's fixtures under it, where a
// fixture is added — and every fixture with filters. Both draw a fixture the
// same way, in a table so the columns line up: its state as a strip, home,
// its buttons, away, and under it the tables it is played on (stepper on its
// side, saved as they change). What changes on the page fades out and in.
//
// Needs: tdc.js.

TDCLeagueNav.panel('fixtures', () => {
	const AREA = 'Fixtures';

	const el = (id) => document.getElementById(id);
	const els = {
		name: el('fx-name'),
		generatePanel: el('generate-panel'), generateState: el('generate-state'),
		timesPlayed: el('times-played'), timesHint: el('times-hint'),
		firstRound: el('first-round'), firstHour: el('first-hour'), firstMinute: el('first-minute'),
		daysBetween: el('days-between'), perRound: el('per-round'), tablesPer: el('tables-per'), tablesAvailable: el('tables-available'),
		generateBtn: el('generate-btn'), clearBtn: el('clear-btn'),
		planner: el('planner'), calViews: el('cal-views'), dates: el('dates'), cal: el('cal'), undated: el('undated'),
		dayView: el('day-view'), dayActions: el('day-actions'), dayMove: el('day-move'),
		dayTitle: el('day-title'), dayTable: el('day-table'), dayEmpty: el('day-empty'),
		addPanel: el('add-panel'), addTo: el('add-to'),
		addRound: el('add-round'), addDate: el('add-date'), addHour: el('add-hour'), addMinute: el('add-minute'),
		addHome: el('add-home'), addAway: el('add-away'), addBtn: el('add-btn'),
		fFrom: el('f-from'), fTo: el('f-to'), fTeam: el('f-team'), fStatus: el('f-status'), allCards: el('all-cards'),
		foldAll: el('fold-all'),
		views: el('fx-views'), allGroup: el('all-group'),
		allView: el('all-view'), allTable: el('all-table'), empty: el('fixtures-empty'), allNone: el('all-none'),
		status: el('fx-status')
	};

	const missing = Object.entries(els).filter(([, v]) => !v).map(([k]) => k);
	if (missing.length) {
		TDC.error(AREA, 'the fixtures page is missing expected elements: ' + missing.join(', '));
		return;
	}

	const seasonId = new URLSearchParams(location.search).get('s');

	// Every read that needs only the season, defined once: started together by
	// startReads (TDC.readEarly) and each taken by its loader (TDC.read), in the
	// order the loaders always ran (UV, 16 Nov: as fast as it can load).
	const Q = {
		info: () => supabaseClient.rpc('tdc_league_season_info', { p_league_season_id: seasonId }),
		leaguePic: () => supabaseClient.from('tbl_league_seasons').select('tbl_leagues(picture_path)').eq('id', seasonId).maybeSingle(),
		mine: () => supabaseClient.rpc('tdc_my_leagues', { p_limit: 200 }),
		teams: () => supabaseClient.rpc('tdc_league_season_teams', { p_league_season_id: seasonId }),
		pics: () => supabaseClient.from('tbl_teams').select('id, picture_path').eq('league_season_id', seasonId),
		fixtures: () => supabaseClient.rpc('tdc_league_fixtures', { p_league_season_id: seasonId }),
		// A singles league's players, each in their team of one's place (19 Nov).
		rosters: () => supabaseClient.rpc('tdc_league_season_rosters', { p_league_season_id: seasonId }),
		readiness: () => supabaseClient.rpc('tdc_league_season_readiness', { p_league_season_id: seasonId })
	};
	const take = (key) => TDC.read('fixtures:' + key, Q[key]);
	// Readiness is started too, though only the director's Schedule uses it: it
	// costs no waiting, and is dropped unread otherwise.
	function startReads(withInfo) {
		const keys = ['mine', 'teams', 'pics', 'fixtures', 'readiness'];
		if (withInfo) keys.unshift('info', 'leaguePic');
		for (const k of keys) TDC.readEarly('fixtures:' + k, Q[k]);
	}

	// ─── State ───
	let fixtures = [];
	let teams = [];
	let teamById = new Map();
	let teamPictures = new Map(); // team id -> picture_path, or null
	let mayRun = false;
	let iRunIt = false;
	let making = false;   // on Make the schedule (applyMode)
	let myTeamId = null;        // so a captain can find their own night
	// A singles league (team size 1, 19 Nov): each team is one player, shown
	// by their name and face, and a night is a singles match on /match/.
	let singles = false;
	let singlesPlayer = new Map(); // team id -> { player_id, display_name, avatar_path }
	let selected = null;        // { day: 'YYYY-MM-DD' } or { round: n } (a round with no date)
	let moving = null;          // '<where>:<fixture id>', the one fixture being moved
	let movingNight = false;    // the chosen night's own Move is open
	let centreCal = true;       // bring the chosen night's month into view on the next draw
	const tableSaves = new Map();   // fixture id -> timer: a held chevron saves once, when it stops

	// ─── Fading ───
	// What changes on the page fades out and the new fades in (UV, 24 Oct), in
	// the controls' reveal time; at once for somebody who asked for less
	// motion. The last of several quick changes wins.
	const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
	function revealMs() {
		if (lessMotion.matches) return 0;
		const v = getComputedStyle(document.documentElement).getPropertyValue('--control-reveal').trim();
		const n = parseFloat(v);
		if (isNaN(n)) return 0;
		return v.endsWith('ms') ? n : n * 1000;
	}
	let fadeRun = 0;
	function fade(targets, change) {
		const ms = revealMs() / 2;
		const run = ++fadeRun;
		if (!ms) { change(); return; }
		for (const t of targets) t.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, fill: 'forwards' });
		setTimeout(() => {
			if (run !== fadeRun) return;
			change();
			for (const t of targets) {
				t.getAnimations().forEach((a) => a.cancel());
				t.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms });
			}
		}, ms);
	}
	function fadeIn(target) {
		const ms = revealMs();
		if (target && ms) target.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms });
	}

	const node = (tag, cls, text) => {
		const n = document.createElement(tag);
		if (cls) n.className = cls;
		if (text !== undefined) n.textContent = text;
		return n;
	};

	// ─── Dates ───
	// A fixture's night is its local calendar day; the key is that day as
	// YYYY-MM-DD, which also sorts.
	const pad = (n) => String(n).padStart(2, '0');
	const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
	const dateOfKey = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
	const time24 = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
	const longDate = (key) => dateOfKey(key).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
	// A player's round labels alone write the date DD/MM/YY (UV, 11 Nov).
	const shortDate = (d) => d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: '2-digit' });
	// A player's round as two grey labels over its card (UV, 11 Nov): the round
	// on the left, its date and time on the right.
	function roundLabel(target, roundText, whenText) {
		target.replaceChildren(node('span', 'fx-round-no', roundText), node('span', 'fx-round-when', whenText));
	}

	function dayKey(iso) {
		const d = new Date(iso);
		if (isNaN(d)) { TDC.error(AREA, 'unreadable fixture date: ' + iso); return null; }
		return keyOf(d);
	}

	// The value most of a list holds: a round's night is whatever most of its
	// games are on, so one moved game does not relabel the whole round.
	function mostCommon(values) {
		const counts = new Map();
		for (const v of values) if (v !== null && v !== undefined) counts.set(v, (counts.get(v) || 0) + 1);
		let best = null;
		for (const [v, c] of counts) if (best === null || c > counts.get(best)) best = v;
		return best;
	}

	// The other way: a local "YYYY-MM-DDTHH:MM" pinned to a real moment.
	// Date() reads it as local time, which is exactly right for "half seven
	// where the person is standing".
	function fromInput(value, label) {
		const raw = (value || '').trim();
		if (!raw) return null;
		const d = new Date(raw);
		if (isNaN(d.getTime())) {
			TDC.status(els.status, `"${label}" could not be read as a date.`, 'error');
			return undefined;
		}
		return d.toISOString();
	}

	// A date field and an hour and minute stepper, put back together as the
	// local time they mean. '' for no date; 'x' for an hour or minute that is
	// not one, which fromInput then refuses.
	function joinDateTime(date, hour, minute) {
		if (!date) return '';
		const h = parseInt(hour, 10);
		const m = parseInt(minute, 10);
		if (isNaN(h) || h < 0 || h > 23 || isNaN(m) || m < 0 || m > 59) return 'x';
		return `${date}T${pad(h)}:${pad(m)}`;
	}

	// A fixture's state, shown as the strip down the left of its row (as the
	// leagues list shows a season's): no match yet, a match made and not
	// started, playing, finished, abandoned. A bye has none.
	const STATE = {
		none: 'Not started',
		scheduled: 'Match made',
		in_progress: 'Playing',
		complete: 'Finished',
		reopened: 'Re-opened',
		abandoned: 'Abandoned'
	};
	const stateOf = (f) => f.is_bye ? 'bye' : (f.match_id ? f.match_status : 'none');

	// A match is complete only once both captains have signed it, and from
	// then on its fixture cannot be moved, re-tabled or have its match taken
	// off (the database refuses the last; 20261025072000). A signed night
	// changed since reads 'reopened' (UV, 29 Oct): still locked here, its
	// card open until it is signed again or the change is undone.
	const signed = (f) => !!f.match_id && (f.match_status === 'complete' || f.match_status === 'reopened');

	const plural = (n, one) => (n === 1 ? '1 ' + one : (n || 0) + ' ' + one + 's');

	// ─── The season ───
	async function loadInfo() {
		const { data, error } = await take('info');
		if (error) { TDC.showSupabaseError(AREA, error, els.status); return false; }

		const info = (data || [])[0];
		if (!info) {
			TDC.error(AREA, 'no league season with that id. Check the link.', { seasonId }, els.status);
			return false;
		}

		// The heading as the Standings tab's (UV, 18 Nov): the league's shield,
		// the league · the season · the venue on one line (TDC.leagueLine). The
		// picture is read with the info, as the Standings tab reads it.
		const pic = await take('leaguePic');
		if (pic.error) { TDC.showSupabaseError(AREA, pic.error, els.status); return false; }
		const picture = (pic.data && pic.data.tbl_leagues && pic.data.tbl_leagues.picture_path) || null;
		TDC.leagueLine(els.name, { picture, league: info.league_name, season: info.name, venues: info.venues });
		mayRun = !!info.i_run_it;
		singles = !!(info.rules && info.rules.team_size === 1);
		applyMode();
		return true;
	}

	// The director's controls show on Run the schedule alone; on Fixtures
	// whoever runs the league sees what a player sees (UV, 10 Nov). Make the
	// schedule (UV, 24 Nov: a page of its own, as a tournament's Generate the
	// draw) is the Make the schedule group, always open, over the fixtures as a
	// player sees them: making. True if either changed.
	function applyMode() {
		const was = iRunIt, wasMaking = making;
		making = mayRun && TDCLeagueNav.tab() === 'make-schedule';
		iRunIt = mayRun && TDCLeagueNav.managing() && !making;
		els.generatePanel.hidden = !making;
		if (making) els.generatePanel.open = true;
		els.addPanel.hidden = !iRunIt;
		// A player's page looks like the Season tab (UV, 10 Nov); the director's
		// is to be reworked later, and keeps its look until then.
		els.planner.closest('.league-panel').classList.toggle('fx-player', !iRunIt);
		els.cal.classList.toggle('lj-cal', !iRunIt);
		els.dayTitle.classList.toggle('fx-round-label', !iRunIt);
		els.views.hidden = iRunIt;
		showView(fxView, false);
		return was !== iRunIt || wasMaking !== making;
	}

	// A player's Planner and All fixtures are tabs (UV, 10 Nov), the choice
	// kept per device; the director's Schedule keeps the two folding groups.
	const VIEW_KEY = 'tdc.fixtures.view';
	let fxView = 'planner';
	try { if (localStorage.getItem(VIEW_KEY) === 'all') fxView = 'all'; } catch (err) { /* private window: the default */ }

	function showView(next, animate) {
		fxView = next;
		for (const b of els.views.querySelectorAll('[data-fx-view]')) {
			b.setAttribute('aria-pressed', b.dataset.fxView === next ? 'true' : 'false');
		}
		if (iRunIt) {
			els.planner.hidden = false;
			els.allGroup.hidden = false;
			return;
		}
		els.planner.open = true;
		els.allGroup.open = true;
		els.planner.hidden = next !== 'planner';
		els.allGroup.hidden = next !== 'all';
		if (animate) fadeIn(next === 'all' ? els.allGroup : els.planner);
	}

	els.views.addEventListener('click', (e) => {
		const b = e.target.closest('[data-fx-view]');
		if (!b || b.dataset.fxView === fxView) return;
		showView(b.dataset.fxView, true);
		try { localStorage.setItem(VIEW_KEY, fxView); } catch (err) { /* kept for this visit only */ }
	});

	// A player's team names stay on one line, every one the same size (UV, 11
	// Nov: shrinking a long one was tried and dropped); one too long for its
	// room runs sideways and back, as on the Season tab's cards (UV, 10 Nov).
	function fitName(name) {
		if (!name.clientWidth) return;
		const over = name.firstChild.offsetWidth - name.clientWidth;
		name.classList.toggle('is-long', over > 1);
		name.style.setProperty('--run', -Math.max(over, 0) + 'px');
		name.style.setProperty('--run-time', (3 + Math.max(over, 0) / 25).toFixed(1) + 's');
	}
	// Both the name's room and its words are watched: the room no longer follows
	// the words (a name fills its side), so a font arriving after the first
	// look widens the words alone, and only watching them sees it (UV, 11 Nov:
	// long names were cut at the card's edge, neither faded nor running).
	const nameRoom = new ResizeObserver((seen) => seen.forEach((e) => {
		const name = e.target.closest('.fx-name');
		if (name) fitName(name);
	}));
	const fitAllNames = () => document.querySelectorAll('.fx-player .fx-name').forEach(fitName);
	document.fonts.ready.then(fitAllNames);
	// The names' bold face may load only once they are drawn: look again then,
	// and after every redraw once the fonts it asked for are in and it is laid out.
	document.fonts.addEventListener('loadingdone', fitAllNames);
	const refitNames = () => { if (!iRunIt) document.fonts.ready.then(() => requestAnimationFrame(fitAllNames)); };

	// ─── Readiness, said before the button is pressed ───
	// The database refuses a schedule built on people who have not confirmed.
	// Saying so here as well means the director reads it as a state of the
	// league rather than as a failure.
	async function loadReadiness() {
		if (!making) return true;

		const { data, error } = await take('readiness');
		if (error) { TDC.showSupabaseError(AREA, error, els.status); return false; }

		const r = (data || [])[0];
		if (!r) { els.generateState.textContent = ''; return true; }

		const noCap = r.teams_no_captain || [];

		// Confirmation is reported, never required — the database stopped
		// refusing on it on 23 Oct and this button has no business doing it
		// either. The only thing that actually stops a schedule is not having
		// two teams with players in them.
		const waiting = r.waiting
			? ' Still to confirm: ' + (r.waiting_names || []).join(', ') + '.'
			: '';
		const capNote = noCap.length
			? ' No captain for ' + noCap.join(', ') + ', so you will be setting their lineups yourself.'
			: '';

		if (!r.active_players) {
			els.generateState.textContent = 'Nobody has been added to this league yet.';
			els.generateBtn.disabled = true;
		} else if (teams.length < 2) {
			els.generateState.textContent = (teams.length === 1 ? '1 team' : teams.length + ' teams')
				+ ' so far. A league needs at least two.' + waiting;
			els.generateBtn.disabled = true;
		} else {
			els.generateState.textContent = r.active_players + ' players across '
				+ teams.length + ' teams.' + waiting + capNote;
			els.generateBtn.disabled = false;
		}

		return true;
	}

	// ─── Teams ───
	// Which team, if any, this person plays for in this season. Used only to
	// mark their own fixtures and label the card button: the card page does
	// its own permission checks.
	async function loadMyTeam() {
		const { data, error } = await take('mine');
		if (error) { TDC.showSupabaseError(AREA, error, els.status); return false; }
		const mine =(data || []).find((l) => l.league_season_id === seasonId);
		myTeamId = mine ? mine.my_team_id : null;
		return true;
	}

	// Rebuilds a menu's options, keeping what was chosen if it is still there.
	// The selects are pills (tdc-controls), which follow their options.
	function fillSelect(select, options, fallback) {
		// An empty select's value is '' too, which is the bye's: only a select
		// that already had options has a choice to keep.
		const was = select.options.length ? select.value : null;
		select.replaceChildren(...options.map(([value, text]) => new Option(text, value)));
		select.value = options.some(([value]) => value === was) ? was : fallback;
	}

	async function loadTeams() {
		const { data, error } = await take('teams');
		if (error) { TDC.showSupabaseError(AREA, error, els.status); return false; }
		teams = data || [];
		teamById = new Map(teams.map((t) => [t.team_id, t]));

		// Each team's own picture (29 Oct), straight from tbl_teams, which every
		// signed-in user may read; the teams function does not carry it.
		const pics = await take('pics');
		if (pics.error) { TDC.showSupabaseError(AREA, pics.error, els.status); return false; }
		teamPictures = new Map((pics.data || []).map((t) => [t.id, t.picture_path]));

		// Singles: each team's player, the active one first (a season switched
		// from teams may still have a team of several until the director
		// sorts it out; the database refuses to start such a night).
		singlesPlayer = new Map();
		if (singles) {
			const r = await take('rosters');
			if (r.error) { TDC.showSupabaseError(AREA, r.error, els.status); return false; }
			for (const p of (r.data || []).filter((x) => x.status !== 'withdrawn').sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1))) {
				if (!singlesPlayer.has(p.team_id)) singlesPlayer.set(p.team_id, p);
			}
		}

		const named = teams.map((t) => [t.team_id, sideName(t.team_id, t.name)]);
		if (iRunIt) {
			fillSelect(els.addHome, named, named.length ? named[0][0] : '');
			fillSelect(els.addAway, named.concat([['', 'Bye']]), named.length > 1 ? named[1][0] : '');
		}
		fillSelect(els.fTeam, [['', 'All teams']].concat(named), '');
		return true;
	}

	// ─── The fixtures ───
	async function loadFixtures() {
		const { data, error } = await take('fixtures');
		if (error) { TDC.showSupabaseError(AREA, error, els.status); return false; }
		fixtures = data || [];
		// A score a re-read changed fades out and in (UV, 29 Oct); not on the
		// first draw.
		const snap = drawnOnce ? TDC.liveSnapshot(els.planner.closest('.league-panel') || document) : null;
		renderFixtures();
		TDC.liveFade(els.planner.closest('.league-panel') || document, snap);
		drawnOnce = true;
		watchLive();
		return true;
	}

	// ─── Live ───
	// Anybody on the page follows the night as it is played (UV, 25 Oct). A
	// match not yet finished is watched; every frame written bumps its
	// card_version, so its row in tbl_matches changing is the one signal
	// needed, and the fixtures are read again. A finished match is read with
	// the rest and never watched. As on the bracket, coming back to the page
	// or back online re-reads too, so an event missed while the phone was
	// locked costs nothing.
	let liveChannel = null;
	let liveKey = '';
	let liveSet = new Set();
	let liveTimer = null;
	let drawnOnce = false;   // a re-read after the first draw fades the scores that changed

	const liveMatchIds = () => fixtures
		.filter((f) => f.match_id && ['scheduled', 'in_progress', 'reopened'].includes(f.match_status))
		.map((f) => f.match_id);

	// payload is null when this is a catch-up rather than a pushed event.
	function onLive(payload) {
		if (payload && payload.new && !liveSet.has(payload.new.id)) return;
		clearTimeout(liveTimer);
		liveTimer = setTimeout(function again() {
			// Not under the director's hands: a write going out, a move open or
			// a table number about to save. Try again shortly.
			if (writeQueue.pending || moving || movingNight || tableSaves.size) {
				liveTimer = setTimeout(again, 2000);
				return;
			}
			loadFixtures();
		}, 400);
	}

	function watchLive() {
		const ids = liveMatchIds();
		const key = ids.slice().sort().join(',');
		if (key === liveKey) return;

		stopLive();
		liveKey = key;
		liveSet = new Set(ids);
		if (!ids.length) return;

		// A server-side filter keeps the socket quiet, but a long one may pass
		// its length limit; a big night drops it and sorts on arrival instead.
		const filter = ids.length <= 20 ? { filter: 'id=in.(' + ids.join(',') + ')' } : {};
		liveChannel = supabaseClient
			.channel('fixtures:' + seasonId)
			.on('postgres_changes', Object.assign({ event: 'UPDATE', schema: 'public', table: 'tbl_matches' }, filter), onLive)
			.subscribe((status) => {
				if (status === 'SUBSCRIBED') return;
				// Not fatal: the page works, it just stops following the night
				// until it is shown again. Said rather than left to go stale.
				if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
					console.error('[' + AREA + '] live scores are not running (' + status + ').');
				}
			});
	}

	function stopLive() {
		clearTimeout(liveTimer);
		if (!liveChannel) return;
		supabaseClient.removeChannel(liveChannel);
		liveChannel = null;
		liveKey = '';
	}

	// Always, not only while something is watched: a match started elsewhere
	// is only found by reading again. Hidden, the socket is let go (3 Nov:
	// battery) and taken up again when shown; the read covers the gap.
	let signedOut = false;      // this tab asks them to sign in, and reads nothing (UV, 10 Nov)
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState !== 'visible') { stopLive(); return; }
		if (seasonId && !signedOut) { watchLive(); onLive(null); }
	});
	window.addEventListener('online', () => { if (seasonId && !signedOut) onLive(null); });

	// Every night something is played, YYYY-MM-DD → its fixtures in the
	// server's order.
	function nights() {
		const map = new Map();
		for (const f of fixtures) {
			if (!f.scheduled_at) continue;
			const key = dayKey(f.scheduled_at);
			if (!key) continue;
			if (!map.has(key)) map.set(key, []);
			map.get(key).push(f);
		}
		return map;
	}

	// Rounds with a fixture that has no date, in order.
	function undatedRounds() {
		return [...new Set(fixtures.filter((f) => !f.scheduled_at).map((f) => f.round))].sort((a, b) => a - b);
	}

	const nextRound = () => fixtures.reduce((m, f) => Math.max(m, f.round), 0) + 1;

	// The night the planner opens on: the next one from today, else the last;
	// a round with no date when nothing is dated; a new round when there is
	// nothing at all.
	function defaultSelection(map) {
		const keys = [...map.keys()].sort();
		const today = keyOf(new Date());
		const next = keys.find((k) => k >= today) || keys[keys.length - 1];
		if (next) return { day: next };
		const r = undatedRounds()[0];
		return { round: r || nextRound() };
	}

	// A choice that no longer exists after a re-read (its last game was moved
	// or removed) falls back to the default rather than showing nothing.
	function checkSelection(map) {
		if (selected && selected.day && map.has(selected.day)) return;
		if (selected && selected.round && (undatedRounds().includes(selected.round) || selected.round === nextRound())) return;
		selected = defaultSelection(map);
		centreCal = true;
	}

	function selectedFixtures(map) {
		if (selected.day) return map.get(selected.day) || [];
		return fixtures.filter((f) => f.round === selected.round && !f.scheduled_at);
	}

	// Where a fixture added now goes by default: the chosen night's round and
	// time, or the chosen round with no date.
	function addTarget(map) {
		if (selected.day) {
			const rows = map.get(selected.day) || [];
			return { round: mostCommon(rows.map((f) => f.round)), at: mostCommon(rows.map((f) => f.scheduled_at)) };
		}
		return { round: selected.round, at: null };
	}

	// Every round there is, then a new one (UV, 30 Nov): the Round menus of
	// Add a fixture and a fixture's Edit.
	function roundOptions() {
		const rounds = [...new Set(fixtures.map((f) => f.round))].sort((a, b) => a - b);
		return rounds.map((r) => [String(r), 'Round ' + r]).concat([[String(nextRound()), 'New round']]);
	}

	// A round's night, as most of its games have it; null for none (a new round).
	const roundAt = (round) => mostCommon(fixtures.filter((f) => f.round === round).map((f) => f.scheduled_at));

	// A date field and its hour and minute steppers set to a moment; a moment
	// of null empties the date and leaves the time.
	function setWhen(date, hour, minute, at) {
		const d = at ? new Date(at) : null;
		date.value = d ? keyOf(d) : '';
		if (d) { hour.value = String(d.getHours()); minute.value = String(d.getMinutes()); }
	}

	function renderFixtures() {
		const map = nights();
		checkSelection(map);

		els.empty.hidden = !!fixtures.length;
		els.clearBtn.hidden = !fixtures.length || !making;

		renderCalendar(map);
		renderUndated();
		renderDay(map);
		renderAll();
	}

	// ─── The calendar ───
	// The months from the first night to the last, side by side; this month
	// alone when nothing has a date. A week starts on Monday.
	function renderCalendar(map) {
		const keys = [...map.keys()].sort();
		const first = keys.length ? dateOfKey(keys[0]) : new Date();
		const last = keys.length ? dateOfKey(keys[keys.length - 1]) : new Date();
		const today = keyOf(new Date());

		// Each night in its state's colour, as the Season tab's calendar
		// (league-season.js, renderNights; UV, 16 Nov): live yellow, the next
		// glowing, a played or past night grey in a grey pill.
		const now = Date.now();
		const upcoming = fixtures.map((f) => f.scheduled_at && new Date(f.scheduled_at))
			.filter((d) => d && d.getTime() >= now).sort((a, b) => a - b)[0];
		const nextKey = upcoming ? keyOf(upcoming) : null;
		const stateOfNight = (key, rows) => {
			const games = rows.filter((f) => !f.is_bye);
			const played = games.filter((f) => f.match_status === 'complete' || f.match_status === 'reopened').length;
			if (games.some((f) => f.match_status === 'in_progress')) return 'live';
			if (key === nextKey) return 'next';
			return (games.length && played === games.length) || key < today ? 'done' : 'later';
		};
		const states = new Map(keys.map((k) => [k, stateOfNight(k, map.get(k))]));
		renderDates(keys, states);

		const months = [];
		for (let m = new Date(first.getFullYear(), first.getMonth(), 1);
			m <= last; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
			months.push(m);
		}

		let chosenMonth = null;
		els.cal.replaceChildren(...months.map((m) => {
			const box = node('div', 'cal-month');
			box.append(node('div', 'cal-month-name',
				m.toLocaleDateString([], { month: 'long', year: 'numeric' })));

			const table = node('table', 'cal');
			const head = table.createTHead().insertRow();
			// Plain headings, the weekend's too (UV, 11 Nov; they were badges).
			['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].forEach((d) => head.append(node('th', null, d)));

			const body = table.createTBody();
			const days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
			const lead = (m.getDay() + 6) % 7;
			let tr = body.insertRow();
			for (let i = 0; i < lead; i++) tr.insertCell();
			for (let d = 1; d <= days; d++) {
				if (tr.cells.length === 7) tr = body.insertRow();
				const key = keyOf(new Date(m.getFullYear(), m.getMonth(), d));
				const td = tr.insertCell();
				const rows = map.get(key);
				if (rows) {
					const b = node('button', 'cal-day is-' + states.get(key), String(d));
					b.type = 'button';
					b.dataset.day = key;
					const rounds = [...new Set(rows.map((f) => f.round))].join(' and ');
					b.setAttribute('aria-label', `${longDate(key)}, round ${rounds}, ${plural(rows.length, 'fixture')}`);
					const on = selected.day === key;
					b.setAttribute('aria-pressed', on ? 'true' : 'false');
					if (on) { b.classList.add('on'); chosenMonth = box; }
					td.append(b);
				} else {
					td.append(node('span', 'cal-num', String(d)));
				}
				if (key === today) td.classList.add('cal-today');
			}
			while (tr.cells.length < 7) tr.insertCell();

			box.append(table);
			return box;
		}));

		if (centreCal && chosenMonth) {
			els.cal.scrollLeft = chosenMonth.offsetLeft - (els.cal.clientWidth - chosenMonth.offsetWidth) / 2;
		}
		centreCal = false;
	}

	// ─── The dates ───
	// Every night as a short date in a sideways pill (UV, 18 Nov), each in its
	// state's colour as on the calendar; the chosen one carries the pill's
	// thumb (tdc-controls.js). A new set of nights builds a new pill, so the
	// controls see it arrive with its buttons and give it a thumb; a new
	// choice only moves aria-pressed, so the thumb slides.
	function renderDates(keys, states) {
		const sig = keys.map((k) => k + states.get(k)).join(',');
		let bar = els.dates.firstElementChild;
		if (!bar || bar.dataset.sig !== sig) {
			if (!keys.length) { els.dates.replaceChildren(); return; }
			bar = node('div', 'cp-views fx-dates');
			bar.setAttribute('role', 'group');
			bar.setAttribute('aria-label', 'Nights');
			bar.dataset.sig = sig;
			bar.append(...keys.map((key) => {
				const b = node('button', 'cp-view fx-date-pill is-' + states.get(key), shortDate(dateOfKey(key)));
				b.type = 'button';
				b.dataset.day = key;
				b.setAttribute('aria-label', longDate(key));
				return b;
			}));
			els.dates.replaceChildren(bar);
		}
		let on = null;
		for (const b of bar.querySelectorAll('[data-day]')) {
			const pressed = b.dataset.day === selected.day;
			b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
			if (pressed) on = b;
		}
		if (centreCal && on) centreIn(bar, on);
	}

	// Brings a chosen item to the middle of its sideways scroller.
	function centreIn(scroller, item) {
		scroller.scrollLeft = item.offsetLeft - (scroller.clientWidth - item.offsetWidth) / 2;
	}

	// Dates or Calendar (UV, 18 Nov), Dates on opening. Hidden, the other has
	// no width to centre in, so the chosen night is brought into view each
	// time one is shown.
	function showCalView(next) {
		for (const b of els.calViews.querySelectorAll('[data-cal-view]')) {
			b.setAttribute('aria-pressed', b.dataset.calView === next ? 'true' : 'false');
		}
		els.dates.hidden = next !== 'dates';
		els.cal.hidden = next !== 'calendar';
		if (next === 'calendar') {
			const on = els.cal.querySelector('.cal-day.on');
			const month = on && on.closest('.cal-month');
			if (month) centreIn(els.cal, month);
		} else {
			const bar = els.dates.firstElementChild;
			const on = bar && bar.querySelector('[aria-pressed="true"]');
			if (on) centreIn(bar, on);
		}
	}
	els.calViews.addEventListener('click', (e) => {
		const b = e.target.closest('[data-cal-view]');
		if (b && b.getAttribute('aria-pressed') !== 'true') showCalView(b.dataset.calView);
	});

	// Rounds with no date, and a new round for the director, under the
	// calendar: a night with no date cannot be marked on it.
	function renderUndated() {
		const rounds = undatedRounds();
		const chips = rounds.map((r) => [r, 'Round ' + r + ' · no date']);
		if (iRunIt) chips.push([nextRound(), 'New round']);

		els.undated.hidden = !chips.length;
		els.undated.replaceChildren(...chips.map(([r, text]) => {
			const b = node('button', 'btn btn-sm ' + (selected.round === r ? 'btn-primary' : 'btn-secondary'), text);
			b.type = 'button';
			b.dataset.round = r;
			b.setAttribute('aria-pressed', selected.round === r ? 'true' : 'false');
			return b;
		}));
	}

	// ─── The chosen night ───
	function renderDay(map) {
		const rows = selectedFixtures(map);
		const target = addTarget(map);

		if (selected.day) {
			const rounds = [...new Set(rows.map((f) => f.round))].sort((a, b) => a - b);
			const time = mostCommon(rows.map((f) => time24(new Date(f.scheduled_at))));
			const roundText = rounds.length > 1 ? 'Rounds ' + rounds.join(' and ') : 'Round ' + rounds[0];
			if (iRunIt) els.dayTitle.textContent = roundText + ' · ' + longDate(selected.day) + (time ? ' · ' + time : '');
			else roundLabel(els.dayTitle, roundText, shortDate(dateOfKey(selected.day)) + (time ? ' · ' + time : ''));
		} else if (iRunIt) {
			els.dayTitle.textContent = 'Round ' + selected.round + ' · no date';
		} else {
			roundLabel(els.dayTitle, 'Round ' + selected.round, 'No date');
		}
		els.dayTitle.hidden = !fixtures.length && !iRunIt;

		renderNightActions(rows);

		const dayTime = selected.day ? mostCommon(rows.map((f) => time24(new Date(f.scheduled_at)))) : null;
		els.dayTable.replaceChildren(...rowsWithSessions(rows, 'day', dayTime));
		els.dayTable.hidden = !rows.length;
		wakeIcons(els.dayTable);
		refitNames();
		els.dayEmpty.hidden = !!rows.length;
		els.dayEmpty.textContent = !fixtures.length && !iRunIt
			? 'No fixtures yet.'
			: 'No fixtures in this round yet.' + (iRunIt ? ' Add one below.' : '');

		if (iRunIt) renderAdd(map, target);
	}

	// Add a fixture's Round, date and time: set to the planner's night when the
	// night chosen changes, left as the director set them otherwise.
	let addFor = null;
	function renderAdd(map, target) {
		fillSelect(els.addRound, roundOptions(), String(target.round));
		const key = JSON.stringify(selected);
		if (key !== addFor) {
			addFor = key;
			els.addRound.value = String(target.round);
			setWhen(els.addDate, els.addHour, els.addMinute, target.at);
		}
		showAddTables(map);
	}

	// What the add controls say now, without reporting: { round, at } with at
	// a local date and time, '' for none, or 'x' for a time that is not one.
	const addChoice = () => ({
		round: parseInt(els.addRound.value, 10),
		at: joinDateTime(els.addDate.value, els.addHour.value, els.addMinute.value)
	});

	// The tables it would be given, said under the controls.
	function showAddTables(map) {
		const c = addChoice();
		const tables = c.at === 'x' ? [] : addTables(map, { round: c.round, at: c.at || null });
		els.addTo.textContent = tables.length ? (tables.length === 1 ? 'On table ' : 'On tables ') + tables.join(', ') + '.' : '';
		els.addTo.hidden = !tables.length;
	}

	// The night's own Start, Move and Remove, acting on every fixture in it
	// (UV, 24 Oct). Start leaves byes and fixtures with a match; Remove leaves
	// fixtures with a match, which have to be taken off first.
	function renderNightActions(rows) {
		const startable = rows.filter((f) => !f.is_bye && !f.match_id).length;
		const removable = rows.filter((f) => !f.match_id).length;
		// The same icons as a fixture's, each with a caption: these act on
		// the whole night.
		const buttons = [];
		const button = (action, icon, caption, label, tone) => {
			const box = node('div', 'fx-night-btn');
			box.append(iconButton(icon, label, tone, { night: action }, 'night:' + action),
				node('span', 'fx-night-caption', caption));
			return box;
		};
		if (iRunIt && rows.length) {
			if (startable) buttons.push(button('start', 'play', 'Start all (' + startable + ')', 'Start every match on this night', ''));
			buttons.push(movingNight
				? button('move', 'cross', 'Close', 'Close the night’s move', '')
				: button('move', 'calendar', selected.day ? 'Move all' : 'Date all', 'Move every fixture on this night', ''));
			if (removable) buttons.push(button('remove', 'cross', 'Remove all (' + removable + ')', 'Remove every fixture on this night', 'danger'));
		}
		els.dayActions.replaceChildren(...buttons);
		els.dayActions.hidden = !buttons.length;
		wakeIcons(els.dayActions);

		els.dayMove.replaceChildren();
		if (!movingNight || !iRunIt || !rows.length) { movingNight = false; return; }
		const first = rows.find((f) => f.scheduled_at);
		const at = first ? new Date(mostCommon(rows.map((f) => f.scheduled_at))) : null;
		const box = node('div', 'fx-night-move');
		box.append(dateTimeRow('night', at, selected.day || ''));
		const row = node('div', 'btn-row');
		const save = node('button', 'btn btn-primary btn-sm', 'Move the night');
		save.type = 'button';
		save.dataset.night = 'save';
		const cancel = node('button', 'btn btn-secondary btn-sm', 'Cancel');
		cancel.type = 'button';
		cancel.dataset.night = 'cancel';
		row.append(save, cancel);
		box.append(row);
		els.dayMove.append(box);
	}

	// A date control and the time as two steppers, as the schedule's first
	// round has them: for moving one fixture and for moving a night.
	function dateTimeRow(id, at, fallbackDay) {
		const row = node('div', 'field-row');
		row.dataset.row = 'move-' + id;

		const dateField = node('div', 'field');
		const dateLabel = node('label', null, 'Played on');
		dateLabel.htmlFor = 'move-' + id + '-date';
		const date = document.createElement('input');
		date.type = 'date';
		date.id = 'move-' + id + '-date';
		date.dataset.control = 'date';
		date.value = at ? keyOf(at) : fallbackDay;
		dateField.append(dateLabel, date);

		const timeField = node('div', 'field');
		const timeLabel = node('label', null, 'Time');
		timeLabel.htmlFor = 'move-' + id + '-hour';
		const pair = node('span', 'time-pair');
		const stepper = (suffix, max, step, value, label) => {
			const n = document.createElement('input');
			n.type = 'number';
			n.id = 'move-' + id + '-' + suffix;
			n.inputMode = 'numeric';
			n.min = '0';
			n.max = String(max);
			n.step = String(step);
			n.value = String(value);
			n.dataset.control = 'stepper';
			n.setAttribute('aria-label', label);
			return n;
		};
		pair.append(
			stepper('hour', 23, 1, at ? at.getHours() : 19, 'Hour'),
			node('span', 'time-sep', ':'),
			stepper('minute', 59, 5, at ? at.getMinutes() : 30, 'Minute'));
		timeField.append(timeLabel, pair);
		row.append(dateField, timeField);
		return row;
	}

	const readDateTime = (id) => fromInput(joinDateTime(
		el('move-' + id + '-date').value, el('move-' + id + '-hour').value, el('move-' + id + '-minute').value), 'Played on');

	// A side's score in a fixture, marked so a live re-read that changes it
	// fades it out and in (TDC.liveFade, UV 29 Oct).
	function liveScore(f, side) {
		const score = node('span', 'fx-score fx-score-' + side, String((side === 'home' ? f.home_frames : f.away_frames) || 0));
		score.dataset.live = 'fx|' + f.fixture_id + '|' + side;
		return score;
	}

	// ─── A fixture ───
	// One table row (UV, 24 Oct): its state as a strip, home, its buttons
	// (with the score either side once there is one), away, all centred. Under
	// it the tables it is played on, the two in one outline, and a gap before
	// the next. A second row under it while it is being moved. A finished
	// fixture has no buttons: its whole box opens the card (25 Oct).
	function teamCell(teamId, name, side, linked, locked) {
		const td = node('td', 'fx-side fx-' + side);
		// To the season page with this team open and in view (UV, 24 Oct). Not
		// on a finished fixture, whose whole box opens the card (25 Oct).
		const team = node(linked ? 'a' : 'span', 'fx-team');
		const player = singles && singlesPlayer.get(teamId);
		// A singles player's name opens their profile (19 Nov).
		if (linked) team.href = player
			? '/players/?p=' + encodeURIComponent(player.player_id)
			: '/leagues/season/?s=' + encodeURIComponent(seasonId) + '&team=' + encodeURIComponent(teamId);
		const pic = node('span', 'team-pic');
		if (player) name = player.display_name;
		pic.append(player ? TDC.playerTeamPic(player.avatar_path, name) : TDC.teamPic(teamPictures.get(teamId)));
		const names = node('span', 'fx-names');
		const label = node('span', 'fx-name' + (teamId === myTeamId ? ' is-mine' : '') + (locked ? ' is-locked' : ''));
		label.append(node('span', 'lj-run', name));
		names.append(label);
		if (!iRunIt) { nameRoom.observe(label); nameRoom.observe(label.firstChild); }
		const t = teamById.get(teamId);
		if (t && iRunIt && !singles) names.append(node('span', 'fx-sub', plural(t.active_players, 'player')));
		team.append(pic, names);
		td.append(team);
		return td;
	}

	// [action, icon, what it does, tone]. The icons are the ring status set
	// (ring-status.js): play, calendar, cross, arrow, minus (UV, 24 Oct).
	function actions(f) {
		const items = [];
		// Signed by both captains, a night is locked: the card is all that is
		// left (UV, 25 Oct), and the whole fixture is its link, so no buttons.
		// Moving it is for the LD's approvals page. The one exception is Reset,
		// for whoever runs it (UV, 18 Nov): a signed night may be reset too.
		if (signed(f)) {
			if (iRunIt) items.push(['reset', 'undo', 'Reset the night', 'danger']);
			return items;
		}
		// The card is for whoever is playing, not only for the director: a
		// captain sets their lineup on it. It opens for anybody signed in and
		// decides for itself what they may do once they are there.
		if (f.match_id) {
			const mine = myTeamId && (f.home_team_id === myTeamId || f.away_team_id === myTeamId);
			items.push(['open', 'scorecard', singles ? (mine ? 'Open my match' : 'Open the match') : (mine ? 'Open my card' : 'Open the card'), '']);
		}
		if (!iRunIt) return items;
		if (!f.is_bye && !f.match_id) items.push(['start', 'play', 'Start the match', '']);
		if (f.match_id) items.push(['detach', 'minus', 'Take the match off', '']);
		// Back to lineups, still on the schedule (UV, 18 Nov).
		if (f.match_id) items.push(['reset', 'undo', 'Reset the night', 'danger']);
		// Edit (UV, 30 Nov): who plays, the round, the date and time, and a swap.
		const open = moving && moving.endsWith(':' + f.fixture_id);
		items.push(['move', open ? 'cross' : 'sliders', open ? 'Close' : 'Edit', '']);
		if (!f.match_id) items.push(['remove', 'cross', 'Remove it', 'danger']);
		return items;
	}

	// ─── Icon buttons ───
	// A round button with a ring icon, shown already drawn: a page load or a
	// redraw draws nothing in (UV, 16 Nov; it once drew in, a few hundred at a
	// time on a long Schedule). The ring is made once the button is on the
	// page (wakeIcons).
	function iconButton(icon, label, tone, data, key) {
		const b = node('button', 'fx-icon' + (tone ? ' fx-icon-' + tone : ''));
		b.type = 'button';
		b.title = label;
		b.setAttribute('aria-label', label);
		Object.assign(b.dataset, data, { icon, iconKey: key });
		const face = node('span', 'tdc-ring');
		face.innerHTML = TDCRing.svg();
		b.append(face);
		return b;
	}

	function wakeIcons(root) {
		for (const b of root.querySelectorAll('.fx-icon:not([data-awake])')) {
			b.dataset.awake = 'yes';
			const icon = b.dataset.icon;
			const face = b.querySelector('.tdc-ring');
			try {
				b.tdcRing = new TDCRing.RingStatus(face, {
					icons: [icon],
					labels: { [icon]: b.getAttribute('aria-label'), empty: b.getAttribute('aria-label'), loading: 'Working' },
					initial: icon
				});
			} catch (err) {
				TDC.error(AREA, 'an icon could not be drawn: ' + icon, err);
			}
		}
	}

	// A pressed button that saves is served by the site's one set of dots
	// (scripts/dots.js, TDC.writer's dots) until the save and the re-read are
	// back. The re-read draws the page again and throws the button away, so
	// the dots follow to the button now standing in its place (UV, 26 Oct):
	// the same one if it is still there, else that fixture's first (Start
	// becomes the card's arrow, Take off gives back Start), and trace its
	// icon there. With none left (the fixture removed, or the night emptied)
	// they finish where it was.
	function dotsFor(b) {
		const scope = b.dataset.night
			? '.fx-icon[data-night]'
			: `.fx-icon[data-fixture="${CSS.escape(b.dataset.fixture)}"][data-where="${CSS.escape(b.dataset.where)}"]`;
		const same = b.dataset.night ? `[data-night="${CSS.escape(b.dataset.night)}"]` : `[data-action="${CSS.escape(b.dataset.action)}"]`;
		return {
			dots: b,
			follow: () => document.querySelector(scope + same) || (b.dataset.night ? null : document.querySelector(scope)),
			leaves: true
		};
	}

	// A team's name, or in singles its player's name as it is now (the team
	// keeps the name it was given when it was made).
	function sideName(teamId, name) {
		const p = singles && singlesPlayer.get(teamId);
		return p ? p.display_name : name;
	}
	const fixtureName = (f) => f.is_bye
		? sideName(f.home_team_id, f.home_name) + '’s bye'
		: sideName(f.home_team_id, f.home_name) + ' : ' + sideName(f.away_team_id, f.away_name);

	// ─── A player's fixture says its state (UV, 11 Nov) ───
	// Scheduled (no match yet): a grey lock between grey names. Open for
	// lineups (a match made): a yellow checklist, names cream, a side that has
	// locked its lineup yellow. Lineups in and being played (both locked, a
	// frame in, or a signed card changed since): the scores yellow either side
	// of a yellow play. Completed: green names, the scores round a ":", the
	// winner's green and the loser's grey, no table. The checklist and the play
	// open the card. Abandoned: grey, as scheduled. Your own team stays blue.
	function playerState(f) {
		if (f.is_bye) return 'bye';
		if (!f.match_id) return 'scheduled';
		if (f.match_status === 'complete') return 'complete';
		if (f.match_status === 'abandoned') return 'abandoned';
		// A singles night has no lineups: once its match is made it is ready to play.
		if (singles || f.match_status === 'in_progress' || f.match_status === 'reopened' || (f.home_locked && f.away_locked)) return 'playing';
		return 'lineups';
	}

	function lockIcon() {
		const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		svg.setAttribute('viewBox', '30 34 40 40');
		svg.setAttribute('aria-hidden', 'true');
		for (const d of ['M34 52L66 52L66 70L34 70L34 52', 'M41 52L41 42C41 35 59 35 59 42L59 52']) {
			const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
			path.setAttribute('d', d);
			svg.append(path);
		}
		return svg;
	}

	function playerLine(f, state, key, where) {
		const line = node('div', 'fx-mid-line');
		const open = (icon, label) => iconButton(icon, label + ': ' + fixtureName(f), 'glow',
			{ action: 'open', fixture: f.fixture_id, where }, key + ':open');
		const hasFrames = (f.home_frames || 0) + (f.away_frames || 0) > 0;
		if (state === 'scheduled') {
			const lock = node('span', 'fx-p-lock');
			lock.title = 'Scheduled';
			lock.append(lockIcon(), node('span', 'visually-hidden', 'Scheduled'));
			line.append(lock);
		} else if (state === 'lineups') {
			line.append(open('checklist', 'Lineups being set, open the card'));
		} else if (state === 'playing') {
			line.append(liveScore(f, 'home'), open('play', singles ? 'Open the match' : 'Being played, open the card'), liveScore(f, 'away'));
		} else if (state === 'complete' || (state === 'abandoned' && hasFrames)) {
			const home = liveScore(f, 'home');
			const away = liveScore(f, 'away');
			if (state === 'complete') {
				// A draw has no loser: both green (Claude's).
				const h = f.home_frames || 0, a = f.away_frames || 0;
				home.classList.add(h >= a ? 'is-winner' : 'is-loser');
				away.classList.add(a >= h ? 'is-winner' : 'is-loser');
			}
			line.append(home, node('span', 'fx-v', ':'), away);
		} else {
			line.append(node('span', 'fx-v', ':'));
		}
		return line;
	}

	function fixtureRows(f, where, dayTime) {
		const key = where + ':' + f.fixture_id;
		const tr = node('tr', 'fx-row' + (f.is_bye ? ' fx-row-bye' : ''));
		const mine = myTeamId && (f.home_team_id === myTeamId || f.away_team_id === myTeamId);
		if (mine && iRunIt) tr.classList.add('fx-mine');
		// A finished fixture opens its card from anywhere in its box (UV, 25
		// Oct): both its rows carry the link, and the main row is what a
		// keyboard reaches.
		const done = signed(f);
		const linkUp = (row) => { row.classList.add('fx-link'); row.dataset.card = f.match_id; };
		if (done) {
			linkUp(tr);
			tr.tabIndex = 0;
			tr.setAttribute('role', 'link');
			tr.setAttribute('aria-label', (singles ? 'Open the match: ' : 'Open the card: ') + fixtureName(f) + ', ' + (f.home_frames || 0) + ' : ' + (f.away_frames || 0));
		}

		// The strip runs the fixture's whole height: its row and the tables
		// row under it (UV, 24 Oct). The director's alone: a player's fixtures
		// have no strip and no lock (UV, 11 Nov), until the match states are
		// settled.
		const state = stateOf(f);
		const strip = iRunIt ? node('td', 'fx-state fx-state-' + state) : null;
		if (strip) {
			strip.rowSpan = f.is_bye ? 1 : 2;
			if (state !== 'bye') {
				strip.title = STATE[state] || state;
				strip.append(node('span', 'visually-hidden', STATE[state] || state));
			}
		}

		// The middle: each side's score beside its team, the buttons between
		// them (UV, 25 Oct). A score shows once any frame has a result, or the
		// match is finished, whether or not the night is.
		const mid = node('td', 'fx-mid');
		const pState = iRunIt ? null : playerState(f);
		if (pState) {
			tr.classList.add('fx-p-' + pState);
			mid.append(playerLine(f, pState, key, where));
		} else {
			const line = node('div', 'fx-mid-line');
			const scored = f.match_id && (f.home_frames || f.away_frames || signed(f));
			if (scored) line.append(liveScore(f, 'home'));
			const items = actions(f);
			if (items.length) {
				const box = node('div', 'fx-actions');
				for (const [action, icon, label, tone] of items) {
					box.append(iconButton(icon, label + ': ' + fixtureName(f), tone,
						{ action, fixture: f.fixture_id, where }, key + ':' + action));
				}
				line.append(box);
			} else {
				line.append(node('span', 'fx-v', ':'));
			}
			if (scored && items.length) {
				// A phone has no room for a score either side of the buttons while
				// a match is played; there the score closes up round a colon and the
				// buttons go under it (league.css). Hidden otherwise.
				line.classList.add('fx-mid-busy');
				line.append(node('span', 'fx-v fx-v-busy', ':'));
			}
			if (scored) line.append(liveScore(f, 'away'));
			mid.append(line);
		}

		// A player's tables sit under the middle (UV, 10 Nov), once the match is
		// made and until it is completed (UV, 11 Nov).
		if (pState && f.match_id && pState !== 'complete' && (f.table_numbers || []).length) {
			mid.append(node('span', 'fx-mid-sub', (f.table_numbers.length === 1 ? 'Table ' : 'Tables ') + f.table_numbers.join(' · ')));
		}

		// Under the buttons: the time when it is not the night's.
		if (f.scheduled_at && dayTime !== undefined && time24(new Date(f.scheduled_at)) !== dayTime) {
			mid.append(node('span', 'fx-mid-sub', time24(new Date(f.scheduled_at))));
		}

		const away = f.is_bye ? node('td', 'fx-side fx-away') : teamCell(f.away_team_id, f.away_name, 'away', !done, !!pState && f.away_locked);
		if (f.is_bye) away.append(node('span', 'fx-bye', 'Bye'));

		if (strip) tr.append(strip);
		tr.append(teamCell(f.home_team_id, f.home_name, 'home', !done, !!pState && f.home_locked), mid, away);

		const out = [tr];
		if (!f.is_bye && iRunIt) {
			// Your team's highlight covers the tables row too, as the strip does.
			const tables = tablesRow(f, where);
			if (mine) tables.classList.add('fx-mine');
			if (done) linkUp(tables);
			out.push(tables);
		}
		if (moving === key) out.push(editRow(f, where));
		out.push(separator());
		return out;
	}

	// The tables a fixture is played on, as steppers on their side (UV, 24
	// Oct): filled by the generator, changed here, saved a moment after the
	// last change. The row scrolls sideways when a venue gives a match many.
	function tablesRow(f, where) {
		const tr = node('tr', 'fx-tables');
		const td = node('td');
		td.colSpan = 3;
		const nums = f.table_numbers || [];

		const line = node('div', 'fx-tables-line');
		line.append(node('span', 'fx-tables-label', nums.length === 1 ? 'Table' : 'Tables'));

		if (!iRunIt || signed(f)) {
			line.append(node('span', 'fx-tables-read', nums.length ? nums.join(' · ') : 'Not set'));
			td.append(line);
			tr.append(td);
			return tr;
		}

		const row = node('div', 'stepper-row scroll-x');
		nums.forEach((n, i) => {
			const input = document.createElement('input');
			input.type = 'number';
			input.id = 'tbl-' + where + '-' + f.fixture_id + '-' + i;
			input.min = '1';
			input.max = '99';
			input.value = String(n);
			input.dataset.control = 'stepper';
			input.dataset.stepper = 'across';
			input.dataset.tables = f.fixture_id;
			input.setAttribute('aria-label', `Table ${i + 1} for ${fixtureName(f)}`);
			row.append(input);
		});
		if (!nums.length) row.append(node('span', 'fx-tables-read', 'None'));

		const more = node('button', 'fx-table-btn', '+');
		more.type = 'button';
		more.dataset.action = 'table-add';
		more.dataset.fixture = f.fixture_id;
		more.dataset.where = where;
		more.setAttribute('aria-label', 'Another table for ' + fixtureName(f));
		line.append(row, more);
		if (nums.length) {
			const less = node('button', 'fx-table-btn', '−');
			less.type = 'button';
			less.dataset.action = 'table-less';
			less.dataset.fixture = f.fixture_id;
			less.dataset.where = where;
			less.setAttribute('aria-label', 'One table fewer for ' + fixtureName(f));
			line.append(less);
		}
		td.append(line);
		tr.append(td);
		return tr;
	}

	// A short line between one fixture and the next (UV, 24 Oct).
	function separator() {
		const tr = node('tr', 'fx-sep');
		const td = node('td');
		// A player's rows have no strip (UV, 11 Nov), so three columns: a fourth
		// here would add an empty column the fixed layout gives a share to.
		td.colSpan = iRunIt ? 4 : 3;
		tr.append(td);
		return tr;
	}

	// Sessions within a night (UV, 30 Nov): where each player plays more than
	// once a night, a grey line with "Session n" breaking its middle opens each
	// session. Counted, not stored: a night's fixtures (one time, or one undated
	// round) are walked in the server's order, and a session ends where a side
	// would play a second time. Shown only when that gives exactly as many
	// sessions as the most games any side has that night, so a night in no such
	// order (23 Nov's, from paper) shows none. Read from every fixture, so a
	// filtered list keeps each fixture's session. Fixture id → session number.
	function sessionsOf() {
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

	// Before fixture f's rows: its session's line when f opens one, taking off
	// the hairline the line replaces. Returns f's session, for the next call.
	function sessionBreak(out, f, sessions, previous) {
		const s = sessions.get(f.fixture_id);
		if (!s) return null;
		if (s !== previous) {
			const last = out[out.length - 1];
			if (last && last.classList.contains('fx-sep')) out.pop();
			const tr = node('tr', 'fx-session');
			const td = node('td');
			td.colSpan = iRunIt ? 4 : 3;
			td.append(node('span', 'fx-session-line', 'Session ' + s));
			tr.append(td);
			out.push(tr);
		}
		return s;
	}

	// A list of fixtures' rows with their session lines.
	function rowsWithSessions(list, where, dayTime) {
		const sessions = sessionsOf();
		const out = [];
		let previous = null;
		for (const f of list) {
			previous = sessionBreak(out, f, sessions, previous);
			out.push(...fixtureRows(f, where, dayTime));
		}
		return out;
	}

	// Editing one fixture, under its own row (UV, 30 Nov; until then it moved
	// the date only): home, away, round, date and time, then a swap with a side
	// of another fixture in the round. A match with nothing played is taken off
	// by the database when who plays changes, and the page says so; one played
	// is refused there, with the reason.
	function editRow(f, where) {
		const tr = node('tr', 'fx-edit');
		const td = node('td');
		td.colSpan = 4;
		const id = where + '-' + f.fixture_id;
		const named = teams.map((t) => [t.team_id, sideName(t.team_id, t.name)]);

		const pick = (part, label, options, value) => {
			const field = node('div', 'field');
			const l = node('label', null, label);
			l.htmlFor = 'edit-' + id + '-' + part;
			const s = document.createElement('select');
			s.id = 'edit-' + id + '-' + part;
			s.dataset.control = 'select';
			s.replaceChildren(...options.map(([v, text]) => new Option(text, v)));
			s.value = value;
			field.append(l, s);
			return [field, s];
		};

		const sides = node('div', 'field-row');
		sides.dataset.row = 'edit-sides';
		sides.append(pick('home', 'Home', named, f.home_team_id)[0],
			pick('away', 'Away', named.concat([['', 'Bye']]), f.away_team_id || '')[0]);
		const [roundField, roundSelect] = pick('round', 'Round', roundOptions(), String(f.round));
		roundSelect.dataset.editRound = f.fixture_id;
		roundSelect.dataset.where = where;
		const when = dateTimeRow(id, f.scheduled_at ? new Date(f.scheduled_at) : null, '');
		when.prepend(roundField);
		td.append(sides, when);

		const button = (action, label, cls) => {
			const b = node('button', 'btn btn-sm ' + cls, label);
			b.type = 'button';
			b.dataset.action = action;
			b.dataset.fixture = f.fixture_id;
			b.dataset.where = where;
			return b;
		};
		const buttons = node('div', 'btn-row');
		buttons.append(button('save', 'Save', 'btn-primary'));
		if (f.scheduled_at) buttons.append(button('unschedule', 'Take the date off', 'btn-secondary'));
		buttons.append(button('cancel', 'Cancel', 'btn-secondary'));
		td.append(buttons);

		// The swap: a side of this fixture for a side of another in its round,
		// and in its session where the night has session lines, so each side
		// still plays once a session and the lines stay (UV, 30 Nov). A signed
		// fixture is not offered.
		const sessions = sessionsOf();
		const s = sessions.get(f.fixture_id);
		const others = fixtures.filter((x) => x.round === f.round && x.fixture_id !== f.fixture_id
			&& !signed(x) && (!s || sessions.get(x.fixture_id) === s));
		const against = (x, side) => side === 'home'
			? (x.is_bye ? 'bye' : 'v ' + sideName(x.away_team_id, x.away_name))
			: 'v ' + sideName(x.home_team_id, x.home_name);
		const withOptions = [];
		for (const x of others) {
			withOptions.push([x.fixture_id + ':home', sideName(x.home_team_id, x.home_name) + ' (' + against(x, 'home') + ')']);
			if (!x.is_bye) withOptions.push([x.fixture_id + ':away', sideName(x.away_team_id, x.away_name) + ' (' + against(x, 'away') + ')']);
		}
		if (withOptions.length) {
			const mine = [['home', sideName(f.home_team_id, f.home_name)]];
			if (!f.is_bye) mine.push(['away', sideName(f.away_team_id, f.away_name)]);
			const swap = node('div', 'field-row');
			swap.dataset.row = 'edit-swap';
			swap.append(pick('swap-side', 'Swap', mine, 'home')[0], pick('swap-with', 'With', withOptions, withOptions[0][0])[0]);
			td.append(swap);
			const swapRow = node('div', 'btn-row');
			swapRow.append(button('swap', 'Swap', 'btn-primary'));
			td.append(swapRow);
		}

		tr.append(td);
		return tr;
	}

	// A fixture's round chosen in Edit brings that round's night (its own,
	// back on its own round); a new round leaves the date empty.
	document.addEventListener('change', (e) => {
		const s = e.target.closest('select[data-edit-round]');
		if (!s) return;
		const f = fixtures.find((x) => x.fixture_id === s.dataset.editRound);
		if (!f) return;
		const r = parseInt(s.value, 10);
		const id = s.dataset.where + '-' + f.fixture_id;
		setWhen(el('move-' + id + '-date'), el('move-' + id + '-hour'), el('move-' + id + '-minute'),
			r === f.round ? f.scheduled_at : roundAt(r));
	});

	// ─── Every fixture ───
	function passes(f) {
		const from = els.fFrom.value;
		const to = els.fTo.value;
		if (from || to) {
			if (!f.scheduled_at) return false;
			const key = dayKey(f.scheduled_at);
			if (from && key < from) return false;
			if (to && key > to) return false;
		}
		const team = els.fTeam.value;
		if (team && f.home_team_id !== team && f.away_team_id !== team) return false;
		const status = els.fStatus.value;
		if (status && (f.is_bye || stateOf(f) !== status)) return false;
		return true;
	}

	// Grouped under their date and time, in date order, the fixtures with no
	// date last by round.
	function renderAll() {
		const rows = fixtures.filter(passes).slice().sort((a, b) => {
			if (!a.scheduled_at !== !b.scheduled_at) return a.scheduled_at ? -1 : 1;
			if (a.scheduled_at && a.scheduled_at !== b.scheduled_at) return a.scheduled_at < b.scheduled_at ? -1 : 1;
			return a.round - b.round;
		});

		els.allCards.hidden = iRunIt || !rows.length;
		els.allNone.hidden = !fixtures.length || !!rows.length;
		if (!iRunIt) {
			els.allTable.hidden = true;
			els.allTable.replaceChildren();
			renderRoundCards(rows);
			return;
		}
		els.allCards.replaceChildren();
		showFoldAll();

		const out = [];
		const sessions = sessionsOf();
		let group = null;
		let session = null;
		for (const f of rows) {
			const g = f.scheduled_at ? 'at:' + f.scheduled_at : 'round:' + f.round;
			if (g !== group) {
				group = g;
				session = null;
				const head = node('tr', 'fx-when');
				const td = node('td');
				td.colSpan = 4;
				td.textContent = f.scheduled_at
					? longDate(dayKey(f.scheduled_at)) + ' · ' + time24(new Date(f.scheduled_at)) + ' · Round ' + f.round
					: 'Round ' + f.round + ' · no date';
				head.append(td);
				out.push(head);
			}
			session = sessionBreak(out, f, sessions, session);
			out.push(...fixtureRows(f, 'all'));
		}
		els.allTable.replaceChildren(...out);
		els.allTable.hidden = !rows.length;
		wakeIcons(els.allTable);
	}

	// A player's fixtures (UV, 10 Nov): each round's in an inset card the tab's
	// width. Each round folds (UV, 17 Nov): one sunken pill, its heading inside
	// (the round left, its date and time right, the arrow after), growing down
	// round its fixtures when opened, as the scorecard's sessions do. All folded
	// to begin with; one the reader opened stays open through a filter change,
	// for this visit only.
	const openRounds = new Set();   // round keys the reader opened
	// A round's heading in its state's colour (UV, 17 Nov), from its fixtures'
	// own states (playerState), byes left out. All finished (or abandoned, one
	// at least finished): complete (green). Otherwise a round that is under way
	// or incomplete is active, playing (yellow; UV: nights played whose scores
	// are missing are still active): any being played, any finished, or its
	// night come. Otherwise one ahead: any open for lineups, lineups (cream, as
	// those names); else scheduled (grey).
	function roundState(inRound) {
		const states = inRound.map(playerState).filter((s) => s !== 'bye');
		if (states.includes('complete') && states.every((s) => s === 'complete' || s === 'abandoned')) return 'complete';
		const at = inRound[0].scheduled_at;
		const nightCome = !!at && dayKey(at) <= keyOf(new Date());
		if (nightCome || states.includes('playing') || states.includes('complete')) return 'playing';
		if (states.includes('lineups')) return 'lineups';
		return 'scheduled';
	}
	function renderRoundCards(rows) {
		const groups = [];
		for (const f of rows) {
			const g = f.scheduled_at ? 'at:' + f.scheduled_at : 'round:' + f.round;
			if (!groups.length || groups[groups.length - 1].g !== g) groups.push({ g, f, rows: [] });
			groups[groups.length - 1].rows.push(f);
		}
		els.allCards.replaceChildren(...groups.map(({ g, f, rows: inRound }) => {
			const box = node('details', 'set-group fx-round');
			box.open = openRounds.has(g);
			box.addEventListener('toggle', () => {
				if (box.open) openRounds.add(g); else openRounds.delete(g);
				showFoldAll();
			});
			const head = node('summary', 'fx-round-label fx-r-' + roundState(inRound));
			roundLabel(head, 'Round ' + f.round, f.scheduled_at
				? shortDate(new Date(f.scheduled_at)) + ' · ' + time24(new Date(f.scheduled_at))
				: 'No date');
			const card = node('div', 'fx-card');
			const table = node('table', 'fx-table');
			table.append(...rowsWithSessions(inRound, 'all'));
			card.append(table);
			box.append(head, card);
			return box;
		}));
		wakeIcons(els.allCards);
		refitNames();
		showFoldAll();
	}

	// Beside the filters, one button folds or opens every round (UV, 17 Nov):
	// – while every round is open, + otherwise; hidden with no round listed.
	// Each round is folded as a tap on its heading would (tdc-controls.js), so
	// it moves as it always does.
	const rounds = () => [...els.allCards.querySelectorAll(':scope > .fx-round')];
	const allOpen = () => rounds().every((r) => r.open && !r.classList.contains('is-closing'));
	function showFoldAll() {
		const b = els.foldAll;
		b.hidden = iRunIt || !rounds().length;
		const open = !b.hidden && allOpen();
		const label = open ? 'Collapse all' : 'Expand all';
		b.title = label;
		b.setAttribute('aria-label', label);
		b.setAttribute('aria-expanded', open ? 'true' : 'false');
		if (!b.tdcRing) {
			try {
				const face = b.querySelector('.tdc-ring');
				face.innerHTML = TDCRing.svg();
				b.tdcRing = new TDCRing.RingStatus(face, {
					icons: ['plus', 'minus'],
					labels: { plus: 'Expand all', minus: 'Collapse all', empty: label, loading: 'Working' },
					initial: open ? 'minus' : 'plus'
				});
			} catch (err) {
				TDC.error(AREA, 'an icon could not be drawn: expand all.', err, els.status);
			}
		} else if (b.tdcShows !== (open ? 'minus' : 'plus')) {
			b.tdcRing.drawTo(open ? 'minus' : 'plus');
		}
		b.tdcShows = open ? 'minus' : 'plus';
	}
	els.foldAll.addEventListener('click', () => {
		const opening = !allOpen();
		for (const r of rounds()) {
			const isOpen = r.open && !r.classList.contains('is-closing');
			if (isOpen !== opening) r.querySelector(':scope > summary').click();
		}
		showFoldAll();
	});

	for (const f of [els.fFrom, els.fTo, els.fTeam, els.fStatus]) {
		f.addEventListener('change', () => fade([els.allView], renderAll));
	}

	// ─── Generating ───
	const TIMES_HINT = {
		1: 'Every team plays every other once.',
		2: 'Every team plays every other twice, once at home and once away.',
		3: 'Three meetings each. Two at home for one side, two for the other.',
		4: 'Four meetings each, two at home and two away.'
	};

	function showTimesHint() {
		els.timesHint.textContent = TIMES_HINT[els.timesPlayed.value] || '';
	}
	els.timesPlayed.addEventListener('input', showTimesHint);
	els.timesPlayed.addEventListener('change', showTimesHint);

	els.generateBtn.addEventListener('click', async () => {
		const times = parseInt(els.timesPlayed.value, 10);
		if (isNaN(times) || times < 1 || times > 4) {
			TDC.status(els.status, 'Rounds has to be a number from 1 to 4.', 'error');
			return;
		}

		// The first round's date and time are separate fields (the date
		// control takes a date only).
		const first = fromInput(joinDateTime(els.firstRound.value, els.firstHour.value, els.firstMinute.value), 'First round');
		if (first === undefined) return;

		const days = parseInt(els.daysBetween.value, 10);
		if (isNaN(days) || days < 0 || days > 365) {
			TDC.status(els.status, 'Days between rounds has to be a number from 0 to 365.', 'error');
			return;
		}

		const perRound = parseInt(els.perRound.value, 10);
		if (isNaN(perRound) || perRound < 1 || perRound > 6) {
			TDC.status(els.status, 'Matches per team per round has to be a number from 1 to 6.', 'error');
			return;
		}

		const tablesPer = parseInt(els.tablesPer.value, 10);
		if (isNaN(tablesPer) || tablesPer < 0 || tablesPer > 20) {
			TDC.status(els.status, 'Tables per match has to be a number from 0 to 20.', 'error');
			return;
		}

		// Blank is no limit (UV, 25 Oct); for this Generate only.
		const availRaw = els.tablesAvailable.value.trim();
		const available = availRaw === '' ? null : parseInt(availRaw, 10);
		if (available !== null && (isNaN(available) || available < 1 || available > 99)) {
			TDC.status(els.status, 'Tables available has to be a number from 1 to 99, or blank for no limit.', 'error');
			return;
		}

		// Replacing throws away a schedule people may already have read, and
		// if matches are attached it throws away the shape they sit in.
		const replace = !!fixtures.length;
		if (replace) {
			const played = fixtures.filter((f) => f.match_id).length;
			const warning = played
				? `\n\n${played} ${played === 1 ? 'match has' : 'matches have'} already been started. ${played === 1 ? 'It stays' : 'They stay'} in the records, but ${played === 1 ? 'it leaves' : 'they leave'} the schedule.`
				: '';
			if (!confirm('Replace the whole schedule?' + warning)) return;
		}

		// A fresh schedule opens on its own first night.
		selected = null;
		write('Generating', () => supabaseClient.rpc('tdc_generate_league_fixtures', {
			p_league_season_id: seasonId,
			p_times_played: times,
			p_first_round_at: first,
			p_days_between: days,
			p_replace: replace,
			p_detach_matches: replace,
			p_matches_per_round: perRound,
			p_tables_per_match: tablesPer,
			p_tables_available: available
		}), (made) => made + (made === 1 ? ' fixture made.' : ' fixtures made.'), { single: 'generate' });
	});

	els.clearBtn.addEventListener('click', () => {
		const played = fixtures.filter((f) => f.match_id).length;
		const warning = played
			? `\n\n${played} ${played === 1 ? 'match has' : 'matches have'} already been started. ${played === 1 ? 'It is' : 'They are'} kept, but ${played === 1 ? 'it leaves' : 'they leave'} the schedule.`
			: '';
		if (!confirm('Clear the whole schedule?' + warning)) return;

		write('Clearing', () => supabaseClient.rpc('tdc_clear_league_fixtures', {
			p_league_season_id: seasonId,
			p_detach_matches: true
		}), null, { single: 'clear' });
	});

	// ─── Adding one by hand ───
	// To the chosen night's round and time. A rearranged game, a catch-up
	// week, a team joining late — all ordinary in a league, none a repair.

	// Its tables: as many as the night's other fixtures have (or the schedule
	// form's Tables per match when none has any), numbered on from the
	// highest the night already uses, so it never lands on a table in use.
	function addTables(map, target) {
		const night = target.at
			? (map.get(dayKey(target.at)) || [])
			: fixtures.filter((f) => f.round === target.round && !f.scheduled_at);
		const sized = night.find((f) => (f.table_numbers || []).length);
		let per = sized ? sized.table_numbers.length : parseInt(els.tablesPer.value, 10);
		if (isNaN(per) || per < 0) per = 0;
		const top = night.reduce((m, f) => Math.max(m, ...(f.table_numbers || [0])), 0);
		return Array.from({ length: Math.min(per, 20) }, (_, i) => top + i + 1).filter((n) => n <= 99);
	}

	// The round chosen brings its night with it (UV, 30 Nov); a new round has none.
	els.addRound.addEventListener('change', () => {
		setWhen(els.addDate, els.addHour, els.addMinute, roundAt(parseInt(els.addRound.value, 10)));
		showAddTables(nights());
	});
	for (const c of [els.addDate, els.addHour, els.addMinute]) c.addEventListener('change', () => showAddTables(nights()));

	els.addBtn.addEventListener('click', () => {
		if (!els.addHome.value) {
			TDC.status(els.status, 'Choose the home team first.', '');
			return;
		}
		const c = addChoice();
		const at = fromInput(c.at, 'Played on');
		if (at === undefined) return;
		if (isNaN(c.round)) { TDC.error(AREA, 'no round chosen to add to.', null, els.status); return; }
		const map = nights();
		const target = { round: c.round, at };
		const bye = !els.addAway.value;
		write('Adding', () => supabaseClient.rpc('tdc_add_league_fixture', {
			p_league_season_id: seasonId,
			p_round: target.round,
			p_home_team_id: els.addHome.value,
			p_away_team_id: els.addAway.value || null,
			p_scheduled_at: target.at,
			p_table_numbers: bye ? [] : addTables(map, target)
		}));
	});

	// ─── Choosing a night, and the buttons ───
	const redraw = () => { renderUndated(); renderDay(nights()); renderAll(); };

	document.addEventListener('click', (e) => {
		// A team's name opens the Season tab in place, that team open and in
		// view (29 Oct: one page). A new tab or window still follows the link.
		const teamLink = e.target.closest('a.fx-team');
		if (teamLink && !e.metaKey && !e.ctrlKey && !e.shiftKey && document.querySelector('.league-panel[data-tab="season"]')) {
			e.preventDefault();
			history.pushState({ tab: 'season' }, '', teamLink.href);
			TDCLeagueNav.open('season', { tab: document.querySelector('#league-nav [data-tab="season"]') });
			document.dispatchEvent(new CustomEvent('tdc:league-team', { detail: new URL(teamLink.href).searchParams.get('team') }));
			return;
		}

		const day = e.target.closest('[data-day]');
		const round = e.target.closest('#undated [data-round]');
		const night = e.target.closest('[data-night]');
		const action = e.target.closest('.fx-table button[data-action]');

		if (day || round) {
			const next = day ? { day: day.dataset.day } : { round: parseInt(round.dataset.round, 10) };
			moving = null;
			movingNight = false;
			// The calendar's ring moves at once; the night underneath fades.
			selected = next;
			renderCalendar(nights());
			renderUndated();
			fade([els.dayView], () => renderDay(nights()));
			return;
		}
		if (night) { actNight(night.dataset.night, night); return; }
		if (action) { act(action); return; }
		const card = e.target.closest('.fx-table tr[data-card]');
		if (card) openCard(card.dataset.card);
	});

	// A finished fixture's box is its card's link: Enter on the focused row
	// opens it, as on a link.
	document.addEventListener('keydown', (e) => {
		if (e.key !== 'Enter') return;
		// Enter on a button in the row is the button's (Reset on a signed night).
		if (e.target.closest && e.target.closest('button')) return;
		const card =e.target.closest && e.target.closest('.fx-table tr[data-card]');
		if (card) openCard(card.dataset.card);
	});

	// A singles night is scored on the match page, a team night on its card.
	const openCard = (matchId) => {
		location.href = (singles ? '/match/?id=' : '/leagues/card/?m=') + encodeURIComponent(matchId);
	};

	// The chosen night's own buttons, on every fixture in it.
	function actNight(what, button) {
		const map = nights();
		const rows = selectedFixtures(map);
		switch (what) {
			case 'start': {
				const todo = rows.filter((f) => !f.is_bye && !f.match_id);
				if (!todo.length) return;
				if (!confirm(`Start ${plural(todo.length, 'match')} on this night?`)) return;
				for (const f of todo) {
					write('Starting', () => supabaseClient.rpc('tdc_create_league_match', { p_fixture_id: f.fixture_id }),
						() => singles ? 'Matches created. Open one to score it.' : 'Matches created. Open a card to set its lineups.', Object.assign({ single: 'start-' + f.fixture_id }, dotsFor(button)));
				}
				return;
			}
			case 'remove': {
				const todo = rows.filter((f) => !f.match_id);
				const kept = rows.length - todo.length;
				if (!todo.length) return;
				const note = kept ? `\n\n${plural(kept, 'fixture')} with a match ${kept === 1 ? 'stays' : 'stay'}: take the match off first.` : '';
				if (!confirm(`Remove ${plural(todo.length, 'fixture')} from the schedule?` + note)) return;
				for (const f of todo) {
					write('Removing', () => supabaseClient.rpc('tdc_remove_league_fixture', { p_fixture_id: f.fixture_id }), null, dotsFor(button));
				}
				return;
			}
			case 'move':
				movingNight = !movingNight;
				renderDay(map);
				fadeIn(els.dayMove.firstChild);
				return;
			case 'cancel':
				movingNight = false;
				renderDay(map);
				return;
			case 'save': {
				const value = readDateTime('night');
				if (value === undefined) return;
				if (!value) { TDC.status(els.status, 'Choose the date the night moves to.', ''); return; }
				// A signed match stays where it was played.
				const todo = rows.filter((f) => !signed(f));
				if (!todo.length) { movingNight = false; renderDay(map); TDC.status(els.status, 'Every match on this night has been signed, so it stays where it is.', ''); return; }
				// Every fixture keeps its place in the night: one an hour later
				// than the rest is still an hour later on the new night.
				const base = rows.find((f) => f.scheduled_at);
				const from = base ? new Date(mostCommon(rows.map((f) => f.scheduled_at))).getTime() : null;
				const to = new Date(value).getTime();
				movingNight = false;
				selected = { day: dayKey(value) };
				centreCal = true;
				for (const f of todo) {
					const at = f.scheduled_at && from !== null
						? new Date(to + (new Date(f.scheduled_at).getTime() - from)).toISOString()
						: value;
					write('Moving the night', () => supabaseClient.rpc('tdc_set_league_fixture', { p_fixture_id: f.fixture_id, p_scheduled_at: at }));
				}
				return;
			}
		}
	}

	function act(button) {
		const id = button.dataset.fixture;
		const where = button.dataset.where;
		const f = fixtures.find((x) => x.fixture_id === id);
		if (!f) { TDC.error(AREA, 'no fixture ' + id + ' on the page. Reload it.', null, els.status); return; }

		switch (button.dataset.action) {
			case 'open':
				openCard(f.match_id);
				return;
			case 'start':
				// Said plainly: the lineups come next, on the card.
				write('Starting', () => supabaseClient.rpc('tdc_create_league_match', { p_fixture_id: id }),
					() => singles ? 'Match created. Open it to score it.' : 'Match created. Open the card to set the lineups.', Object.assign({ single: 'start-' + id }, dotsFor(button)));
				return;
			case 'detach':
				if (!confirm('Take the match off this fixture?\n\nThe match and any frames on it are kept — it just stops being part of the schedule.')) return;
				write('Taking it off', () => supabaseClient.rpc('tdc_detach_league_match', { p_fixture_id: id }), null, dotsFor(button));
				return;
			case 'reset': {
				// A signed night is asked about more firmly, naming its score (UV,
				// 18 Nov). The server keeps a record of the score cleared.
				const score = (f.home_frames || 0) + ' : ' + (f.away_frames || 0);
				const what = 'Every frame, both lineups and any signatures are cleared, and the night goes back to lineups. It stays on the schedule.\n\nThis cannot be undone.';
				const ask = signed(f)
					? `${fixtureName(f)} was signed ${score}.\n\nReset it anyway? ${what}`
					: `Reset ${fixtureName(f)}${f.home_frames || f.away_frames ? ' (' + score + ')' : ''}?\n\n${what}`;
				if (!confirm(ask)) return;
				write('Resetting', () => supabaseClient.rpc('tdc_reset_league_match', { p_fixture_id: id }),
					() => 'Reset: the night is back at lineups.', dotsFor(button));
				return;
			}
			case 'remove':
				if (!confirm(`Remove ${fixtureName(f)} from the schedule?`)) return;
				write('Removing', () => supabaseClient.rpc('tdc_remove_league_fixture', { p_fixture_id: id }), null, dotsFor(button));
				return;
			case 'move': {
				const key = where + ':' + id;
				moving = moving === key ? null : key;
				redraw();
				fadeIn(document.querySelector('.fx-edit'));
				return;
			}
			case 'cancel':
				moving = null;
				redraw();
				return;
			case 'save': {
				const value = readDateTime(where + '-' + id);
				if (value === undefined) return;
				const pre = 'edit-' + where + '-' + id + '-';
				const home = el(pre + 'home').value;
				const away = el(pre + 'away').value;
				const round = parseInt(el(pre + 'round').value, 10);
				if (isNaN(round)) { TDC.error(AREA, 'no round chosen for ' + fixtureName(f) + '.', null, els.status); return; }
				moving = null;
				// The planner follows the fixture to its new night, or its round
				// with no date.
				if (where === 'day') {
					selected = value ? { day: dayKey(value) } : { round };
					centreCal = true;
				}
				const args = { p_fixture_id: id, p_home_team_id: home, p_round: round };
				if (away) args.p_away_team_id = away; else args.p_clear_away = true;
				if (value) args.p_scheduled_at = value; else args.p_clear_schedule = true;
				write('Saving', () => supabaseClient.rpc('tdc_set_league_fixture', args),
					(taken) => taken ? 'Saved. Its match had nothing played, so it was taken off: start it again.' : null);
				return;
			}
			case 'swap': {
				const pre = 'edit-' + where + '-' + id + '-';
				const side = el(pre + 'swap-side').value;
				const [other, otherSide] = el(pre + 'swap-with').value.split(':');
				moving = null;
				write('Swapping', () => supabaseClient.rpc('tdc_swap_league_fixture_sides', {
					p_fixture_a: id, p_side_a: side, p_fixture_b: other, p_side_b: otherSide
				}), (taken) => taken
					? 'Swapped. ' + (taken === 1 ? 'A match' : 'Both matches') + ' had nothing played, so ' + (taken === 1 ? 'it was' : 'they were') + ' taken off: start ' + (taken === 1 ? 'it' : 'them') + ' again.'
					: null);
				return;
			}
			case 'unschedule':
				moving = null;
				write('Saving', () => supabaseClient.rpc('tdc_set_league_fixture', { p_fixture_id: id, p_clear_schedule: true }));
				return;
			case 'table-add': {
				const nums = (f.table_numbers || []).slice();
				if (nums.length >= 20) { TDC.status(els.status, 'A match can be played on up to 20 tables.', ''); return; }
				nums.push(Math.min(99, Math.max(0, ...nums) + 1));
				saveTables(id, nums, 0);
				return;
			}
			case 'table-less':
				saveTables(id, (f.table_numbers || []).slice(0, -1), 0);
				return;
		}
	}

	// A table number changed on its stepper. Saved once the chevron is let go
	// (a moment after the last change), so holding it is one write, not ten.
	document.addEventListener('change', (e) => {
		const input = e.target.closest('input[data-tables]');
		if (!input) return;
		const id = input.dataset.tables;
		const row = input.closest('.stepper-row');
		const nums = [...row.querySelectorAll('input[data-tables]')].map((i) => parseInt(i.value, 10));
		if (nums.some((n) => isNaN(n) || n < 1 || n > 99)) {
			TDC.status(els.status, 'A table is a number from 1 to 99.', 'error');
			return;
		}
		saveTables(id, nums, 700);
	});

	function saveTables(id, nums, wait) {
		clearTimeout(tableSaves.get(id));
		tableSaves.set(id, setTimeout(() => {
			tableSaves.delete(id);
			write('Saving the tables', () => supabaseClient.rpc('tdc_set_league_fixture', { p_fixture_id: id, p_table_numbers: nums }));
		}, wait));
	}

	// ─── Reading everything ───
	// Teams first: the menus are built from them, and readiness reports how
	// many there are.
	// started: the reads are already on their way (the start sends them with
	// the season's info); a write's re-read or a refresh sends them fresh.
	async function loadAll(started) {
		const results = [];
		if (!started) startReads(false);
		results.push(await loadMyTeam());
		results.push(await loadTeams());
		results.push(await loadFixtures());
		results.push(await loadReadiness());
		return results.every(Boolean);
	}

	// ─── Writing ───
	// Every write goes through here: queued, never refused (TDC.writer), the
	// list read again once a burst has saved, and nothing swallowed quietly.
	// A failed write's re-read puts the screen back to what the server holds,
	// and the message goes up after so the re-read cannot wipe it. Generate,
	// clear and start pass { single }, so a double tap does them once.
	const writeQueue = TDC.writer({
		area: AREA, status: els.status, reload: loadAll, after: () => TDC.flushPushes()
	});
	const { write } = writeQueue;

	// ─── Start ───
	TDCLoader.hold((async () => {
		// Signed out: the message in the tab, and the Season and Standings tabs
		// still there beside it (UV, 10 Nov).
		const session = await TDC.getSession(AREA);
		if (!session) {
			signedOut = true;
			const ask = node('div', 'empty');
			const signIn = node('a', 'btn btn-primary', 'Sign in');
			signIn.href = '/accounts/?next=' + encodeURIComponent(location.pathname + location.search);
			ask.append(node('p', null, 'Sign in to see the fixtures.'), signIn);
			document.querySelector('.league-panel[data-tab="fixtures"]').replaceChildren(ask);
			return;
		}

		if (!seasonId) {
			TDC.error(AREA, 'no league season in the address. Open this page from the leagues list.', null, els.status);
			return;
		}


		// The page assembling itself (the dots' page-load queue, UV 26 Oct):
		// the heading while the season is read, then the planner while the
		// fixtures are. Each dims after a moment and comes in when it is
		// back, the dots going to whichever is still loading. A failure is
		// the page's own to report, on its status line, as it always was.
		// Every read sets off now, with the season's info: none of them needs it.
		startReads(true);
		const info = loadInfo();
		const all = info.then((ok) => ok && (showTimesHint(), loadAll(true)));
		if (typeof TDCDots !== 'undefined') {
			TDCDots.track(els.name, info, { status: els.status });
			TDCDots.track(els.planner, all, { status: els.status });
		}
		await all;
	})(), 'Fixtures');

	// Shown again as a tab (league-nav.js): read again in place, as a live
	// change would be (waiting while the director's hands are on something).
	return {
		refresh: () => {
			if (signedOut) return;
			if (applyMode()) { moving = null; movingNight = false; loadAll(); }
			else onLive(null);
		}
	};
});
