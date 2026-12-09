// Every change to a tournament, live, while a match on it is being played
// (UV, 9 Dec: "On competition page, user should be subscribed to all changes
// on the comp where matches are active"; migration 20261209075739;
// docs/systems/competition.md, "Live"). As a player and signed out, on a
// tournament the check makes; the director's changes are made from the same
// page through a second client signed in as the seed's director (local
// accounts only), as another phone would make them.
//
//   - drawn, no match being played: the page is not listening;
//   - a match started elsewhere, the page read again: listening, on the
//     competition's own topic;
//   - a frame scored elsewhere: on the draw within 5 s, with no read of the
//     page's own (the half-minute read is not what brought it);
//   - the match's card open, a second frame scored elsewhere: on the open
//     card within 5 s (UV, 9 Dec: "I'm still not getting updates on the match
//     pop-up cards"), the card still open;
//   - the tournament renamed elsewhere (not a match): on the banner within 5 s;
//   - the match's score published by the director elsewhere: shown, and the
//     page lets the topic go, no match being played.

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const id = sessionStorage.getItem('pc.live');
const topic = () => supabaseClient.getChannels().find((c) => c.topic === 'realtime:competition:' + id);
const joined = () => { const c = topic(); return c && c.state === 'joined'; };
// The director, on another client: nothing of theirs reaches this page's own
const director = async () => {
	if (window.pcDirector) return window.pcDirector;
	const dc = supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'pc-director' } });
	const { error } = await dc.auth.signInWithPassword({ email: 'director@page-check.local', password: 'page-check-local' });
	if (error) throw new Error('the director could not sign in: ' + error.message);
	const rpc = async (fn, args) => { const { data, error: e } = await dc.rpc(fn, args); if (e) throw new Error(fn + ': ' + e.message); return data; };
	window.pcDirector = rpc;
	return rpc;
};
// Reads of the page's own counted, to tell a live read from the half-minute one
const watchReads = () => {
	if (window.pcReads) return;
	window.pcReads = { views: 0 };
	const real = window.fetch.bind(window);
	window.fetch = (input, init) => { const url = typeof input === 'string' ? input : input.url; if (/\\/rpc\\/tdc_competition_view/.test(url)) window.pcReads.views += 1; return real(input, init); };
};
const score = () => { const s = $('#mg-matches .mg-match.has-sides:not(.is-bye) .mg-side-score'); return s ? s.textContent.trim() : ''; };
`;
// A step's failure is said in capitals, as the other live checks say theirs
const step = (name, body, more) => Object.assign({ name, eval: '(async () => {' + H + body + '})().then((r) => (typeof r === "string" ? r.toUpperCase() : r))' }, more || {});

export default {
	path: (seed) => '/competition/?c=' + seed.full_tournament_id,
	db: 'local',
	as: ['player', 'signed-out'],
	// The director's writes are made in this browser, so the site's push and
	// email nudge after them runs as this page's visitor, refused signed out:
	// the check's doing, not the page's
	allow: ['status of 401 \\(Unauthorized\\).*rpc/tdc_(shop_emails_waiting|pushes_waiting)'],
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: (seed) => [
		step('the director makes a tournament elsewhere: four entered, drawn, listed', `
			const rpc = await director();
			const t = await rpc('tdc_create_tournament', { p_name: 'Check live ' + new Date().toISOString().slice(0, 19).replace('T', ' '), p_rules: TDCMatchDef.DEFAULT_RULES, p_is_listed: true });
			for (const p of ${JSON.stringify(seed.players.slice(0, 4).map((p) => p.player_id))}) await rpc('tdc_add_entrant', { p_tournament_id: t, p_player_id: p, p_status: 'confirmed' });
			await rpc('tdc_generate_draw', { p_tournament_id: t, p_confirmed_only: true, p_replace: true });
			sessionStorage.setItem('pc.live', t);
			location.assign('/competition/?c=' + t);
			return null;`, { leaves: true }),
		{ name: 'a moment for the new page', wait: 2500 },
		{ name: 'the draw shown', expect: '#mg-matches .mg-match.has-sides' },
		step('drawn, no match being played: not listening', `
			await quiet();
			watchReads();
			return topic() ? 'the page listens before a match is played' : null;`),
		step('a match started elsewhere, the tab shown again: listening on the competition’s topic', `
			const rpc = await director();
			const rows = await rpc('tdc_tournament_draw', { p_tournament_id: id });
			const f = rows.find((r) => r.round === 1 && r.home_entrant_id && r.away_entrant_id && !r.match_id);
			if (!f) return 'no first-round match ready to start';
			sessionStorage.setItem('pc.live.fixture', f.fixture_id);
			sessionStorage.setItem('pc.live.match', await rpc('tdc_create_fixture_match', { p_fixture_id: f.fixture_id }));
			document.dispatchEvent(new Event('visibilitychange'));
			return (await until(joined, 10000)) ? null : 'not listening 10 s after the match was started: ' + (topic() ? topic().state : 'no channel');`),
		step('a frame scored elsewhere: on the draw within 5 s, by the live read', `
			await quiet();
			const before = window.pcReads.views, was = score();
			const rpc = await director();
			await rpc('tdc_record_frame', { p_match_id: sessionStorage.getItem('pc.live.match'), p_frame_no: 1, p_frame: { winner_side: 'home', result_event: 'win' } });
			const t = Date.now();
			if (!(await until(() => score() === '1', 5000))) return 'the draw shows "' + score() + '" (was "' + was + '") 5 s after the frame';
			return window.pcReads.views - before === 1 ? null : (window.pcReads.views - before) + ' reads of the page, not 1, in ' + (Date.now() - t) + ' ms';`, { shot: true }),
		step('the match’s card open, a frame scored elsewhere: on the open card within 5 s', `
			await quiet();
			const SEL = '#mg-matches .mg-match.is-live', card = () => $('dialog.mg-card[open]');
			if (!$(SEL)) return 'no match shows as being played';
			$(SEL).click();
			if (!(await until(() => card() && $('#mg-mc-home')))) return 'the match’s card did not open with its score';
			await quiet();
			if ($('#mg-mc-home').value !== '1') return 'the card opens on ' + JSON.stringify($('#mg-mc-home').value) + ', not 1';
			const rpc = await director();
			await rpc('tdc_record_frame', { p_match_id: sessionStorage.getItem('pc.live.match'), p_frame_no: 2, p_frame: { winner_side: 'home', result_event: 'win' } });
			if (!(await until(() => $('#mg-mc-home') && $('#mg-mc-home').value === '2', 5000))) return 'the open card shows ' + JSON.stringify($('#mg-mc-home') && $('#mg-mc-home').value) + ' 5 s after the second frame';
			return card() ? null : 'the card closed';`, { shot: true }),
		step('the match’s card closed', `
			const card = () => $('dialog.mg-card[open]');
			if (card()) card().querySelector('.cc-icon[aria-label=Close]').click();
			return (await until(() => !card(), 3000)) ? null : 'the card did not close';`),
		step('the tournament renamed elsewhere: on the banner within 5 s', `
			await quiet();
			const rpc = await director();
			const name = 'Check live renamed ' + Date.now();
			await rpc('tdc_update_tournament', { p_tournament_id: id, p_name: name });
			return (await until(() => $('.mg-sport.is-banner .mg-event').textContent.includes(name), 5000)) ? null : 'the banner says "' + $('.mg-sport.is-banner .mg-event').textContent.trim() + '" 5 s after the rename';`),
		step('the match’s score published elsewhere: shown, and the topic let go', `
			await quiet();
			const rpc = await director();
			await rpc('tdc_set_match_override', { p_match_id: sessionStorage.getItem('pc.live.match'), p_home_score: 3, p_away_score: 0, p_reason: 'Page check', p_mode: 'publish' });
			if (!(await until(() => score() === '3', 5000))) return 'the draw shows "' + score() + '" 5 s after the score was published';
			return (await until(() => !topic(), 5000)) ? null : 'still listening with no match being played';`, { shot: true })
	]
};
