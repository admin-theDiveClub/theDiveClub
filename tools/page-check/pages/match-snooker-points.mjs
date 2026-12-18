// A snooker frame's points on the match page (UV, 18 Dec: "a manual score
// input which will be total points in a frame"; migration
// 20261218195807_snooker_frame_points; docs/systems/matches.md, "A snooker
// frame's points"). A snooker match made in the database as Player 01
// against Player 02, two frames played (Player 01's, then Player 02's), then
// frame 1's card: a number box under each player; 72 and 31 typed, kept on
// the frame and shown over and under its squares in the history; 10 and 50
// refused in words (the winner has more), the boxes red, nothing kept; the
// history seen with the card closed; both emptied, none
// kept. A pool match's frame card has no points. On the local copy, one
// width: it writes.
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const until = async (fn, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const must = async (p, what) => { const { data, error } = await p; if (error) throw new Error(what + ': ' + error.message); return data; };
const id = () => sessionStorage.getItem('pc.snooker');
const kept = async () => { const f = await must(supabaseClient.from('tbl_frames').select('home_points, away_points').eq('match_id', id()).eq('frame_no', 1).maybeSingle(), 'read'); return f.home_points + '/' + f.away_points; };
const settle = async () => { if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(800); };
const box = (side) => $('#mv-frame-pts-' + side + '-1');
const type = (h, a) => { box('home').value = h; box('home').dispatchEvent(new Event('change', { bubbles: true })); box('away').value = a; box('away').dispatchEvent(new Event('change', { bubbles: true })); };
const said = () => (TDCCard.els.status ? TDCCard.els.status.textContent : '');
const totals = () => [...document.querySelectorAll('.mv-hb-col[data-no="1"] .mv-hb-c.is-pts')].map((c) => c.textContent).join('/');
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

export default {
	db: 'local',
	state: 'match-toured',
	path: (seed) => '/match/?id=' + seed.match_done_id,
	as: ['player'],
	ready: 'typeof supabaseClient !== "undefined" && typeof TDCMatchDef !== "undefined"',
	steps: (seed) => [
		step('a snooker match, two frames played', `
			const m = await must(supabaseClient.rpc('tdc_create_match', { p_opponent_player_id: ${JSON.stringify(seed.players[1].player_id)}, p_rules: TDCMatchDef.rulesFor('snooker') }), 'create');
			for (const [no, side] of [[1, 'home'], [2, 'away']]) await must(supabaseClient.rpc('tdc_record_frame', { p_match_id: m, p_frame_no: no, p_frame: { winner_side: side, result_event: 'win', status: 'complete' } }), 'frame ' + no);
			sessionStorage.setItem('pc.snooker', m);
			location.assign('/match/?id=' + m + '&db=local');
			return null;`, { leaves: true }),
		step('frame 1\'s card: a number box under each player', `
			const col = await until(() => $('.mv-hb-col[data-no="1"]'));
			if (!col) return 'no frame 1 in the history';
			await settle();
			col.click();
			if (!(await until(() => $('.mv-frame-points') && box('home') && box('away')))) return 'NO POINTS ON THE FRAME CARD';
			if (box('home').value !== '' || box('away').value !== '') return 'the boxes start at ' + box('home').value + '/' + box('away').value;
			return null;`, { shot: true }),
		step('72 and 31 typed: kept, and shown in the history', `
			type('72', '31');
			await settle();
			if (await kept() !== '72/31') return 'THE FRAME KEEPS ' + (await kept());
			if (!(await until(() => totals() === '72/31'))) return 'THE HISTORY SHOWS ' + totals();
			const won = $('.mv-hb-col[data-no="1"] .mv-hb-c.is-pts.is-won');
			return won && won.textContent === '72' ? null : 'the winner\\'s total is not the green one';`, { shot: true }),
		step('10 and 50 for a frame Player 01 won: refused in words', `
			type('10', '50');
			await settle();
			if (!/The winner of a frame has more points/.test(said())) return 'THE CARD SAYS: ' + said();
			if (!$('.mv-frame-points.is-wrong')) return 'the boxes are not red';
			return await kept() === '72/31' ? null : 'THE FRAME KEEPS ' + (await kept());`, { shot: true }),
		step('the card closed: the history, 72 over frame 1 and 31 under it', `
			document.querySelector('dialog[open]').close();
			await sleep(500);
			return totals() === '72/31' ? null : 'THE HISTORY SHOWS ' + totals();`, { shot: { of: '.mv-hb' } }),
		step('frame 1 opened again', `
			$('.mv-hb-col[data-no="1"]').click();
			return (await until(() => box('home') && box('home').value === '72')) ? null : 'the card did not open with 72';`),
		step('both emptied: none kept', `
			type('', '');
			await settle();
			if (await kept() !== 'null/null') return 'THE FRAME KEEPS ' + (await kept());
			return (await until(() => totals() === '')) ? null : 'the history still shows ' + totals();`),
		step('a pool match\'s frame card has no points', `
			if (TDCMatchDef.SPORTS.cue_sports.totals) return 'pool takes totals';
			const body = TDCFrameCard.body({ f: { no: 1, status: 'complete', winner_side: 'home', result_event: 'win' }, rules: TDCMatchDef.rulesFor('cue_sports'),
				names: { home: 'A', away: 'B' }, face: () => document.createElement('span'), canEdit: true, edit: () => {}, ask: null, onLeave: () => {}, say: () => {} });
			return body.querySelector('.mv-frame-points') ? 'POOL HAS POINTS' : null;`)
	]
};
