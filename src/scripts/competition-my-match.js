// Your match (/competition/my-match/?c=<id>), where the TV page's QR sends a
// player (docs/systems/competition.md, "The TV page"). One page for a
// tournament and a league season since 8 Dec (docs/design/new-ui.md §6); it
// was /tournaments/my-match/?t= and /leagues/my-matches/?s=, which forward.
// Which of the two the id is comes from tdc_competition_kind.
//
// A tournament (UV, 28 Nov: "their current match on this draw; otherwise the
// draw"): nothing of its own to show. It reads the draw (tdc_tournament_draw,
// any signed-in player), the signed-in person's player row and the records
// they play as (tdc_my_tournament_players: their own and any team they are
// linked to), then leaves at once: to the match being played or waiting for
// them, the latest round first, or to the tournament's page. Signed out, or
// not on the draw: the tournament on Rounds (UV, 2 Dec), no sign-in asked.
//
// A league season (UV, 30 Nov): a list, not a jump to the first. Signed out:
// the sign-in card, then back here. Then the season, the signed-in person's
// team in it (tdc_my_leagues) and the fixtures; tonight's fixtures with that
// team in them, each a row in its state's colour (TDCParts.matchRow) opening
// its match (singles, /match/?id=) or its scorecard (teams, /match/?m=). One
// not started yet is said and is not a link; the page reads again every 15 s
// so it becomes one when whoever runs the league starts it. Tonight as the
// TV page has it: before 06:00 it is still last night. Signed in but not in
// the league: sent on to the league's page, to follow the night there.
//
// Needs: tdc.js, parts/common.js.

(() => {
	const AREA = 'My match';
	const EVERY = 15000;
	const NIGHT_ENDS = 6;
	const status = document.getElementById('page-status');
	const head = document.getElementById('mm-head');
	const list = document.getElementById('mm-list');
	const none = document.getElementById('mm-none');
	const leagueLine = document.getElementById('mm-league');
	const detailsLine = document.getElementById('mm-details');
	const q = new URLSearchParams(location.search);
	const cid = q.get('c');
	const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
	const pageUrl = '/competition/?c=' + encodeURIComponent(cid || '');
	const leave = (url) => {
		if (typeof TDCLoader !== 'undefined') TDCLoader.leaving();
		location.replace(url);
	};

	/* ---------- A tournament: straight to the match ---------- */
	async function tournament(session) {
		// Anyone signed out or not in this tournament: the draw on Rounds (UV, 2 Dec)
		const roundsUrl = pageUrl + '&mode=rounds';
		if (!session) { leave(roundsUrl); return; }

		const me = await TDC.getMyPlayer(AREA, session.user.id, status);
		if (!me) return;

		const { data, error } = await supabaseClient.rpc('tdc_tournament_draw', { p_tournament_id: cid });
		if (error) { TDC.showSupabaseError(AREA, error, status); return; }

		// Who this person plays as here: their own record, and any team record
		// they are linked to (a scotch doubles pair, UV 2 Dec).
		const sides = await supabaseClient.rpc('tdc_my_tournament_players', { p_tournament_id: cid });
		if (sides.error) { TDC.showSupabaseError(AREA, sides.error, status); return; }
		const mine = new Set([me.id, ...(sides.data || [])]);
		const isMine = (f) => mine.has(f.home_player_id) || mine.has(f.away_player_id);

		// Not on the draw at all: Rounds.
		if (!(data || []).some(isMine)) { leave(roundsUrl); return; }

		// A match that exists and is not over, with one of them in it.
		const open = (data || []).filter((f) => f.match_id
			&& f.match_status !== 'complete' && f.match_status !== 'abandoned' && isMine(f))
			.sort((a, b) => b.round - a.round);

		leave(open.length ? '/match/?id=' + encodeURIComponent(open[0].match_id) : pageUrl);
	}

	/* ---------- A league season: tonight's matches ---------- */
	const pad = (n) => String(n).padStart(2, '0');
	const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
	function nightDate() {
		const d = new Date();
		if (d.getHours() < NIGHT_ENDS) d.setDate(d.getDate() - 1);
		return d;
	}
	const nightKey = () => keyOf(nightDate());

	let info = null, singles = false, myTeam = null;
	const names = new Map();   // singles: team id -> the player's name
	const pics = new Map();    // team id -> { picture, player_id }, for TDCParts.matchPic
	let timer = 0;

	async function readSeason() {
		const [i, mine] = await Promise.all([
			supabaseClient.rpc('tdc_league_season_info', { p_league_season_id: cid }),
			supabaseClient.rpc('tdc_my_leagues', { p_limit: 200 })
		]);
		if (i.error) throw i.error;
		if (mine.error) throw mine.error;
		info = (i.data || [])[0] || null;
		if (!info) return;
		singles = !!(info.rules && info.rules.team_size === 1);
		const me = (mine.data || []).find((l) => l.league_season_id === cid);
		myTeam = me ? me.my_team_id : null;
		if (singles) {
			const ro = await supabaseClient.rpc('tdc_league_season_rosters', { p_league_season_id: cid });
			if (ro.error) throw ro.error;
			for (const p of (ro.data || []).filter((x) => x.status !== 'withdrawn').sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1))) {
				if (names.has(p.team_id)) continue;
				names.set(p.team_id, p.display_name);
				pics.set(p.team_id, { picture: p.avatar_path, player_id: p.player_id });
			}
		} else {
			const te = await supabaseClient.from('tbl_teams').select('id, picture_path').eq('league_season_id', cid);
			if (te.error) throw te.error;
			for (const t of te.data || []) pics.set(t.id, { picture: t.picture_path });
		}
	}

	const nameOf = (id, fallback) => names.get(id) || fallback || 'Bye';
	// A fixture's state, as the row's colour and in words
	function stateOf(f) {
		if (!f.match_id || f.match_status === 'abandoned') return { state: 'scheduled', said: 'Not started yet' };
		if (f.match_status === 'complete') return { state: 'complete', said: 'Finished' };
		if (f.match_status === 'in_progress' || f.match_status === 'reopened') return { state: 'in_progress', said: 'Playing' };
		return (f.home_frames || 0) + (f.away_frames || 0) > 0 ? { state: 'in_progress', said: 'Playing' } : { state: 'scheduled', said: 'Ready to play' };
	}

	function draw(fixtures) {
		const key = nightKey();
		const mine = fixtures.filter((f) => f.scheduled_at && keyOf(new Date(f.scheduled_at)) === key
			&& (f.home_team_id === myTeam || f.away_team_id === myTeam));
		none.hidden = !!mine.length;
		none.textContent = mine.length ? '' : 'You have no matches tonight.';
		list.replaceChildren(...mine.map((f) => {
			const home = f.home_team_id === myTeam;
			const st = f.is_bye ? { state: 'scheduled', said: 'A bye' } : stateOf(f);
			const scored = !f.is_bye && (st.state === 'in_progress' || st.state === 'complete');
			return TDCParts.matchRow({
				// One with no match yet, or a bye, is said and is not a link
				href: f.match_id && !f.is_bye ? (singles ? '/match/?id=' : '/match/?m=') + encodeURIComponent(f.match_id) : null,
				state: st.state,
				said: st.said,
				pic: f.is_bye ? '' : TDCParts.matchPic(Object.assign({ name: home ? nameOf(f.away_team_id, f.away_name) : nameOf(f.home_team_id, f.home_name), team: !singles }, pics.get(home ? f.away_team_id : f.home_team_id))),
				name: f.is_bye ? 'Bye' : 'vs ' + (home ? nameOf(f.away_team_id, f.away_name) : nameOf(f.home_team_id, f.home_name)),
				lines: [st.said, f.scheduled_at ? new Date(f.scheduled_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null],
				score: scored ? { mine: home ? f.home_frames || 0 : f.away_frames || 0, theirs: home ? f.away_frames || 0 : f.home_frames || 0 } : null
			});
		}));
	}

	async function read() {
		clearTimeout(timer);
		try {
			const { data, error } = await supabaseClient.rpc('tdc_league_fixtures', { p_league_season_id: cid });
			if (error) throw error;
			draw(data || []);
			TDC.status(status, '');
		} catch (err) {
			TDC.showSupabaseError(AREA, err, status);
		}
		if (document.visibilityState === 'visible') timer = setTimeout(read, EVERY);
	}

	async function league() {
		const session = await TDC.requireSession(AREA);
		if (!session) return;   // the sign-in card is open over the page
		try {
			await readSeason();
		} catch (err) {
			TDC.showSupabaseError(AREA, err, status);
			return;
		}
		if (!info) {
			TDC.error(AREA, 'no league season with that id. Scan the code on the screen again.', { cid }, status);
			return;
		}
		// Not in the league: its page, to follow the night live (UV, 30 Nov)
		if (!myTeam) { leave(pageUrl); return; }
		head.textContent = 'Your matches tonight';
		document.title = 'Your matches tonight — The Dive Club';
		leagueLine.textContent = info.league_name || info.name || 'This league';
		// The league's details under its name, small (UV, 30 Nov): the
		// season, the venues and the night's date, as the TV page's side.
		detailsLine.textContent = [info.season_name, TDC.venueNames(info.venues) || info.venue_name,
			nightDate().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })].filter(Boolean).join(' · ');
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState !== 'visible') { clearTimeout(timer); return; }
			read();
		});
		await read();
	}

	TDCLoader.hold((async () => {
		if (!cid || !UUID.test(cid)) {
			TDC.error(AREA, 'no tournament or league in the address. Scan the code on the screen again.', null, status);
			return;
		}
		const kind = await supabaseClient.rpc('tdc_competition_kind', { p_competition_id: cid });
		if (kind.error) { TDC.showSupabaseError(AREA, kind.error, status); return; }
		if (kind.data === 'league') { await league(); return; }
		if (kind.data === 'tournament') { await tournament(await TDC.getSession(AREA)); return; }
		TDC.error(AREA, 'there is no tournament or league with that id. Scan the code on the screen again.', { cid }, status);
	})(), 'Your match');
})();
