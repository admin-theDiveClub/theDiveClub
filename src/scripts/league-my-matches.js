// Your matches tonight in a league season (/leagues/my-matches/?s=<id>),
// where the league follow page's QR sends players (UV, 30 Nov;
// docs/systems/leagues.md, "The league follow page").
//
// Signed out: the sign-in card (sign in or sign up), then back here. Then the
// season, the signed-in person's team in it (tdc_my_leagues) and the
// fixtures; tonight's fixtures with that team in them are listed, each
// opening its match (singles, /match/) or its card (teams, /leagues/card/).
// One not started yet is said and not a link; the page reads again every
// 15 s so it becomes one when the director starts it. A list, not a jump to
// the first (UV asked for a list). Tonight as the follow page: before 06:00
// it is still last night.
// Signed in but not in the league: sent on to the season's Fixtures tab to
// follow the night live (UV, 30 Nov).
//
// Needs: tdc.js.

(() => {
	const AREA = 'My league matches';
	const EVERY = 15000;
	const NIGHT_ENDS = 6;
	const status = document.getElementById('page-status');
	const list = document.getElementById('mm-list');
	const leagueLine = document.getElementById('mm-league');
	const detailsLine = document.getElementById('mm-details');
	const seasonId = new URLSearchParams(location.search).get('s');

	const pad = (n) => String(n).padStart(2, '0');
	const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
	function nightDate() {
		const d = new Date();
		if (d.getHours() < NIGHT_ENDS) d.setDate(d.getDate() - 1);
		return d;
	}
	const nightKey = () => keyOf(nightDate());
	const node = (tag, cls, text) => {
		const n = document.createElement(tag);
		if (cls) n.className = cls;
		if (text !== undefined) n.textContent = text;
		return n;
	};

	let info = null, singles = false, myTeam = null, leagueName = '';
	const names = new Map();   // singles: team id -> the player's name
	let timer = 0;

	async function readOnce() {
		const [i, mine] = await Promise.all([
			supabaseClient.rpc('tdc_league_season_info', { p_league_season_id: seasonId }),
			supabaseClient.rpc('tdc_my_leagues', { p_limit: 200 })
		]);
		if (i.error) throw i.error;
		if (mine.error) throw mine.error;
		info = (i.data || [])[0] || null;
		if (!info) return;
		leagueName = info.league_name || info.name || 'this league';
		singles = !!(info.rules && info.rules.team_size === 1);
		const me = (mine.data || []).find((l) => l.league_season_id === seasonId);
		myTeam = me ? me.my_team_id : null;
		if (singles) {
			const ro = await supabaseClient.rpc('tdc_league_season_rosters', { p_league_season_id: seasonId });
			if (ro.error) throw ro.error;
			for (const p of (ro.data || []).filter((x) => x.status !== 'withdrawn').sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1))) {
				if (!names.has(p.team_id)) names.set(p.team_id, p.display_name);
			}
		}
	}

	const nameOf = (id, fallback) => names.get(id) || fallback || 'Bye';
	function stateWord(f) {
		if (!f.match_id || f.match_status === 'abandoned') return 'Not started yet';
		if (f.match_status === 'complete') return 'Finished';
		if (f.match_status === 'in_progress' || f.match_status === 'reopened') return 'Playing';
		return (f.home_frames || 0) + (f.away_frames || 0) > 0 ? 'Playing' : 'Ready to play';
	}

	function draw(fixtures) {
		const key = nightKey();
		const mine = fixtures.filter((f) => f.scheduled_at && keyOf(new Date(f.scheduled_at)) === key
			&& (f.home_team_id === myTeam || f.away_team_id === myTeam));
		if (!mine.length) {
			list.replaceChildren(node('p', null, 'You have no matches tonight.'));
			return;
		}
		list.replaceChildren(...mine.map((f) => {
			const home = f.home_team_id === myTeam;
			const other = f.is_bye ? 'Bye' : (home ? nameOf(f.away_team_id, f.away_name) : nameOf(f.home_team_id, f.home_name));
			const mineScore = home ? f.home_frames || 0 : f.away_frames || 0;
			const theirs = home ? f.away_frames || 0 : f.home_frames || 0;
			const word = stateWord(f);
			const text = 'v ' + other + ' · ' + word + (word === 'Playing' || word === 'Finished' ? ' · ' + mineScore + ' – ' + theirs : '');
			if (!f.match_id || f.is_bye) return node('p', null, text);
			const b = node('button', 'btn ' + (word === 'Finished' ? 'btn-secondary' : 'btn-primary'), text);
			b.type = 'button';
			b.addEventListener('click', () => {
				location.href = (singles ? '/match/?id=' : '/leagues/card/?m=') + encodeURIComponent(f.match_id);
			});
			return b;
		}));
	}

	async function read() {
		clearTimeout(timer);
		try {
			const { data, error } = await supabaseClient.rpc('tdc_league_fixtures', { p_league_season_id: seasonId });
			if (error) throw error;
			draw(data || []);
			TDC.status(status, '');
		} catch (err) {
			TDC.showSupabaseError(AREA, err, status);
		}
		if (document.visibilityState === 'visible') timer = setTimeout(read, EVERY);
	}

	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState !== 'visible') { clearTimeout(timer); return; }
		if (myTeam) read();
	});

	TDCLoader.hold((async () => {
		if (!seasonId) {
			TDC.error(AREA, 'no league season in the address. Scan the code on the screen again.', null, status);
			return;
		}
		const session = await TDC.requireSession(AREA);
		if (!session) return;
		try {
			await readOnce();
		} catch (err) {
			TDC.showSupabaseError(AREA, err, status);
			return;
		}
		if (!info) {
			TDC.error(AREA, 'no league season with that id. Scan the code on the screen again.', { seasonId }, status);
			return;
		}
		leagueLine.textContent = leagueName;
		// The league's details under its name, small (UV, 30 Nov): the
		// season, the venues and the night's date, as the follow page's side.
		detailsLine.textContent = [info.season_name, TDC.venueNames(info.venues) || info.venue_name,
			nightDate().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })].filter(Boolean).join(' · ');
		if (!myTeam) {
			// Not in the league: the fixtures, to follow the night live (UV, 30 Nov).
			location.replace('/leagues/season/?s=' + encodeURIComponent(seasonId) + '&tab=fixtures');
			return;
		}
		await read();
	})(), 'Your matches');
})();
