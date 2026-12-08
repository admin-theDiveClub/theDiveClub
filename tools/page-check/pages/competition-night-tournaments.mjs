// A league whose nights are tournaments, on the competition page
// (docs/design/new-ui.md §5.2 and §3.7, P5; docs/systems/competition.md, "The
// season formats"), on the seed's knockouts league (seed.mjs: "Page check
// knockouts …", a singles league of eight, running, visible to the public),
// at /competition/?c=<season id>.
//
// As whoever runs it, two nights played, each write read back:
//   the Format card: Nights are tournaments chosen and saved; the Standings
//   card's podium (points for finishing places), one changed, saved and read
//   back; Run the night: a new night, everybody here, Make the night's draw,
//   which opens the night's own tournament page with the way back to the
//   league; its draw made and every match decided (by the database's own
//   functions, the home player winning: the tournament page's draw and
//   scores are competition-run's to check); Back to the league: the night on
//   the strip, its line under the strip naming the winner and the places, the
//   table's Place pts as the season's points for those places; then a second
//   night with two tapped off, and the table holding both nights.
// Each run adds two nights to the season (a night's draw is not removed from
// here), so what it checks is counted from what the database says.
//
// As a player: the night's line and the table, the standings' card opening
// locked (DECISIONS 8 Dec; competition-locked.mjs) and nothing opening Run the
// night. Signed out (the season is public): the line and the table.

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
const card = () => $('dialog.mg-card[open]');
const title = () => (card() ? card().querySelector('h2').textContent : '');
const said = () => (card() ? card().querySelector('.status').textContent : '');
const pressSave = () => card().querySelector('.mg-card-save').click();
const close = async () => { if (card()) card().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(500); };
const button = (words, within) => [...(within || document).querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(words) && b.getClientRects().length);
const tile = async (key) => { await close(); $('#mg-rules .mg-rule[data-rule=' + key + ']').click(); return (await until(card, 3000)) ? null : 'no card for the ' + key + ' tile'; };
const view = async (v) => { $('#mg-entities .mg-view3-stop[data-view=' + v + ']').click(); await sleep(500); };
const id = () => new URLSearchParams(location.search).get('c');
const squares = () => $$('#mg-nights .mg-night');
const openRun = async () => { await close(); $('#mg-matches').click(); return (await until(() => card() && title() === 'Run the night' && card().querySelector('.mg-run-here'), 4000)) ? null : 'Run the night did not open'; };
const faces = () => [...card().querySelectorAll('.mg-here-face')];
const nothing = async (el, what) => { if (!el) return 'no ' + what + ' on the page'; el.click(); await sleep(600); if (!card()) return null; const t = title(); await close(); return 'a tap on ' + what + ' opened "' + t + '"'; };
const draws = async (season) => { const { data, error } = await supabaseClient.rpc('tdc_league_night_draws', { p_league_season_id: season }); if (error) throw error; return data; };
// What the table should hold: each player's points over the nights, from the nights' places and the points a place earns
const expected = (d) => { const by = {}; for (const n of d.nights) for (const p of n.places) by[p.display_name] = (by[p.display_name] || 0) + d.place_points[p.place === 5 ? 'rest' : String(p.place)]; return by; };
// The table's Place pts column, by player
const tablePoints = () => {
	const heads = $$('#mg-entities .mg-standings thead th').map((th) => th.textContent.trim()), at = heads.indexOf('Place pts');
	if (at < 0) return null;
	return Object.fromEntries($$('#mg-entities .mg-standings tbody tr').map((tr) => { const cells = [...tr.children]; return [(tr.querySelector('.mg-st-name, .person-name, .mg-entity-display') || cells[1]).textContent.trim(), Number(cells[at].textContent)]; }));
};
const tableMatches = async (season) => {
	await view('standings');
	const want = expected(await draws(season));
	const got = await until(() => { const t = tablePoints(); return t && Object.keys(want).every((n) => Object.keys(t).some((k) => k.includes(n) && t[k] === want[n])) ? t : null; }, 8000);
	return got ? null : 'the table’s Place pts are ' + JSON.stringify(tablePoints()) + ', and the nights give ' + JSON.stringify(want);
};
// Every match of the night's tournament that has both its players, won by the home player, until none is left
const playOut = async (t) => {
	let e = (await supabaseClient.rpc('tdc_generate_draw', { p_tournament_id: t, p_replace: true })).error; if (e) return e.message;
	for (let n = 0; n < 40; n++) {
		const { data, error } = await supabaseClient.from('tbl_tournament_fixtures').select('id, home_entrant_id, away_entrant_id, advanced_entrant_id, bracket, round, position').eq('tournament_id', t);
		if (error) return error.message;
		const f = data.filter((x) => x.home_entrant_id && x.away_entrant_id && !x.advanced_entrant_id).sort((a, b) => a.round - b.round || a.position - b.position)[0];
		if (!f) return n ? null : 'the night’s draw has no match to play';
		e = (await supabaseClient.rpc('tdc_set_fixture', { p_fixture_id: f.id, p_advanced_entrant_id: f.home_entrant_id, p_advance_reason: 'decision' })).error; if (e) return e.message;
		e = (await supabaseClient.rpc('tdc_resolve_draw', { p_tournament_id: t })).error; if (e) return e.message;
	}
	return 'the night’s draw did not end';
};
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

// One night: Run the night on a new night with some tapped off, its draw made, played and come back from
const night = (off, label) => [
	step(label + ': Run the night, a new night, ' + (off ? off + ' tapped off' : 'everybody here'), `
		sessionStorage.setItem('pc.season', id());
		sessionStorage.setItem('pc.nights', String((await draws(id())).nights.length));
		let e = await openRun(); if (e) return e;
		const fresh = [...card().querySelectorAll('.mg-run-nights button')].pop();
		fresh.click(); await sleep(600);
		if (fresh.getAttribute('aria-pressed') !== 'true') return 'the new night was not chosen';
		if (faces().length !== 8) return faces().length + ' faces';
		faces().forEach((b) => { if (b.classList.contains('is-off')) b.click(); });
		for (let i = 0; i < ${off}; i++) faces()[7 - i].click();
		await sleep(200);
		if (!new RegExp('${8 - off} of 8').test(card().querySelector('.mg-here-count').textContent)) return card().querySelector('.mg-here-count').textContent;
		const go = button('Make the night’s draw', card());
		if (!go) return 'no Make the night’s draw';
		return null;`, { shot: !off }),
	step(label + ': Make the night’s draw', `
		button('Make the night’s draw', card()).click();   // the page moves to the night's own tournament once the database has answered
		return null;`, { leaves: true }),
	{ name: label + ': the night’s own page, with the way back', expect: '#mg-league-back', wait: 1200, shot: !off },
	step(label + ': its players are those here; its draw made and played', `
		if (new URLSearchParams(location.search).get('league') !== sessionStorage.getItem('pc.season')) return 'the address does not say which league it came from';
		if (!/Night/.test(document.title + $('.mg-sport').textContent)) return 'the night’s tournament is not named after its night';
		const { data, error } = await supabaseClient.from('tbl_tournament_entrants').select('id, status').eq('tournament_id', id());
		if (error) return error.message;
		if (data.filter((x) => x.status === 'confirmed').length !== ${8 - off}) return data.filter((x) => x.status === 'confirmed').length + ' confirmed in the night’s draw';
		const e = await playOut(id()); if (e) return e;
		$('#mg-league-back a').click();   // back to the league
		return null;`, { leaves: true }),
	{ name: label + ': back on the league', expect: '#mg-nights .mg-night', wait: 1200 },
	step(label + ': the night on the strip, its line naming the winner, the table counting it', `
		const before = Number(sessionStorage.getItem('pc.nights')), d = await draws(id());
		if (d.nights.length !== before + 1) return d.nights.length + ' nights with a draw, after ' + before;
		const mine = d.nights[d.nights.length - 1];
		if (mine.players !== ${8 - off} || !mine.places.length) return 'the night holds ' + mine.players + ' players and ' + mine.places.length + ' places';
		const places = mine.places.map((p) => p.place).join();
		if (!/^1,2,3,3(,5)*$/.test(places)) return 'the places are ' + places;
		// The night chosen on the strip: the last one with a draw
		const sq = squares(); sq[sq.length - 1].click(); await sleep(500);
		let line = await until(() => $('#mg-night-draw'), 3000);
		if (!line) { for (const b of squares()) { b.click(); await sleep(300); if ($('#mg-night-draw') && $('#mg-night-draw').href.includes(mine.tournament_id)) break; } line = $('#mg-night-draw'); }
		if (!line || !line.href.includes(mine.tournament_id)) return 'no line under the strip for the night’s draw';
		const winner = mine.places[0].display_name;
		const strip = $('#mg-nights .mg-nights-line').textContent;
		if (!strip.includes('won by ' + winner)) return 'the strip says ' + strip;
		if (!line.textContent.includes('1st ' + winner) || !/1st .* · 2nd .* · 3rd /.test(line.textContent)) return 'the line says ' + line.textContent;
		return await tableMatches(id());`, { shot: true })
];

const director = [
	{ name: 'banner open', expect: '.mg-sport.is-banner .mg-details .mg-event', wait: 900 },
	step('the Format card: Nights are tournaments chosen and saved', `
		let e = await tile('format'); if (e) return e;
		const pick = card().querySelector('.mg-season-formats [data-format=tournaments]');
		pick.click(); await sleep(500);
		if (pick.getAttribute('aria-pressed') !== 'true') return 'Nights are tournaments was not chosen: ' + said();
		if ([...card().querySelectorAll('.mg-season-pick')].some((x) => !x.hidden)) return 'how often each pair meets still shows';
		pressSave();
		if (!(await until(() => !card(), 10000))) return 'the format was not saved: ' + said();
		await quiet();
		return /Nights are tournaments/.test($('#mg-rules .mg-rule[data-rule=format]').textContent) ? null : 'the Format tile says ' + $('#mg-rules .mg-rule[data-rule=format]').textContent;`, { shot: true }),
	step('the Standings card: the podium, a place’s points saved and read back', `
		await view('standings');
		if (!(await until(() => tablePoints(), 6000))) return 'the table has no Place pts column: ' + $$('#mg-entities .mg-standings thead th').map((th) => th.textContent).join(', ');
		$('#mg-entities .mg-view3-name').click();
		if (!(await until(() => card() && card().querySelector('.mg-podium'), 4000))) return 'the Standings card has no podium';
		const box = (place) => card().querySelector('.mg-podium input[data-place="' + place + '"]');
		if (['1', '2', '3', '4', 'rest'].some((p) => !box(p))) return 'the podium lacks a place';
		const to = box('1').value === '12' ? 11 : 12;
		set(box('1'), String(to));
		button('Save the points', card()).click();
		if (!(await until(() => /points for places are saved/.test(said()), 10000))) return 'the points were not saved: ' + said();
		const d = await draws(id());
		if (d.place_points['1'] !== to) return 'the database holds ' + JSON.stringify(d.place_points);
		await close();
		$('#mg-entities .mg-view3-name').click();
		if (!(await until(() => card() && box('1') && box('1').value === String(to), 4000))) return 'the podium read back shows ' + (box('1') ? box('1').value : 'nothing');
		// Past the most a place may earn: pulled back to it as it is typed (the site's stepper), and kept as shown
		set(box('1'), '101'); await sleep(200);
		if (box('1').value !== '100') return 'a place worth 101 shows ' + box('1').value;
		set(box('1'), String(to));
		set(box('rest'), box('rest').value === '2' ? '1' : '2');
		const rest = Number(box('rest').value);
		button('Save the points', card()).click();
		if (!(await until(() => /points for places are saved/.test(said()), 10000))) return 'the rest’s points were not saved: ' + said();
		const after = (await draws(id())).place_points;
		await close();
		return after['1'] === to && after.rest === rest ? null : 'the database holds ' + JSON.stringify(after);`),
	step('the Standings card with its podium', `
		$('#mg-entities .mg-view3-name').click();
		return (await until(() => card() && card().querySelector('.mg-podium'), 4000)) ? null : 'the Standings card has no podium';`, { shot: true }),
	step('the card closed', `await close(); return null;`),
	...night(0, 'night one'),
	...night(2, 'night two'),
	step('the nights’ draws are not started twice: Run the night on a played night', `
		let e = await openRun(); if (e) return e;
		const first = card().querySelector('.mg-run-nights button');
		first.click(); await sleep(500);
		if (faces().length) return 'a night under way still offers who is here';
		const open = [...card().querySelectorAll('.mg-run-actions a')].find((a) => /Open the night’s draw/.test(a.textContent));
		await close();
		return open ? null : 'no way to the night’s draw from Run the night';`),
	{ name: 'at the end', wait: 600, shot: true }
];

const player = [
	{ name: 'banner open', expect: '.mg-sport.is-banner .mg-details .mg-event', wait: 900 },
	step('a player: the night’s line, the table, the standings’ card locked, and nothing opening Run the night', `
		if (!(await until(() => squares().length >= 2))) return squares().length + ' nights on the strip';
		for (const b of squares()) { b.click(); await sleep(300); if ($('#mg-night-draw') && /1st /.test($('#mg-night-draw').textContent)) break; }
		if (!$('#mg-night-draw') || !/1st /.test($('#mg-night-draw').textContent) || !/won by/.test($('#mg-nights .mg-nights-line').textContent)) return 'no line for a played night’s draw';
		let e = await tableMatches(id()); if (e) return e;
		await close();   // a tap on the chosen night opens its card, locked
		$('#mg-entities .mg-view3-name').click();
		const d = await until(card, 3000); if (!d) return 'the standings’ card did not open for a player';
		await sleep(400);
		const bad = title() !== 'Standings' ? 'a tap beside the standings opened "' + title() + '"' : !d.classList.contains('is-locked') ? 'the Standings card is not locked for a player' : !d.querySelector('.mg-card-save').hidden ? 'the Standings card shows Save to a player' : [...d.querySelectorAll('.mg-card-body :is(input, select, button)')].some((x) => !x.disabled && !x.closest('[hidden]') && !x.closest('[data-card-live]') && x.getClientRects().length) ? 'the Standings card has a live control for a player' : null;
		await close();
		if (bad) return bad;
		return await nothing($('#mg-matches'), 'the draw’s empty space');`, { shot: true })
];

const signedOut = [
	{ name: 'banner open', expect: '.mg-sport.is-banner .mg-details .mg-event', wait: 900 },
	step('signed out: the night’s line and the table', `
		if (!(await until(() => squares().length >= 2))) return squares().length + ' nights on the strip';
		for (const b of squares()) { b.click(); await sleep(300); if ($('#mg-night-draw') && /1st /.test($('#mg-night-draw').textContent)) break; }
		if (!$('#mg-night-draw') || !/1st /.test($('#mg-night-draw').textContent) || !/won by/.test($('#mg-nights .mg-nights-line').textContent)) return 'no line for a played night’s draw';
		return await tableMatches(id());`, { shot: true })
];

export default {
	path: (seed) => '/competition/?c=' + seed.knockouts_season_id,
	db: 'local',
	as: ['director', 'player', 'signed-out'],
	dialogs: true,
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: (seed, visitor) => (visitor === 'director' ? director : visitor === 'player' ? player : signedOut)
};
