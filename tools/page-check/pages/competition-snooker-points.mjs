// A snooker frame's points on the tournament page (UV, 18 Dec: "a manual
// score input which will be total points in a frame", on "the match summary
// input in an event page"; migration 20261218195807_snooker_frame_points).
// A snooker tournament made in the database as the director, two of the
// seed's players confirmed and the draw made; its match started from its
// card and two frames played (Player 01's, then Player 02's). Then the
// match's card: a tap on frame 1's square turns it to the frame's card, 72
// and 31 typed are kept, and Back shows them under the squares, the
// winner's green. Seen as a player, the numbers are there too. On the local
// copy, one width: it writes.
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(400); };
const until = async (fn, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const card = () => $('dialog.mg-card[open]');
const close = async () => { if (card()) card().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(500); };
const must = async (p, what) => { const { data, error } = await p; if (error) throw new Error(what + ': ' + error.message); return data; };
const SEL = '#mg-matches .mg-match.has-sides:not(.is-bye)';
const hist = () => card() && card().querySelector('.mg-mc-hcard');
const matchId = async () => (await must(supabaseClient.from('tbl_matches').select('id').eq('competition_id', sessionStorage.getItem('pc.sn')).limit(1), 'match'))[0].id;
const numbers = () => (hist() ? [...hist().querySelectorAll('.mg-mc-hpts')].map((r) => [...r.children].map((c) => c.textContent).join(',')).join('/') : '');
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

export default {
	path: '/competition/',
	db: 'local',
	as: ['director'],
	dialogs: true,
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: (seed) => [
		step('a snooker tournament, two players, its draw', `
			const id = await must(supabaseClient.rpc('tdc_create_tournament', { p_name: 'Check snooker ' + Date.now().toString(36), p_rules: TDCMatchDef.rulesFor('snooker') }), 'create');
			for (const pid of ${JSON.stringify(seed.players.map((p) => p.player_id))}.slice(0, 2)) await must(supabaseClient.rpc('tdc_add_entrant', { p_tournament_id: id, p_player_id: pid, p_status: 'confirmed' }), 'enter');
			await must(supabaseClient.rpc('tdc_generate_draw', { p_tournament_id: id, p_confirmed_only: true, p_replace: false }), 'draw');
			sessionStorage.setItem('pc.sn', id);
			return null;`),
		step('open it', `location.assign('/competition/?c=' + sessionStorage.getItem('pc.sn') + '&db=local'); return null;`, { wait: 2500, leaves: true }),
		step('its match started, two frames played', `
			if (!(await until(() => location.search.includes(sessionStorage.getItem('pc.sn')) && $(SEL)))) return 'no match in the draw';
			await quiet();
			$(SEL).click(); await until(card); await quiet();
			const start = [...card().querySelectorAll('button')].find((b) => b.textContent.trim() === 'Start match');
			if (!start || start.disabled) return 'no Start match on the card';
			start.click();
			if (!(await until(() => card() && $('#mg-mc-home'), 12000))) return 'no score boxes after Start match';
			await quiet(); await close();
			const id = await matchId();
			for (const [no, side] of [[1, 'home'], [2, 'away']]) await must(supabaseClient.rpc('tdc_record_frame', { p_match_id: id, p_frame_no: no, p_frame: { winner_side: side, result_event: 'win', status: 'complete' } }), 'frame ' + no);
			return null;`),
		step('frame 1\'s card: a number box under each player', `
			$(SEL).click(); await until(card); await quiet();
			if (!(await until(hist, 8000))) return 'no history on the card';
			if (numbers()) return 'numbers before any were typed: ' + numbers();
			hist().querySelector('.mg-sq-box[data-no="1"]').click();
			if (!(await until(() => card().querySelector('.mv-frame-points'), 8000))) return 'NO POINTS ON THE FRAME CARD';
			await quiet();
			return null;`, { shot: true }),
		step('72 and 31 typed: kept', `
			for (const [side, v] of [['home', '72'], ['away', '31']]) { const b = $('#mv-frame-pts-' + side + '-1'); b.value = v; b.dispatchEvent(new Event('change', { bubbles: true })); }
			await quiet(); await sleep(600);
			const f = await must(supabaseClient.from('tbl_frames').select('home_points, away_points').eq('match_id', await matchId()).eq('frame_no', 1).single(), 'read');
			if (f.home_points !== 72 || f.away_points !== 31) return 'THE FRAME KEEPS ' + f.home_points + '/' + f.away_points;
			return $('#mv-frame-pts-home-1').value === '72' ? null : 'the card was drawn again with ' + $('#mv-frame-pts-home-1').value;`, { shot: true }),
		step('Back: the points under the squares, the winner\'s green', `
			card().querySelector('.mg-card-back').click();
			if (!(await until(() => hist() && !card().querySelector('.mv-frame-card') && numbers(), 8000))) return 'NO NUMBERS UNDER THE SQUARES: ' + numbers();
			if (numbers().split('/').map((r) => r.split(',')[0]).join('/') !== '72/31') return 'the numbers read ' + numbers();
			const won = hist().querySelector('.mg-mc-hpts .mg-mc-hpt.is-won');
			return won && won.textContent === '72' ? null : 'the winner\\'s total is not the green one';`, { shot: true })
	]
};
