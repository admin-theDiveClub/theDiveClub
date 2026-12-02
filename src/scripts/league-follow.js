// The league follow page (/leagues/follow/?s=<league season id>; UV, 30 Nov;
// docs/systems/leagues.md, "The league follow page").
//
// Whoever runs the league puts it on a TV at the venue and leaves it for the
// night. Built from the tournament follow page (tournament-follow.js): the
// bar hiding, the wake lock, the side's fit, the clock and the read loop are
// copied from it; the main part is tonight's matches instead of the entrants
// or the bracket. Signed in only; any signed-in account (a TV signs in
// through /tv).
//
// Reads tdc_league_season_info once (the name, and the team size: singles or
// teams), the season's players once for singles (each team of one's name and
// face, as the fixtures page) or the teams' pictures, then
// tdc_league_fixtures every 10 s while shown, and again when the screen wakes
// or the network comes back. Tonight is the fixtures dated today on this
// screen's clock; before 06:00 it is still last night, so a night running
// past midnight stays up (Claude's). Sessions are counted by
// TDCLeagueSessions (league-sessions.js), the fixtures page's own count.
//
// Needs: tdc.js, credits-card.js (the QR look), league-sessions.js.

(() => {
	const AREA = 'League follow';
	const EVERY = 10000;    // ms between reads (as the tournament follow page)
	const IDLE_MS = 4000;   // the bar hides after this long with nothing done (the wallpaper's)
	const NIGHT_ENDS = 6;   // before this hour, tonight is still yesterday's night

	const el = (id) => document.getElementById(id);
	const els = {
		name: el('fw-name'), when: el('fw-when'), qr: el('fw-qr'), steps: el('fw-steps'),
		night: el('fw-night'), status: el('page-status')
	};
	const seasonId = new URLSearchParams(location.search).get('s');

	const node = (tag, cls, text) => {
		const n = document.createElement(tag);
		if (cls) n.className = cls;
		if (text !== undefined) n.textContent = text;
		return n;
	};

	// ─── The bar hides itself (as tournament-follow.js) ───
	const bar = document.querySelector('.site-nav');
	let idle = null;
	const anyOpen = () => !!document.querySelector('#nav-menu-toggle[aria-expanded="true"], #nav-profile[aria-expanded="true"]');
	function wake() {
		if (!bar) return;
		bar.classList.remove('is-hidden');
		clearTimeout(idle);
		idle = setTimeout(function sleep() {
			if (anyOpen() || bar.matches(':focus-within')) { idle = setTimeout(sleep, IDLE_MS); return; }
			bar.classList.add('is-hidden');
		}, IDLE_MS);
	}
	['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((type) => {
		window.addEventListener(type, wake, { passive: true });
	});
	wake();

	// ─── The screen kept awake (as tournament-follow.js) ───
	let lock = null, lockSaid = false, lockAsked = false, lockShown = false;
	async function keepAwake() {
		if (document.visibilityState !== 'visible' || lock) return;
		if (!('wakeLock' in navigator)) {
			if (!lockSaid) TDC.error(AREA, 'this browser cannot keep the screen awake. Set the TV not to sleep.', null, els.status);
			lockSaid = true;
			return;
		}
		try {
			lock = await navigator.wakeLock.request('screen');
			lock.addEventListener('release', () => { lock = null; });
			if (lockShown) { lockShown = false; TDC.status(els.status, ''); }
		} catch (err) {
			TDC.error(AREA, 'the screen is not being kept awake (' + (err && err.message || err) + '). Tap the screen once, or set the TV not to sleep.', err, els.status);
			lockShown = true;
			if (!lockAsked) {
				lockAsked = true;
				const again = () => { lockAsked = false; keepAwake(); };
				window.addEventListener('pointerdown', again, { once: true });
				window.addEventListener('keydown', again, { once: true });
			}
		}
	}

	// ─── Tonight ───
	const pad = (n) => String(n).padStart(2, '0');
	const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
	function nightDate() {
		const d = new Date();
		if (d.getHours() < NIGHT_ENDS) d.setDate(d.getDate() - 1);
		return d;
	}

	// ─── The side ───
	let shownLink = null;
	function drawQr(link) {
		if (link === shownLink) return Promise.resolve();
		shownLink = link;
		return TDC.busy(els.qr, TDCCredits.loadQr(), els.status).then(() => {
			if (shownLink === link) els.qr.replaceChildren(TDCCredits.qrSvg(link));
		});
	}

	const STEPS = {
		singles: ['Scan the code', 'Sign in or sign up', 'Open your match', 'Tap the yellow circle for who won the lag', 'Enter each frame as you play', 'Both players submit at the end'],
		teams: ['Scan the code', 'Sign in or sign up', 'Open your team\'s card', 'Captains lock the lineup', 'Enter each frame as you play', 'Both captains sign at the end']
	};

	function drawSide(info, singles) {
		const name = info.league_name || info.name || 'League';
		document.title = name + ' — The Dive Club';
		els.name.textContent = name;
		els.when.textContent = [info.season_name, nightDate().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })].filter(Boolean).join(' · ');
		els.steps.replaceChildren(...STEPS[singles ? 'singles' : 'teams'].map((t) => node('li', null, t)));
	}

	// On a wide screen the QR is as large as the side leaves (as
	// tournament-follow.js, fitSide; follow.css, --fw-qr-size).
	const side = document.querySelector('.fw-side');
	const wide = matchMedia('(orientation: landscape)');
	const SIDE = 0.8;   // the side's words at 80% (UV, 2 Dec; tournament-follow.js)
	function fitSide() {
		side.style.setProperty('--fw-side', String(SIDE));
		if (!wide.matches) { els.qr.style.removeProperty('--fw-qr-size'); return; }
		const roomLeft = () => {
			const gap = parseFloat(getComputedStyle(side).rowGap) || 0;
			let taken = 0, others = 0;
			for (const c of side.children) {
				if (c === els.qr || c.hidden || getComputedStyle(c).display === 'none') continue;
				taken += c.offsetHeight;
				others++;
			}
			return side.clientHeight - taken - gap * others;
		};
		const want = Math.min(side.clientWidth, side.clientHeight / 2);
		let scale = SIDE, room = roomLeft();
		while (room < want && scale > SIDE / 2) {
			scale = Math.round((scale - 0.1) * 10) / 10;
			side.style.setProperty('--fw-side', String(scale));
			room = roomLeft();
		}
		els.qr.style.setProperty('--fw-qr-size', Math.floor(Math.max(64, Math.min(side.clientWidth, room, innerHeight * 0.32))) + 'px');
	}

	// ─── Tonight's matches ───
	let singles = false;
	let people = new Map();    // team id -> { name, picture url } (a singles player, or the team)

	// Waiting: no match yet, or a match made with nothing played. Playing:
	// under way (or a signed night reopened). Finished: signed. As the
	// fixtures page's colours mean.
	function stateOf(f) {
		if (!f.match_id || f.match_status === 'abandoned') return 'waiting';
		if (f.match_status === 'complete') return 'finished';
		if (f.match_status === 'in_progress' || f.match_status === 'reopened') return 'playing';
		return (f.home_frames || 0) + (f.away_frames || 0) > 0 ? 'playing' : 'waiting';
	}

	function pic(teamId, fallback) {
		const p = people.get(teamId);
		const name = (p && p.name) || fallback || '?';
		if (p && p.url) {
			const img = node('img', 'fw-pic');
			img.src = p.url;
			img.alt = '';
			return img;
		}
		const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
		return node('span', 'fw-pic fw-initials', initials);
	}
	const nameOf = (teamId, fallback) => (people.get(teamId) || {}).name || fallback || 'Bye';

	// A match drawn as a player's fixture (league.css, .fx-player): home, its
	// face against the middle; the middle's three set slots, home score, ":",
	// away score; away. Every match is started on a league night, so the
	// scores always show (0 : 0 until a frame is in) and nothing else does:
	// the colours say the state (UV, 30 Nov). A name may take two lines.
	function matchRow(f) {
		const state = stateOf(f);
		const row = node('div', 'fw-match is-' + state);
		const h = f.home_frames || 0, a = f.away_frames || 0;
		const home = node('div', 'fw-team fw-home');
		const away = node('div', 'fw-team fw-away');
		if (state === 'finished' && h !== a) {
			(h > a ? home : away).classList.add('is-winner');
			(h > a ? away : home).classList.add('is-loser');
		}
		home.append(node('span', 'fw-match-name', nameOf(f.home_team_id, f.home_name)), pic(f.home_team_id, f.home_name));
		if (f.is_bye) away.append(node('span', 'fw-match-name fw-bye', 'Bye'));
		else away.append(pic(f.away_team_id, f.away_name), node('span', 'fw-match-name', nameOf(f.away_team_id, f.away_name)));
		const mid = node('div', 'fw-mid');
		mid.append(
			node('span', 'fw-score fw-score-home' + (home.classList.contains('is-winner') ? ' is-winner' : home.classList.contains('is-loser') ? ' is-loser' : ''), String(h)),
			node('span', 'fw-sign', ':'),
			node('span', 'fw-score fw-score-away' + (away.classList.contains('is-winner') ? ' is-winner' : away.classList.contains('is-loser') ? ' is-loser' : ''), String(a)));
		row.append(home, mid, away);
		return row;
	}

	// A player (or team) with no match in a session, drawn below that
	// session's matches (UV, 30 Nov): the name and face on the home side,
	// "Bye" on the away side, no scores, grey. The middle's slots stay so the
	// columns still line up.
	function byeRow(teamId) {
		const row = node('div', 'fw-match is-waiting is-bye');
		const home = node('div', 'fw-team fw-home');
		home.append(node('span', 'fw-match-name', nameOf(teamId)), pic(teamId));
		const away = node('div', 'fw-team fw-away');
		away.append(node('span', 'fw-match-name fw-bye', 'Bye'));
		row.append(home, node('div', 'fw-mid'), away);
		return row;
	}

	function drawNight(all) {
		const key = keyOf(nightDate());
		const tonight = all.filter((f) => f.scheduled_at && keyOf(new Date(f.scheduled_at)) === key);
		if (!tonight.length) {
			els.night.replaceChildren(node('p', 'fw-empty fw-night-empty', 'No league matches tonight.'));
			return;
		}
		// Sessions counted from every fixture tonight, as the fixtures page.
		const sessions = TDCLeagueSessions.of(tonight);
		// Everyone in the season with no match in session s (null: a night
		// with no sessions, so no match tonight), by name. A fixture that is
		// itself a bye already shows its player, so they are not repeated.
		const byesFor = (s) => {
			const playing = new Set();
			for (const f of tonight) {
				if ((sessions.get(f.fixture_id) || null) !== s) continue;
				playing.add(f.home_team_id);
				if (f.away_team_id) playing.add(f.away_team_id);
			}
			return [...people.keys()].filter((id) => !playing.has(id))
				.sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
				.map(byeRow);
		};
		const blocks = [];
		let block = null, previous, byesDue = false;
		const addByes = () => {
			if (block && byesDue) block.append(...byesFor(previous || null));
			byesDue = false;
		};
		for (const f of tonight) {
			const s = sessions.get(f.fixture_id) || null;
			if (!s && previous) {
				// A fixture with no session after a session (one added at
				// another time): the line with no words, under the last
				// session's column, so it does not read as part of that
				// session nor take a column of its own (Claude's). The
				// session's byes go above the line.
				addByes();
				block.append(TDCLeagueSessions.line(null));
			} else if (!block || s !== previous) {
				// A session's line; a night with no sessions has none.
				addByes();
				block = node('div', 'fw-block');
				if (s) block.append(TDCLeagueSessions.line(s));
				blocks.push(block);
				byesDue = true;
			}
			previous = s;
			block.append(matchRow(f));
		}
		addByes();
		els.night.classList.toggle('is-split', blocks.length > 1);
		els.night.style.setProperty('--fw-blocks', String(Math.min(blocks.length, 3)));
		els.night.replaceChildren(...blocks);
	}

	// The matches fill the table without scrolling: the largest text at which
	// everything fits, by halving (as the tournament page's entrants). Never
	// below MIN_TEXT: when even that does not fit, the text stays there and
	// the matches scroll (UV, 30 Nov: "scrollable when things don't fit").
	const MIN_TEXT = 1;   // rem (Claude's)
	let fitting = false;
	const watch = new ResizeObserver(() => { if (!fitting) fitNight(); });
	watch.observe(els.night);
	function fitNight() {
		const box = els.night;
		if (!box.clientHeight) return;
		fitting = true;
		requestAnimationFrame(() => requestAnimationFrame(() => { fitting = false; }));
		const fits = () => box.scrollHeight <= box.clientHeight + 1 && box.scrollWidth <= box.clientWidth + 1
			&& [...box.querySelectorAll('.fw-match-name')].every((n) => n.scrollWidth <= n.clientWidth + 1 && n.scrollHeight <= n.clientHeight + 1);
		// The place scrolled to is kept across a re-read and a refit.
		const top = box.scrollTop;
		box.classList.remove('is-scrolling');
		box.style.setProperty('--fw-list-size', MIN_TEXT + 'rem');
		if (!fits()) {
			box.classList.add('is-scrolling');
			box.scrollTop = top;
			return;
		}
		let lo = MIN_TEXT, hi = 4;
		for (let i = 0; i < 12; i++) {
			const mid = (lo + hi) / 2;
			box.style.setProperty('--fw-list-size', mid + 'rem');
			if (fits()) lo = mid; else hi = mid;
		}
		// A little under the largest fit: a name within a pixel of its room
		// passes the test and is still drawn with an ellipsis.
		box.style.setProperty('--fw-list-size', Math.max(MIN_TEXT, lo * 0.97) + 'rem');
	}
	function fitAll() { fitSide(); fitNight(); }
	let resizeTimer = 0;
	window.addEventListener('resize', () => {
		clearTimeout(resizeTimer);
		resizeTimer = setTimeout(fitAll, 200);
	});
	if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitAll);

	// ─── The clock (as tournament-follow.js) ───
	const clock = el('fw-clock');
	clock.style.setProperty('--fw-every', EVERY / 1000 + 's');
	clock.title = 'Updates every ' + EVERY / 1000 + ' seconds';
	function tick(on) {
		clock.classList.remove('is-running');
		if (!on) return;
		void clock.getBoundingClientRect();
		clock.classList.add('is-running');
	}

	// ─── Reading ───
	let info = null;      // the season: read once
	let timer = 0;
	let failing = false;
	let reading = false;
	let lastNight = '';   // the night drawn, so the date moves on at 06:00

	async function readOnce() {
		const r = await supabaseClient.rpc('tdc_league_season_info', { p_league_season_id: seasonId });
		if (r.error) throw r.error;
		const row = (r.data || [])[0];
		if (!row) return null;
		singles = !!(row.rules && row.rules.team_size === 1);
		people = new Map();
		if (singles) {
			const ro = await supabaseClient.rpc('tdc_league_season_rosters', { p_league_season_id: seasonId });
			if (ro.error) throw ro.error;
			// The active player first, as the fixtures page (loadTeams).
			for (const p of (ro.data || []).filter((x) => x.status !== 'withdrawn').sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1))) {
				if (!people.has(p.team_id)) people.set(p.team_id, { name: p.display_name, url: TDC.pictureUrl('player-avatars', p.avatar_path) });
			}
		} else {
			const pics = await supabaseClient.from('tbl_teams').select('id, name, picture_path').eq('league_season_id', seasonId);
			if (pics.error) throw pics.error;
			for (const t of pics.data || []) people.set(t.id, { name: t.name, url: TDC.pictureUrl('team-pictures', t.picture_path) });
		}
		return row;
	}

	async function read() {
		if (reading) return;
		reading = true;
		clearTimeout(timer);
		try {
			if (!info) {
				info = await readOnce();
				if (!info) {
					TDC.error(AREA, 'no league season with that id. Check the link.', { seasonId }, els.status);
					reading = false;
					tick(false);
					return;
				}
			}
			const { data, error } = await supabaseClient.rpc('tdc_league_fixtures', { p_league_season_id: seasonId });
			if (error) throw error;
			const night = keyOf(nightDate());
			if (night !== lastNight) { lastNight = night; drawSide(info, singles); }
			drawNight(data || []);
			fitAll();
			await drawQr(location.origin + '/leagues/my-matches/?s=' + encodeURIComponent(seasonId));
			if (failing) { failing = false; TDC.status(els.status, ''); }
		} catch (err) {
			failing = true;
			TDC.showSupabaseError(AREA, err, els.status);
		}
		reading = false;
		const again = document.visibilityState === 'visible';
		if (again) timer = setTimeout(read, EVERY);
		tick(again);
	}

	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState !== 'visible') { clearTimeout(timer); tick(false); return; }
		keepAwake();
		read();
	});
	window.addEventListener('online', read);

	// ─── Start ───
	TDCLoader.hold((async () => {
		if (!seasonId) {
			TDC.error(AREA, 'no league season in the address. Open this page from the league\'s Manage menu.', null, els.status);
			return;
		}
		const session = await TDC.requireSession(AREA);
		if (!session) return;
		keepAwake();
		await read();
	})(), 'tonight\'s matches');
})();
